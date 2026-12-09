import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { put } from "./util";

/** What every section of the campus shares. */
export type Env = {
    scene: THREE.Scene;
    rand: () => number;
    /** Unit vector from the ground toward the sun. */
    sunToward: THREE.Vector3;
    /** Unit ground direction a shadow falls in. */
    away: THREE.Vector2;
    mobile: boolean;
    glow: THREE.Texture;
    /** Instance transforms for long soft shadow streaks (see `streak`). */
    decals: THREE.Matrix4[];
    environment: THREE.Texture;
    /** Static vertex-painted geometry from every section, merged into one mesh at the end. */
    statics: THREE.BufferGeometry[];
    /** Positions (x, y, z triples) of far lights that glow with the lamps. */
    glowAt: number[];
    /** Shrub instances (matrices and tints) gathered from the hills and the campus, drawn together. */
    shrubs: { matrices: THREE.Matrix4[]; colours: THREE.Color[] };
};

/** Add painted parts to the shared static mesh. */
export function addStatic(env: Env, parts: [THREE.BufferGeometry, number | THREE.Color][]) {
    env.statics.push(mergePainted(parts));
}

/** Add copies of an already painted geometry, one per transform, to the shared static mesh. */
export function addStaticAt(env: Env, geometry: THREE.BufferGeometry, matrices: THREE.Matrix4[]) {
    for (const m of matrices) env.statics.push(geometry.clone().applyMatrix4(m));
}

/** Queue a long soft shadow of length `length` and width `width` falling from (x, z) away from the sun. */
export function streak(env: Env, x: number, z: number, length: number, width: number) {
    const heading = Math.atan2(-env.away.y, env.away.x);
    put(env.decals, x + (env.away.x * length) / 2, 0.075, z + (env.away.y * length) / 2, heading, length, 1, width);
}

/** Planar UVs picked per face from its normal, so merged boxes keep a texture at a true scale. */
export function triplanarUV(g: THREE.BufferGeometry, perMetre: number) {
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
        const ax = Math.abs(n.getX(i));
        const ay = Math.abs(n.getY(i));
        const az = Math.abs(n.getZ(i));
        let u: number;
        let v: number;
        if (ax >= ay && ax >= az) {
            u = p.getZ(i);
            v = p.getY(i);
        } else if (az >= ay) {
            u = p.getX(i);
            v = p.getY(i);
        } else {
            u = p.getX(i);
            v = p.getZ(i);
        }
        uv[i * 2] = u * perMetre;
        uv[i * 2 + 1] = v * perMetre;
    }
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    return g;
}

/** Merge geometries that may differ in index or uv; everything is made non-indexed with position, normal and uv only. */
export function mergeLoose(list: THREE.BufferGeometry[]) {
    return mergeGeometries(
        list.map((g) => {
            const q = g.index ? g.toNonIndexed() : g.clone();
            for (const k of Object.keys(q.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") q.deleteAttribute(k);
            if (!q.attributes.uv) q.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(q.attributes.position.count * 2), 2));
            return q;
        }),
        false,
    )!;
}

/** Paint a whole geometry one colour (a vertex-colour attribute). */
export function paintGeometry(g: THREE.BufferGeometry, c: number | THREE.Color) {
    const col = new THREE.Color(c);
    const arr = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < arr.length; i += 3) col.toArray(arr, i);
    g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    return g;
}

/** Merge geometries into one with vertex colours; each part is painted by its own colour. */
export function mergePainted(parts: [THREE.BufferGeometry, number | THREE.Color][]) {
    return mergeGeometries(
        parts.map(([g, c]) => {
            const q = g.index ? g.toNonIndexed() : g.clone();
            for (const k of Object.keys(q.attributes)) if (k !== "position" && k !== "normal") q.deleteAttribute(k);
            return paintGeometry(q, c);
        }),
        false,
    )!;
}

/**
 * Make a decal material fade in with distance from the laptop, so a hand-placed soft shadow
 * only shows where the real shadow map no longer reaches. `tAlongShadow` reads the vertex
 * alpha as 0..1 along a shadow and tapers its far end.
 */
