package com.hieule.slidequangcaotv

import android.view.KeyEvent
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * Unit tests for KeyMapper (plain-int API, no Robolectric needed).
 * Run: ./gradlew testDebugUnitTest
 */
class KeyMapperTest {

    private fun down(keyCode: Int, repeatCount: Int = 0): Int? =
        KeyMapper.mapKey(KeyEvent.ACTION_DOWN, keyCode, repeatCount)

    @Test
    fun arrowsMapToCodes() {
        assertEquals(38, down(KeyEvent.KEYCODE_DPAD_UP))
        assertEquals(40, down(KeyEvent.KEYCODE_DPAD_DOWN))
        assertEquals(37, down(KeyEvent.KEYCODE_DPAD_LEFT))
        assertEquals(39, down(KeyEvent.KEYCODE_DPAD_RIGHT))
    }

    @Test
    fun heldArrowsRepeatButOtherKeysDoNot() {
        assertEquals(38, down(KeyEvent.KEYCODE_DPAD_UP, repeatCount = 3))
        assertEquals(40, down(KeyEvent.KEYCODE_DPAD_DOWN, repeatCount = 1))
        assertNull(down(KeyEvent.KEYCODE_BACK, repeatCount = 1))
        assertNull(down(KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, repeatCount = 1))
        assertNull(down(KeyEvent.KEYCODE_PROG_BLUE, repeatCount = 1))
    }

    @Test
    fun backMapsToBack() {
        assertEquals(10009, down(KeyEvent.KEYCODE_BACK))
    }

    @Test
    fun mediaKeysMapToSlideshowControls() {
        // Play/pause = OK (13 is ENTER; the web app treats 10252 the same).
        assertEquals(10252, down(KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE))
        assertEquals(415, down(KeyEvent.KEYCODE_MEDIA_PLAY))
        assertEquals(19, down(KeyEvent.KEYCODE_MEDIA_PAUSE))
        // Stop also just pauses the slideshow.
        assertEquals(19, down(KeyEvent.KEYCODE_MEDIA_STOP))
        // Next / previous step through photos (10233 / 10232, which
        // app.js treats exactly like RIGHT / LEFT).
        assertEquals(10233, down(KeyEvent.KEYCODE_MEDIA_NEXT))
        assertEquals(10232, down(KeyEvent.KEYCODE_MEDIA_PREVIOUS))
        assertEquals(10233, down(KeyEvent.KEYCODE_MEDIA_FAST_FORWARD))
        assertEquals(10232, down(KeyEvent.KEYCODE_MEDIA_REWIND))
    }

    @Test
    fun blueOpensSettingsButOtherColourKeysAreNotMapped() {
        // BLUE (403) opens the rate settings — for remotes that have colour
        // buttons; the Xiaomi remote does not, so a long OK press is the
        // other way in (see OkPressTracker). The rest are left alone.
        assertEquals(403, down(KeyEvent.KEYCODE_PROG_BLUE))
        assertNull(down(KeyEvent.KEYCODE_PROG_RED))
        assertNull(down(KeyEvent.KEYCODE_PROG_YELLOW))
        assertNull(down(KeyEvent.KEYCODE_MENU))
    }

    @Test
    fun okKeysAreNotMappedHere() {
        // The Activity owns DPAD_CENTER / ENTER (OK = pause / resume).
        assertNull(down(KeyEvent.KEYCODE_DPAD_CENTER))
        assertNull(down(KeyEvent.KEYCODE_ENTER))
    }

    @Test
    fun actionUpAndUnrelatedKeysReturnNull() {
        assertNull(KeyMapper.mapKey(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_DPAD_UP, 0))
        assertNull(down(KeyEvent.KEYCODE_VOLUME_UP))
        assertNull(down(KeyEvent.KEYCODE_VOLUME_DOWN))
        assertNull(down(KeyEvent.KEYCODE_HOME))
        assertNull(down(KeyEvent.KEYCODE_BUTTON_A))
    }
}
