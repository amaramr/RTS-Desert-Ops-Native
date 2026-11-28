/**
 * دبابة T-90 القتالية بالفيزياء الواقعية المدقّقة (v11):
 * - Raycast معزول على جسم الدبابة فقط (لا يتأثر بدائرة النطاق أو الظل!)
 * - دائرة نطاق الرمي (14.5م) مطابقة لتضاريس الصحراء 3D بلا اختفاء تحت التلال
 * - فيزياء سرعة موقّعة متصلة: كبح سلس للصفر ثم رجوع للخلف بدون قفز مفاجئ
 * - دخان ديزل كثيف عند الإقلاع بحساب موقع العادم تحليلياً بدون إجهاد للمعالج
 * - تخطيط مسار مبكر منحني ناعم حول العوائق + رمي أثناء الحركة بدقة واقعية
 */
window.DesertTank = class DesertTank {
    constructor(scene, x, z, getGroundHeight) {
        this.scene = scene;
        this.getGroundHeight = getGroundHeight || (() => 0);
        this.startX = x;
        this.startZ = z;

        this.x = x;
        this.z = z;
        this.heading = 2.12;
        this.turretWorldAngle = 2.12;
        this.desiredTurretAngle = 2.12;

        // === الحركة وتخطيط المسار والرجوع للخلف ===
        this.waypoints = [];
        this.hasMoveTarget = false;
        this.isReversing = false;
        this.reverseMaxDist = 11.5;
        this.speed = 0; // موجبة للأمام (+Z)، سالبة للخلف (-Z)
        this.prevSpeed = 0;
        this.maxForwardSpeed = 5.4;
        this.maxReverseSpeed = 2.75;
        this.turnRate = 1.95;
        this.angularVel = 0; // السرعة الزاوية الفعلية للهيكل (rad/s) لمحاكاة القصور الذاتي
        this.pivotDustTimer = 0;
        this.moveState = 'ثابتة';

        // === القتال ونطاق الرمي والرمي أثناء الحركة ===
        this.fireRange = 14.5;
        this.isSelected = true;
        this.showSelectionRing = true;
        this.recoil = 0;
        this.fireCooldown = 0;
        this.combatSlowTimer = 0;
        this.attackOrder = null; // { building, onHit }
        this.movingToRange = false;

        // === فيزياء التعليق والسبطانة ===
        this.pitchAngle = 0;
        this.pitchVel = 0;
        this.rollAngle = 0;
        this.rollVel = 0;
        this.barrelPitch = 0;

        // === عادم المحرك وحركة الجنازير والعجلات ===
        this.exhaustBoost = 0;
        this.exhaustTimer = 0;
        this.wasIdle = true;
        this.distL = 0;
        this.distR = 0;
        this.distanceSinceTrackMark = 0;
        this.dustTimer = 0;
        this.pathRefreshTimer = 0;
        this.lastRangeRingX = 1e9;
        this.lastRangeRingZ = 1e9;

        // مراجع T-90 المفصولة أو المجسم المخصص
        this.riggedReady = false;
        this.shadowDirty = true;
        this.rigTurret = null;
        this.rigBarrel = null;
        this.rigBarrelBaseY = 0;
        this.rigBarrelBaseZ = 0;
        this.rigMuzzle = null;
        this.rigTrackTexL = null;
        this.rigTrackTexR = null;
        this.rigBodyMaterials = [];
        this.isDefaultT90 = false;
        this.customWrapper = null;
        this.customRotY = 0;
        this.customScale = 1.0;
        this.wheelUniforms = {
            uWheelDistL: { value: 0.0 },
            uWheelDistR: { value: 0.0 }
        };

        this.group = new THREE.Group();
        this.group.position.set(x, this.getGroundHeight(x, z), z);
        this.group.rotation.y = this.heading;
        scene.add(this.group);

        this.rigRoot = new THREE.Group();
        this.fallbackRoot = new THREE.Group();
        this.group.add(this.rigRoot, this.fallbackRoot);

        this.buildCommonHelpers();
        this.buildFallbackPlaceholder();
        this.updateRangeRingGeometry();
    }

    buildCommonHelpers() {
        // ظل تلامس ناعم أسفل الدبابة
        const shadowPlane = new THREE.PlaneGeometry(3.7, 5.8);
        shadowPlane.rotateX(-Math.PI / 2);
        const shadowMesh = new THREE.Mesh(shadowPlane, new THREE.MeshBasicMaterial({
            map: AssetCache.getOrCreate('contactShadow', () => ProceduralTextures.createContactShadowTexture()),
            transparent: true,
            opacity: 0.78,
            depthWrite: false
        }));
        shadowMesh.position.y = 0.035;
        this.group.add(shadowMesh);

        // حلقة تحديد الدبابة
        const selGeo = new THREE.RingGeometry(2.65, 2.78, 36);
        selGeo.rotateX(-Math.PI / 2);
        const selMat = new THREE.MeshBasicMaterial({
            color: 0xc2e66b,
            transparent: true,
            opacity: 0.42,
            side: THREE.DoubleSide,
            depthWrite: false
        });
        this.selectionRing = new THREE.Mesh(selGeo, selMat);
        this.selectionRing.position.y = 0.055;
        this.group.add(this.selectionRing);

        // دائرة نطاق الرمي ثلاثية الأبعاد مطابقة للتضاريس (LineLoop على المشهد مباشرة — لا تغطس تحت التلال ولا تعيق النقر!)
        this.rangeSegs = 48;
        this.rangePositions = new Float32Array(this.rangeSegs * 3);
        const rangeGeo = new THREE.BufferGeometry();
        rangeGeo.setAttribute('position', new THREE.BufferAttribute(this.rangePositions, 3));
        this.rangeRingMat = new THREE.LineBasicMaterial({
            color: 0xebb05a,
            transparent: true,
            opacity: 0.34,
            depthWrite: false
        });
        this.rangeRing = new THREE.LineLoop(rangeGeo, this.rangeRingMat);
        this.rangeRing.frustumCulled = false;
        this.scene.add(this.rangeRing);
    }

    updateRangeRingGeometry() {
        if (Math.hypot(this.x - this.lastRangeRingX, this.z - this.lastRangeRingZ) < 0.35) return;
        this.lastRangeRingX = this.x;
        this.lastRangeRingZ = this.z;
        if (!this._ringCos) {
            this._ringCos = new Float32Array(this.rangeSegs);
            this._ringSin = new Float32Array(this.rangeSegs);
            for (let i = 0; i < this.rangeSegs; i++) {
                const ang = (i / this.rangeSegs) * Math.PI * 2;
                this._ringCos[i] = Math.cos(ang);
                this._ringSin[i] = Math.sin(ang);
            }
        }
        const r = this.fireRange;
        for (let i = 0; i < this.rangeSegs; i++) {
            const wx = this.x + this._ringCos[i] * r;
            const wz = this.z + this._ringSin[i] * r;
            this.rangePositions[i * 3]     = wx;
            this.rangePositions[i * 3 + 1] = this.getGroundHeight(wx, wz) + 0.14;
            this.rangePositions[i * 3 + 2] = wz;
        }
        this.rangeRing.geometry.attributes.position.needsUpdate = true;
    }

    // إرجاع المجسم الفعلي فقط للـ Raycaster (يمنع النقر الخاطئ على دائرة النطاق أو الظل!)
    getRaycastTarget() {
        return this.riggedReady ? this.rigRoot : this.fallbackRoot;
    }

    buildFallbackPlaceholder() {
        const mat = new THREE.MeshLambertMaterial({ color: 0x6f7462 });
        const body = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.0, 4.9), mat);
        body.position.y = 0.55;
        body.userData.isTank = true;
        this.fallbackTurret = new THREE.Group();
        this.fallbackTurret.position.set(0, 1.05, 0);
        const tur = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.55, 2.0), mat);
        tur.position.y = 0.25;
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 3.4, 8), mat);
        bar.rotation.x = Math.PI / 2;
        bar.position.set(0, 0.25, 2.3);
        this.fallbackMuzzle = new THREE.Object3D();
        this.fallbackMuzzle.position.set(0, 0.25, 4.0);
        this.fallbackTurret.add(tur, bar, this.fallbackMuzzle);
        this.fallbackRoot.add(body, this.fallbackTurret);
    }

    attachRiggedT90(gltfScene, maxAnisotropy) {
        while (this.rigRoot.children.length > 0) {
            this.rigRoot.remove(this.rigRoot.children[0]);
        }
        this.rigTurret = null;
        this.rigBarrel = null;
        this.rigMuzzle = null;
        this.rigTrackTexL = null;
        this.rigTrackTexR = null;
        this.rigBodyMaterials = [];
        this.isDefaultT90 = false;
        this.customWrapper = null;

        const aniso = maxAnisotropy || 1;
        const wheelUniforms = this.wheelUniforms;
        const desertEnv = AssetCache.getOrCreate('desertEnv', () => ProceduralTextures.createDesertEnvCubeMap());

        const optimizeMaterial = (origMat, isTrack, isWheels) => {
            const map = origMat && origMat.map ? origMat.map : null;
            if (map) {
                map.anisotropy = aniso;
                map.colorSpace = THREE.SRGBColorSpace;
                map.wrapS = THREE.RepeatWrapping;
                map.wrapT = THREE.RepeatWrapping;
                map.needsUpdate = true;
            }
            // جسم الدبابة والبرج والسبطانة: MeshPhongMaterial مع لمعة معدنية وانعكاس صحراوي و Normal Map!
            const useArmorPhong = !isTrack && !isWheels;
            const mat = useArmorPhong
                ? new THREE.MeshPhongMaterial({
                    map: map,
                    color: 0xffffff,
                    specular: new THREE.Color(0x6b604e),
                    shininess: 30,
                    envMap: desertEnv,
                    reflectivity: 0.12,
                    combine: THREE.MixOperation,
                    normalScale: new THREE.Vector2(0.55, 0.55),
                    side: THREE.FrontSide
                })
                : new THREE.MeshLambertMaterial({
                    map: isTrack ? (map ? map.clone() : null) : map,
                    color: 0xffffff,
                    side: isTrack ? THREE.DoubleSide : THREE.FrontSide
                });
            if (mat.map) {
                mat.map.anisotropy = aniso;
                mat.map.wrapS = THREE.RepeatWrapping;
                mat.map.wrapT = THREE.RepeatWrapping;
                mat.map.needsUpdate = true;
            }

            if (isWheels) {
                mat.onBeforeCompile = (shader) => {
                    shader.uniforms.uWheelDistL = wheelUniforms.uWheelDistL;
                    shader.uniforms.uWheelDistR = wheelUniforms.uWheelDistR;
                    shader.vertexShader = shader.vertexShader
                        .replace(
                            '#include <common>',
                            `#include <common>
                             attribute vec4 aWheelPivot;
                             uniform float uWheelDistL;
                             uniform float uWheelDistR;`
                        )
                        .replace(
                            '#include <beginnormal_vertex>',
                            `#include <beginnormal_vertex>
                             float wSideN = step(0.0, aWheelPivot.w);
                             float wAngN = mix(uWheelDistR, uWheelDistL, wSideN) * abs(aWheelPivot.w);
                             float wCosN = cos(wAngN);
                             float wSinN = sin(wAngN);
                             objectNormal = vec3(
                                 objectNormal.x,
                                 objectNormal.y * wCosN - objectNormal.z * wSinN,
                                 objectNormal.y * wSinN + objectNormal.z * wCosN
                             );`
                        )
                        .replace(
                            '#include <begin_vertex>',
                            `#include <begin_vertex>
                             float wSide = step(0.0, aWheelPivot.w);
                             float wAng = mix(uWheelDistR, uWheelDistL, wSide) * abs(aWheelPivot.w);
                             float wCos = cos(wAng);
                             float wSin = sin(wAng);
                             float wDy = transformed.y - aWheelPivot.y;
                             float wDz = transformed.z - aWheelPivot.z;
                             transformed.y = aWheelPivot.y + (wDy * wCos - wDz * wSin);
                             transformed.z = aWheelPivot.z + (wDy * wSin + wDz * wCos);`
                        );
                };
            }
            return mat;
        };

        gltfScene.traverse((obj) => {
            if (obj.name === 'turret') this.rigTurret = obj;
            if (obj.name === 'barrel') {
                this.rigBarrel = obj;
                this.rigBarrelBaseY = obj.position.y;
                this.rigBarrelBaseZ = obj.position.z;
            }
            if (obj.name === 'muzzle') this.rigMuzzle = obj;

            if (obj.isMesh) {
                obj.userData.isTank = true;
                const isTrackL = obj.name === 'track_left';
                const isTrackR = obj.name === 'track_right';
                const isWheels = obj.name === 'wheels_all';

                if (isWheels && obj.geometry && obj.geometry.attributes._wheel_pivot) {
                    obj.geometry.setAttribute('aWheelPivot', obj.geometry.attributes._wheel_pivot);
                    obj.geometry.deleteAttribute('_wheel_pivot');
                }

                obj.castShadow = !isWheels;
                obj.receiveShadow = true;

                const newMat = optimizeMaterial(obj.material, isTrackL || isTrackR, isWheels);
                obj.material = newMat;

                if (isTrackL && newMat.map) this.rigTrackTexL = newMat.map;
                if (isTrackR && newMat.map) this.rigTrackTexR = newMat.map;
                if (!isTrackL && !isTrackR) this.rigBodyMaterials.push(newMat);
            }
        });

        this.isDefaultT90 = true;
        this.rigRoot.add(gltfScene);
        this.fallbackRoot.visible = false;
        this.rigRoot.visible = true;
        this.riggedReady = true;
        this.shadowDirty = true;
    }

    setCustomGLBModel(gltfScene, maxAnisotropy) {
        if (gltfScene.getObjectByName('wheels_all') && gltfScene.getObjectByName('barrel')) {
            this.attachRiggedT90(gltfScene, maxAnisotropy);
            return false; // rigged natively, no manual rotate needed
        }
        while (this.rigRoot.children.length > 0) {
            this.rigRoot.remove(this.rigRoot.children[0]);
        }
        this.rigTurret = null;
        this.rigBarrel = null;
        this.rigMuzzle = null;
        this.rigTrackTexL = null;
        this.rigTrackTexR = null;
        this.rigBodyMaterials = [];
        this.isDefaultT90 = false;
        this.customRotY = 0;
        this.customScale = 1.0;

        const wrapper = new THREE.Group();
        wrapper.add(gltfScene);

        const box = new THREE.Box3().setFromObject(gltfScene);
        const size = new THREE.Vector3();
        box.getSize(size);
        const horizMax = Math.max(size.x, size.z) || 1;
        gltfScene.scale.setScalar(7.0 / horizMax);
        box.setFromObject(gltfScene);
        const center = new THREE.Vector3();
        box.getCenter(center);
        gltfScene.position.set(-center.x, -box.min.y + 0.02, -center.z);

        const aniso = maxAnisotropy || 2;
        gltfScene.traverse(obj => {
            if (obj.isMesh) {
                obj.castShadow = true;
                obj.receiveShadow = true;
                obj.userData.isTank = true;
                const orig = obj.material;
                if (orig && orig.map) {
                    orig.map.anisotropy = aniso;
                    obj.material = new THREE.MeshLambertMaterial({ map: orig.map, color: 0xffffff });
                }
            }
            if (!this.rigTurret && obj.name && /turret|tower|bashnya|turm/i.test(obj.name)) {
                this.rigTurret = obj;
            }
        });

        this.customWrapper = wrapper;
        this.rigRoot.add(wrapper);
        this.fallbackRoot.visible = false;
        this.rigRoot.visible = true;
        this.riggedReady = true;
        this.shadowDirty = true;
        return true; // show adjust row
    }

    rotateCustomGLB(deltaRad) {
        if (!this.customWrapper) return;
        this.customRotY += deltaRad;
        this.customWrapper.rotation.y = this.customRotY;
        this.shadowDirty = true;
    }

    scaleCustomGLB(factor) {
        if (!this.customWrapper) return;
        this.customScale = Math.max(0.45, Math.min(2.2, this.customScale * factor));
        this.customWrapper.scale.setScalar(this.customScale);
        this.shadowDirty = true;
    }

    setCustomGLBTransform(rotRad, scaleVal) {
        if (!this.customWrapper) return;
        this.customRotY = rotRad || 0;
        this.customScale = Math.max(0.45, Math.min(2.2, scaleVal || 1.0));
        this.customWrapper.rotation.y = this.customRotY;
        this.customWrapper.scale.setScalar(this.customScale);
        this.shadowDirty = true;
    }

    static normalizeAngle(a) {
        while (a > Math.PI) a -= Math.PI * 2;
        while (a < -Math.PI) a += Math.PI * 2;
        return a;
    }

    // === تخطيط المسار المبكر حول العوائق ===
    planPathTo(tx, tz, building) {
        const obstacles = [];
        if (building) {
            obstacles.push({ x: building.x, z: building.z, r: building.collisionRadius + 2.0 });
        }

        for (let obs of obstacles) {
            const dx = tx - obs.x, dz = tz - obs.z;
            const d = Math.hypot(dx, dz);
            if (d < obs.r) {
                const ang = d > 0.01 ? Math.atan2(dx, dz) : Math.atan2(this.x - obs.x, this.z - obs.z);
                tx = obs.x + Math.sin(ang) * obs.r;
                tz = obs.z + Math.cos(ang) * obs.r;
            }
        }
        tx = Math.max(-24, Math.min(24, tx));
        tz = Math.max(-24, Math.min(24, tz));

        const sx = this.x, sz = this.z;

        const segmentHitsObstacle = (ax, az, bx, bz, obs, pad) => {
            const vx = bx - ax, vz = bz - az;
            const l2 = vx * vx + vz * vz;
            if (l2 < 1e-6) return false;
            const u = Math.max(0, Math.min(1, ((obs.x - ax) * vx + (obs.z - az) * vz) / l2));
            const px = ax + u * vx, pz = az + u * vz;
            return Math.hypot(px - obs.x, pz - obs.z) < (obs.r + pad);
        };

        let blocking = null;
        let minObsDist = 1e9;
        for (let obs of obstacles) {
            if (segmentHitsObstacle(sx, sz, tx, tz, obs, 0.55)) {
                const dObs = Math.hypot(obs.x - sx, obs.z - sz);
                if (dObs < minObsDist) {
                    minObsDist = dObs;
                    blocking = obs;
                }
            }
        }

        if (!blocking) {
            return [{ x: tx, z: tz }];
        }

        const ox = blocking.x, oz = blocking.z;
        const clearR = blocking.r + 1.45;
        const dx = tx - sx, dz = tz - sz;
        const dlen = Math.hypot(dx, dz) || 1.0;
        const ux = dx / dlen, uz = dz / dlen;
        const px = -uz, pz = ux;

        let bestRoute = null;
        let bestScore = 1e9;

        for (let side of [-1, 1]) {
            const mx = ox + px * side * clearR;
            const mz = oz + pz * side * clearR;
            const wp1x = ox + (px * side * 0.86 - ux * 0.52) * clearR;
            const wp1z = oz + (pz * side * 0.86 - uz * 0.52) * clearR;
            const wp2x = ox + (px * side * 0.86 + ux * 0.52) * clearR;
            const wp2z = oz + (pz * side * 0.86 + uz * 0.52) * clearR;

            const route = [];
            if ((wp1x - sx) * ux + (wp1z - sz) * uz > 0.7) {
                route.push({ x: Math.max(-23.5, Math.min(23.5, wp1x)), z: Math.max(-23.5, Math.min(23.5, wp1z)) });
            }
            if ((wp2x - sx) * ux + (wp2z - sz) * uz > 0.7 && (tx - wp2x) * ux + (tz - wp2z) * uz > 0.7) {
                route.push({ x: Math.max(-23.5, Math.min(23.5, wp2x)), z: Math.max(-23.5, Math.min(23.5, wp2z)) });
            }
            if (route.length === 0) {
                route.push({ x: Math.max(-23.5, Math.min(23.5, mx)), z: Math.max(-23.5, Math.min(23.5, mz)) });
            }
            route.push({ x: tx, z: tz });

            let totalLen = 0;
            let prevX = sx, prevZ = sz;
            let borderPen = 0;
            for (let pt of route) {
                totalLen += Math.hypot(pt.x - prevX, pt.z - prevZ);
                if (Math.abs(pt.x) > 22.5 || Math.abs(pt.z) > 22.5) borderPen += 10;
                prevX = pt.x; prevZ = pt.z;
            }
            const firstAng = Math.atan2(route[0].x - sx, route[0].z - sz);
            const turnCost = Math.abs(DesertTank.normalizeAngle(firstAng - this.heading)) * 1.4;
            const score = totalLen + turnCost + borderPen;

            if (score < bestScore) {
                bestScore = score;
                bestRoute = route;
            }
        }
        return bestRoute;
    }

    setMoveTarget(tx, tz, building, isAutoApproach) {
        if (!isAutoApproach) {
            this.movingToRange = false;
        }

        const route = this.planPathTo(tx, tz, building);
        this.waypoints = route;
        this.hasMoveTarget = route.length > 0;

        const finalPt = route[route.length - 1];
        const dx = finalPt.x - this.x;
        const dz = finalPt.z - this.z;
        const dist = Math.hypot(dx, dz);

        // شرط الرجوع للخلف: مسار مباشر بدون عوائق + مسافة <= 11.5م + ضمن ±60° خلف الدبابة
        if (route.length === 1 && dist <= this.reverseMaxDist && dist > 0.35) {
            const angToTarget = Math.atan2(dx, dz);
            const diffFront = Math.abs(DesertTank.normalizeAngle(angToTarget - this.heading));
            this.isReversing = diffFront > Math.PI * 0.67;
        } else {
            this.isReversing = false;
        }

        if (Math.abs(this.speed) < 0.65 && dist > 0.5) {
            this.exhaustBoost = 1.65;
            this.pitchVel += this.isReversing ? 0.34 : -0.48;
        }

        return { x: finalPt.x, z: finalPt.z, isReverse: this.isReversing, waypoints: route };
    }

    commandAttack(building, onHit, effects) {
        if (!building || building.state === 2) return;
        this.attackOrder = { building, onHit };

        const targetPos = building.getTargetWorldPosition();
        const dist = Math.hypot(targetPos.x - this.x, targetPos.z - this.z);
        this.desiredTurretAngle = Math.atan2(targetPos.x - this.x, targetPos.z - this.z);

        if (dist > this.fireRange) {
            this.approachTargetToRange(building, effects);
        } else {
            this.movingToRange = false;
        }
    }

    approachTargetToRange(building, effects) {
        const targetPos = building.getTargetWorldPosition();
        const dist = Math.hypot(targetPos.x - this.x, targetPos.z - this.z) || 1;
        const dirX = (this.x - targetPos.x) / dist;
        const dirZ = (this.z - targetPos.z) / dist;
        const stopDist = Math.max(building.collisionRadius + 2.6, this.fireRange - 1.1);
        const destX = targetPos.x + dirX * stopDist;
        const destZ = targetPos.z + dirZ * stopDist;

        this.movingToRange = true;
        const res = this.setMoveTarget(destX, destZ, building, true);
        if (effects) {
            effects.showTargetMarker(res.x, res.z, this.getGroundHeight(res.x, res.z), false);
            effects.updatePathLine(this.buildVisualPathPoints(), false);
        }
    }

    // منحنى Catmull-Rom ناعم لخط المسار المخطط على الأرض
    buildVisualPathPoints() {
        const ctrl = [{ x: this.x, z: this.z }, ...this.waypoints];
        if (ctrl.length <= 2) {
            return ctrl.map(p => ({ x: p.x, y: this.getGroundHeight(p.x, p.z), z: p.z }));
        }
        const out = [];
        const segs = 6;
        for (let i = 0; i < ctrl.length - 1; i++) {
            const p0 = ctrl[Math.max(0, i - 1)];
            const p1 = ctrl[i];
            const p2 = ctrl[i + 1];
            const p3 = ctrl[Math.min(ctrl.length - 1, i + 2)];
            for (let s = 0; s < segs; s++) {
                const t = s / segs, t2 = t * t, t3 = t2 * t;
                const x = 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
                const z = 0.5 * ((2 * p1.z) + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3);
                out.push({ x, y: this.getGroundHeight(x, z), z });
            }
        }
        const last = ctrl[ctrl.length - 1];
        out.push({ x: last.x, y: this.getGroundHeight(last.x, last.z), z: last.z });
        return out;
    }

    executeFire(effects, building, onHit) {
        if (this.fireCooldown > 0) return false;
        this.fireCooldown = 1.15;
        this.recoil = 0.50;
        this.combatSlowTimer = 1.45;

        const relTurret = DesertTank.normalizeAngle(this.turretWorldAngle - this.heading);
        this.pitchVel -= Math.cos(relTurret) * 0.88;
        this.rollVel  += Math.sin(relTurret) * 0.78;

        this.group.updateMatrixWorld(true);
        const muzzleWorld = new THREE.Vector3();
        if (this.rigMuzzle) {
            this.rigMuzzle.getWorldPosition(muzzleWorld);
        } else if (!this.riggedReady && this.fallbackMuzzle) {
            this.fallbackMuzzle.getWorldPosition(muzzleWorld);
        } else {
            muzzleWorld.set(
                this.x + Math.sin(this.turretWorldAngle) * 4.2,
                this.getGroundHeight(this.x, this.z) + 1.2,
                this.z + Math.cos(this.turretWorldAngle) * 4.2
            );
        }

        const baseTarget = building.getTargetWorldPosition();
        const aimPoint = baseTarget.clone();
        const absSpd = Math.abs(this.speed);
        let damageToDeal = 25;
        let isSandMiss = false;

        if (absSpd > 0.45) {
            const spdRatio = Math.min(1.0, absSpd / this.maxForwardSpeed);
            const maxSpread = 0.65 + spdRatio * 2.45;
            const randAng = Math.random() * Math.PI * 2;
            const randRad = (0.35 + Math.random() * 0.65) * maxSpread;
            aimPoint.x += Math.cos(randAng) * randRad;
            aimPoint.z += Math.sin(randAng) * randRad;
            aimPoint.y = Math.max(this.getGroundHeight(aimPoint.x, aimPoint.z) + 0.15, baseTarget.y + (Math.random() - 0.5) * 1.1);

            const missDist = Math.hypot(aimPoint.x - building.x, aimPoint.z - building.z);
            if (missDist <= 2.65) {
                damageToDeal = 25;
            } else if (missDist <= 3.75) {
                damageToDeal = 12;
            } else {
                damageToDeal = 0;
                isSandMiss = true;
                aimPoint.y = this.getGroundHeight(aimPoint.x, aimPoint.z) + 0.15;
            }
        }

        effects.fireShell(muzzleWorld, aimPoint, () => {
            if (damageToDeal > 0 && building.state < 2) {
                building.takeDamage(damageToDeal);
                if (onHit) onHit();
            }
        }, isSandMiss);

        return true;
    }

    update(dt, building, effects) {
        if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);
        if (this.combatSlowTimer > 0) this.combatSlowTimer = Math.max(0, this.combatSlowTimer - dt);
        if (this.exhaustBoost > 0) this.exhaustBoost = Math.max(0, this.exhaustBoost - dt);

        // ارتداد السبطانة على طول محورها المائل
        if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - dt * 1.5);
        if (this.rigBarrel) {
            this.rigBarrel.position.z = this.rigBarrelBaseZ - this.recoil * Math.cos(this.barrelPitch);
            this.rigBarrel.position.y = this.rigBarrelBaseY + this.recoil * Math.sin(this.barrelPitch);
        }

        // إلغاء الهجوم إذا دُمّر المبنى
        if (this.attackOrder && this.attackOrder.building.state === 2) {
            this.attackOrder = null;
            if (this.movingToRange) {
                this.movingToRange = false;
                this.waypoints = [];
                this.hasMoveTarget = false;
                if (effects) effects.hideTargetMarker();
            }
        }

        // التوقف التلقائي عند الدخول في النطاق أثناء التقدم الآلي
        if (this.attackOrder && this.movingToRange) {
            const bPos = this.attackOrder.building.getTargetWorldPosition();
            if (Math.hypot(bPos.x - this.x, bPos.z - this.z) <= this.fireRange - 0.25) {
                this.movingToRange = false;
                this.waypoints = [];
                this.hasMoveTarget = false;
                if (effects) effects.hideTargetMarker();
            }
        }

        // === الحركة بفيزياء سرعة موقّعة متصلة (Signed Velocity) ===
        let leftLinearSpeed = 0;
        let rightLinearSpeed = 0;
        this.prevSpeed = this.speed;

        const isCombatMoving = !!(this.attackOrder || this.combatSlowTimer > 0);
        const speedMult = isCombatMoving ? 0.74 : 1.0;

        if (this.hasMoveTarget && this.waypoints.length > 0) {
            while (this.waypoints.length > 1) {
                const wp = this.waypoints[0];
                if (Math.hypot(wp.x - this.x, wp.z - this.z) < 2.35) {
                    this.waypoints.shift();
                } else {
                    break;
                }
            }

            const curWp = this.waypoints[0];
            const isFinalWp = this.waypoints.length === 1;
            const dx = curWp.x - this.x;
            const dz = curWp.z - this.z;
            const dist = Math.hypot(dx, dz);

            if (isFinalWp && dist <= 0.30) {
                if (Math.abs(this.speed) > 0.9) {
                    this.pitchVel += Math.sign(this.speed) * 0.32;
                }
                this.speed = 0;
                this.waypoints = [];
                this.hasMoveTarget = false;
                this.isReversing = false;
                this.moveState = 'وصلت للهدف';
                if (effects) effects.hideTargetMarker();
            } else {
                const angToWp = Math.atan2(dx, dz);
                let steerStep = 0;
                let isPivoting = false;
                let desiredAngVel = 0;

                if (this.isReversing) {
                    // إذا كانت الدبابة لا تزال تسير للأمام: اكبح أولاً بسلاسة حتى الصفر قبل الرجوع!
                    if (this.speed > 0.08) {
                        this.speed = Math.max(0, this.speed - 6.8 * dt);
                        desiredAngVel = 0;
                        this.moveState = 'كبح للرجوع';
                    } else {
                        const desiredHeadingForReverse = DesertTank.normalizeAngle(angToWp + Math.PI);
                        const angleDiff = DesertTank.normalizeAngle(desiredHeadingForReverse - this.heading);
                        const absAngle = Math.abs(angleDiff);

                        const maxRevTurn = this.turnRate * 0.88;
                        desiredAngVel = Math.sign(angleDiff) * Math.min(maxRevTurn, absAngle * 3.8);
                        this.angularVel += (desiredAngVel - this.angularVel) * Math.min(1, dt * 7.5);
                        steerStep = Math.sign(angleDiff) * Math.min(absAngle, Math.abs(this.angularVel) * dt);
                        this.heading = DesertTank.normalizeAngle(this.heading + steerStep);

                        const maxRev = this.maxReverseSpeed * speedMult;
                        const turnSlow = Math.max(0.45, 1.0 - absAngle * 0.65);
                        const slowdownDist = 2.6;
                        const approachFactor = dist < slowdownDist ? Math.max(0.22, dist / slowdownDist) : 1.0;
                        const desiredRevSpd = -(maxRev * turnSlow * approachFactor);

                        if (this.speed > desiredRevSpd) {
                            this.speed = Math.max(desiredRevSpd, this.speed - 2.2 * dt);
                        } else {
                            this.speed = Math.min(desiredRevSpd, this.speed + 4.6 * dt);
                        }
                        this.moveState = isCombatMoving ? 'رجوع + اشتباك' : 'ترجع للخلف';
                    }
                } else {
                    // إذا كانت الدبابة لا تزال ترجع للخلف: اكبح أولاً بسلاسة حتى الصفر قبل الإقلاع للأمام!
                    if (this.speed < -0.08) {
                        this.speed = Math.min(0, this.speed + 6.8 * dt);
                        desiredAngVel = 0;
                        this.moveState = 'كبح للإقلاع';
                    } else {
                        const angleDiff = DesertTank.normalizeAngle(angToWp - this.heading);
                        const absAngle = Math.abs(angleDiff);

                        if (absAngle > 0.72) {
                            // استدارة محورية واقعية بالجنازير المتعاكسة (Pivot Turn) مع تسارع زاوي ثقيل
                            isPivoting = true;
                            this.speed = Math.max(0, this.speed - 5.4 * dt);
                            desiredAngVel = Math.sign(angleDiff) * Math.min(this.turnRate, absAngle * 3.2);
                            this.angularVel += (desiredAngVel - this.angularVel) * Math.min(1, dt * 6.5);

                            const step = Math.sign(angleDiff) * Math.min(absAngle, Math.abs(this.angularVel) * dt);
                            this.heading = DesertTank.normalizeAngle(this.heading + step);

                            const pivotVel = (step / Math.max(0.001, dt)) * 1.18;
                            leftLinearSpeed = -pivotVel;
                            rightLinearSpeed = pivotVel;
                            this.moveState = this.movingToRange ? 'تتجه لنطاق الرمي' : 'استدارة محورية';

                            // إثارة غبار خفيف تحت الجنازير أثناء الاستدارة المحورية
                            this.pivotDustTimer -= dt;
                            if (this.pivotDustTimer <= 0 && Math.abs(this.angularVel) > 0.55 && effects) {
                                this.pivotDustTimer = 0.22;
                                const sideSign = Math.random() > 0.5 ? 1 : -1;
                                const ch = Math.cos(this.heading), sh = Math.sin(this.heading);
                                const gx = this.x + ch * 1.15 * sideSign;
                                const gz = this.z - sh * 1.15 * sideSign;
                                effects.spawnDust(gx, gz, this.getGroundHeight(gx, gz));
                            }
                        } else {
                            // انعطاف قوسي ناعم أثناء الحركة مع تفاضل سرعة الجنزيرين
                            const maxArcTurn = this.turnRate * 1.05;
                            desiredAngVel = Math.sign(angleDiff) * Math.min(maxArcTurn, absAngle * 4.2);
                            this.angularVel += (desiredAngVel - this.angularVel) * Math.min(1, dt * 7.5);

                            steerStep = Math.sign(angleDiff) * Math.min(absAngle, Math.abs(this.angularVel) * dt);
                            this.heading = DesertTank.normalizeAngle(this.heading + steerStep);

                            const maxFwd = this.maxForwardSpeed * speedMult;
                            const turnSlow = Math.max(0.60, 1.0 - absAngle * 0.48);
                            const finalWp = this.waypoints[this.waypoints.length - 1];
                            const distToEnd = isFinalWp ? dist : Math.hypot(finalWp.x - this.x, finalWp.z - this.z);
                            const slowdownDist = 3.8;
                            const approachFactor = distToEnd < slowdownDist ? Math.max(0.18, distToEnd / slowdownDist) : 1.0;
                            const desiredSpeed = maxFwd * turnSlow * approachFactor;

                            if (this.speed < desiredSpeed) {
                                this.speed = Math.min(desiredSpeed, this.speed + 2.55 * dt);
                            } else {
                                this.speed = Math.max(desiredSpeed, this.speed - 4.8 * dt);
                            }

                            if (this.movingToRange) this.moveState = 'خارج النطاق — تتقدم';
                            else if (isCombatMoving) this.moveState = 'رمي أثناء الحركة';
                            else this.moveState = 'تتحرك';
                        }
                    }

                    // استقرار البرج نحو اتجاه المسار أثناء التفاف الهيكل (إذا لم يكن هناك هدف قصف)
                    if (!this.attackOrder) {
                        this.desiredTurretAngle = angToWp;
                    }
                }

                // تطبيق الإزاحة الفعلية الموحّدة على طول اتجاه الدبابة (موجب للأمام، سالب للخلف)
                if (!isPivoting && Math.abs(this.speed) > 0.001) {
                    let signedMove = this.speed * dt;
                    if (isFinalWp) {
                        const movingToward = (this.isReversing && this.speed < 0) || (!this.isReversing && this.speed > 0);
                        if (movingToward && Math.abs(signedMove) > dist) {
                            signedMove = Math.sign(signedMove) * dist;
                        }
                    }
                    let nextX = this.x + Math.sin(this.heading) * signedMove;
                    let nextZ = this.z + Math.cos(this.heading) * signedMove;

                    if (building) {
                        const bdx = nextX - building.x, bdz = nextZ - building.z;
                        const bd = Math.hypot(bdx, bdz);
                        const minR = building.collisionRadius + 1.65;
                        if (bd < minR && bd > 0.001) {
                            nextX = building.x + (bdx / bd) * minR;
                            nextZ = building.z + (bdz / bd) * minR;
                            if (this.isReversing || (isFinalWp && Math.hypot(curWp.x - nextX, curWp.z - nextZ) < 1.1)) {
                                this.hasMoveTarget = false;
                                this.waypoints = [];
                                this.speed = 0;
                                this.angularVel = 0;
                                if (effects) effects.hideTargetMarker();
                            }
                        }
                    }

                    const moved = Math.hypot(nextX - this.x, nextZ - this.z);
                    this.x = nextX;
                    this.z = nextZ;

                    // تفاضل سرعة الجنزيرين الداخلي والخارجي وفق نصف عرض المسار (1.18م)
                    const steerBias = (steerStep / Math.max(0.001, dt)) * 1.18;
                    leftLinearSpeed = this.speed - steerBias;
                    rightLinearSpeed = this.speed + steerBias;

                    this.distanceSinceTrackMark += moved;
                    if (this.distanceSinceTrackMark >= 0.62) {
                        this.distanceSinceTrackMark = 0;
                        if (effects) effects.spawnTrackPair(this.x, this.z, this.heading, this.getGroundHeight(this.x, this.z));
                    }
                    this.dustTimer -= dt;
                    if (this.dustTimer <= 0 && Math.abs(this.speed) > 1.2) {
                        this.dustTimer = 0.17;
                        if (effects) {
                            const dirSign = Math.sign(this.speed);
                            const gx = this.x - Math.sin(this.heading) * 2.1 * dirSign;
                            const gz = this.z - Math.cos(this.heading) * 2.1 * dirSign;
                            effects.spawnDust(gx, gz, this.getGroundHeight(gx, gz));
                        }
                    }
                }
            }

            if (effects && this.hasMoveTarget) {
                this.pathRefreshTimer -= dt;
                if (this.pathRefreshTimer <= 0) {
                    this.pathRefreshTimer = 0.22;
                    effects.updatePathLine(this.buildVisualPathPoints(), this.isReversing);
                }
            }
        } else {
            this.angularVel *= Math.max(0, 1 - 10.0 * dt);
            if (this.speed > 0) this.speed = Math.max(0, this.speed - 5.2 * dt);
            else if (this.speed < 0) this.speed = Math.min(0, this.speed + 5.2 * dt);
            if (Math.abs(this.speed) < 0.02) {
                this.speed = 0;
                if (this.attackOrder) this.moveState = 'في نطاق الرمي';
                else if (this.moveState !== 'وصلت للهدف') this.moveState = 'ثابتة';
            }
        }

        // === فيزياء ارتداد التعليق والميلان الجانبي أثناء الانعطاف (Pitch & Centrifugal Roll) ===
        const accel = (this.speed - this.prevSpeed) / Math.max(0.005, dt);
        const targetPitchFromAccel = Math.max(-0.045, Math.min(0.045, -accel * 0.011));
        const targetRollFromTurn = Math.max(-0.052, Math.min(0.052, this.speed * this.angularVel * 0.0075));
        const stiffness = 30.0;
        const damping = 5.6;
        this.pitchVel += ((targetPitchFromAccel - this.pitchAngle) * stiffness - this.pitchVel * damping) * dt;
        this.pitchAngle = Math.max(-0.095, Math.min(0.095, this.pitchAngle + this.pitchVel * dt));

        this.rollVel += ((targetRollFromTurn - this.rollAngle) * stiffness - this.rollVel * damping) * dt;
        this.rollAngle = Math.max(-0.085, Math.min(0.085, this.rollAngle + this.rollVel * dt));

        const gy = this.getGroundHeight(this.x, this.z);

        // === دخان عادم المحرك بحساب تحليلي فائق السرعة (بدون updateMatrixWorld!) ===
        const isMovingNow = Math.abs(this.speed) > 0.25 || Math.abs(leftLinearSpeed) > 0.25;
        if (this.wasIdle && isMovingNow) {
            this.exhaustBoost = Math.max(this.exhaustBoost, 1.5);
        }
        this.wasIdle = !isMovingNow;

        if (effects) {
            this.exhaustTimer -= dt;
            if (this.exhaustTimer <= 0) {
                let intensity = 0.18;
                if (this.exhaustBoost > 0) {
                    intensity = 0.72 + (this.exhaustBoost / 1.65) * 0.28;
                    this.exhaustTimer = 0.055;
                } else if (isMovingNow) {
                    intensity = 0.44;
                    this.exhaustTimer = 0.14;
                } else {
                    intensity = 0.18;
                    this.exhaustTimer = 0.44;
                }

                // فتحة العادم الخلفية اليسرى لـ T-90 في الإحداثيات المحلية: (lx=+1.32, ly=+0.74, lz=-1.50)
                const ch = Math.cos(this.heading), sh = Math.sin(this.heading);
                const exX = this.x + 1.32 * ch + (-1.50) * sh;
                const exZ = this.z - 1.32 * sh + (-1.50) * ch;
                const exY = gy + 0.74;
                effects.spawnExhaust(exX, exY, exZ, ch, -sh, intensity);
            }
        }

        // === تحريك الجنزيرين والـ 16 عجلة ===
        if (Math.abs(leftLinearSpeed) > 0.005 || Math.abs(rightLinearSpeed) > 0.005) {
            const dL = leftLinearSpeed * dt;
            const dR = rightLinearSpeed * dt;
            this.distL += dL;
            this.distR += dR;
            this.wheelUniforms.uWheelDistL.value = this.distL;
            this.wheelUniforms.uWheelDistR.value = this.distR;
            if (this.rigTrackTexL) this.rigTrackTexL.offset.y = ((this.distL * 4.3) % 1.0 + 1.0) % 1.0;
            if (this.rigTrackTexR) this.rigTrackTexR.offset.y = ((this.distR * 4.3) % 1.0 + 1.0) % 1.0;
        }

        // === البرج + نطاق الرمي + منع تعليق أمر الهجوم إذا خرجت من النطاق ===
        if (this.attackOrder) {
            const bld = this.attackOrder.building;
            const bPos = bld.getTargetWorldPosition();
            const dTarget = Math.hypot(bPos.x - this.x, bPos.z - this.z);
            this.desiredTurretAngle = Math.atan2(bPos.x - this.x, bPos.z - this.z);

            if (dTarget > this.fireRange && !this.hasMoveTarget) {
                // إذا توقفت خارج النطاق لسبب ما، تتقدم تلقائياً للدخول في النطاق
                this.approachTargetToRange(bld, effects);
            } else if (dTarget <= this.fireRange) {
                const tDiffAtk = DesertTank.normalizeAngle(this.desiredTurretAngle - this.turretWorldAngle);
                if (Math.abs(tDiffAtk) < 0.06 && this.fireCooldown <= 0) {
                    const cb = this.attackOrder.onHit;
                    this.executeFire(effects, bld, cb);
                    this.attackOrder = null;
                }
            }
        }

        const tDiff = DesertTank.normalizeAngle(this.desiredTurretAngle - this.turretWorldAngle);
        const tStep = Math.sign(tDiff) * Math.min(Math.abs(tDiff), 2.4 * dt);
        this.turretWorldAngle = DesertTank.normalizeAngle(this.turretWorldAngle + tStep);

        const relTurret = DesertTank.normalizeAngle(this.turretWorldAngle - this.heading);

        // رفع السبطانة تلقائياً فوق حوض المحرك الخلفي
        const desiredBarrelPitch = Math.abs(relTurret) > 2.25 ? -0.09 : 0;
        this.barrelPitch += (desiredBarrelPitch - this.barrelPitch) * Math.min(1, dt * 6.0);
        if (this.rigBarrel) {
            this.rigBarrel.rotation.x = this.barrelPitch;
        }

        if (Math.abs(leftLinearSpeed) > 0.05 || Math.abs(rightLinearSpeed) > 0.05 ||
            Math.abs(tStep) > 0.004 || this.recoil > 0.01) {
            this.shadowDirty = true;
        }

        this.group.position.set(this.x, gy, this.z);
        this.group.rotation.y = this.heading;
        this.rigRoot.rotation.x = this.pitchAngle;
        this.rigRoot.rotation.z = this.rollAngle;
        this.fallbackRoot.rotation.x = this.pitchAngle;
        this.fallbackRoot.rotation.z = this.rollAngle;

        if (this.rigTurret) this.rigTurret.rotation.y = relTurret;
        if (this.fallbackTurret) this.fallbackTurret.rotation.y = relTurret;

        const showRings = this.isSelected && this.showSelectionRing;
        this.selectionRing.visible = showRings;
        this.rangeRing.visible = showRings;
        if (showRings) {
            this.updateRangeRingGeometry();
            if (building && building.state < 2) {
                const inRng = Math.hypot(building.x - this.x, building.z - this.z) <= this.fireRange;
                this.rangeRingMat.color.setHex(inRng ? 0x8ad868 : 0xebb05a);
            }
        }
    }

    reset() {
        this.x = this.startX;
        this.z = this.startZ;
        this.heading = 2.12;
        this.turretWorldAngle = 2.12;
        this.desiredTurretAngle = 2.12;
        this.waypoints = [];
        this.hasMoveTarget = false;
        this.isReversing = false;
        this.movingToRange = false;
        this.attackOrder = null;
        this.speed = 0;
        this.prevSpeed = 0;
        this.angularVel = 0;
        this.pivotDustTimer = 0;
        this.recoil = 0;
        this.fireCooldown = 0;
        this.combatSlowTimer = 0;
        this.pitchAngle = 0; this.pitchVel = 0;
        this.rollAngle = 0;  this.rollVel = 0;
        this.barrelPitch = 0;
        this.exhaustBoost = 0;
        this.exhaustTimer = 0;
        this.wasIdle = true;
        this.isSelected = true;
        this.moveState = 'ثابتة';
        this.shadowDirty = true;
        this.group.position.set(this.x, this.getGroundHeight(this.x, this.z), this.z);
        this.group.rotation.y = this.heading;
        this.rigRoot.rotation.set(0, 0, 0);
        this.fallbackRoot.rotation.set(0, 0, 0);
        if (this.rigTurret) this.rigTurret.rotation.y = 0;
        if (this.rigBarrel) {
            this.rigBarrel.position.y = this.rigBarrelBaseY;
            this.rigBarrel.position.z = this.rigBarrelBaseZ;
            this.rigBarrel.rotation.x = 0;
        }
        this.lastRangeRingX = 1e9;
        this.updateRangeRingGeometry();
    }

    /**
     * ترقية خامة جسم T-90 إلى WebP مضغوطة (1024×1024 — ربع استهلاك VRAM)
     * مع خريطة نتوءات Normal Map ثلاثية الأبعاد (512×512) لبروز الدروع والبراغي!
     */
    upgradeBodyTextureToHD(diffuseUrl, normalUrl, maxAnisotropy) {
        if (!this.isDefaultT90 || !this.rigBodyMaterials || this.rigBodyMaterials.length === 0) {
            return Promise.resolve(false);
        }
        const loader = new THREE.TextureLoader();
        const loadTex = (url, isColor) => new Promise((res) => {
            if (!url) { res(null); return; }
            loader.load(
                url,
                (tex) => {
                    tex.flipY = false;
                    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
                    tex.wrapS = THREE.RepeatWrapping;
                    tex.wrapT = THREE.RepeatWrapping;
                    tex.anisotropy = maxAnisotropy || 1;
                    tex.needsUpdate = true;
                    res(tex);
                },
                undefined,
                () => res(null)
            );
        });

        return Promise.all([
            loadTex(diffuseUrl, true),
            loadTex(normalUrl, false)
        ]).then(([hdTex, normTex]) => {
            if (!hdTex && !normTex) return false;
            const oldSet = new Set();
            this.rigBodyMaterials.forEach(mat => {
                if (hdTex) {
                    if (mat.map && mat.map !== hdTex) oldSet.add(mat.map);
                    mat.map = hdTex;
                }
                if (normTex && mat.isMeshPhongMaterial) {
                    if (mat.normalMap && mat.normalMap !== normTex) oldSet.add(mat.normalMap);
                    mat.normalMap = normTex;
                    mat.normalScale.set(0.55, 0.55);
                }
                mat.needsUpdate = true;
            });
            oldSet.forEach(t => t.dispose());
            return true;
        });
    }
};