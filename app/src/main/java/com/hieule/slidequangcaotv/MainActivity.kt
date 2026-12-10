package com.hieule.slidequangcaotv

import android.annotation.SuppressLint
import android.app.Activity
import android.graphics.Color
import android.os.Bundle
import android.util.Log
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.webkit.ConsoleMessage
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient

/**
 * Single-activity Android TV app: a fullscreen photo slideshow, nothing
 * else — no YouTube, no music, no menu. The slideshow itself is a small
 * web app (assets/www) running inside a WebView; this Activity provides
 * the native Android TV shell around it:
 *
 *  - serves the web files from a localhost HTTP server so the page has a
 *    real http origin (see AssetHttpServer),
 *  - if that server cannot start (or the page fails to load from it), falls
 *    back to loading the same files from file:///android_asset/ so a server
 *    failure can never leave a silent black screen — the bundled fallback
 *    photos and the visible error text in the web app work from either
 *    origin,
 *  - translates Android remote keys into the key codes the web app
 *    understands (see KeyMapper) and forwards them via
 *    `window.__slideKey(code)` (see assets/www/js/android.js),
 *  - keeps the screen on while the app is in the foreground so the
 *    slideshow runs all day.
 *
 * What this Activity deliberately does NOT do: it never re-implements the
 * slideshow — that logic lives in the web app. When the user leaves the
 * app (HOME key) Android pauses the WebView; that is normal Android
 * behaviour and the app must stay in the foreground.
 */
class MainActivity : Activity() {

    companion object {
        private const val TAG = "SlideQuangCaoTV"
    }

    private lateinit var webView: WebView
    private lateinit var server: AssetHttpServer

    /**
     * Tells a short OK press (pause / resume) from a long OK press (open
     * the rate settings). The Xiaomi remote has no colour/menu button, so
     * holding OK is the way into settings; remotes that do have a BLUE
     * button get the same via KeyMapper.
     */
    private val okTracker = OkPressTracker()

    /** True once index.html has finished loading (before that, no JS runs). */
    private var pageLoaded = false

    /**
     * True once the page is loading from file:///android_asset/ instead of
     * the localhost server (either because the server failed to start, or
     * because the localhost load failed and onReceivedError retried).
     * Guards the one-shot retry so a failing file:// load cannot loop.
     */
    private var loadedFromFileFallback = false

    /** Direct asset URL used when the localhost server is unavailable. */
    private val fileFallbackUrl = "file:///android_asset/www/index.html"

    @SuppressLint("SetJavaScriptEnabled")
    @Suppress("DEPRECATION") // systemUiVisibility still works on API 28-34;
    // WindowInsetsController needs AndroidX, which this app avoids.
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        window.decorView.systemUiVisibility =
            View.SYSTEM_UI_FLAG_FULLSCREEN or
                View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY

        server = AssetHttpServer(this)
        // If the localhost server cannot start (bind failure, missing
        // permission, ...), do NOT crash and do NOT load a dead URL: fall
        // back to the same files from file:///android_asset/. The web app
        // works from either origin (relative image paths, https fetches).
        val serverAvailable = try {
            server.start()
            server.port != 0
        } catch (e: Exception) {
            Log.w(TAG, "local asset server failed to start, using file:// fallback", e)
            false
        }

