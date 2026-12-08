import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Shot, WorldContext, WorldFrame, WorldInstance, WorldModule } from "../contract";
import { canvasTexture, random, skyScene } from "../kit";
import { CATEGORIES, createFlag } from "./flag";

/**
 * The dream picoCTF world: a labyrinth of glowing glyphs standing in a dark void, a city of
 * data to the horizon. The walls rain hex and rise and sink as you pass. Locks and keys hang in
 * the dark. The route winds out to the maze's four corners, one flag in each.
 */
const N = 11;
const CELL = 4.2;
const THICK = 0.4;
const GREEN = new THREE.Color(0x3dff8f);
const AMBER = new THREE.Color(0xffa84a);
const MOON = new THREE.Vector3(-0.5, 0.42, -0.75).normalize();

/** The route, as grid cells: from the centre out to the north-west corner, then round the other three. */
const ROUTE: [number, number][] = [
    [5, 5], [5, 4], [4, 4], [4, 3], [3, 3], [3, 2], [2, 2], [2, 1], [1, 1], [0, 1], [0, 0],
    [1, 0], [2, 0], [3, 0], [4, 0], [5, 0], [6, 0], [7, 0], [8, 0], [8, 1], [9, 1], [9, 0], [10, 0],
    [10, 1], [10, 2], [10, 3], [10, 4], [10, 5], [10, 6], [10, 7], [9, 7], [9, 8], [10, 8], [10, 9], [10, 10],
    [9, 10], [8, 10], [7, 10], [6, 10], [5, 10], [4, 10], [3, 10], [3, 9], [2, 9], [2, 10], [1, 10], [0, 10],
];
const CORNER_INDEX = [[0, 0], [N - 1, 0], [N - 1, N - 1], [0, N - 1]].map(([x, y]) => ROUTE.findIndex(([rx, ry]) => rx === x && ry === y));

const smooth = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b);
const lerp = THREE.MathUtils.lerp;
const world = (gx: number, gy: number): [number, number] => [(gx - 5) * CELL, (gy - 5) * CELL];

/** A maze whose passages include the route; the rest is grown off it. */
function carve(seed: number) {
    const rand = random(seed);
    const right = Array.from({ length: N }, () => new Array<boolean>(N).fill(false));
    const down = Array.from({ length: N }, () => new Array<boolean>(N).fill(false));
    const seen = Array.from({ length: N }, () => new Array<boolean>(N).fill(false));
    const link = (ax: number, ay: number, bx: number, by: number) => {
        if (ay === by) right[ay][Math.min(ax, bx)] = true;
        else down[Math.min(ay, by)][ax] = true;
    };
    ROUTE.forEach(([x, y], i) => {
        seen[y][x] = true;
        if (i) link(ROUTE[i - 1][0], ROUTE[i - 1][1], x, y);
    });
    const frontier: [number, number, number, number][] = [];
    const push = (x: number, y: number) => {
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < N && ny < N && !seen[ny][nx]) frontier.push([x, y, nx, ny]);
        }
    };
    ROUTE.forEach(([x, y]) => push(x, y));
    while (frontier.length) {
        // Favouring the newest edge makes long winding corridors; now and then pick at random.
        const i = rand() < 0.3 ? Math.floor(rand() * frontier.length) : frontier.length - 1;
        const [ax, ay, bx, by] = frontier.splice(i, 1)[0];
        if (seen[by][bx]) continue;
        seen[by][bx] = true;
        link(ax, ay, bx, by);
        push(bx, by);
    }
    return { right, down };
}

const ATLAS = canvasTexture(
    512,
    256,
    (g, w, h) => {
        g.fillStyle = "#000";
        g.fillRect(0, 0, w, h);
        g.fillStyle = "#fff";
        g.font = "700 46px ui-monospace, Menlo, monospace";
        g.textAlign = "center";
        g.textBaseline = "middle";
        "0123456789ABCDEF{}[]<>/=+*#@%&$:".split("").forEach((ch, i) => g.fillText(ch, (i % 8) * 64 + 32, Math.floor(i / 8) * 64 + 34));
    },
    { srgb: false },
);

