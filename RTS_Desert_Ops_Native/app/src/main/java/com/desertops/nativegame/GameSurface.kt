package com.desertops.nativegame

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.opengl.GLSurfaceView
import android.os.PerformanceHintManager
import android.os.Process
import android.view.MotionEvent
import java.util.concurrent.atomic.AtomicReference
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10
import kotlin.math.atan2
import kotlin.math.hypot

class GameSurface(context: Context) : GLSurfaceView(context), GLSurfaceView.Renderer {
    private data class TexturePixels(val width: Int, val height: Int, val pixels: IntArray)
    private data class ReadyAssets(val model: ByteArray, val body: TexturePixels, val track: TexturePixels, val normal: TexturePixels)
    private val readyAssets = AtomicReference<ReadyAssets?>(null)
    @Volatile private var assetsAppliedToHandle = 0L
    companion object {
        const val CMD_FOCUS = 1
        const val CMD_ATTACK = 2
        const val CMD_RESET = 3
        private const val TEX_BODY = 0
        private const val TEX_TRACK = 1
        private const val TEX_NORMAL = 2
        init { System.loadLibrary("desertops") }
    }

    private external fun nativeCreate(): Long
    private external fun nativeDestroy(handle: Long)
    private external fun nativeLoadModel(handle: Long, data: ByteArray): Boolean
    private external fun nativeSetTexture(handle: Long, kind: Int, width: Int, height: Int, pixels: IntArray)
    private external fun nativeResize(handle: Long, width: Int, height: Int)
    private external fun nativeFrame(handle: Long): Int
    private external fun nativeTouch(handle: Long, kind: Int, x: Float, y: Float, dx: Float, dy: Float, pinch: Float, twist: Float, pointerCount: Int, width: Int, height: Int)
    private external fun nativeCommand(handle: Long, command: Int)
    private external fun nativeSetQuality(handle: Long, quality: Int)
    private external fun nativeBuildingHealth(handle: Long): Int
    private external fun nativeSetActive(handle: Long, active: Boolean)
    private external fun nativeSetRefreshRate(handle: Long, hz: Float)

    private var handle = 0L
    private var widthPx = 1
    private var heightPx = 1
    private var lastStats = 0L
    private var hintSession: PerformanceHintManager.Session? = null
    var onStats: ((Int, Int) -> Unit)? = null

    private var firstPointer = 0
    private var lastX = 0f
    private var lastY = 0f
    private var downX = 0f
    private var downY = 0f
    private var dragging = false
    private var previousPinch = 0f
    private var previousAngle = 0f

    init {
        setEGLContextClientVersion(3)
        preserveEGLContextOnPause = true
        setRenderer(this)
        renderMode = RENDERMODE_CONTINUOUSLY
        holder.setFormat(android.graphics.PixelFormat.OPAQUE)
        setOnTouchListener { _, event -> handleTouch(event) }
        Thread({
            try {
                val model = context.assets.open("models/t90_rigged.glb").use { it.readBytes() }
                val body = decodeTexture("textures/t90_body_hd.webp")
                val track = decodeTexture("textures/t90_track_embedded.jpg")
                val normal = decodeTexture("textures/t90_body_normal.webp")
                readyAssets.set(ReadyAssets(model, body, track, normal))
            } catch (_: Throwable) {
                readyAssets.set(null)
            }
        }, "DesertAssetIO").apply {
            priority = Thread.NORM_PRIORITY
            start()
        }
    }