        webView = WebView(this)
        webView.setBackgroundColor(Color.BLACK)
        with(webView.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            cacheMode = WebSettings.LOAD_DEFAULT
            setSupportZoom(false)
            builtInZoomControls = false
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(false)
        }
        webView.webChromeClient = object : WebChromeClient() {
            override fun onConsoleMessage(message: ConsoleMessage): Boolean {
                Log.d("SlideWeb", "${message.message()} (${message.sourceId()}:${message.lineNumber()})")
                return true
            }
        }
        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest
            ): Boolean = false // keep every navigation inside the WebView

            override fun onReceivedError(
                view: WebView,
                request: WebResourceRequest,
                error: WebResourceError
            ) {
                Log.w(TAG, "page error ${request.url}: ${error.description}")
                // The main page failed to load from the localhost server
                // (the server died after start, or the load was blocked):
                // retry once from file:///android_asset/ instead of leaving
                // a silent black screen. Sub-resource errors are ignored.
                if (request.isForMainFrame && !loadedFromFileFallback) {
                    loadedFromFileFallback = true
                    Log.w(TAG, "retrying page load from $fileFallbackUrl")
                    view.loadUrl(fileFallbackUrl)
                }
            }

            override fun onPageFinished(view: WebView, url: String) {
                pageLoaded = true
            }
        }
        webView.addJavascriptInterface(SlideBridge(this), "SlideBridge")
        if (BuildConfig.DEBUG) {
            WebView.setWebContentsDebuggingEnabled(true)
        }

        setContentView(webView)
        if (serverAvailable) {
            webView.loadUrl(server.baseUrl + "index.html")
            Log.i(TAG, "loading ${server.baseUrl}index.html")
        } else {
            loadedFromFileFallback = true
            webView.loadUrl(fileFallbackUrl)
            Log.i(TAG, "loading $fileFallbackUrl (localhost server unavailable)")
        }
    }

    override fun onResume() {
        super.onResume()
        if (::webView.isInitialized) webView.onResume()
    }

    override fun onPause() {
        if (::webView.isInitialized) webView.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        if (::webView.isInitialized) {
            webView.stopLoading()
            webView.destroy()
        }
        if (::server.isInitialized) server.stop()
        super.onDestroy()
    }

    /** Forwards one translated key code to the web app. */
    private fun forwardKey(code: Int) {
        if (!::webView.isInitialized) return
        webView.evaluateJavascript("window.__slideKey && window.__slideKey($code);", null)
    }

    private fun isOkKey(keyCode: Int): Boolean =
        keyCode == KeyEvent.KEYCODE_DPAD_CENTER || keyCode == KeyEvent.KEYCODE_ENTER

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        // OK (DPAD_CENTER / ENTER): a short press pauses / resumes, a
        // long press (held ~0.7s) opens the rate settings. The decision is
        // made on release (or while held, once the threshold is crossed),
        // so a long press never also toggles pause.
        if (isOkKey(event.keyCode)) {
            when (event.action) {
                KeyEvent.ACTION_DOWN -> {
                    if (okTracker.onDown(event.eventTime, event.repeatCount)
                        == OkPressTracker.Outcome.LONG_PRESS
                    ) {
                        forwardKey(KeyMapper.SETTINGS)
                    }
                }
                KeyEvent.ACTION_UP -> {
                    // A cancelled key-up (FLAG_CANCELED) means the system
                    // took the key away: forget the press, do nothing.
                    if (event.flags and KeyEvent.FLAG_CANCELED != 0) {
                        okTracker.onCancel()
                    } else {
                        when (okTracker.onUp(event.eventTime)) {
                            OkPressTracker.Outcome.SHORT_PRESS -> forwardKey(KeyMapper.ENTER)
                            OkPressTracker.Outcome.LONG_PRESS -> forwardKey(KeyMapper.SETTINGS)
                            else -> { /* already fired while held, or stray up */ }
                        }
                    }
                }
            }
            return true
        }

        if (event.action == KeyEvent.ACTION_DOWN) {
            val code = KeyMapper.mapKey(
                event.action, event.keyCode, event.repeatCount
            )
            if (code != null) {
                // BACK before the page has loaded: no JS can answer it yet,
                // so exit instead of swallowing the press.
                if (event.keyCode == KeyEvent.KEYCODE_BACK && !pageLoaded) {
                    finish()
                    return true
                }
                forwardKey(code)
                return true
            }
        }
        return super.dispatchKeyEvent(event)
    }
}
