/**
 * منطق صفحة ساحة المعركة ثلاثية الأبعاد فقط (pages/game.html):
 * - يوقف الحلقة تلقائياً عند الانتقال لصفحة الإعدادات أو الرئيسية (صفر حمل على GPU!)
 * - يطبّق كل التعديلات القادمة من settings.html فور العودة بدون إعادة تحميل وببقاء العرض أفقياً!
 */
window.GamePage = (function () {
    let initialized = false;
    let running = false;
    let rafId = 0;

    let renderer, scene, camera, sunLight, sunOffset, maxAniso;
    let environment, effects, building, tank, controls, hud;
    let currentDprCap = 1.25;
    let autoDprScale = 1.0;
    let lowFpsStreak = 0;
    let currentShadowBound = 4.4;
    let appliedTankRev = -1;
    let appliedBldRev = -1;
    let hdStreamStarted = false;
    let lastTime = 0;
    let fpsFrames = 0;
    let fpsAccum = 0;
    let fpsFirstShown = false;
    let shadowTimer = 0;

    function getQualityConfig(level) {
        // الظل الديناميكي يركّز على الدبابة فقط (±4.4م) مما يجعل 512×512 أحدّ وأجمل من 2048 سابقاً!
        if (level === 'low') return { dpr: 0.85, shadowRes: 384, softShadow: false };
        if (level === 'medium') return { dpr: 1.0, shadowRes: 512, softShadow: true };
        if (level === 'ultra') return { dpr: 1.5, shadowRes: 768, softShadow: true };
        return { dpr: 1.25, shadowRes: 512, softShadow: true };
    }

    function syncShadowFrustum() {
        if (!renderer || !renderer.shadowMap.enabled) return;
        let focusX = tank.x;
        let focusZ = tank.z;
        let neededBound = 4.4;

        // المبنى الافتراضي يستخدم ظلاً مخبوزاً ناعماً (0 حمل GPU)؛ يتوسّع النطاق فقط عند استيراد مبنى GLB مخصص
        if (building && building.usesDynamicShadow) {
            focusX = (tank.x + building.x) * 0.5;
            focusZ = (tank.z + building.z) * 0.5;
            const sep = Math.hypot(tank.x - building.x, tank.z - building.z);
            neededBound = Math.min(14.0, Math.max(7.5, sep * 0.5 + 3.2));
        }

        if (Math.abs(neededBound - currentShadowBound) > 0.35) {
            currentShadowBound = neededBound;
            sunLight.shadow.camera.left = -neededBound;
            sunLight.shadow.camera.right = neededBound;
            sunLight.shadow.camera.top = neededBound;
            sunLight.shadow.camera.bottom = -neededBound;
            sunLight.shadow.camera.updateProjectionMatrix();
        }
        const gy = environment ? environment.getHeight(focusX, focusZ) : 0;
        sunLight.target.position.set(focusX, gy, focusZ);
        sunLight.position.set(focusX + sunOffset.x, gy + sunOffset.y, focusZ + sunOffset.z);
        renderer.shadowMap.needsUpdate = true;
    }

    function applyResize() {
        if (!renderer || !camera) return;
        const w = window.innerWidth;
        const h = window.innerHeight;
        const dpr = Math.max(0.75, Math.min(window.devicePixelRatio || 1, currentDprCap) * autoDprScale);
        renderer.setPixelRatio(dpr);
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        if (effects) effects.setViewportHeight(h, dpr);
    }


    function startBackgroundHDUpgrade() {
        if (hdStreamStarted) return;
        hdStreamStarted = true;

        TextureStreamer.reset();
        // 1. ترقية خامة دبابة T-90 إلى WebP مضغوطة (1024×1024) + خريطة نتوءات Normal Map (512×512)
        TextureStreamer.enqueue('دبابة T-90 (WebP + Normal)', () => tank.upgradeBodyTextureToHD('assets/t90_body_hd.webp', 'assets/t90_body_normal.webp', maxAniso));
        // 2. ترقية أرضية ساحة المعركة إلى 1024×1024
        TextureStreamer.enqueue('الأرضية الصحراوية (HD)', () => environment.upgradeGroundMacroToHD());
        // 3. ترقية حبيبات الرمل والصخور إلى 256×256
        TextureStreamer.enqueue('الرمال والصخور (HD)', () => environment.upgradeDetailsAndRocksToHD());
        // 4. ترقية جدران المبنى العسكري إلى 512×512
        TextureStreamer.enqueue('جدران المبنى (HD)', () => building.upgradeWallsToHD());
        // 5. ترقية تفاصيل المبنى وأكياس الرمل والعلم إلى 256×256
        TextureStreamer.enqueue('تفاصيل المبنى (HD)', () => building.upgradePropsToHD());

        TextureStreamer.start((st) => {
            if (hud) hud.updateTextureStreamStatus(st);
        });
    }

    function loadDefaultT90(loader) {
        const preBuf = AssetPreloader.getT90Buffer();
        if (preBuf) {
            // استخدام الملف المحمّل مسبقاً في الذاكرة مباشرةً (فوري 0ms تحميل!)
            loader.parse(preBuf.slice(0), '', (gltf) => {
                tank.attachRiggedT90(gltf.scene, maxAniso);
                syncShadowFrustum();
                startBackgroundHDUpgrade();
            }, () => {
                loader.load('assets/t90_rigged.glb', (gltf) => {
                    tank.attachRiggedT90(gltf.scene, maxAniso);
                    syncShadowFrustum();
                    startBackgroundHDUpgrade();
                });
            });
            return;
        }
        loader.load(
            'assets/t90_rigged.glb',
            (gltf) => {
                tank.attachRiggedT90(gltf.scene, maxAniso);
                syncShadowFrustum();
                startBackgroundHDUpgrade();
            },
            undefined,
            () => {}
        );
    }

    async function syncModelsFromStore(settings) {
        if (!THREE.GLTFLoader) {
            setTimeout(() => syncModelsFromStore(SettingsStore.load()), 150);
            return;
        }
        const loader = new THREE.GLTFLoader();

        // 1. مجسم الدبابة (إذا تغيّر فقط)
        if (appliedTankRev !== settings.tankModelRev) {
            appliedTankRev = settings.tankModelRev;
            const customTank = settings.tankCustomName ? await SettingsStore.loadGlb('tank') : null;
            if (customTank && customTank.data) {
                loader.parse(customTank.data, '', (gltf) => {
                    const isCustom = tank.setCustomGLBModel(gltf.scene, maxAniso);
                    if (isCustom) {
                        tank.setCustomGLBTransform(settings.tankRotSteps * (Math.PI / 2), settings.tankScale);
                    }
                    syncShadowFrustum();
                }, () => loadDefaultT90(loader));
            } else {
                loadDefaultT90(loader);
            }
        } else if (settings.tankCustomName && tank.customWrapper) {
            tank.setCustomGLBTransform(settings.tankRotSteps * (Math.PI / 2), settings.tankScale);
            syncShadowFrustum();
        }

        // 2. مجسم المبنى (إذا تغيّر فقط)
        if (appliedBldRev !== settings.buildingModelRev) {
            appliedBldRev = settings.buildingModelRev;
            const customBld = settings.buildingCustomName ? await SettingsStore.loadGlb('building') : null;
            if (customBld && customBld.data) {
                loader.parse(customBld.data, '', (gltf) => {
                    building.setCustomGLBModel(gltf.scene);
                    syncShadowFrustum();
                });
            } else {
                building.restoreDefaultModel();
                syncShadowFrustum();
            }
        }
    }

    function applyLiveSettings() {
        if (!initialized) return;
        const s = SettingsStore.load();
        SettingsStore.applyTheme(s.theme);

        const qCfg = getQualityConfig(s.quality);
        currentDprCap = qCfg.dpr;
        autoDprScale = 1.0;
        lowFpsStreak = 0;

        if (sunLight.shadow.mapSize.width !== qCfg.shadowRes) {
            sunLight.shadow.mapSize.set(qCfg.shadowRes, qCfg.shadowRes);
            if (sunLight.shadow.map) {
                sunLight.shadow.map.dispose();
                sunLight.shadow.map = null;
            }
        }

        const desiredType = qCfg.softShadow ? THREE.PCFShadowMap : THREE.BasicShadowMap;
        const typeChanged = renderer.shadowMap.type !== desiredType;
        const shadowsChanged = renderer.shadowMap.enabled !== !!s.shadows || typeChanged;
        renderer.shadowMap.enabled = !!s.shadows;
        renderer.shadowMap.type = desiredType;
        sunLight.castShadow = !!s.shadows;
        if (building && building.setShadowsEnabled) building.setShadowsEnabled(!!s.shadows);
        if (shadowsChanged) {
            if (sunLight.shadow.map) {
                sunLight.shadow.map.dispose();
                sunLight.shadow.map = null;
            }
            scene.traverse(obj => {
                if (obj.material) {
                    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
                    mats.forEach(m => m.needsUpdate = true);
                }
            });
        }

        effects.enabled = !!s.effects;
        tank.showSelectionRing = !!s.ring;

        applyResize();
        syncShadowFrustum();
        syncModelsFromStore(s);
    }

    let renderErrorShown = false;
    function animate() {
        if (!running) return;
        rafId = requestAnimationFrame(animate);

        const frameNow = performance.now();
        let rawMs = lastTime > 0 ? (frameNow - lastTime) : 16.67;
        if (!Number.isFinite(rawMs) || rawMs <= 0 || rawMs > 500) {
            rawMs = 16.67;
        }
        lastTime = frameNow;
        const dt = Math.min(rawMs / 1000, 0.05);

        try {
            tank.update(dt, building, effects);
            building.update(dt, effects);
            effects.update(dt);

            shadowTimer += dt;
            if (renderer.shadowMap.enabled && (tank.shadowDirty || building.shadowDirty) && shadowTimer >= 0.065) {
                shadowTimer = 0;
                tank.shadowDirty = false;
                building.shadowDirty = false;
                syncShadowFrustum();
            }

            renderer.render(scene, camera);
        } catch (err) {
            running = false;
            if (!renderErrorShown) {
                renderErrorShown = true;
                AppRouter.showFatalError('خطأ في التصيير ثلاثي الأبعاد (WebGL)', err && err.message ? err.message : String(err));
            }
            return;
        }

        fpsFrames++;
        fpsAccum += rawMs;
        const updateThreshold = fpsFirstShown ? 260 : 32;
        if (fpsAccum >= updateThreshold && fpsFrames >= 2) {
            const fps = Math.min(240, Math.max(1, Math.round((fpsFrames * 1000) / fpsAccum)));
            const avgMs = fpsAccum / fpsFrames;
            fpsFrames = 0;
            fpsAccum = 0;
            fpsFirstShown = true;

            // موازن 60 FPS تلقائي: إذا هبطت الفريمات عن 48 يخفض الدقة الداخلية تدريجياً
            if (fps < 48 && autoDprScale > 0.72) {
                lowFpsStreak++;
                if (lowFpsStreak >= 3) {
                    lowFpsStreak = 0;
                    autoDprScale = Math.max(0.72, +(autoDprScale - 0.12).toFixed(2));
                    applyResize();
                }
            } else {
                lowFpsStreak = 0;
            }

            hud.updateStats(fps, avgMs, renderer.info, renderer.getPixelRatio(), effects.getPoolStats(), tank);
        }
    }

    function mount() {
        if (typeof THREE === 'undefined') {
            document.getElementById('load-error').classList.remove('hidden');
            return;
        }
        if (initialized) return;
        initialized = true;

        const settings = SettingsStore.load();
        const qCfg = getQualityConfig(settings.quality);
        currentDprCap = qCfg.dpr;

        const canvas = document.getElementById('glCanvas');
        const initW = Math.max(320, window.innerWidth || document.documentElement.clientWidth || 800);
        const initH = Math.max(240, window.innerHeight || document.documentElement.clientHeight || 450);
        canvas.width = initW;
        canvas.height = initH;

        try {
            renderer = new THREE.WebGLRenderer({
                canvas,
                antialias: false,
                alpha: false,
                stencil: false,
                powerPreference: 'high-performance'
            });
        } catch (_) {
            renderer = new THREE.WebGLRenderer({
                canvas,
                antialias: false
            });
        }
        renderer.setSize(initW, initH, false);
        renderer.setClearColor(0xe0d2b6, 1);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        // NeutralToneMapping (Khronos PBR Neutral): ألوان نهارية طبيعية غنية بتكلفة شبه صفرية!
        renderer.toneMapping = THREE.NeutralToneMapping;
        renderer.toneMappingExposure = 1.08;
        renderer.shadowMap.enabled = !!settings.shadows;
        // PCFShadowMap ناعم وطبيعي وسريع جداً لأنه يغطي الدبابة فقط (±4.4م) بدقة 512×512!
        renderer.shadowMap.type = qCfg.softShadow ? THREE.PCFShadowMap : THREE.BasicShadowMap;
        renderer.shadowMap.autoUpdate = false;
        renderer.shadowMap.needsUpdate = true;

        maxAniso = 1;

        scene = new THREE.Scene();
        scene.fog = new THREE.Fog(0xe0d2b6, 38, 155);

        camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.4, 240);

        // إضاءة نهارية صحراوية مشرقة مع ارتداد ضوئي دافئ من الرمال لظلال طبيعية غير معتمة
        const hemiLight = new THREE.HemisphereLight(0xfff6e5, 0xc4a97d, 0.92);
        scene.add(hemiLight);

        sunOffset = new THREE.Vector3(18, 20, 13);
        sunLight = new THREE.DirectionalLight(0xfff2d6, 1.52);
        sunLight.castShadow = !!settings.shadows;
        sunLight.shadow.mapSize.width = qCfg.shadowRes;
        sunLight.shadow.mapSize.height = qCfg.shadowRes;
        sunLight.shadow.radius = 2.4;
        sunLight.shadow.intensity = 0.72;
        sunLight.shadow.camera.near = 8;
        sunLight.shadow.camera.far = 48;
        sunLight.shadow.camera.left = -currentShadowBound;
        sunLight.shadow.camera.right = currentShadowBound;
        sunLight.shadow.camera.top = currentShadowBound;
        sunLight.shadow.camera.bottom = -currentShadowBound;
        sunLight.shadow.bias = -0.0005;
        sunLight.shadow.normalBias = 0.022;
        scene.add(sunLight);
        scene.add(sunLight.target);

        environment = new DesertEnvironment(scene, sunOffset, maxAniso);
        const getGroundHeight = (x, z) => environment.getHeight(x, z);

        effects = new EffectsManager(scene);
        building = new MilitaryBuilding(scene, 4.6, -2.0, getGroundHeight);
        tank = new DesertTank(scene, -3.2, 3.0, getGroundHeight);

        controls = new RTSControls(canvas, camera, {
            environment,
            tank,
            building,
            effects,
            onBuildingDamaged: () => {
                hud.updateBuildingHealth(building.health, building.state);
                syncShadowFrustum();
            }
        });

        hud = new HUDController({
            onFireBuilding: () => {
                if (building.state === 2) return;
                tank.isSelected = true;
                tank.commandAttack(building, () => {
                    hud.updateBuildingHealth(building.health, building.state);
                    syncShadowFrustum();
                }, effects);
            },
            onFocusTank: () => {
                tank.isSelected = true;
                controls.focusOn(tank.x, tank.z);
            },
            onReset: () => {
                building.reset();
                tank.reset();
                effects.reset();
                controls.resetView();
                hud.updateBuildingHealth(building.health, building.state);
                syncShadowFrustum();
            },
            onFullscreen: () => {
                OrientationManager.lockLandscape();
            },
            onOpenSettings: () => {
                AppRouter.go('settings', { from: 'game' });
            },
            onGoHome: () => {
                AppRouter.go('home');
            }
        });

        hud.updateBuildingHealth(building.health, building.state);
        window.addEventListener('resize', applyResize);
        OrientationManager.onChange(() => applyResize());
    }

    function onShow() {
        applyLiveSettings();
        setTimeout(applyResize, 120);
        setTimeout(applyResize, 380);
        TextureStreamer.resume();
        if (!running) {
            running = true;
            lastTime = performance.now();
            fpsFrames = 0;
            fpsAccum = 0;
            fpsFirstShown = false;
            rafId = requestAnimationFrame(animate);
        }
    }

    function onHide() {
        TextureStreamer.pause();
        running = false;
        if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
        }
    }

    return { mount, onShow, onHide };
})();
