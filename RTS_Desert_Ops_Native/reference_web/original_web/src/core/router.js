/**
 * موجّه الصفحات بدون إعادة تحميل المتصفح (Zero-Reload Modular Router v17):
 * - يظهر حاوية الصفحة قبل تهيئة WebGL حتى يحصل Canvas على أبعاد حقيقية (> 0)
 * - يعرض رسالة تشخيص واضحة عند أي خطأ بدلاً من ترك شاشة سوداء صامتة
 */
window.AppRouter = (function () {
    const routes = {};
    const htmlCache = {};
    const mounted = {};
    let currentName = null;
    let previousName = 'home';

    function showFatalError(title, details) {
        const box = document.getElementById('load-error');
        const det = document.getElementById('load-error-details');
        if (box) {
            const h2 = box.querySelector('h2');
            if (h2 && title) h2.textContent = title;
            if (det && details) det.textContent = details;
            box.classList.remove('hidden');
        }
    }

    function register(name, config) {
        routes[name] = config;
    }

    async function prefetch(name) {
        const cfg = routes[name];
        if (!cfg || htmlCache[name]) return;
        try {
            const resp = await fetch(cfg.url);
            if (resp.ok) htmlCache[name] = await resp.text();
        } catch (_) {}
    }

    async function ensureMounted(name) {
        if (mounted[name]) return;
        const cfg = routes[name];
        const el = document.getElementById(cfg.containerId);
        if (!htmlCache[name]) {
            const resp = await fetch(cfg.url);
            if (!resp.ok) throw new Error(`تعذّر تحميل ${cfg.url} (HTTP ${resp.status})`);
            htmlCache[name] = await resp.text();
        }
        el.innerHTML = htmlCache[name];
        mounted[name] = true;
        if (cfg.controller && cfg.controller.mount) {
            cfg.controller.mount(el);
        }
    }

    async function go(name, params) {
        if (!routes[name]) return;
        if (currentName === name) return;

        const oldName = currentName;
        const nextCfg = routes[name];
        const nextEl = document.getElementById(nextCfg.containerId);

        try {
            // إظهار الحاوية الجديدة أولاً ليكون لها أبعاد حقيقية عند إنشاء WebGLRenderer
            nextEl.classList.remove('hidden');
            await ensureMounted(name);

            if (oldName && routes[oldName]) {
                const oldCfg = routes[oldName];
                if (oldCfg.controller && oldCfg.controller.onHide) {
                    oldCfg.controller.onHide();
                }
                document.getElementById(oldCfg.containerId).classList.add('hidden');
                previousName = oldName;
            }

            currentName = name;

            if (nextCfg.controller && nextCfg.controller.onShow) {
                nextCfg.controller.onShow(params || { from: previousName });
            }

            OrientationManager.enforce();
        } catch (err) {
            if (oldName) nextEl.classList.add('hidden');
            const isFileProto = window.location && window.location.protocol === 'file:';
            const hint = isFileProto
                ? 'تم فتح index.html مباشرة عبر file:// — المتصفح يمنع تحميل الوحدات بدون خادم محلي (Local HTTP Server).'
                : (err && err.message ? err.message : 'خطأ غير متوقع أثناء تشغيل المشهد ثلاثي الأبعاد.');
            showFatalError('تعذّر تشغيل ساحة المعركة', hint);
        }
    }

    return { register, prefetch, go, showFatalError };
})();
