#include "Engine.hpp"
#include "CoreAffinity.hpp"
#include <chrono>
#include <cmath>
#include <algorithm>
#include <random>
namespace desert {
namespace { constexpr float PI=3.14159265358979323846f; static float approach(float v,float t,float a){return v<t?std::min(t,v+a):std::max(t,v-a);} }
void GameEngine::applyCommands(){int c=pendingCommand_.exchange(0);if(c==1){cameraTarget_={tankX_.load(),1.35f,tankZ_.load()};updateCamera();}else if(c==2){attackOrder_.store(true);hasTarget_.store(false);}else if(c==3){tankX_.store(-3.2f);tankZ_.store(3.0f);tankHeading_.store(2.12f);tankSpeed_.store(0);turretRelative_.store(0);barrelPitch_.store(0);recoil_.store(0);wheelLeft_.store(0);wheelRight_.store(0);buildingHealth_.store(100);attackOrder_.store(false);hasTarget_.store(false);shellActive_.store(false);explosionTimer_.store(0);cameraTarget_={1.1f,1.35f,-.8f};cameraDistance_=16.5f;cameraAzimuth_=.08f;cameraPolar_=1.29f;updateCamera();}}

void GameEngine::logicLoop(){CoreAffinity::pinCurrent(true);using clock=std::chrono::steady_clock;auto next=clock::now();constexpr float dt=1.0f/60.0f;float cooldown=0,barrel=0,recoil=0,wl=0,wr=0,shellTime=0;Vec3 shellStart{},shellTarget{};bool shell=false;std::array<Particle,48> particles{};std::mt19937 rng(1337);std::uniform_real_distribution<float> rnd(-1.f,1.f);
    while(running_.load(std::memory_order_relaxed)){
        next+=std::chrono::microseconds(16667);applyCommands();float x=tankX_.load(),z=tankZ_.load(),heading=tankHeading_.load(),speed=tankSpeed_.load();bool moving=hasTarget_.load();bool attacking=attackOrder_.load();float bx=4.6f,bz=-2.0f;float dist=std::hypot(bx-x,bz-z);float desiredX=targetX_.load(),desiredZ=targetZ_.load();
        if(attacking&&buildingHealth_.load()>0&&dist>13.35f){desiredX=bx+(x-bx)/std::max(1.f,dist)*13.35f;desiredZ=bz+(z-bz)/std::max(1.f,dist)*13.35f;moving=true;hasTarget_.store(true);targetX_.store(desiredX);targetZ_.store(desiredZ);}
        else if(attacking&&dist<=13.35f){moving=false;hasTarget_.store(false);}
        if(buildingHealth_.load()<=0){attacking=false;attackOrder_.store(false);moving=false;hasTarget_.store(false);}
        float desiredTurret=heading;
        if(attacking)desiredTurret=std::atan2(bx-x,bz-z);
        if(moving){float dx=desiredX-x,dz=desiredZ-z;float targetHeading=std::atan2(dx,dz);float diff=wrapAngle(targetHeading-heading);float turn=clampf(diff,-1.95f*dt,1.95f*dt);heading=wrapAngle(heading+turn);float absDiff=std::abs(diff);float speedMult=attacking?.74f:1.f;float targetSpeed=(absDiff>1.35f?0.7f:5.4f)*speedMult;if(std::hypot(dx,dz)<.35f){moving=false;hasTarget_.store(false);targetSpeed=0;}float accel=speed<targetSpeed?2.55f:4.8f;speed=approach(speed,targetSpeed,accel*dt);float nx=x+std::sin(heading)*speed*dt,nz=z+std::cos(heading)*speed*dt;float nd=std::hypot(nx-bx,nz-bz);if(nd<5.0f){float a=std::atan2(nz-bz,nx-bx);nx=bx+std::cos(a)*5.0f;nz=bz+std::sin(a)*5.0f;speed=0;}x=nx;z=nz;
            float steer=clampf(turn/dt,-1.f,1.f)*.7f;wl+=(speed-steer)*dt;wr+=(speed+steer)*dt;
        }else{speed=approach(speed,0,6.8f*dt);}
        float targetRel=wrapAngle(desiredTurret-heading);float rel=turretRelative_.load();float tdiff=wrapAngle(targetRel-rel);rel=wrapAngle(rel+clampf(tdiff,-2.4f*dt,2.4f*dt));
        if(std::abs(rel)>2.25f)barrel=approach(barrel,-.09f,dt*.6f);else barrel=approach(barrel,0,dt*.6f);
        if(cooldown>0)cooldown=std::max(0.f,cooldown-dt);if(recoil>0)recoil=std::max(0.f,recoil-dt*1.5f);
        if(attacking&&dist<=14.5f&&std::abs(tdiff)<.07f&&cooldown<=0&&buildingHealth_.load()>0&&!shell){cooldown=1.15f;recoil=.50f;shell=true;shellTime=0;shellStart={x+std::sin(heading+rel)*4.0f,groundHeight(x,z)+1.4f,z+std::cos(heading+rel)*4.0f};shellTarget={bx,2.0f,bz};}
        if(shell){shellTime+=dt;float travel=std::min(1.f,shellTime/.58f);Vec3 p=shellStart+(shellTarget-shellStart)*travel;shellX_.store(p.x);shellY_.store(p.y);shellZ_.store(p.z);shellActive_.store(true);if(travel>=1.f){shell=false;shellActive_.store(false);int hp=std::max(0,buildingHealth_.load()-25);buildingHealth_.store(hp);explosionX_.store(bx);explosionY_.store(1.1f);explosionZ_.store(bz);explosionTimer_.store(.55f);for(int i=0;i<20;i++){particles[i].p={bx,1.0f,bz};particles[i].velocity={rnd(rng)*2.8f,1.f+std::abs(rnd(rng))*2.f,rnd(rng)*2.8f};particles[i].life=.45f+std::abs(rnd(rng))*.7f;particles[i].maxLife=particles[i].life;particles[i].size=.10f+std::abs(rnd(rng))*.20f;particles[i].type=1;}}}
        for(size_t i=0;i<particles.size();i++){auto& p=particles[i];if(p.life>0){p.life-=dt;p.p+=p.velocity*dt;p.velocity.y-=2.4f*dt;particles_[i].x.store(p.p.x);particles_[i].y.store(p.p.y);particles_[i].z.store(p.p.z);particles_[i].life.store(std::max(0.f,p.life));particles_[i].size.store(p.size);particles_[i].type.store(p.type);}}
        float ex=explosionTimer_.load();if(ex>0)explosionTimer_.store(std::max(0.f,ex-dt));
        tankX_.store(x);tankZ_.store(z);tankHeading_.store(heading);tankSpeed_.store(speed);turretRelative_.store(rel);barrelPitch_.store(barrel);recoil_.store(recoil);wheelLeft_.store(wl);wheelRight_.store(wr);
        std::this_thread::sleep_until(next);
    }
}

}
