#include "Engine.hpp"
#include "CoreAffinity.hpp"
#include "Shaders.hpp"
#include <android/log.h>
#include <chrono>
#include <cmath>
#include <cstring>
#include <string>
#include <algorithm>
#include <random>
#include <chrono>
#include <GLES3/gl3ext.h>

#define LOG_TAG "DesertOpsNative"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

namespace desert {
namespace {
constexpr float PI=3.14159265358979323846f;
static uint64_t nowNs(){return static_cast<uint64_t>(std::chrono::duration_cast<std::chrono::nanoseconds>(std::chrono::steady_clock::now().time_since_epoch()).count());}

struct Builder {
    std::vector<Vertex> vertices;std::vector<uint32_t> indices;
    void tri(Vertex a,Vertex b,Vertex c){uint32_t n=static_cast<uint32_t>(vertices.size());vertices.push_back(a);vertices.push_back(b);vertices.push_back(c);indices.push_back(n);indices.push_back(n+1);indices.push_back(n+2);}
    static Vertex make(Vec3 p,Vec3 n,float u,float v,std::array<float,4> c){Vertex x{};x.px=p.x;x.py=p.y;x.pz=p.z;x.nx=n.x;x.ny=n.y;x.nz=n.z;x.u=u;x.v=v;x.cr=c[0];x.cg=c[1];x.cb=c[2];x.ca=c[3];return x;}
    void box(Vec3 center,Vec3 size,std::array<float,4> color,float rotY=0){
        const float hx=size.x*.5f,hy=size.y*.5f,hz=size.z*.5f;const float c=std::cos(rotY),s=std::sin(rotY);
        auto point=[&](float x,float y,float z){return Vec3{center.x+x*c+z*s,center.y+y,center.z-z*c+x*s};};
        const Vec3 p[8]={point(-hx,-hy,-hz),point(hx,-hy,-hz),point(hx,hy,-hz),point(-hx,hy,-hz),point(-hx,-hy,hz),point(hx,-hy,hz),point(hx,hy,hz),point(-hx,hy,hz)};
        const int faces[6][4]={{0,1,2,3},{5,4,7,6},{4,0,3,7},{1,5,6,2},{3,2,6,7},{4,5,1,0}};
        const Vec3 normals[6]={{0,0,-1},{0,0,1},{-1,0,0},{1,0,0},{0,1,0},{0,-1,0}};
        for(int f=0;f<6;f++){int a=faces[f][0],b=faces[f][1],d=faces[f][2],e=faces[f][3];Vec3 n=normals[f];
            auto rnorm=Vec3{n.x*c+n.z*s,n.y,-n.x*s+n.z*c};
            tri(make(p[a],rnorm,0,0,color),make(p[b],rnorm,1,0,color),make(p[d],rnorm,1,1,color));
            tri(make(p[a],rnorm,0,0,color),make(p[d],rnorm,1,1,color),make(p[e],rnorm,0,1,color));}
    }
    void cylinder(Vec3 center,float radius,float height,int sides,std::array<float,4> color){
        const float half=height*.5f;for(int i=0;i<sides;i++){float a0=2*PI*i/sides,a1=2*PI*(i+1)/sides;Vec3 p0{center.x+std::cos(a0)*radius,center.y-half,center.z+std::sin(a0)*radius};Vec3 p1{center.x+std::cos(a1)*radius,center.y-half,center.z+std::sin(a1)*radius};Vec3 p2{p1.x,center.y+half,p1.z},p3{p0.x,center.y+half,p0.z};Vec3 n0=normalize({std::cos(a0),0,std::sin(a0)}),n1=normalize({std::cos(a1),0,std::sin(a1)});tri(make(p0,n0,0,0,color),make(p1,n1,1,0,color),make(p2,n1,1,1,color));tri(make(p0,n0,0,0,color),make(p2,n1,1,1,color),make(p3,n0,0,1,color));
            Vec3 up{0,1,0};tri(make({center.x,center.y+half,center.z},up,.5f,.5f,color),make(p2,up,1,1,color),make(p3,up,0,1,color));Vec3 dn{0,-1,0};tri(make({center.x,center.y-half,center.z},dn,.5f,.5f,color),make(p1,dn,1,0,color),make(p0,dn,0,0,color));}
    }
};
static CpuMesh finish(Builder&& b,const std::string& name){CpuMesh m;m.name=name;m.material=2;m.vertices=std::move(b.vertices);m.indices=std::move(b.indices);return m;}
static float hashNoise(float x,float y){float v=std::sin(x*127.1f+y*311.7f)*43758.5453f;return v-std::floor(v);}
static std::array<float,4> sandColor(float x,float z){float g=.5f+.5f*std::sin(x*.34f+z*.21f)*std::cos(z*.29f-x*.13f);float n=hashNoise(x*3.3f,z*3.3f);float v=.82f+g*.08f+(n-.5f)*.06f;return {v*1.03f,v*.91f,v*.73f,1};}
}

GameEngine::GameEngine(){
    running_.store(true);logicThread_=std::thread(&GameEngine::logicLoop,this);
}
void GameEngine::setActive(bool active){
    if(active){if(!logicThread_.joinable()){running_.store(true);logicThread_=std::thread(&GameEngine::logicLoop,this);}}
    else{running_.store(false);if(logicThread_.joinable())logicThread_.join();}
}
GameEngine::~GameEngine(){
    running_.store(false);if(logicThread_.joinable())logicThread_.join();
    if(glReady_){
        destroyMesh(groundMesh_);destroyMesh(outerMesh_);destroyMesh(buildingMesh_);destroyMesh(ruinsMesh_);destroyMesh(rockMesh_);destroyMesh(contactShadow_);
        for(auto& m:tankMeshes_)destroyMesh(m);
        if(program_)glDeleteProgram(program_);if(bodyTexture_)glDeleteTextures(1,&bodyTexture_);if(trackTexture_)glDeleteTextures(1,&trackTexture_);if(normalTexture_)glDeleteTextures(1,&normalTexture_);if(terrainTexture_)glDeleteTextures(1,&terrainTexture_);
        if(rockInstanceVbo_)glDeleteBuffers(1,&rockInstanceVbo_);if(fbo_)glDeleteFramebuffers(1,&fbo_);if(fboColor_)glDeleteTextures(1,&fboColor_);if(fboDepth_)glDeleteRenderbuffers(1,&fboDepth_);
        if(ringVao_)glDeleteVertexArrays(1,&ringVao_);if(ringVbo_)glDeleteBuffers(1,&ringVbo_);if(particleVao_)glDeleteVertexArrays(1,&particleVao_);if(particleVbo_)glDeleteBuffers(1,&particleVbo_);
    }
}

GLuint GameEngine::compileProgram(const char* vs,const char* fs){
    auto compile=[](GLenum type,const char* src)->GLuint{GLuint s=glCreateShader(type);glShaderSource(s,1,&src,nullptr);glCompileShader(s);GLint ok=0;glGetShaderiv(s,GL_COMPILE_STATUS,&ok);if(!ok){char log[2048];glGetShaderInfoLog(s,sizeof(log),nullptr,log);LOGE("Shader compile: %s",log);glDeleteShader(s);return 0;}return s;};
    GLuint v=compile(GL_VERTEX_SHADER,vs),f=compile(GL_FRAGMENT_SHADER,fs);if(!v||!f){if(v)glDeleteShader(v);if(f)glDeleteShader(f);return 0;}GLuint p=glCreateProgram();glAttachShader(p,v);glAttachShader(p,f);glLinkProgram(p);glDeleteShader(v);glDeleteShader(f);GLint ok=0;glGetProgramiv(p,GL_LINK_STATUS,&ok);if(!ok){char log[2048];glGetProgramInfoLog(p,sizeof(log),nullptr,log);LOGE("Program link: %s",log);glDeleteProgram(p);return 0;}return p;
}

bool GameEngine::initGL(){
    CoreAffinity::pinCurrent(true);
    program_=compileProgram(VERTEX_SHADER,FRAGMENT_SHADER);if(!program_)return false;
    glEnable(GL_DEPTH_TEST);glDepthFunc(GL_LEQUAL);glEnable(GL_CULL_FACE);glCullFace(GL_BACK);glFrontFace(GL_CCW);glDisable(GL_DITHER);glDisable(GL_BLEND);
    buildWorld();
    glGenVertexArrays(1,&ringVao_);glGenBuffers(1,&ringVbo_);glBindVertexArray(ringVao_);glBindBuffer(GL_ARRAY_BUFFER,ringVbo_);glBufferData(GL_ARRAY_BUFFER,128*3*sizeof(float),nullptr,GL_DYNAMIC_DRAW);glEnableVertexAttribArray(0);glVertexAttribPointer(0,3,GL_FLOAT,GL_FALSE,3*sizeof(float),nullptr);glBindVertexArray(0);
    glGenVertexArrays(1,&particleVao_);glGenBuffers(1,&particleVbo_);
    glReady_=true;updateCamera();rebuildFbo();lastFrameNs_=nowNs();LOGI("OpenGL ES renderer ready");return true;
}

float GameEngine::groundHeight(float x,float z) const{
    float d=std::hypot(x,z);float h=std::sin(x*.14f+.5f)*std::cos(z*.13f)*.24f+std::sin((x-z)*.08f)*.14f;
    float db=std::hypot(x-4.6f,z+2.0f);float flat=clampf((db-3.6f)/3.8f,0,1);h*=flat;
    h+=std::exp(-((x+16)*(x+16)+(z+15)*(z+15))/130.0f)*2.1f;
    h+=std::exp(-((x-19)*(x-19)+(z+18)*(z+18))/150.0f)*2.4f;
    if(d>26){float f=clampf((d-26)/46.0f,0,1);h+=(std::sin(x*.055f)*std::cos(z*.048f)*2.8f+std::sin((x+z)*.03f)*1.6f)*f;}
    return h;
}

void GameEngine::uploadMesh(const CpuMesh& cpu,GpuMesh& gpu,bool instanced){
    destroyMesh(gpu);glGenVertexArrays(1,&gpu.vao);glGenBuffers(1,&gpu.vbo);glGenBuffers(1,&gpu.ebo);glBindVertexArray(gpu.vao);
    glBindBuffer(GL_ARRAY_BUFFER,gpu.vbo);glBufferData(GL_ARRAY_BUFFER,cpu.vertices.size()*sizeof(Vertex),cpu.vertices.data(),GL_STATIC_DRAW);
    glBindBuffer(GL_ELEMENT_ARRAY_BUFFER,gpu.ebo);glBufferData(GL_ELEMENT_ARRAY_BUFFER,cpu.indices.size()*sizeof(uint32_t),cpu.indices.data(),GL_STATIC_DRAW);
    GLsizei stride=sizeof(Vertex);
    glEnableVertexAttribArray(0);glVertexAttribPointer(0,3,GL_FLOAT,GL_FALSE,stride,(void*)offsetof(Vertex,px));
    glEnableVertexAttribArray(1);glVertexAttribPointer(1,3,GL_FLOAT,GL_FALSE,stride,(void*)offsetof(Vertex,nx));
    glEnableVertexAttribArray(2);glVertexAttribPointer(2,2,GL_FLOAT,GL_FALSE,stride,(void*)offsetof(Vertex,u));
    glEnableVertexAttribArray(3);glVertexAttribPointer(3,4,GL_FLOAT,GL_FALSE,stride,(void*)offsetof(Vertex,pivotX));
    glEnableVertexAttribArray(4);glVertexAttribPointer(4,4,GL_FLOAT,GL_FALSE,stride,(void*)offsetof(Vertex,cr));
    if(instanced&&rockInstanceVbo_){glBindBuffer(GL_ARRAY_BUFFER,rockInstanceVbo_);for(int i=0;i<4;i++){glEnableVertexAttribArray(5+i);glVertexAttribPointer(5+i,4,GL_FLOAT,GL_FALSE,20*sizeof(float),(void*)(i*4*sizeof(float)));glVertexAttribDivisor(5+i,1);}glEnableVertexAttribArray(9);glVertexAttribPointer(9,4,GL_FLOAT,GL_FALSE,20*sizeof(float),(void*)(16*sizeof(float)));glVertexAttribDivisor(9,1);}
    glBindVertexArray(0);gpu.count=static_cast<GLsizei>(cpu.indices.size());gpu.indexed=true;
}
void GameEngine::destroyMesh(GpuMesh& m){if(m.vao)glDeleteVertexArrays(1,&m.vao);if(m.vbo)glDeleteBuffers(1,&m.vbo);if(m.ebo)glDeleteBuffers(1,&m.ebo);m={};}

GLuint GameEngine::createTexture(int w,int h,const uint8_t* rgba,bool mipmaps){GLuint tex=0;glGenTextures(1,&tex);glBindTexture(GL_TEXTURE_2D,tex);glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,mipmaps?GL_LINEAR_MIPMAP_LINEAR:GL_LINEAR);glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MAG_FILTER,GL_LINEAR);glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_S,GL_REPEAT);glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_T,GL_REPEAT);glPixelStorei(GL_UNPACK_ALIGNMENT,1);glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA8,w,h,0,GL_RGBA,GL_UNSIGNED_BYTE,rgba);if(mipmaps)glGenerateMipmap(GL_TEXTURE_2D);glBindTexture(GL_TEXTURE_2D,0);return tex;}

