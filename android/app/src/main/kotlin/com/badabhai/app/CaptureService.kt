package com.badabhai.app

import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.Log
import android.view.Display
import android.hardware.display.DisplayManager
import android.util.DisplayMetrics
import android.widget.Toast

private const val TAG = "BadaBhai"
private const val CHANNEL_ID = "sharing"
private const val NOTIFICATION_ID = 1
private const val ACTION_STOP = "com.badabhai.app.STOP"
private const val EXTRA_CONSENT = "consent"
private const val BUBBLE_HIDE_MS = 400L

/** Runs while the user shares their screen, and looks at it only when the bubble is tapped. */
class CaptureService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private var projection: MediaProjection? = null
    private var grabber: ScreenGrabber? = null
    private var bubble: Bubble? = null
    private var panel: Panel? = null
    private val cleaner by lazy { ScreenCleaner() }
    private var isLooking = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopSelf()
            return START_NOT_STICKY
        }
        val consent = intent?.let(::readConsent)
        if (consent == null || projection != null) return START_NOT_STICKY
        try {
            startSharing(consent)
        } catch (e: RuntimeException) {
            Log.e(TAG, "Could not start screen sharing", e)
            say(R.string.start_failed)
            stopSelf()
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        bubble?.remove()
        panel?.destroy()
        cleaner.close()
        grabber?.close()
        projection?.stop()
        super.onDestroy()
    }

    private fun startSharing(consent: Intent) {
        // Android requires the foreground notification before the projection is created.
        startForeground(NOTIFICATION_ID, buildNotification(), foregroundTypes())
        val active = checkNotNull(
            getSystemService(MediaProjectionManager::class.java).getMediaProjection(Activity.RESULT_OK, consent),
        )
        projection = active
        active.registerCallback(object : MediaProjection.Callback() {
            override fun onStop() = stopSelf()
        }, handler)
        val metrics = realScreen()
        grabber = ScreenGrabber(active, metrics.widthPixels, metrics.heightPixels, metrics.densityDpi, handler)
        panel = Panel(this, metrics.heightPixels, onClosed = { bubble?.setVisible(true) }, onUnreachable = { say(R.string.result_offline) })
        bubble = Bubble(this, ::look).also { it.show() }
    }

    /** The microphone is only needed to answer by voice, so sharing also works without it. */
    private fun foregroundTypes(): Int {
        val canListen = checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        val sharing = ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
        return if (canListen && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) sharing or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE else sharing
    }

    /** Hides the bubble, takes one picture, covers private details, and only then lets Bada Bhai see it. */
    private fun look() {
        if (isLooking) return
        isLooking = true
        bubble?.setVisible(false)
        handler.postDelayed({
            val shot = grabber?.grab()
            when {
                shot == null -> stopLooking(R.string.result_no_frame)
                looksBlocked(middlePixels(shot)) -> stopLooking(R.string.result_blocked)
                else -> show(shot)
            }
        }, BUBBLE_HIDE_MS)
    }

    private fun show(shot: Bitmap) {
        panel?.open()
        cleaner.clean(
            shot,
            onDone = { clean ->
                isLooking = false
                if (panel?.isOpen == true) panel?.showCart(clean)
            },
            onFailed = { e ->
                Log.e(TAG, "Could not check the screen for private details, so nothing was sent", e)
                panel?.close()
                stopLooking(R.string.result_failed)
            },
        )
    }

    private fun stopLooking(message: Int) {
        isLooking = false
        bubble?.setVisible(true)
        say(message)
    }

    /** Skips the top and bottom, where system bars stay visible even when an app blocks capture. */
    private fun middlePixels(shot: Bitmap): IntArray {
        val top = shot.height / 8
        val rows = shot.height * 3 / 4
        return IntArray(shot.width * rows).also { shot.getPixels(it, 0, shot.width, 0, top, shot.width, rows) }
    }

    @Suppress("DEPRECATION") // Still the simplest way to get the full screen size from a service.
    private fun realScreen(): DisplayMetrics {
        val screen = getSystemService(DisplayManager::class.java).getDisplay(Display.DEFAULT_DISPLAY)
        return DisplayMetrics().also(screen::getRealMetrics)
    }

    private fun buildNotification(): Notification {
        getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CHANNEL_ID, getString(R.string.channel), NotificationManager.IMPORTANCE_LOW),
        )
        val stop = PendingIntent.getService(this, 0, stopIntent(this), PendingIntent.FLAG_IMMUTABLE)
        return Notification.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_bhai)
            .setContentTitle(getString(R.string.sharing))
            .setOngoing(true)
            .addAction(Notification.Action.Builder(null, getString(R.string.stop), stop).build())
            .build()
    }

    private fun say(message: Int) = Toast.makeText(this, message, Toast.LENGTH_LONG).show()

    @Suppress("DEPRECATION") // The typed version only exists from Android 13.
    private fun readConsent(intent: Intent): Intent? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableExtra(EXTRA_CONSENT, Intent::class.java)
        } else {
            intent.getParcelableExtra(EXTRA_CONSENT)
        }

    companion object {
        fun startIntent(context: Context, consent: Intent): Intent =
            Intent(context, CaptureService::class.java).putExtra(EXTRA_CONSENT, consent)

        fun stopIntent(context: Context): Intent =
            Intent(context, CaptureService::class.java).setAction(ACTION_STOP)
    }
}
