#include "CoreAffinity.hpp"
#include <fstream>
#include <string>
#include <algorithm>
#if defined(__linux__) || defined(__ANDROID__)
#include <sched.h>
#include <unistd.h>
#endif

namespace desert {
unsigned int CoreAffinity::logicalCount(){unsigned int n=std::thread::hardware_concurrency();return n?n:2;}
std::vector<CpuInfo> CoreAffinity::discover(){
    const unsigned int n=logicalCount();std::vector<CpuInfo> cpus;cpus.reserve(n);
    for(unsigned int i=0;i<n;i++){
        CpuInfo c;c.id=static_cast<int>(i);
        std::ifstream f("/sys/devices/system/cpu/cpu"+std::to_string(i)+"/cpufreq/cpuinfo_max_freq");
        if(f.good())f>>c.maxFreq;
        cpus.push_back(c);
    }
    long maxF=0;for(const auto& c:cpus)maxF=std::max(maxF,c.maxFreq);
    for(auto& c:cpus)c.performance=(c.maxFreq>0&&maxF>0&&c.maxFreq>=maxF*0.82);
    return cpus;
}
void CoreAffinity::pinCurrent(bool performanceCore){
#if defined(__linux__) || defined(__ANDROID__)
    auto cpus=discover();cpu_set_t set;CPU_ZERO(&set);bool any=false;
    for(const auto& c:cpus){if(c.performance==performanceCore){CPU_SET(c.id,&set);any=true;}}
    if(!any){for(const auto& c:cpus)CPU_SET(c.id,&set);}
    if(any)sched_setaffinity(0,sizeof(set),&set);
#endif
}
}
