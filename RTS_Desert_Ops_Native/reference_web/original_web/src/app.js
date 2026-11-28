/**
 * نقطة إقلاع التطبيق فائقة السرعة (v14):
 * 1) تعرض شاشة "بدء" (pages/splash.html) فوراً خلال أجزاء من الثانية!
 * 2) تبدأ بتحميل محرك Three.js و T-90 وصفحات home/game/settings في الخلفية بالتوازي!
 * 3) فور الضغط على "بدء": تُقفل الشاشة أفقياً بشكل إجباري وتفتح القائمة الرئيسية الأفقية.
 */
(function startApp() {
    function boot() {
        SettingsStore.applyTheme(SettingsStore.load().theme);
        OrientationManager.init();

        AppRouter.register('splash', {
            url: 'pages/splash.html',
            containerId: 'view-splash',
            controller: SplashPage
        });
        AppRouter.register('home', {
            url: 'pages/home.html',
            containerId: 'view-home',
            controller: HomePage
        });
        AppRouter.register('game', {
            url: 'pages/game.html',
            containerId: 'view-game',
            controller: GamePage
        });
        AppRouter.register('settings', {
            url: 'pages/settings.html',
            containerId: 'view-settings',
            controller: SettingsPage
        });

        // عرض شاشة زر "بدء" فوراً
        AppRouter.go('splash');

        // تحميل كل الصفحات + محرك 3D + دبابة T-90 في الخلفية فوراً بدون تجميد الواجهة
        AssetPreloader.start();
        AppRouter.prefetch('home');
        AppRouter.prefetch('settings');
        AppRouter.prefetch('game');
    }

    if (document.readyState === 'loading') {
        window.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
