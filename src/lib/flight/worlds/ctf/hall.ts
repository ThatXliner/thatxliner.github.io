import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { Shot, WorldContext, WorldFrame, WorldInstance, WorldModule } from "../contract";
import { canvasTexture, pathThrough, random } from "../kit";
import { CATEGORIES, createFlag } from "./flag";

/**
 * The literal picoCTF world: a vast dark server hall. Rows of racks run off into haze, their
 * fronts alive with thousands of blinking LEDs; the laptop threads the cold aisles and crosses
 * four open atria, each guarding one flag with a little puzzle: a disassembled binary, a
 * cipher wheel, a lattice of lasers and a firewall.
 */
const CEIL = 5.6;
const AISLE = 6;
const RACK_PITCH = 0.62;
const SEGMENTS: [number, number][] = [
    [10, -20],
    [-36, -56],
    [-72, -92],
    [-108, -128],
    [-144, -170],
];
const PLAZA_Z = [-28, -64, -100, -136];
const GREEN = new THREE.Color(0x3dff8f);
const AMBER = new THREE.Color(0xffb347);
const RED = new THREE.Color(0xff4a30);
const FOG = 0x07121c;

const smooth = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

// ---- textures ----

function tileTexture(base: string, line: string, tileSize: number, extent: number) {
    return canvasTexture(
        256,
        256,
        (g, w, h) => {
            g.fillStyle = base;
            g.fillRect(0, 0, w, h);
            const rand = random(4);
            for (let i = 0; i < 1400; i++) {
                g.fillStyle = `rgba(255,255,255,${rand() * 0.035})`;
                g.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 1 + rand() * 2);
            }
            g.strokeStyle = line;
            g.lineWidth = 6;
            g.strokeRect(0, 0, w, h);
            g.strokeStyle = "rgba(255,255,255,0.05)";
            g.lineWidth = 2;
            g.strokeRect(8, 8, w - 16, h - 16);
            g.fillStyle = "rgba(0,0,0,0.45)";
            for (const [x, y] of [[20, 20], [w - 20, 20], [20, h - 20], [w - 20, h - 20]]) {
                g.beginPath();
                g.arc(x, y, 4, 0, Math.PI * 2);
                g.fill();
            }
        },
        { repeat: [extent / tileSize, extent / tileSize] },
    );
}

const POOL = canvasTexture(
    128,
    128,
    (g, w, h) => {
        const grad = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        grad.addColorStop(0, "rgba(255,255,255,1)");
        grad.addColorStop(0.45, "rgba(255,255,255,0.4)");
        grad.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
    },
    { srgb: false },
);

function ventTexture() {
    return canvasTexture(128, 256, (g, w, h) => {
        g.fillStyle = "#1b2228";
        g.fillRect(0, 0, w, h);
        g.fillStyle = "#0a0e11";
        for (let y = 24; y < h - 40; y += 7) g.fillRect(14, y, w - 28, 3);
        g.fillStyle = "#2a3339";
        g.fillRect(0, 0, 5, h);
        g.fillRect(w - 5, 0, 5, h);
        g.fillStyle = "#3dff8f";
        g.fillRect(w / 2 - 3, h - 22, 6, 6);
    });
}

const MNEMONICS = ["mov", "lea", "call", "cmp", "jne", "xor", "push", "pop", "add", "sub", "test", "jmp", "shl", "ror"];
const REGS = ["rax", "rbx", "rdi", "rsi", "rbp", "rsp", "eax", "edx", "r12", "r8d"];

function disassembly(seed: number) {
    const rand = random(seed);
    const hex = (n: number, d: number) => n.toString(16).padStart(d, "0");
    return canvasTexture(1024, 640, (g, w, h) => {
        g.fillStyle = "rgba(2,14,10,0.82)";
        g.fillRect(0, 0, w, h);
        g.strokeStyle = "rgba(61,255,143,0.45)";
        g.lineWidth = 3;
        g.strokeRect(6, 6, w - 12, h - 12);
        g.fillStyle = "rgba(61,255,143,0.16)";
        g.fillRect(6, 6, w - 12, 54);
        g.font = "600 30px ui-monospace, Menlo, monospace";
        g.fillStyle = "#3dff8f";
        g.textBaseline = "middle";
        g.fillText(`sub_${hex(0x401000 + Math.floor(rand() * 0x900), 6)}   main`, 24, 34);
        g.font = "500 27px ui-monospace, Menlo, monospace";
        const marked = 5 + Math.floor(rand() * 7);
        let addr = 0x401136 + Math.floor(rand() * 0x400);
        for (let i = 0; i < 16; i++) {
            const y = 96 + i * 33;
            const m = MNEMONICS[Math.floor(rand() * MNEMONICS.length)];
            const a = REGS[Math.floor(rand() * REGS.length)];
            const b = rand() < 0.5 ? REGS[Math.floor(rand() * REGS.length)] : `0x${hex(Math.floor(rand() * 255), 2)}`;
            if (i === marked) {
                g.fillStyle = "rgba(255,179,71,0.2)";
                g.fillRect(14, y - 17, w - 28, 33);
            }
            g.fillStyle = "rgba(160,200,180,0.4)";
            g.fillText(hex(addr, 6), 24, y);
            g.fillStyle = "rgba(160,200,180,0.28)";
            g.fillText(Array.from({ length: 3 }, () => hex(Math.floor(rand() * 255), 2)).join(" "), 190, y);
            g.fillStyle = i === marked ? "#ffb347" : m === "call" || m === "jmp" || m === "jne" ? "#7fe7ff" : "#3dff8f";
            g.fillText(m.padEnd(5), 400, y);
            g.fillStyle = i === marked ? "#ffd9a0" : "rgba(210,255,230,0.85)";
            g.fillText(`${a}, ${b}`, 520, y);
            addr += 2 + Math.floor(rand() * 5);
        }
    });
}

