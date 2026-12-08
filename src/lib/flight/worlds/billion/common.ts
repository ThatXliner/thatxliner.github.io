import * as THREE from "three";
import type { Shot } from "../contract";

/** Keyframed values over c, joined with a Catmull-Rom spline. Each key is [c, ...values]. */
export function track(unsorted: number[][]) {
    const keys = [...unsorted].sort((a, b) => a[0] - b[0]);
    const n = keys[0].length - 1;
    const at = (i: number, k: number) => keys[Math.min(keys.length - 1, Math.max(0, i))][k];
    return (c: number, out: number[]) => {
        let i = 0;
        while (i < keys.length - 2 && c > keys[i + 1][0]) i++;
        const a = keys[i][0];
        const b = keys[i + 1][0];
        const t = Math.min(1, Math.max(0, (c - a) / (b - a)));
        for (let k = 1; k <= n; k++) {
            const p0 = at(i - 1, k);
            const p1 = at(i, k);
            const p2 = at(i + 1, k);
            const p3 = at(i + 2, k);
            out[k - 1] = 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
        }
        return out;
    };
}

/** A shot function from keys [c, back, up, side, ahead, fov]. Reuses one Shot object. */
export function shotTrack(keys: number[][]): (c: number) => Shot {
    const f = track(keys);
    const v = [0, 0, 0, 0, 0];
    const shot: Shot = { back: 0, up: 0, side: 0, ahead: 0, fov: 40 };
    return (c) => {
        f(c, v);
        shot.back = v[0];
        shot.up = v[1];
        shot.side = v[2];
        shot.ahead = v[3];
        shot.fov = v[4];
        return shot;
    };
}

export type P3 = [number, number, number];

/** A curve made of two curves end to end, each spanning half of c, so a landmark can sit at exactly c = 0.5. */
export class HalvesCurve extends THREE.Curve<THREE.Vector3> {
    constructor(
        private first: THREE.Curve<THREE.Vector3>,
        private second: THREE.Curve<THREE.Vector3>,
        private split = 0.5,
    ) {
        super();
    }
    getPoint(t: number, target = new THREE.Vector3()) {
        return this.getPointAt(t, target);
    }
    getPointAt(u: number, target = new THREE.Vector3()) {
        return u < this.split ? this.first.getPointAt(u / this.split, target) : this.second.getPointAt((u - this.split) / (1 - this.split), target);
    }
    getTangentAt(u: number, target = new THREE.Vector3()) {
        return u < this.split ? this.first.getTangentAt(u / this.split, target) : this.second.getTangentAt((u - this.split) / (1 - this.split), target);
    }
    getLength() {
        return this.first.getLength() + this.second.getLength();
    }
}

/** Points along a helix around a vertical axis, heading counter-clockwise seen from above. phi = 0 is the +z side. */
export function helix(out: P3[], axis: { x: number; z: number }, phi0: number, phi1: number, radius: (s: number) => number, height: (s: number) => number, step = 0.14) {
    const n = Math.max(2, Math.ceil(Math.abs(phi1 - phi0) / step));
    for (let i = 0; i <= n; i++) {
        const s = i / n;
        const phi = phi0 + (phi1 - phi0) * s;
        const r = radius(s);
        out.push([axis.x + r * Math.sin(phi), height(s), axis.z + r * Math.cos(phi)]);
    }
}

export const smoothstep = THREE.MathUtils.smoothstep;
export const lerp = THREE.MathUtils.lerp;
export const clamp = THREE.MathUtils.clamp;

/** Round glowing points, drawn additive, each with a colour and its own blink. Sizes are metres. */
export function glowPoints(opts: { positions: Float32Array; colors: Float32Array; seeds?: Float32Array; size: number; fade?: number; maxPx?: number }) {
    const count = opts.positions.length / 3;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(opts.positions, 3));
    geometry.setAttribute("aColor", new THREE.BufferAttribute(opts.colors, 3));
    geometry.setAttribute("aSeed", new THREE.BufferAttribute(opts.seeds ?? new Float32Array(count * 2), 2));
    const uniforms = {
        uTime: { value: 0 },
        uViewH: { value: 800 },
        uSize: { value: opts.size },
        uFade: { value: opts.fade ?? 0 },
        uMax: { value: opts.maxPx ?? 40 },
    };
    const material = new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
            uniform float uTime; uniform float uViewH; uniform float uSize; uniform float uFade; uniform float uMax;
            attribute vec3 aColor; attribute vec2 aSeed;
            varying vec3 vC;
            void main() {
                vec4 mv = modelViewMatrix * vec4(position, 1.0);
                gl_Position = projectionMatrix * mv;
                float d = max(-mv.z, 0.1);
                gl_PointSize = clamp(uSize * projectionMatrix[1][1] * uViewH * 0.5 / d, 1.5, uMax);
                float b = aSeed.y < 0.05 ? 1.0 : 0.16 + 0.84 * step(fract(uTime * aSeed.y + aSeed.x), 0.58);
                vC = aColor * b * exp(-d * uFade);
            }`,
        fragmentShader: /* glsl */ `
            varying vec3 vC;
            void main() {
                float d = length(gl_PointCoord - 0.5) * 2.0;
                float core = clamp(1.0 - d, 0.0, 1.0);
                gl_FragColor = vec4(vC * (0.5 + 1.7 * core * core), pow(core, 1.3));
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    const size = new THREE.Vector2();
    return {
        points,
        uniforms,
        update(renderer: THREE.WebGLRenderer, t: number) {
            renderer.getDrawingBufferSize(size);
            uniforms.uViewH.value = size.y;
            uniforms.uTime.value = t;
        },
    };
}
