/**
 * المبنى العسكري الصحراوي v11:
 * - تفاصيل معمارية متكاملة (حواف متآكلة، طوب مكشوف، عوارض خشبية، باب موارب، سياج، ركام)
 * - إصلاح خامة صحني الستلايت لتصبح معدنية مغبرة نظيفة بدون خطوط حلقية
 * - ربط المظلة بمحور تثبيتها على الجدار حتى لا تنفصل عن أعمدتها عند تضرر المبنى
 * - تصحيح ألوان أكياس الرمل بالتحويل الخطي لتندمج بواقعية مع الجدران
 */
window.MilitaryBuilding = class MilitaryBuilding {
    constructor(scene, x, z, getGroundHeight) {
        this.scene = scene;
        this.x = x;
        this.z = z;
        this.getGroundHeight = getGroundHeight || (() => 0);
        this.collisionRadius = 4.45;
        this.maxHealth = 100;
        this.health = 100;
        this.state = 0;
        this.smokeTimer = 0;
        this.flagTime = 0;
        this.shadowDirty = true;
        this.usesDynamicShadow = false;
        this.shadowsEnabled = true;

        this.group = new THREE.Group();
        this.group.position.set(x, this.getGroundHeight(x, z), z);
        this.group.rotation.y = -0.34;
        scene.add(this.group);

        this.hdWallsApplied = false;
        this.healthyWallTex = ProceduralTextures.createBakedStuccoWallTexture(false, 128);
        this.damagedWallTex = null; // تُولَّد عند أول ضرر فعلي لتسريع التحميل!
        this.propsTex = ProceduralTextures.createWeatheredPropsTexture(64);
        this.smoothMetalTex = ProceduralTextures.createSmoothMetalTexture(64);
        this.sandbagTex = ProceduralTextures.createSandbagTexture(64);

        this.wallMat = new THREE.MeshLambertMaterial({
            map: this.healthyWallTex,
            vertexColors: true
        });

        this.propsMat = new THREE.MeshLambertMaterial({
            map: this.propsTex,
            vertexColors: true
        });

        this.dishMat = new THREE.MeshLambertMaterial({
            map: this.smoothMetalTex,
            vertexColors: true,
            side: THREE.DoubleSide
        });

        this.intactGroup = new THREE.Group();
        this.ruinsGroup = new THREE.Group();
        this.ruinsGroup.visible = false;
        this.group.add(this.intactGroup, this.ruinsGroup);

        this.buildIntactOutpost();
        this.buildSandbags();
        this.buildRuins();
        this.buildBakedShadows();
    }

    buildBakedShadows() {
        const planeGeo = new THREE.PlaneGeometry(14.0, 12.0);
        planeGeo.rotateX(-Math.PI / 2);

        const intactTex = AssetCache.getOrCreate('bldShadowIntact', () => ProceduralTextures.createBakedBuildingShadowTexture(false));
        const ruinsTex = AssetCache.getOrCreate('bldShadowRuins', () => ProceduralTextures.createBakedBuildingShadowTexture(true));

        this.intactBakedShadow = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({
            map: intactTex,
            transparent: true,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -1
        }));
        this.intactBakedShadow.position.y = 0.045;
        this.intactBakedShadow.renderOrder = 2;
        this.intactGroup.add(this.intactBakedShadow);

        this.ruinsBakedShadow = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({
            map: ruinsTex,
            transparent: true,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -1
        }));
        this.ruinsBakedShadow.position.y = 0.045;
        this.ruinsBakedShadow.renderOrder = 2;
        this.ruinsGroup.add(this.ruinsBakedShadow);
    }

    setShadowsEnabled(enabled) {
        this.shadowsEnabled = !!enabled;
        if (this.intactBakedShadow) this.intactBakedShadow.visible = this.shadowsEnabled;
        if (this.ruinsBakedShadow) this.ruinsBakedShadow.visible = this.shadowsEnabled;
    }

    buildIntactOutpost() {
        const M = GeometryUtils.makeMatrix;
        const WBox = GeometryUtils.createWeatheredBox;
        const g = this.intactGroup;

        // 1. الجدران الجصية المتآكلة (1 Draw Call)
        const wallParts = [
            { geo: WBox(4.76, 0.34, 4.18, 3, 2, 3, 0.06, 11), matrix: M(0, 0.14, 0), color: 0xcabca5, boxProjectUV: true, uvScale: 0.28, aoMinY: 0, aoMaxY: 0.35, aoStrength: 0.42 },
            { geo: WBox(4.42, 2.55, 3.16, 3, 3, 3, 0.055, 21), matrix: M(0, 1.32, -0.32), color: 0xffffff, boxProjectUV: true, uvScale: 0.24, aoMinY: 0, aoMaxY: 2.3, aoStrength: 0.38 },
            { geo: WBox(1.76, 2.55, 0.68, 2, 3, 2, 0.048, 31), matrix: M(-1.33, 1.32, 1.56), color: 0xfbf5eb, boxProjectUV: true, uvScale: 0.24, aoMinY: 0, aoMaxY: 2.3, aoStrength: 0.38 },
            { geo: WBox(1.56, 2.55, 0.68, 2, 3, 2, 0.048, 41), matrix: M(1.43, 1.32, 1.56), color: 0xfbf5eb, boxProjectUV: true, uvScale: 0.24, aoMinY: 0, aoMaxY: 2.3, aoStrength: 0.38 },
            { geo: WBox(1.18, 0.78, 0.68, 2, 2, 2, 0.04, 51), matrix: M(0.1, 2.21, 1.56), color: 0xf2eadc, boxProjectUV: true, uvScale: 0.25, aoMinY: 1.75, aoMaxY: 2.55, aoStrength: 0.24 },
            { geo: WBox(1.38, 0.18, 0.52, 2, 1, 2, 0.025, 55), matrix: M(0.1, 0.09, 1.98), color: 0xbdaea0, boxProjectUV: true, uvScale: 0.4 },

            // دعامات ركنية
            { geo: WBox(0.36, 2.66, 0.36, 2, 3, 2, 0.035, 61), matrix: M(-2.16, 1.34, 1.84), color: 0xf0e7d6, boxProjectUV: true, uvScale: 0.3, aoStrength: 0.36 },
            { geo: WBox(0.36, 2.66, 0.36, 2, 3, 2, 0.035, 62), matrix: M(2.16, 1.34, 1.84), color: 0xf0e7d6, boxProjectUV: true, uvScale: 0.3, aoStrength: 0.36 },
            { geo: WBox(0.38, 2.66, 0.38, 2, 3, 2, 0.035, 63), matrix: M(-2.16, 1.34, -1.84), color: 0xeae0ce, boxProjectUV: true, uvScale: 0.3, aoStrength: 0.36 },
            { geo: WBox(0.38, 2.66, 0.38, 2, 3, 2, 0.035, 64), matrix: M(2.16, 1.34, -1.84), color: 0xeae0ce, boxProjectUV: true, uvScale: 0.3, aoStrength: 0.36 },

            // جوف المدخل وكوّة المراقبة
            { geo: new THREE.BoxGeometry(1.12, 1.82, 0.14), matrix: M(0.1, 0.92, 1.24), color: 0x17120e, aoStrength: 0 },
            { geo: new THREE.BoxGeometry(0.68, 0.34, 0.18), matrix: M(1.42, 1.78, 1.86), color: 0x16110d, aoStrength: 0 },
            { geo: WBox(0.84, 0.12, 0.24, 2, 1, 1, 0.02, 71), matrix: M(1.42, 1.56, 1.94), color: 0xdccfb9, boxProjectUV: true, uvScale: 0.5 },

            // دروة السطح غير المتماثلة
            { geo: WBox(2.25, 0.42, 0.3, 2, 2, 2, 0.04, 81), matrix: M(-1.12, 2.78, 1.82), color: 0xf4ede0, boxProjectUV: true, uvScale: 0.28, aoStrength: 0.18 },
            { geo: WBox(2.1, 0.34, 0.3, 2, 2, 2, 0.045, 82), matrix: M(1.16, 2.74, 1.82), color: 0xeee5d5, boxProjectUV: true, uvScale: 0.28, aoStrength: 0.18 },
            { geo: WBox(4.54, 0.4, 0.3, 3, 2, 2, 0.045, 83), matrix: M(0, 2.77, -1.82), color: 0xede4d4, boxProjectUV: true, uvScale: 0.28, aoStrength: 0.18 },
            { geo: WBox(0.3, 0.42, 3.88, 2, 2, 3, 0.04, 84), matrix: M(-2.14, 2.78, 0), color: 0xf1e9da, boxProjectUV: true, uvScale: 0.28, aoStrength: 0.18 },
            { geo: WBox(0.3, 0.36, 3.88, 2, 2, 3, 0.045, 85), matrix: M(2.14, 2.75, 0), color: 0xefe7d8, boxProjectUV: true, uvScale: 0.28, aoStrength: 0.18 },

            // غرفة السطح العلوية
            { geo: WBox(2.18, 1.18, 1.9, 2, 2, 2, 0.05, 91), matrix: M(-0.62, 3.16, -0.35), color: 0xf6efe2, boxProjectUV: true, uvScale: 0.28, aoMinY: 2.55, aoMaxY: 3.75, aoStrength: 0.32 },
            { geo: WBox(2.3, 0.16, 2.02, 2, 1, 2, 0.03, 92), matrix: M(-0.62, 3.78, -0.35), color: 0xe9dfc9, boxProjectUV: true, uvScale: 0.3, aoStrength: 0.14 },
            { geo: new THREE.BoxGeometry(0.54, 0.32, 0.14), matrix: M(-0.55, 3.24, 0.58), color: 0x19140f, aoStrength: 0 },

            // كتل خرسانية وتلال رمل مدمجة حول القاعدة
            { geo: WBox(0.9, 0.56, 0.65, 2, 2, 2, 0.04, 95), matrix: M(0.75, 2.84, -1.1), color: 0xe0d5c0, boxProjectUV: true, uvScale: 0.35 },
            { geo: new THREE.ConeGeometry(1.15, 0.32, 7), matrix: M(-2.2, 0.12, 2.25, 0, 0.4, 0, 1.4, 1, 1.1), color: 0xb6a485, boxProjectUV: true, uvScale: 0.4, aoStrength: 0.32 },
            { geo: new THREE.ConeGeometry(1.05, 0.28, 7), matrix: M(2.35, 0.1, 2.1, 0, 1.1, 0, 1.3, 1, 1.0), color: 0xb29f80, boxProjectUV: true, uvScale: 0.4, aoStrength: 0.32 },
            { geo: new THREE.ConeGeometry(1.35, 0.34, 8), matrix: M(2.6, 0.12, -1.4, 0, 0.6, 0, 1.2, 1, 1.4), color: 0xac997a, boxProjectUV: true, uvScale: 0.4, aoStrength: 0.32 }
        ];

        const wallsMesh = new THREE.Mesh(GeometryUtils.mergeParts(wallParts), this.wallMat);
        wallsMesh.castShadow = false;
        wallsMesh.receiveShadow = true;
        wallsMesh.userData.isBuilding = true;
        g.add(wallsMesh);

        // 2. التفاصيل الخشبية والمعدنية والركام (1 Draw Call)
        const propParts = [];
        // فتحات تصريف مياه دقيقة على الإفريز العلوي (مطابقة لهدوء واجهة المبنى في الصورة المرجعية)
        for (let bx of [-1.45, 1.35]) {
            propParts.push({ geo: new THREE.CylinderGeometry(0.035, 0.04, 0.24, 6), matrix: M(bx, 2.52, 1.92, Math.PI / 2, 0, 0), color: 0x6b5d4a });
        }

        // إطار الباب الخشبي + الباب الموارب + قضبان الكوة
        propParts.push({ geo: new THREE.BoxGeometry(1.36, 0.14, 0.22), matrix: M(0.1, 1.84, 1.88), color: 0x5c4a35 });
        propParts.push({ geo: new THREE.BoxGeometry(0.12, 1.82, 0.2), matrix: M(-0.48, 0.94, 1.86), color: 0x584632 });
        propParts.push({ geo: new THREE.BoxGeometry(0.12, 1.82, 0.2), matrix: M(0.68, 0.94, 1.86), color: 0x584632 });
        propParts.push({ geo: new THREE.BoxGeometry(0.92, 1.72, 0.08), matrix: M(-0.14, 0.92, 1.56, 0, 0.68, 0), color: 0x4f3f2d });
        for (let rx = -0.2; rx <= 0.21; rx += 0.2) {
            propParts.push({ geo: new THREE.CylinderGeometry(0.015, 0.015, 0.34, 5), matrix: M(1.42 + rx, 1.78, 1.92), color: 0x35302a });
        }

        // صناديق وجراكن تحت المظلة
        propParts.push({ geo: new THREE.BoxGeometry(0.76, 0.48, 0.58), matrix: M(-1.62, 0.24, 2.38, 0, 0.16, 0), color: 0x746249, aoStrength: 0.38 });
        propParts.push({ geo: new THREE.BoxGeometry(0.52, 0.36, 0.44), matrix: M(-1.55, 0.66, 2.32, 0, -0.22, 0), color: 0x806e53, aoStrength: 0.32 });
        propParts.push({ geo: new THREE.BoxGeometry(0.24, 0.42, 0.34), matrix: M(-0.92, 0.21, 2.26, 0, 0.3, 0), color: 0x525e47, aoStrength: 0.36 });

        // معدات السطح
        propParts.push({ geo: new THREE.BoxGeometry(0.76, 0.56, 0.62), matrix: M(0.45, 2.86, 0.35, 0, 0.12, 0), color: 0x7a7162, aoStrength: 0.32 });
        propParts.push({ geo: new THREE.BoxGeometry(0.32, 0.42, 0.14), matrix: M(0.45, 3.12, -0.35), color: 0x625a4d });
        propParts.push({ geo: new THREE.CylinderGeometry(0.08, 0.09, 0.85, 7), matrix: M(-1.65, 2.98, 0.85), color: 0x585045 });
        propParts.push({ geo: new THREE.CylinderGeometry(0.015, 0.024, 1.85, 5), matrix: M(-1.46, 4.5, 0.18), color: 0x484138 });
        propParts.push({ geo: new THREE.CylinderGeometry(0.04, 0.04, 2.45, 6), matrix: M(2.24, 1.32, 0.95), color: 0x50483d });

        // سياج جانبي مائل وبراميل وركام
        for (let i = 0; i < 4; i++) {
            propParts.push({
                geo: new THREE.BoxGeometry(0.48, 1.36 + (i % 2) * 0.12, 0.07),
                matrix: M(2.42 + i * 0.46, 0.68, -0.55 - i * 0.12, 0.08, -0.25 + (i % 2) * 0.08, (i - 1.5) * 0.04),
                color: i % 2 === 0 ? 0x74634c : 0x665947, aoStrength: 0.38
            });
        }
        propParts.push({ geo: new THREE.BoxGeometry(0.86, 0.62, 0.72), matrix: M(2.85, 0.31, 0.85, 0, 0.28, 0), color: 0x78664c, aoStrength: 0.38 });
        propParts.push({ geo: new THREE.CylinderGeometry(0.27, 0.27, 0.86, 9), matrix: M(2.8, 0.43, -0.05), color: 0x5f5446, aoStrength: 0.36 });
        propParts.push({ geo: new THREE.CylinderGeometry(0.25, 0.25, 0.78, 8), matrix: M(3.45, 0.26, 0.22, 0.18, 0.55, 1.48), color: 0x725841, aoStrength: 0.36 });
        propParts.push({ geo: new THREE.BoxGeometry(1.45, 0.07, 0.92), matrix: M(3.65, 0.32, -0.65, 0.38, 0.42, -0.32), color: 0x62594e, aoStrength: 0.32 });
        propParts.push({ geo: new THREE.BoxGeometry(1.65, 0.09, 0.12), matrix: M(3.5, 0.45, -0.4, 0.42, 0.6, 0.55), color: 0x5d4b38 });
        propParts.push({ geo: new THREE.BoxGeometry(1.4, 0.08, 0.1), matrix: M(3.85, 0.34, -0.9, -0.35, 0.2, -0.62), color: 0x54483a });
        propParts.push({ geo: new THREE.BoxGeometry(0.96, 0.72, 0.82), matrix: M(-2.74, 0.36, 0.42, 0, -0.22, 0), color: 0x7a684e, aoStrength: 0.38 });
        propParts.push({ geo: new THREE.BoxGeometry(1.18, 0.44, 0.86), matrix: M(-3.05, 0.22, -0.58, 0.12, 0.38, 0.08), color: 0x6e604a, aoStrength: 0.38 });
        propParts.push({ geo: new THREE.BoxGeometry(1.35, 0.07, 0.76), matrix: M(-3.15, 0.38, -0.1, 0.28, -0.55, 0.34), color: 0x63594d });
        propParts.push({ geo: new THREE.CylinderGeometry(0.24, 0.24, 0.74, 8), matrix: M(-2.82, 0.37, -1.22), color: 0x5a5043, aoStrength: 0.38 });

        const propsMesh = new THREE.Mesh(GeometryUtils.mergeParts(propParts), this.propsMat);
        propsMesh.castShadow = false;
        propsMesh.receiveShadow = true;
        propsMesh.userData.isBuilding = true;
        g.add(propsMesh);

        // شعار عسكري أحمر باهت على الجدار الجانبي
        const stencilMat = new THREE.MeshLambertMaterial({
            map: AssetCache.getOrCreate('wallStencil', () => ProceduralTextures.createWallStencilTexture()),
            transparent: true,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2
        });
        const stencilMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.68), stencilMat);
        stencilMesh.position.set(2.29, 1.56, 0.12);
        stencilMesh.rotation.y = Math.PI / 2;
        g.add(stencilMesh);

        // 3. طبقا الستلايت بخامة معدنية ملساء مغبرة (بلا حلقات مخططة!) — 1 Draw Call
        this.dishesGroup = new THREE.Group();
        const dishParts = [];
        const addDetailedDish = (radius, x, y, z, rotY, rotX) => {
            const pts = [];
            for (let i = 0; i <= 7; i++) {
                const t = i / 7;
                pts.push(new THREE.Vector2(t * radius, t * t * radius * 0.38));
            }
            const dishGeo = new THREE.LatheGeometry(pts, 16);
            const baseM = M(x, y, z, rotX, rotY, 0);
            const bowlM = baseM.clone().multiply(M(0, 0, 0, Math.PI / 2, 0, 0));
            const rearHubM = baseM.clone().multiply(M(0, 0, -0.14, Math.PI / 2, 0, 0));
            const lnbHornM = baseM.clone().multiply(M(0, 0, radius * 0.66, Math.PI / 2, 0, 0));
            const standM = M(x, y - 0.36, z - 0.08);

            dishParts.push({ geo: dishGeo, matrix: bowlM, color: 0xb6ab96, aoStrength: 0.22 });
            dishParts.push({ geo: new THREE.CylinderGeometry(radius * 0.24, radius * 0.28, 0.22, 8), matrix: rearHubM, color: 0x544d43 });
            dishParts.push({ geo: new THREE.CylinderGeometry(0.04, 0.055, 0.16, 10), matrix: lnbHornM, color: 0x766c5d });
            for (let k = 0; k < 3; k++) {
                const ang = (k / 3) * Math.PI * 2 + 0.4;
                const pStart = new THREE.Vector3(Math.cos(ang) * radius * 0.72, Math.sin(ang) * radius * 0.72, radius * 0.2);
                const pEnd = new THREE.Vector3(0, 0, radius * 0.64);
                const mid = pStart.clone().add(pEnd).multiplyScalar(0.5);
                const dir = pEnd.clone().sub(pStart);
                const len = dir.length();
                const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
                const localM = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1));
                dishParts.push({ geo: new THREE.CylinderGeometry(0.009, 0.011, len, 5), matrix: baseM.clone().multiply(localM), color: 0x8a8070 });
            }
            dishParts.push({ geo: new THREE.CylinderGeometry(0.05, 0.085, 0.66, 6), matrix: standM, color: 0x484239 });
        };
        addDetailedDish(0.76, 1.28, 3.24, -0.45, 0.62, -0.52);
        addDetailedDish(0.58, 0.94, 3.06, 0.48, 0.44, -0.36);

        const dishesMesh = new THREE.Mesh(GeometryUtils.mergeParts(dishParts), this.dishMat);
        dishesMesh.castShadow = false;
        this.dishesGroup.add(dishesMesh);
        g.add(this.dishesGroup);

        // 4. المظلة الكاملة (الأعمدة + الإطار + القماش معاً حول محور التثبيت حتى تميل ككتلة متماسكة عند الضرر!)
        this.canopyGroup = new THREE.Group();
        this.canopyGroup.position.set(-1.33, 2.18, 1.88); // محور الارتكاز على الجدار

        const frameParts = [
            { geo: new THREE.CylinderGeometry(0.048, 0.056, 1.9, 6), matrix: M(-0.81, -1.23, 1.24), color: 0x5b4936 },
            { geo: new THREE.CylinderGeometry(0.048, 0.056, 1.9, 6), matrix: M(0.81, -1.23, 1.24), color: 0x5b4936 },
            { geo: new THREE.BoxGeometry(1.78, 0.08, 0.09), matrix: M(0, -0.34, 1.22), color: 0x5e4b37 },
            { geo: new THREE.BoxGeometry(0.07, 0.07, 1.38), matrix: M(-0.79, -0.16, 0.64, 0.28, 0, 0), color: 0x5a4834 },
            { geo: new THREE.BoxGeometry(0.07, 0.07, 1.38), matrix: M(0.79, -0.16, 0.64, 0.28, 0, 0), color: 0x5a4834 },
            { geo: new THREE.BoxGeometry(0.06, 0.54, 0.06), matrix: M(-0.62, -0.52, 1.22, 0, 0, -0.78), color: 0x544331 },
            { geo: new THREE.BoxGeometry(0.06, 0.54, 0.06), matrix: M(0.62, -0.52, 1.22, 0, 0, 0.78), color: 0x544331 }
        ];
        const frameMesh = new THREE.Mesh(GeometryUtils.mergeParts(frameParts), this.propsMat);
        frameMesh.castShadow = false;

        const canopyGeo = new THREE.PlaneGeometry(1.94, 1.5, 5, 2);
        const cpos = canopyGeo.attributes.position;
        for (let i = 0; i < cpos.count; i++) {
            const cx = cpos.getX(i), cy = cpos.getY(i);
            cpos.setZ(i, -Math.cos(cx * 1.5) * 0.09 + Math.sin(cx * 5.2 + cy * 2.0) * 0.025);
        }
        canopyGeo.computeVertexNormals();
        this.canopyMat = new THREE.MeshLambertMaterial({
            map: ProceduralTextures.createCanopyTexture(64),
            side: THREE.DoubleSide
        });
        const canopyMat = this.canopyMat;
        const canopyMesh = new THREE.Mesh(canopyGeo, canopyMat);
        canopyMesh.rotation.x = -Math.PI / 2 + 0.28;
        canopyMesh.position.set(0, -0.15, 0.64);
        canopyMesh.castShadow = false;

        const valance = new THREE.Mesh(new THREE.PlaneGeometry(1.92, 0.26, 4, 1), canopyMat);
        valance.position.set(0, -0.48, 1.28);
        valance.castShadow = false;

        this.canopyGroup.add(frameMesh, canopyMesh, valance);
        g.add(this.canopyGroup);

        // 5. سارية العلم والعلم الممزق
        this.flagGroup = new THREE.Group();
        this.flagGroup.position.set(-0.95, 3.74, -0.4);
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.055, 4.05, 6), this.propsMat);
        mast.position.y = 2.02;
        mast.castShadow = false;
        this.flagGroup.add(mast);

        const flagGeo = new THREE.PlaneGeometry(1.85, 0.94, 8, 3);
        flagGeo.translate(0.92, 0, 0);
        this.flagTimeUniform = { value: 0.0 };
        this.flagMat = new THREE.MeshLambertMaterial({
            map: ProceduralTextures.createTatteredFlagTexture(64),
            alphaTest: 0.35,
            side: THREE.DoubleSide
        });
        const flagMat = this.flagMat;
        const flagTimeU = this.flagTimeUniform;
        flagMat.onBeforeCompile = (shader) => {
            shader.uniforms.uFlagTime = flagTimeU;
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', `#include <common>
uniform float uFlagTime;`)
                .replace('#include <begin_vertex>', `#include <begin_vertex>
transformed.z += sin(transformed.x * 3.8 - uFlagTime) * 0.12 * (transformed.x / 1.85);`);
        };
        this.flagMesh = new THREE.Mesh(flagGeo, flagMat);
        this.flagMesh.position.set(0.03, 3.46, 0);
        this.flagMesh.castShadow = false;
        this.flagGroup.add(this.flagMesh);
        g.add(this.flagGroup);
    }

    buildSandbags() {
        const bagGeo = new THREE.SphereGeometry(0.28, 6, 4);
        bagGeo.scale(1.62, 0.44, 0.86);

        this.bagMat = new THREE.MeshLambertMaterial({
            map: this.sandbagTex
        });
        const bagMat = this.bagMat;

        const buildBagInstanced = (bagsList) => {
            const inst = new THREE.InstancedMesh(bagGeo, bagMat, bagsList.length);
            inst.castShadow = false;
            inst.receiveShadow = true;
            inst.userData.isBuilding = true;
            const dummy = new THREE.Object3D();
            const col = new THREE.Color();
            bagsList.forEach((b, idx) => {
                dummy.position.set(b.x, b.y, b.z);
                dummy.rotation.set(0, b.rotY, 0);
                dummy.updateMatrix();
                inst.setMatrixAt(idx, dummy.matrix);
                const shade = 0.74 + b.row * 0.07 + ((idx * 17) % 7) * 0.014;
                col.setRGB(shade, shade * 0.96, shade * 0.90).convertSRGBToLinear();
                inst.setColorAt(idx, col);
            });
            inst.instanceMatrix.needsUpdate = true;
            if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
            return inst;
        };

        const pushWall = (arr, x1, z1, x2, z2, baseY, rows) => {
            const dist = Math.hypot(x2 - x1, z2 - z1);
            const angle = Math.atan2(x2 - x1, z2 - z1) + Math.PI / 2;
            const count = Math.max(2, Math.round(dist / 0.74));
            for (let r = 0; r < rows; r++) {
                for (let i = 0; i < count; i++) {
                    const t = (i + 0.5 + (r % 2) * 0.22) / count;
                    if (t > 1.03) continue;
                    const jitter = ((i * 7 + r * 13) % 5 - 2) * 0.028;
                    arr.push({
                        x: x1 + (x2 - x1) * t + jitter,
                        y: baseY + 0.09 + r * 0.195,
                        z: z1 + (z2 - z1) * t - jitter,
                        rotY: angle + jitter * 2.6,
                        row: r
                    });
                }
            }
        };

        // 1. متاريس أرضية تبقى على الأرض (تُخفى عند تحميل مبنى GLB مخصص)
        const groundBags = [];
        pushWall(groundBags, 0.68, 3.04, 2.58, 2.92, 0, 4);
        pushWall(groundBags, 2.58, 2.92, 2.76, 1.38, 0, 3);
        pushWall(groundBags, -2.58, 3.22, -0.58, 3.12, 0, 3);
        pushWall(groundBags, -2.76, 1.22, -2.66, 3.16, 0, 3);
        this.groundSandbags = buildBagInstanced(groundBags);
        this.group.add(this.groundSandbags);

        // 2. متراس أكياس السطح يُضاف داخل intactGroup فقط حتى يختفي مع تدمير السقف ولا يعلق بالهواء!
        const roofBags = [];
        pushWall(roofBags, -1.85, 1.55, -0.45, 1.55, 2.58, 2);
        this.roofSandbags = buildBagInstanced(roofBags);
        this.intactGroup.add(this.roofSandbags);
    }

    buildRuins() {
        const M = GeometryUtils.makeMatrix;
        const WBox = GeometryUtils.createWeatheredBox;
        const parts = [
            { geo: WBox(4.7, 0.56, 4.1, 3, 2, 3, 0.08, 101), matrix: M(0, 0.27, 0), color: 0xb0a390, boxProjectUV: true },
            { geo: WBox(2.2, 1.4, 0.38, 2, 2, 2, 0.06, 102), matrix: M(-1.1, 0.72, -1.6, 0, 0, 0.14), color: 0xc2b6a4, boxProjectUV: true },
            { geo: WBox(0.38, 1.1, 2.25, 2, 2, 2, 0.06, 103), matrix: M(1.9, 0.58, -0.3, -0.12, 0, 0), color: 0xbdb19f, boxProjectUV: true }
        ];
        const rubbleCoords = [
            [-0.4, 0.45, 0.5], [0.8, 0.4, 0.9], [-1.3, 0.35, 0.8],
            [0.3, 0.65, -0.6], [1.4, 0.3, 1.2], [-0.8, 0.5, -0.3]
        ];
        rubbleCoords.forEach((rc, i) => {
            parts.push({
                geo: new THREE.DodecahedronGeometry(0.55, 0),
                matrix: M(rc[0], rc[1], rc[2], i * 0.7, i * 1.1, i * 0.4, 1.2, 0.55, 1.0),
                color: 0x9e907c
            });
        });

        this.ruinMat = new THREE.MeshLambertMaterial({
            map: this.healthyWallTex,
            vertexColors: true
        });
        const ruinMat = this.ruinMat;
        const ruinMesh = new THREE.Mesh(GeometryUtils.mergeParts(parts), ruinMat);
        ruinMesh.castShadow = false;
        ruinMesh.receiveShadow = true;
        this.ruinsGroup.add(ruinMesh);
    }


    setCustomGLBModel(gltfScene) {
        if (!this.customModelRoot) {
            this.customModelRoot = new THREE.Group();
            this.group.add(this.customModelRoot);
        }
        while (this.customModelRoot.children.length > 0) {
            this.customModelRoot.remove(this.customModelRoot.children[0]);
        }
        const box = new THREE.Box3().setFromObject(gltfScene);
        const size = new THREE.Vector3();
        box.getSize(size);
        const maxDim = Math.max(size.x, size.z) || 1;
        const scale = 7.2 / maxDim;
        gltfScene.scale.setScalar(scale);

        box.setFromObject(gltfScene);
        const center = new THREE.Vector3();
        box.getCenter(center);
        gltfScene.position.set(-center.x, -box.min.y, -center.z);

        gltfScene.traverse(obj => {
            if (obj.isMesh) {
                obj.castShadow = true;
                obj.receiveShadow = true;
                obj.userData.isBuilding = true;
            }
        });
        this.customModelRoot.add(gltfScene);
        this.intactGroup.visible = false;
        if (this.groundSandbags) this.groundSandbags.visible = false;
        this.customModelRoot.visible = true;
        this.usesDynamicShadow = true;
        this.shadowDirty = true;
    }

    restoreDefaultModel() {
        if (this.customModelRoot) {
            while (this.customModelRoot.children.length > 0) {
                this.customModelRoot.remove(this.customModelRoot.children[0]);
            }
            this.customModelRoot.visible = false;
        }
        this.intactGroup.visible = this.state < 2;
        if (this.groundSandbags) this.groundSandbags.visible = true;
        this.usesDynamicShadow = false;
        this.shadowDirty = true;
    }

    getTargetWorldPosition() {
        return new THREE.Vector3(this.x, this.getGroundHeight(this.x, this.z) + 1.45, this.z);
    }

    takeDamage(amount) {
        if (this.state === 2) return;
        this.health = Math.max(0, this.health - amount);
        this.shadowDirty = true;

        const ensureDamagedTex = () => {
            if (!this.damagedWallTex) {
                this.damagedWallTex = ProceduralTextures.createBakedStuccoWallTexture(true, this.hdWallsApplied ? 512 : 128);
                if (this.ruinMat) {
                    this.ruinMat.map = this.damagedWallTex;
                    this.ruinMat.needsUpdate = true;
                }
            }
        };

        if (this.health <= 0) {
            ensureDamagedTex();
            this.state = 2;
            this.intactGroup.visible = false;
            if (this.customModelRoot) this.customModelRoot.visible = false;
            this.ruinsGroup.visible = true;
        } else if (this.health <= 50 && this.state === 0) {
            ensureDamagedTex();
            this.state = 1;
            this.wallMat.map = this.damagedWallTex;
            this.wallMat.needsUpdate = true;
            this.flagGroup.rotation.z = 0.24;
            this.dishesGroup.rotation.z = -0.34;
            this.canopyGroup.rotation.set(0.1, 0, -0.08);
        }
    }

    reset() {
        this.health = this.maxHealth;
        this.shadowDirty = true;
        this.state = 0;
        const hasCustom = this.customModelRoot && this.customModelRoot.children.length > 0;
        this.intactGroup.visible = !hasCustom;
        if (this.groundSandbags) this.groundSandbags.visible = !hasCustom;
        if (this.customModelRoot) this.customModelRoot.visible = hasCustom;
        this.ruinsGroup.visible = false;
        this.wallMat.map = this.healthyWallTex;
        this.wallMat.needsUpdate = true;
        this.flagGroup.rotation.set(0, 0, 0);
        this.dishesGroup.rotation.set(0, 0, 0);
        this.canopyGroup.rotation.set(0, 0, 0);
    }

    update(dt, effects) {
        if (this.state < 2 && this.flagTimeUniform) {
            this.flagTime += dt * 4.2;
            this.flagTimeUniform.value = this.flagTime;
        }

        if (this.state >= 1 && effects) {
            this.smokeTimer -= dt;
            if (this.smokeTimer <= 0) {
                this.smokeTimer = this.state === 2 ? 0.24 : 0.42;
                effects.spawnParticle(
                    this.x + (Math.random() - 0.5) * 1.3,
                    this.getGroundHeight(this.x, this.z) + (this.state === 2 ? 0.8 : 2.3),
                    this.z + (Math.random() - 0.5) * 1.3,
                    0.42, 1.35 + Math.random() * 0.5, -0.22,
                    this.state === 2 ? 0x26211c : 0x484038,
                    0.85, 3.3, 2.0, 0.5
                );
            }
        }
    }

    // ترقية جدران المبنى إلى دقة عالية 512×512 في الخلفية
    upgradeWallsToHD() {
        this.hdWallsApplied = true;
        const hdHealthy = ProceduralTextures.createBakedStuccoWallTexture(false, 512);
        const oldHealthy = this.healthyWallTex;
        this.healthyWallTex = hdHealthy;
        if (this.state === 0) {
            this.wallMat.map = hdHealthy;
            this.wallMat.needsUpdate = true;
        }
        if (this.ruinMat && !this.damagedWallTex) {
            this.ruinMat.map = hdHealthy;
            this.ruinMat.needsUpdate = true;
        }
        if (oldHealthy) oldHealthy.dispose();

        if (this.damagedWallTex) {
            const hdDamaged = ProceduralTextures.createBakedStuccoWallTexture(true, 512);
            const oldDmg = this.damagedWallTex;
            this.damagedWallTex = hdDamaged;
            if (this.state >= 1) {
                this.wallMat.map = hdDamaged;
                this.wallMat.needsUpdate = true;
            }
            if (this.ruinMat) {
                this.ruinMat.map = hdDamaged;
                this.ruinMat.needsUpdate = true;
            }
            if (oldDmg) oldDmg.dispose();
        }
    }

    // ترقية تفاصيل المبنى (الأخشاب، أكياس الرمل، الأطباق، المظلة، العلم) إلى 256×256 في الخلفية
    upgradePropsToHD() {
        const swap = (mat, newTex) => {
            if (!mat) return;
            const old = mat.map;
            mat.map = newTex;
            mat.needsUpdate = true;
            if (old) old.dispose();
        };
        swap(this.propsMat, ProceduralTextures.createWeatheredPropsTexture(256));
        swap(this.bagMat, ProceduralTextures.createSandbagTexture(256));
        swap(this.dishMat, ProceduralTextures.createSmoothMetalTexture(256));
        swap(this.canopyMat, ProceduralTextures.createCanopyTexture(256));
        swap(this.flagMat, ProceduralTextures.createTatteredFlagTexture(256));
    }
};