package com.badabhai.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FrameCheckTest {
    private val black = 0xFF000000.toInt()
    private val white = 0xFFFFFFFF.toInt()
    private val darkGrey = 0xFF121212.toInt()

    @Test
    fun `black frame is reported as blocked`() = assertTrue(looksBlocked(IntArray(1000) { black }))

    @Test
    fun `dark mode grey is not reported as blocked`() = assertFalse(looksBlocked(IntArray(1000) { darkGrey }))

    @Test
    fun `black screen with some text is not reported as blocked`() =
        assertFalse(looksBlocked(IntArray(1000) { if (it < 50) white else black }))

    @Test
    fun `black share counts only black pixels`() =
        assertEquals(0.5, blackShare(intArrayOf(black, white)), 0.0)

    @Test
    fun `empty frame has no black share`() = assertEquals(0.0, blackShare(IntArray(0)), 0.0)
}
