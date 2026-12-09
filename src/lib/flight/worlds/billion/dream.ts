import * as THREE from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import type { WorldContext, WorldInstance } from "../contract";
import { canvasTexture, fbm, pathThrough, random, skyScene, sunlight } from "../kit";
import { glowPoints, lerp, shotTrack, smoothstep, type P3 } from "./common";
import { columnGeometry, columnMaterial } from "./hall";
import * as M from "./materials";

/**
 * The dream: a sunlit sea of cloud, and above it the chambers of government drifting
 * apart. Columns and domes break loose and turn into cards, Billion's real screens, which
 * pour away down the sky like a river of news. The laptop flies down that river.
 */
interface Island {
    x: number;
    y: number;
    z: number;
    r: number;
    cols: number;
    main?: boolean;
}
const ISLANDS: Island[] = [
    { x: 0, y: -3, z: -36, r: 17, cols: 16, main: true },
    { x: -36, y: 9, z: -84, r: 10, cols: 9 },
    { x: 32, y: -5, z: -102, r: 12, cols: 10 },
    { x: -20, y: -14, z: -146, r: 7, cols: 6 },
    { x: 40, y: 10, z: -158, r: 8, cols: 7 },
    { x: -10, y: -4, z: -215, r: 14, cols: 12 },
];

/** A sheet of cloud, lit from the sun's side, that follows the camera so it never ends. */
function cloudDeck(y: number, opts: { opaque: boolean; alpha: number; scale: number; octaves: number; deep: number; lit: number; shadow: number; drift: number }) {
    const uniforms = {
        uTime: { value: 0 },
        uCam: { value: new THREE.Vector3() },
        uLit: { value: new THREE.Color(opts.lit) },
        uShadow: { value: new THREE.Color(opts.shadow) },
        uDeep: { value: new THREE.Color(opts.deep) },
        uFogCol: { value: new THREE.Color(0xffb48c) },
    };
    const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(2600, 2600).rotateX(-Math.PI / 2),
        new THREE.ShaderMaterial({
            uniforms,
            transparent: !opts.opaque,
            depthWrite: opts.opaque,
            vertexShader: "varying vec3 vP; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
            fragmentShader: /* glsl */ `
                uniform float uTime; uniform vec3 uCam; uniform vec3 uLit; uniform vec3 uShadow; uniform vec3 uDeep; uniform vec3 uFogCol;
                varying vec3 vP;
                float hsh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
                float vn(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f*f*(3.0-2.0*f);
                    return mix(mix(hsh(i), hsh(i+vec2(1,0)), f.x), mix(hsh(i+vec2(0,1)), hsh(i+vec2(1,1)), f.x), f.y); }
                float fbm(vec2 p){ float a = 0.5; float s = 0.0; for (int i = 0; i < ${opts.octaves}; i++) { s += a * vn(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
                void main() {
                    vec2 p = vP.xz * ${opts.scale.toFixed(5)} + vec2(uTime * ${opts.drift.toFixed(4)}, 0.0);
                    float d = fbm(p);
                    float dl = fbm(p + vec2(0.0, -0.07));
                    float dens = smoothstep(0.42, 0.74, d);
                    float light = clamp(0.55 + (d - dl) * 7.0, 0.0, 1.0);
                    vec3 sh = mix(uShadow, uLit, light);
                    sh += vec3(1.0, 0.85, 0.7) * smoothstep(0.0, 0.3, dens) * (1.0 - dens) * 0.35;
                    float dist = length(vP.xz - uCam.xz);
                    float fog = smoothstep(120.0, 900.0, dist);
                    vec3 col = ${opts.opaque ? "mix(uDeep, sh, smoothstep(0.22, 0.6, d))" : "sh"};
                    col = mix(col, uFogCol, fog);
                    float a = ${opts.opaque ? "1.0" : `dens * ${opts.alpha.toFixed(2)} * (1.0 - fog)`};
                    gl_FragColor = vec4(col, a);
                    #include <tonemapping_fragment>
                    #include <colorspace_fragment>
                }`,
        }),
    );
    mesh.position.y = y;
    mesh.frustumCulled = false;
    mesh.renderOrder = opts.opaque ? -0.5 : 1;
    mesh.onBeforeRender = (_r, _s, camera) => {
        mesh.position.x = camera.position.x;
        mesh.position.z = camera.position.z;
        uniforms.uCam.value.copy(camera.position);
    };
    return { mesh, uniforms };
}

