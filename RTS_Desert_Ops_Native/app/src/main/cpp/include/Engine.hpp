#pragma once
#include <GLES3/gl3.h>
#include <atomic>
#include <array>
#include <cstdint>
#include <thread>
#include <vector>
#include "GLBLoader.hpp"
#include "Math.hpp"

namespace desert {
class GameEngine {
public:
    GameEngine();
    ~GameEngine();
    bool initGL();
    bool loadTankModel(const uint8_t* data,size_t size);
    void setTexture(int kind,int width,int height,const uint32_t* argb);
    void resize(int width,int height);
    void setRefreshRate(float hz);
    int frame();
    void setActive(bool active);
    void touch(int kind,float x,float y,float dx,float dy,float pinch,float twist,int pointers,int width,int height);
    void command(int command);
    void setQuality(int quality);
    int buildingHealth() const { return buildingHealth_.load(std::memory_order_relaxed); }
private:
    struct GpuMesh { GLuint vao=0,vbo=0,ebo=0; GLsizei count=0; bool indexed=true; };
    struct Particle { Vec3 p; Vec3 velocity; float life=0, maxLife=0, size=0; int type=0; };
    struct AtomParticle { std::atomic<float> x{0},y{0},z{0},life{0},size{0}; std::atomic<int> type{0}; };

    std::atomic<bool> running_{false};
    std::thread logicThread_;
    std::atomic<float> tankX_{-3.2f},tankZ_{3.0f},tankHeading_{2.12f},tankSpeed_{0.0f};
    std::atomic<float> turretRelative_{0.0f},barrelPitch_{0.0f},recoil_{0.0f};
    std::atomic<float> wheelLeft_{0.0f},wheelRight_{0.0f};
    std::atomic<float> targetX_{0.0f},targetZ_{0.0f};
    std::atomic<bool> hasTarget_{false},attackOrder_{false},selected_{true};
    std::atomic<int> buildingHealth_{100};
    std::atomic<float> shellX_{0},shellY_{0},shellZ_{0};
    std::atomic<bool> shellActive_{false};
    std::atomic<float> explosionX_{0},explosionY_{0},explosionZ_{0},explosionTimer_{0};
    std::atomic<int> pendingCommand_{0};
    std::atomic<int> quality_{0};
    std::array<AtomParticle,48> particles_{};

    GLuint program_=0,terrainTexture_=0,bodyTexture_=0,trackTexture_=0,normalTexture_=0;
    GLuint fbo_=0,fboColor_=0,fboDepth_=0;
    GLuint particleVao_=0,particleVbo_=0,ringVao_=0,ringVbo_=0;
    int screenW_=1,screenH_=1,renderW_=1,renderH_=1;
    float renderScale_=0.86f,qualityMaxScale_=0.94f;
    int frameCount_=0,fps_=0;
    float fpsTimer_=0.0f;
    uint64_t lastFrameNs_=0;
    float smoothedFrameMs_=11.1f,targetFrameMs_=11.1f,adaptiveAdjustTimerMs_=0.0f;

    GpuMesh groundMesh_{},outerMesh_{},buildingMesh_{},ruinsMesh_{},rockMesh_{},contactShadow_{};
    std::vector<GpuMesh> tankMeshes_;
    std::vector<std::string> tankMeshNames_;
    GLuint rockInstanceVbo_=0;
    GLsizei rockInstances_=0;
    float cameraDistance_=16.5f,cameraAzimuth_=0.08f,cameraPolar_=1.29f;
    Vec3 cameraTarget_{1.1f,1.35f,-0.8f};
    Vec3 cameraPosition_{0,12,18};
    bool glReady_=false,hasTank_=false,shadows_=true,effectsEnabled_=true;

    void logicLoop();
    void updateParticles(float dt);
    float groundHeight(float x,float z) const;
    void applyCommands();
    void updateCamera();
    void rebuildFbo();
    void uploadMesh(const CpuMesh& cpu,GpuMesh& gpu,bool instanced=false);
    void destroyMesh(GpuMesh& mesh);
    GLuint createTexture(int w,int h,const uint8_t* rgba,bool mipmaps=true);
    GLuint compileProgram(const char* vs,const char* fs);
    void buildWorld();
    void buildRockInstances();
    void drawScene();
    void drawMesh(const GpuMesh& mesh,const Mat4& model,int textureMode,bool normalMap=false,float trackOffset=0,float wheelL=0,float wheelR=0,bool wheel=false,bool unlit=false,float damage=0);
    void drawInstancedRocks(const Mat4& vp);
    void drawEffects(const Mat4& vp);
    void updateAdaptiveResolution(float frameMs);
    Vec3 screenRayGround(float x,float y,int width,int height) const;
};
}
