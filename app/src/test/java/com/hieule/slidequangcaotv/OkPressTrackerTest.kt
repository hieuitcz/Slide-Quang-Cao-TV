package com.hieule.slidequangcaotv

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * Unit tests for OkPressTracker (pure logic, no Robolectric needed):
 * a short OK press pauses/resumes, a long OK press (~0.7s) opens the
 * rate settings. Times are fake event times (uptime millis).
 * Run: ./gradlew testDebugUnitTest
 */
class OkPressTrackerTest {

    @Test
    fun shortPressFiresOnRelease() {
        val t = OkPressTracker()
        assertEquals(OkPressTracker.Outcome.NONE, t.onDown(1000, 0))
        assertEquals(OkPressTracker.Outcome.SHORT_PRESS, t.onUp(1100))
    }

    @Test
    fun longPressFiresWhileHeldOnRepeat() {
        val t = OkPressTracker()
        assertEquals(OkPressTracker.Outcome.NONE, t.onDown(1000, 0))
        assertEquals(OkPressTracker.Outcome.NONE, t.onDown(1400, 1)) // 400ms: too soon
        assertEquals(OkPressTracker.Outcome.LONG_PRESS, t.onDown(1800, 5)) // 800ms: fires
        assertEquals(OkPressTracker.Outcome.NONE, t.onDown(2000, 9)) // fires only once
        assertEquals(OkPressTracker.Outcome.NONE, t.onUp(2100)) // up after a fired long press: nothing
    }

    @Test
    fun longPressFiresOnReleaseWithoutRepeats() {
        // Some remotes never repeat: the hold is measured on release.
        val t = OkPressTracker()
        assertEquals(OkPressTracker.Outcome.NONE, t.onDown(1000, 0))
        assertEquals(OkPressTracker.Outcome.LONG_PRESS, t.onUp(2000))
    }

    @Test
    fun boundaryIs700ms() {
        val t = OkPressTracker()
        t.onDown(1000, 0)
        assertEquals(OkPressTracker.Outcome.SHORT_PRESS, t.onUp(1699))
        val t2 = OkPressTracker()
        t2.onDown(1000, 0)
        assertEquals(OkPressTracker.Outcome.LONG_PRESS, t2.onUp(1700))
    }

    @Test
    fun cancelForgetsThePress() {
        val t = OkPressTracker()
        t.onDown(1000, 0)
        t.onCancel()
        assertEquals(OkPressTracker.Outcome.NONE, t.onUp(1100))
    }

    @Test
    fun twoShortPressesInARow() {
        val t = OkPressTracker()
        t.onDown(1000, 0)
        assertEquals(OkPressTracker.Outcome.SHORT_PRESS, t.onUp(1100))
        t.onDown(2000, 0)
        assertEquals(OkPressTracker.Outcome.SHORT_PRESS, t.onUp(2100))
    }

    @Test
    fun upWithoutDownIsNone() {
        val t = OkPressTracker()
        assertEquals(OkPressTracker.Outcome.NONE, t.onUp(1000))
    }

    @Test
    fun customThresholdIsHonoured() {
        val t = OkPressTracker(longPressMs = 1000)
        t.onDown(1000, 0)
        assertEquals(OkPressTracker.Outcome.SHORT_PRESS, t.onUp(1500))
        val t2 = OkPressTracker(longPressMs = 1000)
        t2.onDown(1000, 0)
        assertEquals(OkPressTracker.Outcome.LONG_PRESS, t2.onUp(2000))
    }
}
