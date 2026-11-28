#include "Engine.hpp"
#include <cmath>
namespace desert {
namespace { constexpr float PI=3.14159265358979323846f; }
void GameEngine::updateCamera(){float sp=std::sin(cameraPolar_),cp=std::cos(cameraPolar_);cameraPosition_={cameraTarget_.x+cameraDistance_*sp*std::sin(cameraAzimuth_),cameraTarget_.y+cameraDistance_*cp,cameraTarget_.z+cameraDistance_*sp*std::cos(cameraAzimuth_)};cameraPosition_.y=std::max(1.8f,cameraPosition_.y);}

Vec3 GameEngine::screenRayGround(float x,float y,int w,int h) const{float nx=(x/float(std::max(1,w)))*2-1,ny=1-(y/float(std::max(1,h)))*2;Vec3 forward=normalize(cameraTarget_-cameraPosition_);Vec3 right=normalize(cross(forward,{0,1,0}));Vec3 up=normalize(cross(right,forward));float tanHalf=std::tan(45.0f*PI/360.0f);float aspect=float(w)/float(std::max(1,h));Vec3 dir=normalize(forward+right*(nx*tanHalf*aspect)+up*(ny*tanHalf));if(std::abs(dir.y)<1e-5f)return cameraTarget_;float t=-cameraPosition_.y/dir.y;if(t<0)t=25;Vec3 p=cameraPosition_+dir*t;return p;}

void GameEngine::touch(int kind,float x,float y,float dx,float dy,float pinch,float twist,int pointers,int w,int h){if(kind==1){cameraDistance_=clampf(cameraDistance_*pinch,7.5f,38.0f);cameraAzimuth_=wrapAngle(cameraAzimuth_-twist*.75f);updateCamera();return;}if(kind==2){float panScale=cameraDistance_*.00145f;Vec3 forward=normalize({-std::sin(cameraAzimuth_),0,-std::cos(cameraAzimuth_)});Vec3 right=normalize({std::cos(cameraAzimuth_),0,-std::sin(cameraAzimuth_)});cameraTarget_+=right*(-dx*panScale)+forward*(dy*panScale);cameraTarget_.x=clampf(cameraTarget_.x,-22,22);cameraTarget_.z=clampf(cameraTarget_.z,-22,22);updateCamera();return;}if(kind==0){Vec3 p=screenRayGround(x,y,w,h);p.x=clampf(p.x,-28,28);p.z=clampf(p.z,-28,28);float db=std::hypot(p.x-4.6f,p.z+2.0f);if(db<4.9f&&buildingHealth_.load()>0){attackOrder_.store(true);hasTarget_.store(false);selected_.store(true);}else{float dt=std::hypot(p.x-tankX_.load(),p.z-tankZ_.load());if(dt<2.7f){selected_.store(true);}else{targetX_.store(p.x);targetZ_.store(p.z);hasTarget_.store(true);attackOrder_.store(false);selected_.store(true);}}}}

void GameEngine::command(int c){pendingCommand_.store(c,std::memory_order_release);}

void GameEngine::setQuality(int q){quality_.store(std::clamp(q,0,4));renderScale_=std::min(renderScale_,quality_==1?.68f:quality_==2?.82f:quality_==3?1.0f:quality_==4?1.2f:1.0f);rebuildFbo();}

}
