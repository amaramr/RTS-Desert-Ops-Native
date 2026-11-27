#pragma once

#include <GLES3/gl3.h>
#include <cstdint>
#include <vector>
#include "math/Math3D.h"

namespace rts {

struct Vertex {
    float px, py, pz;
    float nx, ny, nz;
};

struct InstanceData {
    Mat4 model;
    Vec4 color; // rgb + alpha (or emissive flag in alpha when opaque)
};

class Mesh {
public:
    Mesh() = default;
    ~Mesh();

    void upload(const std::vector<Vertex>& verts, const std::vector<uint16_t>& indices, GLuint sharedInstanceVbo);
    void drawSingle() const;
    void drawInstanced(int count) const;
    void destroy();

private:
    GLuint mVao = 0;
    GLuint mVbo = 0;
    GLuint mEbo = 0;
    GLsizei mIndexCount = 0;
};

namespace MeshBuilder {
    void buildDesertTerrain(float halfSize, int gridRes, std::vector<Vertex>& v, std::vector<uint16_t>& idx);
    void buildTankHull(std::vector<Vertex>& v, std::vector<uint16_t>& idx);
    void buildTankTracks(std::vector<Vertex>& v, std::vector<uint16_t>& idx);
    void buildTankTurret(std::vector<Vertex>& v, std::vector<uint16_t>& idx);
    void buildTankBarrel(std::vector<Vertex>& v, std::vector<uint16_t>& idx);
    void buildBox(float sx, float sy, float sz, std::vector<Vertex>& v, std::vector<uint16_t>& idx);
    void buildRing(float innerR, float outerR, int segs, std::vector<Vertex>& v, std::vector<uint16_t>& idx);
    void buildQuad(float halfW, float halfL, std::vector<Vertex>& v, std::vector<uint16_t>& idx);
}

} // namespace rts