function hexFace() {
    return canvasTexture(256, 256, (g, w, h) => {
        g.fillStyle = "#06100c";
        g.fillRect(0, 0, w, h);
        g.strokeStyle = "rgba(61,255,143,0.9)";
        g.lineWidth = 6;
        g.strokeRect(8, 8, w - 16, h - 16);
        g.font = "700 46px ui-monospace, Menlo, monospace";
        g.fillStyle = "#3dff8f";
        g.textAlign = "center";
        g.textBaseline = "middle";
        const rand = random(9);
        for (let r = 0; r < 4; r++) g.fillText(Array.from({ length: 2 }, () => Math.floor(rand() * 256).toString(16).padStart(2, "0")).join(""), w / 2, 48 + r * 54);
    });
}

function wheelBand(inner: number, outer: number, labels: string[], seed: number) {
    const rand = random(seed);
    return canvasTexture(1024, 1024, (g, w, h) => {
        g.fillStyle = "#0e1417";
        g.fillRect(0, 0, w, h);
        const c = w / 2;
        const s = c / 2.3;
        g.translate(c, c);
        const rin = inner * s;
        const rout = outer * s;
        g.strokeStyle = "rgba(255,200,110,0.35)";
        g.lineWidth = 3;
        for (const r of [rin + 5, rout - 5]) {
            g.beginPath();
            g.arc(0, 0, r, 0, Math.PI * 2);
            g.stroke();
        }
        const n = labels.length;
        g.font = `700 ${Math.round((rout - rin) * 0.42)}px ui-monospace, Menlo, monospace`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        for (let i = 0; i < n; i++) {
            g.save();
            g.rotate((i / n) * Math.PI * 2);
            g.fillStyle = rand() < 0.1 ? "#ffffff" : "rgba(255,200,110,0.95)";
            g.fillText(labels[i], 0, -(rin + rout) / 2);
            g.fillRect(-1.5, -rout + 7, 3, 12);
            g.restore();
        }
    });
}

// ---- rack fronts: a procedural wall of servers whose LEDs blink ----

const LED_GLSL = /* glsl */ `
float h21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 ledColour(float h) { return h < 0.8 ? vec3(0.08, 1.0, 0.32) : (h < 0.94 ? vec3(1.0, 0.52, 0.05) : vec3(0.2, 0.55, 1.0)); }
float blink(float ph, float t) { float rate = mix(0.3, 7.0, ph * ph * ph); return ph < 0.5 ? 1.0 : step(0.5, fract(t * rate + ph * 17.0)); }
`;

