#pragma once
#include <condition_variable>
#include <functional>
#include <mutex>
#include <queue>
#include <thread>
#include <vector>

namespace desert {
class ThreadPool {
public:
    explicit ThreadPool(size_t workers=1);
    ~ThreadPool();
    ThreadPool(const ThreadPool&)=delete;
    ThreadPool& operator=(const ThreadPool&)=delete;
    bool submit(std::function<void()> task);
    void shutdown();
private:
    std::mutex mutex_;
    std::condition_variable wake_;
    std::queue<std::function<void()>> jobs_;
    std::vector<std::thread> workers_;
    bool stopping_=false;
    void workerLoop();
};
}
