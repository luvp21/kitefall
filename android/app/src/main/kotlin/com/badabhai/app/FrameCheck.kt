package com.badabhai.app

private const val BLOCKED_SHARE = 0.98
private const val DARK_CHANNEL_MAX = 4

/** Share of pixels, from 0 to 1, that are practically pure black. */
fun blackShare(pixels: IntArray): Double {
    if (pixels.isEmpty()) return 0.0
    return pixels.count(::isBlack).toDouble() / pixels.size
}

/** Apps that block capture show up as a black window, so an almost fully black frame means blocked. */
fun looksBlocked(pixels: IntArray): Boolean = blackShare(pixels) >= BLOCKED_SHARE

private fun isBlack(argb: Int): Boolean {
    val red = argb shr 16 and 0xFF
    val green = argb shr 8 and 0xFF
    val blue = argb and 0xFF
    return maxOf(red, green, blue) <= DARK_CHANNEL_MAX
}
