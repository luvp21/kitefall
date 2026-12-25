package com.badabhai.app

import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.Image
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.os.Handler

private const val MAX_IMAGES = 3

/** Mirrors the shared screen and keeps only the newest frame in memory. */
class ScreenGrabber(
    projection: MediaProjection,
    private val width: Int,
    private val height: Int,
    densityDpi: Int,
    handler: Handler,
) {
    private var newest: Image? = null
    private val reader = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, MAX_IMAGES)
    private val display: VirtualDisplay?

    init {
        // Android only sends a frame when the screen changes, so the last one has to be kept.
        reader.setOnImageAvailableListener({ source ->
            source.acquireLatestImage()?.let { image ->
                newest?.close()
                newest = image
            }
        }, handler)
        display = projection.createVirtualDisplay(
            "bada-bhai", width, height, densityDpi,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, reader.surface, null, handler,
        )
    }

    fun grab(): Bitmap? {
        val plane = newest?.planes?.firstOrNull() ?: return null
        val paddedWidth = plane.rowStride / plane.pixelStride
        val padded = Bitmap.createBitmap(paddedWidth, height, Bitmap.Config.ARGB_8888)
        plane.buffer.rewind()
        padded.copyPixelsFromBuffer(plane.buffer)
        return Bitmap.createBitmap(padded, 0, 0, width, height)
    }

    fun close() {
        display?.release()
        reader.setOnImageAvailableListener(null, null)
        newest?.close()
        newest = null
        reader.close()
    }
}
