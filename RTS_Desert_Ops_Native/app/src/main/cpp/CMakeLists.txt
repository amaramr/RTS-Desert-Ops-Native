cmake_minimum_required(VERSION 3.22.1)
project(desertops LANGUAGES C CXX)

add_library(desertops SHARED
    src/NativeBridge.cpp
    src/Engine.cpp
    src/Renderer.cpp
    src/GameLogic.cpp
    src/Input.cpp
    src/Shaders.cpp
    src/ThreadPool.cpp
    src/GLBLoader.cpp
    src/CoreAffinity.cpp
)

target_include_directories(desertops PRIVATE include)
target_compile_features(desertops PRIVATE cxx_std_17)
target_compile_options(desertops PRIVATE
    -O3 -ffast-math -fno-exceptions -fno-rtti
    -fvisibility=hidden -ffunction-sections -fdata-sections
    -Wall -Wextra -Wno-unused-parameter -Wno-unused-variable
)
target_link_options(desertops PRIVATE -Wl,--gc-sections)
find_library(log-lib log)
find_library(android-lib android)
find_library(gles-lib GLESv3)
target_link_libraries(desertops PRIVATE ${log-lib} ${android-lib} ${gles-lib})
