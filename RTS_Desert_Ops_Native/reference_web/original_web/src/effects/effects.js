/**
 * نظام المؤثرات البصرية (v11 — 1 Draw Call لجميع الجزيئات + عادم الديزل + خط المسار المخطط)
 */
window.EffectsManager = class EffectsManager {
    constructor(scene) {
        this.scene = scene;
        this.enabled = true;

        const particleTex = AssetCache.getOrCreate('softParticle', () => ProceduralTextures.createSoftParticleTexture());

        // 1. مجمع القذائف
        this.shells = [];
        const shellGeo = new THREE.SphereGeometry(0.1, 6, 6);
        shellGeo.scale(0.8, 0.8, 2.8);
        const shellMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
        for (let i = 0; i < 6; i++) {
            const mesh = new THREE.Mesh(shellGeo, shellMat);
            mesh.visible = false;
            scene.add(mesh);
            this.shells.push({
                mesh, active: false,
                pos: new THREE.Vector3(), vel: new THREE.Vector3(), target: new THREE.Vector3(),
                life: 0, distLeft: 0, onHit: null, isSandMiss: false
            });
        }

        // 2. مجمع الجزيئات الموحّد (112 جزيء = 1 Draw Call واحد فقط!)
        this.maxParticles = 112;
        this.particles = [];
        this.pPositions = new Float32Array(this.maxParticles * 3);
        this.pColors = new Float32Array(this.maxParticles * 3);
        this.pSizes = new Float32Array(this.maxParticles);
        this.pAlphas = new Float32Array(this.maxParticles);

        for (let i = 0; i < this.maxParticles; i++) {
            this.particles.push({
                active: false,
                x: 0, y: -999, z: 0,
                vx: 0, vy: 0, vz: 0,
                r: 1, g: 1, b: 1,
                age: 0, maxAge: 1,
                startScale: 0.5, endScale: 2.0, startOpacity: 0.6
            });
            this.pPositions[i * 3 + 1] = -999;
            this.pSizes[i] = 0;
            this.pAlphas[i] = 0;
        }

        const pGeo = new THREE.BufferGeometry();
        pGeo.setAttribute('position', new THREE.BufferAttribute(this.pPositions, 3));
        pGeo.setAttribute('aColor', new THREE.BufferAttribute(this.pColors, 3));
        pGeo.setAttribute('aSize', new THREE.BufferAttribute(this.pSizes, 1));
        pGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.pAlphas, 1));

        this.particleMat = new THREE.ShaderMaterial({
            uniforms: {
                uMap: { value: particleTex },
                uPixelScale: { value: 420.0 }
            },
            vertexShader: `
                attribute vec3 aColor;
                attribute float aSize;
                attribute float aAlpha;
                uniform float uPixelScale;
                varying vec3 vColor;
                varying float vAlpha;
                void main() {
                    vColor = aColor;
                    vAlpha = aAlpha;
                    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
                    gl_PointSize = clamp(aSize * (uPixelScale / max(1.0, -mvPosition.z)), 0.0, 200.0);
                    gl_Position = projectionMatrix * mvPosition;
                }
            `,
            fragmentShader: `
                uniform sampler2D uMap;
                varying vec3 vColor;
                varying float vAlpha;
                void main() {
                    if (vAlpha <= 0.01) discard;
                    vec4 tex = texture2D(uMap, gl_PointCoord);
                    float a = tex.a * vAlpha;
                    if (a <= 0.01) discard;
                    gl_FragColor = vec4(vColor * tex.rgb, a);
                }
            `,
            transparent: true,
            depthWrite: false
        });

        this.particlePoints = new THREE.Points(pGeo, this.particleMat);
        this.particlePoints.frustumCulled = false;
        this.particlePoints.visible = false;
        scene.add(this.particlePoints);
        this._tmpCol = new THREE.Color();

        // 3. آثار الجنازير عبر InstancedMesh واحد
        this.maxTrackMarks = 120;
        this.trackMarkCursor = 0;
        this.activeTrackCount = 0;
        const markGeo = new THREE.PlaneGeometry(0.44, 0.64);
        markGeo.rotateX(-Math.PI / 2);
        const markMat = new THREE.MeshBasicMaterial({
            color: 0x4b3d2c,
            transparent: true,
            opacity: 0.32,
            depthWrite: false
        });
        this.trackInstMesh = new THREE.InstancedMesh(markGeo, markMat, this.maxTrackMarks);
        this.trackInstMesh.frustumCulled = false;
        this.trackInstMesh.count = 0;
        this.trackInstMesh.visible = false;
        this.trackDummy = new THREE.Object3D();
        scene.add(this.trackInstMesh);

        // 4. مؤشر الهدف الأرضي
        this.targetMarker = new THREE.Group();
        const ringGeo = new THREE.RingGeometry(0.42, 0.56, 20);
        ringGeo.rotateX(-Math.PI / 2);
        const ringMat = new THREE.MeshBasicMaterial({
            color: 0xc8e86b,
            transparent: true,
            opacity: 0.85,
            side: THREE.DoubleSide,
            depthWrite: false
        });
        this.targetOuterRing = new THREE.Mesh(ringGeo, ringMat);
        const dotGeo = new THREE.CircleGeometry(0.13, 10);
        dotGeo.rotateX(-Math.PI / 2);
        this.targetDot = new THREE.Mesh(dotGeo, ringMat);
        this.targetMarker.add(this.targetOuterRing, this.targetDot);
        this.targetMarker.visible = false;
        scene.add(this.targetMarker);
        this.targetPulse = 0;

        // 5. خط المسار التكتيكي المخطط مسبقاً حول العوائق (1 Draw Call خفيف)
        this.maxPathPts = 32;
        this.pathPositions = new Float32Array(this.maxPathPts * 3);
        const pathGeo = new THREE.BufferGeometry();
        pathGeo.setAttribute('position', new THREE.BufferAttribute(this.pathPositions, 3));
        pathGeo.setDrawRange(0, 0);
        this.pathLineMat = new THREE.LineBasicMaterial({
            color: 0xc8e86b,
            transparent: true,
            opacity: 0.52,
            depthWrite: false
        });
        this.pathLine = new THREE.Line(pathGeo, this.pathLineMat);
        this.pathLine.frustumCulled = false;
        this.pathLine.visible = false;
        scene.add(this.pathLine);
    }

    setViewportHeight(cssHeight, dpr) {
        this.particleMat.uniforms.uPixelScale.value = cssHeight * dpr * 0.62;
    }

    showTargetMarker(x, z, y, isReverse) {
        this.targetMarker.position.set(x, (y || 0) + 0.06, z);
        this.targetOuterRing.material.color.setHex(isReverse ? 0xf2b84b : 0xc8e86b);
        this.targetMarker.visible = true;
        this.targetPulse = 0;
    }

    hideTargetMarker() {
        this.targetMarker.visible = false;
        this.hidePath();
    }

    /**
     * رسم خط المسار المنحني المخطط مسبقاً من موقع الدبابة عبر النقاط الوسيطة حتى الهدف
     */
    updatePathLine(points3D, isReverse) {
        if (!points3D || points3D.length < 2) {
            this.hidePath();
            return;
        }
        const count = Math.min(this.maxPathPts, points3D.length);
        for (let i = 0; i < count; i++) {
            this.pathPositions[i * 3]     = points3D[i].x;
            this.pathPositions[i * 3 + 1] = points3D[i].y + 0.12;
            this.pathPositions[i * 3 + 2] = points3D[i].z;
        }
        const g = this.pathLine.geometry;
        g.attributes.position.needsUpdate = true;
        g.setDrawRange(0, count);
        this.pathLineMat.color.setHex(isReverse ? 0xf2b84b : 0xc8e86b);
        this.pathLine.visible = true;
    }

    hidePath() {
        this.pathLine.visible = false;
    }

    spawnTrackPair(x, z, heading, groundY) {
        if (!this.enabled) return;
        const cos = Math.cos(heading);
        const sin = Math.sin(heading);
        const halfWidth = 0.94;
        const y = (groundY || 0) + 0.03;

        for (let side of [-1, 1]) {
            const idx = this.trackMarkCursor;
            this.trackMarkCursor = (this.trackMarkCursor + 1) % this.maxTrackMarks;
            this.activeTrackCount = Math.min(this.maxTrackMarks, this.activeTrackCount + 1);

            this.trackDummy.position.set(x + cos * halfWidth * side, y, z - sin * halfWidth * side);
            this.trackDummy.rotation.set(0, heading, 0);
            this.trackDummy.scale.set(1, 1, 1);
            this.trackDummy.updateMatrix();
            this.trackInstMesh.setMatrixAt(idx, this.trackDummy.matrix);
        }
        this.trackInstMesh.count = this.activeTrackCount;
        this.trackInstMesh.visible = this.activeTrackCount > 0;
        this.trackInstMesh.instanceMatrix.needsUpdate = true;
    }

    spawnParticle(x, y, z, vx, vy, vz, colorHex, startScale, endScale, maxAge, opacity) {
        if (!this.enabled) return;
        let p = null;
        for (let i = 0; i < this.maxParticles; i++) {
            if (!this.particles[i].active) { p = this.particles[i]; break; }
        }
        if (!p) return;

        this._tmpCol.setHex(colorHex);
        p.active = true;
        p.x = x; p.y = y; p.z = z;
        p.vx = vx; p.vy = vy; p.vz = vz;
        p.r = this._tmpCol.r; p.g = this._tmpCol.g; p.b = this._tmpCol.b;
        p.age = 0;
        p.maxAge = maxAge;
        p.startScale = startScale;
        p.endScale = endScale;
        p.startOpacity = opacity;
        this.particlePoints.visible = true;
    }

    /**
     * دخان عادم محرك الديزل للـ T-90 (خفيف في الوقوف، كثيف وداكن في بداية الإقلاع!)
     * intensity: 0.25 (idle) .. 1.0 (heavy takeoff burst)
     */
    spawnExhaust(x, y, z, outX, outZ, intensity) {
        if (!this.enabled) return;
        const heavy = intensity > 0.65;
        const color = heavy ? (Math.random() > 0.35 ? 0x2f2d2a : 0x47433e) : 0x7c7870;
        const ejectSpd = 0.8 + intensity * 1.9 + Math.random() * 0.6;
        this.spawnParticle(
            x + (Math.random() - 0.5) * 0.14,
            y + (Math.random() - 0.5) * 0.1,
            z + (Math.random() - 0.5) * 0.14,
            outX * ejectSpd + (Math.random() - 0.5) * 0.35,
            0.45 + intensity * 0.85 + Math.random() * 0.35,
            outZ * ejectSpd + (Math.random() - 0.5) * 0.35,
            color,
            0.26 + intensity * 0.34,
            1.05 + intensity * 1.65,
            0.75 + intensity * 0.75,
            0.16 + intensity * 0.44
        );
    }

    spawnDust(x, z, groundY) {
        if (!this.enabled) return;
        this.spawnParticle(
            x + (Math.random() - 0.5) * 0.7,
            (groundY || 0) + 0.24,
            z + (Math.random() - 0.5) * 0.7,
            (Math.random() - 0.5) * 0.5,
            0.48 + Math.random() * 0.38,
            (Math.random() - 0.5) * 0.5,
            0xc2ae8b,
            0.55, 2.0, 0.85, 0.34
        );
    }

    spawnMuzzleFlash(pos, dir) {
        this.spawnParticle(pos.x, pos.y, pos.z, dir.x * 1.2, 0.15, dir.z * 1.2, 0xfff3b0, 1.35, 2.2, 0.14, 1.0);
        this.spawnParticle(pos.x + dir.x * 0.35, pos.y, pos.z + dir.z * 0.35, dir.x * 3.5, 0.25, dir.z * 3.5, 0xff9f2e, 1.05, 2.4, 0.22, 0.95);
        for (let i = 0; i < 6; i++) {
            this.spawnParticle(
                pos.x, pos.y, pos.z,
                dir.x * (3.2 + Math.random() * 3.0) + (Math.random() - 0.5) * 1.4,
                0.45 + Math.random() * 1.1,
                dir.z * (3.2 + Math.random() * 3.0) + (Math.random() - 0.5) * 1.4,
                i < 2 ? 0xffae3a : 0xd4c6ab,
                0.6, 2.3, 0.42 + Math.random() * 0.28, i < 2 ? 0.88 : 0.48
            );
        }
    }

    spawnExplosion(pos, isSandMiss) {
        if (isSandMiss) {
            // انفجار رملي/ترابي عندما تخطئ القذيفة أثناء الحركة
            this.spawnParticle(pos.x, pos.y + 0.3, pos.z, 0, 1.4, 0, 0xffe099, 1.0, 2.2, 0.18, 0.9);
            for (let i = 0; i < 11; i++) {
                const ang = Math.random() * Math.PI * 2;
                const spd = 1.0 + Math.random() * 2.2;
                this.spawnParticle(
                    pos.x + (Math.random() - 0.5) * 0.6,
                    pos.y + 0.2,
                    pos.z + (Math.random() - 0.5) * 0.6,
                    Math.cos(ang) * spd,
                    2.0 + Math.random() * 2.4,
                    Math.sin(ang) * spd,
                    i < 3 ? 0xd9c29c : 0x9c8866,
                    0.75, 2.9, 0.95 + Math.random() * 0.45, 0.62
                );
            }
            return;
        }
        this.spawnParticle(pos.x, pos.y + 0.4, pos.z, 0, 0.5, 0, 0xfff0a8, 1.8, 3.4, 0.22, 1.0);
        for (let i = 0; i < 14; i++) {
            const isFire = i < 5;
            const ang = Math.random() * Math.PI * 2;
            const spd = (isFire ? 1.3 : 2.1) * (0.4 + Math.random());
            this.spawnParticle(
                pos.x + (Math.random() - 0.5) * 0.85,
                pos.y + 0.3 + Math.random() * 0.65,
                pos.z + (Math.random() - 0.5) * 0.85,
                Math.cos(ang) * spd,
                (isFire ? 1.7 : 2.4) + Math.random() * 2.0,
                Math.sin(ang) * spd,
                isFire ? (i % 2 === 0 ? 0xff7718 : 0xffc63d) : 0x352f28,
                isFire ? 1.0 : 1.15,
                isFire ? 2.8 : 4.2,
                isFire ? 0.42 : 1.25 + Math.random() * 0.45,
                isFire ? 0.92 : 0.62
            );
        }
    }

    fireShell(startPos, targetPos, onHit, isSandMiss) {
        let s = null;
        for (let i = 0; i < this.shells.length; i++) {
            if (!this.shells[i].active) { s = this.shells[i]; break; }
        }
        if (!s) return;

        const diff = new THREE.Vector3().subVectors(targetPos, startPos);
        const totalDist = diff.length();
        const dir = diff.divideScalar(Math.max(0.001, totalDist));
        s.active = true;
        s.pos.copy(startPos);
        s.target.copy(targetPos);
        s.distLeft = totalDist;
        s.vel.copy(dir).multiplyScalar(38);
        s.life = 2.2;
        s.onHit = onHit;
        s.isSandMiss = !!isSandMiss;
        s.mesh.position.copy(startPos);
        s.mesh.lookAt(targetPos);
        s.mesh.visible = true;

        this.spawnMuzzleFlash(startPos, dir);
    }

    update(dt) {
        if (this.targetMarker.visible) {
            this.targetPulse += dt * 4.5;
            const sc = 0.88 + Math.sin(this.targetPulse) * 0.14;
            this.targetOuterRing.scale.set(sc, sc, 1);
        }

        for (let s of this.shells) {
            if (!s.active) continue;
            s.life -= dt;
            const stepLen = 38 * dt;
            s.distLeft -= stepLen;
            if (s.distLeft <= 0.45 || s.life <= 0) {
                s.pos.copy(s.target);
                s.active = false;
                s.mesh.visible = false;
                this.spawnExplosion(s.pos, s.isSandMiss);
                if (s.onHit) s.onHit();
            } else {
                s.pos.addScaledVector(s.vel, dt);
                s.mesh.position.copy(s.pos);
            }
        }

        if (!this.particlePoints.visible) return;

        let activeCount = 0;
        const drag = Math.max(0, 1 - dt * 1.55);
        for (let i = 0; i < this.maxParticles; i++) {
            const p = this.particles[i];
            if (!p.active) {
                if (this.pAlphas[i] !== 0) {
                    this.pAlphas[i] = 0;
                    this.pSizes[i] = 0;
                }
                continue;
            }
            p.age += dt;
            if (p.age >= p.maxAge) {
                p.active = false;
                this.pAlphas[i] = 0;
                this.pSizes[i] = 0;
                continue;
            }
            activeCount++;
            const t = p.age / p.maxAge;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.z += p.vz * dt;
            p.vx *= drag; p.vy *= drag; p.vz *= drag;

            this.pPositions[i * 3] = p.x;
            this.pPositions[i * 3 + 1] = p.y;
            this.pPositions[i * 3 + 2] = p.z;
            this.pColors[i * 3] = p.r;
            this.pColors[i * 3 + 1] = p.g;
            this.pColors[i * 3 + 2] = p.b;
            this.pSizes[i] = p.startScale + (p.endScale - p.startScale) * t;
            this.pAlphas[i] = p.startOpacity * (1 - t);
        }

        const g = this.particlePoints.geometry;
        g.attributes.position.needsUpdate = true;
        g.attributes.aColor.needsUpdate = true;
        g.attributes.aSize.needsUpdate = true;
        g.attributes.aAlpha.needsUpdate = true;
        if (activeCount === 0) this.particlePoints.visible = false;
    }

    getPoolStats() {
        const s = this.shells.filter(i => i.active).length;
        const p = this.particles.filter(i => i.active).length;
        return `${s}/${p}/${this.activeTrackCount}`;
    }

    reset() {
        this.shells.forEach(s => { s.active = false; s.mesh.visible = false; });
        for (let i = 0; i < this.maxParticles; i++) {
            this.particles[i].active = false;
            this.pAlphas[i] = 0;
            this.pSizes[i] = 0;
        }
        const g = this.particlePoints.geometry;
        g.attributes.aAlpha.needsUpdate = true;
        g.attributes.aSize.needsUpdate = true;
        this.particlePoints.visible = false;

        this.activeTrackCount = 0;
        this.trackMarkCursor = 0;
        this.trackInstMesh.count = 0;
        this.trackInstMesh.visible = false;
        this.hideTargetMarker();
    }
};
