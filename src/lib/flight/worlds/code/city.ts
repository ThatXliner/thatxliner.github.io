import * as THREE from "three";
import { canvasTexture, random, type skyScene, type sunlight } from "../kit";
import { codeAtlas, puffSprite } from "./atlas";
import { Slabs } from "./facade";

/** Streets every 36 m, 14 m wide, with 22 m blocks between them. Street i runs along z at x = 36 i. */
export const PITCH = 36;
export const STREET = 14;
export const BLOCK = PITCH - STREET;

// ---- the hour ----

export interface Look {
    top: THREE.Color;
    horizon: THREE.Color;
    bottom: THREE.Color;
    sun: THREE.Color;
    light: THREE.Color;
    hemiSky: THREE.Color;
    hemiGround: THREE.Color;
    tower: THREE.Color;
    dir: THREE.Vector3;
    sunSize: number;
    lightI: number;
    hemiI: number;
    exposure: number;
    fogFar: number;
}
const look = (o: { top: number; horizon: number; bottom: number; sun: number; light: number; hemiSky: number; hemiGround: number; tower: number; dir: [number, number, number]; sunSize: number; lightI: number; hemiI: number; exposure: number; fogFar: number }): Look => ({
    ...o,
    top: new THREE.Color(o.top),
    horizon: new THREE.Color(o.horizon),
    bottom: new THREE.Color(o.bottom),
    sun: new THREE.Color(o.sun),
    light: new THREE.Color(o.light),
    hemiSky: new THREE.Color(o.hemiSky),
    hemiGround: new THREE.Color(o.hemiGround),
    tower: new THREE.Color(o.tower),
    dir: new THREE.Vector3(...o.dir).normalize(),
});

export const NIGHT = look({ top: 0x050a26, horizon: 0x3b2a7a, bottom: 0x3b2a7a, sun: 0xa9bcff, light: 0x7f95ff, hemiSky: 0x6676ff, hemiGround: 0x1a0f2e, tower: 0xffffff, dir: [-0.38, 0.3, -0.87], sunSize: 0.0007, lightI: 1.1, hemiI: 0.6, exposure: 1.05, fogFar: 430 });
export const DUSK = look({ top: 0x1c1b5e, horizon: 0xff8a70, bottom: 0xff8a70, sun: 0xffc08a, light: 0xffa467, hemiSky: 0xb8a0ff, hemiGround: 0x3a2030, tower: 0xffe9dc, dir: [0.3, 0.07, -0.95], sunSize: 0.0012, lightI: 2.2, hemiI: 0.85, exposure: 1.12, fogFar: 380 });
export const GLOW = look({ top: 0x2b3180, horizon: 0xffb7a2, bottom: 0xffb7a2, sun: 0xffdcae, light: 0xffc590, hemiSky: 0xd0b8ff, hemiGround: 0x4a3040, tower: 0xffeee4, dir: [0.12, 0.13, -0.98], sunSize: 0.0016, lightI: 2.4, hemiI: 0.95, exposure: 1.18, fogFar: 520 });

/** Moves the sky, fog and lights between two hours. */
export function atmosphere(scene: THREE.Scene, sky: ReturnType<typeof skyScene>["sky"], light: ReturnType<typeof sunlight>, towers: THREE.MeshBasicMaterial[]) {
    const fog = scene.fog as THREE.Fog;
    return (a: Look, b: Look, k: number) => {
        sky.top.value.lerpColors(a.top, b.top, k);
        sky.horizon.value.lerpColors(a.horizon, b.horizon, k);
        sky.bottom.value.lerpColors(a.bottom, b.bottom, k);
        sky.sunColor.value.lerpColors(a.sun, b.sun, k);
        sky.sunDir.value.lerpVectors(a.dir, b.dir, k).normalize();
        sky.sunSize.value = THREE.MathUtils.lerp(a.sunSize, b.sunSize, k);
        fog.color.copy(sky.horizon.value);
        (scene.background as THREE.Color).copy(sky.horizon.value);
        fog.far = THREE.MathUtils.lerp(a.fogFar, b.fogFar, k);
        light.sun.color.lerpColors(a.light, b.light, k);
        light.sun.intensity = THREE.MathUtils.lerp(a.lightI, b.lightI, k);
        light.hemi.color.lerpColors(a.hemiSky, b.hemiSky, k);
        light.hemi.groundColor.lerpColors(a.hemiGround, b.hemiGround, k);
        light.hemi.intensity = THREE.MathUtils.lerp(a.hemiI, b.hemiI, k);
        for (const m of towers) m.color.lerpColors(a.tower, b.tower, k);
        return THREE.MathUtils.lerp(a.exposure, b.exposure, k);
    };
}

