package com.rtsdesertops

object NativeEngine {
    init {
        System.loadLibrary("rtsdesertops")
    }

    external fun onSurfaceCreated()
    external fun onSurfaceChanged(width: Int, height: Int)
    external fun onDrawFrame()

    // Zero-allocation primitive input calls
    external fun onTap(normX: Float, normY: Float)
    external fun onPan(deltaX: Float, deltaY: Float)
    external fun onZoom(scaleDelta: Float)

    // Tactical HUD actions
    external fun selectAllPlayerTanks()
    external fun spawnPlayerTank()
    external fun centerCamera()

    // Lightweight stats polling (called every 500ms only)
    external fun getFps(): Int
    external fun getPlayerTankCount(): Int
    external fun getEnemyTankCount(): Int
}
