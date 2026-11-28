#pragma once
#include <thread>
#include <vector>
#include <cstdint>
namespace desert {
struct CpuInfo { int id=0; long maxFreq=0; bool performance=false; };
class CoreAffinity {
public:
    static std::vector<CpuInfo> discover();
    static void pinCurrent(bool performanceCore);
    static unsigned int logicalCount();
};
}
