#include "engine/Engine.h"
#include <cmath>

namespace rts {

namespace {

// Ultra-fast GLSL ES 3.00 Desert Terrain Shader (procedural sand ripples + tactical grid + fog)
const char* TERRAIN_VS = R"(#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;

uniform mat4 uViewProj;

out vec3 vWorldPos;
out vec3 vNorm;

void main() {
    vWorldPos = aPos;
    vNorm = aNorm;
    gl_Position = uViewProj * vec4(aPos, 1.0);
}
)";

const char* TERRAIN_FS = R"(#version 300 es
precision mediump float;

in vec3 vWorldPos;
in vec3 vNorm;

uniform vec3 uSunDir;
uniform vec3 uEyePos;

out vec4 fragColor;

void main() {
    vec3 N = normalize(vNorm);
    float ndl = max(dot(N, uSunDir), 0.0);

    // Procedural sunlit desert sand grain + soft dunes
    float ripple = sin(vWorldPos.x * 0.9 + sin(vWorldPos.z * 0.5)) * 0.035;
    float patchTone = sin(vWorldPos.x * 0.12) * cos(vWorldPos.z * 0.11) * 0.05;
    vec3 sandBase = vec3(0.84, 0.70, 0.46) + vec3(ripple + patchTone);

    // Subtle RTS tactical grid lines (like web Three.js view)
    vec2 g = abs(fract(vWorldPos.xz * 0.25 - 0.5) - 0.5) / fwidth(vWorldPos.xz * 0.25);
    float line = 1.0 - min(min(g.x, g.y), 1.0);
    sandBase = mix(sandBase, vec3(0.72, 0.58, 0.36), line * 0.16);

    // Hemisphere + directional sun lighting
    vec3 ambient = mix(vec3(0.36, 0.28, 0.20), vec3(0.55, 0.62, 0.72), N.y * 0.5 + 0.5);
    vec3 lit = sandBase * (ambient * 0.65 + vec3(1.0, 0.94, 0.82) * ndl * 0.78);

    // Warm desert horizon fog
    float dist = length(uEyePos - vWorldPos);
    float fogFactor = clamp((dist - 55.0) / 70.0, 0.0, 1.0);
    vec3 fogColor = vec3(0.87, 0.78, 0.62);

    fragColor = vec4(mix(lit, fogColor, fogFactor), 1.0);
}
)";

// Ultra-fast Instanced 3D Object Shader (1 draw call for all tank parts / props / FX!)
const char* OBJECT_VS = R"(#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec4 aM0;
layout(location = 3) in vec4 aM1;
layout(location = 4) in vec4 aM2;
layout(location = 5) in vec4 aM3;
layout(location = 6) in vec4 aColor;

uniform mat4 uViewProj;

out vec3 vWorldPos;
out vec3 vNorm;
out vec4 vColor;

void main() {
    mat4 model = mat4(aM0, aM1, aM2, aM3);
    vec4 wp = model * vec4(aPos, 1.0);
    vWorldPos = wp.xyz;
    vNorm = mat3(model) * aNorm;
    vColor = aColor;
    gl_Position = uViewProj * wp;
}
)";

const char* OBJECT_FS = R"(#version 300 es
precision mediump float;

in vec3 vWorldPos;
in vec3 vNorm;
in vec4 vColor;

uniform vec3 uSunDir;
uniform vec3 uEyePos;
uniform float uUnlit;

out vec4 fragColor;

void main() {
    if (uUnlit > 0.5) {
        fragColor = vColor;
        return;
    }

    vec3 N = normalize(vNorm);
    vec3 V = normalize(uEyePos - vWorldPos);
    vec3 H = normalize(uSunDir + V);

    float ndl = max(dot(N, uSunDir), 0.0);
    float spec = pow(max(dot(N, H), 0.0), 24.0) * 0.22;

    vec3 ambient = vec3(0.42, 0.40, 0.36);
    vec3 col = vColor.rgb * (ambient + vec3(1.0, 0.95, 0.86) * ndl * 0.82) + vec3(spec);

    float dist = length(uEyePos - vWorldPos);
    float fogFactor = clamp((dist - 55.0) / 70.0, 0.0, 1.0);
    vec3 fogColor = vec3(0.87, 0.78, 0.62);

    fragColor = vec4(mix(col, fogColor, fogFactor), vColor.a);
}
)";

constexpr int MAX_INSTANCES_PER_BATCH = 256;

} // namespace

Engine& Engine::instance() {
    static Engine sInstance;
    return sInstance;
}