const GRID = canvasTexture(
    256,
    256,
    (g, w, h) => {
        g.clearRect(0, 0, w, h);
        g.strokeStyle = "rgba(61,255,143,0.9)";
        g.lineWidth = 2;
        g.strokeRect(0, 0, w, h);
        g.strokeStyle = "rgba(61,255,143,0.22)";
        g.lineWidth = 1;
        for (let i = 1; i < 4; i++) {
            g.beginPath();
            g.moveTo((i * w) / 4, 0);
            g.lineTo((i * w) / 4, h);
            g.moveTo(0, (i * h) / 4);
            g.lineTo(w, (i * h) / 4);
            g.stroke();
        }
    },
    { repeat: [200, 200] },
);

function dump(seed: number) {
    const rand = random(seed);
    return canvasTexture(768, 512, (g, w, h) => {
        g.fillStyle = "rgba(0,0,0,0)";
        g.clearRect(0, 0, w, h);
        g.font = "500 26px ui-monospace, Menlo, monospace";
        g.textBaseline = "top";
        const hex = (n: number, d: number) => Math.floor(n).toString(16).padStart(d, "0");
        let addr = 0x7ffe0000 + Math.floor(rand() * 0xffff);
        for (let r = 0; r < 14; r++) {
            const y = 14 + r * 34;
            g.fillStyle = "rgba(61,255,143,0.35)";
            g.fillText(hex(addr, 8), 14, y);
            let bytes = "";
            for (let i = 0; i < 8; i++) bytes += hex(rand() * 256, 2) + " ";
            g.fillStyle = rand() < 0.12 ? "rgba(255,200,110,0.95)" : "rgba(150,255,200,0.85)";
            g.fillText(bytes, 190, y);
            addr += 8;
        }
    });
}

function lockGeometry() {
    const parts = [
        new RoundedBoxGeometry(1, 0.8, 0.4, 2, 0.08),
        new THREE.TorusGeometry(0.3, 0.06, 6, 14, Math.PI).translate(0, 0.4, 0),
        new THREE.CylinderGeometry(0.06, 0.06, 0.2, 6).translate(-0.3, 0.3, 0),
        new THREE.CylinderGeometry(0.06, 0.06, 0.2, 6).translate(0.3, 0.3, 0),
    ].map((g) => g.toNonIndexed());
    return mergeGeometries(parts)!;
}

function keyGeometry() {
    const parts = [
        new THREE.TorusGeometry(0.28, 0.07, 6, 16).translate(-0.7, 0, 0),
        new THREE.CylinderGeometry(0.06, 0.06, 1.2, 6).rotateZ(Math.PI / 2).translate(0.05, 0, 0),
        new THREE.BoxGeometry(0.12, 0.3, 0.1).translate(0.4, -0.15, 0),
        new THREE.BoxGeometry(0.12, 0.22, 0.1).translate(0.2, -0.11, 0),
    ].map((g) => g.toNonIndexed());
    return mergeGeometries(parts)!;
}

