package com.badabhai.app

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.PixelFormat
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.WindowManager
import android.widget.ImageView
import kotlin.math.hypot

private const val BUBBLE_DP = 60
private const val START_Y_DP = 220

/** The floating button. Drag to move it, tap to capture. */
class Bubble(private val context: Context, private val onTap: () -> Unit) {
    private val windows = context.getSystemService(WindowManager::class.java)
    private val density = context.resources.displayMetrics.density
    private val size = (BUBBLE_DP * density).toInt()
    private val params = WindowManager.LayoutParams(
        size, size,
        WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
        PixelFormat.TRANSLUCENT,
    ).apply {
        gravity = Gravity.TOP or Gravity.START
        y = (START_Y_DP * density).toInt()
    }
    private val view = ImageView(context).apply {
        setImageResource(R.drawable.ic_bhai)
        contentDescription = context.getString(R.string.bubble)
        setOnClickListener { onTap() }
    }

    fun show() {
        makeDraggable()
        windows.addView(view, params)
    }

    fun setVisible(isVisible: Boolean) {
        view.visibility = if (isVisible) View.VISIBLE else View.INVISIBLE
    }

    fun remove() {
        if (view.isAttachedToWindow) windows.removeView(view)
    }

    @SuppressLint("ClickableViewAccessibility") // Taps still go through performClick.
    private fun makeDraggable() {
        val slop = ViewConfiguration.get(context).scaledTouchSlop
        var downX = 0f
        var downY = 0f
        var startX = 0
        var startY = 0
        var isDragging = false
        view.setOnTouchListener { touched, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    downX = event.rawX
                    downY = event.rawY
                    startX = params.x
                    startY = params.y
                    isDragging = false
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = event.rawX - downX
                    val dy = event.rawY - downY
                    isDragging = isDragging || hypot(dx, dy) > slop
                    if (isDragging) {
                        params.x = startX + dx.toInt()
                        params.y = startY + dy.toInt()
                        windows.updateViewLayout(view, params)
                    }
                }
                MotionEvent.ACTION_UP -> if (!isDragging) touched.performClick()
            }
            true
        }
    }
}
