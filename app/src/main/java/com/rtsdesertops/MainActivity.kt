package com.rtsdesertops

import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

class MainActivity : AppCompatActivity() {

    private lateinit var glView: GameGLSurfaceView
    private lateinit var tvFps: TextView
    private lateinit var tvUnitInfo: TextView
    private lateinit var btnQuality: Button

    private val handler = Handler(Looper.getMainLooper())
    private var qualityTier = 1 // 0 = 65%, 1 = 80% (default), 2 = 100%

    private val hudUpdater = object : Runnable {
        override fun run() {
            val fps = NativeEngine.getFps()
            val allies = NativeEngine.getPlayerTankCount()
            val enemies = NativeEngine.getEnemyTankCount()
            tvFps.text = "$fps FPS"
            tvUnitInfo.text = "دباباتك: $allies | الأعداء: $enemies"
            handler.postDelayed(this, 500L)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Keep screen awake & enable high refresh rate if device supports 90Hz/120Hz
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        requestHighRefreshRate()

        setContentView(R.layout.activity_main)
        enableImmersiveFullscreen()

        glView = findViewById(R.id.glSurfaceView)
        tvFps = findViewById(R.id.tvFps)
        tvUnitInfo = findViewById(R.id.tvUnitInfo)
        btnQuality = findViewById(R.id.btnQuality)

        findViewById<Button>(R.id.btnSelectAll).setOnClickListener {
            NativeEngine.selectAllPlayerTanks()
        }

        findViewById<Button>(R.id.btnSpawnTank).setOnClickListener {
            NativeEngine.spawnPlayerTank()
        }

        findViewById<Button>(R.id.btnCenter).setOnClickListener {
            NativeEngine.centerCamera()
        }

        btnQuality.setOnClickListener {
            qualityTier = (qualityTier + 1) % 3
            when (qualityTier) {
                0 -> {
                    glView.applyRenderScale(0.65f)
                    btnQuality.setText(R.string.btn_quality_low)
                }
                1 -> {
                    glView.applyRenderScale(0.80f)
                    btnQuality.setText(R.string.btn_quality_med)
                }
                else -> {
                    glView.applyRenderScale(1.00f)
                    btnQuality.setText(R.string.btn_quality_high)
                }
            }
        }
    }

    private fun requestHighRefreshRate() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            val bestMode = windowManager.defaultDisplay?.supportedModes
                ?.maxByOrNull { it.refreshRate }
            if (bestMode != null) {
                val params = window.attributes
                params.preferredDisplayModeId = bestMode.modeId
                window.attributes = params
            }
        }
    }

    private fun enableImmersiveFullscreen() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.hide(WindowInsetsCompat.Type.systemBars())
        controller.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
    }

    override fun onResume() {
        super.onResume()
        enableImmersiveFullscreen()
        glView.onResume()
        handler.postDelayed(hudUpdater, 500L)
    }

    override fun onPause() {
        handler.removeCallbacks(hudUpdater)
        glView.onPause()
        super.onPause()
    }
}
