#include "render/Mesh.h"
#include <cmath>
#include <cstddef>

namespace rts {

Mesh::~Mesh() {
    destroy();
}

void Mesh::destroy() {
    if (mEbo) { glDeleteBuffers(1, &mEbo); mEbo = 0; }
    if (mVbo) { glDeleteBuffers(1, &mVbo); mVbo = 0; }
    if (mVao) { glDeleteVertexArrays(1, &mVao); mVao = 0; }
    mIndexCount = 0;
}

void Mesh::upload(const std::vector<Vertex>& verts, const std::vector<uint16_t>& indices, GLuint sharedInstanceVbo) {
    destroy();
    mIndexCount = static_cast<GLsizei>(indices.size());

    glGenVertexArrays(1, &mVao);
    glGenBuffers(1, &mVbo);
    glGenBuffers(1, &mEbo);

    glBindVertexArray(mVao);

    glBindBuffer(GL_ARRAY_BUFFER, mVbo);
    glBufferData(GL_ARRAY_BUFFER, static_cast<GLsizeiptr>(verts.size() * sizeof(Vertex)), verts.data(), GL_STATIC_DRAW);

    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, mEbo);
    glBufferData(GL_ELEMENT_ARRAY_BUFFER, static_cast<GLsizeiptr>(indices.size() * sizeof(uint16_t)), indices.data(), GL_STATIC_DRAW);

    // Location 0: position
    glEnableVertexAttribArray(0);
    glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, sizeof(Vertex), reinterpret_cast<void*>(offsetof(Vertex, px)));

    // Location 1: normal
    glEnableVertexAttribArray(1);
    glVertexAttribPointer(1, 3, GL_FLOAT, GL_FALSE, sizeof(Vertex), reinterpret_cast<void*>(offsetof(Vertex, nx)));

    // Optional instancing attributes (Locations 2..6)
    if (sharedInstanceVbo != 0) {
        glBindBuffer(GL_ARRAY_BUFFER, sharedInstanceVbo);
        constexpr GLsizei stride = static_cast<GLsizei>(sizeof(InstanceData));
        for (int col = 0; col < 4; ++col) {
            glEnableVertexAttribArray(2 + col);
            glVertexAttribPointer(2 + col, 4, GL_FLOAT, GL_FALSE, stride,
                                  reinterpret_cast<void*>(static_cast<uintptr_t>(col * 4 * sizeof(float))));
            glVertexAttribDivisor(2 + col, 1);
        }
        glEnableVertexAttribArray(6);
        glVertexAttribPointer(6, 4, GL_FLOAT, GL_FALSE, stride,
                              reinterpret_cast<void*>(offsetof(InstanceData, color)));
        glVertexAttribDivisor(6, 1);
    }

    glBindVertexArray(0);
}

void Mesh::drawSingle() const {
    if (!mVao || mIndexCount <= 0) return;
    glBindVertexArray(mVao);
    glDrawElements(GL_TRIANGLES, mIndexCount, GL_UNSIGNED_SHORT, nullptr);
}

void Mesh::drawInstanced(int count) const {
    if (!mVao || mIndexCount <= 0 || count <= 0) return;
    glBindVertexArray(mVao);
    glDrawElementsInstanced(GL_TRIANGLES, mIndexCount, GL_UNSIGNED_SHORT, nullptr, count);
}

namespace {

void appendBox(std::vector<Vertex>& v, std::vector<uint16_t>& idx,
               float cx, float cy, float cz, float hx, float hy, float hz) {
    struct Face { Vec3 n; Vec3 p[4]; };
    const Face faces[6] = {
        // +Y top
        {{0, 1, 0},  {{cx-hx, cy+hy, cz+hz}, {cx+hx, cy+hy, cz+hz}, {cx+hx, cy+hy, cz-hz}, {cx-hx, cy+hy, cz-hz}}},
        // -Y bottom
        {{0, -1, 0}, {{cx-hx, cy-hy, cz-hz}, {cx+hx, cy-hy, cz-hz}, {cx+hx, cy-hy, cz+hz}, {cx-hx, cy-hy, cz+hz}}},
        // +Z front
        {{0, 0, 1},  {{cx-hx, cy-hy, cz+hz}, {cx+hx, cy-hy, cz+hz}, {cx+hx, cy+hy, cz+hz}, {cx-hx, cy+hy, cz+hz}}},
        // -Z back
        {{0, 0, -1}, {{cx+hx, cy-hy, cz-hz}, {cx-hx, cy-hy, cz-hz}, {cx-hx, cy+hy, cz-hz}, {cx+hx, cy+hy, cz-hz}}},
        // +X right
        {{1, 0, 0},  {{cx+hx, cy-hy, cz+hz}, {cx+hx, cy-hy, cz-hz}, {cx+hx, cy+hy, cz-hz}, {cx+hx, cy+hy, cz+hz}}},
        // -X left
        {{-1, 0, 0}, {{cx-hx, cy-hy, cz-hz}, {cx-hx, cy-hy, cz+hz}, {cx-hx, cy+hy, cz+hz}, {cx-hx, cy+hy, cz-hz}}}
    };

    for (const auto& f : faces) {
        uint16_t base = static_cast<uint16_t>(v.size());
        for (int i = 0; i < 4; ++i) {
            v.push_back({f.p[i].x, f.p[i].y, f.p[i].z, f.n.x, f.n.y, f.n.z});
        }
        idx.push_back(base + 0); idx.push_back(base + 1); idx.push_back(base + 2);
        idx.push_back(base + 0); idx.push_back(base + 2); idx.push_back(base + 3);
    }
}

} // namespace

