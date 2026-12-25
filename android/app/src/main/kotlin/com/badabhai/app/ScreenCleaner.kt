package com.badabhai.app

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.util.Base64
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.devanagari.DevanagariTextRecognizerOptions
import java.io.ByteArrayOutputStream

private const val SENT_WIDTH = 900
private const val JPEG_QUALITY = 80

/** What may leave the phone: a small JPEG with private details already painted over. */
class CleanShot(val dataUrl: String, val hiddenCount: Int)

/** Covers private details on the phone itself. If the text cannot be read, nothing is sent. */
class ScreenCleaner {
    private val recognizer = TextRecognition.getClient(DevanagariTextRecognizerOptions.Builder().build())

    fun clean(shot: Bitmap, onDone: (CleanShot) -> Unit, onFailed: (Exception) -> Unit) {
        recognizer.process(InputImage.fromBitmap(shot, 0))
            .addOnSuccessListener { text ->
                try {
                    val boxes = boxesToHide(text.lines(), shot.width)
                    onDone(CleanShot(cover(shot, boxes).toDataUrl(), boxes.size))
                } catch (e: RuntimeException) {
                    onFailed(e)
                }
            }
            .addOnFailureListener(onFailed)
    }

    fun close() = recognizer.close()

    private fun Text.lines(): List<TextLine> = textBlocks.flatMap { it.lines }.mapNotNull { line ->
        line.boundingBox?.let { TextLine(line.text, it.left, it.top, it.right, it.bottom) }
    }

    private fun cover(shot: Bitmap, boxes: List<Box>): Bitmap {
        val covered = shot.copy(Bitmap.Config.ARGB_8888, true)
        val canvas = Canvas(covered)
        val ink = Paint().apply { color = Color.BLACK }
        boxes.forEach { canvas.drawRect(it.left.toFloat(), it.top.toFloat(), it.right.toFloat(), it.bottom.toFloat(), ink) }
        return covered
    }

    private fun Bitmap.toDataUrl(): String {
        val small = if (width <= SENT_WIDTH) this else Bitmap.createScaledBitmap(this, SENT_WIDTH, height * SENT_WIDTH / width, true)
        val bytes = ByteArrayOutputStream().also { small.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, it) }
        return "data:image/jpeg;base64," + Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP)
    }
}
