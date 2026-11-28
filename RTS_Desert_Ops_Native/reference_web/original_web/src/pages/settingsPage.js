/**
 * منطق صفحة الإعدادات المستقلة فقط (pages/settings.html)
 * - تحفظ فورياً في SettingsStore وتنتقل لـ game أو home دون فك قفل العرض الأفقي!
 */
window.SettingsPage = (function () {
    let fromView = 'home';
    let elQuality, elTheme, elShadows, elEffects, elRing, elGlbStatus, elGlbAdjustRow, elBackBtn, elToast;
    let toastTimer = null;

    function showToast(text) {
        if (!elToast) return;
        elToast.textContent = text;
        elToast.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => elToast.classList.remove('show'), 1800);
    }

    function syncUI() {
        const s = SettingsStore.load();
        SettingsStore.applyTheme(s.theme);
        elQuality.value = s.quality;
        elTheme.value = s.theme;
        elShadows.checked = !!s.shadows;
        elEffects.checked = !!s.effects;
        elRing.checked = !!s.ring;

        const parts = [];
        parts.push(s.tankCustomName
            ? `دبابة مخصصة: ${s.tankCustomName} (تدوير ${s.tankRotSteps * 90}° • حجم ${Math.round(s.tankScale * 100)}%)`
            : 'الدبابة: T-90 الافتراضية المفصولة');
        parts.push(s.buildingCustomName
            ? `مبنى مخصص: ${s.buildingCustomName}`
            : 'المبنى: المعسكر الصحراوي الافتراضي');
        elGlbStatus.textContent = parts.join(' • ');
        elGlbAdjustRow.classList.toggle('hidden', !s.tankCustomName);
    }

    function mount() {
        elQuality = document.getElementById('quality-select');
        elTheme = document.getElementById('theme-select');
        elShadows = document.getElementById('toggle-shadows');
        elEffects = document.getElementById('toggle-effects');
        elRing = document.getElementById('toggle-ring');
        elGlbStatus = document.getElementById('glb-status');
        elGlbAdjustRow = document.getElementById('glb-adjust-row');
        elBackBtn = document.getElementById('btn-back');
        elToast = document.getElementById('toast-msg');

        elBackBtn.addEventListener('click', () => {
            AppRouter.go(fromView === 'game' ? 'game' : 'home');
        });

        document.getElementById('btn-go-play').addEventListener('click', async () => {
            if (OrientationManager.isPortrait() || !OrientationManager.isFullscreen()) {
                await OrientationManager.lockLandscape();
            }
            const ok = await AssetPreloader.start();
            if (!ok) {
                document.getElementById('load-error').classList.remove('hidden');
                return;
            }
            AppRouter.go('game');
        });

        document.getElementById('btn-settings-lock').addEventListener('click', async () => {
            await OrientationManager.lockLandscape();
            showToast('تم تثبيت العرض الأفقي وملء الشاشة');
        });

        elQuality.addEventListener('change', () => {
            SettingsStore.save({ quality: elQuality.value });
            showToast('تم حفظ جودة العرض');
        });

        elTheme.addEventListener('change', () => {
            const theme = elTheme.value;
            SettingsStore.save({ theme });
            SettingsStore.applyTheme(theme);
            showToast(theme === 'light' ? 'تم تفعيل الوضع النهاري' : 'تم تفعيل الوضع الليلي');
        });

        elShadows.addEventListener('change', () => {
            SettingsStore.save({ shadows: elShadows.checked });
            showToast('تم تحديث إعداد الظلال');
        });

        elEffects.addEventListener('change', () => {
            SettingsStore.save({ effects: elEffects.checked });
            showToast('تم تحديث إعداد المؤثرات');
        });

        elRing.addEventListener('change', () => {
            SettingsStore.save({ ring: elRing.checked });
            showToast('تم تحديث حلقة التحديد ونطاق الرمي');
        });

        async function handleGlbUpload(slotKey, file) {
            if (!file) return;
            try {
                const buf = await file.arrayBuffer();
                await SettingsStore.saveGlb(slotKey, file.name, buf);
                const cur = SettingsStore.load();
                if (slotKey === 'tank') {
                    SettingsStore.save({
                        tankCustomName: file.name,
                        tankRotSteps: 0,
                        tankScale: 1.0,
                        tankModelRev: cur.tankModelRev + 1
                    });
                } else {
                    SettingsStore.save({
                        buildingCustomName: file.name,
                        buildingModelRev: cur.buildingModelRev + 1
                    });
                }
                syncUI();
                showToast(`تم حفظ ${file.name} بنجاح`);
            } catch (_) {
                showToast('تعذّر حفظ الملف في المتصفح');
            }
        }

        document.getElementById('input-glb-tank').addEventListener('change', (e) => {
            const f = e.target.files && e.target.files[0];
            if (f) handleGlbUpload('tank', f);
            e.target.value = '';
        });

        document.getElementById('input-glb-building').addEventListener('change', (e) => {
            const f = e.target.files && e.target.files[0];
            if (f) handleGlbUpload('building', f);
            e.target.value = '';
        });

        document.getElementById('btn-glb-rot').addEventListener('click', () => {
            const s = SettingsStore.load();
            SettingsStore.save({ tankRotSteps: (s.tankRotSteps + 1) % 4 });
            syncUI();
            showToast('تم تدوير المجسم 90°');
        });

        document.getElementById('btn-glb-smaller').addEventListener('click', () => {
            const s = SettingsStore.load();
            SettingsStore.save({ tankScale: Math.max(0.45, +(s.tankScale * 0.88).toFixed(2)) });
            syncUI();
            showToast('تم تصغير المجسم');
        });

        document.getElementById('btn-glb-bigger').addEventListener('click', () => {
            const s = SettingsStore.load();
            SettingsStore.save({ tankScale: Math.min(2.2, +(s.tankScale * 1.14).toFixed(2)) });
            syncUI();
            showToast('تم تكبير المجسم');
        });

        document.getElementById('btn-restore-models').addEventListener('click', async () => {
            await SettingsStore.deleteGlb('tank');
            await SettingsStore.deleteGlb('building');
            const cur = SettingsStore.load();
            SettingsStore.save({
                tankCustomName: '',
                tankRotSteps: 0,
                tankScale: 1.0,
                tankModelRev: cur.tankModelRev + 1,
                buildingCustomName: '',
                buildingModelRev: cur.buildingModelRev + 1
            });
            syncUI();
            showToast('تمت استعادة T-90 والمبنى الافتراضي');
        });

        document.getElementById('btn-reset-defaults').addEventListener('click', async () => {
            await SettingsStore.deleteGlb('tank');
            await SettingsStore.deleteGlb('building');
            SettingsStore.resetAll();
            syncUI();
            showToast('تمت استعادة جميع الإعدادات الافتراضية');
        });

        syncUI();
    }

    function onShow(params) {
        fromView = (params && params.from) ? params.from : 'home';
        if (elBackBtn) {
            elBackBtn.textContent = fromView === 'game' ? 'العودة إلى المعركة →' : 'العودة للرئيسية →';
        }
        syncUI();
    }

    return { mount, onShow };
})();