/** Jagged edges for a broken dome: opaque where the shell survives. */
function brokenAlpha() {
    return canvasTexture(
        512,
        256,
        (g, w, h) => {
            const img = g.createImageData(w, h);
            for (let y = 0; y < h; y++) {
                for (let x = 0; x < w; x++) {
                    const u = x / w;
                    const v = y / h;
                    const n = fbm(u * 14, v * 7, 4);
                    const wedge = smoothstep(u, 0.6, 0.66) * (1 - smoothstep(u, 0.86, 0.92));
                    const top = 1 - smoothstep(v, 0.05, 0.4);
                    const gone = wedge * 1.3 + top * 0.5;
                    const keep = 0.62 + n * 0.5 - gone;
                    const o = (y * w + x) * 4;
                    const val = keep > 0.5 ? 255 : 0;
                    img.data[o] = img.data[o + 1] = img.data[o + 2] = val;
                    img.data[o + 3] = 255;
                }
            }
            g.putImageData(img, 0, 0);
        },
        { srgb: false },
    );
}

function rockGeometry() {
    const g = new THREE.IcosahedronGeometry(1, 4);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
        let x = p.getX(i);
        let y = p.getY(i);
        let z = p.getZ(i);
        if (y > 0) y = 0;
        else {
            const tip = 1.25 + fbm(x * 2.1, z * 2.1, 3) * 0.55;
            y *= tip * (1.0 + 0.3 * (1 - Math.hypot(x, z)));
            const k = 1 + fbm(x * 3 + 5, y * 3, 3) * 0.22;
            x *= k;
            z *= k;
        }
        p.setXYZ(i, x, y, z);
    }
    g.deleteAttribute("uv");
    g.deleteAttribute("normal");
    const merged = mergeVertices(g, 1e-4);
    merged.computeVertexNormals();
    return merged;
}

