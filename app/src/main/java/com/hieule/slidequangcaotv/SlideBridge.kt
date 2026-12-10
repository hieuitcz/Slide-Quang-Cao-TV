package com.hieule.slidequangcaotv

import android.webkit.JavascriptInterface

/**
 * JavaScript bridge exposed to the web app as `window.SlideBridge`.
 * Kept minimal on purpose: the only thing the page needs from native code
 * is to exit the app (double BACK). Everything else — the slideshow —
 * lives in the web app.
 */
class SlideBridge(private val activity: MainActivity) {

    /** Called by js/android.js when the user presses BACK twice. */
    @JavascriptInterface
    fun exitApp() {
        activity.runOnUiThread { activity.finish() }
    }
}
