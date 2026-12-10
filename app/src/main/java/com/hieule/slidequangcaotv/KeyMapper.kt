package com.hieule.slidequangcaotv

import android.view.KeyEvent

/**
 * Translates Android TV remote keys into the key codes the slideshow web
 * app (assets/www/js/app.js) understands.
 *
 * Codes used by app.js: ENTER 13, BACK 10009, LEFT 37, RIGHT 39, media
 * keys 19/415 and 10232/10233/10252. Android delivers its own KeyEvent
 * codes instead (DPAD_LEFT = 21, BACK = 4, ...), so the Activity calls
 * [mapKey] for every key event and forwards the result to the WebView via
 * `window.__slideKey(code)` (see assets/www/js/android.js).
 *
 * Only the keys the slideshow needs are mapped: arrows, BACK, the media
 * keys (play/pause = OK, next/previous = next/previous photo), and BLUE
 * (opens the rate settings; the Activity also translates a long OK press
 * to the same code, since the Xiaomi remote has no colour buttons).
 * Everything else (volume, home, other colour buttons, ...) is left to
 * Android.
 */
object KeyMapper {

    /** Codes the web app understands. */
    const val ENTER = 13
    const val BACK = 10009
    const val LEFT = 37
    const val UP = 38
    const val RIGHT = 39
    const val DOWN = 40
    const val SETTINGS = 403 // BLUE colour key; also the long-press OK code
    const val MEDIA_PAUSE = 19
    const val MEDIA_PLAY = 415
    const val MEDIA_TRACK_PREV = 10232
    const val MEDIA_TRACK_NEXT = 10233
    const val MEDIA_PLAY_PAUSE = 10252

    /**
     * Maps one Android key event to a code for the web app, or null when
     * the key is not for the app (volume, home, ...). Only ACTION_DOWN is
     * mapped. Held arrow keys repeat (repeatCount > 0) and are forwarded
     * so holding ←/→ steps through photos; other held keys are not
     * repeated.
     *
     * Takes plain ints instead of a KeyEvent so unit tests can call it
     * without Robolectric (framework KeyEvent constructors are stubs on
     * the JVM). The Activity passes event.action / event.keyCode /
     * event.repeatCount.
     *
     * DPAD_CENTER / ENTER are NOT mapped here: the Activity owns them
     * (OK = pause / resume, see MainActivity).
     */
    fun mapKey(action: Int, keyCode: Int, repeatCount: Int): Int? {
        if (action != KeyEvent.ACTION_DOWN) return null
        if (repeatCount > 0) {
            // Only arrows repeat while held.
            return when (keyCode) {
                KeyEvent.KEYCODE_DPAD_UP -> UP
                KeyEvent.KEYCODE_DPAD_DOWN -> DOWN
                KeyEvent.KEYCODE_DPAD_LEFT -> LEFT
                KeyEvent.KEYCODE_DPAD_RIGHT -> RIGHT
                else -> null
            }
        }
        return when (keyCode) {
            KeyEvent.KEYCODE_DPAD_UP -> UP
            KeyEvent.KEYCODE_DPAD_DOWN -> DOWN
            KeyEvent.KEYCODE_DPAD_LEFT -> LEFT
            KeyEvent.KEYCODE_DPAD_RIGHT -> RIGHT
            KeyEvent.KEYCODE_BACK -> BACK
            // BLUE opens the rate settings (for remotes that have colour
            // buttons; the Xiaomi remote does not, so the Activity also
            // translates a long OK press to SETTINGS).
            KeyEvent.KEYCODE_PROG_BLUE -> SETTINGS
            KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> MEDIA_PLAY_PAUSE
            KeyEvent.KEYCODE_MEDIA_PLAY -> MEDIA_PLAY
            KeyEvent.KEYCODE_MEDIA_PAUSE,
            KeyEvent.KEYCODE_MEDIA_STOP -> MEDIA_PAUSE
            KeyEvent.KEYCODE_MEDIA_NEXT,
            KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> MEDIA_TRACK_NEXT
            KeyEvent.KEYCODE_MEDIA_PREVIOUS,
            KeyEvent.KEYCODE_MEDIA_REWIND -> MEDIA_TRACK_PREV
            else -> null
        }
    }
}