export async function buildDream(ctx: WorldContext): Promise<WorldInstance> {
    const mobile = ctx.mobile;
    const horizon = 0xffb48c;
    const sunDir = new THREE.Vector3(-0.6, 0.13, -0.8).normalize();
    const { scene, sky } = skyScene({ top: 0x1f2a66, horizon, bottom: 0xb888a0, fog: [140, 900], sun: { dir: sunDir, color: 0xffd9a8, size: 0.012 } });
    sky.sunSize.value = 0.012;
    scene.environment = ctx.environment;
    scene.environmentIntensity = 0.35;

    const deckA = cloudDeck(-34, { opaque: true, alpha: 1, scale: 0.0085, octaves: mobile ? 4 : 6, deep: 0x4a4a92, lit: 0xffe9d4, shadow: 0x6a6aae, drift: 0.01 });
    const deckB = cloudDeck(-16, { opaque: false, alpha: 0.5, scale: 0.012, octaves: mobile ? 3 : 5, deep: 0, lit: 0xffeedd, shadow: 0xb7a6d6, drift: 0.018 });
    scene.add(deckA.mesh, deckB.mesh);

    // ---- the floating chambers ----
    const rand = random(31);
    const dummy = new THREE.Object3D();
    const stone = new THREE.MeshStandardMaterial({ map: M.ashlarTexture(mobile), roughness: 0.85 });
    const floorTex = M.marbleFloorTexture(mobile);
    floorTex.repeat.set(3, 3);
    const top = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.3 });
    const slabs = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 0.97, 1.4, 64), [stone, top, top], ISLANDS.length);
    const rocks = new THREE.InstancedMesh(rockGeometry(), new THREE.MeshStandardMaterial({ color: 0x6b6472, roughness: 0.95 }), ISLANDS.length);
    ISLANDS.forEach((s, i) => {
        dummy.position.set(s.x, s.y - 0.7, s.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(s.r, 1, s.r);
        dummy.updateMatrix();
        slabs.setMatrixAt(i, dummy.matrix);
        dummy.position.set(s.x, s.y - 1.35, s.z);
        dummy.rotation.set(0, rand() * 6, 0);
        dummy.scale.set(s.r * 0.97, s.r * 0.8, s.r * 0.97);
        dummy.updateMatrix();
        rocks.setMatrixAt(i, dummy.matrix);
    });
    for (const m of [slabs, rocks]) {
        m.castShadow = m.receiveShadow = true;
        scene.add(m);
    }

    // Columns: rings that have lost pieces, a few cracked short, some adrift.
    const colGeo = columnGeometry(10, 0.7);
    type Col = { x: number; y: number; z: number; s: number; sy: number; rx: number; rz: number; ry: number; drift: number };
    const cols: Col[] = [];
    const caps: { x: number; y: number; z: number; ry: number; len: number; s: number }[] = [];
    for (const isl of ISLANDS) {
        const s = isl.r / 17;
        const ringR = isl.r - 2.6 * s - 1;
        const ringAngles: (number | null)[] = [];
        for (let k = 0; k < isl.cols; k++) {
            const a = (k / isl.cols) * Math.PI * 2 + 0.2;
            const gone = isl.main ? Math.sin(a - 0.2) < -0.55 && Math.cos(a - 0.2) < 0.2 : rand() < 0.22;
            if (gone) {
                ringAngles.push(null);
                if (rand() < 0.7) {
                    // a column that has come loose and floats off, tumbling
                    const d = ringR + 2 + rand() * 6;
                    cols.push({ x: isl.x + Math.sin(a) * d, y: isl.y + 3 + rand() * 9, z: isl.z + Math.cos(a) * d, s: s * (0.8 + rand() * 0.2), sy: 1, rx: (rand() - 0.5) * 2.2, rz: (rand() - 0.5) * 2.2, ry: rand() * 6, drift: 1 });
                }
                continue;
            }
            ringAngles.push(a);
            const cracked = rand() < 0.2;
            cols.push({ x: isl.x + Math.sin(a) * ringR, y: isl.y, z: isl.z + Math.cos(a) * ringR, s, sy: cracked ? 0.55 + rand() * 0.2 : 1, rx: 0, rz: 0, ry: a, drift: 0 });
        }
        // Entablature pieces over neighbouring columns that both still stand.
        for (let k = 0; k < isl.cols; k++) {
            const a = ringAngles[k];
            const b = ringAngles[(k + 1) % isl.cols];
            if (a === null || b === null) continue;
            const c1 = cols.find((c) => c.drift === 0 && Math.abs(c.x - (isl.x + Math.sin(a) * ringR)) < 1e-6 && Math.abs(c.z - (isl.z + Math.cos(a) * ringR)) < 1e-6)!;
            const c2 = cols.find((c) => c.drift === 0 && Math.abs(c.x - (isl.x + Math.sin(b) * ringR)) < 1e-6 && Math.abs(c.z - (isl.z + Math.cos(b) * ringR)) < 1e-6)!;
            if (c1.sy < 1 || c2.sy < 1) continue;
            const mx = (c1.x + c2.x) / 2;
            const mz = (c1.z + c2.z) / 2;
            caps.push({ x: mx, y: isl.y + 10 * s, z: mz, ry: Math.atan2(c2.x - c1.x, c2.z - c1.z) + Math.PI / 2, len: Math.hypot(c2.x - c1.x, c2.z - c1.z), s });
        }
    }
    const colMesh = new THREE.InstancedMesh(colGeo, columnMaterial(), cols.length);
    cols.forEach((c, i) => {
        dummy.position.set(c.x, c.y, c.z);
        dummy.rotation.set(c.rx, c.ry, c.rz);
        dummy.scale.set(c.s, c.s * c.sy, c.s);
        dummy.updateMatrix();
        colMesh.setMatrixAt(i, dummy.matrix);
    });
    colMesh.castShadow = colMesh.receiveShadow = true;
    scene.add(colMesh);
    const beam = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1.5, 1.7), columnMaterial(), caps.length);
    caps.forEach((c, i) => {
        dummy.position.set(c.x, c.y + 0.75 * c.s, c.z);
        dummy.rotation.set(0, c.ry, 0);
        dummy.scale.set(c.len * 0.98, c.s, c.s);
        dummy.updateMatrix();
        beam.setMatrixAt(i, dummy.matrix);
    });
    beam.castShadow = beam.receiveShadow = true;
    scene.add(beam);

    // The broken dome over the main chamber, and loose coffer tiles drifting off it.
    const main = ISLANDS[0];
    const th0 = 0.75;
    const dome = new THREE.Mesh(
        new THREE.SphereGeometry(14.6, 96, 32, 0, Math.PI * 2, th0, Math.PI / 2 - th0).translate(main.x, main.y + 10.2, main.z),
        new THREE.MeshStandardMaterial({
            map: M.domeCofferTexture(24, 7, th0, 2048, 1024),
            bumpMap: M.domeCofferTexture(24, 7, th0, 1024, 512, true),
            bumpScale: 5,
            alphaMap: brokenAlpha(),
            alphaTest: 0.5,
            roughness: 0.8,
            side: THREE.DoubleSide,
        }),
    );
    (dome.material as THREE.MeshStandardMaterial).alphaToCoverage = true;
    dome.castShadow = dome.receiveShadow = true;
    scene.add(dome);

    const tileTex = M.cofferTexture(1, 1, 256, 256);
    const tileGeo = new THREE.SphereGeometry(1, 8, 6, 0, 0.5, 1.0, 0.42);
    const tiles = new THREE.InstancedMesh(tileGeo, new THREE.MeshStandardMaterial({ map: tileTex, roughness: 0.8, side: THREE.DoubleSide }), 40);
    const tileSeed = Array.from({ length: 40 }, (_, i) => ({ a: rand() * 6.28, r: 14 + rand() * 4, y: 10 + rand() * 18, s: 1.2 + rand() * 2.4, ph: rand() * 6.28, i }));
    tiles.castShadow = true;
    scene.add(tiles);

    // Floating chunks of marble.
    const debrisCount = mobile ? 60 : 130;
    const debris = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.32, 1), new THREE.MeshPhysicalMaterial({ color: 0xece4d6, roughness: 0.4, clearcoat: 0.3 }), debrisCount);
    const bits = Array.from({ length: debrisCount }, () => {
        const isl = ISLANDS[Math.floor(rand() * ISLANDS.length)];
        const spread = isl.r * 1.5;
        return { x: isl.x + (rand() - 0.5) * spread * 2, y: isl.y + 2 + rand() * isl.r * 1.4, z: isl.z + (rand() - 0.5) * spread * 2, sx: 0.2 + rand() * 0.8 * (isl.r / 12), sz: 0.2 + rand() * 0.8 * (isl.r / 12), ph: rand() * 6.28, sp: 0.1 + rand() * 0.3 };
    });
    debris.castShadow = true;
    scene.add(debris);

    // ---- the path, and the river of cards that flows along it ----
    const pts: P3[] = [
        [0, 5.2, 14],
        [0, 5.0, -4],
        [0, 4.7, -18],
        [0, 4.9, -34],
        [1.5, 5.6, -50],
        [-3, 8, -66],
        [2, 9, -82],
        [5, 7, -98],
        [-2, 4.5, -118],
        [-4, 3.5, -138],
        [4, 5, -158],
        [2, 7, -180],
        [0, 8, -206],
        [0, 8.5, -240],
    ];
    const path = pathThrough(pts);
    const TABLE = 480;
    const tp = new Float32Array((TABLE + 1) * 3);
    const tr = new Float32Array((TABLE + 1) * 2);
    const tyaw = new Float32Array(TABLE + 1);
    {
        const a = new THREE.Vector3();
        const t = new THREE.Vector3();
        for (let i = 0; i <= TABLE; i++) {
            path.getPointAt(i / TABLE, a);
            path.getTangentAt(Math.min(i / TABLE, 0.999), t);
            a.toArray(tp, i * 3);
            const h = Math.hypot(t.x, t.z) || 1;
            // right of the heading, as the engine computes it
            tr[i * 2] = -t.z / h;
            tr[i * 2 + 1] = t.x / h;
            tyaw[i] = Math.atan2(t.x, t.z);
        }
    }
    const pathLen = path.getLength();

    const sources = [...ctx.images.billionScreens, ctx.images.billionSite];
    const cards = sources.map((img) => M.phoneTexture(img));
    const aspects = cards.map((c) => c.aspect);
    const haloGeoTex = M.haloTexture(0.46);
    const total = mobile ? 120 : 240;
    type Card = { tex: number; s0: number; speed: number; side: number; u0: number; v0: number; h: number; ph: number; braid: number; vs: number };
    const flock: Card[] = [];
    for (let i = 0; i < total; i++) {
        const tex = i % 7 === 6 ? sources.length - 1 : i % (sources.length - 1);
        flock.push({
            tex,
            s0: rand(),
            speed: 3.2 + rand() * 2.4,
            side: rand() < 0.5 ? -1 : 1,
            u0: 1.4 + Math.pow(rand(), 1.4) * 8,
            v0: (rand() - 0.5) * 3.5,
            h: 0.9 + rand() * 1.2,
            ph: rand() * 6.28,
            braid: Math.floor(rand() * 3),
            vs: rand() < 0.5 ? -1 : 1,
        });
    }
    const groups = sources.map((_, ti) => flock.filter((c) => c.tex === ti));
    const meshes = groups.map((g, ti) => {
        const mat = new THREE.MeshBasicMaterial({ map: cards[ti].tex, side: THREE.DoubleSide, alphaTest: 0.5, color: new THREE.Color(1.08, 1.06, 1.04) });
        const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, g.length);
        m.frustumCulled = false;
        scene.add(m);
        return m;
    });
    const haloMesh = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ map: haloGeoTex.tex, color: new THREE.Color(0.045, 0.04, 0.07), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
        total,
    );
    haloMesh.frustumCulled = false;
    haloMesh.renderOrder = 3;
    scene.add(haloMesh);

    const placeCards = (t: number) => {
        let hi = 0;
        groups.forEach((g, gi) => {
            const mesh = meshes[gi];
            const asp = aspects[gi];
            g.forEach((c, i) => {
                const s = (((c.s0 + (t * c.speed) / pathLen) % 1) + 1) % 1;
                const f = s * TABLE;
                const i0 = Math.min(TABLE - 1, Math.floor(f));
                const k = f - i0;
                const px = lerp(tp[i0 * 3], tp[i0 * 3 + 3], k);
                const py = lerp(tp[i0 * 3 + 1], tp[i0 * 3 + 4], k);
                const pz = lerp(tp[i0 * 3 + 2], tp[i0 * 3 + 5], k);
                const rx = lerp(tr[i0 * 2], tr[i0 * 2 + 2], k);
                const rz = lerp(tr[i0 * 2 + 1], tr[i0 * 2 + 3], k);
                const yaw = lerp(tyaw[i0], tyaw[i0 + 1], k);
                // Braided streams weave across the path, then part around the laptop.
                const weave = Math.sin(s * pathLen * 0.045 + c.braid * 2.1 + c.ph * 0.2) * 4.2;
                let u = c.side * c.u0 * 0.55 + weave * (0.6 + 0.4 * Math.sin(c.ph));
                const clear = 1 - smoothstep(Math.abs(u), 0.9, 2.8);
                const v = c.v0 + c.vs * clear * 2.6 + Math.sin(t * 0.3 + c.ph) * 0.25;
                // Born from the chamber, thinning away at the end of the world.
                const grow = smoothstep(s, 0.02, 0.2) * (1 - smoothstep(s, 0.94, 1));
                const bob = Math.sin(t * 0.5 + c.ph);
                dummy.position.set(px + rx * u, py + v + bob * 0.2, pz + rz * u);
                dummy.rotation.set(Math.sin(t * 0.4 + c.ph * 2) * 0.12, yaw + Math.PI + Math.sin(t * 0.33 + c.ph) * 0.5 + c.side * 0.25, Math.sin(t * 0.5 + c.ph) * 0.22, "YXZ");
                const h = c.h * (0.15 + 0.85 * grow);
                dummy.scale.set(h * asp, h, 1);
                dummy.updateMatrix();
                mesh.setMatrixAt(i, dummy.matrix);
                dummy.scale.set(h * asp * haloGeoTex.scaleX, h * haloGeoTex.scaleY, 1);
                dummy.position.addScaledVector(HALO_BACK.set(Math.sin(dummy.rotation.y), 0, Math.cos(dummy.rotation.y)), -0.05);
                dummy.updateMatrix();
                haloMesh.setMatrixAt(hi++, dummy.matrix);
            });
            mesh.instanceMatrix.needsUpdate = true;
        });
        haloMesh.instanceMatrix.needsUpdate = true;
    };
    placeCards(0);

    // Motes of light drifting through everything.
    const moteCount = mobile ? 300 : 700;
    const motePos = new Float32Array(moteCount * 3);
    const moteCol = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
        const k = rand() * TABLE;
        const i0 = Math.min(TABLE - 1, Math.floor(k));
        motePos[i * 3] = tp[i0 * 3] + (rand() - 0.5) * 40;
        motePos[i * 3 + 1] = tp[i0 * 3 + 1] + (rand() - 0.5) * 22;
        motePos[i * 3 + 2] = tp[i0 * 3 + 2] + (rand() - 0.5) * 12;
        const w = 0.5 + rand() * 0.5;
        moteCol[i * 3] = 1.0 * w;
        moteCol[i * 3 + 1] = 0.85 * w;
        moteCol[i * 3 + 2] = 0.7 * w;
    }
    const motes = glowPoints({ positions: motePos, colors: moteCol, size: 0.1, fade: 0.003, maxPx: 6 });
    scene.add(motes.points);

    const light = sunlight(scene, { dir: new THREE.Vector3(-0.5, 0.45, -0.75), color: 0xffd2a0, intensity: 2.8, sky: 0xc3c7ff, ground: 0xffc6a0, ambient: 0.6, shadow: 5, mobile });

    const instance: WorldInstance = {
        scene,
        exposure: 0.95,
        path,
        steer: 1.4,
        shot: shotTrack([
            [0, 0.85, 0.3, 0, 2.4, 40],
            [0.06, 2.6, 0.9, 0.4, 6, 48],
            [0.2, 2.8, 0.2, 0.9, 5, 54],
            [0.35, 3.2, -0.6, -1.2, 4, 58],
            [0.5, 2.4, 0.6, 0.5, 5, 50],
            [0.7, 3.0, 0.3, -0.8, 5, 52],
            [0.88, 2.4, 0.6, 0.3, 4, 48],
            [1, 0.95, 0.3, 0, 2.6, 42],
        ]),
        update(f) {
            const t = f.still ? 0 : f.t;
            deckA.uniforms.uTime.value = deckB.uniforms.uTime.value = t;
            light.follow(f.laptop);
            placeCards(t);
            motes.update(ctx.renderer, t);
            tiles_update(t);
            debris_update(t);
            return { screen: "billion" };
        },
    };

    const tiles_update = (t: number) => {
        tileSeed.forEach((s, i) => {
            const a = s.a + t * 0.02;
            dummy.position.set(main.x + Math.sin(a) * s.r, main.y + s.y + Math.sin(t * 0.3 + s.ph) * 0.6, main.z + Math.cos(a) * s.r);
            dummy.rotation.set(0.6 + Math.sin(t * 0.2 + s.ph) * 0.4, a + 1.5, 0.4 + t * 0.05 * (i % 2 ? 1 : -1));
            dummy.scale.setScalar(s.s);
            dummy.updateMatrix();
            tiles.setMatrixAt(i, dummy.matrix);
        });
        tiles.instanceMatrix.needsUpdate = true;
    };
    const debris_update = (t: number) => {
        bits.forEach((b, i) => {
            dummy.position.set(b.x, b.y + Math.sin(t * b.sp + b.ph) * 0.7, b.z);
            dummy.rotation.set(t * b.sp * 0.7 + b.ph, t * b.sp + b.ph * 2, b.ph);
            dummy.scale.set(b.sx, 1, b.sz);
            dummy.updateMatrix();
            debris.setMatrixAt(i, dummy.matrix);
        });
        debris.instanceMatrix.needsUpdate = true;
    };
    tiles_update(0);
    debris_update(0);
    return instance;
}
const HALO_BACK = new THREE.Vector3();