void GameEngine::setTexture(int kind,int w,int h,const uint32_t* argb){if(!glReady_||!argb||w<=0||h<=0||w*h>4194304)return;std::vector<uint8_t> rgba(static_cast<size_t>(w)*h*4);for(int i=0;i<w*h;i++){uint32_t p=argb[i];rgba[i*4+0]=static_cast<uint8_t>((p>>16)&255);rgba[i*4+1]=static_cast<uint8_t>((p>>8)&255);rgba[i*4+2]=static_cast<uint8_t>(p&255);rgba[i*4+3]=static_cast<uint8_t>((p>>24)&255);}GLuint* dst=kind==0?&bodyTexture_:kind==1?&trackTexture_:&normalTexture_;if(*dst)glDeleteTextures(1,dst);*dst=createTexture(w,h,rgba.data(),true);LOGI("Texture %d loaded: %dx%d",kind,w,h);}

void GameEngine::buildWorld(){
    Builder ground;const int seg=28;for(int iz=0;iz<=seg;iz++){float z=-32.0f+64.0f*iz/seg;for(int ix=0;ix<=seg;ix++){float x=-32.0f+64.0f*ix/seg;float y=groundHeight(x,z);float hx=groundHeight(x+.12f,z)-groundHeight(x-.12f,z),hz=groundHeight(x,z+.12f)-groundHeight(x,z-.12f);Vec3 n=normalize({-hx,0.24f,-hz});auto col=sandColor(x,z);ground.vertices.push_back(Builder::make({x,y,z},n,(x+32)/8.0f,(z+32)/8.0f,col));}}
    for(int z=0;z<seg;z++)for(int x=0;x<seg;x++){uint32_t a=z*(seg+1)+x,b=a+1,c=a+seg+1,d=c+1;ground.indices.insert(ground.indices.end(),{a,c,b,b,c,d});}
    uploadMesh(finish(std::move(ground),"ground"),groundMesh_);

    Builder outer;const int os=26;for(int iz=0;iz<=os;iz++){float z=-170.0f+340.0f*iz/os;for(int ix=0;ix<=os;ix++){float x=-170.0f+340.0f*ix/os;float y=groundHeight(x,z)-.14f;float hx=groundHeight(x+.2f,z)-groundHeight(x-.2f,z),hz=groundHeight(x,z+.2f)-groundHeight(x,z-.2f);Vec3 n=normalize({-hx,0.55f,-hz});auto col=sandColor(x*.7f,z*.7f);col[0]*=.92f;col[1]*=.90f;col[2]*=.87f;outer.vertices.push_back(Builder::make({x,y,z},n,x/6.0f,z/6.0f,col));}}
    for(int z=0;z<os;z++)for(int x=0;x<os;x++){uint32_t a=z*(os+1)+x,b=a+1,c=a+os+1,d=c+1;bool ia=std::abs(outer.vertices[a].px)<30&&std::abs(outer.vertices[a].pz)<30,ib=std::abs(outer.vertices[b].px)<30&&std::abs(outer.vertices[b].pz)<30,ic=std::abs(outer.vertices[c].px)<30&&std::abs(outer.vertices[c].pz)<30,id=std::abs(outer.vertices[d].px)<30&&std::abs(outer.vertices[d].pz)<30;if(!(ia&&ib&&ic))outer.indices.insert(outer.indices.end(),{a,c,b});if(!(ib&&ic&&id))outer.indices.insert(outer.indices.end(),{b,c,d});}
    uploadMesh(finish(std::move(outer),"outer_dunes"),outerMesh_);

    Builder building;
    const std::array<float,4> wall={.77f,.70f,.57f,1},edge={.84f,.78f,.66f,1},roof={.66f,.59f,.47f,1},dark={.22f,.19f,.15f,1},wood={.30f,.23f,.15f,1},metal={.35f,.34f,.30f,1},sandbag={.57f,.49f,.36f,1};
    building.box({0,1.25f,0},{4.2f,2.5f,3.8f},wall);
    building.box({0,2.55f,0},{4.65f,.24f,4.2f},edge);
    building.box({0,2.78f,0},{4.7f,.2f,4.22f},roof);
    // Front and side parapets with a defensive opening.
    building.box({-1.48f,2.98f,1.92f},{1.55f,.42f,.22f},edge);
    building.box({1.45f,2.98f,1.92f},{1.75f,.42f,.22f},edge);
    building.box({0,3.12f,-1.91f},{4.55f,.55f,.22f},edge);
    building.box({-2.18f,3.12f,0},{.22f,.55f,3.9f},edge);
    building.box({2.18f,3.12f,0},{.22f,.55f,3.9f},edge);
    // Door, recessed frame, slit windows and steel bars.
    building.box({-.02f,.9f,1.93f},{1.05f,1.82f,.08f},wood);
    building.box({-.02f,.9f,1.99f},{.88f,1.64f,.035f},{.18f,.14f,.09f,1});
    building.box({1.4f,1.72f,1.94f},{.62f,.32f,.08f},dark);
    for(int i=0;i<4;i++)building.box({1.18f+i*.14f,1.72f,2.0f},{.035f,.42f,.06f},metal);
    // Upper room / roof access.
    building.box({-.58f,3.48f,-.28f},{2.15f,1.12f,1.82f},wall);
    building.box({-.58f,4.08f,-.28f},{2.32f,.16f,1.98f},edge);
    building.box({-.58f,3.55f,.66f},{.54f,.34f,.06f},dark);
    // Canopy and steel supports.
    building.box({-1.32f,2.2f,2.25f},{2.25f,.12f,1.52f},{.53f,.43f,.29f,1},-.08f);
    building.cylinder({-2.22f,1.25f,2.78f},.055f,2.45f,7,metal);
    building.cylinder({-.3f,1.25f,2.78f},.055f,2.45f,7,metal);
    // Sandbags and clutter around the entrance / right side.
    for(int i=0;i<5;i++){building.box({-2.2f+i*.42f,.25f,2.65f},{.42f,.34f,.32f},sandbag,(i%2)*.12f);}
    building.box({2.55f,.28f,.75f},{.92f,.56f,.72f},{.43f,.36f,.25f,1},.28f);
    building.cylinder({2.9f,.46f,-.1f},.28f,.88f,10,metal);
    building.cylinder({3.4f,.34f,.2f},.25f,.68f,10,wood);
    building.box({3.42f,.36f,-.64f},{1.42f,.09f,.88f},wood,.42f);
    building.box({-2.82f,.36f,.45f},{.96f,.7f,.82f},sandbag,-.22f);
    building.box({-3.0f,.26f,-.58f},{1.1f,.46f,.84f},wood,.38f);
    // Satellite dishes, antenna mast, pole and scraps on the roof.
    building.cylinder({-.78f,3.85f,.86f},.07f,.68f,8,metal);
    building.cylinder({-.72f,4.55f,.86f},.018f,1.05f,6,metal);
    building.cylinder({2.18f,1.3f,.95f},.04f,2.5f,7,metal);
    building.cylinder({.55f,3.18f,.4f},.09f,.55f,8,metal);
    building.box({.45f,3.0f,.35f},{.78f,.52f,.62f},metal,.12f);
    // Short angled fence / barricade on the eastern side.
    for(int i=0;i<4;i++)building.box({2.45f+i*.46f,.7f,-.55f-i*.12f},{.48f,1.35f,.08f},wood,-.25f+(i%2)*.08f);
    uploadMesh(finish(std::move(building),"military_building"),buildingMesh_);

    Builder ruins;for(int i=0;i<14;i++){float x=-2.2f+(i%5)*1.05f;float z=-1.7f+(i/5)*1.0f;ruins.box({x,.22f+(i%3)*.07f,z},{.9f,.28f+(i%4)*.12f,.5f},{.38f,.31f,.23f,1},(i*17%35)*.025f);}uploadMesh(finish(std::move(ruins),"building_ruins"),ruinsMesh_);

    Builder rocks;const std::array<float,4> rockCol={.49f,.43f,.34f,1};
    const Vec3 rv[6]={{0,.32f,0},{-.27f,0,0},{.27f,0,0},{0,0,.27f},{0,0,-.27f},{0,-.24f,0}};
    const int ri[8][3]={{0,1,3},{0,3,2},{0,2,4},{0,4,1},{5,3,1},{5,2,3},{5,4,2},{5,1,4}};
    for(int f=0;f<8;f++){Vec3 a=rv[ri[f][0]],b=rv[ri[f][1]],c=rv[ri[f][2]];Vec3 n=normalize(cross(b-a,c-a));rocks.tri(Builder::make(a,n,0,0,rockCol),Builder::make(b,n,1,0,rockCol),Builder::make(c,n,.5f,1,rockCol));}
    uploadMesh(finish(std::move(rocks),"dodeca_rock"),rockMesh_);buildRockInstances();

    Builder shadow;std::array<float,4> sh={.13f,.11f,.08f,.22f};for(int i=0;i<64;i++){float a0=2*PI*i/64,a1=2*PI*(i+1)/64;Vec3 center{0,.015f,0},p0{std::cos(a0)*1.9f,.015f,std::sin(a0)*2.8f},p1{std::cos(a1)*1.9f,.015f,std::sin(a1)*2.8f};shadow.tri(Builder::make(center,{0,1,0},.5f,.5f,sh),Builder::make(p0,{0,1,0},0,0,sh),Builder::make(p1,{0,1,0},1,1,sh));}uploadMesh(finish(std::move(shadow),"tank_contact_shadow"),contactShadow_);
}

