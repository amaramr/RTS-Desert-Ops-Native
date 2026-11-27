#include <jni.h>
#include "engine/Engine.h"

extern "C" {

JNIEXPORT void JNICALL
Java_com_rtsdesertops_NativeEngine_onSurfaceCreated(JNIEnv*, jobject) {
    rts::Engine::instance().onSurfaceCreated();
}

JNIEXPORT void JNICALL
Java_com_rtsdesertops_NativeEngine_onSurfaceChanged(JNIEnv*, jobject, jint width, jint height) {
    rts::Engine::instance().onSurfaceChanged(width, height);
}

JNIEXPORT void JNICALL
Java_com_rtsdesertops_NativeEngine_onDrawFrame(JNIEnv*, jobject) {
    rts::Engine::instance().onDrawFrame();
}

JNIEXPORT void JNICALL
Java_com_rtsdesertops_NativeEngine_onTap(JNIEnv*, jobject, jfloat normX, jfloat normY) {
    rts::Engine::instance().enqueueTap(normX, normY);
}

JNIEXPORT void JNICALL
Java_com_rtsdesertops_NativeEngine_onPan(JNIEnv*, jobject, jfloat deltaX, jfloat deltaY) {
    rts::Engine::instance().enqueuePan(deltaX, deltaY);
}

JNIEXPORT void JNICALL
Java_com_rtsdesertops_NativeEngine_onZoom(JNIEnv*, jobject, jfloat scaleDelta) {
    rts::Engine::instance().enqueueZoom(scaleDelta);
}

JNIEXPORT void JNICALL
Java_com_rtsdesertops_NativeEngine_selectAllPlayerTanks(JNIEnv*, jobject) {
    rts::Engine::instance().enqueueSelectAll();
}

JNIEXPORT void JNICALL
Java_com_rtsdesertops_NativeEngine_spawnPlayerTank(JNIEnv*, jobject) {
    rts::Engine::instance().enqueueSpawnTank();
}

JNIEXPORT void JNICALL
Java_com_rtsdesertops_NativeEngine_centerCamera(JNIEnv*, jobject) {
    rts::Engine::instance().enqueueCenterCamera();
}

JNIEXPORT jint JNICALL
Java_com_rtsdesertops_NativeEngine_getFps(JNIEnv*, jobject) {
    return rts::Engine::instance().getFps();
}

JNIEXPORT jint JNICALL
Java_com_rtsdesertops_NativeEngine_getPlayerTankCount(JNIEnv*, jobject) {
    return rts::Engine::instance().getPlayerCount();
}

JNIEXPORT jint JNICALL
Java_com_rtsdesertops_NativeEngine_getEnemyTankCount(JNIEnv*, jobject) {
    return rts::Engine::instance().getEnemyCount();
}

} // extern "C"
