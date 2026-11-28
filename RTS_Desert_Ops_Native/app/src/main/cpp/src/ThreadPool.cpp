#include "ThreadPool.hpp"
#include "CoreAffinity.hpp"
#include <algorithm>

namespace desert {
ThreadPool::ThreadPool(size_t workers){workers=std::max<size_t>(1,std::min<size_t>(workers,3));workers_.reserve(workers);for(size_t i=0;i<workers;i++)workers_.emplace_back(&ThreadPool::workerLoop,this);}
ThreadPool::~ThreadPool(){shutdown();}
bool ThreadPool::submit(std::function<void()> task){if(!task)return false;{std::lock_guard<std::mutex> lock(mutex_);if(stopping_)return false;jobs_.push(std::move(task));}wake_.notify_one();return true;}
void ThreadPool::shutdown(){{std::lock_guard<std::mutex> lock(mutex_);if(stopping_)return;stopping_=true;}wake_.notify_all();for(auto& t:workers_)if(t.joinable())t.join();workers_.clear();}
void ThreadPool::workerLoop(){CoreAffinity::pinCurrent(false);for(;;){std::function<void()> job;{std::unique_lock<std::mutex> lock(mutex_);wake_.wait(lock,[this]{return stopping_||!jobs_.empty();});if(stopping_&&jobs_.empty())return;job=std::move(jobs_.front());jobs_.pop();}if(job)job();}}
}
