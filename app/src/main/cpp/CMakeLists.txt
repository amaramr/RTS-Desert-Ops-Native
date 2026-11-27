cmake_minimum_required(VERSION 3.22.1)
project(rtsdesertops LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_library(rtsdesertops SHARED
    render/Shader.cpp
    render/Mesh.cpp
    game/Camera.cpp
    game/World.cpp
    engine/Engine.cpp
    jni/JniBridge.cpp
)

target_include_directories(rtsdesertops PRIVATE
    ${CMAKE_CURRENT_SOURCE_DIR}
)

target_compile_options(rtsdesertops PRIVATE
    -O3
    -ffast-math
    -fno-exceptions
    -fno-rtti
    -fvisibility=hidden
    -Wall
)

find_library(GLES3_LIB GLESv3)
find_library(LOG_LIB log)

target_link_libraries(rtsdesertops
    ${GLES3_LIB}
    ${LOG_LIB}
)
