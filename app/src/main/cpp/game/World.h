#pragma once

#include "math/Math3D.h"
#include <cstdint>

namespace rts {

constexpr int MAX_TANKS = 32;
constexpr int MAX_SHELLS = 64;
constexpr int MAX_PARTICLES = 180;
constexpr int MAX_PROPS = 36;

struct Tank {
    bool active = false;
    bool isPlayer = true;
    bool selected = false;

    Vec3 pos{};
    Vec3 moveTarget{};
    bool hasMoveOrder = false;

    float hullYaw = 0.0f;
    float turretYaw = 0.0f;
    float speed = 0.0f;
    float recoil = 0.0f;
    float fireCooldown = 0.0f;
    float dustTimer = 0.0f;
    float aiTimer = 0.0f;

    int targetTankId = -1;
    float hp = 100.0f;
};

struct Shell {
    bool active = false;
    bool fromPlayer = true;
    Vec3 pos{};
    Vec3 vel{};
    float life = 0.0f;
};

struct Particle {
    bool active = false;
    Vec3 pos{};
    Vec3 vel{};
    Vec4 color{};
    float size = 0.3f;
    float life = 0.0f;
    float maxLife = 1.0f;
};

struct DesertProp {
    Vec3 pos{};
    Vec3 scale{};
    float yaw = 0.0f;
    Vec4 color{};
};

struct MoveMarker {
    bool active = false;
    Vec3 pos{};
    float timer = 0.0f;
    bool isAttack = false;
};

class World {
public:
    void init();
    void update(float dt);

    void handleGroundTap(const Vec3& hitPos);
    void selectAllPlayerTanks();
    void spawnPlayerTank();
    Vec3 getPlayerCenter() const;

    const Tank* getTanks() const { return mTanks; }
    const Shell* getShells() const { return mShells; }
    const Particle* getParticles() const { return mParticles; }
    const DesertProp* getProps() const { return mProps; }
    int getPropCount() const { return mPropCount; }
    const MoveMarker& getMoveMarker() const { return mMarker; }

    int getPlayerCount() const { return mPlayerCount; }
    int getEnemyCount() const { return mEnemyCount; }

private:
    int addTank(bool isPlayer, float x, float z, float yaw);
    void fireShell(Tank& shooter);
    void spawnExplosion(const Vec3& pos, int count);
    void spawnDust(const Vec3& pos);
    float nextRand();

    Tank mTanks[MAX_TANKS]{};
    Shell mShells[MAX_SHELLS]{};
    Particle mParticles[MAX_PARTICLES]{};
    DesertProp mProps[MAX_PROPS]{};
    int mPropCount = 0;

    MoveMarker mMarker{};
    int mPlayerCount = 0;
    int mEnemyCount = 0;
    float mRespawnTimer = 0.0f;
    uint32_t mRngState = 133742u;
};

} // namespace rts
