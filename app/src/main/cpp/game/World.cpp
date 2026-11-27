#include "game/World.h"
#include <cmath>

namespace rts {

float World::nextRand() {
    mRngState ^= mRngState << 13;
    mRngState ^= mRngState >> 17;
    mRngState ^= mRngState << 5;
    return static_cast<float>(mRngState & 0xFFFFu) / 65535.0f;
}

void World::init() {
    for (auto& t : mTanks) t = Tank{};
    for (auto& s : mShells) s = Shell{};
    for (auto& p : mParticles) p = Particle{};
    mMarker = MoveMarker{};

    // Spawn 3 Player Tanks in tactical wedge formation (Tank 0 pre-selected)
    int t0 = addTank(true,  0.0f,  8.0f, PI);
    int t1 = addTank(true, -5.0f, 11.0f, PI);
    int t2 = addTank(true,  5.0f, 11.0f, PI);
    if (t0 >= 0) mTanks[t0].selected = true;
    if (t1 >= 0) mTanks[t1].selected = true;
    if (t2 >= 0) mTanks[t2].selected = true;

    // Spawn 3 Enemy Desert Patrol Tanks
    addTank(false, -8.0f, -14.0f, 0.2f);
    addTank(false,  2.0f, -18.0f, 0.0f);
    addTank(false, 12.0f, -13.0f, -0.3f);

    // Scatter desert rocks & tactical bunkers around the battlefield
    mPropCount = 0;
    for (int i = 0; i < 28 && mPropCount < MAX_PROPS; ++i) {
        float px = (nextRand() - 0.5f) * 90.0f;
        float pz = (nextRand() - 0.5f) * 90.0f;
        // Keep central spawn zones clear
        if (std::fabs(px) < 12.0f && std::fabs(pz) < 16.0f) continue;

        DesertProp& prop = mProps[mPropCount++];
        bool isBunker = (i % 5 == 0);
        prop.pos = {px, getTerrainHeight(px, pz), pz};
        prop.yaw = nextRand() * TWO_PI;
        if (isBunker) {
            prop.scale = {2.8f, 1.3f, 2.2f};
            prop.color = {0.58f, 0.52f, 0.42f, 1.0f};
        } else {
            float r = 1.1f + nextRand() * 2.0f;
            prop.scale = {r, 0.65f + nextRand() * 1.0f, r * 0.85f};
            prop.color = {0.66f, 0.54f, 0.36f, 1.0f};
        }
    }
}

int World::addTank(bool isPlayer, float x, float z, float yaw) {
    for (int i = 0; i < MAX_TANKS; ++i) {
        if (!mTanks[i].active) {
            Tank& t = mTanks[i];
            t = Tank{};
            t.active = true;
            t.isPlayer = isPlayer;
            t.pos = {x, getTerrainHeight(x, z), z};
            t.moveTarget = t.pos;
            t.hullYaw = yaw;
            t.turretYaw = yaw;
            t.hp = 100.0f;
            return i;
        }
    }
    return -1;
}

void World::selectAllPlayerTanks() {
    for (auto& t : mTanks) {
        if (t.active && t.isPlayer) t.selected = true;
    }
}

void World::spawnPlayerTank() {
    float ox = (nextRand() - 0.5f) * 10.0f;
    float oz = 10.0f + nextRand() * 6.0f;
    int id = addTank(true, ox, oz, PI);
    if (id >= 0) {
        mTanks[id].selected = true;
    }
}

Vec3 World::getPlayerCenter() const {
    Vec3 sum{};
    int count = 0;
    for (const auto& t : mTanks) {
        if (t.active && t.isPlayer) {
            sum += t.pos;
            ++count;
        }
    }
    if (count == 0) return {0.0f, 0.0f, 4.0f};
    return sum * (1.0f / static_cast<float>(count));
}

void World::handleGroundTap(const Vec3& hitPos) {
    // 1. Check if user tapped on a friendly or enemy tank
    int tappedId = -1;
    float bestDistSq = 3.2f * 3.2f;
    for (int i = 0; i < MAX_TANKS; ++i) {
        if (!mTanks[i].active) continue;
        float dx = mTanks[i].pos.x - hitPos.x;
        float dz = mTanks[i].pos.z - hitPos.z;
        float d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
            bestDistSq = d2;
            tappedId = i;
        }
    }

