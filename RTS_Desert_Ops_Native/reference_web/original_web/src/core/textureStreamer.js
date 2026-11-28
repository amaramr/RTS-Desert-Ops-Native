/**
 * نظام ترقية الخامات التدريجي في الخلفية (Progressive Texture Streamer — 100% أوفلاين):
 * - فور دخول المعركة، تظهر الأرضية والمبنى والدبابة فوراً بجودة ضعيفة سريعة (<15ms).
 * - بعد ذلك يُجدول هذا النظام مهام ترقية الجودة العالية (HD) واحدة تلو الأخرى مع فاصل زمني
 *   مريح بين كل مهمة حتى لا تنخفض الفريمات ولا يتجمد الهاتف أبداً!
 */
window.TextureStreamer = (function () {
    let queue = [];
    let running = false;
    let paused = false;
    let totalTasks = 0;
    let completedTasks = 0;
    let timerId = 0;
    let onStatusCb = null;

    function reset() {
        clearTimeout(timerId);
        queue = [];
        running = false;
        paused = false;
        totalTasks = 0;
        completedTasks = 0;
    }

    function enqueue(label, taskFn) {
        queue.push({ label, taskFn });
        totalTasks++;
    }

    function start(onStatus) {
        onStatusCb = onStatus || null;
        paused = false;
        if (running) return;
        running = true;
        scheduleNext(260); // انتظار لحظي بسيط حتى يستقر أول إطار في المعركة
    }

    function pause() {
        paused = true;
        clearTimeout(timerId);
    }

    function resume() {
        if (!running || !paused) return;
        paused = false;
        scheduleNext(140);
    }

    function scheduleNext(delayMs) {
        clearTimeout(timerId);
        if (paused || !running) return;
        timerId = setTimeout(runStep, delayMs);
    }

    async function runStep() {
        if (paused || !running) return;
        if (queue.length === 0) {
            running = false;
            if (onStatusCb) {
                onStatusCb({ done: true, completed: completedTasks, total: totalTasks, label: 'الجودة العالية مفعّلة ✓' });
            }
            return;
        }

        const item = queue.shift();
        if (onStatusCb) {
            onStatusCb({
                done: false,
                completed: completedTasks,
                total: totalTasks,
                label: `ترقية الجودة (${completedTasks + 1}/${totalTasks}): ${item.label}`
            });
        }

        try {
            await item.taskFn();
        } catch (_) {}

        completedTasks++;
        if (queue.length === 0) {
            running = false;
            if (onStatusCb) {
                onStatusCb({ done: true, completed: completedTasks, total: totalTasks, label: 'تم تطبيق الجودة العالية بالكامل ✓' });
            }
        } else {
            // فاصل 160ms بين كل خامة HD والأخرى للحفاظ على سلاسة اللعب 60 FPS!
            scheduleNext(160);
        }
    }

    return { reset, enqueue, start, pause, resume };
})();