namespace MeshBuilder {

void buildDesertTerrain(float halfSize, int gridRes, std::vector<Vertex>& v, std::vector<uint16_t>& idx) {
    v.clear();
    idx.clear();
    const int cols = gridRes + 1;
    v.reserve(cols * cols);
    idx.reserve(gridRes * gridRes * 6);

    const float step = (halfSize * 2.0f) / static_cast<float>(gridRes);
    const float eps = 0.25f;

    for (int z = 0; z <= gridRes; ++z) {
        float wz = -halfSize + z * step;
        for (int x = 0; x <= gridRes; ++x) {
            float wx = -halfSize + x * step;
            float wy = getTerrainHeight(wx, wz);

            float hx1 = getTerrainHeight(wx + eps, wz);
            float hx0 = getTerrainHeight(wx - eps, wz);
            float hz1 = getTerrainHeight(wx, wz + eps);
            float hz0 = getTerrainHeight(wx, wz - eps);
            Vec3 n = normalize({hx0 - hx1, 2.0f * eps, hz0 - hz1});

            v.push_back({wx, wy, wz, n.x, n.y, n.z});
        }
    }

    for (int z = 0; z < gridRes; ++z) {
        for (int x = 0; x < gridRes; ++x) {
            uint16_t i0 = static_cast<uint16_t>(z * cols + x);
            uint16_t i1 = i0 + 1;
            uint16_t i2 = static_cast<uint16_t>((z + 1) * cols + x);
            uint16_t i3 = i2 + 1;
            idx.push_back(i0); idx.push_back(i2); idx.push_back(i1);
            idx.push_back(i1); idx.push_back(i2); idx.push_back(i3);
        }
    }
}

void buildTankHull(std::vector<Vertex>& v, std::vector<uint16_t>& idx) {
    v.clear(); idx.clear();
    // Main armored lower chassis
    appendBox(v, idx, 0.0f, 0.45f, 0.0f, 0.85f, 0.28f, 1.45f);
    // Upper sloped deck / engine housing
    appendBox(v, idx, 0.0f, 0.72f, -0.15f, 0.68f, 0.14f, 1.10f);
    // Front glacis bumper
    appendBox(v, idx, 0.0f, 0.56f, 1.32f, 0.72f, 0.14f, 0.22f);
}

void buildTankTracks(std::vector<Vertex>& v, std::vector<uint16_t>& idx) {
    v.clear(); idx.clear();
    // Left armored track assembly
    appendBox(v, idx, -0.98f, 0.34f, 0.0f, 0.24f, 0.34f, 1.62f);
    // Right armored track assembly
    appendBox(v, idx,  0.98f, 0.34f, 0.0f, 0.24f, 0.34f, 1.62f);
}

void buildTankTurret(std::vector<Vertex>& v, std::vector<uint16_t>& idx) {
    v.clear(); idx.clear();
    // Main turret body (centered at local origin so it pivots cleanly)
    appendBox(v, idx, 0.0f, 0.22f, -0.05f, 0.62f, 0.24f, 0.78f);
    // Rear bustle rack
    appendBox(v, idx, 0.0f, 0.26f, -0.88f, 0.48f, 0.16f, 0.22f);
    // Commander hatch / cupola
    appendBox(v, idx, 0.22f, 0.50f, -0.22f, 0.18f, 0.08f, 0.18f);
}

void buildTankBarrel(std::vector<Vertex>& v, std::vector<uint16_t>& idx) {
    v.clear(); idx.clear();
    // Mantlet shield
    appendBox(v, idx, 0.0f, 0.0f, 0.65f, 0.26f, 0.16f, 0.22f);
    // Main cannon tube extending along +Z
    appendBox(v, idx, 0.0f, 0.0f, 1.65f, 0.09f, 0.09f, 1.05f);
    // Muzzle brake at barrel tip
    appendBox(v, idx, 0.0f, 0.0f, 2.72f, 0.13f, 0.12f, 0.14f);
}

void buildBox(float sx, float sy, float sz, std::vector<Vertex>& v, std::vector<uint16_t>& idx) {
    v.clear(); idx.clear();
    appendBox(v, idx, 0.0f, sy * 0.5f, 0.0f, sx * 0.5f, sy * 0.5f, sz * 0.5f);
}

void buildRing(float innerR, float outerR, int segs, std::vector<Vertex>& v, std::vector<uint16_t>& idx) {
    v.clear(); idx.clear();
    for (int i = 0; i <= segs; ++i) {
        float a = (static_cast<float>(i) / segs) * TWO_PI;
        float ca = std::cos(a);
        float sa = std::sin(a);
        v.push_back({ca * innerR, 0.06f, sa * innerR, 0.0f, 1.0f, 0.0f});
        v.push_back({ca * outerR, 0.06f, sa * outerR, 0.0f, 1.0f, 0.0f});
    }
    for (int i = 0; i < segs; ++i) {
        uint16_t b = static_cast<uint16_t>(i * 2);
        idx.push_back(b + 0); idx.push_back(b + 2); idx.push_back(b + 1);
        idx.push_back(b + 1); idx.push_back(b + 2); idx.push_back(b + 3);
    }
}

void buildQuad(float halfW, float halfL, std::vector<Vertex>& v, std::vector<uint16_t>& idx) {
    v.clear(); idx.clear();
    v.push_back({-halfW, 0.04f,  halfL, 0.0f, 1.0f, 0.0f});
    v.push_back({ halfW, 0.04f,  halfL, 0.0f, 1.0f, 0.0f});
    v.push_back({ halfW, 0.04f, -halfL, 0.0f, 1.0f, 0.0f});
    v.push_back({-halfW, 0.04f, -halfL, 0.0f, 1.0f, 0.0f});
    idx = {0, 1, 2, 0, 2, 3};
}

} // namespace MeshBuilder
} // namespace rts