    if (tappedId >= 0) {
        if (mTanks[tappedId].isPlayer) {
            // Select only this friendly tank
            for (int i = 0; i < MAX_TANKS; ++i) {
                if (mTanks[i].active && mTanks[i].isPlayer) {
                    mTanks[i].selected = (i == tappedId);
                }
            }
            return;
        } else {
            // Command all selected player tanks to attack this enemy!
            for (auto& t : mTanks) {
                if (t.active && t.isPlayer && t.selected) {
                    t.targetTankId = tappedId;
                    t.hasMoveOrder = false;
                }
            }
            mMarker = {true, mTanks[tappedId].pos, 0.9f, true};
            return;
        }
    }

    // 2. Otherwise move all selected player tanks in neat formation offsets
    int selIdx = 0;
    bool anySelected = false;
    for (auto& t : mTanks) {
        if (t.active && t.isPlayer && t.selected) {
            anySelected = true;
            float angle = static_cast<float>(selIdx) * 2.1f;
            float radius = (selIdx == 0) ? 0.0f : 3.2f;
            float tx = clampf(hitPos.x + std::cos(angle) * radius, -48.0f, 48.0f);
            float tz = clampf(hitPos.z + std::sin(angle) * radius, -48.0f, 48.0f);
            t.moveTarget = {tx, getTerrainHeight(tx, tz), tz};
            t.hasMoveOrder = true;
            t.targetTankId = -1;
            ++selIdx;
        }
    }

    // If none were selected, auto-select all and move them
    if (!anySelected) {
        selectAllPlayerTanks();
        handleGroundTap(hitPos);
        return;
    }

    mMarker = {true, hitPos, 0.85f, false};
}

void World::fireShell(Tank& shooter) {
    for (auto& s : mShells) {
        if (!s.active) {
            float dirX = std::sin(shooter.turretYaw);
            float dirZ = std::cos(shooter.turretYaw);
            s.active = true;
            s.fromPlayer = shooter.isPlayer;
            s.pos = {
                shooter.pos.x + dirX * 2.4f,
                shooter.pos.y + 1.05f,
                shooter.pos.z + dirZ * 2.4f
            };
            s.vel = {dirX * 34.0f, 0.4f, dirZ * 34.0f};
            s.life = 1.6f;

            shooter.recoil = 0.42f;
            shooter.fireCooldown = shooter.isPlayer ? 1.15f : 1.65f;

            // Muzzle flash particles
            for (int k = 0; k < 4; ++k) {
                for (auto& p : mParticles) {
                    if (!p.active) {
                        p.active = true;
                        p.pos = s.pos;
                        p.vel = {dirX * 4.0f + (nextRand() - 0.5f) * 2.5f,
                                 1.0f + nextRand() * 1.5f,
                                 dirZ * 4.0f + (nextRand() - 0.5f) * 2.5f};
                        p.color = {1.0f, 0.78f, 0.25f, 1.0f};
                        p.size = 0.35f;
                        p.life = 0.22f;
                        p.maxLife = 0.22f;
                        break;
                    }
                }
            }
            return;
        }
    }
}

void World::spawnExplosion(const Vec3& pos, int count) {
    int spawned = 0;
    for (auto& p : mParticles) {
        if (!p.active) {
            p.active = true;
            p.pos = pos;
            float a = nextRand() * TWO_PI;
            float spd = 2.0f + nextRand() * 6.5f;
            p.vel = {std::cos(a) * spd, 2.5f + nextRand() * 5.0f, std::sin(a) * spd};
            bool isFire = (spawned % 2 == 0);
            p.color = isFire ? Vec4(1.0f, 0.45f, 0.1f, 1.0f) : Vec4(0.32f, 0.28f, 0.25f, 0.9f);
            p.size = isFire ? 0.52f : 0.65f;
            p.life = 0.45f + nextRand() * 0.35f;
            p.maxLife = p.life;
            if (++spawned >= count) break;
        }
    }
}

