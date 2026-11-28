/**
 * مخزن الإعدادات والمجسمات المشترك بين الصفحات (localStorage + IndexedDB)
 */
window.SettingsStore = (function () {
    const STORAGE_KEY = 'rts_desert_ops_settings_v13';
    const DB_NAME = 'rts_desert_ops_assets_db';
    const STORE_NAME = 'glb_files';

    const DEFAULTS = {
        quality: 'high',          // low | medium | high | ultra
        shadows: true,
        effects: true,
        ring: true,
        theme: 'dark',            // dark | light
        tankCustomName: '',
        tankRotSteps: 0,
        tankScale: 1.0,
        tankModelRev: 0,
        buildingCustomName: '',
        buildingModelRev: 0
    };

    function load() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return Object.assign({}, DEFAULTS);
            return Object.assign({}, DEFAULTS, JSON.parse(raw));
        } catch (_) {
            return Object.assign({}, DEFAULTS);
        }
    }

    function save(partial) {
        const merged = Object.assign(load(), partial);
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
        } catch (_) {}
        return merged;
    }

    function resetAll() {
        const prev = load();
        const fresh = Object.assign({}, DEFAULTS, {
            tankModelRev: prev.tankModelRev + 1,
            buildingModelRev: prev.buildingModelRev + 1
        });
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
        } catch (_) {}
        return fresh;
    }

    function applyTheme(theme) {
        const t = theme === 'light' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', t);
        return t;
    }

    function getQualityLabel(q) {
        const map = { low: 'منخفضة', medium: 'متوسطة', high: 'عالية', ultra: 'فائقة' };
        return map[q] || 'عالية';
    }

    function openDB() {
        return new Promise((resolve, reject) => {
            if (!window.indexedDB) {
                reject(new Error('IndexedDB غير مدعوم'));
                return;
            }
            const req = indexedDB.open(DB_NAME, 1);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains(STORE_NAME)) {
                    db.createObjectStore(STORE_NAME);
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    async function saveGlb(slotKey, fileName, arrayBuffer) {
        const db = await openDB();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            tx.objectStore(STORE_NAME).put({ name: fileName, data: arrayBuffer }, slotKey);
            tx.oncomplete = () => { db.close(); resolve(); };
            tx.onerror = () => { db.close(); reject(tx.error); };
        });
    }

    async function loadGlb(slotKey) {
        try {
            const db = await openDB();
            return await new Promise((resolve, reject) => {
                const tx = db.transaction(STORE_NAME, 'readonly');
                const req = tx.objectStore(STORE_NAME).get(slotKey);
                req.onsuccess = () => { db.close(); resolve(req.result || null); };
                req.onerror = () => { db.close(); reject(req.error); };
            });
        } catch (_) {
            return null;
        }
    }

    async function deleteGlb(slotKey) {
        try {
            const db = await openDB();
            return await new Promise((resolve, reject) => {
                const tx = db.transaction(STORE_NAME, 'readwrite');
                tx.objectStore(STORE_NAME).delete(slotKey);
                tx.oncomplete = () => { db.close(); resolve(); };
                tx.onerror = () => { db.close(); reject(tx.error); };
            });
        } catch (_) {}
    }

    applyTheme(load().theme);

    return {
        DEFAULTS,
        load,
        save,
        resetAll,
        applyTheme,
        getQualityLabel,
        saveGlb,
        loadGlb,
        deleteGlb
    };
})();
