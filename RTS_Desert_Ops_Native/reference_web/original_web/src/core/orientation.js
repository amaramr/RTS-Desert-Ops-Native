/**
 * وحدة القفل الإجباري الدائم للوضع الأفقي (v14):
 * - في شاشة "بدء" الأولى: تسمح بعرض زر "بدء" حتى لو الهاتف عمودي، وتُحاول القفل التلقائي إن أمكن.
 * - فور الضغط على "بدء": تُفعّل الوضع الأفقي الإجباري (mandatory = true) لكل الصفحات (القائمة، الإعدادات، المعركة).
 * - إذا وقف الوضع الأفقي لأي سبب: تحاول إرجاعه تلقائياً، وإذا بقي عمودياً تُظهر فوراً زر التحويل للأفقي!
 */
window.OrientationManager = (function () {
    const listeners = [];
    let gateEl = null;
    let descEl = null;
    let hintEl = null;
    let mandatoryActive = false;

    function isPortrait() {
        return window.innerHeight > window.innerWidth;
    }

    function isFullscreen() {
        return !!(document.fullscreenElement || document.webkitFullscreenElement);
    }

    function notifyListeners() {
        const land = !isPortrait();
        listeners.forEach(fn => {
            try { fn(land); } catch (_) {}
        });
    }

    async function tryAutoLockOnly() {
        if (screen.orientation && screen.orientation.lock) {
            try {
                await screen.orientation.lock('landscape');
                return true;
            } catch (_) {
                try {
                    await screen.orientation.lock('landscape-primary');
                    return true;
                } catch (__) {}
            }
        }
        return false;
    }

    async function lockLandscape() {
        // 1. ملء الشاشة أولاً (الشرط اللازم لنجاح قفل الاتجاه في كروم أندرويد)
        try {
            const docEl = document.documentElement;
            if (!isFullscreen()) {
                if (docEl.requestFullscreen) {
                    await docEl.requestFullscreen({ navigationUI: 'hide' });
                } else if (docEl.webkitRequestFullscreen) {
                    docEl.webkitRequestFullscreen();
                }
            }
        } catch (_) {}

        // 2. قفل الشاشة أفقياً
        const locked = await tryAutoLockOnly();

        setTimeout(enforce, 120);
        setTimeout(enforce, 360);

        if (!locked && isPortrait() && descEl) {
            descEl.textContent = 'متصفح هذا الجهاز يمنع القفل البرمجي — يرجى تدوير الهاتف بيدك للوضع الأفقي للمتابعة.';
            if (hintEl) hintEl.textContent = 'ستفتح الصفحة تلقائياً فور تدوير الهاتف أفقياً';
        }
        return locked || !isPortrait();
    }

    function setMandatory(active) {
        mandatoryActive = !!active;
        enforce();
    }

    function enforce() {
        const portrait = isPortrait();
        if (mandatoryActive && portrait) {
            // محاولة إعادة القفل التلقائي أولاً قبل إظهار الزر
            tryAutoLockOnly();
        }
        if (gateEl) {
            gateEl.classList.toggle('hidden', !(mandatoryActive && portrait));
        }
        notifyListeners();
    }

    function init() {
        gateEl = document.getElementById('force-landscape-gate');
        descEl = document.getElementById('gate-desc');
        hintEl = document.getElementById('gate-hint');

        if (gateEl) {
            gateEl.addEventListener('click', () => {
                lockLandscape();
            });
        }

        window.addEventListener('resize', enforce);
        window.addEventListener('orientationchange', () => setTimeout(enforce, 140));
        document.addEventListener('fullscreenchange', () => {
            setTimeout(() => {
                if (mandatoryActive && isPortrait()) tryAutoLockOnly();
                enforce();
            }, 120);
        });
        document.addEventListener('webkitfullscreenchange', () => setTimeout(enforce, 120));
        if (screen.orientation && screen.orientation.addEventListener) {
            screen.orientation.addEventListener('change', () => setTimeout(enforce, 100));
        }

        // محاولة تلقائية خفيفة فور الفتح (تنجح إذا كانت اللعبة مثبّتة كـ PWA)
        tryAutoLockOnly();
        enforce();
    }

    function onChange(fn) {
        listeners.push(fn);
    }

    return {
        isPortrait,
        isFullscreen,
        lockLandscape,
        setMandatory,
        enforce,
        init,
        onChange
    };
})();
