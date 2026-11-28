/**
 * نظام الكاميرا والتحكم باللمس المدقّق (v11):
 * - فحص النقر على مجسم الدبابة الفعلي فقط (tank.getRaycastTarget) لتجنب التداخل مع دائرة النطاق والظل
 * - فصل pointercancel عن pointerup حتى لا تؤدي إيماءات النظام لتحريك الدبابة بالخطأ
 */
window.RTSControls = class RTSControls {
    constructor(canvas, camera, sceneObjects) {
        this.canvas = canvas;
        this.camera = camera;
        this.sceneObjects = sceneObjects;

        this.raycaster = new THREE.Raycaster();
        this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
        this.ndc = new THREE.Vector2();

        this.target = new THREE.Vector3(1.1, 1.35, -0.8);
        this.distance = 16.5;
        this.azimuth = 0.08;
        this.polar = 1.29;

        this.minDist = 7.5;
        this.maxDist = 38;
        this.minPolar = 0.55;
        this.maxPolar = 1.38;

        this.pointers = new Map();
        this.tapStart = null;
        this.isDragging = false;
        this.prevPinchDist = 0;
        this.prevPinchAngle = 0;
        this.rightMouseDown = false;

        this.bindEvents();
        this.updateCamera();
    }

    bindEvents() {
        const el = this.canvas;

        el.addEventListener('pointerdown', (e) => {
            try { el.setPointerCapture(e.pointerId); } catch (_) {}
            this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (e.button === 2) this.rightMouseDown = true;

            if (this.pointers.size === 1) {
                this.tapStart = { x: e.clientX, y: e.clientY, time: performance.now(), button: e.button };
                this.isDragging = false;
            } else if (this.pointers.size === 2) {
                this.tapStart = null;
                this.isDragging = true;
                const pts = Array.from(this.pointers.values());
                this.prevPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
                this.prevPinchAngle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
            }
        });

        el.addEventListener('pointermove', (e) => {
            const prev = this.pointers.get(e.pointerId);
            if (!prev) return;
            const dx = e.clientX - prev.x;
            const dy = e.clientY - prev.y;
            this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

            if (this.pointers.size === 1) {
                if (this.tapStart) {
                    const totalMoved = Math.hypot(e.clientX - this.tapStart.x, e.clientY - this.tapStart.y);
                    if (totalMoved > 10) this.isDragging = true;
                }
                if (this.isDragging) {
                    if (this.rightMouseDown) {
                        this.azimuth -= dx * 0.006;
                        this.polar = Math.max(this.minPolar, Math.min(this.maxPolar, this.polar - dy * 0.005));
                    } else {
                        this.panByPixels(dx, dy);
                    }
                    this.updateCamera();
                }
            } else if (this.pointers.size === 2) {
                const pts = Array.from(this.pointers.values());
                const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
                const ang = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);

                if (this.prevPinchDist > 0) {
                    const zoomDelta = (this.prevPinchDist - dist) * 0.055;
                    this.distance = Math.max(this.minDist, Math.min(this.maxDist, this.distance + zoomDelta));
                }
                let angDelta = ang - this.prevPinchAngle;
                while (angDelta > Math.PI) angDelta -= Math.PI * 2;
                while (angDelta < -Math.PI) angDelta += Math.PI * 2;
                this.azimuth -= angDelta * 0.75;

                this.prevPinchDist = dist;
                this.prevPinchAngle = ang;
                this.updateCamera();
            }
        });

        const releasePointer = (e, isCancelled) => {
            if (e.button === 2) this.rightMouseDown = false;
            const wasSingleTap = !isCancelled && this.pointers.size === 1 && this.tapStart && !this.isDragging && this.tapStart.button === 0;
            const tapPos = wasSingleTap ? { x: e.clientX, y: e.clientY } : null;

            this.pointers.delete(e.pointerId);
            if (this.pointers.size < 2) this.prevPinchDist = 0;
            if (this.pointers.size === 0) {
                this.tapStart = null;
                this.isDragging = false;
            }
            if (tapPos) this.handleTap(tapPos.x, tapPos.y);
        };

        el.addEventListener('pointerup', (e) => releasePointer(e, false));
        el.addEventListener('pointercancel', (e) => releasePointer(e, true));
        el.addEventListener('contextmenu', (e) => e.preventDefault());

        el.addEventListener('wheel', (e) => {
            e.preventDefault();
            this.distance = Math.max(this.minDist, Math.min(this.maxDist, this.distance + e.deltaY * 0.015));
            this.updateCamera();
        }, { passive: false });
    }

    panByPixels(dx, dy) {
        const panScale = this.distance * 0.00145;
        const forward = new THREE.Vector3(-Math.sin(this.azimuth), 0, -Math.cos(this.azimuth));
        const right = new THREE.Vector3(Math.cos(this.azimuth), 0, -Math.sin(this.azimuth));
        this.target.addScaledVector(right, -dx * panScale);
        this.target.addScaledVector(forward, dy * panScale);
        this.target.x = Math.max(-22, Math.min(22, this.target.x));
        this.target.z = Math.max(-22, Math.min(22, this.target.z));
    }

    handleTap(clientX, clientY) {
        const rect = this.canvas.getBoundingClientRect();
        this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

        this.raycaster.setFromCamera(this.ndc, this.camera);
        const { environment, tank, building, effects, onBuildingDamaged } = this.sceneObjects;

        // 1. النقر على مجسم الدبابة الفعلي فقط (وليس دائرة النطاق أو الظل!)
        if (this.raycaster.intersectObject(tank.getRaycastTarget(), true).length > 0) {
            tank.isSelected = !tank.isSelected;
            return;
        }

        // 2. النقر على المبنى للقصف
        if (building.state < 2 && this.raycaster.intersectObject(building.group, true).length > 0) {
            tank.isSelected = true;
            tank.commandAttack(building, () => {
                if (onBuildingDamaged) onBuildingDamaged();
            }, effects);
            return;
        }

        // 3. تقاطع دقيق مع سطح الأرض
        const groundHits = this.raycaster.intersectObject(environment.groundMesh, false);
        let hitPoint = null;
        if (groundHits.length > 0) {
            hitPoint = groundHits[0].point;
        } else {
            const p = new THREE.Vector3();
            if (this.raycaster.ray.intersectPlane(this.groundPlane, p) && p.distanceTo(this.camera.position) < 95) {
                hitPoint = p;
            }
        }

        if (hitPoint) {
            if (!tank.isSelected) tank.isSelected = true;
            const res = tank.setMoveTarget(hitPoint.x, hitPoint.z, building, false);
            const gy = environment.getHeight(res.x, res.z);
            effects.showTargetMarker(res.x, res.z, gy, res.isReverse);
            effects.updatePathLine(tank.buildVisualPathPoints(), res.isReverse);
        }
    }

    focusOn(x, z) {
        this.target.set(x, 1.35, z);
        this.updateCamera();
    }

    resetView() {
        this.target.set(1.1, 1.35, -0.8);
        this.distance = 16.5;
        this.azimuth = 0.08;
        this.polar = 1.29;
        this.updateCamera();
    }

    updateCamera() {
        const sinP = Math.sin(this.polar);
        const cosP = Math.cos(this.polar);
        const x = this.target.x + this.distance * sinP * Math.sin(this.azimuth);
        const y = this.target.y + this.distance * cosP;
        const z = this.target.z + this.distance * sinP * Math.cos(this.azimuth);
        this.camera.position.set(x, Math.max(1.8, y), z);
        this.camera.lookAt(this.target);
    }
};