const WALL_GLSL = /* glsl */ `
float h21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 glyphField(vec3 W, vec3 N, float seed, float t, float H) {
    if (N.y > 0.5) return vec3(0.004, 0.02, 0.02);
    vec2 uv = abs(N.x) > 0.5 ? vec2(W.z, W.y) : vec2(W.x, W.y);
    vec2 cell = vec2(0.2, 0.3);
    vec2 id = floor(uv / cell);
    vec2 local = fract(uv / cell);
    float hc = h21(vec2(id.x, seed));
    float rains = step(0.8, h21(vec2(id.x + 7.0, seed + 3.0)));
    float speed = mix(0.4, 1.4, hc);
    float headY = 6.0 - mod(t * speed * 1.4 + hc * 97.0, 12.0);
    float d = uv.y - headY;
    float trail = d > 0.0 ? exp(-d / 1.6) : 0.0;
    float head = (1.0 - smoothstep(0.0, 0.5, abs(d))) * step(0.0, d + 0.5);
    float idx = floor(h21(vec2(id.x, id.y + floor(t * mix(0.2, 0.8, hc))) + seed) * 32.0);
    vec2 auv = (vec2(mod(idx, 8.0), floor(idx / 8.0)) + vec2(0.1 + local.x * 0.8, 0.9 - local.y * 0.8)) / vec2(8.0, 4.0);
    float glyph = texture2D(uAtlas, auv).r;
    float still = step(0.93, h21(id + seed)) * 0.22;
    float lod = smoothstep(0.7, 1.8, fwidth(uv.x) / cell.x);
    float lit = 0.012 + still + rains * (trail * 0.45 + head * 1.1);
    float avg = 0.02 + rains * trail * 0.05;
    float shape = mix(glyph * lit, avg, lod);
    vec3 col = mix(vec3(0.12, 0.8, 0.5), vec3(0.8, 1.0, 0.92), clamp(head, 0.0, 1.0));
    float base = smoothstep(0.0, 0.8, uv.y);
    float rim = smoothstep(H - 0.07, H - 0.01, W.y);
    return col * shape * (0.5 + 0.5 * base) + vec3(0.2, 0.95, 0.6) * rim * (N.y > 0.5 ? 0.12 : 0.5);
}
vec3 cityField(vec3 W, vec3 N, float seed, float t, float H) {
    if (N.y > 0.5) return vec3(0.0);
    vec2 uv = abs(N.x) > 0.5 ? vec2(W.z, W.y) : vec2(W.x, W.y);
    vec2 cell = vec2(1.1, 1.9);
    vec2 id = floor(uv / cell);
    vec2 local = fract(uv / cell);
    float win = step(0.4, local.x) * step(local.x, 0.8) * step(0.25, local.y) * step(local.y, 0.7);
    float r = h21(id + seed);
    float on = step(0.88, r) * (0.7 + 0.3 * sin(t * 0.3 + r * 40.0));
    float amber = step(0.93, h21(id * 1.7 + seed));
    vec3 col = mix(vec3(0.2, 0.85, 0.75), vec3(1.0, 0.65, 0.28), amber);
    float lod = smoothstep(0.7, 1.6, fwidth(uv.x) / cell.x);
    float lit = mix(on * win, 0.035, lod);
    float rim = smoothstep(H - 0.5, H - 0.05, W.y);
    return col * lit * 0.9 + vec3(0.15, 0.7, 0.6) * rim * 0.5;
}
`;

function wallMaterial(time: { value: number }, corners: THREE.Vector3[], lit: number[], city = false) {
    const m = new THREE.MeshStandardMaterial({ color: city ? 0x040b10 : 0x061113, roughness: city ? 0.55 : 0.5, metalness: 0.2 });
    const field = city ? "cityField" : "glyphField";
    m.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = time;
        sh.uniforms.uAtlas = { value: ATLAS };
        sh.uniforms.uCorner = { value: corners };
        sh.uniforms.uLit = { value: lit };
        sh.vertexShader = sh.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vW;\nvarying vec3 vNW;\nvarying float vSeed;\nvarying float vH;")
            .replace(
                "#include <begin_vertex>",
                "#include <begin_vertex>\nmat4 wm = modelMatrix * instanceMatrix;\nvW = (wm * vec4(transformed, 1.0)).xyz;\nvNW = normalize(mat3(wm) * normal);\nvSeed = float(gl_InstanceID) * 1.618;\nvH = length(instanceMatrix[1].xyz);",
            );
        sh.fragmentShader = sh.fragmentShader
            .replace("#include <common>", `#include <common>\nvarying vec3 vW;\nvarying vec3 vNW;\nvarying float vSeed;\nvarying float vH;\nuniform float uTime;\nuniform sampler2D uAtlas;\nuniform vec3 uCorner[4];\nuniform float uLit[4];\n${WALL_GLSL}`)
            .replace(
                "#include <emissivemap_fragment>",
                /* glsl */ `#include <emissivemap_fragment>
                {
                    vec3 e = ${field}(vW, normalize(vNW), vSeed, uTime, vH);
                    float near = 0.0;
                    for (int i = 0; i < 4; i++) near += uLit[i] * exp(-distance(vW.xz, uCorner[i].xz) / 9.0);
                    near = clamp(near, 0.0, 1.0);
                    e = mix(e, vec3(1.0, 0.62, 0.25) * (dot(e, vec3(0.5)) + 0.03), near * 0.55);
                    totalEmissiveRadiance += e;
                }`,
            );
    };
    return m;
}