function rackFront(time: { value: number }) {
    const m = new THREE.MeshStandardMaterial({ color: 0x232b32, roughness: 0.4, metalness: 0.7 });
    m.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = time;
        sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vRack;\nvarying float vInst;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvRack = uv;\nvInst = float(gl_InstanceID);");
        sh.fragmentShader = sh.fragmentShader
            .replace("#include <common>", `#include <common>\nvarying vec2 vRack;\nvarying float vInst;\nuniform float uTime;\n${LED_GLSL}`)
            .replace(
                "#include <color_fragment>",
                /* glsl */ `#include <color_fragment>
                vec3 ledCol = vec3(0.0);
                {
                    const float U = 42.0;
                    float uy = vRack.y * U;
                    float unit = floor(uy);
                    float fy = fract(uy);
                    float u = vRack.x;
                    float k = h21(vec2(vInst * 1.37, unit));
                    float rk = h21(vec2(vInst, 99.0));
                    float alive = rk < 0.07 ? 0.15 : 1.0;
                    float lod = smoothstep(0.15, 0.55, fwidth(uy));
                    float gap = smoothstep(0.0, 0.07, fy) * (1.0 - smoothstep(0.93, 1.0, fy));
                    diffuseColor.rgb *= mix(0.55, 1.2, h21(vec2(unit, vInst * 0.31))) * (0.3 + 0.7 * gap);
                    float shape = 0.0;
                    vec3 col = vec3(0.0);
                    float avg = 0.0;
                    if (k < 0.1) {
                        diffuseColor.rgb *= 0.8 + 0.2 * step(0.5, fract(u * 70.0));
                    } else if (k < 0.72) {
                        float bx = (u - 0.03) / 0.095;
                        float bi = floor(bx);
                        float lb = fract(bx);
                        if (bx >= 0.0 && bx < 8.0) {
                            if (lb > 0.1 && lb < 0.9 && fy > 0.18 && fy < 0.82) diffuseColor.rgb *= 1.55;
                            float ph = h21(vec2(bi + vInst * 3.1, unit * 5.7));
                            float on = h21(vec2(bi * 1.9, unit + vInst)) > 0.18 ? 1.0 : 0.0;
                            shape = step(0.16, lb) * step(lb, 0.5) * step(0.6, fy) * step(fy, 0.86) * on;
                            col = ledColour(h21(vec2(bi, unit + vInst * 0.7))) * blink(ph, uTime);
                            avg = 0.07 * on * (0.6 + 0.4 * blink(ph, uTime));
                        }
                        if (u > 0.82 && u < 0.97) {
                            float sb = step(0.0, 1.0);
                            vec2 q = vec2(fract((u - 0.82) / 0.075), fy);
                            float idx = floor((u - 0.82) / 0.075);
                            float s2 = step(0.3, q.x) * step(q.x, 0.7) * step(0.4, q.y) * step(q.y, 0.7);
                            shape += s2 * 0.9;
                            col += (idx < 1.0 ? vec3(0.08, 1.0, 0.32) : vec3(0.08, 0.7, 1.0)) * s2;
                            avg += 0.04;
                        }
                    } else {
                        float px = (u - 0.05) / 0.075;
                        float pi = floor(px);
                        float lb = fract(px);
                        float row = step(0.5, fy);
                        float fy2 = fract(fy * 2.0);
                        if (px >= 0.0 && px < 12.0) {
                            if (lb > 0.12 && lb < 0.88 && fy2 > 0.08 && fy2 < 0.45) diffuseColor.rgb *= 0.35;
                            float ph = h21(vec2(pi + row * 13.0 + vInst, unit * 2.3));
                            float on = h21(vec2(pi * 1.3 + row, unit + vInst * 0.5)) > 0.25 ? 1.0 : 0.0;
                            shape = step(0.3, lb) * step(lb, 0.7) * step(0.56, fy2) * step(fy2, 0.84) * on;
                            vec3 base = h21(vec2(pi, unit + row)) < 0.7 ? vec3(0.08, 1.0, 0.32) : vec3(1.0, 0.52, 0.05);
                            col = base * mix(1.0, blink(ph, uTime), 0.8);
                            avg = 0.09 * on;
                        }
                    }
                    ledCol = mix(col * shape, col * 0.0 + vec3(0.1, 0.6, 0.3) * avg, lod) * alive * 2.1;
                }`,
            )
            .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += ledCol;");
    };
    return m;
}

// ---- helpers ----

function fill(mesh: THREE.InstancedMesh, mats: THREE.Matrix4[]) {
    mats.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
    return mesh;
}

const xform = (x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, ry = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(sx, sy, sz));

const lerp = THREE.MathUtils.lerp;

/** An emissive, tone-mapped-off material for beams and light strips. */
const glowMat = (color: THREE.ColorRepresentation, opts: THREE.MeshBasicMaterialParameters = {}) => new THREE.MeshBasicMaterial({ color, toneMapped: false, ...opts });

