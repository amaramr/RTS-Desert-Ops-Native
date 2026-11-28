package com.desertops.nativegame

import android.app.Activity
import android.app.AlertDialog
import android.content.pm.ActivityInfo
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import com.desertops.nativegame.databinding.ActivityMainBinding

class MainActivity : Activity() {
    private lateinit var binding: ActivityMainBinding
    private lateinit var gameView: GameSurface

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)
        hideSystemUi()

        gameView = GameSurface(this)
        binding.gameContainer.addView(gameView, 0)
        binding.btnFocus.setOnClickListener { gameView.command(GameSurface.CMD_FOCUS) }
        binding.btnAttack.setOnClickListener { gameView.command(GameSurface.CMD_ATTACK) }
        binding.btnReset.setOnClickListener { gameView.command(GameSurface.CMD_RESET) }
        binding.btnSettings.setOnClickListener { showQualityDialog() }
        binding.btnStart.setOnClickListener { showGameHud(true) }
        binding.btnHomeSettings.setOnClickListener { showQualityDialog() }
        binding.btnExit.setOnClickListener { finish() }
        binding.btnMenu.setOnClickListener { showGameHud(false) }
        showGameHud(false)
        gameView.onStats = { fps, hp ->
            runOnUiThread {
                binding.fpsText.text = "$fps FPS"
                binding.healthText.text = "المبنى ${hp}%"
            }
        }
    }

    private fun showGameHud(show: Boolean) {
        binding.menuOverlay.visibility = if (show) View.GONE else View.VISIBLE
        binding.hudTop.visibility = if (show) View.VISIBLE else View.GONE
        binding.hudBottom.visibility = if (show) View.VISIBLE else View.GONE
    }

    private fun hideSystemUi() {
        if (Build.VERSION.SDK_INT >= 30) {
            window.insetsController?.let {
                it.hide(WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars())
                it.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = (
                View.SYSTEM_UI_FLAG_FULLSCREEN or
                View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
                View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or
                View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            )
        }
    }

    private fun showQualityDialog() {
        val names = arrayOf("تلقائي متوازن", "اقتصادي", "متوسط", "عالٍ", "أعلى جودة")
        val values = intArrayOf(0, 1, 2, 3, 4)
        AlertDialog.Builder(this)
            .setTitle("جودة الرسوم")
            .setItems(names) { _, which -> gameView.setQuality(values[which]) }
            .setNegativeButton("إغلاق", null)
            .show()
    }

    override fun onResume() {
        super.onResume()
        hideSystemUi()
        if (::gameView.isInitialized) gameView.onResume()
    }

    override fun onPause() {
        if (::gameView.isInitialized) gameView.onPause()
        super.onPause()
    }

}
