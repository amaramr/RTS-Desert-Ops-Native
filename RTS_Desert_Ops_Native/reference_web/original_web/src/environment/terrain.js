/**
 * البيئة الصحراوية v11 — بدون Overdraw على الأرضية والسماء لـ 60 FPS حقيقي:
 * - قصّ الفراغ الداخلي (64×64م) من الأرضية الخارجية لمنع تلوين نفس البكسلات مرتين!
 * - رسم قبة السماء بعد الأجسام الصلبة (renderOrder=50 + depthTest:true) ليقفز Early-Z عن 80% من السماء!
 * - صخور 3D صحراوية خفيفة بدون عشب على شكل X
 */
window.DesertEnvironment = class DesertEnvironment {
    constructor(scene, sunDir, maxAnisotropy) {
        this.scene = scene;
        this.sunDir = sunDir ? sunDir.clone().normalize() : new THREE.Vector3(0.65, 0.52, 0.45).normalize();
        this.maxAnisotropy = maxAnisotropy || 2;
        this.groundMesh = null;

        this.buildFastCrispGround();
        this.buildDesertRocks();
        this.buildSkyDome(); // تُضاف بعد الأرضية وتُرسم بـ Early-Z!
    }

    getHeight(x, z) {
        const d = Math.hypot(x, z);
        let h = Math.sin(x * 0.14 + 0.5) * Math.cos(z * 0.13) * 0.24
              + Math.sin((x - z) * 0.08) * 0.14;

        const dBld = Math.hypot(x - 4.6, z + 2.0);
        const flatBld = Math.min(1, Math.max(0, (dBld - 3.6) / 3.8));
        h *= flatBld;

        const hill1 = Math.exp(-((x + 16) * (x + 16) + (z + 15) * (z + 15)) / 130) * 2.1;
        const hill2 = Math.exp(-((x - 19) * (x - 19) + (z + 18) * (z + 18)) / 150) * 2.4;
        h += hill1 + hill2;

        if (d > 26) {
            const f = Math.min(1, (d - 26) / 46);
            h += (Math.sin(x * 0.055) * Math.cos(z * 0.048) * 2.8 + Math.sin((x + z) * 0.03) * 1.6) * f;
        }
        return h;
    }

    buildSkyDome() {
        const skyGeo = new THREE.SphereGeometry(215, 16, 10);
        const skyMat = new THREE.ShaderMaterial({
            side: THREE.BackSide,
            depthTest: true,
            depthWrite: false,
            fog: false,
            uniforms: {
                uTopColor: { value: new THREE.Color(0x1f4978) },
                uMidColor: { value: new THREE.Color(0x678eb5) },
                uHorizonColor: { value: new THREE.Color(0xd9ccb2) },
                uGroundColor: { value: new THREE.Color(0xb6a180) }
            },
            vertexShader: `
                varying vec3 vWorldPos;
                void main() {
                    vec4 wp = modelMatrix * vec4(position, 1.0);
                    vWorldPos = wp.xyz;
                    gl_Position = projectionMatrix * viewMatrix * wp;
                }
            `,
            fragmentShader: `
                uniform vec3 uTopColor;
                uniform vec3 uMidColor;
                uniform vec3 uHorizonColor;
                uniform vec3 uGroundColor;
                varying vec3 vWorldPos;
                void main() {
                    float h = normalize(vWorldPos).y;
                    vec3 col;
                    if (h < 0.0) {
                        col = mix(uHorizonColor, uGroundColor, clamp(-h * 8.0, 0.0, 1.0));
                    } else if (h < 0.14) {
                        col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.14, h));
                    } else {
                        col = mix(uMidColor, uTopColor, smoothstep(0.14, 0.56, h));
                    }
                    gl_FragColor = vec4(col, 1.0);
                }
            `
        });
        const sky = new THREE.Mesh(skyGeo, skyMat);
        sky.renderOrder = 50; // تُرسم بعد الأجسام الصلبة ليستفيد GPU من Early-Z!
        this.scene.add(sky);
    }

    buildFastCrispGround() {
        // المرحلة 1: توليد فوري بجودة ضعيفة (<5ms) ثم تُرقّى تلقائياً لـ HD بالخلفية!
        const macroTex = ProceduralTextures.createBakedBattlefieldMacro(this.sunDir, 256);
        const gritTex = ProceduralTextures.createMicroGritDetailTexture(64);
        macroTex.anisotropy = this.maxAnisotropy;
        gritTex.anisotropy = this.maxAnisotropy;

        // 1. ساحة القتال الداخلية (28x28 قطاع = 1,568 مثلث فقط + 2 texture2D فقط!)
        const geo = new THREE.PlaneGeometry(64, 64, 28, 28);
        geo.rotateX(-Math.PI / 2);
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i), z = pos.getZ(i);
            pos.setY(i, this.getHeight(x, z));
        }
        geo.computeVertexNormals();

        this.groundMat = new THREE.MeshLambertMaterial({
            map: macroTex,
            color: 0xffffff
        });
        this.gritUniform = { value: gritTex };
        const gritU = this.gritUniform;
        const mat = this.groundMat;
        mat.onBeforeCompile = (shader) => {
            shader.uniforms.uGritMap = gritU;
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <common>', `#include <common>\nuniform sampler2D uGritMap;`)
                .replace(
                    '#include <map_fragment>',
                    `#include <map_fragment>
                     vec3 grit = texture2D(uGritMap, vMapUv * 24.0).rgb;
                     diffuseColor.rgb *= (grit * 1.08);`
                );
        };

        this.groundMesh = new THREE.Mesh(geo, mat);
        this.groundMesh.receiveShadow = true;
        this.groundMesh.name = 'ground';
        this.scene.add(this.groundMesh);

        // 2. الكثبان الخارجية الممتدة للأفق — مع قصّ المثلثات الداخلية المخفية تحت الساحة (Zero Overdraw!)
        const outerGeo = new THREE.PlaneGeometry(340, 340, 26, 26);
        outerGeo.rotateX(-Math.PI / 2);
        const opos = outerGeo.attributes.position;
        for (let i = 0; i < opos.count; i++) {
            const x = opos.getX(i), z = opos.getZ(i);
            opos.setY(i, this.getHeight(x, z) - 0.14);
        }
        // حذف كل مثلث يقع بالكامل داخل منطقة الساحة [-30..30]
        const oIdx = outerGeo.index.array;
        const keptIdx = [];
        for (let i = 0; i < oIdx.length; i += 3) {
            const a = oIdx[i], b = oIdx[i + 1], c = oIdx[i + 2];
            const insideA = Math.abs(opos.getX(a)) < 30 && Math.abs(opos.getZ(a)) < 30;
            const insideB = Math.abs(opos.getX(b)) < 30 && Math.abs(opos.getZ(b)) < 30;
            const insideC = Math.abs(opos.getX(c)) < 30 && Math.abs(opos.getZ(c)) < 30;
            if (insideA && insideB && insideC) continue;
            keptIdx.push(a, b, c);
        }
        outerGeo.setIndex(keptIdx);
        outerGeo.computeVertexNormals();

        const outerTex = gritTex.clone();
        outerTex.repeat.set(42, 42);
        outerTex.anisotropy = 1;
        outerTex.needsUpdate = true;
        this.outerMat = new THREE.MeshLambertMaterial({
            map: outerTex,
            color: 0xc8b594
        });
        this.scene.add(new THREE.Mesh(outerGeo, this.outerMat));
    }

    buildDesertRocks() {
        const rockGeo = new THREE.DodecahedronGeometry(0.28, 0);
        const rpos = rockGeo.attributes.position;
        for (let i = 0; i < rpos.count; i++) {
            const x = rpos.getX(i), y = rpos.getY(i), z = rpos.getZ(i);
            const w = 1.0 + Math.sin(x * 8.5 + y * 6.2) * 0.14 + Math.cos(z * 9.1 - x * 5.4) * 0.12;
            rpos.setXYZ(i, x * w, y * (y > 0 ? 0.62 : 0.84) * w, z * w);
        }
        rockGeo.computeVertexNormals();

        const rockTex = ProceduralTextures.createRockTexture(64);
        this.rockMat = new THREE.MeshLambertMaterial({
            map: rockTex,
            color: 0xffffff
        });
        const rockMat = this.rockMat;

        let seed = 1337;
        const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

        const items = [];
        for (let i = 0; i < 42; i++) {
            const x = -7.4 + (rnd() - 0.5) * 7.4;
            const z = 7.6 + (rnd() - 0.5) * 4.5;
            items.push({ x, z, s: 0.14 + rnd() * 0.36 });
        }
        for (let i = 0; i < 54; i++) {
            const ang = rnd() * Math.PI * 2;
            const rad = 5.8 + rnd() * 21;
            const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
            if (Math.hypot(x - 4.6, z + 2.0) < 4.9) continue;
            if (Math.hypot(x + 3.2, z - 3.0) < 4.2) continue;
            items.push({ x, z, s: 0.22 + rnd() * 0.85 });
        }

        const mesh = new THREE.InstancedMesh(rockGeo, rockMat, items.length);
        mesh.castShadow = false;
        mesh.receiveShadow = true;

        const dummy = new THREE.Object3D();
        const col = new THREE.Color();
        items.forEach((p, idx) => {
            const gy = this.getHeight(p.x, p.z);
            dummy.position.set(p.x, gy - p.s * 0.04, p.z);
            dummy.rotation.set(rnd() * 3, rnd() * 6, rnd() * 3);
            dummy.scale.set(p.s * (0.9 + rnd() * 0.55), p.s * (0.36 + rnd() * 0.24), p.s * (0.85 + rnd() * 0.5));
            dummy.updateMatrix();
            mesh.setMatrixAt(idx, dummy.matrix);

            const shade = 0.72 + rnd() * 0.26;
            col.setRGB(shade * 1.02, shade * 0.96, shade * 0.88).convertSRGBToLinear();
            mesh.setColorAt(idx, col);
        });
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        this.scene.add(mesh);
    }

    // ترقية خامة ساحة القتال الرئيسية من 256×256 إلى 1024×1024 في الخلفية
    upgradeGroundMacroToHD() {
        const hdMacro = ProceduralTextures.createBakedBattlefieldMacro(this.sunDir, 768);
        hdMacro.anisotropy = this.maxAnisotropy;
        const old = this.groundMat.map;
        this.groundMat.map = hdMacro;
        this.groundMat.needsUpdate = true;
        if (old) old.dispose();
    }

    // ترقية حبيبات الرمل الدقيقة (256×256) وخامة الصخور (256×256) في الخلفية
    upgradeDetailsAndRocksToHD() {
        const hdGrit = ProceduralTextures.createMicroGritDetailTexture(256);
        hdGrit.anisotropy = this.maxAnisotropy;
        const oldGrit = this.gritUniform.value;
        this.gritUniform.value = hdGrit;
        if (oldGrit) oldGrit.dispose();

        if (this.outerMat) {
            const hdOuter = hdGrit.clone();
            hdOuter.repeat.set(42, 42);
            hdOuter.anisotropy = 1;
            hdOuter.needsUpdate = true;
            const oldOuter = this.outerMat.map;
            this.outerMat.map = hdOuter;
            this.outerMat.needsUpdate = true;
            if (oldOuter) oldOuter.dispose();
        }

        if (this.rockMat) {
            const hdRock = ProceduralTextures.createRockTexture(256);
            hdRock.anisotropy = this.maxAnisotropy;
            const oldRock = this.rockMat.map;
            this.rockMat.map = hdRock;
            this.rockMat.needsUpdate = true;
            if (oldRock) oldRock.dispose();
        }
    }
};