// ---- towers ----

export interface TowerOptions {
    seed: number;
    mobile: boolean;
    /** Block columns and rows to fill, inclusive. Block (i, j) spans x from 36 i + 7 and z from 36 j + 7. */
    cols: [number, number];
    rows: [number, number];
    /** How tall the city wants to be here. */
    height(x: number, z: number): number;
    /** Blocks to leave alone. */
    reserve?(i: number, j: number): boolean;
}

const TINTS = [
    [1, 1, 1],
    [0.82, 0.94, 1.16],
    [1.12, 0.92, 1.1],
    [1, 1.06, 0.9],
    [0.9, 1, 1.1],
] as const;
const STARTS = [0, 0, 0, 0, 4, 9, 17, 29];

export function towers(opts: TowerOptions) {
    const rand = random(opts.seed);
    const slabs = new Slabs();
    const beacons: THREE.Vector3[] = [];
    const lot = (x: number, z: number, w: number, d: number) => {
        const base = opts.height(x, z) * (0.55 + rand() * 0.85);
        let h = THREE.MathUtils.clamp(rand() < 0.1 ? 6 + rand() * 8 : base, 7, 100);
        h = Math.round(h);
        const bright = 0.78 + rand() * 0.42;
        const tint = TINTS[Math.floor(rand() * TINTS.length)];
        const v = Math.floor(rand() * 64);
        const u = STARTS[Math.floor(rand() * STARTS.length)];
        const tiers: { w: number; d: number; y0: number; y1: number; dx: number; dz: number }[] = [];
        if (h > 30) {
            const a = Math.round(h * (0.5 + rand() * 0.15));
            tiers.push({ w, d, y0: 0, y1: a, dx: 0, dz: 0 });
            const top = h > 58 ? Math.round(h * 0.86) : h;
            tiers.push({ w: w * 0.76, d: d * 0.76, y0: a, y1: top, dx: (rand() - 0.5) * w * 0.14, dz: (rand() - 0.5) * d * 0.14 });
            if (h > 58) tiers.push({ w: w * 0.42, d: d * 0.42, y0: top, y1: h, dx: 0, dz: 0 });
        } else tiers.push({ w, d, y0: 0, y1: h, dx: 0, dz: 0 });
        for (const t of tiers) slabs.add({ x: x + t.dx, z: z + t.dz, w: t.w, d: t.d, y0: t.y0, y1: t.y1, bright, tint, u, v });
        if (h > 40 && rand() < 0.55) {
            const mast = 5 + rand() * 9;
            slabs.spar(x, z, 0.3, h, h + mast);
            if (h > 55) beacons.push(new THREE.Vector3(x, h + mast, z));
        } else if (h > 70) beacons.push(new THREE.Vector3(x, h + 0.6, z));
    };
    for (let i = opts.cols[0]; i <= opts.cols[1]; i++) {
        for (let j = opts.rows[0]; j <= opts.rows[1]; j++) {
            if (opts.reserve?.(i, j)) continue;
            const bx = PITCH * i + STREET / 2;
            const bz = PITCH * j + STREET / 2;
            if (rand() < 0.14) {
                lot(bx + BLOCK / 2, bz + BLOCK / 2, BLOCK - 2 - rand() * 2, BLOCK - 2 - rand() * 2);
                continue;
            }
            for (let a = 0; a < 2; a++) {
                for (let b = 0; b < 2; b++) {
                    if (rand() < 0.05) continue;
                    const w = 7.5 + rand() * 2.4;
                    const d = 7.5 + rand() * 2.4;
                    lot(bx + a * 12 + 5, bz + b * 12 + 5, w, d);
                }
            }
        }
    }
    const material = new THREE.MeshBasicMaterial({ map: codeAtlas(opts.mobile), vertexColors: true });
    const wallMesh = new THREE.Mesh(slabs.walls_(), material);
    const plainMesh = new THREE.Mesh(slabs.plain_(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    wallMesh.frustumCulled = plainMesh.frustumCulled = false;
    return { wallMesh, plainMesh, material, beacons, slabs };
}

/** Red aircraft lights on the tall towers, in two groups that pulse in turn. */
export function beaconLights(positions: THREE.Vector3[]) {
    const groups = [0, 1].map((k) => {
        const pts = positions.filter((_, i) => i % 2 === k);
        const g = new THREE.BufferGeometry().setFromPoints(pts);
        const m = new THREE.PointsMaterial({ color: 0xff5040, size: 3, map: puffSprite(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
        const p = new THREE.Points(g, m);
        p.frustumCulled = false;
        return p;
    });
    return {
        groups,
        update(t: number) {
            groups[0].material.opacity = 0.35 + 0.65 * Math.pow(Math.max(0, Math.sin(t * 1.6)), 3);
            groups[1].material.opacity = 0.35 + 0.65 * Math.pow(Math.max(0, Math.sin(t * 1.6 + Math.PI)), 3);
        },
    };
}

// ---- the ground ----

export function ground(mobile: boolean) {
    const px = mobile ? 512 : 1024;
    const m = px / PITCH;
    const half = (STREET / 2) * m;
    const tex = canvasTexture(
        px,
        px,
        (g, w) => {
            const c = w / 2;
            g.fillStyle = "#0d1122";
            g.fillRect(0, 0, w, w);
            g.fillStyle = "#080a14";
            g.fillRect(0, c - half, w, half * 2);
            g.fillRect(c - half, 0, half * 2, w);
            // Kerbs: a thin neon line down each street edge, cyan one way and magenta the other.
            const kerb = (x0: number, y0: number, x1: number, y1: number, colour: string) => {
                g.save();
                g.strokeStyle = colour;
                g.shadowColor = colour;
                g.shadowBlur = m * 0.9;
                g.lineWidth = Math.max(1.5, 0.12 * m);
                g.beginPath();
                g.moveTo(x0, y0);
                g.lineTo(x1, y1);
                g.stroke();
                g.restore();
            };
            for (const o of [-1, 1]) {
                const a = c + o * half;
                kerb(a, 0, a, c - half, "rgba(90,200,255,0.75)");
                kerb(a, c + half, a, w, "rgba(90,200,255,0.75)");
                kerb(0, a, c - half, a, "rgba(255,110,200,0.7)");
                kerb(c + half, a, w, a, "rgba(255,110,200,0.7)");
            }
            g.fillStyle = "#080a14";
            g.fillRect(c - half + 2, c - half + 2, half * 2 - 4, half * 2 - 4);
            // Lane lines and crossings.
            g.fillStyle = "rgba(230,205,130,0.55)";
            for (let s = 0; s < w; s += 4 * m) {
                if (Math.abs(s + m - c) > half + 1.5 * m) {
                    g.fillRect(c - 0.07 * m, s, 0.14 * m, 2 * m);
                    g.fillRect(s, c - 0.07 * m, 2 * m, 0.14 * m);
                }
            }
            g.fillStyle = "rgba(255,255,255,0.22)";
            for (const o of [-3.5, 3.5]) {
                for (let s = 0; s < w; s += 4 * m) {
                    if (Math.abs(s + m - c) > half + 1.5 * m) {
                        g.fillRect(c + o * m - 0.05 * m, s, 0.1 * m, 1.5 * m);
                        g.fillRect(s, c + o * m - 0.05 * m, 1.5 * m, 0.1 * m);
                    }
                }
            }
            g.fillStyle = "rgba(235,235,245,0.4)";
            for (let k = -6; k <= 6; k += 1) {
                const o = c + (k - 0.25) * 1.0 * m;
                for (const side of [-1, 1]) {
                    const far = c + side * (half + 2.3 * m);
                    g.fillRect(o, far - 1.0 * m, 0.5 * m, 2 * m);
                    g.fillRect(far - 1.0 * m, o, 2 * m, 0.5 * m);
                }
            }
        },
        { repeat: [161, 161] },
    );
    tex.anisotropy = 16;
    const size = PITCH * 161;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: tex, color: 0x6a6a80, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.85 }));
    mesh.receiveShadow = true;
    return mesh;
}

// ---- lamps ----

/** Street lamps down a street, a pole and a warm head. */
export function lamps(points: { x: number; z: number }[], height = 5.4) {
    const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.1, height, 6).translate(0, height / 2, 0), new THREE.MeshStandardMaterial({ color: 0x151823, roughness: 0.6, metalness: 0.5 }), points.length);
    const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc27a).multiplyScalar(1.6) }), points.length);
    const dummy = new THREE.Object3D();
    points.forEach((p, i) => {
        dummy.position.set(p.x, 0, p.z);
        dummy.updateMatrix();
        poles.setMatrixAt(i, dummy.matrix);
        dummy.position.set(p.x, height + 0.15, p.z);
        dummy.updateMatrix();
        heads.setMatrixAt(i, dummy.matrix);
    });
    const halos = haze(points.map((p) => ({ at: new THREE.Vector3(p.x, height + 0.15, p.z), size: 5, colour: new THREE.Color(0xff9a50).multiplyScalar(0.9) })), 0.5, true);
    return [poles, heads, halos];
}

