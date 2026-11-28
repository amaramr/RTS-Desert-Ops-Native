/**
 * مولّد الخامات متعدد الدقة (v15 — يدعم التحميل السريع بالجودة الضعيفة ثم الترقية التلقائية للـ HD)
 */
window.ProceduralTextures = (function () {
    function mulberry32(seed) {
        let a = seed >>> 0;
        return function () {
            a |= 0;
            a = (a + 0x6D2B79F5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function createCanvas(w, h) {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        return c;
    }

    function finishColorTexture(canvas, repeatX, repeatY, clamp) {
        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
        tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
        if (!clamp && repeatX && repeatY) tex.repeat.set(repeatX, repeatY);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 2;
        tex.needsUpdate = true;
        return tex;
    }

    function makeTileableNoise(gridN, seed) {
        const rand = mulberry32(seed);
        const grid = new Float32Array(gridN * gridN);
        for (let i = 0; i < grid.length; i++) grid[i] = rand();
        return function sample(u, v, freq) {
            const x = ((u * freq) % gridN + gridN) % gridN;
            const y = ((v * freq) % gridN + gridN) % gridN;
            const x0 = Math.floor(x), y0 = Math.floor(y);
            const x1 = (x0 + 1) % gridN, y1 = (y0 + 1) % gridN;
            const fx = x - x0, fy = y - y0;
            const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
            const a = grid[y0 * gridN + x0] + (grid[y0 * gridN + x1] - grid[y0 * gridN + x0]) * sx;
            const b = grid[y1 * gridN + x0] + (grid[y1 * gridN + x1] - grid[y1 * gridN + x0]) * sx;
            return a + (b - a) * sy;
        };
    }

    function sampleSmoothCurve(pts, samplesPerSegment) {
        const out = [];
        for (let i = 0; i < pts.length - 1; i++) {
            const p0 = pts[Math.max(0, i - 1)];
            const p1 = pts[i];
            const p2 = pts[i + 1];
            const p3 = pts[Math.min(pts.length - 1, i + 2)];
            for (let s = 0; s < samplesPerSegment; s++) {
                const t = s / samplesPerSegment;
                const t2 = t * t, t3 = t2 * t;
                const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
                const z = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
                out.push([x, z]);
            }
        }
        out.push(pts[pts.length - 1]);
        return out;
    }

    // 1. خامة ساحة القتال (Low: 256x256 فورية | HD: 1024x1024 فائقة الوضوح بالخلفية)
    function createBakedBattlefieldMacro(sunDirVec, targetSize) {
        const size = targetSize || 256;
        const isLow = size <= 256;
        const c = createCanvas(size, size);
        const ctx = c.getContext('2d');
        const rand = mulberry32(44112);

        const nSize = isLow ? 64 : 160;
        const nc = createCanvas(nSize, nSize);
        const nctx = nc.getContext('2d');
        const nImg = nctx.createImageData(nSize, nSize);
        const nd = nImg.data;
        const noiseA = makeTileableNoise(24, 88771);
        const noiseB = makeTileableNoise(24, 22991);

        for (let y = 0; y < nSize; y++) {
            const v = y / nSize;
            for (let x = 0; x < nSize; x++) {
                const u = x / nSize;
                const wu = u + (noiseA(u, v, 3) - 0.5) * 0.18;
                const wv = v + (noiseB(u, v, 3) - 0.5) * 0.18;
                const macro = noiseA(wu, wv, 4) * 0.62 + noiseB(wu, wv, 11) * 0.38;
                const idx = (y * nSize + x) * 4;
                nd[idx]     = Math.max(0, Math.min(255, 178 + (macro - 0.5) * 44));
                nd[idx + 1] = Math.max(0, Math.min(255, 160 + (macro - 0.5) * 40));
                nd[idx + 2] = Math.max(0, Math.min(255, 132 + (macro - 0.5) * 34));
                nd[idx + 3] = 255;
            }
        }
        nctx.putImageData(nImg, 0, 0);
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(nc, 0, 0, size, size);

        const hC = isLow ? null : createCanvas(size, size);
        const hctx = hC ? hC.getContext('2d') : null;
        if (hctx) {
            hctx.fillStyle = 'rgb(128,128,128)';
            hctx.fillRect(0, 0, size, size);
        }

        const wx = (x) => ((x + 32) / 64) * size;
        const wz = (z) => ((z + 32) / 64) * size;
        const meterPx = size / 64;

        function paintDirtPatch(cx, cz, rx, rz, rgba, alpha) {
            const g = ctx.createRadialGradient(wx(cx), wz(cz), meterPx * 0.4, wx(cx), wz(cz), rx * meterPx);
            g.addColorStop(0, `rgba(${rgba},${alpha})`);
            g.addColorStop(0.55, `rgba(${rgba},${alpha * 0.48})`);
            g.addColorStop(1, `rgba(${rgba},0)`);
            ctx.save();
            ctx.translate(wx(cx), wz(cz));
            ctx.scale(1, rz / rx);
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.arc(0, 0, rx * meterPx, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
        }

        paintDirtPatch(4.6, -2.0, 8.4, 6.8, '106,92,70', 0.52);
        paintDirtPatch(4.6, -2.0, 4.3, 3.6, '55,46,34', 0.48);
        paintDirtPatch(-7.4, 7.6, 8.5, 5.4, '118,104,82', 0.45);
        paintDirtPatch(-12.5, 4.2, 6.2, 4.4, '124,110,88', 0.35);
        paintDirtPatch(9.2, 2.0, 5.8, 4.4, '118,104,84', 0.35);

        function carveBakedTrack(controlPts, halfGauge, strength) {
            const curve = sampleSmoothCurve(controlPts, isLow ? 10 : 22);
            ctx.save();
            ctx.lineCap = 'round'; ctx.lineJoin = 'round';
            ctx.strokeStyle = `rgba(116, 100, 76, ${0.32 * strength})`;
            ctx.lineWidth = (halfGauge * 2.8) * meterPx;
            ctx.beginPath();
            curve.forEach((p, i) => i === 0 ? ctx.moveTo(wx(p[0]), wz(p[1])) : ctx.lineTo(wx(p[0]), wz(p[1])));
            ctx.stroke();

            for (let side of [-1, 1]) {
                ctx.strokeStyle = `rgba(72, 60, 44, ${0.28 * strength})`;
                ctx.lineWidth = 0.48 * meterPx;
                ctx.beginPath();
                for (let i = 0; i < curve.length; i++) {
                    const p0 = curve[Math.max(0, i - 1)], p1 = curve[Math.min(curve.length - 1, i + 1)];
                    const dx = p1[0] - p0[0], dz = p1[1] - p0[1], len = Math.hypot(dx, dz) || 1;
                    const nx = -dz / len, nz = dx / len;
                    const px = wx(curve[i][0] + nx * halfGauge * side), pz = wz(curve[i][1] + nz * halfGauge * side);
                    if (i === 0) ctx.moveTo(px, pz); else ctx.lineTo(px, pz);
                }
                ctx.stroke();

                if (hctx) {
                    for (let edgeOff of [-0.32, 0.32]) {
                        hctx.save();
                        hctx.lineCap = 'round'; hctx.lineJoin = 'round';
                        hctx.strokeStyle = `rgba(205, 205, 205, ${0.42 * strength})`;
                        hctx.lineWidth = 0.22 * meterPx;
                        hctx.beginPath();
                        for (let i = 0; i < curve.length; i++) {
                            const p0 = curve[Math.max(0, i - 1)], p1 = curve[Math.min(curve.length - 1, i + 1)];
                            const dx = p1[0] - p0[0], dz = p1[1] - p0[1], len = Math.hypot(dx, dz) || 1;
                            const nx = -dz / len, nz = dx / len;
                            const dist = halfGauge * side + edgeOff;
                            const px = wx(curve[i][0] + nx * dist), pz = wz(curve[i][1] + nz * dist);
                            if (i === 0) hctx.moveTo(px, pz); else hctx.lineTo(px, pz);
                        }
                        hctx.stroke(); hctx.restore();
                    }

                    hctx.save();
                    hctx.lineCap = 'round'; hctx.lineJoin = 'round';
                    hctx.strokeStyle = `rgba(74, 74, 74, ${0.54 * strength})`;
                    hctx.lineWidth = 0.46 * meterPx;
                    hctx.beginPath();
                    for (let i = 0; i < curve.length; i++) {
                        const p0 = curve[Math.max(0, i - 1)], p1 = curve[Math.min(curve.length - 1, i + 1)];
                        const dx = p1[0] - p0[0], dz = p1[1] - p0[1], len = Math.hypot(dx, dz) || 1;
                        const nx = -dz / len, nz = dx / len;
                        const px = wx(curve[i][0] + nx * halfGauge * side), pz = wz(curve[i][1] + nz * halfGauge * side);
                        if (i === 0) hctx.moveTo(px, pz); else hctx.lineTo(px, pz);
                    }
                    hctx.stroke(); hctx.restore();

                    let accum = 0;
                    for (let i = 1; i < curve.length; i++) {
                        const seg = Math.hypot(curve[i][0] - curve[i - 1][0], curve[i][1] - curve[i - 1][1]);
                        accum += seg;
                        if (accum >= 0.28) {
                            accum = 0;
                            const dx = curve[i][0] - curve[i - 1][0], dz = curve[i][1] - curve[i - 1][1];
                            const len = Math.hypot(dx, dz) || 1;
                            const nx = -dz / len, nz = dx / len;
                            const cx = curve[i][0] + nx * halfGauge * side;
                            const cz = curve[i][1] + nz * halfGauge * side;
                            hctx.strokeStyle = `rgba(48, 48, 48, ${0.46 * strength})`;
                            hctx.lineWidth = Math.max(1.2, size / 640);
                            hctx.beginPath();
                            hctx.moveTo(wx(cx - nx * 0.2), wz(cz - nz * 0.2));
                            hctx.lineTo(wx(cx + nx * 0.2), wz(cz + nz * 0.2));
                            hctx.stroke();
                        }
                    }
                }
            }
            ctx.restore();
        }

        carveBakedTrack([
            [18, 16.5], [10.8, 11.8], [4.2, 8.0], [-1.8, 4.4],
            [-6.8, 1.2], [-9.4, -2.6], [-8.8, -7.2], [-4.2, -11.4], [3.5, -15.4], [14, -19]
        ], 0.92, 0.72);

        carveBakedTrack([
            [-15, 9.2], [-8.0, 5.8], [-2.8, 3.2], [3.2, 6.0], [11.2, 10.6], [20, 15.2]
        ], 0.90, 0.58);

        const pebbleCount = isLow ? 160 : 1200;
        const pebbleScale = size / 512;
        for (let i = 0; i < pebbleCount; i++) {
            const cluster = i < pebbleCount * 0.42;
            const px = cluster ? wx(-7.4 + (rand() - 0.5) * 10.5) : rand() * size;
            const pz = cluster ? wz(7.6 + (rand() - 0.5) * 7.2) : rand() * size;
            const rad = (0.8 + rand() * (cluster ? 2.0 : 1.3)) * pebbleScale;
            const v = Math.floor(105 + rand() * 68);
            ctx.fillStyle = `rgb(${v},${Math.floor(v * 0.91)},${Math.floor(v * 0.78)})`;
            ctx.fillRect(px, pz, rad * 1.4, rad);
        }

        if (hctx) {
            const colImg = ctx.getImageData(0, 0, size, size);
            const cd = colImg.data;
            const hd = hctx.getImageData(0, 0, size, size).data;
            const sx = sunDirVec ? sunDirVec.x : 0.68;
            const sy = sunDirVec ? sunDirVec.y : 0.54;
            const sz = sunDirVec ? sunDirVec.z : 0.44;
            const invBase = 1.0 / Math.max(0.2, sy);

            for (let y = 1; y < size - 1; y++) {
                const row = y * size;
                for (let x = 1; x < size - 1; x++) {
                    const i = row + x;
                    const cVal = hd[i * 4];
                    const lVal = hd[(i - 1) * 4];
                    const rVal = hd[(i + 1) * 4];
                    const uVal = hd[(i - size) * 4];
                    const dVal = hd[(i + size) * 4];
                    if (lVal === rVal && uVal === dVal && cVal === 128) continue;

                    const dx = (rVal - lVal) * (2.4 / 255.0);
                    const dz = (dVal - uVal) * (2.4 / 255.0);
                    const invL = 1.0 / Math.sqrt(dx * dx + 1.0 + dz * dz);
                    const lit = Math.max(0.18, (-dx * sx + sy - dz * sz) * invL);
                    const f = Math.max(0.70, Math.min(1.26, lit * invBase));
                    const p4 = i * 4;
                    cd[p4]     = Math.min(255, cd[p4] * f);
                    cd[p4 + 1] = Math.min(255, cd[p4 + 1] * f);
                    cd[p4 + 2] = Math.min(255, cd[p4 + 2] * f);
                }
            }
            ctx.putImageData(colImg, 0, 0);
        }

        const edgeGrad = ctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.36, size * 0.5, size * 0.5, size * 0.51);
        edgeGrad.addColorStop(0, 'rgba(178,160,132,0)');
        edgeGrad.addColorStop(1, 'rgba(178,160,132,0.85)');
        ctx.fillStyle = edgeGrad;
        ctx.fillRect(0, 0, size, size);

        return finishColorTexture(c, 1, 1, true);
    }

    // 2. خامة حبيبات الرمل (Low: 64x64 | HD: 256x256)
    function createMicroGritDetailTexture(targetSize) {
        const size = targetSize || 64;
        const c = createCanvas(size, size);
        const ctx = c.getContext('2d');
        const img = ctx.createImageData(size, size);
        const nA = makeTileableNoise(16, 5151);
        const nB = makeTileableNoise(16, 7373);
        const rand = mulberry32(8181);

        for (let y = 0; y < size; y++) {
            const v = y / size;
            for (let x = 0; x < size; x++) {
                const u = x / size;
                const h = nA(u, v, 4) * 0.35 + nB(u, v, 12) * 0.30 + rand() * 0.35;
                let val = 232 + (h - 0.5) * 62;
                if (rand() > 0.96) val -= 38;
                val = Math.max(150, Math.min(255, val));
                const idx = (y * size + x) * 4;
                img.data[idx] = val;
                img.data[idx + 1] = val;
                img.data[idx + 2] = Math.max(145, val - 4);
                img.data[idx + 3] = 255;
            }
        }
        ctx.putImageData(img, 0, 0);
        return finishColorTexture(c, 1, 1, false);
    }

    // 3. خامة جدران المبنى المخبوزة (Low: 128x128 | HD: 512x512)
    function createBakedStuccoWallTexture(damaged, targetSize) {
        const size = targetSize || 128;
        const isLow = size <= 128;
        const sc = size / 384;
        const c = createCanvas(size, size);
        const ctx = c.getContext('2d');
        const hC = isLow ? null : createCanvas(size, size);
        const hctx = hC ? hC.getContext('2d') : null;
        const rand = mulberry32(damaged ? 9921 : 3341);

        ctx.fillStyle = damaged ? '#8e7d66' : '#c0ad90';
        ctx.fillRect(0, 0, size, size);
        if (hctx) {
            hctx.fillStyle = '#a0a0a0';
            hctx.fillRect(0, 0, size, size);
        }

        const blotches = isLow ? 70 : 280;
        for (let i = 0; i < blotches; i++) {
            const x = rand() * size, y = rand() * size, r = (5 + rand() * 24) * sc;
            const light = rand() > 0.52;
            ctx.fillStyle = light
                ? `rgba(232,218,190,${0.04 + rand() * 0.05})`
                : `rgba(54,44,32,${0.045 + rand() * 0.06})`;
            ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
            if (hctx) {
                const hv = light ? 185 : 120;
                hctx.fillStyle = `rgba(${hv},${hv},${hv},0.1)`;
                hctx.beginPath(); hctx.arc(x, y, r * 0.85, 0, Math.PI * 2); hctx.fill();
            }
        }

        const brickPatches = damaged ? 12 : 8;
        for (let i = 0; i < brickPatches; i++) {
            const bx = (16 + rand() * 310) * sc;
            const by = (24 + rand() * 310) * sc;
            const bw = (28 + rand() * 40) * sc;
            const bh = (20 + rand() * 32) * sc;
            if (hctx) {
                hctx.fillStyle = '#484848';
                hctx.beginPath(); hctx.ellipse(bx + bw * 0.5, by + bh * 0.5, bw * 0.55, bh * 0.55, (rand() - 0.5) * 0.5, 0, Math.PI * 2); hctx.fill();
            }
            ctx.save();
            ctx.beginPath(); ctx.ellipse(bx + bw * 0.5, by + bh * 0.5, bw * 0.54, bh * 0.54, (rand() - 0.5) * 0.5, 0, Math.PI * 2); ctx.clip();
            ctx.fillStyle = '#625442'; ctx.fillRect(bx, by, bw, bh);
            const rowH = Math.max(3, 7 * sc), colW = Math.max(6, 14 * sc);
            for (let ry = 0; ry < bh; ry += rowH) {
                const stagger = (Math.floor(ry / rowH) % 2) * (colW * 0.5);
                for (let rx = -colW; rx < bw + colW; rx += colW) {
                    const shade = 122 + Math.floor(rand() * 38);
                    ctx.fillStyle = `rgb(${shade},${Math.floor(shade * 0.79)},${Math.floor(shade * 0.6)})`;
                    ctx.fillRect(bx + rx + stagger + 1, by + ry + 1, colW - 2, rowH - 2);
                    if (hctx) {
                        hctx.fillStyle = '#828282';
                        hctx.fillRect(bx + rx + stagger + 1, by + ry + 1, colW - 2, rowH - 2);
                    }
                }
            }
            ctx.restore();
        }

        const streaks = isLow ? 16 : 55;
        for (let i = 0; i < streaks; i++) {
            const x = rand() * size, h = (30 + rand() * 140) * sc, w = Math.max(1, (1.5 + rand() * 5) * sc);
            const g = ctx.createLinearGradient(x, 0, x, h);
            g.addColorStop(0, 'rgba(42,34,24,0.44)'); g.addColorStop(1, 'rgba(42,34,24,0)');
            ctx.fillStyle = g; ctx.fillRect(x, 0, w, h);
        }
        const bottomDirt = ctx.createLinearGradient(0, size * 0.66, 0, size);
        bottomDirt.addColorStop(0, 'rgba(44,35,24,0)'); bottomDirt.addColorStop(1, 'rgba(38,30,20,0.58)');
        ctx.fillStyle = bottomDirt; ctx.fillRect(0, size * 0.66, size, size * 0.34);

        const crackCnt = isLow ? (damaged ? 12 : 6) : (damaged ? 36 : 16);
        for (let i = 0; i < crackCnt; i++) {
            let cx = rand() * size, cy = rand() * size;
            ctx.strokeStyle = damaged ? 'rgba(22,18,14,0.82)' : 'rgba(48,38,28,0.58)';
            ctx.lineWidth = Math.max(1, (damaged ? 1.5 : 1.0) * sc);
            ctx.beginPath(); ctx.moveTo(cx, cy);
            if (hctx) {
                hctx.strokeStyle = '#141414'; hctx.lineWidth = Math.max(1.2, 2.0 * sc);
                hctx.beginPath(); hctx.moveTo(cx, cy);
            }
            for (let s = 0; s < 5; s++) {
                cx += (rand() - 0.5) * 28 * sc; cy += (rand() - 0.5) * 28 * sc;
                ctx.lineTo(cx, cy);
                if (hctx) hctx.lineTo(cx, cy);
            }
            ctx.stroke();
            if (hctx) hctx.stroke();
        }

        if (damaged) {
            for (let i = 0; i < 8; i++) {
                const x = rand() * size, y = rand() * size, r = (24 + rand() * 54) * sc;
                const g = ctx.createRadialGradient(x, y, 2, x, y, r);
                g.addColorStop(0, 'rgba(18,15,12,0.74)'); g.addColorStop(0.55, 'rgba(38,32,24,0.34)'); g.addColorStop(1, 'rgba(38,32,24,0)');
                ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
            }
        }

        if (hctx) {
            const colImg = ctx.getImageData(0, 0, size, size);
            const cd = colImg.data;
            const hd = hctx.getImageData(0, 0, size, size).data;
            for (let y = 1; y < size - 1; y++) {
                const row = y * size;
                for (let x = 1; x < size - 1; x++) {
                    const i = row + x;
                    const dx = (hd[(i + 1) * 4] - hd[(i - 1) * 4]);
                    const dy = (hd[(i + size) * 4] - hd[(i - size) * 4]);
                    if (dx === 0 && dy === 0) continue;
                    const relief = Math.max(0.74, Math.min(1.24, 1.0 - (dx * 0.55 + dy * 0.72) / 255.0));
                    const p4 = i * 4;
                    cd[p4]     = Math.min(255, cd[p4] * relief);
                    cd[p4 + 1] = Math.min(255, cd[p4 + 1] * relief);
                    cd[p4 + 2] = Math.min(255, cd[p4 + 2] * relief);
                }
            }
            ctx.putImageData(colImg, 0, 0);
        }
        return finishColorTexture(c, 1, 1, false);
    }

    // 4. خامة الصخور الصحراوية (Low: 64 | HD: 256)
    function createRockTexture(targetSize) {
        const size = targetSize || 64;
        const c = createCanvas(size, size);
        const ctx = c.getContext('2d');
        const nA = makeTileableNoise(16, 9191);
        const nB = makeTileableNoise(16, 4242);
        const rand = mulberry32(3131);
        const img = ctx.createImageData(size, size);
        for (let y = 0; y < size; y++) {
            const v = y / size;
            for (let x = 0; x < size; x++) {
                const u = x / size;
                const h = nA(u, v, 4) * 0.50 + nB(u, v, 10) * 0.35 + rand() * 0.15;
                const idx = (y * size + x) * 4;
                img.data[idx]     = Math.max(0, Math.min(255, 132 + (h - 0.5) * 68));
                img.data[idx + 1] = Math.max(0, Math.min(255, 117 + (h - 0.5) * 60));
                img.data[idx + 2] = Math.max(0, Math.min(255, 96 + (h - 0.5) * 48));
                img.data[idx + 3] = 255;
            }
        }
        ctx.putImageData(img, 0, 0);
        return finishColorTexture(c, 1, 1, false);
    }

    // 5. خامة الأخشاب والزنك والصناديق (Low: 64 | HD: 256)
    function createWeatheredPropsTexture(targetSize) {
        const size = targetSize || 64;
        const sc = size / 128;
        const c = createCanvas(size, size);
        const ctx = c.getContext('2d');
        const rand = mulberry32(6123);
        ctx.fillStyle = '#8b806e';
        ctx.fillRect(0, 0, size, size);
        const step = Math.max(3, Math.round(6 * sc));
        for (let y = 0; y < size; y += step) {
            ctx.fillStyle = ((y / step) % 2 === 0) ? 'rgba(42,35,26,0.22)' : 'rgba(205,192,168,0.1)';
            ctx.fillRect(0, y, size, Math.max(1, 2.5 * sc));
        }
        const spots = size <= 64 ? 28 : 95;
        for (let i = 0; i < spots; i++) {
            const x = rand() * size, y = rand() * size, r = (4 + rand() * 16) * sc;
            ctx.fillStyle = rand() > 0.6
                ? `rgba(108,66,38,${0.12 + rand() * 0.16})`
                : `rgba(48,42,34,${0.08 + rand() * 0.14})`;
            ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        }
        return finishColorTexture(c, 1, 1, false);
    }

    // 6. خامة معدن مدهون ومغبر لصحني الستلايت (Low: 64 | HD: 256)
    function createSmoothMetalTexture(targetSize) {
        const size = targetSize || 64;
        const sc = size / 128;
        const c = createCanvas(size, size);
        const ctx = c.getContext('2d');
        const rand = mulberry32(9104);
        ctx.fillStyle = '#a39986';
        ctx.fillRect(0, 0, size, size);
        const spots = size <= 64 ? 30 : 100;
        for (let i = 0; i < spots; i++) {
            const x = rand() * size, y = rand() * size, r = (5 + rand() * 18) * sc;
            ctx.fillStyle = rand() > 0.72
                ? `rgba(116,74,44,${0.08 + rand() * 0.12})`
                : `rgba(56,50,40,${0.05 + rand() * 0.10})`;
            ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        }
        return finishColorTexture(c, 1, 1, false);
    }

    // 7. خامة أكياس الرمل المنسوجة (Low: 64 | HD: 256)
    function createSandbagTexture(targetSize) {
        const size = targetSize || 64;
        const sc = size / 128;
        const c = createCanvas(size, size);
        const ctx = c.getContext('2d');
        const rand = mulberry32(7731);
        const grad = ctx.createLinearGradient(0, 0, 0, size);
        grad.addColorStop(0, '#ae9977');
        grad.addColorStop(0.48, '#978363');
        grad.addColorStop(0.84, '#6a5a41');
        grad.addColorStop(1, '#443928');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, size, size);

        const weave = Math.max(2, Math.round(3 * sc));
        for (let y = 0; y < size; y += weave) {
            ctx.fillStyle = ((y / weave) % 2 === 0) ? 'rgba(46,36,24,0.22)' : 'rgba(220,204,172,0.1)';
            ctx.fillRect(0, y, size, Math.max(1, 1.5 * sc));
        }
        for (let x = 0; x < size; x += weave) {
            ctx.fillStyle = ((x / weave) % 2 === 0) ? 'rgba(46,36,24,0.18)' : 'rgba(220,204,172,0.08)';
            ctx.fillRect(x, 0, Math.max(1, 1.5 * sc), size);
        }
        for (let i = 0; i < 10; i++) {
            const y = (14 + rand() * 100) * sc;
            const midY = y + (rand() - 0.5) * 18 * sc;
            ctx.strokeStyle = 'rgba(38,30,20,0.46)'; ctx.lineWidth = Math.max(1.2, 2.0 * sc);
            ctx.beginPath(); ctx.moveTo(0, y);
            ctx.quadraticCurveTo(size * 0.5, midY, size, y + (rand() - 0.5) * 10 * sc);
            ctx.stroke();
        }
        return finishColorTexture(c, 1, 1, false);
    }

    // 8. العلم الممزق (Low: 64x32 | HD: 256x128)
    function createTatteredFlagTexture(targetW) {
        const w = targetW || 64;
        const h = Math.round(w * 0.5);
        const sc = w / 128;
        const c = createCanvas(w, h);
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, w, h);
        ctx.beginPath();
        ctx.moveTo(0, 3 * sc); ctx.lineTo(w - 8 * sc, 5 * sc); ctx.lineTo(w - 23 * sc, 13 * sc); ctx.lineTo(w - 5 * sc, 21 * sc);
        ctx.lineTo(w - 32 * sc, 29 * sc); ctx.lineTo(w - 12 * sc, 38 * sc); ctx.lineTo(w - 26 * sc, 47 * sc); ctx.lineTo(w - 7 * sc, 57 * sc);
        ctx.lineTo(0, h - 3 * sc); ctx.closePath();
        const grad = ctx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, '#363f30'); grad.addColorStop(0.5, '#495240'); grad.addColorStop(1, '#2b3226');
        ctx.fillStyle = grad; ctx.fill();
        for (let x = 10 * sc; x < w; x += 19 * sc) { ctx.fillStyle = 'rgba(0,0,0,0.14)'; ctx.fillRect(x, 0, 7 * sc, h); }
        ctx.strokeStyle = 'rgba(186, 172, 130, 0.38)'; ctx.lineWidth = Math.max(1.5, 2 * sc);
        ctx.beginPath(); ctx.arc(w * 0.4, h * 0.5, 11 * sc, 0, Math.PI * 2); ctx.stroke();
        return finishColorTexture(c, 1, 1, true);
    }

    // 9. قماش المظلة (Low: 64 | HD: 256)
    function createCanopyTexture(targetSize) {
        const size = targetSize || 64;
        const sc = size / 128;
        const c = createCanvas(size, size);
        const ctx = c.getContext('2d');
        const rand = mulberry32(5521);
        ctx.fillStyle = '#9c8a6c'; ctx.fillRect(0, 0, size, size);
        for (let x = 0; x < size; x += 13 * sc) {
            ctx.fillStyle = 'rgba(54,45,32,0.26)'; ctx.fillRect(x, 0, 4.5 * sc, size);
        }
        for (let i = 0; i < 30; i++) {
            ctx.fillStyle = `rgba(48,38,26,${0.05 + rand() * 0.12})`;
            ctx.beginPath(); ctx.arc(rand() * size, rand() * size, (4 + rand() * 14) * sc, 0, Math.PI * 2); ctx.fill();
        }
        const g = ctx.createLinearGradient(0, 0, 0, size);
        g.addColorStop(0, 'rgba(36,28,20,0.52)'); g.addColorStop(0.55, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(40,32,22,0.44)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
        return finishColorTexture(c, 1, 1, false);
    }

    // 10. ظل التلامس الناعم
    function createContactShadowTexture() {
        const size = 64;
        const c = createCanvas(size, size);
        const ctx = c.getContext('2d');
        const g = ctx.createRadialGradient(32, 32, 6, 32, 32, 30);
        g.addColorStop(0, 'rgba(18,14,10,0.74)');
        g.addColorStop(0.55, 'rgba(22,18,12,0.42)');
        g.addColorStop(1, 'rgba(22,18,12,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
        return new THREE.CanvasTexture(c);
    }

    // 11. جزيء الدخان والانفجار الناعم
    function createSoftParticleTexture() {
        const size = 64;
        const c = createCanvas(size, size);
        const ctx = c.getContext('2d');
        const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
        g.addColorStop(0, 'rgba(255,255,255,0.92)');
        g.addColorStop(0.45, 'rgba(235,224,204,0.52)');
        g.addColorStop(1, 'rgba(210,198,175,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
        return new THREE.CanvasTexture(c);
    }

    // 12. الشعار العسكري المتآكل للجدار الجانبي
    function createWallStencilTexture() {
        const size = 64;
        const c = createCanvas(size, size);
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, size, size);
        ctx.fillStyle = 'rgba(138, 42, 34, 0.72)';
        ctx.beginPath(); ctx.arc(32, 32, 21, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(205, 190, 160, 0.55)';
        ctx.beginPath(); ctx.moveTo(32, 17); ctx.lineTo(41, 42); ctx.lineTo(23, 42); ctx.closePath(); ctx.fill();
        ctx.globalCompositeOperation = 'destination-out';
        const rand = mulberry32(4141);
        for (let i = 0; i < 25; i++) {
            ctx.fillStyle = `rgba(0,0,0,${0.3 + rand() * 0.5})`;
            ctx.beginPath(); ctx.arc(rand() * size, rand() * size, 1.5 + rand() * 4.5, 0, Math.PI * 2); ctx.fill();
        }
        return finishColorTexture(c, 1, 1, true);
    }


    // 13. خريطة بيئة صحراوية خفيفة (64x64 CubeTexture) لمنح درع T-90 انعكاساً معدنياً طبيعياً
    function createDesertEnvCubeMap() {
        const size = 64;
        const makeFace = (type) => {
            const c = createCanvas(size, size);
            const ctx = c.getContext('2d');
            if (type === 'py') {
                const g = ctx.createRadialGradient(size * 0.65, size * 0.35, 2, size * 0.5, size * 0.5, size * 0.8);
                g.addColorStop(0, '#fff7df');
                g.addColorStop(0.35, '#8bb3d9');
                g.addColorStop(1, '#3b6ca1');
                ctx.fillStyle = g;
                ctx.fillRect(0, 0, size, size);
            } else if (type === 'ny') {
                ctx.fillStyle = '#b49b74';
                ctx.fillRect(0, 0, size, size);
            } else {
                const g = ctx.createLinearGradient(0, 0, 0, size);
                g.addColorStop(0.0, '#4674a6');
                g.addColorStop(0.38, '#a6bfd4');
                g.addColorStop(0.50, '#ece0c7');
                g.addColorStop(0.56, '#cdb58e');
                g.addColorStop(1.0, '#9f8763');
                ctx.fillStyle = g;
                ctx.fillRect(0, 0, size, size);
                if (type === 'px' || type === 'pz') {
                    const sg = ctx.createRadialGradient(size * 0.5, size * 0.34, 1, size * 0.5, size * 0.34, size * 0.32);
                    sg.addColorStop(0, 'rgba(255,248,220,0.85)');
                    sg.addColorStop(1, 'rgba(255,248,220,0)');
                    ctx.fillStyle = sg;
                    ctx.fillRect(0, 0, size, size);
                }
            }
            return c;
        };
        const cubeTex = new THREE.CubeTexture([
            makeFace('px'), makeFace('nx'),
            makeFace('py'), makeFace('ny'),
            makeFace('pz'), makeFace('nz')
        ]);
        cubeTex.colorSpace = THREE.SRGBColorSpace;
        cubeTex.needsUpdate = true;
        return cubeTex;
    }

    // 14. ظل المبنى العسكري المخبوز مسبقاً (Baked Soft Directional + AO Shadow — صفر حمل GPU!)
    // يتطابق تماماً مع اتجاه الشمس sunOffset(18,20,13) وتدوير المبنى (-0.34 rad)
    function createBakedBuildingShadowTexture(isRuins) {
        const size = 256;
        const c = createCanvas(size, size);
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, size, size);

        // خريطة الإحداثيات المحلية للمبنى: 14م × 12م حول مركز المبنى
        const planeW = 14.0, planeH = 12.0;
        const toX = (lx) => ((lx + planeW * 0.5) / planeW) * size;
        const toY = (lz) => ((lz + planeH * 0.5) / planeH) * size;
        const sX = size / planeW;
        const sY = size / planeH;

        // متجه امتداد الظل المحلي (متطابق مع الشمس 18,20,13 بعد تدوير المبنى -0.34)
        const dirX = -0.96;
        const dirZ = -0.28;
        const lenScale = 1.10;

        // دالة إسقاط ظل ناعم لكتلة معمارية
        const castSoftBlock = (cx, cz, w, d, h, alpha) => {
            const ox = dirX * h * lenScale;
            const oz = dirZ * h * lenScale;
            // طبقات متدرجة لصناعة حافة ظل طبيعية ناعمة (Penumbra)
            const steps = 4;
            for (let s = 0; s < steps; s++) {
                const t = (s + 1) / steps;
                const pad = 0.14 + t * 0.24;
                const a = alpha * (0.42 / steps);
                ctx.fillStyle = `rgba(38, 29, 19, ${a.toFixed(3)})`;
                ctx.beginPath();
                const bx = cx + ox * t, bz = cz + oz * t;
                const rx = (w * 0.5 + pad) * sX;
                const ry = (d * 0.5 + pad) * sY;
                ctx.roundRect
                    ? ctx.roundRect(toX(bx) - rx, toY(bz) - ry, rx * 2, ry * 2, Math.min(rx, ry) * 0.45)
                    : ctx.rect(toX(bx) - rx, toY(bz) - ry, rx * 2, ry * 2);
                ctx.fill();
            }
        };

        // 1. ظل تلامس ناعم (Ambient Occlusion) تحت القاعدة وأكياس الرمل
        const aoGrad = ctx.createRadialGradient(toX(0), toY(0.2), 1.4 * sX, toX(0), toY(0.2), (isRuins ? 3.8 : 4.6) * sX);
        aoGrad.addColorStop(0, 'rgba(34, 26, 17, 0.52)');
        aoGrad.addColorStop(0.62, 'rgba(38, 29, 19, 0.22)');
        aoGrad.addColorStop(1, 'rgba(38, 29, 19, 0)');
        ctx.fillStyle = aoGrad;
        ctx.fillRect(0, 0, size, size);

        if (isRuins) {
            castSoftBlock(0, 0, 4.7, 4.1, 0.65, 0.62);
            castSoftBlock(-1.1, -1.6, 2.2, 0.6, 1.35, 0.55);
            castSoftBlock(1.9, -0.3, 0.6, 2.2, 1.05, 0.52);
        } else {
            // الكتلة الرئيسية للمبنى + غرفة السطح + المظلة + أكياس الرمل + الصناديق الجانبية
            castSoftBlock(0.0, -0.1, 4.5, 3.8, 2.55, 0.72);
            castSoftBlock(-0.62, -0.35, 2.2, 1.9, 3.65, 0.42);
            castSoftBlock(-1.33, 2.45, 1.9, 1.4, 1.95, 0.48);
            castSoftBlock(1.65, 2.98, 2.1, 0.75, 0.85, 0.46);
            castSoftBlock(-1.6, 3.16, 2.0, 0.75, 0.68, 0.44);
            castSoftBlock(2.8, 0.2, 1.3, 2.0, 1.1, 0.44);
            castSoftBlock(-2.85, -0.2, 1.1, 2.2, 0.85, 0.40);
        }

        // تنعيم إضافي للحواف في متصفحات الهواتف لظل ناعم طبيعي
        const blurC = createCanvas(size, size);
        const bctx = blurC.getContext('2d');
        bctx.clearRect(0, 0, size, size);
        if (typeof bctx.filter === 'string') {
            bctx.filter = 'blur(4.5px)';
            bctx.drawImage(c, 0, 0);
            bctx.filter = 'none';
            bctx.globalAlpha = 0.55;
            bctx.drawImage(c, 0, 0);
        } else {
            bctx.drawImage(c, 0, 0);
        }

        const tex = new THREE.CanvasTexture(blurC);
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        return tex;
    }

    return {
        createDesertEnvCubeMap,
        createBakedBuildingShadowTexture,
        createBakedBattlefieldMacro,
        createMicroGritDetailTexture,
        createBakedStuccoWallTexture,
        createRockTexture,
        createWeatheredPropsTexture,
        createSmoothMetalTexture,
        createSandbagTexture,
        createTatteredFlagTexture,
        createCanopyTexture,
        createContactShadowTexture,
        createSoftParticleTexture,
        createWallStencilTexture
    };
})();
