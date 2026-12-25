package com.badabhai.app

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.graphics.BitmapFactory
import android.media.projection.MediaProjectionConfig
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.View
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast

private const val REQUEST_CONSENT = 1
private const val REQUEST_NOTIFICATIONS = 2
private const val PREVIEW_SAMPLE = 3
private const val MAX_PREVIEWS = 8

class MainActivity : Activity() {
    private val shots by lazy { ShotStore(this) }
    private lateinit var previews: LinearLayout

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(buildScreen())
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQUEST_NOTIFICATIONS)
        }
    }

    override fun onResume() {
        super.onResume()
        showPreviews()
    }

    @Deprecated("Kept to avoid adding a library to this test build")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != REQUEST_CONSENT) return
        if (resultCode != RESULT_OK || data == null) {
            say(R.string.consent_denied)
            return
        }
        startForegroundService(CaptureService.startIntent(this, data))
    }

    private fun askToShare() {
        if (!Settings.canDrawOverlays(this)) {
            say(R.string.need_overlay)
            startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
            return
        }
        val manager = getSystemService(MediaProjectionManager::class.java)
        val request = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            // Whole screen, so one approval covers every shopping app in the session.
            manager.createScreenCaptureIntent(MediaProjectionConfig.createConfigForDefaultDisplay())
        } else {
            manager.createScreenCaptureIntent()
        }
        @Suppress("DEPRECATION")
        startActivityForResult(request, REQUEST_CONSENT)
    }

    private fun buildScreen(): View {
        val padding = (20 * resources.displayMetrics.density).toInt()
        previews = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val column = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(padding, padding, padding, padding)
            addView(TextView(context).apply { setText(R.string.intro); textSize = 16f })
            addView(button(R.string.start, ::askToShare))
            addView(button(R.string.stop) { stopService(Intent(context, CaptureService::class.java)) })
            addView(button(R.string.delete_all) { shots.deleteAll(); showPreviews() })
            addView(previews)
        }
        return ScrollView(this).apply { fitsSystemWindows = true; addView(column) }
    }

    private fun button(label: Int, onTap: () -> Unit) = Button(this).apply {
        setText(label)
        setOnClickListener { onTap() }
    }

    private fun showPreviews() {
        previews.removeAllViews()
        val options = BitmapFactory.Options().apply { inSampleSize = PREVIEW_SAMPLE }
        shots.newestFirst().take(MAX_PREVIEWS).forEach { file ->
            previews.addView(ImageView(this).apply {
                setImageBitmap(BitmapFactory.decodeFile(file.path, options))
                adjustViewBounds = true
            })
        }
    }

    private fun say(message: Int) = Toast.makeText(this, message, Toast.LENGTH_LONG).show()
}
