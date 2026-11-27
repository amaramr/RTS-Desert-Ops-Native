#pragma once

#include "math/Math3D.h"

namespace rts {

class Camera {
public:
    void setViewport(int w, int h);
    void resetCenter(const Vec3& target);
    void panByScreenDelta(float normDx, float normDy);
    void zoomByFactor(float scaleFactor);
    void update(float dt);

    bool screenToGround(float normX, float normY, Vec3& outHit) const;

    const Mat4& getViewProj() const { return mViewProj; }
    const Vec3& getEyePos() const { return mEyePos; }

private:
    void rebuildMatrices();

    float mAspect = 16.0f / 9.0f;
    Vec3 mTarget{0.0f, 0.0f, 4.0f};
    Vec3 mGoalTarget{0.0f, 0.0f, 4.0f};

    float mZoom = 26.0f;
    float mGoalZoom = 26.0f;

    // Classic Three.js RTS Desert Ops isometric view angle
    const float mPitchRad = 52.0f * DEG2RAD;
    const float mYawRad = 35.0f * DEG2RAD;

    Vec3 mEyePos{0.0f, 20.0f, 20.0f};
    Mat4 mView = Mat4::identity();
    Mat4 mProj = Mat4::identity();
    Mat4 mViewProj = Mat4::identity();
    Mat4 mInvViewProj = Mat4::identity();
};

} // namespace rts
