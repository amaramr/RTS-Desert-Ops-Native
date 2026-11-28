/**
 * أداة دمج المجسمات الهندسية + تشويه عضوي للحواف + Baked Vertex AO
 */
window.GeometryUtils = (function () {
    let _tmpColor = null;

    function createWeatheredBox(w, h, d, segX, segY, segZ, jitterAmt, seed) {
        const geo = new THREE.BoxGeometry(w, h, d, segX || 3, segY || 3, segZ || 3);
        const pos = geo.attributes.position;
        const j = jitterAmt || 0.04;
        const s = seed || 17;

        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
            const baseFactor = Math.min(1, Math.max(0, (y + h * 0.5) / 0.35));
            const edgeX = Math.abs(x) > w * 0.45 ? 1 : 0.4;
            const edgeZ = Math.abs(z) > d * 0.45 ? 1 : 0.4;
            const edgeFactor = Math.max(edgeX, edgeZ);

            const n1 = Math.sin(x * 3.7 + y * 5.1 + z * 2.9 + s) * Math.cos(y * 3.3 - z * 4.7 + s * 0.5);
            const n2 = Math.sin(x * 7.3 - z * 6.1 + s * 1.7) * Math.cos(x * 4.1 + y * 6.7);
            const n3 = Math.cos(z * 5.9 + y * 4.3 - x * 3.1 + s * 2.3);
            const topRound = (y > h * 0.45) ? -0.024 * edgeFactor : 0;

            pos.setXYZ(
                i,
                x + n1 * j * edgeFactor * baseFactor + Math.sign(x) * topRound,
                y + n2 * j * 0.72 * baseFactor,
                z + n3 * j * edgeFactor * baseFactor + Math.sign(z) * topRound
            );
        }
        geo.computeVertexNormals();
        return geo;
    }

    function mergeParts(parts) {
        const prepared = [];
        let totalVerts = 0;

        for (let p of parts) {
            const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
            if (p.matrix) g.applyMatrix4(p.matrix);
            if (!g.attributes.normal) g.computeVertexNormals();

            const pos = g.attributes.position;
            const norm = g.attributes.normal;
            const count = pos.count;

            let uvAttr = g.attributes.uv;
            if (!uvAttr) {
                const uvs = new Float32Array(count * 2);
                const sc = p.uvScale || 0.32;
                for (let i = 0; i < count; i++) {
                    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
                    const nx = Math.abs(norm.getX(i)), ny = Math.abs(norm.getY(i));
                    if (ny > 0.65) { uvs[i * 2] = x * sc; uvs[i * 2 + 1] = z * sc; }
                    else if (nx > 0.65) { uvs[i * 2] = z * sc; uvs[i * 2 + 1] = y * sc; }
                    else { uvs[i * 2] = x * sc; uvs[i * 2 + 1] = y * sc; }
                }
                g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
            } else if (p.boxProjectUV) {
                const sc = p.uvScale || 0.32;
                for (let i = 0; i < count; i++) {
                    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
                    const nx = Math.abs(norm.getX(i)), ny = Math.abs(norm.getY(i));
                    if (ny > 0.65) uvAttr.setXY(i, x * sc, z * sc);
                    else if (nx > 0.65) uvAttr.setXY(i, z * sc, y * sc);
                    else uvAttr.setXY(i, x * sc, y * sc);
                }
            } else if (p.uvScale && p.uvScale !== 1) {
                for (let i = 0; i < count; i++) {
                    uvAttr.setXY(i, uvAttr.getX(i) * p.uvScale, uvAttr.getY(i) * p.uvScale);
                }
            }

            if (!_tmpColor) _tmpColor = new THREE.Color();
            _tmpColor.setHex(p.color !== undefined ? p.color : 0xffffff);
            const colors = new Float32Array(count * 3);
            const aoMinY = p.aoMinY !== undefined ? p.aoMinY : 0;
            const aoMaxY = p.aoMaxY !== undefined ? p.aoMaxY : 2.3;
            const aoDark = p.aoStrength !== undefined ? p.aoStrength : 0.32;

            for (let i = 0; i < count; i++) {
                const y = pos.getY(i);
                const ny = norm.getY(i);
                let shade = 1.0;
                if (aoDark > 0) {
                    const hFactor = Math.max(0, Math.min(1, (y - aoMinY) / Math.max(0.01, aoMaxY - aoMinY)));
                    shade -= aoDark * (1 - hFactor);
                }
                if (ny < -0.25) shade *= 0.68;
                colors[i * 3] = _tmpColor.r * shade;
                colors[i * 3 + 1] = _tmpColor.g * shade;
                colors[i * 3 + 2] = _tmpColor.b * shade;
            }
            g.setAttribute('color', new THREE.BufferAttribute(colors, 3));

            prepared.push(g);
            totalVerts += count;
        }

        const outPos = new Float32Array(totalVerts * 3);
        const outNorm = new Float32Array(totalVerts * 3);
        const outUv = new Float32Array(totalVerts * 2);
        const outCol = new Float32Array(totalVerts * 3);

        let offset = 0;
        for (let g of prepared) {
            const c = g.attributes.position.count;
            outPos.set(g.attributes.position.array, offset * 3);
            outNorm.set(g.attributes.normal.array, offset * 3);
            outUv.set(g.attributes.uv.array, offset * 2);
            outCol.set(g.attributes.color.array, offset * 3);
            offset += c;
            g.dispose();
        }

        const merged = new THREE.BufferGeometry();
        merged.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
        merged.setAttribute('normal', new THREE.BufferAttribute(outNorm, 3));
        merged.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
        merged.setAttribute('color', new THREE.BufferAttribute(outCol, 3));
        merged.computeBoundingSphere();
        return merged;
    }

    function makeMatrix(x, y, z, rx, ry, rz, sx, sy, sz) {
        const m = new THREE.Matrix4();
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0, 'XYZ'));
        const s = new THREE.Vector3(sx !== undefined ? sx : 1, sy !== undefined ? sy : 1, sz !== undefined ? sz : 1);
        m.compose(new THREE.Vector3(x || 0, y || 0, z || 0), q, s);
        return m;
    }

    return { createWeatheredBox, mergeParts, makeMatrix };
})();
