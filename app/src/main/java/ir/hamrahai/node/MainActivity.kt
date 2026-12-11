package ir.hamrahai.node

import android.app.Activity
import android.content.Intent
import android.database.Cursor
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.StatFs
import android.provider.OpenableColumns
import android.util.Log
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.view.WindowManager
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.util.concurrent.Executors

interface NativeGenerationCallback {
    fun onToken(token: String)
    fun onComplete()
    fun onError(message: String)
}

class MainActivity : Activity() {
    companion object {
        private const val REQUEST_PICK_MODEL = 4107
        private const val TAG = "HamrahAI"
        private const val DEFAULT_CONTEXT = 2048
        private const val DEFAULT_MAX_TOKENS = 256
        private const val MIN_FREE_SPACE_BYTES = 64L * 1024L * 1024L
    }

    private lateinit var webView: WebView
    private val mainHandler = Handler(Looper.getMainLooper())
    private val inferenceExecutor = Executors.newSingleThreadExecutor()

    /**
     * Coalesces native token callbacks into small UI updates. llama.cpp still
     * streams every token, but WebView receives at most one update per frame
     * window (or after 128 buffered characters), reducing bridge/layout churn.
     */
    private inner class UiTokenBatcher {
        private val lock = Any()
        private val buffer = StringBuilder()
        private var scheduled = false
        private val flushRunnable = Runnable { flush() }

        fun append(token: String) {
            var flushNow = false
            synchronized(lock) {
                buffer.append(token)
                if (buffer.length >= 128) {
                    mainHandler.removeCallbacks(flushRunnable)
                    scheduled = false
                    flushNow = true
                } else if (!scheduled) {
                    scheduled = true
                    mainHandler.postDelayed(flushRunnable, 32L)
                }
            }
            if (flushNow) flush()
        }

        fun flush() {
            val chunk = synchronized(lock) {
                mainHandler.removeCallbacks(flushRunnable)
                scheduled = false
                if (buffer.length == 0) null
                else buffer.toString().also { buffer.setLength(0) }
            }
            if (chunk != null) callUi("onToken", chunk)
        }
    }

    @Volatile private var nativeReady = false
    @Volatile private var modelReady = false
    @Volatile private var pageReady = false

    private val modelDirectory: File by lazy {
        File(filesDir, "models").apply { mkdirs() }
    }

