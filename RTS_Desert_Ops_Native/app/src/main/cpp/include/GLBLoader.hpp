#pragma once
#include <cstdint>
#include <vector>
#include <string>
#include "Math.hpp"

namespace desert {
struct Vertex {
    float px,py,pz;
    float nx,ny,nz;
    float u,v;
    float pivotX,pivotY,pivotZ,pivotSide;
    float cr,cg,cb,ca;
};
struct CpuMesh {
    std::string name;
    int material=2;
    std::vector<Vertex> vertices;
    std::vector<uint32_t> indices;
};
struct TankAsset { std::vector<CpuMesh> meshes; bool valid=false; };
class GLBLoader {
public:
    static TankAsset load(const uint8_t* bytes,size_t size);
};
}