const place = (x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(sx, sy, sz));

export const dream: WorldModule = {
    name: "ctf-dream",
    async build(ctx: WorldContext): Promise<WorldInstance> {
        const { scene } = skyScene({ top: 0x02060b, horizon: 0x0c3b3d, bottom: 0x020a0c, fog: [22, ctx.mobile ? 190 : 260], sun: { dir: MOON, color: 0xcfe8ff, size: 0.0016 } });
        scene.environment = ctx.environment;
        scene.environmentIntensity = 0.08;
        const time = { value: 0 };

        // ---- the path ----
        // Straight runs go down the middle of the corridor; each turn is a quarter circle round the inside corner.
        const pts: THREE.Vector3[] = [];
        ROUTE.forEach(([gx, gy], i) => {
            const [x, z] = world(gx, gy);
            const nearFlag = CORNER_INDEX.reduce((m, k) => Math.max(m, Math.exp(-((i - k) ** 2) / 7)), 0);
            const swell = Math.pow(0.5 + 0.5 * Math.sin(i * 0.31 - 0.9), 1.4);
            const y = 1.15 + 6.5 * swell * (1 - 0.9 * nearFlag) * smooth(1, 6, i) + Math.sin(i * 0.7) * 0.05;
            const prev = ROUTE[i - 1];
            const next = ROUTE[i + 1];
            const turn = prev && next && (gx - prev[0] !== next[0] - gx || gy - prev[1] !== next[1] - gy);
            if (!turn) return void pts.push(new THREE.Vector3(x, y, z));
            const [px, pz] = world(prev[0], prev[1]);
            const [nx, nz] = world(next[0], next[1]);
            const inX = Math.sign(px - x) + Math.sign(nx - x);
            const inZ = Math.sign(pz - z) + Math.sign(nz - z);
            pts.push(new THREE.Vector3((x + px) / 2, y, (z + pz) / 2), new THREE.Vector3(x + inX * CELL * 0.146, y, z + inZ * CELL * 0.146), new THREE.Vector3((x + nx) / 2, y, (z + nz) / 2));
        });
        const path = new THREE.CatmullRomCurve3(pts, false, "centripetal");
        const SAMPLES = 1200;
        const nearestC = (x: number, z: number) => {
            let best = 0;
            let bd = 1e9;
            const p = new THREE.Vector3();
            for (let i = 0; i <= SAMPLES; i++) {
                path.getPointAt(i / SAMPLES, p);
                const d = (p.x - x) ** 2 + (p.z - z) ** 2;
                if (d < bd) {
                    bd = d;
                    best = i / SAMPLES;
                }
            }
            return best;
        };

        // ---- corners, flags, beacons ----
        const corners = CORNER_INDEX.map((i) => {
            const [gx, gy] = ROUTE[i];
            const [x, z] = world(gx, gy);
            const f = new THREE.Vector2(ROUTE[i][0] - ROUTE[i - 1][0], ROUTE[i][1] - ROUTE[i - 1][1]);
            const ox = gx === 0 ? -1 : 1;
            const oz = gy === 0 ? -1 : 1;
            return { x, z, ox, oz, rot: Math.atan2(-f.x, -f.y), c: Math.max(0, nearestC(x, z) - (i === ROUTE.length - 1 ? 0.045 : 0.02)) };
        });
        const cornerPositions = corners.map((c) => new THREE.Vector3(c.x, 0, c.z));
        const litNow = [0, 0, 0, 0];
        const beaconGeo = new THREE.CylinderGeometry(0.22, 0.22, 46, 20, 1, true).translate(0, 23, 0);
        const bc = new Float32Array(beaconGeo.attributes.position.count * 3);
        for (let i = 0; i < beaconGeo.attributes.position.count; i++) {
            const k = 1 - beaconGeo.attributes.position.getY(i) / 46;
            bc.set([AMBER.r * k * k, AMBER.g * k * k, AMBER.b * k * k], i * 3);
        }
        beaconGeo.setAttribute("color", new THREE.BufferAttribute(bc, 3));
        const flags = corners.map((c, i) => {
            const flag = createFlag(CATEGORIES[i], time, 1.15);
            flag.root.position.set(c.x + c.ox * 1.35, 0, c.z + c.oz * 1.35);
            flag.root.rotation.y = c.rot;
            const beacon = new THREE.Mesh(beaconGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
            beacon.position.set(flag.root.position.x, 0, flag.root.position.z);
            const ring = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: AMBER, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
            ring.position.set(c.x, 0.03, c.z);
            scene.add(flag.root, beacon, ring);
            return { flag, beacon, ring, pulse: 9, captured: false };
        });

        // ---- the maze ----
        const { right, down } = carve(77);
        const rand = random(5);
        const wallData: { x: number; z: number; len: number; rot: number; h: number; phase: number }[] = [];
        const heightAt = (x: number, z: number) => {
            const centre = Math.hypot(x, z);
            const nearCorner = cornerPositions.some((c) => Math.hypot(x - c.x, z - c.z) < CELL * 2.7);
            const r = rand();
            if (centre < CELL * 2.6 || nearCorner) return 0.7 + r * 0.9;
            return r < 0.07 ? 5 + rand() * 5 : r < 0.25 ? 2.2 + rand() * 1.4 : 0.6 + rand() * 1.3;
        };
        const edge = (N * CELL) / 2;
        for (let gy = 0; gy < N; gy++)
            for (let gx = 0; gx < N; gx++) {
                const [cx, cz] = world(gx, gy);
                if (gx < N - 1 && !right[gy][gx]) wallData.push({ x: cx + CELL / 2, z: cz, len: CELL + THICK, rot: 0, h: heightAt(cx, cz), phase: rand() * 6.28 });
                if (gy < N - 1 && !down[gy][gx]) wallData.push({ x: cx, z: cz + CELL / 2, len: CELL + THICK, rot: Math.PI / 2, h: heightAt(cx, cz), phase: rand() * 6.28 });
            }
        for (let i = 0; i < N; i++) {
            const [cx, cz] = world(i, i);
            const h = () => 1.8 + rand() * 2.2;
            wallData.push({ x: cx, z: -edge, len: CELL + THICK, rot: Math.PI / 2, h: h(), phase: rand() * 6.28 });
            wallData.push({ x: cx, z: edge, len: CELL + THICK, rot: Math.PI / 2, h: h(), phase: rand() * 6.28 });
            wallData.push({ x: -edge, z: cz, len: CELL + THICK, rot: 0, h: h(), phase: rand() * 6.28 });
            wallData.push({ x: edge, z: cz, len: CELL + THICK, rot: 0, h: h(), phase: rand() * 6.28 });
        }
        const wallMat = wallMaterial(time, cornerPositions, litNow);
        const walls = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), wallMat, wallData.length);
        walls.frustumCulled = false;
        scene.add(walls);

        // ---- the city beyond: towers of data out to the horizon ----
        const towerData: THREE.Matrix4[] = [];
        const towerCount = ctx.mobile ? 220 : 480;
        for (let i = 0; i < towerCount; i++) {
            const a = rand() * Math.PI * 2;
            const r = edge + 48 + Math.pow(rand(), 0.8) * 200;
            const w = 3 + rand() * 9;
            const h = 10 + Math.pow(rand(), 2.6) * 62;
            towerData.push(place(Math.cos(a) * r, 0, Math.sin(a) * r, w, h, w * (0.6 + rand() * 0.8), rand() * Math.PI));
        }
        const towers = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), wallMaterial(time, cornerPositions, litNow, true), towerData.length);
        towerData.forEach((m, i) => towers.setMatrixAt(i, m));
        towers.frustumCulled = false;
        scene.add(towers);

        // ---- floor: a black mirror with a faint lattice ----
        if (ctx.mobile) {
            scene.add(new THREE.Mesh(new THREE.CircleGeometry(400, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x04100f, roughness: 0.4, metalness: 0.6 })));
        } else {
            const mirror = new Reflector(new THREE.CircleGeometry(420, 64), { textureWidth: 1024, textureHeight: 1024, color: 0x2c4d4c, clipBias: 0.003 });
            mirror.rotateX(-Math.PI / 2);
            scene.add(mirror);
        }
        const lattice = new THREE.Mesh(new THREE.PlaneGeometry(800, 800).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: GRID, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
        lattice.material.map!.repeat.set(200, 200);
        lattice.position.y = 0.01;
        scene.add(lattice);

        // ---- locks and keys, hanging in the dark ----
        const holo = (geo: THREE.BufferGeometry, count: number, accent: THREE.Color) => {
            const fillMat = new THREE.MeshStandardMaterial({ color: 0x07161a, roughness: 0.25, metalness: 0.9, emissive: accent.clone(), emissiveIntensity: 0.08 });
            const wireMat = new THREE.MeshBasicMaterial({ color: accent.clone(), wireframe: true, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
            const fill = new THREE.InstancedMesh(geo, fillMat, count);
            const wire = new THREE.InstancedMesh(geo, wireMat, count);
            fill.frustumCulled = wire.frustumCulled = false;
            scene.add(fill, wire);
            return { fill, wire };
        };
        const LOCKS = 16;
        const KEYS = 16;
        const locks = holo(lockGeometry(), LOCKS, AMBER);
        const keys = holo(keyGeometry(), KEYS, GREEN);
        const floaters = Array.from({ length: LOCKS + KEYS }, (_, i) => {
            const a = rand() * Math.PI * 2;
            const r = i % 2 ? 14 + rand() * 40 : edge + 16 + rand() * 90;
            return { x: Math.cos(a) * r, y: i % 2 ? 9 + rand() * 14 : 10 + rand() * 40, z: Math.sin(a) * r, s: (i % 2 ? 1.4 + rand() * 1 : 2.5 + rand() * 3), spin: (rand() - 0.5) * 0.5, tilt: (rand() - 0.5) * 0.6, phase: rand() * 6.28 };
        });
        const dummy = new THREE.Object3D();
        const setFloaters = (t: number) => {
            floaters.forEach((f, i) => {
                const set = i < LOCKS ? locks : keys;
                const k = i < LOCKS ? i : i - LOCKS;
                dummy.position.set(f.x, f.y + Math.sin(t * 0.4 + f.phase) * 0.8, f.z);
                dummy.rotation.set(f.tilt, t * f.spin + f.phase, 0);
                dummy.scale.setScalar(f.s);
                dummy.updateMatrix();
                set.fill.setMatrixAt(k, dummy.matrix);
                set.wire.setMatrixAt(k, dummy.matrix);
            });
            for (const s of [locks, keys]) s.fill.instanceMatrix.needsUpdate = s.wire.instanceMatrix.needsUpdate = true;
        };
        setFloaters(0);

        // ---- hex dumps hung in the void, motes in the air ----
        const dumps = [dump(1), dump(2), dump(3)];
        for (let i = 0; i < 9; i++) {
            const a = (i / 9) * Math.PI * 2 + rand() * 0.3;
            const r = edge + 30 + rand() * 90;
            const mesh = new THREE.Mesh(new THREE.PlaneGeometry(14, 9.3), new THREE.MeshBasicMaterial({ map: dumps[i % 3], transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
            mesh.position.set(Math.cos(a) * r, 8 + rand() * 26, Math.sin(a) * r);
            mesh.lookAt(0, mesh.position.y, 0);
            scene.add(mesh);
        }
        const moteCount = ctx.mobile ? 300 : 900;
        const motePos = new Float32Array(moteCount * 3);
        for (let i = 0; i < moteCount; i++) motePos.set([(rand() - 0.5) * 120, 0.5 + rand() * 40, (rand() - 0.5) * 120], i * 3);
        const motes = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(motePos, 3)), new THREE.PointsMaterial({ color: 0x9fe8d8, size: 0.1, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
        motes.frustumCulled = false;
        scene.add(motes);

        // ---- light ----
        const hemi = new THREE.HemisphereLight(0x2a6e78, 0x02100e, 0.45);
        const moonLight = new THREE.DirectionalLight(0x9cc8ff, 0.9);
        moonLight.position.copy(MOON).multiplyScalar(60);
        const key = new THREE.PointLight(0x8fffd6, 1.2, 8, 2);
        const rim = new THREE.PointLight(0xffa860, 1, 5, 2);
        scene.add(hemi, moonLight, key, rim);

        const centre = new THREE.Vector3();
        let lastC = 0;

        function update(f: WorldFrame) {
            const t = f.still ? 0 : f.t;
            time.value = t;
            key.position.set(f.laptop.x, f.laptop.y + 1.1, f.laptop.z + 0.8);
            rim.position.set(f.laptop.x, f.laptop.y + 0.6, f.laptop.z - 1.4);
            if (!f.still) {
                setFloaters(t);
                motes.position.set(Math.round(f.laptop.x / 120) * 120, Math.sin(t * 0.2) * 0.8, Math.round(f.laptop.z / 120) * 120);
            }

            let captured = 0;
            flags.forEach((fl, i) => {
                const on = f.c >= corners[i].c;
                if (on && !fl.captured && f.c - lastC < 0.05) {
                    f.sound.capture(i);
                    fl.pulse = 0;
                }
                fl.captured = on;
                litNow[i] += ((on ? 1 : 0) - litNow[i]) * Math.min(1, f.dt * 4);
                if (Math.abs((on ? 1 : 0) - litNow[i]) < 0.002) litNow[i] = on ? 1 : 0;
                fl.flag.set(litNow[i]);
                fl.pulse += f.dt;
                const beaconMat = fl.beacon.material as THREE.MeshBasicMaterial;
                beaconMat.opacity = litNow[i] * 0.3;
                const ringMat = fl.ring.material as THREE.MeshBasicMaterial;
                ringMat.opacity = Math.max(0, 1 - fl.pulse / 1.8) * 0.9;
                fl.ring.scale.setScalar(0.5 + fl.pulse * 16);
                captured += on ? 1 : 0;
            });
            lastC = f.c;

            // The walls breathe in a slow wave, dip as the laptop passes, and ripple out from each captured corner.
            for (let i = 0; i < wallData.length; i++) {
                const w = wallData[i];
                const d = Math.hypot(w.x - f.laptop.x, w.z - f.laptop.z);
                let k = 1 - 0.08 * (0.5 + 0.5 * Math.sin(t * 0.5 + w.phase + d * 0.08));
                k -= 0.15 * Math.exp(-(d * d) / 150);
                for (let j = 0; j < 4; j++) {
                    const p = flags[j].pulse;
                    if (p < 3) {
                        const r = Math.hypot(w.x - corners[j].x, w.z - corners[j].z) - p * 14;
                        k -= 0.4 * Math.exp(-(r * r) / 18) * (1 - p / 3);
                    }
                }
                dummy.position.set(w.x, 0, w.z);
                dummy.rotation.set(0, w.rot, 0);
                dummy.scale.set(THICK, Math.max(0.35, w.h * k), w.len);
                dummy.updateMatrix();
                walls.setMatrixAt(i, dummy.matrix);
            }
            walls.instanceMatrix.needsUpdate = true;
            centre.copy(f.laptop);
            return { screen: "ctf" as const, captured };
        }

        const shotPoint = new THREE.Vector3();
        const arrive = (c: number) => 1 - smooth(0, 0.07, c);
        const nearCorner = (c: number) => corners.reduce((w, k) => Math.max(w, 1 - smooth(0.015, 0.06, Math.abs(c - k.c))), 0);
        return {
            scene,
            exposure: 1.2,
            path,
            steer: 0.4,
            shot(c): Shot {
                const a = arrive(c);
                const w = nearCorner(c);
                const h = THREE.MathUtils.clamp((path.getPointAt(c, shotPoint).y - 1.15) / 6, 0, 1);
                return {
                    back: lerp(lerp(1.3, 3.2, h), 3.6, w) + a * 3.5,
                    up: lerp(lerp(0.4, 1.5, h), 4.6, w) + a * 5.5,
                    side: lerp(0, 0.8, w),
                    ahead: lerp(lerp(3.8, 16, h), 3.5, w) + a * 6,
                    fov: lerp(lerp(46, 56, h), 55, w) + a * 6,
                };
            },
            update,
        };
    },
};