export function patchDecal(mat: THREE.MeshBasicMaterial, laptop: { value: THREE.Vector3 }, near: number, far: number, o: { opacity: number; taper?: boolean }) {
    mat.onBeforeCompile = (shader) => {
        shader.uniforms.uLap = laptop;
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vWp;")
            .replace(
                "#include <project_vertex>",
                `#include <project_vertex>
                vec4 wp4 = vec4(transformed, 1.0);
                #ifdef USE_INSTANCING
                wp4 = instanceMatrix * wp4;
                #endif
                vWp = (modelMatrix * wp4).xyz;`,
            );
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", "#include <common>\nuniform vec3 uLap;\nvarying vec3 vWp;")
            .replace(
                "#include <color_fragment>",
                `${o.taper ? "float tAlong = vColor.a; diffuseColor.a = 1.0 - smoothstep(0.55, 1.0, tAlong);" : "#include <color_fragment>"}
                diffuseColor.a *= ${o.opacity.toFixed(3)} * smoothstep(${near.toFixed(1)}, ${far.toFixed(1)}, distance(vWp.xz, uLap.xz));`,
            );
    };
    mat.customProgramCacheKey = () => `school-decal-${o.taper ? "t" : "s"}-${o.opacity}-${near}-${far}`;
    return mat;
}

/** The ground shadow of a box: its footprint and the footprint shifted along the shadow, as one polygon whose vertex alpha runs 0..1 along the shadow. */
export function boxShadow(x0: number, x1: number, z0: number, z1: number, height: number, sunToward: THREE.Vector3) {
    const k = height / Math.max(0.05, sunToward.y / Math.hypot(sunToward.x, sunToward.z));
    const dx = (-sunToward.x / Math.hypot(sunToward.x, sunToward.z)) * k;
    const dz = (-sunToward.z / Math.hypot(sunToward.x, sunToward.z)) * k;
    const pts: [number, number][] = [];
    for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) pts.push([x, z], [x + dx, z + dz]);
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const hull: [number, number][] = [];
    for (const p of pts) {
        while (hull.length >= 2 && cross(hull[hull.length - 2], hull[hull.length - 1], p) <= 0) hull.pop();
        hull.push(p);
    }
    const lower = hull.length + 1;
    for (let i = pts.length - 2; i >= 0; i--) {
        const p = pts[i];
        while (hull.length >= lower && cross(hull[hull.length - 2], hull[hull.length - 1], p) <= 0) hull.pop();
        hull.push(p);
    }
    hull.pop();
    const len = Math.hypot(dx, dz) || 1;
    const sx = dx / len;
    const sz = dz / len;
    const proj = hull.map(([x, z]) => x * sx + z * sz);
    const lo = Math.min(...proj);
    const hi = Math.max(...proj);
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    hull.forEach(([x, z], i) => {
        pos.push(x, 0.07, z);
        col.push(1, 1, 1, (proj[i] - lo) / (hi - lo || 1));
    });
    for (let i = 1; i < hull.length - 1; i++) idx.push(0, i + 1, i);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
    g.setIndex(idx);
    return g;
}

/** A person: shirt (instance-coloured) and body (legs, head, hair, hands, painted). */
export function personGeometries() {
    const shirt: THREE.BufferGeometry[] = [];
    const torso = new THREE.CapsuleGeometry(0.15, 0.4, 3, 10).scale(1, 1, 0.68).translate(0, 1.15, 0);
    shirt.push(torso);
    for (const s of [-1, 1]) shirt.push(new THREE.CapsuleGeometry(0.045, 0.38, 3, 6).rotateZ(s * 0.08).translate(s * 0.215, 1.12, 0));
    shirt.push(new THREE.BoxGeometry(0.28, 0.36, 0.13).translate(0, 1.2, -0.16));
    const body: [THREE.BufferGeometry, number][] = [];
    for (const s of [-1, 1]) {
        body.push([new THREE.CylinderGeometry(0.07, 0.055, 0.84, 8).translate(s * 0.085, 0.45, 0), 0x2b3345]);
        body.push([new THREE.BoxGeometry(0.1, 0.07, 0.22).translate(s * 0.085, 0.035, 0.04), 0xe6e2d8]);
        body.push([new THREE.SphereGeometry(0.04, 6, 5).translate(s * 0.225, 0.8, 0.02), 0xb98467]);
    }
    body.push([new THREE.SphereGeometry(0.105, 12, 10).scale(1, 1.1, 1).translate(0, 1.63, 0), 0xb98467]);
    body.push([new THREE.SphereGeometry(0.112, 12, 8, 0, 6.283, 0, 1.7).scale(1, 1.12, 1.05).translate(0, 1.65, -0.01), 0x1c1612]);
    body.push([new THREE.CylinderGeometry(0.045, 0.05, 0.1, 8).translate(0, 1.5, 0), 0xb98467]);
    return { shirt: mergeLoose(shirt.map((g) => g.toNonIndexed())), body: mergePainted(body) };
}