void Engine::onSurfaceCreated() {
    glEnable(GL_DEPTH_TEST);
    glDepthFunc(GL_LEQUAL);
    glEnable(GL_CULL_FACE);
    glCullFace(GL_BACK);
    glClearColor(0.87f, 0.78f, 0.62f, 1.0f);

    mTerrainShader.compile(TERRAIN_VS, TERRAIN_FS);
    mObjectShader.compile(OBJECT_VS, OBJECT_FS);

    mTerrainVpLoc  = mTerrainShader.getUniform("uViewProj");
    mTerrainSunLoc = mTerrainShader.getUniform("uSunDir");
    mTerrainEyeLoc = mTerrainShader.getUniform("uEyePos");

    mObjVpLoc    = mObjectShader.getUniform("uViewProj");
    mObjSunLoc   = mObjectShader.getUniform("uSunDir");
    mObjEyeLoc   = mObjectShader.getUniform("uEyePos");
    mObjUnlitLoc = mObjectShader.getUniform("uUnlit");

    if (mInstanceVbo) glDeleteBuffers(1, &mInstanceVbo);
    glGenBuffers(1, &mInstanceVbo);
    glBindBuffer(GL_ARRAY_BUFFER, mInstanceVbo);
    glBufferData(GL_ARRAY_BUFFER, MAX_INSTANCES_PER_BATCH * sizeof(InstanceData), nullptr, GL_STREAM_DRAW);
    glBindBuffer(GL_ARRAY_BUFFER, 0);

    std::vector<Vertex> verts;
    std::vector<uint16_t> idx;

    MeshBuilder::buildDesertTerrain(60.0f, 48, verts, idx);
    mTerrainMesh.upload(verts, idx, 0);

    MeshBuilder::buildTankHull(verts, idx);
    mHullMesh.upload(verts, idx, mInstanceVbo);

    MeshBuilder::buildTankTracks(verts, idx);
    mTracksMesh.upload(verts, idx, mInstanceVbo);

    MeshBuilder::buildTankTurret(verts, idx);
    mTurretMesh.upload(verts, idx, mInstanceVbo);

    MeshBuilder::buildTankBarrel(verts, idx);
    mBarrelMesh.upload(verts, idx, mInstanceVbo);

    MeshBuilder::buildBox(1.0f, 1.0f, 1.0f, verts, idx);
    mBoxMesh.upload(verts, idx, mInstanceVbo);

    MeshBuilder::buildRing(1.55f, 1.85f, 24, verts, idx);
    mRingMesh.upload(verts, idx, mInstanceVbo);

    MeshBuilder::buildQuad(1.35f, 1.85f, verts, idx);
    mShadowMesh.upload(verts, idx, mInstanceVbo);

    // Reserve batch memory once -> zero reallocations during gameplay
    mHullBatch.reserve(MAX_TANKS);
    mTracksBatch.reserve(MAX_TANKS);
    mTurretBatch.reserve(MAX_TANKS);
    mBarrelBatch.reserve(MAX_TANKS);
    mPropBatch.reserve(MAX_PROPS);
    mFxBatch.reserve(MAX_SHELLS + MAX_PARTICLES);
    mRingBatch.reserve(MAX_TANKS + 2);
    mShadowBatch.reserve(MAX_TANKS);

    if (!mWorldStarted) {
        mWorld.init();
        mCamera.resetCenter(mWorld.getPlayerCenter());
        mWorldStarted = true;
    }

    mLastFrameTime = std::chrono::steady_clock::now();
    mInitialized = true;
}

void Engine::onSurfaceChanged(int width, int height) {
    glViewport(0, 0, width, height);
    mCamera.setViewport(width, height);
}

void Engine::enqueueTap(float normX, float normY) {
    std::lock_guard<std::mutex> lock(mInputMutex);
    mHasTap = true;
    mTapX = normX;
    mTapY = normY;
}

void Engine::enqueuePan(float dx, float dy) {
    std::lock_guard<std::mutex> lock(mInputMutex);
    mPendingPanX += dx;
    mPendingPanY += dy;
}

void Engine::enqueueZoom(float scaleFactor) {
    std::lock_guard<std::mutex> lock(mInputMutex);
    mPendingZoom *= scaleFactor;
}

void Engine::enqueueSelectAll() {
    std::lock_guard<std::mutex> lock(mInputMutex);
    mCmdSelectAll = true;
}

void Engine::enqueueSpawnTank() {
    std::lock_guard<std::mutex> lock(mInputMutex);
    mCmdSpawnTank = true;
}

void Engine::enqueueCenterCamera() {
    std::lock_guard<std::mutex> lock(mInputMutex);
    mCmdCenterCam = true;
}

