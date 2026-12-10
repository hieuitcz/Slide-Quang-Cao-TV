package com.hieule.slidequangcaotv

import android.view.KeyEvent

/**
 * Distinguishes a short OK press (pause / resume) from a long OK press
 * (open the rate settings) on a TV remote.
 *
 * The Xiaomi remote has no colour or menu button, so the settings screen
 * is opened by HOLDING OK. Android delivers ACTION_DOWN once, then repeats
 * (repeatCount > 0) while the key is held, then ACTION_UP on release; some
 * remotes do not repeat at all, so the hold is also measured on release.
 * This class is pure (takes plain ints / event times) so unit tests can
 * drive it without Robolectric; the Activity feeds it the OK key events.
 *
 * Outcomes:
 * - [Outcome.SHORT_PRESS] — released before [longPressMs]: pause/resume.
 * - [Outcome.LONG_PRESS] — held for [longPressMs] or more: open settings.
 *   Fires once, either when a repeat crosses the threshold (while still
 *   held) or on release if the remote never repeated.
 * - [Outcome.NONE] — nothing to do (initial down, or an up after a long
 *   press already fired).
 */
class OkPressTracker(private val longPressMs: Long = 700) {

    enum class Outcome { NONE, SHORT_PRESS, LONG_PRESS }

    private var downAt: Long = -1
    private var longFired: Boolean = false

    /**
     * Feed an ACTION_DOWN for the OK key. `eventTime` is
     * [KeyEvent.getEventTime] (uptime millis); `repeatCount` is
     * [KeyEvent.getRepeatCount].
     */
    fun onDown(eventTime: Long, repeatCount: Int): Outcome {
        if (repeatCount == 0) {
            downAt = eventTime
            longFired = false
            return Outcome.NONE
        }
        if (downAt >= 0 && !longFired && eventTime - downAt >= longPressMs) {
            longFired = true
            return Outcome.LONG_PRESS
        }
        return Outcome.NONE
    }

    /** Feed an ACTION_UP for the OK key. */
    fun onUp(eventTime: Long): Outcome {
        if (downAt < 0) return Outcome.NONE
        val held = eventTime - downAt
        downAt = -1
        if (longFired) return Outcome.NONE // already fired while held
        return if (held >= longPressMs) Outcome.LONG_PRESS else Outcome.SHORT_PRESS
    }

    /** Feed an ACTION_CANCEL (the system took the key away): forget the press. */
    fun onCancel() {
        downAt = -1
        longFired = false
    }
}
