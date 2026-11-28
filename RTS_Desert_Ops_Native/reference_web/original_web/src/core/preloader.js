/**
 * محمّل محلي 100% أوفلاين (Three.js r187 ES Modules — صفر طلبات إنترنت):
 * - يستورد libs/three.module.js (والتي تستورد libs/three.core.js تلقائياً)
 * - يستورد libs/loaders/GLTFLoader.js (مع BufferGeometryUtils.js و SkeletonUtils.js)
 * - يحمّل مجسم T-90 الخفيف في الخلفية فور فتح شاشة البدء
 */
window.AssetPreloader = (function () {
    let progress = 10;
    let statusText = 'جاري تحميل محرك Three.js r187 المحلي (أوفلاين)...';
    let ready = false;
    let failed = false;
    let missingFiles = [];
    let t90Buffer = null;
    let bootPromise = null;
    const listeners = [];

    function notify() {
        listeners.forEach(fn => {
            try { fn({ progress, statusText, ready, failed, missingFiles }); } catch (_) {}
        });
    }

    function setState(p, text) {
        progress = Math.max(progress, p);
        statusText = text;
        notify();
    }

    async function loadLocalThreeR187() {
        if (typeof window.THREE !== 'undefined' && window.THREE.GLTFLoader) {
            return;
        }

        let threeNs;
        try {
            threeNs = await import('../../libs/three.module.js');
        } catch (err) {
            missingFiles.push('libs/three.module.js أو libs/three.core.js');
            throw err;
        }

        setState(55, 'تم تحميل Three.js r187 — جاري تحميل GLTFLoader...');

        let gltfMod;
        try {
            gltfMod = await import('../../libs/loaders/GLTFLoader.js');
        } catch (err) {
            missingFiles.push('libs/loaders/GLTFLoader.js أو libs/utils/BufferGeometryUtils.js');
            throw err;
        }

        // دمج جميع تصديرات Three.js r187 مع GLTFLoader في كائن عام window.THREE
        const threeObj = Object.assign({}, threeNs);
        threeObj.GLTFLoader = gltfMod.GLTFLoader;
        window.THREE = threeObj;

        // تجهيز الخامات الأساسية الخفيفة مسبقاً في الذاكرة لتسريع فتح ساحة المعركة فوراً
        if (window.AssetCache && window.ProceduralTextures) {
            AssetCache.getOrCreate('softParticle', () => ProceduralTextures.createSoftParticleTexture());
            AssetCache.getOrCreate('contactShadow', () => ProceduralTextures.createContactShadowTexture());
            AssetCache.getOrCreate('wallStencil', () => ProceduralTextures.createWallStencilTexture());
            AssetCache.getOrCreate('desertEnv', () => ProceduralTextures.createDesertEnvCubeMap());
        }

        setState(85, 'جاري تجهيز T-90...');
    }

    async function fetchT90Buffer() {
        try {
            const resp = await fetch('assets/t90_rigged.glb');
            if (resp.ok) {
                t90Buffer = await resp.arrayBuffer();
            }
        } catch (_) {
            t90Buffer = null;
        }
    }

    function start() {
        if (bootPromise) return bootPromise;
        missingFiles = [];
        setState(20, 'تحميل محلي سريع (Three.js r187 أوفلاين)...');

        bootPromise = Promise.all([
            loadLocalThreeR187(),
            fetchT90Buffer()
        ]).then(() => {
            ready = true;
            setState(100, 'جاهز 100% أوفلاين (Three.js r187) ✓');
            return true;
        }).catch((err) => {
            failed = true;
            const listStr = missingFiles.length ? missingFiles.join(' ، ') : 'ملفات libs/';
            setState(100, `تعذّر تحميل: ${listStr}`);
            const errDetails = document.getElementById('load-error-details');
            if (errDetails) {
                errDetails.textContent = `تفاصيل الخطأ: ${err && err.message ? err.message : listStr}`;
            }
            return false;
        });

        return bootPromise;
    }

    function onProgress(fn) {
        listeners.push(fn);
        fn({ progress, statusText, ready, failed, missingFiles });
    }

    function getT90Buffer() {
        return t90Buffer;
    }

    function isReady() {
        return ready;
    }

    return { start, onProgress, getT90Buffer, isReady };
})();