// ---- traffic ----

export interface Lane {
    /** Start of the lane. */
    from: THREE.Vector3;
    /** Unit direction, horizontal. */
    dir: THREE.Vector3;
    length: number;
    cars: number;
    colour: THREE.Color;
    /** 1 for a car, bigger for something longer. */
    size?: number;
    speed: [number, number];
}

/** Pairs of lamps with a trail behind them running down lanes, moved entirely in the vertex shader. One draw call. */
export function traffic(lanes: Lane[], seed: number) {
    const rand = random(seed);
    const PER = 10;
    const total = lanes.reduce((n, l) => n + l.cars, 0) * PER;
    const start = new Float32Array(total * 3);
    const dir = new Float32Array(total * 3);
    const meta = new Float32Array(total * 4);
    const colour = new Float32Array(total * 4);
    const offset = new Float32Array(total * 2);
    let k = 0;
    const c = new THREE.Color();
    for (const lane of lanes) {
        for (let i = 0; i < lane.cars; i++) {
            const speed = lane.speed[0] + rand() * (lane.speed[1] - lane.speed[0]);
            const phase = (i + rand() * 0.8) / lane.cars;
            const tone = 0.75 + rand() * 0.6;
            for (let m = 0; m < PER; m++, k++) {
                const trail = m >> 1;
                const side = m & 1 ? 1 : -1;
                lane.from.toArray(start, k * 3);
                lane.dir.toArray(dir, k * 3);
                meta.set([lane.length, speed, phase, lane.size ?? 1], k * 4);
                c.copy(lane.colour).multiplyScalar(tone);
                c.toArray(colour, k * 4);
                colour[k * 4 + 3] = Math.pow(0.62, trail);
                offset.set([-trail * 0.8 * (lane.size ?? 1), side * 0.65 * (lane.size ?? 1)], k * 2);
            }
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(total * 3), 3));
    geometry.setAttribute("aStart", new THREE.BufferAttribute(start, 3));
    geometry.setAttribute("aDir", new THREE.BufferAttribute(dir, 3));
    geometry.setAttribute("aMeta", new THREE.BufferAttribute(meta, 4));
    geometry.setAttribute("aColour", new THREE.BufferAttribute(colour, 4));
    geometry.setAttribute("aOffset", new THREE.BufferAttribute(offset, 2));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const material = new THREE.ShaderMaterial({
        uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uScale: { value: 600 } }]),
        fog: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
            #include <fog_pars_vertex>
            attribute vec3 aStart; attribute vec3 aDir; attribute vec4 aMeta; attribute vec4 aColour; attribute vec2 aOffset;
            uniform float uTime; uniform float uScale;
            varying vec4 vColour;
            void main() {
                float s = mod(aMeta.z * aMeta.x + uTime * aMeta.y, aMeta.x);
                vec3 perp = vec3(-aDir.z, 0.0, aDir.x);
                vec3 world = aStart + aDir * (s + aOffset.x) + perp * aOffset.y + vec3(0.0, 0.55, 0.0);
                vec4 mvPosition = viewMatrix * vec4(world, 1.0);
                gl_Position = projectionMatrix * mvPosition;
                gl_PointSize = clamp(0.55 * aMeta.w * uScale / -mvPosition.z, 1.5, 70.0);
                vColour = aColour;
                #include <fog_vertex>
            }`,
        fragmentShader: /* glsl */ `
            #include <fog_pars_fragment>
            varying vec4 vColour;
            void main() {
                float d = length(gl_PointCoord - 0.5) * 2.0;
                float a = pow(clamp(1.0 - d, 0.0, 1.0), 2.4);
                gl_FragColor = vec4(vColour.rgb * a * vColour.a * 2.2, 1.0);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
                #include <fog_fragment>
            }`,
    });
    const mesh = new THREE.Points(geometry, material);
    mesh.frustumCulled = false;
    const px = new THREE.Vector2();
    return {
        mesh,
        update(t: number, renderer: THREE.WebGLRenderer) {
            material.uniforms.uTime.value = t;
            material.uniforms.uScale.value = renderer.getDrawingBufferSize(px).y / (2 * Math.tan((46 * Math.PI) / 360));
        },
    };
}

const WHITE = new THREE.Color(1, 0.8, 0.5);
const RED = new THREE.Color(1, 0.06, 0.05);
const CYAN = new THREE.Color(0.2, 0.85, 1);
const PINK = new THREE.Color(1, 0.25, 0.75);

/** Lanes down every street of a grid, plus a few high lanes of hover traffic across it. */
export function cityTraffic(opts: { cols: [number, number]; rows: [number, number]; mobile: boolean; seed: number }) {
    const lanes: Lane[] = [];
    const gap = opts.mobile ? 46 : 22;
    const z0 = PITCH * opts.rows[0];
    const z1 = PITCH * (opts.rows[1] + 1);
    const x0 = PITCH * opts.cols[0];
    const x1 = PITCH * (opts.cols[1] + 1);
    for (let i = opts.cols[0]; i <= opts.cols[1] + 1; i++) {
        for (const o of [-4.6, -1.7, 1.7, 4.6]) {
            const toward = o > 0;
            lanes.push({ from: new THREE.Vector3(PITCH * i + o, 0, toward ? z1 : z0), dir: new THREE.Vector3(0, 0, toward ? -1 : 1), length: z1 - z0, cars: Math.round((z1 - z0) / gap), colour: toward ? RED : WHITE, speed: [6, 12] });
        }
    }
    for (let j = opts.rows[0]; j <= opts.rows[1] + 1; j++) {
        for (const o of [-4.6, -1.7, 1.7, 4.6]) {
            const toward = o > 0;
            lanes.push({ from: new THREE.Vector3(toward ? x0 : x1, 0, PITCH * j + o), dir: new THREE.Vector3(toward ? 1 : -1, 0, 0), length: x1 - x0, cars: Math.round((x1 - x0) / (gap * 1.4)), colour: toward ? WHITE : RED, speed: [6, 12] });
        }
        for (const [y, colour] of [[26, CYAN], [43, PINK]] as const) {
            lanes.push({ from: new THREE.Vector3(x0, y, PITCH * j + (y > 30 ? 3 : -3)), dir: new THREE.Vector3(1, 0, 0), length: x1 - x0, cars: Math.round((x1 - x0) / (opts.mobile ? 150 : 90)), colour, speed: [14, 24], size: 1.5 });
        }
    }
    return traffic(lanes, opts.seed);
}

/** Soft haze: puffs of colour hung in the air. */
export function haze(spots: { at: THREE.Vector3; size: number; colour: THREE.Color }[], opacity: number, additive = false) {
    const geometry = new THREE.BufferGeometry().setFromPoints(spots.map((s) => s.at));
    const colours = new Float32Array(spots.length * 3);
    const sizes = new Float32Array(spots.length);
    spots.forEach((s, i) => {
        s.colour.toArray(colours, i * 3);
        sizes[i] = s.size;
    });
    geometry.setAttribute("color", new THREE.BufferAttribute(colours, 3));
    geometry.setAttribute("size", new THREE.BufferAttribute(sizes, 1));
    const material = new THREE.PointsMaterial({ map: puffSprite(), size: 1, vertexColors: true, transparent: true, opacity, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, sizeAttenuation: true });
    // Per-point sizes: PointsMaterial has none, so scale each in the shader.
    material.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader.replace("uniform float size;", "attribute float size; uniform float uSizeScale;").replace("gl_PointSize = size;", "gl_PointSize = size * uSizeScale;");
        shader.uniforms.uSizeScale = { value: 1 };
    };
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    return points;
}

/**
 * The sky dome is tone-mapped but fog is not, so far fog and the sky behind it would never
 * match. Leave the dome unmapped and the horizon disappears into the haze.
 */
export function matchFog(scene: THREE.Scene, rise = 1) {
    const disc = "c += sunColor * (smoothstep(1.0 - sunSize, 1.0 - sunSize * 0.6, d) * 0.9 + pow(d, 60.0) * 0.2);";
    const soft = "c += sunColor * (smoothstep(1.0 - sunSize * 2.5, 1.0, d) * 0.55 + pow(d, 30.0) * 0.28 + pow(d, 500.0) * 0.5);";
    for (const o of scene.children) {
        const m = (o as THREE.Mesh).material;
        if (m instanceof THREE.ShaderMaterial && m.fragmentShader.includes("sunDir")) {
            m.fragmentShader = m.fragmentShader.replace("#include <tonemapping_fragment>", "").replace(disc, soft).replace("pow(smoothstep(0.0, 1.0, h), 0.6)", `pow(smoothstep(0.0, ${rise.toFixed(2)}, h), 0.9)`);
            m.needsUpdate = true;
        }
    }
}

/** Stars on a shell around the camera. Fade them with `material.opacity`. */
export function stars(seed: number, count: number) {
    const rand = random(seed);
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < count; i++) {
        const y = 0.1 + rand() * 0.9;
        const a = rand() * Math.PI * 2;
        const r = Math.sqrt(1 - y * y);
        pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r).multiplyScalar(420));
    }
    const material = new THREE.PointsMaterial({ color: 0xdfe6ff, size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0.8, depthWrite: false, fog: false });
    const points = new THREE.Points(new THREE.BufferGeometry().setFromPoints(pts), material);
    points.frustumCulled = false;
    points.renderOrder = -0.5;
    points.onBeforeRender = (_r, _s, camera) => points.position.copy(camera.position);
    return points;
}