    private external fun nativeLlamaInfo(): String
    private external fun nativeLoadModel(path: String, contextSize: Int, threads: Int): String
    private external fun nativeGenerate(prompt: String, maxTokens: Int, callback: NativeGenerationCallback)
    private external fun nativeStopGeneration()
    private external fun nativeUnloadModel()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.statusBarColor = Color.rgb(8, 13, 25)
        window.navigationBarColor = Color.rgb(8, 13, 25)
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)

        try {
            System.loadLibrary("hamrahai-native")
            nativeReady = true
            Log.i(TAG, "llama.cpp native library loaded")
            Log.i(TAG, nativeLlamaInfo())
        } catch (error: Throwable) {
            nativeReady = false
            Log.e(TAG, "Could not initialize llama.cpp", error)
        }

        webView = WebView(this).apply {
            setBackgroundColor(Color.rgb(11, 13, 16))
            overScrollMode = WebView.OVER_SCROLL_NEVER
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                allowFileAccess = true
                allowContentAccess = false
                allowFileAccessFromFileURLs = false
                allowUniversalAccessFromFileURLs = false
                javaScriptCanOpenWindowsAutomatically = false
                setSupportMultipleWindows(false)
            }
            addJavascriptInterface(AndroidBridge(), "HamrahAndroid")
            webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    pageReady = true
                    if (nativeReady) {
                        val info = try { nativeLlamaInfo() } catch (_: Throwable) { "llama.cpp ready" }
                        callUi("onNativeReady", info)
                        loadLastModelIfAvailable()
                    } else {
                        callUi("onNativeError", "کتابخانهٔ native در این نسخه بارگذاری نشد.")
                    }
                }
            }
            webChromeClient = WebChromeClient()
            loadUrl("file:///android_asset/index.html")
        }

        setContentView(webView)
    }

    private inner class AndroidBridge {
        @JavascriptInterface
        fun pickModel() {
            mainHandler.post { openModelPicker() }
        }

        @JavascriptInterface
        fun generate(prompt: String) {
            val cleaned = prompt.trim()
            if (cleaned.isEmpty()) {
                callUi("onGenerationError", "پیام خالی است.")
                return
            }
            if (!nativeReady) {
                callUi("onGenerationError", "کتابخانهٔ llama.cpp آماده نیست.")
                return
            }

            inferenceExecutor.execute {
                if (!modelReady) {
                    callUi("onGenerationError", "ابتدا یک مدل GGUF بارگذاری کن.")
                    return@execute
                }

                val tokenBatcher = UiTokenBatcher()
                val callback = object : NativeGenerationCallback {
                    override fun onToken(token: String) {
                        tokenBatcher.append(token)
                    }

                    override fun onComplete() {
                        tokenBatcher.flush()
                        callUi("onGenerationComplete")
                    }

                    override fun onError(message: String) {
                        tokenBatcher.flush()
                        callUi("onGenerationError", message)
                    }
                }

                try {
                    nativeGenerate(cleaned, DEFAULT_MAX_TOKENS, callback)
                } catch (error: Throwable) {
                    tokenBatcher.flush()
                    Log.e(TAG, "Native generation failed", error)
                    callUi("onGenerationError", error.message ?: "خطای ناشناخته در تولید متن")
                }
            }
        }

        @JavascriptInterface
        fun stopGeneration() {
            if (nativeReady) nativeStopGeneration()
        }
    }

    private fun openModelPicker() {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "*/*"
            putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/octet-stream", "application/gguf"))
        }
        try {
            startActivityForResult(intent, REQUEST_PICK_MODEL)
        } catch (error: Throwable) {
            callUi("onModelError", error.message ?: "انتخاب‌گر فایل در دسترس نیست.")
        }
    }

    @Deprecated("Deprecated by Android, retained for compatibility with the current Activity scaffold")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != REQUEST_PICK_MODEL || resultCode != RESULT_OK) return
        val uri = data?.data ?: return
        importAndLoadModel(uri)
    }

    private fun importAndLoadModel(uri: Uri) {
        if (!nativeReady) {
            callUi("onModelError", "کتابخانهٔ native آماده نیست.")
            return
        }

        callUi("onModelLoading", "در حال آماده‌سازی فایل مدل…")
        inferenceExecutor.execute {
            var destination: File? = null
            try {
                val displayName = queryDisplayName(uri) ?: "model.gguf"
                if (!displayName.lowercase().endsWith(".gguf")) {
                    throw IOException("فایل انتخاب‌شده پسوند .gguf ندارد.")
                }

                val safeName = displayName.replace(Regex("[^A-Za-z0-9._-]"), "_")
                val targetFile = File(modelDirectory, safeName)
                destination = targetFile

                val expectedSize = querySize(uri)
                val available = StatFs(filesDir.absolutePath).availableBytes
                if (expectedSize > 0 && expectedSize + MIN_FREE_SPACE_BYTES > available) {
                    throw IOException("فضای خالی کافی برای کپی مدل وجود ندارد. به فضای آزاد بیشتری نیاز است.")
                }

                val input = contentResolver.openInputStream(uri)
                    ?: throw IOException("امکان خواندن فایل انتخاب‌شده وجود ندارد.")
                var copied = 0L
                input.use { source ->
                    FileOutputStream(targetFile).use { output ->
                        val buffer = ByteArray(1024 * 1024)
                        while (true) {
                            val count = source.read(buffer)
                            if (count < 0) break
                            output.write(buffer, 0, count)
                            copied += count
                            if (expectedSize > 0) {
                                val percent = ((copied * 100L) / expectedSize).coerceIn(0L, 100L).toInt()
                                callUi("onModelCopyProgress", percent.toString())
                            }
                        }
                        output.fd.sync()
                    }
                }

                if (copied == 0L) throw IOException("فایل مدل خالی است.")
                if (expectedSize > 0 && copied != expectedSize) {
                    throw IOException("کپی فایل کامل نشد. دوباره فایل را انتخاب کن.")
                }

                loadModelFile(targetFile, displayName)
            } catch (error: Throwable) {
                destination?.takeIf { it.exists() }?.delete()
                Log.e(TAG, "Model import failed", error)
                callUi("onModelError", error.message ?: "خطا هنگام وارد کردن مدل")
            }
        }
    }

    private fun loadLastModelIfAvailable() {
        if (!nativeReady || modelReady) return
        val preferences = getSharedPreferences("hamrahai", MODE_PRIVATE)
        val savedPath = preferences.getString("last_model_path", null) ?: return
        val savedName = preferences.getString("last_model_name", File(savedPath).name) ?: File(savedPath).name
        val file = File(savedPath)
        if (file.isFile && file.length() > 0L) {
            loadModelFile(file, savedName)
        }
    }

    private fun loadModelFile(file: File, displayName: String) {
        callUi("onModelLoading", "در حال بارگذاری $displayName …")
        inferenceExecutor.execute {
            try {
                val threadCount = Runtime.getRuntime().availableProcessors().coerceIn(1, 4)
                val result = nativeLoadModel(file.absolutePath, DEFAULT_CONTEXT, threadCount)
                if (result.startsWith("ERROR:")) {
                    modelReady = false
                    throw IOException(result.removePrefix("ERROR:").trim())
                }

                modelReady = true
                getSharedPreferences("hamrahai", MODE_PRIVATE).edit()
                    .putString("last_model_path", file.absolutePath)
                    .putString("last_model_name", displayName)
                    .apply()
                Log.i(TAG, result)
                callUi("onModelLoaded", displayName, result)
            } catch (error: Throwable) {
                modelReady = false
                Log.e(TAG, "Model loading failed", error)
                callUi("onModelError", error.message ?: "مدل بارگذاری نشد.")
            }
        }
    }

    private fun queryDisplayName(uri: Uri): String? {
        var cursor: Cursor? = null
        return try {
            cursor = contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
            if (cursor != null && cursor.moveToFirst()) {
                cursor.getString(cursor.getColumnIndexOrThrow(OpenableColumns.DISPLAY_NAME))
            } else null
        } finally {
            cursor?.close()
        }
    }

    private fun querySize(uri: Uri): Long {
        var cursor: Cursor? = null
        return try {
            cursor = contentResolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)
            if (cursor != null && cursor.moveToFirst()) {
                val index = cursor.getColumnIndex(OpenableColumns.SIZE)
                if (index >= 0 && !cursor.isNull(index)) cursor.getLong(index) else -1L
            } else -1L
        } catch (_: Throwable) {
            -1L
        } finally {
            cursor?.close()
        }
    }

    private fun callUi(functionName: String, vararg arguments: String) {
        if (!::webView.isInitialized || !pageReady) return
        val encoded = arguments.joinToString(",") { JSONObject.quote(it) }
        val javascript = "if(window.HamrahUI && typeof window.HamrahUI['$functionName']==='function'){window.HamrahUI['$functionName']($encoded);}"
        webView.post { webView.evaluateJavascript(javascript, null) }
    }

    override fun onDestroy() {
        if (nativeReady) {
            try { nativeStopGeneration() } catch (_: Throwable) { }
            inferenceExecutor.execute {
                try { nativeUnloadModel() } catch (_: Throwable) { }
            }
        }
        inferenceExecutor.shutdown()
        if (::webView.isInitialized) {
            webView.removeJavascriptInterface("HamrahAndroid")
            webView.stopLoading()
            webView.destroy()
        }
        super.onDestroy()
    }
}