void Engine::processPendingInputs() {
    bool doTap = false, doSelectAll = false, doSpawn = false, doCenter = false;
    float tapX = 0.0f, tapY = 0.0f, panX = 0.0f, panY = 0.0f, zoom = 1.0f;

    {
        std::lock_guard<std::mutex> lock(mInputMutex);
        doTap = mHasTap;       mHasTap = false;
        tapX = mTapX;          tapY = mTapY;
        panX = mPendingPanX;   mPendingPanX = 0.0f;
        panY = mPendingPanY;   mPendingPanY = 0.0f;
        zoom = mPendingZoom;   mPendingZoom = 1.0f;
        doSelectAll = mCmdSelectAll; mCmdSelectAll = false;
        doSpawn = mCmdSpawnTank;     mCmdSpawnTank = false;
        doCenter = mCmdCenterCam;    mCmdCenterCam = false;
    }

    if (panX != 0.0f || panY != 0.0f) mCamera.panByScreenDelta(panX, panY);
    if (std::fabs(zoom - 1.0f) > 1e-4f) mCamera.zoomByFactor(zoom);
    if (doSelectAll) mWorld.selectAllPlayerTanks();
    if (doSpawn) mWorld.spawnPlayerTank();
    if (doCenter) mCamera.resetCenter(mWorld.getPlayerCenter());
    if (doTap) {
        Vec3 hit{};
        if (mCamera.screenToGround(tapX, tapY, hit)) {
            mWorld.handleGroundTap(hit);
        }
    }
}

void Engine::renderInstancedBatch(const Mesh& mesh, const std::vector<InstanceData>& batch) {
    if (batch.empty()) return;
    int count = static_cast<int>(batch.size());
    if (count > MAX_INSTANCES_PER_BATCH) count = MAX_INSTANCES_PER_BATCH;

    glBindBuffer(GL_ARRAY_BUFFER, mInstanceVbo);
    // Buffer orphaning prevents GPU pipeline stalls on mobile Tile-Based Deferred Renderers
    glBufferData(GL_ARRAY_BUFFER, MAX_INSTANCES_PER_BATCH * sizeof(InstanceData), nullptr, GL_STREAM_DRAW);
    glBufferSubData(GL_ARRAY_BUFFER, 0, count * sizeof(InstanceData), batch.data());
    mesh.drawInstanced(count);
}

