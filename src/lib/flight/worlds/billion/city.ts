import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { canvasTexture, fbm, random } from "../kit";
import { glowPoints } from "./common";

/** The river's centre line, shared by the geometry, the shader and the building layout. */
const riverZ = (x: number) => -250 + 45 * Math.sin(x * 0.011 + 0.8);
const RIVER_W = 34;
const SUN = new THREE.Vector3(-0.7, 0.05, -0.6).normalize();

/** Lets a standard material see its fragment's world position and the object-space normal. */
function worldVaryings(mat: THREE.MeshStandardMaterial, instanceAttr: boolean, frag: string, pars = "") {
    mat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", `#include <common>\nvarying vec3 vWP; varying vec3 vWN;${instanceAttr ? "\nattribute vec3 aB; varying vec3 vB;" : ""}`)
            .replace(
                "#include <begin_vertex>",
                `#include <begin_vertex>\nvec4 wp4 = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nwp4 = instanceMatrix * wp4;\n#endif\nvWP = (modelMatrix * wp4).xyz; vWN = normal;${instanceAttr ? "\nvB = aB;" : ""}`,
            );
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", `#include <common>\nvarying vec3 vWP; varying vec3 vWN;${instanceAttr ? "\nvarying vec3 vB;" : ""}\nfloat hsh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n${pars}`)
            .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${frag}`);
    };
}

const FACADE = /* glsl */ `{
    vec3 n = normalize(vWN);
    float xs = step(0.5, abs(n.x));
    float horiz = mix(vWP.x, vWP.z, xs);
    float seed = vB.x; float style = vB.y; float coolBias = vB.z;
    float cw = style < 0.34 ? 1.9 : (style < 0.67 ? 1.5 : 2.5);
    float ch = style < 0.34 ? 3.0 : (style < 0.67 ? 2.8 : 3.6);
    float mx = style < 0.34 ? 0.24 : (style < 0.67 ? 0.04 : 0.3);
    vec2 cellv = vec2(horiz / cw, vWP.y / ch);
    vec2 id = floor(cellv);
    vec2 f = fract(cellv);
    float win = step(mx, f.x) * step(f.x, 1.0 - mx) * step(0.26, f.y) * step(f.y, 0.7);
    float wall = step(abs(n.y), 0.5) * step(3.4, vWP.y);
    float floorOn = hsh(vec2(id.y, seed * 91.0 + xs * 7.0));
    float cellOn = hsh(id * vec2(1.3, 1.7) + seed * 40.0 + xs * 13.0);
    float density = 0.3 + 0.55 * hsh(vec2(seed, 3.0));
    float lit = step(1.0 - density, mix(cellOn, floorOn, 0.45 + 0.4 * step(0.6, hsh(vec2(seed, 5.0)))));
    float wr = hsh(id + vec2(7.0, seed * 31.0));
    vec3 col = mix(vec3(1.0, 0.3, 0.05), vec3(1.0, 0.5, 0.12), wr);
    col = mix(col, vec3(0.3, 0.6, 1.0), step(1.0 - coolBias, hsh(id + 19.0 + seed * 5.0)));
    float inten = 0.45 + 0.55 * wr;
    float fw = max(fwidth(cellv.x), fwidth(cellv.y));
    float wm = clamp(1.0 - fw * 1.4, 0.0, 1.0);
    float cover = (1.0 - 2.0 * mx) * 0.44;
    vec3 winLit = col * inten * win * lit;
    vec3 avgLit = col * 0.95 * cover * density;
    totalEmissiveRadiance += mix(avgLit, winLit, wm) * wall * 1.15;
    float sl = max(dot(n, vec3(-0.7, 0.1, -0.6)), 0.0);
    float hg = smoothstep(0.0, 70.0, vWP.y);
    totalEmissiveRadiance += vec3(1.0, 0.46, 0.26) * sl * sl * (0.03 + 0.14 * hg) * (1.0 - win * lit * wm * wall);
    totalEmissiveRadiance += vec3(0.22, 0.26, 0.5) * max(n.y, 0.0) * 0.05;
}`;

/** A city at dusk: towers with setbacks, spires and domes, a boulevard and a river with bridges, haze, and a sky with sunset clouds. */
export function buildCity(opts: { mobile: boolean; plazaY: number; clearX: number; clearZ: [number, number] }) {
    const group = new THREE.Group();
    const rand = random(404);
    const mobile = opts.mobile;
    const reach = mobile ? 330 : 440;
    const cell = 26;
    const Y = opts.plazaY;

    // ---- ground: dark, with streets that glow faintly, never under the capitol ----
    const streetTex = canvasTexture(
        256,
        256,
        (g, w) => {
            g.fillStyle = "#000";
            g.fillRect(0, 0, w, w);
            const r = random(21);
            for (const vertical of [true, false]) {
                for (let i = 0; i < 9; i++) {
                    const a = r() * w;
                    const l = 10 + r() * 50;
                    g.fillStyle = r() < 0.2 ? "rgba(255,200,140,0.9)" : "rgba(255,150,70,0.55)";
                    if (vertical) g.fillRect(w / 2 - 1, a, 2, l);
                    else g.fillRect(a, w / 2 - 1, l, 2);
                }
            }
        },
        { repeat: [1800 / cell, 1800 / cell] },
    );
    streetTex.offset.set(0.385, 0.385);
    const groundMat = new THREE.MeshStandardMaterial({ color: 0x15131f, roughness: 1, emissive: 0xffffff, emissiveMap: streetTex, emissiveIntensity: 0.3 });
    worldVaryings(
        groundMat,
        false,
        `{
            float dOut = max(abs(vWP.x) - ${(opts.clearX + 10).toFixed(1)}, max(${(opts.clearZ[0] - 8).toFixed(1)} - vWP.z, vWP.z - ${(opts.clearZ[1] + 8).toFixed(1)}));
            totalEmissiveRadiance *= smoothstep(0.0, 16.0, dOut);
        }`,
    );
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800).rotateX(-Math.PI / 2), groundMat);
    ground.position.y = Y - 0.12;
    ground.receiveShadow = true;
    group.add(ground);

    const plazaTex = canvasTexture(
        512,
        512,
        (g, w) => {
            g.fillStyle = "#7d766c";
            g.fillRect(0, 0, w, w);
            const r = random(5);
            for (let y = 0; y < 8; y++) {
                for (let x = 0; x < 8; x++) {
                    const k = 0.9 + r() * 0.18;
                    g.fillStyle = `rgb(${(125 * k) | 0},${(118 * k) | 0},${(108 * k) | 0})`;
                    g.fillRect((x * w) / 8 + 2, (y * w) / 8 + 2, w / 8 - 4, w / 8 - 4);
                }
            }
        },
        { repeat: [14, 16] },
    );
    const plaza = new THREE.Mesh(new THREE.PlaneGeometry(112, 128).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: plazaTex, roughness: 0.85 }));
    plaza.position.set(0, Y - 0.02, 62);
    plaza.receiveShadow = true;
    group.add(plaza);

    // Grass round the capitol, so the clear ground is a park rather than bare earth.
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(2 * opts.clearX + 20, opts.clearZ[1] - opts.clearZ[0] - 100).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1d2a22, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    lawn.position.set(0, Y - 0.1, (opts.clearZ[0] + opts.clearZ[1] - 100) / 2 - 24);
    lawn.receiveShadow = true;
    group.add(lawn);

    // ---- the river and its bridges ----
    let riverMat: THREE.ShaderMaterial;
    {
        const seg = 120;
        const pos: number[] = [];
        const uv: number[] = [];
        const idx: number[] = [];
        for (let i = 0; i <= seg; i++) {
            const x = -reach * 1.6 + (i / seg) * reach * 3.2;
            const z = riverZ(x);
            pos.push(x, Y - 0.06, z - RIVER_W / 2, x, Y - 0.06, z + RIVER_W / 2);
            uv.push(i, 0, i, 1);
            if (i < seg) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx);
        const river = new THREE.Mesh(
            g,
            new THREE.ShaderMaterial({
                fog: true,
                polygonOffset: true,
                polygonOffsetFactor: -2,
                polygonOffsetUnits: -2,
                uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]),
                vertexShader: /* glsl */ `
                    varying vec3 vWP; varying vec2 vUv;
                    #include <fog_pars_vertex>
                    void main() {
                        vUv = uv;
                        vec4 w = modelMatrix * vec4(position, 1.0);
                        vWP = w.xyz;
                        vec4 mvPosition = viewMatrix * w;
                        gl_Position = projectionMatrix * mvPosition;
                        #include <fog_vertex>
                    }`,
                fragmentShader: /* glsl */ `
                    uniform vec3 fogColor; uniform float fogNear; uniform float fogFar; uniform float uTime;
                    varying vec3 vWP; varying vec2 vUv;
                    float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
                    float vn(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1,0)), f.x), mix(h21(i + vec2(0,1)), h21(i + vec2(1,1)), f.x), f.y); }
                    void main() {
                        vec3 V = normalize(cameraPosition - vWP);
                        float graze = 0.3 + 0.7 * pow(1.0 - clamp(V.y, 0.0, 1.0), 1.6);
                        float across = abs(vUv.y - 0.5) * 2.0;
                        float rip = vn(vec2(vWP.x * 0.35 + uTime * 0.05, vWP.z * 0.45)) * 0.6 + vn(vec2(vWP.x * 1.3, vWP.z * 0.5 - uTime * 0.08)) * 0.4;
                        vec3 deep = vec3(0.03, 0.045, 0.12);
                        vec3 sky = mix(vec3(0.62, 0.36, 0.55), vec3(1.0, 0.55, 0.36), smoothstep(0.3, 1.0, graze));
                        vec3 c = mix(deep, sky, clamp(0.34 + 0.8 * rip * graze, 0.0, 1.0));
                        float bank = smoothstep(0.62, 1.0, across);
                        float lampsRef = 0.5 + 0.5 * sin(vWP.x * 0.4833);
                        c += vec3(1.0, 0.6, 0.3) * bank * lampsRef * (0.45 + 0.9 * rip);
                        
                        gl_FragColor = vec4(c, 1.0);
                        #include <tonemapping_fragment>
                        #include <colorspace_fragment>
                        float fd = length(cameraPosition - vWP);
                        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(fogNear, fogFar, fd));
                    }`,
            }),
        );
        river.frustumCulled = false;
        group.add(river);
        riverMat = river.material as THREE.ShaderMaterial;
    }

    // ---- buildings ----
    interface Box {
        x: number;
        y: number;
        z: number;
        w: number;
        h: number;
        d: number;
        seed: number;
        style: number;
        cool: number;
        tint: number;
    }
    const boxes: Box[] = [];
    const spires: { x: number; y: number; z: number; r: number; len: number }[] = [];
    const domes: { x: number; y: number; z: number; r: number }[] = [];
    const beacons: number[] = [];
    const bridgeX = [0, -150, 170];
    const downtown: [number, number, number][] = [
        [-170, -340, 1],
        [150, -330, 0.9],
        [10, -430, 1],
        [-330, -150, 0.55],
        [300, -120, 0.5],
        [-60, -190, 0.2],
    ];
    const core = (x: number, z: number) => {
        let k = 0;
        for (const [cx, cz, a] of downtown) k = Math.max(k, a * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (2 * 95 * 95)));
        return k;
    };
    const lowrise = (x: number, z: number) => 0.5 + 0.5 * fbm(x * 0.012, z * 0.012, 2);

    for (let gx = -reach; gx <= reach; gx += cell) {
        for (let gz = -reach - 140; gz <= reach; gz += cell) {
            const x = gx + (rand() - 0.5) * 3;
            const z = gz + (rand() - 0.5) * 3;
            const dist = Math.hypot(x, z + 60);
            const inClear = Math.abs(x) < opts.clearX && z > opts.clearZ[0] && z < opts.clearZ[1];
            const onBoulevard = Math.abs(x) < 17 && z < opts.clearZ[0] + 4;
            const onRiver = Math.abs(z - riverZ(x)) < RIVER_W / 2 + 14;
            const onBridge = bridgeX.some((b) => Math.abs(x - b) < 14) && Math.abs(z - riverZ(x)) < RIVER_W / 2 + 40;
            if (inClear || dist > reach || onBoulevard || onRiver || onBridge || rand() < 0.07) continue;
            const c = core(x, z);
            const w = 12 + rand() * 8;
            const d = 12 + rand() * 8;
            const roll = rand();
            const heroH = Math.pow(rand(), 1.6);
            const far = THREE.MathUtils.smoothstep(Math.hypot(x, z + 60), 140, 330);
            let h = 8 + lowrise(x, z) * 12 + rand() * 9 + c * far * (16 + heroH * 95);
                        const seed = rand();
            const base = { x, z, seed, cool: rand() < 0.2 ? 0.75 : 0.07, tint: rand() };
            const style = rand();
            if (c > 0.35 && roll < 0.55) {
                // A setback tower: three stacked tiers, narrowing, sometimes under a spire.
                const h1 = h * 0.55;
                const h2 = h * 0.3;
                const h3 = h * 0.15;
                boxes.push({ ...base, y: 0, w, d, h: h1, style });
                boxes.push({ ...base, y: h1, w: w * 0.76, d: d * 0.76, h: h2, style });
                boxes.push({ ...base, y: h1 + h2, w: w * 0.5, d: d * 0.5, h: h3, style });
                if (roll < 0.3) {
                    spires.push({ x, y: h, z, r: Math.min(w, d) * 0.07, len: h * 0.28 + 6 });
                    beacons.push(x, Y + h + h * 0.28 + 6, z);
                }
            } else if (c > 0.35 && roll < 0.75) {
                // A slab with a crown.
                boxes.push({ ...base, y: 0, w, d, h, style });
                boxes.push({ ...base, y: h, w: w * 0.62, d: d * 0.62, h: 4 + rand() * 5, style: 0.5 });
                if (roll < 0.66) beacons.push(x, Y + h + 6, z);
            } else if (roll > 0.94 && c < 0.45) {
                // A civic building under a dome.
                const hh = 14 + rand() * 10;
                const r = Math.min(w, d) * 0.4;
                boxes.push({ ...base, y: 0, w: w + 4, d: d + 4, h: hh, style: 0.4 });
                boxes.push({ ...base, y: hh, w: r * 2.1, d: r * 2.1, h: 3, style: 0.5 });
                domes.push({ x, y: hh + 3, z, r });
                spires.push({ x, y: hh + 3 + r, z, r: 0.5, len: 7 });
            } else {
                boxes.push({ ...base, y: 0, w, d, h, style });
                if (roll > 0.8 && h > 22) boxes.push({ ...base, y: h, w: w * 0.7, d: d * 0.7, h: 3, style: 0.1 });
            }
        }
    }

    const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const seeds = new Float32Array(boxes.length * 3);
    boxes.forEach((b, i) => seeds.set([b.seed, b.style, b.cool], i * 3));
    geo.setAttribute("aB", new THREE.InstancedBufferAttribute(seeds, 3));
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.05, envMapIntensity: 0.15 });
    worldVaryings(mat, true, FACADE);
    const buildings = new THREE.InstancedMesh(geo, mat, boxes.length);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    boxes.forEach((b, i) => {
        dummy.position.set(b.x, Y - 0.1 + b.y, b.z);
        dummy.scale.set(b.w, b.h, b.d);
        dummy.updateMatrix();
        buildings.setMatrixAt(i, dummy.matrix);
        col.setHSL(0.68 + b.tint * 0.1, 0.35, 0.008 + b.tint * 0.018);
        buildings.setColorAt(i, col);
    });
    group.add(buildings);

    const spireMesh = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 6).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0x2a2630, roughness: 0.4, metalness: 0.8 }), Math.max(1, spires.length));
    spires.forEach((s, i) => {
        dummy.position.set(s.x, Y - 0.1 + s.y, s.z);
        dummy.scale.set(s.r, s.len, s.r);
        dummy.updateMatrix();
        spireMesh.setMatrixAt(i, dummy.matrix);
    });
    spireMesh.count = spires.length;
    group.add(spireMesh);

    const domeMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x4f7f74, roughness: 0.45, metalness: 0.5, emissive: 0x1a3a38, emissiveIntensity: 0.6 }), Math.max(1, domes.length));
    domes.forEach((s, i) => {
        dummy.position.set(s.x, Y - 0.1 + s.y, s.z);
        dummy.scale.setScalar(s.r);
        dummy.updateMatrix();
        domeMesh.setMatrixAt(i, dummy.matrix);
    });
    domeMesh.count = domes.length;
    group.add(domeMesh);

    // Aircraft lights on the tall ones: red, slowly blinking.
    const beaconGlow = glowPoints({
        positions: new Float32Array(beacons),
        colors: Float32Array.from({ length: beacons.length }, (_, i) => (i % 3 === 0 ? 1.4 : i % 3 === 1 ? 0.12 : 0.1)),
        seeds: Float32Array.from({ length: (beacons.length / 3) * 2 }, (_, i) => (i % 2 === 0 ? (i * 0.37) % 1 : 0.35)),
        size: 2.2,
        fade: 0.0004,
        maxPx: 9,
    });
    group.add(beaconGlow.points);

    // ---- the boulevard, from the capitol to the horizon, and the bridges over the river ----
    const roadTex = canvasTexture(
        128,
        128,
        (g, w) => {
            g.fillStyle = "#17151d";
            g.fillRect(0, 0, w, w);
            g.fillStyle = "rgba(255,190,120,0.5)";
            g.fillRect(w / 2 - 1, 8, 2, 40);
            g.fillRect(w / 2 - 1, 72, 2, 40);
            g.fillStyle = "rgba(255,170,100,0.18)";
            g.fillRect(0, 0, 4, w);
            g.fillRect(w - 4, 0, 4, w);
        },
        { repeat: [1, 40] },
    );
    const roadMat = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.5, metalness: 0.1, emissive: 0xffffff, emissiveMap: roadTex, emissiveIntensity: 0.35, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    const roadLen = reach + opts.clearZ[0] * -1 + 60;
    const road = new THREE.Mesh(new THREE.PlaneGeometry(16, roadLen).rotateX(-Math.PI / 2), roadMat);
    road.position.set(0, Y - 0.04, opts.clearZ[0] - roadLen / 2 + 8);
    road.receiveShadow = true;
    group.add(road);

    const parts: THREE.BufferGeometry[] = [];
    const strips: THREE.BufferGeometry[] = [];
    for (const bx of bridgeX) {
        const wide = bx === 0 ? 16 : 11;
        const z = riverZ(bx);
        const slope = (riverZ(bx + 1) - riverZ(bx - 1)) / 2;
        const span = RIVER_W + 10;
        const rot = -Math.atan(slope);
        const deck = new THREE.BoxGeometry(wide, 0.9, span).translate(0, 0.2, 0);
        const rail = (s: number) => new THREE.BoxGeometry(0.3, 1.1, span).translate(s * (wide / 2 - 0.15), 1.2, 0);
        const piers = [-1, 0, 1].map((k) => new THREE.BoxGeometry(wide * 0.8, 2.2, 1.6).translate(0, -0.7, k * (RIVER_W / 2 - 3)));
        const bridge = mergeGeometries([deck, rail(-1), rail(1), ...piers])!;
        bridge.rotateY(rot).translate(bx, Y + 0.25, z);
        parts.push(bridge);
        const strip = (k: number) => new THREE.BoxGeometry(0.14, 0.12, span - 1).translate(k * (wide / 2 - 0.15), 1.85, 0).rotateY(rot).translate(bx, Y + 0.25, z);
        strips.push(strip(-1), strip(1));
    }
    const bridges = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshStandardMaterial({ color: 0x34303c, roughness: 0.6, metalness: 0.3 }));
    bridges.receiveShadow = true;
    group.add(bridges);
    group.add(new THREE.Mesh(mergeGeometries(strips)!, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.3, 0.6) })));

    // ---- lamps: down the boulevard, along the river banks and bridges, down the grid streets, up the portico approach ----
    const lamps: number[] = [];
    const lampCols: number[] = [];
    const warm = new THREE.Color(1.0, 0.7, 0.4);
    const pale = new THREE.Color(0.8, 0.9, 1.0);
    const addLamp = (x: number, y: number, z: number, c: THREE.Color = warm) => {
        lamps.push(x, y, z);
        c.toArray(lampCols, lampCols.length);
    };
    for (let z = opts.clearZ[0] - 4; z > -reach - 60; z -= 11) {
        for (const side of [-1, 1]) addLamp(side * 8.6, Y + 5.4, z);
    }
    for (let x = -reach * 1.2; x < reach * 1.2; x += 13) {
        const z = riverZ(x);
        for (const side of [-1, 1]) addLamp(x, Y + 4.2, z + side * (RIVER_W / 2 + 1.5));
    }
    for (const bx of bridgeX) {
        const z = riverZ(bx);
        const wide = bx === 0 ? 16 : 11;
        for (let k = -2; k <= 2; k++) for (const side of [-1, 1]) addLamp(bx + side * (wide / 2 - 0.2), Y + 3.2, z + k * 9, pale);
    }
    for (let a = -reach; a <= reach; a += cell * 2) {
        for (let b = -reach - 140; b <= reach; b += 9) {
            for (const [x, z] of [
                [a + cell / 2, b],
                [b, a + cell / 2],
            ]) {
                if (Math.abs(x) < opts.clearX && z > opts.clearZ[0] && z < opts.clearZ[1]) continue;
                if (Math.hypot(x, z + 60) > reach) continue;
                if (Math.abs(z - riverZ(x)) < RIVER_W / 2 + 6) continue;
                if (Math.abs(x) < 20 && z < opts.clearZ[0] + 4) continue;
                addLamp(x, Y + 5.2, z);
            }
        }
    }
    const approach = mobile ? 5 : 8;
    for (let i = 0; i < approach; i++) {
        for (const side of [-1, 1]) addLamp(side * 17, Y + 5.0, 14 + i * 11);
    }
    const glow = glowPoints({ positions: new Float32Array(lamps), colors: new Float32Array(lampCols), size: 1.5, fade: 0.0008, maxPx: 7 });
    group.add(glow.points);

    const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.1, 5, 6).translate(0, 2.5, 0), new THREE.MeshStandardMaterial({ color: 0x1a1a1e, roughness: 0.6, metalness: 0.7 }), approach * 2);
    for (let i = 0; i < approach; i++) {
        for (const [k, side] of [-1, 1].entries()) {
            dummy.position.set(side * 17, Y, 14 + i * 11);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            poles.setMatrixAt(i * 2 + k, dummy.matrix);
        }
    }
    group.add(poles);

    // ---- traffic on the boulevard: headlights coming, tail lights going, in motion when the world is ----
    const cars = mobile ? 60 : 130;
    const carPos = new Float32Array(cars * 3);
    const carCol = new Float32Array(cars * 3);
    const carV = new Float32Array(cars);
    const carSpan = reach + opts.clearZ[0] * -1 + 40;
    for (let i = 0; i < cars; i++) {
        const toward = i % 2 === 0;
        carPos.set([(toward ? -3.4 : 3.4) + (rand() - 0.5) * 2.2, Y + 0.5, rand() * carSpan], i * 3);
        (toward ? [1.0, 0.9, 0.7] : [1.0, 0.12, 0.08]).forEach((v, k) => (carCol[i * 3 + k] = v));
        carV[i] = (toward ? 1 : -1) * (7 + rand() * 6);
    }
    const carGeo = new THREE.BufferGeometry();
    carGeo.setAttribute("position", new THREE.BufferAttribute(carPos, 3));
    carGeo.setAttribute("aColor", new THREE.BufferAttribute(carCol, 3));
    carGeo.setAttribute("aV", new THREE.BufferAttribute(carV, 1));
    const trafficUniforms = { uTime: { value: 0 }, uViewH: { value: 800 }, uZ0: { value: opts.clearZ[0] }, uSpan: { value: carSpan } };
    const traffic = new THREE.Points(
        carGeo,
        new THREE.ShaderMaterial({
            uniforms: trafficUniforms,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            vertexShader: /* glsl */ `
                uniform float uTime; uniform float uViewH; uniform float uZ0; uniform float uSpan;
                attribute vec3 aColor; attribute float aV; varying vec3 vC;
                void main() {
                    vec3 p = position;
                    p.z = uZ0 - mod(position.z + aV * uTime, uSpan);
                    vec4 mv = modelViewMatrix * vec4(p, 1.0);
                    gl_Position = projectionMatrix * mv;
                    float d = max(-mv.z, 0.1);
                    gl_PointSize = clamp(1.1 * projectionMatrix[1][1] * uViewH * 0.5 / d, 1.5, 6.0);
                    vC = aColor * exp(-d * 0.0009) * 1.4;
                }`,
            fragmentShader: /* glsl */ `
                varying vec3 vC;
                void main() {
                    float d = length(gl_PointCoord - 0.5) * 2.0;
                    float core = clamp(1.0 - d, 0.0, 1.0);
                    gl_FragColor = vec4(vC * (0.6 + 1.4 * core * core), pow(core, 1.3));
                    #include <tonemapping_fragment>
                    #include <colorspace_fragment>
                }`,
        }),
    );
    traffic.frustumCulled = false;
    group.add(traffic);

    // ---- the sky: sunset clouds and a glowing horizon over the gradient dome ----
    const cloudTex = (() => {
        const W = 512;
        const H = 128;
        return canvasTexture(
            W,
            H,
            (g) => {
                const img = g.createImageData(W, H);
                for (let y = 0; y < H; y++) {
                    for (let x = 0; x < W; x++) {
                        const u = x / W;
                        const sample = (uu: number) => 0.5 + 0.5 * (fbm(uu * 7, (y / H) * 22, 5) * 1.0 + 0.25 * fbm(uu * 19 + 40, (y / H) * 6, 3));
                        const v = sample(u) * (1 - u) + sample(u - 1) * u;
                        const k = Math.max(0, Math.min(1, v));
                        const i = (y * W + x) * 4;
                        img.data[i] = img.data[i + 1] = img.data[i + 2] = (k * 255) | 0;
                        img.data[i + 3] = 255;
                    }
                }
                g.putImageData(img, 0, 0);
            },
            { srgb: false },
        );
    })();
    cloudTex.wrapS = THREE.RepeatWrapping;
    const skyMat = new THREE.ShaderMaterial({
        uniforms: { uCloud: { value: cloudTex }, uSun: { value: SUN.clone() }, uTime: { value: 0 } },
        transparent: true,
        depthWrite: false,
        side: THREE.BackSide,
        fog: false,
        vertexShader: "varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: /* glsl */ `
            uniform sampler2D uCloud; uniform vec3 uSun; uniform float uTime;
            varying vec3 vDir;
            void main() {
                vec3 dir = normalize(vDir);
                float h = max(dir.y, 0.0);
                float u = fract(atan(dir.x, -dir.z) / 6.2831853 + 0.5 + uTime * 0.0004);
                vec2 cuv = vec2(u, pow(h, 0.55));
                float dens = texture2D(uCloud, cuv).r;
                float s = dot(normalize(dir.xz + 1e-4), normalize(uSun.xz)) * 0.5 + 0.5;
                float sunward = pow(s, 2.4);
                float band = smoothstep(0.02, 0.1, h) * (1.0 - smoothstep(0.35, 0.8, h));
                float ca = smoothstep(0.46, 0.74, dens) * band * 0.9;
                float edge = smoothstep(0.42, 0.58, dens) * (1.0 - smoothstep(0.58, 0.78, dens));
                vec3 shade = vec3(0.30, 0.2, 0.44);
                vec3 lit = vec3(1.0, 0.5, 0.3);
                vec3 cc = mix(shade, lit, sunward * smoothstep(0.0, 0.35, 0.5 + 0.5 * dens - h * 0.6));
                cc += vec3(1.0, 0.72, 0.55) * edge * (0.25 + 0.9 * sunward);
                float sd = max(dot(dir, uSun), 0.0);
                float ga = clamp(exp(-h * 7.0) * (0.22 + 0.7 * pow(s, 3.0)) + pow(sd, 120.0) * 0.9 + pow(sd, 8.0) * 0.18, 0.0, 0.92);
                vec3 gc = mix(vec3(1.0, 0.5, 0.24), vec3(1.0, 0.82, 0.55), pow(sd, 30.0));
                float oa = 1.0 - (1.0 - ga) * (1.0 - ca);
                vec3 c = (gc * ga * (1.0 - ca) + cc * ca) / max(oa, 1e-4);
                gl_FragColor = vec4(c, oa);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 20, 0, Math.PI * 2, 0, Math.PI / 2 + 0.06), skyMat);
    sky.scale.setScalar(470);
    sky.frustumCulled = false;
    sky.renderOrder = 4;
    sky.onBeforeRender = (_r, _s, camera) => sky.position.copy(camera.position);
    group.add(sky);

    // ---- haze: two far skylines and a bank of mist, all riding with the camera ----
    const skylineTex = (seed: number, density: number, maxH: number) =>
        canvasTexture(
            1024,
            256,
            (g, w, h) => {
                const r = random(seed);
                g.clearRect(0, 0, w, h);
                g.fillStyle = "rgb(128,128,128)";
                let x = 0;
                const windows: [number, number][] = [];
                while (x < w) {
                    const bw = 2 + r() * 8;
                    const tall = Math.pow(r(), 2.2) * density;
                    const bh = h * (0.08 + tall * maxH);
                    g.fillRect(x, h - bh - 40, bw, bh + 40);
                    if (r() < 0.25) g.fillRect(x + bw * 0.4, h - bh - 40 - 4 - r() * 14, 2 + r() * 3, 20);
                    if (r() < 0.3) {
                        g.fillRect(x + bw * 0.12, h - bh - 40 - 7, bw * 0.76, 8);
                        g.fillRect(x + bw * 0.28, h - bh - 40 - 14, bw * 0.44, 8);
                    }
                    for (let k = 0; k < bw * bh * 0.03; k++) windows.push([x + r() * bw, h - 40 - r() * bh]);
                    x += bw + r() * 4;
                }
                g.globalCompositeOperation = "source-atop";
                for (const [wx, wy] of windows) {
                    g.fillStyle = r() < 0.8 ? "rgba(255,170,90,0.9)" : "rgba(170,200,255,0.9)";
                    g.fillRect(wx, wy, 1.5, 1.5);
                }
            },
            { repeat: [1, 1] },
        );
    const layer = (radius: number, height: number, tex: THREE.Texture, tint: THREE.Color, glowTint: THREE.Color, mist = false) => {
        tex.wrapS = THREE.RepeatWrapping;
        const m = new THREE.Mesh(
            new THREE.CylinderGeometry(radius, radius, height, 96, 1, true).translate(0, height / 2 - 12, 0),
            new THREE.ShaderMaterial({
                uniforms: { uTex: { value: tex }, uTint: { value: tint }, uGlow: { value: glowTint }, uSun: { value: SUN.clone() }, uR: { value: radius } },
                defines: mist ? { MIST: 1 } : {},
                transparent: true,
                depthWrite: false,
                side: THREE.BackSide,
                fog: false,
                vertexShader: "varying vec2 vUv; varying vec3 vP; void main() { vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
                fragmentShader: /* glsl */ `
                    uniform sampler2D uTex; uniform vec3 uTint; uniform vec3 uGlow; uniform vec3 uSun; uniform float uR;
                    varying vec2 vUv; varying vec3 vP;
                    void main() {
                        float s = dot(normalize(vP.xz), normalize(uSun.xz)) * 0.5 + 0.5;
                        #ifdef MIST
                            float y = vP.y + 12.0;
                            float a = exp(-y * 0.045) * (0.5 + 0.5 * texture2D(uTex, vec2(vUv.x * 3.0, 0.5)).r);
                            vec3 c = mix(uTint, uGlow, pow(s, 2.5));
                            gl_FragColor = vec4(c, a * 0.55);
                        #else
                            vec4 t = texture2D(uTex, vUv);
                            float y = (vP.y + 12.0);
                            vec3 c = mix(uTint, uGlow, pow(s, 3.0) * 0.4 * exp(-y * 0.02));
                            float win = t.a * step(0.7, max(t.r, t.b));
                            gl_FragColor = vec4(c + vec3(1.0, 0.65, 0.35) * win * 0.5, t.a * (0.4 + 0.55 * (1.0 - vUv.y)));
                        #endif
                        #include <tonemapping_fragment>
                        #include <colorspace_fragment>
                    }`,
            }),
        );
        m.frustumCulled = false;
        m.renderOrder = 3;
        m.onBeforeRender = (_r, _s, camera) => m.position.set(camera.position.x, Y, camera.position.z);
        group.add(m);
        return m;
    };
    layer(425, 118, skylineTex(11, 0.9, 0.34), new THREE.Color(0xa86470), new THREE.Color(0xe08a6a));
    layer(360, 92, skylineTex(23, 1.0, 0.3), new THREE.Color(0x8a4f60), new THREE.Color(0xb86a64));
    layer(250, 70, cloudTex, new THREE.Color(0.9, 0.52, 0.45), new THREE.Color(1.0, 0.62, 0.38), true);

    return {
        group,
        glow: {
            points: glow.points,
            update(renderer: THREE.WebGLRenderer, t: number) {
                glow.update(renderer, t);
                beaconGlow.update(renderer, t);
                trafficUniforms.uTime.value = t;
                trafficUniforms.uViewH.value = glow.uniforms.uViewH.value;
                riverMat.uniforms.uTime.value = t;
                skyMat.uniforms.uTime.value = t;
            },
        },
    };
}
