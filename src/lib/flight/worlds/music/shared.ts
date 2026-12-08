import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { Shot } from "../contract";
import { canvasTexture } from "../kit";

/** White key pitch on a real piano, metres. */
export const WK = 0.0235;
/** Which white keys (counting from A) have a black key to their right. */
export const BLACK_AFTER = [true, false, true, true, false, true, true];

const PENTATONIC = [0, 2, 4, 7, 9];
/** The nth note of a C major pentatonic scale, as a MIDI number from `base`. */
export const pentatonic = (n: number, base = 48) => base + 12 * Math.floor(n / 5) + PENTATONIC[((n % 5) + 5) % 5];

const smooth = (t: number) => t * t * (3 - 2 * t);

/** A camera that moves between keyframed shots, easing each leg. */
export function track(keys: [c: number, shot: Shot][]) {
    return (c: number): Shot => {
        let i = 0;
        while (i < keys.length - 2 && c > keys[i + 1][0]) i++;
        const [c0, a] = keys[i];
        const [c1, b] = keys[i + 1];
        const t = smooth(THREE.MathUtils.clamp((c - c0) / (c1 - c0), 0, 1));
        const l = THREE.MathUtils.lerp;
        return { back: l(a.back, b.back, t), up: l(a.up, b.up, t), side: l(a.side, b.side, t), ahead: l(a.ahead, b.ahead, t), fov: l(a.fov, b.fov, t) };
    };
}

/**
 * A real-size keyboard, white key tops at y = 0, `keys` white keys wide, centred on x = cx. The
 * keys run front (z = zFront) to back along -z. Returns the group and the height black keys reach.
 */
export function restKeyboard(opts: { cx: number; zFront: number; keys: number; white: number; black: number }) {
    const { cx, zFront, keys } = opts;
    const group = new THREE.Group();
    const whiteMat = new THREE.MeshPhysicalMaterial({ color: opts.white, roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.2 });
    const blackMat = new THREE.MeshPhysicalMaterial({ color: opts.black, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.1 });
    const len = 0.2;
    const whites = new THREE.InstancedMesh(new RoundedBoxGeometry(WK - 0.0012, 0.03, len, 2, 0.0025).translate(0, -0.015, -len / 2), whiteMat, keys);
    const blackKeys: number[] = [];
    for (let i = 0; i < keys - 1; i++) if (BLACK_AFTER[i % 7]) blackKeys.push(i);
    const blacks = new THREE.InstancedMesh(new RoundedBoxGeometry(0.0135, 0.026, 0.12, 2, 0.003).translate(0, -0.003, -0.06), blackMat, blackKeys.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < keys; i++) {
        dummy.position.set(cx + (i - (keys - 1) / 2) * WK, 0, zFront);
        dummy.updateMatrix();
        whites.setMatrixAt(i, dummy.matrix);
    }
    blackKeys.forEach((k, j) => {
        dummy.position.set(cx + (k + 0.5 - (keys - 1) / 2) * WK, 0.0045, zFront - len + 0.12);
        dummy.updateMatrix();
        blacks.setMatrixAt(j, dummy.matrix);
    });
    for (const m of [whites, blacks]) m.castShadow = m.receiveShadow = true;
    // The key bed and the felt strip behind the keys.
    const bed = new THREE.Mesh(new THREE.BoxGeometry(keys * WK + 0.06, 0.05, len + 0.09), new THREE.MeshStandardMaterial({ color: 0x050405, roughness: 0.25, metalness: 0.2 }));
    bed.position.set(cx, -0.056, zFront - len / 2 - 0.02);
    bed.receiveShadow = true;
    const felt = new THREE.Mesh(new THREE.BoxGeometry(keys * WK, 0.008, 0.012), new THREE.MeshStandardMaterial({ color: 0x6b0f16, roughness: 1 }));
    felt.position.set(cx, -0.002, zFront - len - 0.005);
    group.add(whites, blacks, bed, felt);
    return { group, blackTop: 0.0145 };
}

/** Slow warm specks hanging in the light. Positions are fixed; the vertex shader drifts them. */
export function motes(count: number, rand: () => number, box: THREE.Box3, colour: number, size: number, drift = 0.4) {
    const pos = new Float32Array(count * 3);
    const phase = new Float32Array(count);
    for (let i = 0; i < count; i++) {
        pos[i * 3] = THREE.MathUtils.lerp(box.min.x, box.max.x, rand());
        pos[i * 3 + 1] = THREE.MathUtils.lerp(box.min.y, box.max.y, rand());
        pos[i * 3 + 2] = THREE.MathUtils.lerp(box.min.z, box.max.z, rand());
        phase[i] = rand() * 6.283;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute("phase", new THREE.BufferAttribute(phase, 1));
    const uniforms = { time: { value: 0 }, colour: { value: new THREE.Color(colour) }, size: { value: size }, drift: { value: drift } };
    const material = new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
            attribute float phase; uniform float time; uniform float size; uniform float drift; varying float vA;
            void main() {
                vec3 p = position + vec3(sin(time * 0.21 + phase * 3.0), sin(time * 0.17 + phase * 5.0) * 0.6, cos(time * 0.19 + phase * 2.0)) * drift;
                vec4 mv = modelViewMatrix * vec4(p, 1.0);
                gl_Position = projectionMatrix * mv;
                gl_PointSize = clamp(size * 900.0 / -mv.z, 1.0, 14.0);
                vA = 0.35 + 0.65 * (0.5 + 0.5 * sin(time * 0.6 + phase * 7.0)) ;
            }`,
        fragmentShader: /* glsl */ `
            uniform vec3 colour; varying float vA;
            void main() {
                float d = length(gl_PointCoord - 0.5) * 2.0;
                float a = smoothstep(1.0, 0.0, d);
                gl_FragColor = vec4(colour * a * vA, a * vA);
            }`,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    return { points, uniforms };
}

/** A soft beam of light: an additive panel whose brightness fades along its length and across its width. */
export function lightShaft(length: number, width: number, colour: number, opacity: number) {
    const tex = canvasTexture(
        64,
        256,
        (g, w, h) => {
            const grad = g.createLinearGradient(0, 0, 0, h);
            grad.addColorStop(0, "rgba(255,255,255,0)");
            grad.addColorStop(0.18, "rgba(255,255,255,0.9)");
            grad.addColorStop(1, "rgba(255,255,255,0)");
            g.fillStyle = grad;
            g.fillRect(0, 0, w, h);
            g.globalCompositeOperation = "destination-in";
            const side = g.createLinearGradient(0, 0, w, 0);
            side.addColorStop(0, "rgba(0,0,0,0)");
            side.addColorStop(0.5, "rgba(0,0,0,1)");
            side.addColorStop(1, "rgba(0,0,0,0)");
            g.fillStyle = side;
            g.fillRect(0, 0, w, h);
        },
        { srgb: true },
    );
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: colour, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    // Two crossed panels read as a volume from most angles.
    const g = new THREE.Group();
    const a = new THREE.Mesh(new THREE.PlaneGeometry(width, length), mat);
    const b = a.clone();
    b.rotation.y = Math.PI / 2;
    g.add(a, b);
    return g;
}