export const literal: WorldModule = {
    name: "ctf-literal",
    async build(ctx: WorldContext): Promise<WorldInstance> {
        const scene = new THREE.Scene();
        scene.background = new THREE.Color(FOG);
        scene.fog = new THREE.Fog(FOG, 5, ctx.mobile ? 70 : 100);
        scene.environment = ctx.environment;
        scene.environmentIntensity = 0.12;
        const time = { value: 0 };

        // ---- the path, and a way to ask where it is at a given depth ----
        const Y = 1.05;
        const path = pathThrough([
            [0, 1.6, 8],
            [0, 1.2, -2],
            [0, Y, -14],
            [0, Y, -20],
            [0.9, 1.25, -25],
            [4.3, 1.55, -30],
            [6, 1.2, -36],
            [6, Y, -44],
            [6, Y, -56],
            [5.6, 1.2, -59],
            [2.2, 1.6, -62.5],
            [-2.4, 1.6, -66.5],
            [-5.7, 1.2, -70],
            [-6, Y, -74],
            [-6, Y, -92],
            [-6, 1.25, -96],
            [-6, 1.45, -100],
            [-6, 1.3, -105],
            [-6, Y, -109],
            [-6, Y, -128],
            [-6, 1.1, -131],
            [-5.9, 1.3, -134],
            [-4, 1.4, -137.5],
            [-1.2, 1.2, -140.5],
            [0, Y, -143],
            [0, Y, -158],
        ]);
        const N = 1800;
        const sampled = Array.from({ length: N + 1 }, (_, i) => path.getPointAt(i / N));
        const atZ = (z: number) => {
            let i = 0;
            while (i < N && sampled[i + 1].z > z) i++;
            const a = sampled[i];
            const b = sampled[Math.min(i + 1, N)];
            const k = b.z === a.z ? 0 : clamp01((z - a.z) / (b.z - a.z));
            return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), c: (i + k) / N };
        };

        // ---- floor, ceiling ----
        const floorTex = tileTexture("#27323a", "#0d1317", 0.6, 600);
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2).translate(0, 0, -80), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.5, metalness: 0.5 }));
        const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(600, 600).rotateX(Math.PI / 2).translate(0, CEIL, -80), new THREE.MeshStandardMaterial({ map: tileTexture("#10171c", "#05080a", 0.6, 600), roughness: 0.9 }));
        scene.add(floor, ceiling);

        // ---- racks ----
        const NA = ctx.mobile ? 4 : 13;
        const aisles = Array.from({ length: NA * 2 + 1 }, (_, i) => (i - NA) * AISLE);
        const frontMat = rackFront(time);
        const bodyGeo = new THREE.BoxGeometry(1, 2.2, 0.6);
        const frontGeo = new THREE.PlaneGeometry(0.58, 2.1);
        const rackMats: THREE.Matrix4[] = [];
        const frontMats: THREE.Matrix4[] = [];
        for (const [z0, z1] of SEGMENTS) {
            const n = Math.floor((z0 - z1) / RACK_PITCH);
            for (const c of aisles)
                for (const s of [-1, 1])
                    for (let i = 0; i < n; i++) {
                        const z = z0 - i * RACK_PITCH;
                        rackMats.push(xform(c + s * 1.4, 1.1, z));
                        frontMats.push(xform(c + s * 0.898, 1.12, z, 1, 1, 1, s < 0 ? Math.PI / 2 : -Math.PI / 2));
                    }
        }
        const capMats: THREE.Matrix4[] = [];
        for (const [z0, z1] of SEGMENTS) {
            const n = Math.floor((z0 - z1) / RACK_PITCH);
            for (const c of aisles)
                for (const s of [-1, 1]) {
                    capMats.push(xform(c + s * 1.4, 1.1, z0 + 0.302));
                    capMats.push(xform(c + s * 1.4, 1.1, z0 - (n - 1) * RACK_PITCH - 0.302, 1, 1, 1, Math.PI));
                }
        }
        const caps3 = fill(new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 2.2), new THREE.MeshStandardMaterial({ map: ventTexture(), roughness: 0.5, metalness: 0.7 }), capMats.length), capMats);
        caps3.frustumCulled = false;
        scene.add(caps3);
        const racks = fill(new THREE.InstancedMesh(bodyGeo, new THREE.MeshStandardMaterial({ color: 0x14191e, roughness: 0.55, metalness: 0.6 }), rackMats.length), rackMats);
        const fronts = fill(new THREE.InstancedMesh(frontGeo, frontMat, frontMats.length), frontMats);
        racks.frustumCulled = fronts.frustumCulled = false;
        scene.add(racks, fronts);

        // ---- ceiling: light strips, cable trays, and the pools of cold light they throw ----
        const stripMats: THREE.Matrix4[] = [];
        const poolMats: THREE.Matrix4[] = [];
        for (const [z0, z1] of SEGMENTS)
            for (const c of aisles)
                for (let z = z0 - 2; z > z1 + 1; z -= 4) {
                    stripMats.push(xform(c, 4.5, z, 0.14, 0.05, 2.4));
                    poolMats.push(xform(c, 0.012, z, 3.2, 1, 5.2));
                }
        // In the atria the light comes from broad panels in a grid.
        for (const pz of PLAZA_Z)
            for (let x = -48; x <= 48; x += 8)
                for (const dz of [-5, 0, 5]) {
                    stripMats.push(xform(x, 5.35, pz + dz, 3.4, 0.05, 0.7));
                    poolMats.push(xform(x, 0.012, pz + dz, 6, 1, 6));
                }
        const strips = fill(new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), glowMat(0xd4e8ff), stripMats.length), stripMats);
        const pools = fill(new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), glowMat(0x4f90cf, { map: POOL, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }), poolMats.length), poolMats);
        strips.frustumCulled = pools.frustumCulled = false;
        scene.add(strips, pools);

        const trayMats: THREE.Matrix4[] = [];
        const cableMats: THREE.Matrix4[] = [];
        const cableColours: THREE.Color[] = [];
        const cablePalette = [0xf2c230, 0x2f7de1, 0x14181c, 0xe0502e].map((c) => new THREE.Color(c));
        const rand = random(31);
        for (const [z0, z1] of SEGMENTS)
            for (const c of aisles.slice(0, -1)) {
                const len = z0 - z1;
                const mid = (z0 + z1) / 2;
                trayMats.push(xform(c + 3, 3.95, mid, 0.62, 0.08, len));
                for (let k = 0; k < 3; k++) {
                    cableMats.push(xform(c + 3 + (k - 1) * 0.17, 4.03, mid, 0.1, 0.08, len));
                    cableColours.push(cablePalette[Math.floor(rand() * cablePalette.length)]);
                }
            }
        for (const z of [-20, -36, -56, -72, -92, -108, -128, -144]) {
            trayMats.push(xform(0, 4.1, z, 130, 0.08, 0.7));
            for (let k = 0; k < 3; k++) {
                cableMats.push(xform(0, 4.18, z + (k - 1) * 0.18, 130, 0.08, 0.1));
                cableColours.push(cablePalette[Math.floor(rand() * cablePalette.length)]);
            }
        }
        const trays = fill(new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x3a444c, roughness: 0.5, metalness: 0.8 }), trayMats.length), trayMats);
        const cables = fill(new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }), cableMats.length), cableMats);
        cableColours.forEach((c, i) => cables.setColorAt(i, c));
        trays.frustumCulled = cables.frustumCulled = false;
        scene.add(trays, cables);

        // ---- the four flags, one to an atrium ----
        const flags = CATEGORIES.map((name, i) => {
            const flag = createFlag(name, time, 1.15);
            return { flag, lit: 0, cap: 0, target: 0, name, i };
        });
        const lights = {
            hemi: new THREE.HemisphereLight(0x5d8fc0, 0x0c1218, 1.1),
            key: new THREE.PointLight(0x9fcbff, 5, 9, 2),
            rim: new THREE.PointLight(0xff9a50, 2, 6, 2),
            set: new THREE.PointLight(0x7fffc0, 0, 16, 1.6),
        };
        scene.add(lights.hemi, lights.key, lights.rim, lights.set);

        // ---- atrium 0: a binary taken apart ----
        const reCentre = (() => {
            const p = atZ(PLAZA_Z[0]);
            return new THREE.Vector3(p.x - 5.5, 1.7, PLAZA_Z[0] - 3);
        })();
        const hex = hexFace();
        const cubeMat = new THREE.MeshStandardMaterial({ color: 0x1a2226, roughness: 0.35, metalness: 0.7, emissive: GREEN.clone(), emissiveMap: hex, emissiveIntensity: 0.55 });
        const cubes = new THREE.InstancedMesh(new RoundedBoxGeometry(0.55, 0.55, 0.55, 3, 0.04), cubeMat, 27);
        scene.add(cubes);
        const panels: { mesh: THREE.Group; y: number }[] = [];
        for (let i = 0; i < 5; i++) {
            const a = THREE.MathUtils.degToRad(122 + i * 29);
            const g = new THREE.Group();
            const face = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2), new THREE.MeshBasicMaterial({ map: disassembly(40 + i), transparent: true, toneMapped: false }));
            const back = new THREE.Mesh(new THREE.BoxGeometry(3.3, 2.1, 0.05), new THREE.MeshStandardMaterial({ color: 0x0c1411, roughness: 0.6, metalness: 0.5 }));
            back.position.z = -0.04;
            g.add(back, face);
            const y = 2.1 + Math.sin(i * 1.7) * 0.25;
            g.position.set(reCentre.x + Math.cos(a) * 5, y, reCentre.z + Math.sin(a) * 5);
            g.lookAt(reCentre.x, y, reCentre.z);
            scene.add(g);
            panels.push({ mesh: g, y });
        }
        const rePlinth = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.35, 0.14, 48), new THREE.MeshStandardMaterial({ color: 0x1c2428, roughness: 0.3, metalness: 0.8 }));
        rePlinth.position.set(reCentre.x, 0.07, reCentre.z);
        const rePool = new THREE.Mesh(new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2), glowMat(0x2fd77a, { map: POOL, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false }));
        rePool.position.set(reCentre.x, 0.02, reCentre.z);
        scene.add(rePlinth, rePool);

        // ---- atrium 1: a cipher wheel ----
        const wheelP = atZ(PLAZA_Z[1]);
        const wheelCentre = new THREE.Vector3(wheelP.x + 6.5, 2.5, PLAZA_Z[1] - 4);
        const wheel = new THREE.Group();
        wheel.position.copy(wheelCentre);
        wheel.rotation.y = -1.04;
        const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
        const bands = [
            { inner: 1.55, outer: 2.3, labels: alphabet, speed: 0.22 },
            { inner: 1.0, outer: 1.5, labels: Array.from({ length: 32 }, (_, i) => (i * 7 + 3).toString(16).padStart(2, "0").toUpperCase()), speed: -0.34 },
            { inner: 0.45, outer: 0.95, labels: "ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊ".split(""), speed: 0.5 },
        ].map((b, i) => {
            const tex = wheelBand(b.inner, b.outer, b.labels, 70 + i);
            const mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color(0xffa94a), emissiveIntensity: 0.9, roughness: 0.35, metalness: 0.75, side: THREE.DoubleSide });
            const mesh = new THREE.Mesh(new THREE.RingGeometry(b.inner, b.outer, 128, 1), mat);
            mesh.position.z = i * 0.03;
            const rim = new THREE.Mesh(new THREE.TorusGeometry(b.outer, 0.035, 10, 128), new THREE.MeshStandardMaterial({ color: 0xb8c0c4, metalness: 0.9, roughness: 0.25 }));
            rim.position.z = i * 0.03;
            wheel.add(mesh, rim);
            return { mesh, mat, angle: i * 1.3, speed: b.speed };
        });
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.14, 32).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 0.95, roughness: 0.25 }));
        hub.position.z = 0.05;
        const pointer = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.4, 3).rotateZ(Math.PI), glowMat(0xffc15a));
        pointer.position.set(0, 2.55, 0.06);
        wheel.add(hub, pointer);
        const legMat = new THREE.MeshStandardMaterial({ color: 0x1c2428, roughness: 0.4, metalness: 0.8 });
        for (const s of [-1, 1]) {
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 3.1, 10), legMat);
            leg.position.set(wheelCentre.x + 0.1 + s * 0.6, wheelCentre.y - 1.35, wheelCentre.z + s * 1.4);
            leg.rotation.x = s * 0.5;
            scene.add(leg);
        }
        const wheelPool = new THREE.Mesh(new THREE.PlaneGeometry(12, 12).rotateX(-Math.PI / 2), glowMat(0xffa94a, { map: POOL, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false }));
        wheelPool.position.set(wheelCentre.x - 2, 0.02, wheelCentre.z);
        scene.add(wheel, wheelPool);

        // ---- atrium 2: a lattice of lasers ----
        const GATES = 6;
        const BEAMS = 10;
        const R = 3.55;
        const gateZ = Array.from({ length: GATES }, (_, i) => PLAZA_Z[2] + 5 - i * 2);
        const gateAt = gateZ.map((z) => atZ(z));
        const beamMat = glowMat(RED.clone());
        const haloMat = glowMat(RED.clone(), { transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false });
        const beams = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.016, 0.016), beamMat, GATES * BEAMS);
        const halos = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.07, 0.07), haloMat, GATES * BEAMS);
        const nodes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 0.18, 0.18), new THREE.MeshStandardMaterial({ color: 0x20282c, metalness: 0.9, roughness: 0.3, emissive: RED.clone(), emissiveIntensity: 1.1 }), GATES * BEAMS);
        const gateRings = new THREE.InstancedMesh(new THREE.TorusGeometry(R + 0.12, 0.05, 8, 96), new THREE.MeshStandardMaterial({ color: 0x1f282c, metalness: 0.9, roughness: 0.3 }), GATES);
        gateRings.setMatrixAt(0, new THREE.Matrix4());
        gateAt.forEach((g, i) => gateRings.setMatrixAt(i, xform(g.x, g.y, gateZ[i])));
        for (const m of [beams, halos, nodes]) m.frustumCulled = false;
        scene.add(beams, halos, nodes, gateRings);
        const dummy = new THREE.Object3D();
        const placeBeams = (t: number) => {
            for (let g = 0; g < GATES; g++) {
                const base = t * 0.28 * (g % 2 ? -1 : 1) + g * 0.37;
                const gate = gateAt[g];
                const k = 3;
                for (let i = 0; i < BEAMS; i++) {
                    const mid = base + ((i + k / 2) / BEAMS) * Math.PI * 2;
                    const d = R * Math.cos((Math.PI * k) / BEAMS);
                    dummy.position.set(gate.x + Math.cos(mid) * d, gate.y + Math.sin(mid) * d, gateZ[g]);
                    dummy.rotation.set(0, 0, mid + Math.PI / 2);
                    dummy.scale.set(2 * R * Math.sin((Math.PI * k) / BEAMS), 1, 1);
                    dummy.updateMatrix();
                    beams.setMatrixAt(g * BEAMS + i, dummy.matrix);
                    halos.setMatrixAt(g * BEAMS + i, dummy.matrix);
                    const a = base + (i / BEAMS) * Math.PI * 2;
                    dummy.position.set(gate.x + Math.cos(a) * R, gate.y + Math.sin(a) * R, gateZ[g]);
                    dummy.rotation.set(0, 0, a);
                    dummy.scale.set(1, 1, 1);
                    dummy.updateMatrix();
                    nodes.setMatrixAt(g * BEAMS + i, dummy.matrix);
                }
            }
            for (const m of [beams, halos, nodes]) m.instanceMatrix.needsUpdate = true;
        };
        placeBeams(0);
        const beamLight = new THREE.PointLight(0xff4a30, 0, 14, 1.6);
        scene.add(beamLight);

        // ---- atrium 3: a firewall with a lock ----
        const wallZ = PLAZA_Z[3] + 2.5;
        const gate = atZ(wallZ);
        const curtainMat = new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            uniforms: { uTime: time, uColour: { value: new THREE.Color(0xff6a1a) }, uLen: { value: 14 } },
            vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
            fragmentShader: /* glsl */ `
                varying vec2 vUv; uniform float uTime; uniform vec3 uColour; uniform float uLen;
                void main() {
                    float x = vUv.x * uLen;
                    float bars = pow(0.5 + 0.5 * sin(x * 12.0), 14.0);
                    float rows = pow(0.5 + 0.5 * sin(vUv.y * 70.0 - uTime * 1.4 + floor(x * 6.0) * 2.1), 6.0);
                    float edge = smoothstep(0.0, 0.12, vUv.x) * smoothstep(0.0, 0.1, vUv.y) * (1.0 - smoothstep(0.85, 1.0, vUv.y));
                    float a = (0.1 + bars * 0.5 + rows * 0.16) * edge;
                    gl_FragColor = vec4(uColour * (1.0 + bars), a);
                }`,
        });
        const wallGeo = new THREE.PlaneGeometry(14, CEIL - 0.2).translate(0, (CEIL - 0.2) / 2, 0);
        const wallLeft = new THREE.Mesh(wallGeo, curtainMat);
        wallLeft.position.set(gate.x - 2.1 - 7, 0.1, wallZ);
        const wallRight = new THREE.Mesh(wallGeo, curtainMat);
        wallRight.position.set(gate.x + 2.1 + 7, 0.1, wallZ);
        wallRight.scale.x = -1;
        const postMat = new THREE.MeshStandardMaterial({ color: 0x20282c, metalness: 0.9, roughness: 0.3, emissive: new THREE.Color(0xff6a1a), emissiveIntensity: 0.25 });
        const postGeo = new THREE.BoxGeometry(0.5, CEIL, 0.5);
        const postA = new THREE.Mesh(postGeo, postMat);
        postA.position.set(gate.x - 2.2, CEIL / 2, wallZ);
        const postB = postA.clone();
        postB.position.x = gate.x + 2.2;
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(4.9, 0.55, 0.55), postMat);
        lintel.position.set(gate.x, 4.4, wallZ);
        const lock = new THREE.Group();
        lock.position.set(gate.x, 3.45, wallZ + 0.02);
        const lockBody = new THREE.Mesh(new RoundedBoxGeometry(1.15, 0.9, 0.45, 4, 0.08), new THREE.MeshStandardMaterial({ color: 0x2a3135, metalness: 0.95, roughness: 0.28 }));
        const lockGlow = glowMat(0xff6a1a);
        const keyhole = new THREE.Mesh(new THREE.CircleGeometry(0.1, 24), lockGlow);
        keyhole.position.set(0, 0.04, 0.231);
        const keySlot = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.26), lockGlow);
        keySlot.position.set(0, -0.12, 0.231);
        const shackle = new THREE.Group();
        shackle.position.set(-0.38, 0.45, 0);
        const arc = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.075, 12, 40, Math.PI), new THREE.MeshStandardMaterial({ color: 0xc3cacd, metalness: 1, roughness: 0.2 }));
        arc.position.x = 0.38;
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.2, 12), arc.material);
        leg.position.set(0, -0.05, 0);
        const leg2 = leg.clone();
        leg2.position.x = 0.76;
        shackle.add(arc, leg, leg2);
        lock.add(lockBody, keyhole, keySlot, shackle);
        scene.add(wallLeft, wallRight, postA, postB, lintel, lock);

        // ---- the flags stand where each puzzle ends ----
        const flagSpots: [number, number][] = [
            [atZ(PLAZA_Z[0] + 1).x + 2.4, PLAZA_Z[0] + 1],
            [atZ(PLAZA_Z[1] + 3).x - 2.4, PLAZA_Z[1] + 3],
            [atZ(PLAZA_Z[2] - 8.5).x + 2.3, PLAZA_Z[2] - 8.5],
            [atZ(PLAZA_Z[3] - 2).x - 2.4, PLAZA_Z[3] - 2],
        ];
        flags.forEach((f, i) => {
            f.flag.root.position.set(flagSpots[i][0], 0, flagSpots[i][1]);
            f.cap = atZ(flagSpots[i][1] + 4).c;
            scene.add(f.flag.root);
        });
        const setPieces = [reCentre, wheelCentre, new THREE.Vector3(gateAt[2].x, 0, PLAZA_Z[2]), new THREE.Vector3(gate.x, 0, wallZ)].map((p) => p.clone().setY(3.6));
        const plazaC = PLAZA_Z.map((z) => atZ(z).c);
        const plazaWeight = (c: number) => {
            let w = 0;
            for (const pc of plazaC) w = Math.max(w, 1 - smooth(0.035, 0.085, Math.abs(c - pc)));
            return w;
        };
        const plazaSide = [0.9, -1.0, 0, 0];
        const sideAt = (c: number) => plazaC.reduce((s, pc, i) => s + plazaSide[i] * (1 - smooth(0.035, 0.085, Math.abs(c - pc))), 0);

        const cubeDummy = new THREE.Object3D();
        const tint = new THREE.Color();
        let spin = 0;
        let lastC = 0;

        function update(f: WorldFrame) {
            const t = f.still ? 0 : f.t;
            time.value = t;
            lights.key.position.set(f.laptop.x + 0.5, f.laptop.y + 0.9, f.laptop.z + 0.9);
            lights.rim.position.set(f.laptop.x - 0.4, f.laptop.y + 0.5, f.laptop.z - 1.4);

            // Capture: a flag lights the moment the laptop is within a few metres of it.
            let captured = 0;
            for (const fl of flags) {
                fl.target = f.c >= fl.cap ? 1 : 0;
                if (fl.target && !fl.lit && f.c - lastC < 0.05) f.sound.capture(fl.i);
                fl.lit += (fl.target - fl.lit) * Math.min(1, f.dt * 4);
                if (Math.abs(fl.target - fl.lit) < 0.002) fl.lit = fl.target;
                fl.flag.set(fl.lit);
                captured += fl.target;
            }
            lastC = f.c;

            // The shared light drifts to whichever atrium the laptop is in.
            let near = 0;
            let best = 1e9;
            setPieces.forEach((p, i) => {
                const d = Math.abs(p.z - f.laptop.z);
                if (d < best) {
                    best = d;
                    near = i;
                }
            });
            lights.set.position.copy(setPieces[near]);
            lights.set.intensity = 26 * (1 - smooth(10, 24, best));
            lights.set.color.set(near === 2 ? 0xff8a60 : near === 3 ? 0xffa060 : near === 1 ? 0xffd08a : 0x7fffc0);

            // 0: the binary comes apart, and goes together when it's solved.
            const re = flags[0].lit;
            spin += f.still ? 0 : f.dt * 0.25;
            const open = (1 - re) * (0.2 + 0.1 * Math.sin(t * 0.6));
            for (let i = 0; i < 27; i++) {
                const ix = (i % 3) - 1;
                const iy = (Math.floor(i / 3) % 3) - 1;
                const iz = Math.floor(i / 9) - 1;
                const p = 0.58 + open;
                cubeDummy.position.set(reCentre.x + ix * p * Math.cos(spin) - iz * p * Math.sin(spin), reCentre.y + iy * p, reCentre.z + ix * p * Math.sin(spin) + iz * p * Math.cos(spin));
                cubeDummy.rotation.set(0, spin + (1 - re) * 0.15 * Math.sin(t * 0.7 + i), 0);
                cubeDummy.updateMatrix();
                cubes.setMatrixAt(i, cubeDummy.matrix);
            }
            cubes.instanceMatrix.needsUpdate = true;
            cubeMat.emissiveIntensity = 0.5 + re * 0.7;
            panels.forEach((p, i) => (p.mesh.position.y = p.y + (f.still ? 0 : Math.sin(t * 0.5 + i * 1.4) * 0.07)));

            // 1: the cipher wheel stops when it's cracked.
            const cr = flags[1].lit;
            tint.copy(AMBER).lerp(GREEN, cr);
            for (const b of bands) {
                if (!f.still) b.angle += f.dt * b.speed * (1 - cr);
                b.mesh.rotation.z = b.angle;
                b.mat.emissive.copy(tint);
            }
            (pointer.material as THREE.MeshBasicMaterial).color.copy(tint);
            (wheelPool.material as THREE.MeshBasicMaterial).color.copy(tint);

            // 2: the lasers turn, and go green and dim once the exploit lands.
            const lx = flags[2].lit;
            tint.copy(RED).lerp(GREEN, lx);
            beamMat.color.copy(tint).multiplyScalar(1 + (1 - lx) * 0.6);
            haloMat.color.copy(tint);
            haloMat.opacity = 0.1 * (1 - lx * 0.5) * (f.still ? 1 : 0.85 + 0.15 * Math.sin(t * 3));
            (nodes.material as THREE.MeshStandardMaterial).emissive.copy(tint);
            beamLight.position.set(gateAt[2].x, gateAt[2].y + 1.5, PLAZA_Z[2]);
            beamLight.color.copy(tint);
            beamLight.intensity = 18;
            if (!f.still) placeBeams(t);

            // 3: the firewall opens its lock.
            const fw = flags[3].lit;
            tint.set(0xff6a1a).lerp(GREEN, fw);
            curtainMat.uniforms.uColour.value.copy(tint);
            postMat.emissive.copy(tint);
            lockGlow.color.copy(tint);
            shackle.rotation.y = fw * -1.9;
            shackle.position.y = 0.45 + fw * 0.2;
            return { screen: "ctf" as const, captured };
        }

        const arrive = (c: number) => 1 - smooth(0, 0.09, c);
        return {
            scene,
            exposure: 1.25,
            path,
            steer: 0.55,
            shot(c): Shot {
                const w = plazaWeight(c);
                const a = arrive(c);
                return {
                    back: lerp(1.05, 3.0, w) + a * 1.7,
                    up: lerp(0.28, 1.05, w) + a * 1.15,
                    side: sideAt(c) + a * 0.5,
                    ahead: lerp(3.5, 5.5, w) + a * 4,
                    fov: lerp(44, 56, w) + a * 4,
                };
            },
            update,
        };
    },
};
