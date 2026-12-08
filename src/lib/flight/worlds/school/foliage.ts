import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type Rand = () => number;

/** Leaf-card material: cut-out leaves, shaded by canopy depth, glowing where the sun is behind them. */
export function foliageMaterial(map: THREE.Texture, sunToward: THREE.Vector3, glow = 0.7) {
    const m = new THREE.MeshLambertMaterial({ map, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, alphaToCoverage: true, color: 0xe0ead0 });
    m.onBeforeCompile = (shader) => {
        shader.uniforms.uSun = { value: sunToward.clone().normalize() };
        shader.uniforms.uGlow = { value: glow };
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", "#include <common>\nuniform vec3 uSun;\nuniform float uGlow;")
            // Keep the canopy-sphere normal on both faces of a card, so the crown shades as one mass.
            .replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace("normal *= faceDirection;", ""))
            .replace(
                "#include <emissivemap_fragment>",
                `#include <emissivemap_fragment>
                vec3 sunV = normalize((viewMatrix * vec4(uSun, 0.0)).xyz);
                float behind = clamp(-dot(sunV, normalize(vViewPosition)), 0.0, 1.0);
                float lit = pow(behind, 1.6) * smoothstep(0.1, 0.9, vColor.r);
                totalEmissiveRadiance += diffuseColor.rgb * vec3(0.9, 0.72, 0.28) * lit * uGlow;`,
            );
    };
    m.customProgramCacheKey = () => "school-foliage";
    return m;
}

type Card = { c: THREE.Vector3; n: THREE.Vector3; size: number; shade: THREE.Vector3; ao: number };

function pushCard(pos: number[], nor: number[], col: number[], uv: number[], idx: number[], card: Card, rand: Rand, aspect = 1) {
    const up = Math.abs(card.n.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const u = new THREE.Vector3().crossVectors(card.n, up).normalize();
    const v = new THREE.Vector3().crossVectors(card.n, u).normalize();
    const rot = rand() * 6.283;
    const cu = Math.cos(rot);
    const su = Math.sin(rot);
    const a = u.clone().multiplyScalar(cu).addScaledVector(v, su).multiplyScalar(card.size * 0.5 * aspect);
    const b = v.clone().multiplyScalar(cu).addScaledVector(u, -su).multiplyScalar(card.size * 0.5);
    const base = pos.length / 3;
    const flip = rand() < 0.5 ? 1 : -1;
    const corners: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [i, j] of corners) {
        pos.push(card.c.x + a.x * i + b.x * j, card.c.y + a.y * i + b.y * j, card.c.z + a.z * i + b.z * j);
        nor.push(card.shade.x, card.shade.y, card.shade.z);
        col.push(card.ao * 1.04, card.ao, card.ao * 0.9);
        uv.push(i * flip * 0.5 + 0.5, j * 0.5 + 0.5);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/**
 * A layered crown of leaf cards in an ellipsoid: lobes of cards around the shell plus a thinner
 * fill inside. Shading normals follow the ellipsoid, and vertex colour darkens toward the heart
 * and underside, so a crown reads as one lit mass with depth.
 */
export function canopyGeometry(rand: Rand, o: { centre: [number, number, number]; radii: [number, number, number]; lobes: number; perLobe: number; fill: number; cardSize: [number, number] }) {
    const pos: number[] = [];
    const nor: number[] = [];
    const col: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const centre = new THREE.Vector3(...o.centre);
    const radii = new THREE.Vector3(...o.radii);
    const place = (p: THREE.Vector3, lobeShade = 1) => {
        const rel = p.clone().sub(centre).divide(radii);
        const f = rel.length();
        const out = rel.clone().normalize();
        const shade = new THREE.Vector3(out.x + (rand() - 0.5) * 0.3, out.y * 0.8 + 0.35 + (rand() - 0.5) * 0.3, out.z + (rand() - 0.5) * 0.3).normalize();
        const under = THREE.MathUtils.smoothstep(rel.y, -0.9, 0.5);
        const ao = (0.3 + 0.7 * THREE.MathUtils.smoothstep(f, 0.3, 1.0)) * (0.6 + 0.4 * under) * lobeShade * (0.9 + rand() * 0.2);
        const n = new THREE.Vector3(rand() - 0.5, rand() * 0.9 - 0.2, rand() - 0.5).normalize();
        pushCard(pos, nor, col, uv, idx, { c: p, n, size: o.cardSize[0] + rand() * (o.cardSize[1] - o.cardSize[0]), shade, ao }, rand);
    };
    for (let l = 0; l < o.lobes; l++) {
        const d = new THREE.Vector3(rand() - 0.5, (rand() - 0.5) * 0.8 + 0.05, rand() - 0.5).normalize();
        const f = 0.5 + rand() * 0.42;
        const lc = centre.clone().add(d.clone().multiply(radii).multiplyScalar(f));
        const lobeR = 0.2 + rand() * 0.16;
        const lobeShade = 0.88 + rand() * 0.24;
        for (let k = 0; k < o.perLobe; k++) {
            const off = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize().multiplyScalar(lobeR * Math.cbrt(rand())).multiply(radii);
            const p = lc.clone().add(off);
            const rel = p.clone().sub(centre).divide(radii);
            if (rel.length() > 1.08) p.copy(centre).add(rel.setLength(1.08).multiply(radii));
            place(p, lobeShade);
        }
    }
    for (let k = 0; k < o.fill; k++) {
        const d = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
        place(centre.clone().add(d.multiply(radii).multiplyScalar(0.25 + rand() * 0.5)), 0.8);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
}

function limb(from: THREE.Vector3, to: THREE.Vector3, r0: number, r1: number, radial: number) {
    const dir = to.clone().sub(from);
    const len = dir.length();
    const g = new THREE.CylinderGeometry(r1, r0, len, radial, 1, true);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * len * 3);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
    g.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
    return g;
}

/** A trunk of height 1 with a root flare and a few limbs reaching into the crown. */
export function trunkGeometry(rand: Rand, o: { forkAt: number; limbs: number; reach: number; top: number }) {
    const base = new THREE.CylinderGeometry(0.024, 0.05, o.forkAt + 0.05, 8, 7, true).translate(0, (o.forkAt + 0.05) / 2, 0);
    const p = base.attributes.position;
    for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        const flare = 1 + 1.6 * Math.pow(Math.max(0, 0.16 - y) / 0.16, 2);
        const wob = 1 + (rand() - 0.5) * 0.08;
        p.setX(i, p.getX(i) * flare * wob);
        p.setZ(i, p.getZ(i) * flare * wob);
    }
    const uv = base.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 3);
    const parts: THREE.BufferGeometry[] = [base];
    const fork = new THREE.Vector3(0, o.forkAt, 0);
    for (let i = 0; i < o.limbs; i++) {
        const a = (i / o.limbs) * 6.283 + rand();
        const reach = o.reach * (0.6 + rand() * 0.6);
        parts.push(limb(fork, new THREE.Vector3(Math.cos(a) * reach, o.top * (0.8 + rand() * 0.35), Math.sin(a) * reach), 0.024, 0.01, 6));
    }
    return mergeGeometries(parts, false)!;
}

