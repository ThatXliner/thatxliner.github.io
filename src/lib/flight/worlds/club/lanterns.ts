import * as THREE from "three";

/**
 * Laptops as lanterns. One instanced mesh of simple glowing laptops that drift up from the sea
 * (positions computed in the vertex shader from time), plus a flock of them that gathers into
 * a constellation as `join` goes 0 to 1. A second pass draws the same lanterns mirrored under
 * the water, and a third a soft halo around each.
 */
const H = 95;

const MOTION = /* glsl */ `
    uniform float uTime; uniform float uJoin; uniform float uMirror; uniform float uH;
    attribute vec4 aMot; attribute vec3 aTarget; attribute vec3 aCol;
    vec3 lanternPos(vec3 base, out float fade) {
        float ph = aMot.y;
        fade = 1.0;
        if (aMot.z < 0.5) {
            float y = mod(base.y + uTime * aMot.x, uH);
            fade = smoothstep(0.0, 6.0, y) * (1.0 - smoothstep(uH * 0.7, uH, y));
            return vec3(base.x + sin(uTime * 0.11 + ph) * 1.6 + y * 0.05 * sin(ph * 2.3), y, base.z + cos(uTime * 0.09 + ph * 1.3) * 1.6);
        }
        vec3 hover = base + vec3(sin(uTime * 0.2 + ph) * 2.0, sin(uTime * 0.27 + ph * 1.7) * 1.2, cos(uTime * 0.17 + ph) * 2.0);
        float e = smoothstep(0.0, 1.0, clamp(uJoin * 1.8 - aMot.w * 0.8, 0.0, 1.0));
        vec3 sit = aTarget + vec3(sin(uTime * 0.5 + ph) * 0.12, sin(uTime * 0.4 + ph * 2.0) * 0.1, 0.0);
        return mix(hover, sit, e);
    }
`;

/** A laptop about 0.31 m wide: a slab and a lid leaning back, the screen face marked for glow. */
function laptopGeometry() {
    const base = new THREE.BoxGeometry(0.31, 0.012, 0.21).translate(0, 0.006, 0);
    const lid = new THREE.BoxGeometry(0.31, 0.21, 0.008);
    const n = lid.attributes.normal;
    const mark = (g: THREE.BufferGeometry, front: boolean) => {
        const a = new Float32Array(g.attributes.position.count);
        if (front) for (let i = 0; i < a.length; i++) a[i] = n.getZ(i) > 0.5 ? 1 : 0;
        g.setAttribute("aScreen", new THREE.BufferAttribute(a, 1));
    };
    mark(lid, true);
    mark(base, false);
    lid.translate(0, 0.105, 0).rotateX(-0.28).translate(0, 0.012, -0.105);
    const merged = new THREE.BufferGeometry();
    const parts = [base, lid];
    for (const name of ["position", "normal", "uv", "aScreen"]) {
        const size = parts[0].getAttribute(name).itemSize;
        const out = new Float32Array(parts.reduce((s, g) => s + g.getAttribute(name).count, 0) * size);
        let at = 0;
        for (const g of parts) {
            out.set(g.getAttribute(name).array, at);
            at += g.getAttribute(name).count * size;
        }
        merged.setAttribute(name, new THREE.BufferAttribute(out, size));
    }
    const index: number[] = [];
    let offset = 0;
    for (const g of parts) {
        for (const i of g.index!.array) index.push(i + offset);
        offset += g.attributes.position.count;
    }
    merged.setIndex(index);
    return merged;
}

export interface Lantern {
    position: THREE.Vector3;
    /** Metres wide is 0.31 times this. */
    scale: number;
    yaw: number;
    speed: number;
    phase: number;
    colour: THREE.Color;
    /** For flock lanterns: where they settle in the constellation, and when (0..1) they set off. */
    target?: THREE.Vector3;
    seed: number;
}

