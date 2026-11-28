# RTS Desert Ops — النسخة السادسة عشرة (v16: محدثة بالكامل لـ Three.js r187 وأوفلاين 100%)

## التحديثات المنجزة في v16
1. **دمج ملفات Three.js r187 التي أرفقتها داخل `libs/` بالكامل:**
   - `libs/three.module.js` (من `three.module (1).js`)
   - `libs/three.core.js` (من `three.core (1).js`)
   - `libs/utils/BufferGeometryUtils.js` (من `BufferGeometryUtils (1).js`)
   - `libs/loaders/GLTFLoader.js` (من `GLTFLoader.js`)
   - `libs/utils/SkeletonUtils.js` (مُضاف ومُهيّأ ليعمل مع `GLTFLoader.js` فوراً بدون أي نقص)
   - `libs/LICENSE.txt`
2. **ترقية كود المحرك من r147 إلى r187:**
   - استبدال `outputEncoding` و `sRGBEncoding` بـ `outputColorSpace = THREE.SRGBColorSpace` و `colorSpace = THREE.SRGBColorSpace`.
   - تحديث شيدر الأرضية في `src/environment/terrain.js` لاستخدام `vMapUv` المتوافق مع Three.js r187.
   - تحميل وحدات Three.js r187 عبر `importmap` + `AssetPreloader` محلياً بنسبة 100% بدون أي اتصال بالإنترنت.
