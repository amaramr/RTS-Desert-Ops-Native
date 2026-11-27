#include "game/Camera.h"
#include <cmath>

namespace rts {

void Camera::setViewport(int w, int h) {
    if (h <= 0) return;
    mAspect = static_cast<float>(w) / static_cast<float>(h);
    rebuildMatrices();
}

void Camera::resetCenter(const Vec3& target) {
    mGoalTarget.x = clampf(target.x, -42.0f, 42.0f);
    mGoalTarget.y = 0.0f;
    mGoalTarget.z = clampf(target.z, -42.0f, 42.0f);
    mGoalZoom = 26.0f;
}

void Camera::panByScreenDelta(float normDx, float normDy) {
    // Project camera forward/right vectors onto XZ ground plane for natural RTS panning
    float cy = std::cos(mYawRad);
    float sy = std::sin(mYawRad);

    Vec3 right{cy, 0.0f, -sy};
    Vec3 forward{-sy, 0.0f, -cy};

    float panSpeed = mZoom * 1.45f;
    mGoalTarget.x -= (right.x * normDx - forward.x * normDy) * panSpeed;
    mGoalTarget.z -= (right.z * normDx - forward.z * normDy) * panSpeed;

    mGoalTarget.x = clampf(mGoalTarget.x, -48.0f, 48.0f);
    mGoalTarget.z = clampf(mGoalTarget.z, -48.0f, 48.0f);
}

void Camera::zoomByFactor(float scaleFactor) {
    if (scaleFactor < 0.1f) return;
    mGoalZoom = clampf(mGoalZoom / scaleFactor, 12.0f, 54.0f);
}

void Camera::update(float dt) {
    float alpha = 1.0f - std::exp(-14.0f * dt);
    mTarget.x = lerpf(mTarget.x, mGoalTarget.x, alpha);
    mTarget.z = lerpf(mTarget.z, mGoalTarget.z, alpha);
    mZoom = lerpf(mZoom, mGoalZoom, alpha);
    rebuildMatrices();
}

void Camera::rebuildMatrices() {
    float horiz = mZoom * std::cos(mPitchRad);
    float vert  = mZoom * std::sin(mPitchRad);

    mEyePos.x = mTarget.x + std::sin(mYawRad) * horiz;
    mEyePos.y = mTarget.y + vert;
    mEyePos.z = mTarget.z + std::cos(mYawRad) * horiz;

    mView = Mat4::lookAt(mEyePos, mTarget, {0.0f, 1.0f, 0.0f});
    mProj = Mat4::perspective(45.0f * DEG2RAD, mAspect, 0.8f, 180.0f);
    mViewProj = mProj * mView;
    mViewProj.invert(mInvViewProj);
}

bool Camera::screenToGround(float normX, float normY, Vec3& outHit) const {
    float ndcX = normX * 2.0f - 1.0f;
    float ndcY = 1.0f - normY * 2.0f;

    Vec4 nearClip = mInvViewProj * Vec4(ndcX, ndcY, -1.0f, 1.0f);
    Vec4 farClip  = mInvViewProj * Vec4(ndcX, ndcY,  1.0f, 1.0f);
    if (std::fabs(nearClip.w) < 1e-6f || std::fabs(farClip.w) < 1e-6f) return false;

    Vec3 rayOrigin{nearClip.x / nearClip.w, nearClip.y / nearClip.w, nearClip.z / nearClip.w};
    Vec3 rayEnd{farClip.x / farClip.w, farClip.y / farClip.w, farClip.z / farClip.w};
    Vec3 rayDir = normalize(rayEnd - rayOrigin);

    if (std::fabs(rayDir.y) < 1e-4f) return false;
    float t = -rayOrigin.y / rayDir.y;
    if (t < 0.0f) return false;

    outHit.x = clampf(rayOrigin.x + rayDir.x * t, -52.0f, 52.0f);
    outHit.z = clampf(rayOrigin.z + rayDir.z * t, -52.0f, 52.0f);
    outHit.y = getTerrainHeight(outHit.x, outHit.z);
    return true;
}

} // namespace rts