    override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
        if (handle != 0L) nativeDestroy(handle)
        handle = nativeCreate()
        if (handle == 0L) return
        assetsAppliedToHandle = 0L
    }

    private fun decodeTexture(path: String): TexturePixels {
        val bitmap = context.assets.open(path).use { BitmapFactory.decodeStream(it) }
            ?: throw IllegalStateException("Unable to decode $path")
        val rgba = if (bitmap.config == Bitmap.Config.ARGB_8888) bitmap else bitmap.copy(Bitmap.Config.ARGB_8888, false)
            ?: throw IllegalStateException("Unable to convert $path")
        val pixels = IntArray(rgba.width * rgba.height)
        rgba.getPixels(pixels, 0, rgba.width, 0, 0, rgba.width, rgba.height)
        val result = TexturePixels(rgba.width, rgba.height, pixels)
        if (rgba !== bitmap) rgba.recycle()
        bitmap.recycle()
        return result
    }

    override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
        widthPx = width.coerceAtLeast(1)
        heightPx = height.coerceAtLeast(1)
        if (handle != 0L) {
            nativeResize(handle, widthPx, heightPx)
            nativeSetRefreshRate(handle, display?.refreshRate ?: 60f)
        }
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            try { holder.surface.setFrameRate(90f, android.view.Surface.FRAME_RATE_COMPATIBILITY_DEFAULT) } catch (_: Throwable) { }
        }
    }

    override fun onDrawFrame(gl: GL10?) {
        if (handle == 0L) return
        val prepared = readyAssets.get()
        if (prepared != null && assetsAppliedToHandle != handle) {
            nativeLoadModel(handle, prepared.model)
            nativeSetTexture(handle, TEX_BODY, prepared.body.width, prepared.body.height, prepared.body.pixels)
            nativeSetTexture(handle, TEX_TRACK, prepared.track.width, prepared.track.height, prepared.track.pixels)
            nativeSetTexture(handle, TEX_NORMAL, prepared.normal.width, prepared.normal.height, prepared.normal.pixels)
            assetsAppliedToHandle = handle
            readyAssets.compareAndSet(prepared, null)
        }
        val start = System.nanoTime()
        val fps = nativeFrame(handle)
        val duration = System.nanoTime() - start
        reportFrameHint(duration)
        val now = System.nanoTime()
        if (now - lastStats > 350_000_000L) {
            lastStats = now
            val hp = nativeBuildingHealth(handle)
            onStats?.invoke(fps, hp)
        }
    }

    private fun reportFrameHint(durationNs: Long) {
        if (android.os.Build.VERSION.SDK_INT < 31) return
        try {
            if (hintSession == null) {
                val manager = context.getSystemService(PerformanceHintManager::class.java)
                hintSession = manager?.createHintSession(intArrayOf(Process.myTid()), 11_111_111L)
            }
            hintSession?.reportActualWorkDuration(durationNs)
        } catch (_: Throwable) { }
    }

    fun command(command: Int) = queueEvent { if (handle != 0L) nativeCommand(handle, command) }
    fun setQuality(quality: Int) = queueEvent { if (handle != 0L) nativeSetQuality(handle, quality) }

    private fun handleTouch(e: MotionEvent): Boolean {
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                firstPointer = e.getPointerId(0)
                lastX = e.x; lastY = e.y
                downX = e.x; downY = e.y
                dragging = false
                previousPinch = 0f
                return true
            }
            MotionEvent.ACTION_POINTER_DOWN -> {
                if (e.pointerCount >= 2) {
                    previousPinch = distance(e)
                    previousAngle = angle(e)
                    dragging = true
                }
                return true
            }
            MotionEvent.ACTION_MOVE -> {
                if (e.pointerCount >= 2) {
                    val pinch = distance(e)
                    val twist = normalizeAngle(angle(e) - previousAngle)
                    val zoomRatio = if (previousPinch > 0f) previousPinch / pinch.coerceAtLeast(1f) else 1f
                    previousPinch = pinch
                    previousAngle = angle(e)
                    val x = e.getX(0); val y = e.getY(0); val count = e.pointerCount
                    queueEvent { if (handle != 0L) nativeTouch(handle, 1, x, y, 0f, 0f, zoomRatio, twist, count, widthPx, heightPx) }
                } else if (e.pointerCount == 1) {
                    val x = e.x; val y = e.y
                    val dx = x - lastX; val dy = y - lastY
                    if (hypot((x - downX).toDouble(), (y - downY).toDouble()) > 9.0) dragging = true
                    if (dragging) queueEvent { if (handle != 0L) nativeTouch(handle, 2, x, y, dx, dy, 1f, 0f, 1, widthPx, heightPx) }
                    lastX = x; lastY = y
                }
                return true
            }
            MotionEvent.ACTION_UP -> {
                if (!dragging && hypot((e.x - downX).toDouble(), (e.y - downY).toDouble()) < 12.0) {
                    val x = e.x; val y = e.y
                    queueEvent { if (handle != 0L) nativeTouch(handle, 0, x, y, 0f, 0f, 1f, 0f, 1, widthPx, heightPx) }
                }
                previousPinch = 0f
                return true
            }
            MotionEvent.ACTION_POINTER_UP, MotionEvent.ACTION_CANCEL -> {
                previousPinch = 0f
                dragging = true
                return true
            }
        }
        return true
    }

    private fun distance(e: MotionEvent): Float {
        if (e.pointerCount < 2) return 0f
        return hypot((e.getX(1) - e.getX(0)).toDouble(), (e.getY(1) - e.getY(0)).toDouble()).toFloat()
    }

    private fun angle(e: MotionEvent): Float {
        if (e.pointerCount < 2) return 0f
        return atan2(e.getY(1) - e.getY(0), e.getX(1) - e.getX(0))
    }

    override fun onResume() { super.onResume(); if (handle != 0L) nativeSetActive(handle, true) }
    override fun onPause() { if (handle != 0L) nativeSetActive(handle, false); try { hintSession?.close() } catch (_: Throwable) { }; hintSession = null; super.onPause() }

    private fun normalizeAngle(value: Float): Float {
        var v = value
        while (v > Math.PI) v -= (Math.PI * 2.0).toFloat()
        while (v < -Math.PI) v += (Math.PI * 2.0).toFloat()
        return v
    }
}