/** A tall palm trunk of height 1 with a gentle lean, ringed bark, a swollen foot. */
export function palmTrunkGeometry(lean = 0.05) {
    const g = new THREE.CylinderGeometry(0.02, 0.032, 1, 8, 12, true).translate(0, 0.5, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        const bulge = 1 + 0.7 * Math.pow(Math.max(0, 0.08 - y) / 0.08, 2);
        p.setXYZ(i, p.getX(i) * bulge + lean * y * y, y, p.getZ(i) * bulge);
    }
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 2);
    g.computeVertexNormals();
    return g;
}

/** A crown of fan fronds (metres, origin at the trunk top) with a skirt of dead ones hanging below. */
export function palmCrownGeometry(rand: Rand, dry: boolean) {
    const pos: number[] = [];
    const nor: number[] = [];
    const col: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const frond = (yaw: number, elev: number, len: number, wid: number, droop: number, ao: number) => {
        const dir = new THREE.Vector3(Math.cos(elev) * Math.cos(yaw), Math.sin(elev), Math.cos(elev) * Math.sin(yaw));
        const side = new THREE.Vector3(-Math.sin(yaw), 0, Math.cos(yaw));
        const rows = 7;
        const base = pos.length / 3;
        for (let r = 0; r <= rows; r++) {
            const s = (r / rows) * len;
            const c = dir.clone().multiplyScalar(s);
            c.y -= droop * s * s;
            const tangent = dir.clone();
            tangent.y -= 2 * droop * s;
            tangent.normalize();
            const normal = new THREE.Vector3().crossVectors(side, tangent).normalize();
            if (normal.y < 0) normal.negate();
            normal.y += 0.45;
            normal.normalize();
            const w = wid * (0.3 + 0.7 * Math.sin(Math.min(1, (r / rows) * 1.25 + 0.25) * 1.5));
            for (const k of [-1, 1]) {
                pos.push(c.x + side.x * w * k * 0.5, c.y, c.z + side.z * w * k * 0.5);
                nor.push(normal.x, normal.y, normal.z);
                const shade = ao * (0.75 + 0.25 * (r / rows));
                col.push(shade * 1.04, shade, shade * 0.92);
                uv.push(k * 0.5 + 0.5, (r / rows) * 0.97 + 0.02);
            }
            if (r < rows) {
                const i = base + r * 2;
                idx.push(i, i + 1, i + 3, i, i + 3, i + 2);
            }
        }
    };
    const n = dry ? 10 : 20;
    for (let i = 0; i < n; i++) {
        const yaw = (i / n) * 6.283 + rand() * 0.3;
        if (dry) frond(yaw, -0.75 - rand() * 0.4, 2.3 + rand() * 0.8, 1.2, 0.02, 0.8);
        else {
            const ring = i % 3;
            const elev = ring === 0 ? 0.95 + rand() * 0.3 : ring === 1 ? 0.45 + rand() * 0.25 : 0.05 + rand() * 0.2;
            frond(yaw, elev, 2.5 + rand() * 0.9, 1.8 + rand() * 0.4, 0.06 + ring * 0.05 + rand() * 0.03, 0.55 + 0.2 * ring + rand() * 0.15);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
}
