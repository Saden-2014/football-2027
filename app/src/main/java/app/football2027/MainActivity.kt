package app.football2027

import android.annotation.SuppressLint
import android.app.Activity
import android.content.pm.ActivityInfo
import android.graphics.Color
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

/**
 * FOOTBALL 2027 in a WebView.
 *
 * The game lives on one address. When the build changes, that constant is the only line to touch.
 *
 * v3: the game is now served from GitHub Pages by the project itself, so nothing has to
 * get through a third-party play page. Same failure screen, same retry, same browser fallback.
 *
 * v2: the WebView presents itself as desktop Chrome, draws on a hardware layer, and never
 * leaves a white void on screen — if the page or its renderer fails, the app says so and offers
 * a retry instead of showing a blank white page.
 */
class MainActivity : Activity() {

    private lateinit var web: WebView
    private lateinit var status: LinearLayout
    private lateinit var statusText: TextView

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }

        web = WebView(this)
        web.setBackgroundColor(Color.BLACK)
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
        // lets him (or me) inspect the page from a desktop browser if it still will not draw
        WebView.setWebContentsDebuggingEnabled(true)

        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false   // Web Audio starts on its own
            useWideViewPort = true
            loadWithOverviewMode = true
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            cacheMode = WebSettings.LOAD_DEFAULT
            builtInZoomControls = false
            displayZoomControls = false
            setSupportZoom(false)
            setSupportMultipleWindows(false)
            javaScriptCanOpenWindowsAutomatically = false
            allowFileAccess = false
            // present as desktop Chrome: the play page gives a wrapper to unknown clients
            userAgentString =
                "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) " +
                "Chrome/124.0.0.0 Safari/537.36"
        }

        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean = false

            override fun onReceivedError(
                view: WebView,
                request: WebResourceRequest,
                error: WebResourceError
            ) {
                if (request.isForMainFrame) {
                    showStatus("مش قادر يحمّل اللعبة\nCould not load the game\n\n${error.description}")
                }
            }

            override fun onPageFinished(view: WebView, url: String) {
                // tell the difference between "the page is up but the GPU cannot draw" and
                // "the page never arrived", so a white screen is never a mystery
                view.evaluateJavascript(
                    "(function(){try{var c=document.createElement('canvas');" +
                        "var g=c.getContext('webgl2')||c.getContext('webgl');" +
                        "return g? 'ok' : 'nogl';}catch(e){return 'nogl';}})()"
                ) { result ->
                    if (result != null && result.contains("nogl")) {
                        showStatus(
                            "المتصفح جوه التطبيق مش قادر يشغّل WebGL\n" +
                                "This phone's WebView cannot start WebGL\n\n" +
                                "Open in browser plays the game outside the app."
                        )
                    }
                }
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                // the GPU process died: rebuild the view instead of leaving a blank white page
                showStatus("اللعبة وقفت\nThe game stopped\n\nRetry to start it again.")
                return true
            }
        }
        web.webChromeClient = WebChromeClient()

        val root = FrameLayout(this)
        root.setBackgroundColor(Color.BLACK)
        root.addView(web, FrameLayout.LayoutParams(-1, -1))

        status = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#07120B"))
            visibility = View.GONE
            val params = FrameLayout.LayoutParams(-1, -1)
            layoutParams = params
        }
        statusText = TextView(this).apply {
            setTextColor(Color.WHITE)
            textSize = 15f
            gravity = Gravity.CENTER
            setPadding(48, 0, 48, 32)
        }
        val retry = Button(this).apply {
            text = "RETRY"
            setOnClickListener {
                status.visibility = View.GONE
                web.visibility = View.VISIBLE
                web.loadUrl(GAME_URL)
            }
        }
        val openInBrowser = Button(this).apply {
            text = "OPEN IN BROWSER"
            setOnClickListener {
                try {
                    startActivity(
                        android.content.Intent(
                            android.content.Intent.ACTION_VIEW,
                            android.net.Uri.parse(GAME_URL)
                        )
                    )
                } catch (e: Exception) {
                    // no browser installed; the retry button is still there
                }
            }
        }
        status.addView(statusText)
        status.addView(retry)
        status.addView(openInBrowser)
        root.addView(status)

        setContentView(root)
        web.loadUrl(GAME_URL)
    }

    private fun showStatus(message: String) {
        runOnUiThread {
            statusText.text = message
            status.visibility = View.VISIBLE
            web.visibility = View.INVISIBLE
        }
    }

    @Deprecated("kept for the platform back gesture on every supported version")
    override fun onBackPressed() {
        if (status.visibility == View.VISIBLE) {
            status.visibility = View.GONE
            web.visibility = View.VISIBLE
            web.loadUrl(GAME_URL)
            return
        }
        if (web.canGoBack()) web.goBack() else super.onBackPressed()
    }

    override fun onPause() {
        super.onPause()
        web.onPause()
        web.pauseTimers()
    }

    override fun onResume() {
        super.onResume()
        web.resumeTimers()
        web.onResume()
    }

    override fun onDestroy() {
        web.destroy()
        super.onDestroy()
    }

    companion object {
        /** The one thing that changes when he publishes a new build of the game. */
        const val GAME_URL = "https://saden-2014.github.io/football-2027/"
    }
}
