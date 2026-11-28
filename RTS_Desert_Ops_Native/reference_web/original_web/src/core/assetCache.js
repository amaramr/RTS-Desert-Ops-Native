/**
 * مخزن مشترك للخامات والمواد (Asset Cache)
 */
window.AssetCache = (function () {
    const store = new Map();
    return {
        getOrCreate(key, factory) {
            if (!store.has(key)) store.set(key, factory());
            return store.get(key);
        },
        size() {
            return store.size;
        }
    };
})();
