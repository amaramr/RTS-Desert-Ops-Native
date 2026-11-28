/**
 * منطق شاشة الدخول الأولى (pages/splash.html):
 * - تظهر فوراً بزر "بدء"
 * - عند الضغط على "بدء": تُفعّل العرض الأفقي الإجباري دائماً وتنتقل للقائمة الرئيسية الأفقية
 */
window.SplashPage = (function () {
    let elFill, elText;

    function mount() {
        elFill = document.getElementById('splash-preload-fill');
        elText = document.getElementById('splash-preload-text');

        AssetPreloader.onProgress((st) => {
            if (elFill) elFill.style.width = `${st.progress}%`;
            if (elText) elText.textContent = st.statusText;
        });

        document.getElementById('btn-splash-start').addEventListener('click', async () => {
            // تفعيل الوضع الأفقي الإجباري دائماً منذ لحظة الضغط على "بدء"!
            OrientationManager.setMandatory(true);
            await OrientationManager.lockLandscape();
            AppRouter.go('home');
        });
    }

    return { mount };
})();
