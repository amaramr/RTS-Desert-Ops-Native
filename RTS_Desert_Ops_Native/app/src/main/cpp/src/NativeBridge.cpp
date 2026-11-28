#include <jni.h>
#include <android/log.h>
#include "Engine.hpp"
#include <memory>

#define JNI_TAG "DesertOpsJNI"
#define JLOGE(...) __android_log_print(ANDROID_LOG_ERROR, JNI_TAG, __VA_ARGS__)
using desert::GameEngine;

extern "C" JNIEXPORT jlong JNICALL
Java_com_desertops_nativegame_GameSurface_nativeCreate(JNIEnv*, jobject){
    auto* engine=new GameEngine();
    if(!engine->initGL())JLOGE("OpenGL engine initialization reported failure");
    return reinterpret_cast<jlong>(engine);
}
extern "C" JNIEXPORT void JNICALL
Java_com_desertops_nativegame_GameSurface_nativeDestroy(JNIEnv*, jobject, jlong handle){delete reinterpret_cast<GameEngine*>(handle);}
extern "C" JNIEXPORT jboolean JNICALL
Java_com_desertops_nativegame_GameSurface_nativeLoadModel(JNIEnv* env,jobject,jlong handle,jbyteArray data){
    auto* e=reinterpret_cast<GameEngine*>(handle);if(!e||!data)return JNI_FALSE;jsize n=env->GetArrayLength(data);jbyte* p=env->GetByteArrayElements(data,nullptr);bool ok=e->loadTankModel(reinterpret_cast<const uint8_t*>(p),static_cast<size_t>(n));env->ReleaseByteArrayElements(data,p,JNI_ABORT);return ok?JNI_TRUE:JNI_FALSE;
}
extern "C" JNIEXPORT void JNICALL
Java_com_desertops_nativegame_GameSurface_nativeSetTexture(JNIEnv* env,jobject,jlong handle,jint kind,jint width,jint height,jintArray pixels){
    auto* e=reinterpret_cast<GameEngine*>(handle);if(!e||!pixels)return;jsize n=env->GetArrayLength(pixels);if(n<width*height)return;jint* p=env->GetIntArrayElements(pixels,nullptr);e->setTexture(kind,width,height,reinterpret_cast<const uint32_t*>(p));env->ReleaseIntArrayElements(pixels,p,JNI_ABORT);
}
extern "C" JNIEXPORT void JNICALL
Java_com_desertops_nativegame_GameSurface_nativeResize(JNIEnv*,jobject,jlong handle,jint w,jint h){auto* e=reinterpret_cast<GameEngine*>(handle);if(e)e->resize(w,h);}
extern "C" JNIEXPORT jint JNICALL
Java_com_desertops_nativegame_GameSurface_nativeFrame(JNIEnv*,jobject,jlong handle){auto* e=reinterpret_cast<GameEngine*>(handle);return e?e->frame():0;}
extern "C" JNIEXPORT void JNICALL
Java_com_desertops_nativegame_GameSurface_nativeTouch(JNIEnv*,jobject,jlong handle,jint kind,jfloat x,jfloat y,jfloat dx,jfloat dy,jfloat pinch,jfloat twist,jint pointers,jint w,jint h){auto* e=reinterpret_cast<GameEngine*>(handle);if(e)e->touch(kind,x,y,dx,dy,pinch,twist,pointers,w,h);}
extern "C" JNIEXPORT void JNICALL
Java_com_desertops_nativegame_GameSurface_nativeCommand(JNIEnv*,jobject,jlong handle,jint command){auto* e=reinterpret_cast<GameEngine*>(handle);if(e)e->command(command);}
extern "C" JNIEXPORT void JNICALL
Java_com_desertops_nativegame_GameSurface_nativeSetQuality(JNIEnv*,jobject,jlong handle,jint quality){auto* e=reinterpret_cast<GameEngine*>(handle);if(e)e->setQuality(quality);}
extern "C" JNIEXPORT jint JNICALL
Java_com_desertops_nativegame_GameSurface_nativeBuildingHealth(JNIEnv*,jobject,jlong handle){auto* e=reinterpret_cast<GameEngine*>(handle);return e?e->buildingHealth():0;}

extern "C" JNIEXPORT void JNICALL
Java_com_desertops_nativegame_GameSurface_nativeSetActive(JNIEnv*,jobject,jlong handle,jboolean active){auto* e=reinterpret_cast<GameEngine*>(handle);if(e)e->setActive(active==JNI_TRUE);}

extern "C" JNIEXPORT void JNICALL
Java_com_desertops_nativegame_GameSurface_nativeSetRefreshRate(JNIEnv*,jobject,jlong handle,jfloat hz){auto* e=reinterpret_cast<GameEngine*>(handle);if(e)e->setRefreshRate(hz);}