/** A hatchback-ish car about 4.3 m long: painted body, dark glass, four wheels. White paint, tinted per instance. */
export function carGeometry() {
    const body = new THREE.Shape();
    body.moveTo(-2.1, 0.34);
    body.lineTo(-2.14, 0.7);
    body.quadraticCurveTo(-2.1, 0.92, -1.75, 0.97);
    body.lineTo(-1.15, 1.04);
    body.quadraticCurveTo(-0.85, 1.42, -0.3, 1.47);
    body.lineTo(0.45, 1.45);
    body.quadraticCurveTo(0.85, 1.4, 1.15, 1.04);
    body.lineTo(1.9, 0.92);
    body.quadraticCurveTo(2.2, 0.85, 2.2, 0.6);
    body.lineTo(2.15, 0.34);
    body.closePath();
    const bodyGeo = new THREE.ExtrudeGeometry(body, { depth: 1.62, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.1, bevelSegments: 1, curveSegments: 4 }).translate(0, 0, -0.81);
    const glass = (pts: [number, number][]) => {
        const s = new THREE.Shape();
        s.moveTo(...pts[0]);
        for (const p of pts.slice(1)) s.lineTo(...p);
        s.closePath();
        return new THREE.ExtrudeGeometry(s, { depth: 1.86, bevelEnabled: false }).translate(0, 0, -0.93);
    };
    const parts: [THREE.BufferGeometry, number][] = [
        [bodyGeo, 0xffffff],
        [glass([[-1.05, 1.08], [-0.7, 1.38], [-0.38, 1.4], [-0.38, 1.08]]), 0x10141b],
        [glass([[-0.22, 1.08], [-0.22, 1.4], [0.42, 1.38], [0.95, 1.08]]), 0x10141b],
    ];
    for (const sx of [-1.38, 1.4])
        for (const sz of [-0.82, 0.82]) parts.push([new THREE.CylinderGeometry(0.33, 0.33, 0.24, 14).rotateX(Math.PI / 2).translate(sx, 0.33, sz), 0x0c0c0e]);
    return mergePainted(parts);
}

/** A park bench: slatted seat and back on steel legs. Vertex-painted. */
export function benchGeometry() {
    const wood = 0x8a6038;
    const steel = 0x25272b;
    const parts: [THREE.BufferGeometry, number][] = [];
    const b = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: number) => parts.push([new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), c]);
    for (let i = 0; i < 4; i++) b(-0.9, 0.9, 0.44, 0.48, -0.24 + i * 0.12, -0.14 + i * 0.12, wood);
    for (let i = 0; i < 3; i++) b(-0.9, 0.9, 0.62 + i * 0.12, 0.7 + i * 0.12, -0.27, -0.24, wood);
    for (const x of [-0.78, 0.78]) {
        b(x - 0.025, x + 0.025, 0, 0.44, -0.2, -0.16, steel);
        b(x - 0.025, x + 0.025, 0, 0.44, 0.16, 0.2, steel);
        b(x - 0.025, x + 0.025, 0.44, 0.9, -0.3, -0.26, steel);
        b(x - 0.03, x + 0.03, 0.66, 0.7, -0.3, 0.22, steel);
    }
    return mergePainted(parts);
}

/** A tapered lamp post with a bracket arm and a flat luminaire, about 4.4 m tall. The lens is returned separately. */
export function lampGeometries() {
    const parts: [THREE.BufferGeometry, number][] = [
        [new THREE.CylinderGeometry(0.04, 0.07, 4.4, 8).translate(0, 2.2, 0), 0x2b2e33],
        [new THREE.CylinderGeometry(0.11, 0.11, 0.35, 8).translate(0, 0.175, 0), 0x2b2e33],
        [new THREE.BoxGeometry(0.9, 0.04, 0.04).translate(0.4, 4.35, 0), 0x2b2e33],
        [new THREE.BoxGeometry(0.5, 0.1, 0.3).translate(0.85, 4.42, 0), 0x35383d],
    ];
    const lens = new THREE.PlaneGeometry(0.44, 0.24).rotateX(Math.PI / 2).translate(0.85, 4.365, 0);
    return { post: mergePainted(parts), lens };
}