void Engine::onDrawFrame() {
    if (!mInitialized) return;

    auto now = std::chrono::steady_clock::now();
    float dt = std::chrono::duration<float>(now - mLastFrameTime).count();
    mLastFrameTime = now;
    dt = clampf(dt, 0.001f, 0.05f);

    // FPS tracking
    mFpsAccum += dt;
    ++mFrameCounter;
    if (mFpsAccum >= 0.4f) {
        mFps.store(static_cast<int>(std::round(mFrameCounter / mFpsAccum)), std::memory_order_relaxed);
        mFpsAccum = 0.0f;
        mFrameCounter = 0;
    }

    processPendingInputs();
    mWorld.update(dt);
    mCamera.update(dt);

    mPlayerCount.store(mWorld.getPlayerCount(), std::memory_order_relaxed);
    mEnemyCount.store(mWorld.getEnemyCount(), std::memory_order_relaxed);

    // Clear batches without freeing capacity
    mHullBatch.clear();
    mTracksBatch.clear();
    mTurretBatch.clear();
    mBarrelBatch.clear();
    mPropBatch.clear();
    mFxBatch.clear();
    mRingBatch.clear();
    mShadowBatch.clear();

    // 1. Collect all tanks into instanced batches
    const Tank* tanks = mWorld.getTanks();
    for (int i = 0; i < MAX_TANKS; ++i) {
        const Tank& t = tanks[i];
        if (!t.active) continue;

        Vec4 hullCol   = t.isPlayer ? Vec4(0.45f, 0.50f, 0.33f, 1.0f) : Vec4(0.44f, 0.22f, 0.20f, 1.0f);
        Vec4 turretCol = t.isPlayer ? Vec4(0.52f, 0.56f, 0.37f, 1.0f) : Vec4(0.54f, 0.24f, 0.22f, 1.0f);
        Vec4 trackCol  = {0.16f, 0.16f, 0.17f, 1.0f};
        Vec4 barrelCol = {0.26f, 0.28f, 0.25f, 1.0f};

        Mat4 hullMat = Mat4::composeTRS(t.pos, t.hullYaw, {1.0f, 1.0f, 1.0f});
        mHullBatch.push_back({hullMat, hullCol});
        mTracksBatch.push_back({hullMat, trackCol});

        Vec3 turretPos{t.pos.x, t.pos.y + 0.84f, t.pos.z};
        Mat4 turretMat = Mat4::composeTRS(turretPos, t.turretYaw, {1.0f, 1.0f, 1.0f});
        mTurretBatch.push_back({turretMat, turretCol});

        float rx = -std::sin(t.turretYaw) * t.recoil;
        float rz = -std::cos(t.turretYaw) * t.recoil;
        Vec3 barrelPos{t.pos.x + rx, t.pos.y + 1.06f, t.pos.z + rz};
        Mat4 barrelMat = Mat4::composeTRS(barrelPos, t.turretYaw, {1.0f, 1.0f, 1.0f});
        mBarrelBatch.push_back({barrelMat, barrelCol});

        // Cheap grounded shadow quad (looks crisp without expensive shadow map pass)
        mShadowBatch.push_back({hullMat, {0.12f, 0.09f, 0.06f, 0.42f}});

        if (t.selected) {
            Mat4 ringMat = Mat4::composeTRS(t.pos, 0.0f, {1.0f, 1.0f, 1.0f});
            mRingBatch.push_back({ringMat, {0.15f, 0.95f, 0.38f, 0.90f}});
        }
    }

    // Move/Attack tap indicator ring
    const MoveMarker& mk = mWorld.getMoveMarker();
    if (mk.active) {
        float pulse = 0.55f + (1.0f - mk.timer) * 0.75f;
        Vec4 col = mk.isAttack ? Vec4(1.0f, 0.25f, 0.2f, mk.timer) : Vec4(0.2f, 1.0f, 0.45f, mk.timer);
        mRingBatch.push_back({Mat4::composeTRS(mk.pos, 0.0f, {pulse, 1.0f, pulse}), col});
    }

    // Desert rocks & bunkers
    const DesertProp* props = mWorld.getProps();
    for (int i = 0; i < mWorld.getPropCount(); ++i) {
        mPropBatch.push_back({Mat4::composeTRS(props[i].pos, props[i].yaw, props[i].scale), props[i].color});
    }

    // Shells & particles
    const Shell* shells = mWorld.getShells();
    for (int i = 0; i < MAX_SHELLS; ++i) {
        if (!shells[i].active) continue;
        mFxBatch.push_back({Mat4::composeTRS(shells[i].pos, 0.0f, {0.26f, 0.26f, 0.26f}), {1.0f, 0.90f, 0.32f, 1.0f}});
    }
    const Particle* parts = mWorld.getParticles();
    for (int i = 0; i < MAX_PARTICLES; ++i) {
        if (!parts[i].active) continue;
        float t = clampf(parts[i].life / parts[i].maxLife, 0.0f, 1.0f);
        float sz = parts[i].size * (0.4f + 0.6f * t);
        Vec4 col = parts[i].color;
        col.w *= t;
        mFxBatch.push_back({Mat4::composeTRS(parts[i].pos, 0.0f, {sz, sz, sz}), col});
    }

    // =========================================================================
    // Render Pass (~9 Draw Calls total for the whole battle -> 60-90 FPS!)
    // =========================================================================
    glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);

    const Vec3 sunDir = normalize({0.55f, 0.82f, 0.42f});
    const Mat4& vp = mCamera.getViewProj();
    const Vec3& eye = mCamera.getEyePos();

    // Pass 1: Desert Terrain
    mTerrainShader.use();
    mTerrainShader.setMat4(mTerrainVpLoc, vp);
    mTerrainShader.setVec3(mTerrainSunLoc, sunDir);
    mTerrainShader.setVec3(mTerrainEyeLoc, eye);
    mTerrainMesh.drawSingle();

    // Pass 2: Lit 3D Instanced Geometry (Tanks & Desert Props)
    mObjectShader.use();
    mObjectShader.setMat4(mObjVpLoc, vp);
    mObjectShader.setVec3(mObjSunLoc, sunDir);
    mObjectShader.setVec3(mObjEyeLoc, eye);
    mObjectShader.setFloat(mObjUnlitLoc, 0.0f);

    renderInstancedBatch(mHullMesh, mHullBatch);
    renderInstancedBatch(mTracksMesh, mTracksBatch);
    renderInstancedBatch(mTurretMesh, mTurretBatch);
    renderInstancedBatch(mBarrelMesh, mBarrelBatch);
    renderInstancedBatch(mBoxMesh, mPropBatch);

    // Pass 3: Translucent Unlit Overlays (Shadows, Selection Rings, Shells & Explosions)
    glEnable(GL_BLEND);
    glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
    glDepthMask(GL_FALSE);
    mObjectShader.setFloat(mObjUnlitLoc, 1.0f);

    renderInstancedBatch(mShadowMesh, mShadowBatch);
    renderInstancedBatch(mRingMesh, mRingBatch);
    renderInstancedBatch(mBoxMesh, mFxBatch);

    glDepthMask(GL_TRUE);
    glDisable(GL_BLEND);
}

} // namespace rts