void GameEngine::buildRockInstances(){
    struct Instance{float m[16];float c[4];};std::array<Instance,96> data{};int count=0;long seed=1337;auto rnd=[&](){seed=(seed*16807)%2147483647;return float(seed-1)/2147483646.0f;};
    auto add=[&](float x,float z,float s){if(count>=96)return;float gy=groundHeight(x,z)-s*.04f;float rx=rnd()*3.0f,ry=rnd()*6.0f,rz=rnd()*3.0f;float sx=s*(.9f+rnd()*.55f),sy=s*(.36f+rnd()*.24f),sz=s*(.85f+rnd()*.5f);Mat4 m=Mat4::translation(x,gy,z)*Mat4::rotationY(ry)*Mat4::rotationZ(rz)*Mat4::rotationX(rx)*Mat4::scale(sx,sy,sz);std::copy(m.v.begin(),m.v.end(),data[count].m);float shade=.72f+rnd()*.26f;data[count].c[0]=shade*1.02f;data[count].c[1]=shade*.96f;data[count].c[2]=shade*.88f;data[count].c[3]=1;count++;};
    for(int i=0;i<42;i++){float x=-7.4f+(rnd()-.5f)*7.4f;float z=7.6f+(rnd()-.5f)*4.5f;add(x,z,.14f+rnd()*.36f);}
    for(int i=0;i<54;i++){float a=rnd()*2*PI,rad=5.8f+rnd()*21;float x=std::cos(a)*rad,z=std::sin(a)*rad;if(std::hypot(x-4.6f,z+2.0f)<4.9f)continue;if(std::hypot(x+3.2f,z-3.0f)<4.2f)continue;add(x,z,.22f+rnd()*.85f);}
    rockInstances_=count;glGenBuffers(1,&rockInstanceVbo_);glBindVertexArray(rockMesh_.vao);glBindBuffer(GL_ARRAY_BUFFER,rockInstanceVbo_);glBufferData(GL_ARRAY_BUFFER,count*sizeof(Instance),data.data(),GL_STATIC_DRAW);
    for(int i=0;i<4;i++){glEnableVertexAttribArray(5+i);glVertexAttribPointer(5+i,4,GL_FLOAT,GL_FALSE,sizeof(Instance),(void*)(i*4*sizeof(float)));glVertexAttribDivisor(5+i,1);}glEnableVertexAttribArray(9);glVertexAttribPointer(9,4,GL_FLOAT,GL_FALSE,sizeof(Instance),(void*)(16*sizeof(float)));glVertexAttribDivisor(9,1);glBindVertexArray(0);
}

