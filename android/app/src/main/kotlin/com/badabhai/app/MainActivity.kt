package com.badabhai.app

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.media.projection.MediaProjectionConfig
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast

private const val REQUEST_CONSENT = 1
private const val REQUEST_PERMISSIONS = 2

class MainActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(buildScreen())
        val notifications = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) arrayOf(Manifest.permission.POST_NOTIFICATIONS) else emptyArray()
        requestPermissions(notifications + Manifest.permission.RECORD_AUDIO, REQUEST_PERMISSIONS)
    }

    @Deprecated("Kept to avoid adding a library for one screen")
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
        val column = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(padding, padding, padding, padding)
            addView(TextView(context).apply { setText(R.string.intro); textSize = 16f })
            addView(button(R.string.start, ::askToShare))
            addView(button(R.string.stop) { stopService(Intent(context, CaptureService::class.java)) })
        }
        return ScrollView(this).apply { fitsSystemWindows = true; addView(column) }
    }

    private fun button(label: Int, onTap: () -> Unit) = Button(this).apply {
        setText(label)
        setOnClickListener { onTap() }
    }

    private fun say(message: Int) = Toast.makeText(this, message, Toast.LENGTH_LONG).show()
}
