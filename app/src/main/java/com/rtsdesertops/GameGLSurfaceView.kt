package com.rtsdesertops

import android.content.Context
import android.opengl.GLSurfaceView
import android.os.Build
import android.util.AttributeSet
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.Surface
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10
import kotlin.math.abs

class GameGLSurfaceView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null
) : GLSurfaceView(context, attrs) {

    private var baseWidth = 0
    private var baseHeight = 0
    private var renderScale = 0.80f // Crisp 80% default: ~36% less GPU load -> 60-90 FPS

    private var downX = 0f
    private var downY = 0f
    private var lastX = 0f
    private var lastY = 0f
    private var downTime = 0L
    private var isDragging = false
    private var isPinching = false

    private val scaleDetector = ScaleGestureDetector(context,
        object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
            override fun onScaleBegin(detector: ScaleGestureDetector): Boolean {
                isPinching = true
                return true
            }

            override fun onScale(detector: ScaleGestureDetector): Boolean {
                NativeEngine.onZoom(detector.scaleFactor)
                return true
            }

            override fun onScaleEnd(detector: ScaleGestureDetector) {
                isPinching = false
            }
        }
    )

    init {
        setEGLContextClientVersion(3)
        // 8-8-8-0 RGB + 16-bit depth (faster bandwidth on mobile GPUs than 24-bit depth + stencil)
        setEGLConfigChooser(8, 8, 8, 0, 16, 0)
        preserveEGLContextOnPause = true

        setRenderer(object : Renderer {
            override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
                NativeEngine.onSurfaceCreated()
            }

            override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
                NativeEngine.onSurfaceChanged(width, height)
            }

            override fun onDrawFrame(gl: GL10?) {
                NativeEngine.onDrawFrame()
            }
        })
        renderMode = RENDERMODE_CONTINUOUSLY
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        if (w > 0 && h > 0 && (baseWidth == 0 || abs(w - baseWidth) > 100)) {
            baseWidth = w
            baseHeight = h
            applyRenderScale(renderScale)
        }
    }

    fun applyRenderScale(scale: Float) {
        renderScale = scale
        if (baseWidth > 0 && baseHeight > 0) {
            val targetW = (baseWidth * scale).toInt().coerceAtLeast(640)
            val targetH = (baseHeight * scale).toInt().coerceAtLeast(360)
            holder.setFixedSize(targetW, targetH)
        }
        // Request 90Hz frame pacing on supported Android 11+ displays
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            try {
                holder.surface?.setFrameRate(90f, Surface.FRAME_RATE_COMPATIBILITY_DEFAULT)
            } catch (_: Throwable) {
            }
        }
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        scaleDetector.onTouchEvent(event)

        if (event.pointerCount > 1) {
            isDragging = false
            return true
        }

        val w = width.coerceAtLeast(1).toFloat()
        val h = height.coerceAtLeast(1).toFloat()

        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                downX = event.x
                downY = event.y
                lastX = event.x
                lastY = event.y
                downTime = event.eventTime
                isDragging = false
            }

            MotionEvent.ACTION_MOVE -> {
                if (!isPinching) {
                    val dx = event.x - lastX
                    val dy = event.y - lastY
                    val totalMove = abs(event.x - downX) + abs(event.y - downY)
                    if (totalMove > 18f) {
                        isDragging = true
                    }
                    if (isDragging) {
                        NativeEngine.onPan(dx / w, dy / h)
                    }
                    lastX = event.x
                    lastY = event.y
                }
            }

            MotionEvent.ACTION_UP -> {
                val pressDuration = event.eventTime - downTime
                if (!isDragging && !isPinching && pressDuration < 320L) {
                    NativeEngine.onTap(event.x / w, event.y / h)
                }
                isDragging = false
            }
        }
        return true
    }
}