bool GameEngine::loadTankModel(const uint8_t* data,size_t size){if(!glReady_)return false;TankAsset asset=GLBLoader::load(data,size);if(!asset.valid){LOGE("T90 GLB parsing failed");return false;}for(auto& m:tankMeshes_){destroyMesh(m);}tankMeshes_.clear();tankMeshNames_.clear();for(const auto& c:asset.meshes){GpuMesh g;uploadMesh(c,g);tankMeshes_.push_back(g);tankMeshNames_.push_back(c.name);LOGI("Tank part: %s (%zu verts)",c.name.c_str(),c.vertices.size());}hasTank_=tankMeshes_.size()>=5;return hasTank_;}

void GameEngine::resize(int w,int h){screenW_=std::max(1,w);screenH_=std::max(1,h);rebuildFbo();}
void GameEngine::setRefreshRate(float hz){if(hz>=30.0f&&hz<=240.0f)targetFrameMs_=1000.0f/hz;}
void GameEngine::rebuildFbo(){if(!glReady_)return;int q=quality_.load();float cap=q==1?.68f:q==2?.82f:q==3?1.0f:q==4?1.2f:1.0f;qualityMaxScale_=cap;renderScale_=clampf(renderScale_,.55f,qualityMaxScale_);renderW_=std::max(1,static_cast<int>(screenW_*renderScale_));renderH_=std::max(1,static_cast<int>(screenH_*renderScale_));if(fbo_)glDeleteFramebuffers(1,&fbo_);if(fboColor_)glDeleteTextures(1,&fboColor_);if(fboDepth_)glDeleteRenderbuffers(1,&fboDepth_);fbo_=fboColor_=fboDepth_=0;glGenFramebuffers(1,&fbo_);glBindFramebuffer(GL_FRAMEBUFFER,fbo_);glGenTextures(1,&fboColor_);glBindTexture(GL_TEXTURE_2D,fboColor_);glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA8,renderW_,renderH_,0,GL_RGBA,GL_UNSIGNED_BYTE,nullptr);glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,GL_LINEAR);glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MAG_FILTER,GL_LINEAR);glFramebufferTexture2D(GL_FRAMEBUFFER,GL_COLOR_ATTACHMENT0,GL_TEXTURE_2D,fboColor_,0);glGenRenderbuffers(1,&fboDepth_);glBindRenderbuffer(GL_RENDERBUFFER,fboDepth_);glRenderbufferStorage(GL_RENDERBUFFER,GL_DEPTH_COMPONENT24,renderW_,renderH_);glFramebufferRenderbuffer(GL_FRAMEBUFFER,GL_DEPTH_ATTACHMENT,GL_RENDERBUFFER,fboDepth_);GLenum status=glCheckFramebufferStatus(GL_FRAMEBUFFER);if(status!=GL_FRAMEBUFFER_COMPLETE){LOGE("FBO incomplete: %x",status);glDeleteFramebuffers(1,&fbo_);glDeleteTextures(1,&fboColor_);glDeleteRenderbuffers(1,&fboDepth_);fbo_=fboColor_=fboDepth_=0;}glBindFramebuffer(GL_FRAMEBUFFER,0);}








}
