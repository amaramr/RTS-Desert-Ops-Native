#include "Engine.hpp"
#include <cmath>
#include <algorithm>
#include <chrono>
#include <android/log.h>
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, "DesertOpsNative", __VA_ARGS__)
namespace desert {
namespace { constexpr float PI=3.14159265358979323846f; static uint64_t nowNs(){return static_cast<uint64_t>(std::chrono::duration_cast<std::chrono::nanoseconds>(std::chrono::steady_clock::now().time_since_epoch()).count());} }
void GameEngine::updateAdaptiveResolution(float frameMs){
    smoothedFrameMs_=smoothedFrameMs_*.92f+frameMs*.08f;
    adaptiveAdjustTimerMs_+=frameMs;
    if(adaptiveAdjustTimerMs_<450.0f)return;
    adaptiveAdjustTimerMs_=0.0f;
    const float maxScale=qualityMaxScale_;
    const float previous=renderScale_;
    if(smoothedFrameMs_>targetFrameMs_*1.08f&&renderScale_>.55f){
        renderScale_=std::max(.55f,renderScale_-.055f);
    }else if(smoothedFrameMs_<targetFrameMs_*.78f&&renderScale_<maxScale){
        renderScale_=std::min(maxScale,renderScale_+.025f);
    }
    if(std::abs(renderScale_-previous)>.001f)rebuildFbo();
}

void GameEngine::drawMesh(const GpuMesh& mesh,const Mat4& model,int texMode,bool normal,float trackOffset,float wheelL,float wheelR,bool wheel,bool unlit,float damage){if(!mesh.vao||mesh.count<=0)return;Mat4 view=Mat4::lookAt(cameraPosition_,cameraTarget_,{0,1,0});float aspect=float(renderW_)/float(std::max(1,renderH_));Mat4 proj=Mat4::perspective(45*PI/180,aspect,.4f,240);Mat4 vp=proj*view;Mat4 mvp=vp*model;
    glUseProgram(program_);glUniformMatrix4fv(glGetUniformLocation(program_,"uMvp"),1,GL_FALSE,mvp.v.data());glUniformMatrix4fv(glGetUniformLocation(program_,"uModel"),1,GL_FALSE,model.v.data());glUniform1f(glGetUniformLocation(program_,"uWheelL"),wheelL);glUniform1f(glGetUniformLocation(program_,"uWheelR"),wheelR);glUniform1f(glGetUniformLocation(program_,"uHasWheelPivot"),wheel?1.f:0.f);glUniform1f(glGetUniformLocation(program_,"uInstanced"),0.f);glUniform1i(glGetUniformLocation(program_,"uTextureMode"),texMode);glUniform1f(glGetUniformLocation(program_,"uTrackOffset"),trackOffset);glUniform1f(glGetUniformLocation(program_,"uUseNormal"),normal&&normalTexture_?1.f:0.f);glUniform1f(glGetUniformLocation(program_,"uUnlit"),unlit?1.f:0.f);glUniform1f(glGetUniformLocation(program_,"uDamage"),damage);glUniform3f(glGetUniformLocation(program_,"uCamera"),cameraPosition_.x,cameraPosition_.y,cameraPosition_.z);
    glActiveTexture(GL_TEXTURE0);GLuint t=(texMode==1?bodyTexture_:texMode==2?trackTexture_:0);glBindTexture(GL_TEXTURE_2D,t);glUniform1i(glGetUniformLocation(program_,"uTexture"),0);glActiveTexture(GL_TEXTURE1);glBindTexture(GL_TEXTURE_2D,normalTexture_);glUniform1i(glGetUniformLocation(program_,"uNormalTexture"),1);
    glBindVertexArray(mesh.vao);glDrawElements(GL_TRIANGLES,mesh.count,GL_UNSIGNED_INT,nullptr);glBindVertexArray(0);
}

void GameEngine::drawInstancedRocks(const Mat4& vp){if(!rockMesh_.vao||rockInstances_<=0)return;Mat4 identity=Mat4::identity();glUseProgram(program_);glUniformMatrix4fv(glGetUniformLocation(program_,"uMvp"),1,GL_FALSE,vp.v.data());glUniformMatrix4fv(glGetUniformLocation(program_,"uModel"),1,GL_FALSE,identity.v.data());glUniform1f(glGetUniformLocation(program_,"uHasWheelPivot"),0);glUniform1f(glGetUniformLocation(program_,"uInstanced"),1);glUniform1i(glGetUniformLocation(program_,"uTextureMode"),0);glUniform1f(glGetUniformLocation(program_,"uUseNormal"),0);glUniform1f(glGetUniformLocation(program_,"uUnlit"),0);glUniform1f(glGetUniformLocation(program_,"uDamage"),0);glUniform1f(glGetUniformLocation(program_,"uTrackOffset"),0);glUniform3f(glGetUniformLocation(program_,"uCamera"),cameraPosition_.x,cameraPosition_.y,cameraPosition_.z);glActiveTexture(GL_TEXTURE0);glBindTexture(GL_TEXTURE_2D,0);glBindVertexArray(rockMesh_.vao);glDrawElementsInstanced(GL_TRIANGLES,rockMesh_.count,GL_UNSIGNED_INT,nullptr,rockInstances_);glBindVertexArray(0);glUniform1f(glGetUniformLocation(program_,"uInstanced"),0);}

void GameEngine::drawEffects(const Mat4& vp){
    if(!effectsEnabled_)return;
    if(shellActive_.load()){
        Vec3 p{shellX_.load(),shellY_.load(),shellZ_.load()};
        Mat4 m=Mat4::translation(p.x,p.y,p.z)*Mat4::scale(.10f,.10f,.30f);
        drawMesh(rockMesh_,m,0,false,0,0,0,false,true,0);
    }
    float et=explosionTimer_.load();
    if(et>0.0f){
        Vec3 p{explosionX_.load(),explosionY_.load(),explosionZ_.load()};
        float s=.22f+(0.55f-et)*1.35f;
        Mat4 m=Mat4::translation(p.x,p.y,p.z)*Mat4::scale(s,s,s);
        glEnable(GL_BLEND);glBlendFunc(GL_SRC_ALPHA,GL_ONE);glDepthMask(GL_FALSE);
        drawMesh(rockMesh_,m,0,false,0,0,0,false,true,0);
        glDepthMask(GL_TRUE);glDisable(GL_BLEND);
    }
}

void GameEngine::drawScene(){Mat4 view=Mat4::lookAt(cameraPosition_,cameraTarget_,{0,1,0});Mat4 proj=Mat4::perspective(45*PI/180,float(renderW_)/float(std::max(1,renderH_)),.4f,240);Mat4 vp=proj*view;glUseProgram(program_);glUniform3f(glGetUniformLocation(program_,"uCamera"),cameraPosition_.x,cameraPosition_.y,cameraPosition_.z);
    drawMesh(outerMesh_,Mat4::identity(),3,false,0,0,0,false,false,0);
    drawMesh(groundMesh_,Mat4::identity(),3,false,0,0,0,false,false,0);
    drawInstancedRocks(vp);
    float bx=4.6f,bz=-2.f;float hp=buildingHealth_.load();float damage=1.0f-hp/100.f;bool attacking=attackOrder_.load();Mat4 bld=Mat4::translation(bx,groundHeight(bx,bz),bz);if(hp<=0)bld=bld*Mat4::rotationZ(-.12f)*Mat4::scale(1,.48f,1);drawMesh(buildingMesh_,bld,0,false,0,0,0,false,false,damage);if(hp<=0)drawMesh(ruinsMesh_,Mat4::translation(bx,groundHeight(bx,bz),bz),0,false,0,0,0,false,false,0);
    float x=tankX_.load(),z=tankZ_.load(),heading=tankHeading_.load();float y=groundHeight(x,z);Mat4 root=Mat4::translation(x,y,z)*Mat4::rotationY(heading);glEnable(GL_BLEND);glBlendFunc(GL_SRC_ALPHA,GL_ONE_MINUS_SRC_ALPHA);glDepthMask(GL_FALSE);drawMesh(contactShadow_,Mat4::translation(x,y,z),0,false,0,0,0,false,true,0);glDepthMask(GL_TRUE);glDisable(GL_BLEND);
    float rel=turretRelative_.load(),barrel=barrelPitch_.load(),wheelL=wheelLeft_.load(),wheelR=wheelRight_.load(),recoil=recoil_.load();
    for(size_t i=0;i<tankMeshes_.size();i++){
        const std::string& name=tankMeshNames_[i];Mat4 model=root;int textureMode=1;bool wheel=false;float offset=0;
        if(name=="turret")model=root*Mat4::translation(0,.95976f,-.0252f)*Mat4::rotationY(rel);
        else if(name=="barrel")model=root*Mat4::translation(0,.95976f,-.0252f)*Mat4::rotationY(rel)*Mat4::translation(0,.20592f,1.0152f-recoil*std::cos(barrel))*Mat4::rotationX(barrel);
        else if(name=="wheels_all")wheel=true;
        else if(name=="track_left") {textureMode=2;offset=wheelL*4.3f;}
        else if(name=="track_right"){textureMode=2;offset=wheelR*4.3f;}
        else if(name=="hull"){}
        drawMesh(tankMeshes_[i],model,textureMode,textureMode==1,offset,wheelL,wheelR,wheel,false,0);
    }
    // Selection ring and 14.5m weapon-range indicator.
    if(selected_.load()){
        std::array<float,128*3> ring{};for(int i=0;i<128;i++){float a=2*PI*i/128;ring[i*3]=2.75f*std::cos(a);ring[i*3+1]=.055f;ring[i*3+2]=2.75f*std::sin(a);}glBindBuffer(GL_ARRAY_BUFFER,ringVbo_);glBufferSubData(GL_ARRAY_BUFFER,0,sizeof(ring),ring.data());glBindVertexArray(ringVao_);glUseProgram(program_);Mat4 model=root;Mat4 mvp=vp*model;glUniformMatrix4fv(glGetUniformLocation(program_,"uMvp"),1,GL_FALSE,mvp.v.data());glUniformMatrix4fv(glGetUniformLocation(program_,"uModel"),1,GL_FALSE,model.v.data());glUniform1f(glGetUniformLocation(program_,"uInstanced"),0);glUniform1f(glGetUniformLocation(program_,"uUnlit"),1);glUniform1i(glGetUniformLocation(program_,"uTextureMode"),0);glUniform1f(glGetUniformLocation(program_,"uDamage"),0);glUniform1f(glGetUniformLocation(program_,"uUseNormal"),0);glUniform3f(glGetUniformLocation(program_,"uCamera"),cameraPosition_.x,cameraPosition_.y,cameraPosition_.z);glVertexAttrib4f(4,.68f,.86f,.35f,.75f);glLineWidth(2.f);glDrawArrays(GL_LINE_LOOP,0,128);glBindVertexArray(0);
        std::array<float,128*3> range{};for(int i=0;i<128;i++){float a=2*PI*i/128;range[i*3]=14.5f*std::cos(a);range[i*3+1]=.02f;range[i*3+2]=14.5f*std::sin(a);}glBindBuffer(GL_ARRAY_BUFFER,ringVbo_);glBufferSubData(GL_ARRAY_BUFFER,0,sizeof(range),range.data());glBindVertexArray(ringVao_);glUniformMatrix4fv(glGetUniformLocation(program_,"uMvp"),1,GL_FALSE,mvp.v.data());glVertexAttrib4f(4,attacking? .48f:.80f,attacking?.76f:.63f,.30f,.30f);glLineWidth(1.f);glDrawArrays(GL_LINE_LOOP,0,128);glBindVertexArray(0);glDisableVertexAttribArray(0);
    }
    drawEffects(vp);
}

int GameEngine::frame(){if(!glReady_)return 0;uint64_t start=nowNs();uint64_t dtNs=lastFrameNs_?start-lastFrameNs_:16666667;lastFrameNs_=start;float frameMs=std::min(100.f,dtNs/1e6f);updateAdaptiveResolution(frameMs);fpsTimer_+=frameMs;frameCount_++;if(fpsTimer_>=500){fps_=static_cast<int>(frameCount_*1000.0f/fpsTimer_+.5f);fpsTimer_=0;frameCount_=0;}
    if(fbo_)glBindFramebuffer(GL_FRAMEBUFFER,fbo_);else glBindFramebuffer(GL_FRAMEBUFFER,0);glViewport(0,0,renderW_,renderH_);glClearColor(.82f,.76f,.65f,1);glClear(GL_COLOR_BUFFER_BIT|GL_DEPTH_BUFFER_BIT);glEnable(GL_DEPTH_TEST);glEnable(GL_CULL_FACE);glDisable(GL_BLEND);drawScene();
    if(fbo_){glBindFramebuffer(GL_READ_FRAMEBUFFER,fbo_);glBindFramebuffer(GL_DRAW_FRAMEBUFFER,0);glBlitFramebuffer(0,0,renderW_,renderH_,0,0,screenW_,screenH_,GL_COLOR_BUFFER_BIT,GL_LINEAR);}glBindFramebuffer(GL_FRAMEBUFFER,0);return fps_;
}

}
