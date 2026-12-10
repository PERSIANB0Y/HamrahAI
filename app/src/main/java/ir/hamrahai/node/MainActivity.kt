package ir.hamrahai.node

import android.app.Activity
import android.os.Bundle
import android.graphics.Color
import android.util.Log
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient

class MainActivity : Activity() {

    private lateinit var webView: WebView
    private var nativeReady = false

    private external fun nativeLlamaInfo(): String

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.statusBarColor = Color.rgb(8, 13, 25)
        window.navigationBarColor = Color.rgb(8, 13, 25)

        try {
            System.loadLibrary("hamrahai-native")
            nativeReady = true

            val info = nativeLlamaInfo()
            Log.i("HamrahAI", "llama.cpp loaded successfully")
            Log.i("HamrahAI", info)

        } catch (e: UnsatisfiedLinkError) {
            Log.e("HamrahAI", "Native library loading failed", e)
        } catch (e: Exception) {
            Log.e("HamrahAI", "Native initialization failed", e)
        }

        webView = WebView(this).apply {
            setBackgroundColor(Color.rgb(8, 13, 25))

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

            webViewClient = WebViewClient()
            webChromeClient = WebChromeClient()

            loadUrl("file:///android_asset/index.html")
        }

        setContentView(webView)
    }

    override fun onDestroy() {
        if (::webView.isInitialized) {
            webView.destroy()
        }
        super.onDestroy()
    }
}
