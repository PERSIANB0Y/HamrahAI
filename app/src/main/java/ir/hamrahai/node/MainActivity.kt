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
import android.os.SystemClock
import android.provider.OpenableColumns
import android.util.Log
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

class MainActivity : Activity() {
    companion object {
        private const val REQUEST_PICK_MODEL = 4107
        private const val TAG = "HamrahAI"
        private const val PREFS_NAME = "hamrahai"
        private const val SERVER_URL = "http://127.0.0.1:8080/"
        private const val SERVER_HEALTH_URL = "http://127.0.0.1:8080/health"
        private const val SERVER_PORT = 8080
        private const val MIN_FREE_SPACE_BYTES = 64L * 1024L * 1024L
        private const val SERVER_START_TIMEOUT_MS = 120_000L
    }

    private lateinit var webView: WebView
    private val mainHandler = Handler(Looper.getMainLooper())
    private val engineExecutor = Executors.newSingleThreadExecutor()

    @Volatile private var nativeReady = false
    @Volatile private var bootPageReady = false
    @Volatile private var activityDestroyed = false
    @Volatile private var chatInProgress = false

    private val modelDirectory: File by lazy {
        File(filesDir, "models").apply { mkdirs() }
    }

    private external fun nativeStartServer(args: Array<String>): Boolean
    private external fun nativeServerActive(): Boolean
    private external fun nativeStopServer()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.statusBarColor = Color.rgb(13, 15, 18)
        window.navigationBarColor = Color.rgb(13, 15, 18)
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)

        try {
            System.loadLibrary("hamrahai-native")
            nativeReady = true
            Log.i(TAG, "Embedded llama-server library loaded")
        } catch (error: Throwable) {
            nativeReady = false
            Log.e(TAG, "Could not load llama-server native library", error)
        }

        webView = WebView(this).apply {
            setBackgroundColor(Color.rgb(13, 15, 18))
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
            webChromeClient = WebChromeClient()
            webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    if (url == null) return

                    // The WebView always stays on the Hamrah shell. Llama Chat runs
                    // in an iframe and is never modified by runtime DOM injection.
                    if (url.startsWith("file:///android_asset/")) {
                        bootPageReady = true
                        if (!nativeReady) {
                            callShell("onServerError", "The embedded llama.cpp server could not be loaded.")
                        } else {
                            callShell("onNativeReady")
                            loadLastModelIfAvailable()
                        }
                    }
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest
                ): Boolean {
                    val uri = request.url
                    if (uri.scheme == "file" && uri.host.isNullOrEmpty()) return false
                    if (uri.host == "127.0.0.1" && uri.port == SERVER_PORT) return false

                    if (uri.scheme == "https" || uri.scheme == "http") {
                        return try {
                            startActivity(Intent(Intent.ACTION_VIEW, uri))
                            true
                        } catch (_: Throwable) {
                            true
                        }
                    }
                    return true
                }
            }
            loadUrl("file:///android_asset/index.html")
        }

        setContentView(webView)
    }

    private inner class AndroidBridge {
        @JavascriptInterface
        fun pickModel() {
            if (activityDestroyed) return
            mainHandler.post { if (!activityDestroyed) openModelPicker() }
        }

        @JavascriptInterface
        fun getModelCatalog(): String = modelCatalogJson().toString()

        @JavascriptInterface
        fun getEngineSettings(): String = readEngineSettings().toString()

        @JavascriptInterface
        fun getEngineStatus(): String {
            val active = try { nativeReady && nativeServerActive() } catch (_: Throwable) { false }
            val selected = getPreferences().getString("last_model_name", "") ?: ""
            return JSONObject()
                .put("nativeReady", nativeReady)
                .put("serverActive", active)
                .put("model", selected)
                .put("host", "127.0.0.1")
                .put("port", SERVER_PORT)
                .toString()
        }

        @JavascriptInterface
        fun loadModel(fileName: String): String {
            if (activityDestroyed) return "The app is closing."
            val model = resolveModelFile(fileName) ?: return "Invalid model file."
            engineExecutor.execute { startServerForModel(model, readEngineSettings()) }
            return "Model load queued."
        }

        @JavascriptInterface
        fun deleteModel(fileName: String): String {
            if (activityDestroyed) return "The app is closing."
            val model = resolveModelFile(fileName) ?: return "Invalid model file."
            engineExecutor.execute {
                try {
                    val activePath = getPreferences().getString("last_model_path", null)
                    if (activePath != null && File(activePath).canonicalFile == model.canonicalFile) {
                        stopServerQuietly()
                        getPreferences().edit()
                            .remove("last_model_path")
                            .remove("last_model_name")
                            .apply()
                        runOnUiThread { callShell("onServerStopped") }
                    }

                    if (!model.delete()) throw IOException("Could not remove " + model.name)
                    runOnUiThread { refreshShell() }
                } catch (error: Throwable) {
                    Log.e(TAG, "Model removal failed", error)
                    showShellError(error.message ?: "Model removal failed.")
                    refreshShell()
                }
            }
            return "Model removal queued."
        }

        @JavascriptInterface
        fun restartEngine(settingsJson: String): String {
            if (activityDestroyed) return "The app is closing."
            val settings = normalizeEngineSettings(settingsJson)
            getPreferences().edit().putString("engine_settings", settings.toString()).apply()

            val modelPath = getPreferences().getString("last_model_path", null)
            val model = modelPath?.let { File(it) }
            if (model != null && model.isFile) {
                engineExecutor.execute { startServerForModel(model, settings) }
                return "Saved. Restarting llama-server with the new settings."
            }
            return "Engine settings saved. Select a GGUF model to start llama-server."
        }

        @JavascriptInterface
        fun sendMessage(messagesJson: String): String {
            if (activityDestroyed) return "The app is closing."
            if (!nativeReady || !nativeServerActive()) return "Load a model before sending a message."
            synchronized(this@MainActivity) {
                if (chatInProgress) return "A response is already being generated."
                chatInProgress = true
            }
            engineExecutor.execute { streamChat(messagesJson) }
            return "Message queued."
        }

        @JavascriptInterface
        fun stopServer(): String {
            if (activityDestroyed) return "The app is closing."
            engineExecutor.execute {
                stopServerQuietly()
                runOnUiThread { callShell("onServerStopped") }
            }
            return "Server shutdown queued."
        }
    }

    private fun getPreferences() = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)

    private fun defaultEngineSettings(): JSONObject {
        val cpuCount = Runtime.getRuntime().availableProcessors().coerceIn(1, 16)
        return JSONObject()
            .put("contextSize", 8192)
            .put("predictTokens", 6000)
            .put("threads", minOf(4, cpuCount))
            .put("threadsBatch", minOf(4, cpuCount))
            .put("temperature", 0.75)
            .put("topP", 0.90)
            .put("repeatPenalty", 1.10)
    }

    private fun readEngineSettings(): JSONObject {
        val raw = getPreferences().getString("engine_settings", null)
        return normalizeEngineSettings(raw)
    }

    private fun normalizeEngineSettings(raw: String?): JSONObject {
        val defaults = defaultEngineSettings()
        val source = try {
            if (raw.isNullOrBlank()) JSONObject() else JSONObject(raw)
        } catch (_: Throwable) {
            JSONObject()
        }

        val maxThreads = Runtime.getRuntime().availableProcessors().coerceIn(1, 16)
        val contextSize = source.optInt("contextSize", defaults.optInt("contextSize"))
            .coerceIn(512, 32768)
        val predictTokens = source.optInt("predictTokens", defaults.optInt("predictTokens"))
            .coerceIn(1, 8192)
        val threads = source.optInt("threads", defaults.optInt("threads")).coerceIn(1, maxThreads)
        val threadsBatch = source.optInt("threadsBatch", threads).coerceIn(1, maxThreads)
        val temperature = source.optDouble("temperature", defaults.optDouble("temperature"))
            .coerceIn(0.0, 2.0)
        val topP = source.optDouble("topP", defaults.optDouble("topP")).coerceIn(0.01, 1.0)
        val repeatPenalty = source.optDouble("repeatPenalty", defaults.optDouble("repeatPenalty"))
            .coerceIn(1.0, 2.0)

        return JSONObject()
            .put("contextSize", contextSize)
            .put("predictTokens", predictTokens)
            .put("threads", threads)
            .put("threadsBatch", threadsBatch)
            .put("temperature", temperature)
            .put("topP", topP)
            .put("repeatPenalty", repeatPenalty)
    }

    private fun modelCatalogJson(): JSONArray {
        val selected = getPreferences().getString("last_model_name", null)
        val result = JSONArray()
        modelDirectory.listFiles()
            ?.filter { it.isFile && it.extension.equals("gguf", ignoreCase = true) }
            ?.sortedBy { it.name.lowercase() }
            ?.forEach { file ->
                result.put(
                    JSONObject()
                        .put("name", file.name)
                        .put("sizeBytes", file.length())
                        .put("active", file.name == selected)
                )
            }
        return result
    }

    private fun resolveModelFile(fileName: String): File? {
        if (fileName.isBlank() || fileName.contains('/') || fileName.contains('\\')) return null
        if (!fileName.lowercase().endsWith(".gguf")) return null

        return try {
            val root = modelDirectory.canonicalFile
            val file = File(root, fileName).canonicalFile
            if (file.parentFile == root && file.isFile) file else null
        } catch (_: Throwable) {
            null
        }
    }

    private fun openModelPicker() {
        if (activityDestroyed) return
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "*/*"
            putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/octet-stream", "application/gguf"))
        }
        try {
            startActivityForResult(intent, REQUEST_PICK_MODEL)
        } catch (error: Throwable) {
            callShell("onModelError", error.message ?: "The file picker is unavailable.")
        }
    }

    @Deprecated("Retained for compatibility with the current Activity scaffold")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != REQUEST_PICK_MODEL || resultCode != RESULT_OK) return
        val uri = data?.data ?: return
        importAndLoadModel(uri)
    }

    private fun importAndLoadModel(uri: Uri) {
        if (activityDestroyed) return
        if (!nativeReady) {
            callShell("onServerError", "The embedded llama.cpp server is not available.")
            return
        }

        callShell("onModelLoading", "Importing GGUF into private app storage…")
        engineExecutor.execute {
            var partial: File? = null
            var backup: File? = null
            var destination: File? = null
            try {
                val displayName = queryDisplayName(uri) ?: "model.gguf"
                if (!displayName.lowercase().endsWith(".gguf")) {
                    throw IOException("Choose a single-file .gguf model.")
                }

                val safeName = displayName.replace(Regex("[^A-Za-z0-9._-]"), "_")
                val modelDestination = File(modelDirectory, safeName)
                val backupFile = File(modelDirectory, "$safeName.backup")
                val partialFile = File(modelDirectory, "$safeName.partial")
                destination = modelDestination
                partial = partialFile

                val expectedSize = querySize(uri)
                val available = StatFs(filesDir.absolutePath).availableBytes
                if (expectedSize > 0 && expectedSize + MIN_FREE_SPACE_BYTES > available) {
                    throw IOException("Not enough free storage to import this model.")
                }

                val input = contentResolver.openInputStream(uri)
                    ?: throw IOException("Could not read the selected model file.")

                var copied = 0L
                var lastPercent = -1
                input.use { source ->
                    FileOutputStream(partialFile).use { output ->
                        val buffer = ByteArray(1024 * 1024)
                        while (true) {
                            if (activityDestroyed || Thread.currentThread().isInterrupted) {
                                throw IOException("Model import was cancelled because the app is closing.")
                            }
                            val count = source.read(buffer)
                            if (count < 0) break
                            output.write(buffer, 0, count)
                            copied += count

                            if (expectedSize > 0) {
                                val percent = ((copied * 100L) / expectedSize).coerceIn(0L, 100L).toInt()
                                if (percent != lastPercent) {
                                    lastPercent = percent
                                    callShell("onModelCopyProgress", percent.toString())
                                }
                            }
                        }
                        output.fd.sync()
                    }
                }

                if (activityDestroyed) throw IOException("Model import was cancelled because the app is closing.")
                if (copied == 0L) throw IOException("The selected model file is empty.")
                if (expectedSize > 0 && copied != expectedSize) {
                    throw IOException("Model import was incomplete. Please select the file again.")
                }

                // Stop a model that may be memory-mapping this path before replacing it.
                stopServerQuietly()

                // Preserve the previous model until the new copy has been renamed into place.
                if (backupFile.exists()) {
                    if (!modelDestination.exists()) {
                        if (!backupFile.renameTo(modelDestination)) {
                            throw IOException("Could not recover the previous model backup.")
                        }
                    } else if (!backupFile.delete()) {
                        throw IOException("Could not clean up the previous model backup.")
                    }
                }
                if (modelDestination.exists()) {
                    if (!modelDestination.renameTo(backupFile)) {
                        throw IOException("Could not preserve the previous model file.")
                    }
                    backup = backupFile
                }
                if (!partialFile.renameTo(modelDestination)) {
                    throw IOException("Could not finish importing " + modelDestination.name)
                }

                getPreferences().edit()
                    .putString("last_model_path", modelDestination.absolutePath)
                    .putString("last_model_name", modelDestination.name)
                    .apply()

                backup?.let { previous ->
                    if (previous.exists() && !previous.delete()) {
                        Log.w(TAG, "Could not remove previous model backup: " + previous.name)
                    }
                }
                backup = null

                startServerForModel(modelDestination, readEngineSettings())
            } catch (error: Throwable) {
                partial?.takeIf { it.exists() }?.delete()
                val restoreTarget = destination
                val previous = backup
                if (restoreTarget != null && previous != null &&
                    previous.exists() && !restoreTarget.exists()) {
                    if (!previous.renameTo(restoreTarget)) {
                        Log.e(TAG, "Could not restore previous model file: " + previous.name)
                    }
                }
                Log.e(TAG, "Model import failed", error)
                callShell("onModelError", error.message ?: "Model import failed.")
            }
        }
    }

    private fun loadLastModelIfAvailable() {
        if (activityDestroyed || !nativeReady || nativeServerActive()) return
        val savedPath = getPreferences().getString("last_model_path", null) ?: return
        val savedName = getPreferences().getString("last_model_name", File(savedPath).name) ?: File(savedPath).name
        val file = File(savedPath)
        if (file.isFile && file.length() > 0L) {
            callShell("onModelLoading", "Starting " + savedName + "…")
            engineExecutor.execute { startServerForModel(file, readEngineSettings()) }
        }
    }

    private fun buildServerArgs(model: File, settings: JSONObject): Array<String> {
        // Android equivalent of:
        // llama-server --model <file> --host 127.0.0.1 --port 8080
        //   --ctx-size 8192 --n-predict 6000 --temp 0.75
        //   --top-p 0.9 --repeat-penalty 1.1
        return arrayOf(
            "llama-server",
            "--model", model.absolutePath,
            "--host", "127.0.0.1",
            "--port", SERVER_PORT.toString(),
            "--ctx-size", settings.optInt("contextSize", 8192).toString(),
            "--n-predict", settings.optInt("predictTokens", 6000).toString(),
            "--temp", settings.optDouble("temperature", 0.75).toString(),
            "--top-p", settings.optDouble("topP", 0.90).toString(),
            "--repeat-penalty", settings.optDouble("repeatPenalty", 1.10).toString(),
            "--threads", settings.optInt("threads", 4).toString(),
            "--threads-batch", settings.optInt("threadsBatch", 4).toString()
        )
    }

    private fun startServerForModel(model: File, settings: JSONObject) {
        if (activityDestroyed) return
        if (!nativeReady) {
            callShell("onServerError", "The embedded llama.cpp server is not available.")
            return
        }
        if (!model.isFile || model.extension.lowercase() != "gguf") {
            callShell("onServerError", "The selected GGUF model file no longer exists.")
            return
        }

        callShell("onServerStarting", model.name)
        try {
            stopServerQuietly()

            val started = nativeStartServer(buildServerArgs(model, settings))
            if (!started) throw IOException("llama-server could not start.")

            if (!waitForServerReady()) {
                stopServerQuietly()
                throw IOException("llama-server did not become ready. Check the model, context size and available RAM.")
            }

            getPreferences().edit()
                .putString("last_model_path", model.absolutePath)
                .putString("last_model_name", model.name)
                .apply()

            callShell("onServerReady", model.name)
        } catch (error: Throwable) {
            Log.e(TAG, "llama-server startup failed", error)
            callShell("onServerError", error.message ?: "llama-server failed to start.")
        }
    }

    private fun waitForServerReady(): Boolean {
        val deadline = SystemClock.elapsedRealtime() + SERVER_START_TIMEOUT_MS
        while (!activityDestroyed && SystemClock.elapsedRealtime() < deadline) {
            if (!nativeServerActive()) return false

            var connection: HttpURLConnection? = null
            try {
                connection = URL(SERVER_HEALTH_URL).openConnection() as HttpURLConnection
                connection.connectTimeout = 700
                connection.readTimeout = 700
                connection.requestMethod = "GET"
                if (connection.responseCode in 200..299) return true
            } catch (_: Throwable) {
                // A refused connection is expected while llama-server loads the GGUF.
            } finally {
                connection?.disconnect()
            }
            Thread.sleep(200)
        }
        return false
    }

    private fun stopServerQuietly() {
        if (!nativeReady) return
        try {
            nativeStopServer()
        } catch (error: Throwable) {
            Log.w(TAG, "llama-server shutdown reported an error", error)
        }
    }

    private fun streamChat(messagesJson: String) {
        var connection: HttpURLConnection? = null
        try {
            if (!nativeServerActive()) throw IOException("The llama.cpp server is not running.")
            val messages = JSONArray(messagesJson)
            if (messages.length() == 0) throw IOException("There is no message to send.")
            val settings = readEngineSettings()
            val payload = JSONObject()
                .put("messages", messages)
                .put("stream", true)
                .put("temperature", settings.optDouble("temperature", 0.75))
                .put("top_p", settings.optDouble("topP", 0.9))
                .put("repeat_penalty", settings.optDouble("repeatPenalty", 1.1))
                .put("max_tokens", settings.optInt("predictTokens", 6000))
            connection = URL("http://127.0.0.1:$SERVER_PORT/v1/chat/completions").openConnection() as HttpURLConnection
            connection.requestMethod = "POST"
            connection.connectTimeout = 10000
            connection.readTimeout = 0
            connection.doOutput = true
            connection.setRequestProperty("Content-Type", "application/json")
            connection.setRequestProperty("Accept", "text/event-stream")
            OutputStreamWriter(connection.outputStream, Charsets.UTF_8).use { it.write(payload.toString()) }
            val code = connection.responseCode
            if (code !in 200..299) {
                val errorBody = (connection.errorStream ?: connection.inputStream).bufferedReader(Charsets.UTF_8).use { it.readText() }
                throw IOException("llama.cpp returned HTTP $code: $errorBody")
            }
            BufferedReader(InputStreamReader(connection.inputStream, Charsets.UTF_8)).use { reader ->
                while (!activityDestroyed) {
                    val line = reader.readLine() ?: break
                    if (!line.startsWith("data:")) continue
                    val data = line.substringAfter("data:").trim()
                    if (data == "[DONE]") break
                    try {
                        val chunk = JSONObject(data)
                        val choices = chunk.optJSONArray("choices") ?: continue
                        val delta = choices.optJSONObject(0)?.optJSONObject("delta") ?: continue
                        val content = delta.opt("content")
                        if (content is String && content.isNotEmpty()) callShell("onChatToken", content)
                    } catch (parseError: Throwable) {
                        Log.w(TAG, "Ignoring malformed chat stream chunk", parseError)
                    }
                }
            }
            callShell("onChatComplete")
        } catch (error: Throwable) {
            Log.e(TAG, "Chat completion failed", error)
            callShell("onChatError", error.message ?: "Chat request failed.")
        } finally {
            connection?.disconnect()
            chatInProgress = false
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

    private fun refreshShell() {
        if (!::webView.isInitialized || !bootPageReady) return
        webView.post {
            webView.evaluateJavascript("window.HamrahApp&&window.HamrahApp.refresh();", null)
        }
    }

    private fun showShellError(message: String) {
        if (!::webView.isInitialized || !bootPageReady) return
        val encoded = JSONObject.quote(message)
        webView.post {
            webView.evaluateJavascript("window.HamrahApp&&window.HamrahApp.showError($encoded);", null)
        }
    }

    private fun callShell(functionName: String, vararg arguments: String) {
        if (activityDestroyed || !::webView.isInitialized || !bootPageReady) return
        val encoded = arguments.joinToString(",") { JSONObject.quote(it) }
        val javascript = "window.HamrahApp&&typeof window.HamrahApp['$functionName']==='function'&&window.HamrahApp['$functionName']($encoded);"
        webView.post { webView.evaluateJavascript(javascript, null) }
    }

    override fun onDestroy() {
        activityDestroyed = true
        bootPageReady = false
        try {
            engineExecutor.execute { stopServerQuietly() }
            engineExecutor.shutdown()
        } catch (error: Throwable) {
            Log.w(TAG, "Could not queue server shutdown", error)
            engineExecutor.shutdownNow()
            Thread({ stopServerQuietly() }, "HamrahAI-Server-Shutdown").start()
        }

        if (::webView.isInitialized) {
            webView.removeJavascriptInterface("HamrahAndroid")
            webView.stopLoading()
            webView.destroy()
        }
        super.onDestroy()
    }
}
