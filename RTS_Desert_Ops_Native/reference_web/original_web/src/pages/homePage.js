/**
 * منطق القائمة الرئيسية الأفقية فقط (pages/home.html):
 * - زر بدء (دخول المعركة) + زر الإعدادات
 */
window.HomePage = (function () {
    let elOrientStatus, elThemeBtn, elSumQuality, elSumShadows, elSumTank, elStartBtn, elReadyNote;

    function renderSummary() {
        const s = SettingsStore.load();
        if (elSumQuality) elSumQuality.textContent = `الجودة: ${SettingsStore.getQualityLabel(s.quality)}`;
        if (elSumShadows) elSumShadows.textContent = s.shadows ? 'الظلال: مفعّلة' : 'الظلال: مطفأة';
        if (elSumTank) elSumTank.textContent = s.tankCustomName ? `الدبابة: ${s.tankCustomName}` : 'الدبابة: T-90';
        if (elThemeBtn) elThemeBtn.textContent = s.theme === 'light' ? 'الوضع الليلي 🌙' : 'الوضع النهاري ☀️';
        if (elOrientStatus) {
            elOrientStatus.textContent = OrientationManager.isFullscreen()
                ? 'وضع أفقي + ملء الشاشة ✓'
                : 'الوضع الأفقي الإجباري مفعّل ✓';
        }
    }

    function mount() {
        elOrientStatus = document.getElementById('orient-status');
        elThemeBtn = document.getElementById('btn-toggle-theme');
        elSumQuality = document.getElementById('sum-quality');
        elSumShadows = document.getElementById('sum-shadows');
        elSumTank = document.getElementById('sum-tank');
        elStartBtn = document.getElementById('btn-start-game');
        elReadyNote = document.getElementById('home-preload-note');

        AssetPreloader.onProgress((st) => {
            if (!elReadyNote) return;
            if (st.ready) {
                elReadyNote.textContent = 'جاهز للدخول الفوري ✓';
            } else if (st.failed) {
                elReadyNote.textContent = 'تحقق من الإنترنت لتحميل محرك 3D';
            } else {
                elReadyNote.textContent = `جاري التجهيز (${st.progress}%)...`;
            }
        });

        elStartBtn.addEventListener('click', async () => {
            elStartBtn.disabled = true;
            elStartBtn.textContent = 'جاري الدخول...';
            if (OrientationManager.isPortrait() || !OrientationManager.isFullscreen()) {
                await OrientationManager.lockLandscape();
            }
            const ok = await AssetPreloader.start();
            elStartBtn.disabled = false;
            elStartBtn.textContent = 'بدء';
            if (!ok) {
                document.getElementById('load-error').classList.remove('hidden');
                return;
            }
            AppRouter.go('game');
        });

        document.getElementById('btn-open-settings').addEventListener('click', () => {
            AppRouter.go('settings', { from: 'home' });
        });

        elThemeBtn.addEventListener('click', () => {
            const cur = SettingsStore.load();
            const nextTheme = cur.theme === 'light' ? 'dark' : 'light';
            SettingsStore.save({ theme: nextTheme });
            SettingsStore.applyTheme(nextTheme);
            renderSummary();
        });

        OrientationManager.onChange(() => renderSummary());
        renderSummary();
    }

    function onShow() {
        renderSummary();
    }

    return { mount, onShow };
})();