export function createLanterns(lanterns: Lantern[], opts: { map: THREE.Texture }) {
    const n = lanterns.length;
    const motion = new Float32Array(n * 4);
    const target = new Float32Array(n * 3);
    const colour = new Float32Array(n * 3);
    const matrices = new THREE.InstancedBufferAttribute(new Float32Array(n * 16), 16);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    lanterns.forEach((l, i) => {
        m.compose(l.position, q.setFromAxisAngle(up, l.yaw), new THREE.Vector3(l.scale, l.scale, l.scale));
        m.toArray(matrices.array as Float32Array, i * 16);
        motion.set([l.speed, l.phase, l.target ? 1 : 0, l.seed], i * 4);
        if (l.target) l.target.toArray(target, i * 3);
        l.colour.toArray(colour, i * 3);
    });
    const uniforms = { uTime: { value: 0 }, uJoin: { value: 0 }, uMirror: { value: 1 }, uH: { value: H }, uAlpha: { value: 1 }, map: { value: opts.map } };
    const shared = (g: THREE.BufferGeometry) => {
        g.setAttribute("aMot", new THREE.InstancedBufferAttribute(motion, 4));
        g.setAttribute("aTarget", new THREE.InstancedBufferAttribute(target, 3));
        g.setAttribute("aCol", new THREE.InstancedBufferAttribute(colour, 3));
        return g;
    };

    const body = (mirror: boolean) => {
        const mat = new THREE.ShaderMaterial({
            uniforms: { ...uniforms, uMirror: { value: mirror ? -1 : 1 }, uAlpha: { value: mirror ? 0.32 : 1 } },
            side: THREE.DoubleSide,
            transparent: mirror,
            depthWrite: !mirror,
            blending: mirror ? THREE.AdditiveBlending : THREE.NormalBlending,
            fog: false,
            vertexShader: /* glsl */ `
                ${MOTION}
                attribute float aScreen;
                varying float vScreen; varying vec3 vCol; varying vec3 vN; varying vec2 vUv; varying float vSeed;
                void main() {
                    vec3 baseP = instanceMatrix[3].xyz;
                    float s = length(instanceMatrix[0].xyz);
                    mat3 rot = mat3(instanceMatrix[0].xyz, instanceMatrix[1].xyz, instanceMatrix[2].xyz) / s;
                    float fade;
                    vec3 P = lanternPos(baseP, fade);
                    float rock = sin(uTime * 0.5 + aMot.y) * 0.14;
                    vec3 pl = position * s * fade;
                    pl = vec3(pl.x * cos(rock) - pl.y * sin(rock), pl.x * sin(rock) + pl.y * cos(rock), pl.z);
                    vec3 w = P + rot * pl;
                    w.y *= uMirror;
                    vScreen = aScreen; vCol = aCol; vUv = uv; vSeed = aMot.w;
                    vN = mat3(modelViewMatrix) * (rot * normal);
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(w, 1.0);
                }`,
            fragmentShader: /* glsl */ `
                uniform float uAlpha;
                varying float vScreen; varying vec3 vCol; varying vec3 vN; varying vec2 vUv; varying float vSeed;
                void main() {
                    float row = floor(vUv.y * 12.0);
                    float len = 0.22 + 0.6 * fract(sin(row * 12.9898 + vSeed * 91.0) * 43758.5453);
                    float bar = step(fract(vUv.y * 12.0), 0.5) * step(vUv.x, 0.08 + len) * step(0.07, vUv.x) * step(0.08, vUv.y) * step(vUv.y, 0.93);
                    vec3 screen = vCol * (0.4 + 0.65 * bar);
                    vec3 metal = vec3(0.06, 0.055, 0.075) + vCol * 0.08 * (0.5 + 0.5 * normalize(vN).y);
                    vec3 col = mix(metal, screen, vScreen);
                    gl_FragColor = vec4(col * uAlpha, 1.0);
                    #include <tonemapping_fragment>
                    #include <colorspace_fragment>
                }`,
        });
        const mesh = new THREE.InstancedMesh(shared(laptopGeometry()), mat, n);
        (mesh.instanceMatrix as THREE.InstancedBufferAttribute).copy(matrices);
        mesh.frustumCulled = false;
        return mesh;
    };

    const halo = (mirror: boolean) => {
        const mat = new THREE.ShaderMaterial({
            uniforms: { ...uniforms, uMirror: { value: mirror ? -1 : 1 }, uAlpha: { value: mirror ? 0.09 : 0.38 } },
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            fog: false,
            vertexShader: /* glsl */ `
                ${MOTION}
                varying vec2 vUv; varying vec3 vCol; varying float vFade;
                void main() {
                    float fade;
                    vec3 P = lanternPos(instanceMatrix[3].xyz, fade);
                    P.y *= uMirror;
                    float s = length(instanceMatrix[0].xyz);
                    vec4 mv = modelViewMatrix * vec4(P, 1.0);
                    mv.xy += position.xy * s * 1.5 * fade;
                    vUv = uv; vCol = aCol; vFade = fade;
                    gl_Position = projectionMatrix * mv;
                }`,
            fragmentShader: /* glsl */ `
                uniform sampler2D map; uniform float uAlpha;
                varying vec2 vUv; varying vec3 vCol; varying float vFade;
                void main() {
                    float a = texture2D(map, vUv).a;
                    gl_FragColor = vec4(vCol * a * uAlpha * vFade, 1.0);
                    #include <tonemapping_fragment>
                    #include <colorspace_fragment>
                }`,
        });
        const mesh = new THREE.InstancedMesh(shared(new THREE.PlaneGeometry(1, 1)), mat, n);
        (mesh.instanceMatrix as THREE.InstancedBufferAttribute).copy(matrices);
        mesh.frustumCulled = false;
        mesh.renderOrder = 2;
        return mesh;
    };

    const meshes = [body(false), body(true), halo(false), halo(true)];
    meshes[1].renderOrder = 1;
    const all = meshes.map((mesh) => (mesh.material as THREE.ShaderMaterial).uniforms);
    return {
        meshes,
        set(time: number, join: number) {
            for (const u of all) {
                u.uTime.value = time;
                u.uJoin.value = join;
            }
        },
    };
}
