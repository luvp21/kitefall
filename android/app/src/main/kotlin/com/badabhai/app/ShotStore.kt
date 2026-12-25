package com.badabhai.app

import android.content.Context
import android.graphics.Bitmap
import java.io.File
import java.io.IOException

/** Keeps test screenshots in the app's private storage, which other apps cannot read. */
class ShotStore(context: Context) {
    private val folder = File(context.filesDir, "shots")

    fun save(bitmap: Bitmap): File {
        if (!folder.isDirectory && !folder.mkdirs()) throw IOException("Cannot create $folder")
        val file = File(folder, "${System.currentTimeMillis()}.png")
        file.outputStream().use { out ->
            if (!bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)) throw IOException("Cannot write $file")
        }
        return file
    }

    fun newestFirst(): List<File> = folder.listFiles().orEmpty().sortedByDescending { it.name }

    fun deleteAll() = newestFirst().forEach { it.delete() }
}
