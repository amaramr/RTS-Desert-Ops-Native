#pragma once

#include <GLES3/gl3.h>
#include <atomic>
#include <chrono>
#include <mutex>
#include <vector>
#include "game/Camera.h"
#include "game/World.h"
#include "render/Mesh.h"
#include "render/Shader.h"

namespace rts {

class Engine {
public:
    static Engine& instance();

    void onSurfaceCreated();
    void onSurfaceChanged(int width, int height);
    void onDrawFrame();

    // Thread-safe input methods called from Android UI thread
    void enqueueTap(float normX, float normY);
    void enqueuePan(float dx, float dy);
    void enqueueZoom(float scaleFactor);
    void enqueueSelectAll();
    void enqueueSpawnTank();
    void enqueueCenterCamera();

    int getFps() const { return mFps.load(std::memory_order_relaxed); }
    int getPlayerCount() const { return mPlayerCount.load(std::memory_order_relaxed); }
    int getEnemyCount() const { return mEnemyCount.load(std::memory_order_relaxed); }

private:
    Engine() = default;
    void processPendingInputs();
    void renderInstancedBatch(const Mesh& mesh, const std::vector<InstanceData>& batch);

    bool mInitialized = false;
    bool mWorldStarted = false;

    Camera mCamera;
    World mWorld;

    Shader mTerrainShader;
    Shader mObjectShader;

    GLint mTerrainVpLoc = -1;
    GLint mTerrainSunLoc = -1;
    GLint mTerrainEyeLoc = -1;

    GLint mObjVpLoc = -1;
    GLint mObjSunLoc = -1;
    GLint mObjEyeLoc = -1;
    GLint mObjUnlitLoc = -1;

    GLuint mInstanceVbo = 0;

    Mesh mTerrainMesh;
    Mesh mHullMesh;
    Mesh mTracksMesh;
    Mesh mTurretMesh;
    Mesh mBarrelMesh;
    Mesh mBoxMesh;
    Mesh mRingMesh;
    Mesh mShadowMesh;

    // Pre-allocated render batch buffers (ZERO per-frame heap allocations!)
    std::vector<InstanceData> mHullBatch;
    std::vector<InstanceData> mTracksBatch;
    std::vector<InstanceData> mTurretBatch;
    std::vector<InstanceData> mBarrelBatch;
    std::vector<InstanceData> mPropBatch;
    std::vector<InstanceData> mFxBatch;
    std::vector<InstanceData> mRingBatch;
    std::vector<InstanceData> mShadowBatch;

    // Thread-safe input mailbox
    std::mutex mInputMutex;
    bool mHasTap = false;
    float mTapX = 0.0f, mTapY = 0.0f;
    float mPendingPanX = 0.0f, mPendingPanY = 0.0f;
    float mPendingZoom = 1.0f;
    bool mCmdSelectAll = false;
    bool mCmdSpawnTank = false;
    bool mCmdCenterCam = false;

    // Timing & FPS
    std::chrono::steady_clock::time_point mLastFrameTime{};
    float mFpsAccum = 0.0f;
    int mFrameCounter = 0;
    std::atomic<int> mFps{60};
    std::atomic<int> mPlayerCount{3};
    std::atomic<int> mEnemyCount{3};
};

} // namespace rts