void World::spawnDust(const Vec3& pos) {
    for (auto& p : mParticles) {
        if (!p.active) {
            p.active = true;
            p.pos = {pos.x + (nextRand() - 0.5f) * 1.2f, pos.y + 0.15f, pos.z + (nextRand() - 0.5f) * 1.2f};
            p.vel = {(nextRand() - 0.5f) * 0.8f, 0.7f + nextRand() * 0.6f, (nextRand() - 0.5f) * 0.8f};
            p.color = {0.84f, 0.72f, 0.50f, 0.75f};
            p.size = 0.34f;
            p.life = 0.42f;
            p.maxLife = 0.42f;
            return;
        }
    }
}

void World::update(float dt) {
    if (mMarker.active) {
        mMarker.timer -= dt;
        if (mMarker.timer <= 0.0f) mMarker.active = false;
    }

    int pCount = 0;
    int eCount = 0;

    // 1. Update tanks (AI, movement, soft separation, turret tracking & firing)
    for (int i = 0; i < MAX_TANKS; ++i) {
        Tank& t = mTanks[i];
        if (!t.active) continue;
        if (t.isPlayer) ++pCount; else ++eCount;

        if (t.recoil > 0.0f) t.recoil = clampf(t.recoil - dt * 1.8f, 0.0f, 1.0f);
        if (t.fireCooldown > 0.0f) t.fireCooldown -= dt;

        // Simple enemy patrol AI
        if (!t.isPlayer) {
            t.aiTimer -= dt;
            if (t.aiTimer <= 0.0f && !t.hasMoveOrder) {
                t.aiTimer = 3.5f + nextRand() * 3.0f;
                float px = clampf(t.pos.x + (nextRand() - 0.5f) * 18.0f, -36.0f, 36.0f);
                float pz = clampf(-14.0f + (nextRand() - 0.5f) * 16.0f, -38.0f, 4.0f);
                t.moveTarget = {px, getTerrainHeight(px, pz), pz};
                t.hasMoveOrder = true;
            }
        }

        // Acquire nearest hostile target within engagement range
        if (t.targetTankId < 0 || !mTanks[t.targetTankId].active) {
            t.targetTankId = -1;
            float bestRangeSq = 24.0f * 24.0f;
            for (int j = 0; j < MAX_TANKS; ++j) {
                if (!mTanks[j].active || mTanks[j].isPlayer == t.isPlayer) continue;
                float dx = mTanks[j].pos.x - t.pos.x;
                float dz = mTanks[j].pos.z - t.pos.z;
                float d2 = dx * dx + dz * dz;
                if (d2 < bestRangeSq) {
                    bestRangeSq = d2;
                    t.targetTankId = j;
                }
            }
        }

        // Movement toward waypoint
        if (t.hasMoveOrder) {
            float dx = t.moveTarget.x - t.pos.x;
            float dz = t.moveTarget.z - t.pos.z;
            float dist = std::sqrt(dx * dx + dz * dz);
            if (dist < 0.75f) {
                t.hasMoveOrder = false;
                t.speed = lerpf(t.speed, 0.0f, clampf(dt * 8.0f, 0.0f, 1.0f));
            } else {
                float desiredYaw = std::atan2(dx, dz);
                t.hullYaw = moveAngleTowards(t.hullYaw, desiredYaw, 2.8f * dt);
                float align = std::cos(wrapAngle(desiredYaw - t.hullYaw));
                float maxSpd = t.isPlayer ? 7.8f : 5.4f;
                float targetSpd = maxSpd * clampf(align, 0.15f, 1.0f);
                t.speed = lerpf(t.speed, targetSpd, clampf(dt * 5.0f, 0.0f, 1.0f));

                t.pos.x += std::sin(t.hullYaw) * t.speed * dt;
                t.pos.z += std::cos(t.hullYaw) * t.speed * dt;

                t.dustTimer -= dt;
                if (t.dustTimer <= 0.0f && t.speed > 2.0f) {
                    t.dustTimer = 0.12f;
                    spawnDust({t.pos.x - std::sin(t.hullYaw) * 1.4f, t.pos.y, t.pos.z - std::cos(t.hullYaw) * 1.4f});
                }
            }
        } else {
            t.speed = lerpf(t.speed, 0.0f, clampf(dt * 8.0f, 0.0f, 1.0f));
        }

        // Soft tank-to-tank separation so tanks never clip through each other
        for (int j = 0; j < MAX_TANKS; ++j) {
            if (i == j || !mTanks[j].active) continue;
            float dx = t.pos.x - mTanks[j].pos.x;
            float dz = t.pos.z - mTanks[j].pos.z;
            float d2 = dx * dx + dz * dz;
            constexpr float minDist = 3.1f;
            if (d2 > 1e-4f && d2 < minDist * minDist) {
                float d = std::sqrt(d2);
                float push = (minDist - d) * 2.5f * dt;
                t.pos.x += (dx / d) * push;
                t.pos.z += (dz / d) * push;
            }
        }

        t.pos.x = clampf(t.pos.x, -50.0f, 50.0f);
        t.pos.z = clampf(t.pos.z, -50.0f, 50.0f);
        t.pos.y = getTerrainHeight(t.pos.x, t.pos.z);

        // Turret aiming & firing
        if (t.targetTankId >= 0 && mTanks[t.targetTankId].active) {
            const Tank& enemy = mTanks[t.targetTankId];
            float dx = enemy.pos.x - t.pos.x;
            float dz = enemy.pos.z - t.pos.z;
            float distSq = dx * dx + dz * dz;
            float aimYaw = std::atan2(dx, dz);
            t.turretYaw = moveAngleTowards(t.turretYaw, aimYaw, 3.2f * dt);

            if (distSq < 25.0f * 25.0f &&
                std::fabs(wrapAngle(aimYaw - t.turretYaw)) < 0.14f &&
                t.fireCooldown <= 0.0f) {
                fireShell(t);
            }
        } else {
            // Smoothly align turret forward with hull when idle/moving
            t.turretYaw = moveAngleTowards(t.turretYaw, t.hullYaw, 2.0f * dt);
        }
    }

    // 2. Update shells & impact detection
    for (auto& s : mShells) {
        if (!s.active) continue;
        s.pos += s.vel * dt;
        s.vel.y -= 3.5f * dt;
        s.life -= dt;

        if (s.life <= 0.0f || s.pos.y <= getTerrainHeight(s.pos.x, s.pos.z)) {
            spawnExplosion(s.pos, 6);
            s.active = false;
            continue;
        }

        for (auto& t : mTanks) {
            if (!t.active || t.isPlayer == s.fromPlayer) continue;
            float dx = t.pos.x - s.pos.x;
            float dz = t.pos.z - s.pos.z;
            if (dx * dx + dz * dz < 1.85f * 1.85f) {
                t.hp -= 35.0f;
                spawnExplosion(s.pos, 10);
                s.active = false;
                if (t.hp <= 0.0f) {
                    spawnExplosion(t.pos, 22);
                    t.active = false;
                }
                break;
            }
        }
    }

    // 3. Update particles
    for (auto& p : mParticles) {
        if (!p.active) continue;
        p.pos += p.vel * dt;
        p.vel.y -= 7.5f * dt;
        p.life -= dt;
        if (p.life <= 0.0f) p.active = false;
    }

    // Keep battlefield lively: respawn enemy wave when cleared
    if (eCount == 0) {
        mRespawnTimer += dt;
        if (mRespawnTimer > 3.0f) {
            mRespawnTimer = 0.0f;
            addTank(false, -10.0f, -20.0f, 0.2f);
            addTank(false,   0.0f, -22.0f, 0.0f);
            addTank(false,  10.0f, -20.0f, -0.2f);
            eCount = 3;
        }
    }

    mPlayerCount = pCount;
    mEnemyCount = eCount;
}

} // namespace rts
