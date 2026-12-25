package com.badabhai.app

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.PixelFormat
import android.net.Uri
import android.os.Build
import android.util.Log
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.WindowInsets
import android.view.WindowManager
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import org.json.JSONObject

private const val TAG = "BadaBhai"
private const val HEIGHT_SHARE = 0.68
private const val CLOSE_SCHEME = "badabhai"
private const val HTTP_ERROR = 400

/** The sheet where Bada Bhai talks, shown over the shopping app. It loads our own web page and nothing else. */
class Panel(private val context: Context, screenHeight: Int, private val onClosed: () -> Unit, private val onUnreachable: () -> Unit) {
    private val windows = context.getSystemService(WindowManager::class.java)
    private val home = Uri.parse(BuildConfig.WEB_URL)
    private var isLoaded = false
    private var hasFailed = false
    private var pending: String? = null
    private val sheetHeight = (screenHeight * HEIGHT_SHARE).toInt()
    private val params = WindowManager.LayoutParams(
        WindowManager.LayoutParams.MATCH_PARENT, sheetHeight,
        WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        // The cart above stays visible and touchable. Windows opened by a service must ask for hardware
        // acceleration, and without it the web view stays blank.
        WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
        PixelFormat.TRANSLUCENT,
    ).apply {
        gravity = Gravity.BOTTOM
        @Suppress("DEPRECATION") // Still what resizes an overlay window for the keyboard.
        softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE
    }
    private val web = createWebView()
    private val frame = object : FrameLayout(context) {
        override fun dispatchKeyEvent(event: KeyEvent): Boolean {
            if (event.keyCode != KeyEvent.KEYCODE_BACK) return super.dispatchKeyEvent(event)
            if (event.action == KeyEvent.ACTION_UP) close()
            return true
        }
    }.apply {
        addView(web)
        setOnApplyWindowInsetsListener { _, insets ->
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) fitAboveKeyboard(insets.isVisible(WindowInsets.Type.ime()))
            insets
        }
    }

    val isOpen get() = frame.visibility == View.VISIBLE

    init {
        // Stays attached and is only hidden, because a web view that is detached and attached again no longer draws.
        frame.visibility = View.GONE
        windows.addView(frame, params)
        load()
    }

    fun open() {
        if (hasFailed) load()
        if (isOpen) return
        params.height = sheetHeight
        windows.updateViewLayout(frame, params)
        frame.visibility = View.VISIBLE
    }

    fun showCart(shot: CleanShot) = tellPage(JSONObject().put("image", shot.dataUrl).put("hidden", shot.hiddenCount).toString())

    /** Also ends the conversation, so his voice and the microphone stop. */
    fun close() {
        if (!isOpen) return
        tellPage("null")
        frame.visibility = View.GONE
        onClosed()
    }

    fun destroy() {
        if (frame.isAttachedToWindow) windows.removeView(frame)
        web.destroy()
    }

    /** A window with a fixed height slides under the keyboard. One that fills the space left over does not. */
    private fun fitAboveKeyboard(isTyping: Boolean) {
        val height = if (isTyping) WindowManager.LayoutParams.MATCH_PARENT else sheetHeight
        if (params.height == height || !isOpen) return
        params.height = height
        windows.updateViewLayout(frame, params)
    }

    private fun load() {
        isLoaded = false
        hasFailed = false
        web.loadUrl(home.toString())
    }

    private fun tellPage(cart: String) {
        if (!isLoaded) {
            pending = cart
            return
        }
        web.evaluateJavascript("window.badaBhaiCart = $cart; window.dispatchEvent(new Event('badabhai:cart'));", null)
    }

    private fun fail(reason: String) {
        Log.e(TAG, "Could not load the panel: $reason")
        hasFailed = true
        pending = null
        if (isOpen) {
            close()
            onUnreachable()
        }
    }

    private fun isOurs(uri: Uri) = uri.scheme == home.scheme && uri.authority == home.authority

    @SuppressLint("SetJavaScriptEnabled") // Only our own page runs here; every other link opens in the browser.
    private fun createWebView() = WebView(context).apply {
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        settings.mediaPlaybackRequiresUserGesture = false // He speaks as soon as he has seen the cart.
        webViewClient = PageClient()
        webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) = answer(request)
        }
    }

    private fun answer(request: PermissionRequest) {
        val wantsOnlyMic = request.resources.contentEquals(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
        val isAllowed = context.checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        if (wantsOnlyMic && isAllowed && isOurs(request.origin)) request.grant(request.resources) else request.deny()
    }

    private inner class PageClient : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val uri = request.url
            if (isOurs(uri)) return false
            if (uri.scheme == "https") openInBrowser(uri)
            if (uri.scheme == "https" || uri.scheme == CLOSE_SCHEME) close()
            return true
        }

        override fun onPageFinished(view: WebView, url: String) {
            if (hasFailed) return
            isLoaded = true
            pending?.let { cart ->
                pending = null
                tellPage(cart)
            }
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (request.isForMainFrame) fail(error.description.toString())
        }

        override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
            if (request.isForMainFrame && response.statusCode >= HTTP_ERROR) fail("HTTP ${response.statusCode}")
        }
    }

    private fun openInBrowser(uri: Uri) = try {
        context.startActivity(Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    } catch (e: ActivityNotFoundException) {
        Log.e(TAG, "No browser to open the offer", e)
    }
}
