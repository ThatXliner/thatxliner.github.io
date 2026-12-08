import * as THREE from "three";
import { random } from "../kit";

/** Additive light shafts: a cone per fixture, brightest at the lamp and fading to the floor. */
export function beamMaterial(strength: number) {
    return new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { uStrength: { value: strength }, uTime: { value: 0 } },
        vertexShader: /* glsl */ `
            varying vec3 vN; varying vec3 vV; varying float vH; varying vec3 vCol; varying float vSeed;
            void main() {
                mat4 im = instanceMatrix;
                vec4 mv = modelViewMatrix * im * vec4(position, 1.0);
                vN = normalize(mat3(modelViewMatrix) * mat3(im) * normal);
                vV = -mv.xyz;
                vH = 0.5 - position.y;
                vSeed = im[3].x * 0.13 + im[3].z * 0.31;
                #ifdef USE_INSTANCING_COLOR
                vCol = instanceColor;
                #else
                vCol = vec3(1.0);
                #endif
                gl_Position = projectionMatrix * mv;
            }`,
        fragmentShader: /* glsl */ `
            uniform float uStrength; uniform float uTime;
            varying vec3 vN; varying vec3 vV; varying float vH; varying vec3 vCol; varying float vSeed;
            void main() {
                float f = abs(dot(normalize(vN), normalize(vV)));
                float a = pow(f, 1.8) * pow(1.0 - vH, 1.7) * uStrength;
                a *= 0.88 + 0.12 * sin(uTime * 0.7 + vSeed * 6.0);
                gl_FragColor = vec4(vCol * a, a);
                #include <colorspace_fragment>
            }`,
    });
}

/** The unit cone every beam instance scales from: apex at the top, one unit across and one tall. */
export const beamGeometry = () => new THREE.CylinderGeometry(0.012, 0.5, 1, 28, 1, true);

const scratchMatrix = new THREE.Matrix4();
const scratchQuat = new THREE.Quaternion();
const scratchScale = new THREE.Vector3();
const scratchMid = new THREE.Vector3();
const scratchDir = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0);

/** Sets one beam instance to run from `from` to `to`, `spread` metres across at the far end. */
export function aimBeam(mesh: THREE.InstancedMesh, i: number, from: THREE.Vector3, to: THREE.Vector3, spread: number) {
    scratchDir.subVectors(to, from);
    const len = scratchDir.length();
    scratchDir.divideScalar(len);
    scratchQuat.setFromUnitVectors(DOWN, scratchDir);
    scratchMid.addVectors(from, to).multiplyScalar(0.5);
    scratchScale.set(spread, len, spread);
    scratchMatrix.compose(scratchMid, scratchQuat, scratchScale);
    mesh.setMatrixAt(i, scratchMatrix);
}

/** Dust motes hanging in the air, drifting slowly, catching light. They live in a box and wrap. */
export function moteCloud(opts: { count: number; size: THREE.Vector3; centre: THREE.Vector3; colour: number; pointSize: number; opacity: number; seed: number }) {
    const rand = random(opts.seed);
    const pos = new Float32Array(opts.count * 3);
    const seed = new Float32Array(opts.count);
    for (let i = 0; i < opts.count; i++) {
        pos[i * 3] = (rand() - 0.5) * opts.size.x;
        pos[i * 3 + 1] = (rand() - 0.5) * opts.size.y;
        pos[i * 3 + 2] = (rand() - 0.5) * opts.size.z;
        seed[i] = rand();
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    const uniforms = {
        uTime: { value: 0 },
        uSize: { value: opts.size.clone() },
        uColour: { value: new THREE.Color(opts.colour) },
        uPoint: { value: opts.pointSize },
        uScale: { value: 600 },
        uOpacity: { value: opts.opacity },
    };
    const material = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms,
        vertexShader: /* glsl */ `
            attribute float aSeed; uniform float uTime; uniform vec3 uSize; uniform float uPoint; uniform float uScale;
            varying float vFade;
            void main() {
                vec3 p = position;
                p.x += sin(uTime * 0.11 + aSeed * 40.0) * 0.8 + uTime * 0.03 * (aSeed - 0.5);
                p.y += sin(uTime * 0.07 + aSeed * 23.0) * 0.6 - uTime * 0.02;
                p.z += cos(uTime * 0.09 + aSeed * 31.0) * 0.8;
                p = mod(p + 0.5 * uSize, uSize) - 0.5 * uSize;
                vec4 mv = modelViewMatrix * vec4(p, 1.0);
                gl_Position = projectionMatrix * mv;
                gl_PointSize = clamp(uPoint * uScale / -mv.z, 1.0, 14.0);
                vFade = 0.45 + 0.55 * sin(uTime * (0.6 + aSeed) + aSeed * 50.0);
            }`,
        fragmentShader: /* glsl */ `
            uniform vec3 uColour; uniform float uOpacity; varying float vFade;
            void main() {
                float d = length(gl_PointCoord - 0.5) * 2.0;
                float a = smoothstep(1.0, 0.0, d) * uOpacity * vFade;
                gl_FragColor = vec4(uColour * a, a);
                #include <colorspace_fragment>
            }`,
    });
    const points = new THREE.Points(geometry, material);
    points.position.copy(opts.centre);
    points.frustumCulled = false;
    const size = new THREE.Vector2();
    points.onBeforeRender = (renderer, _scene, camera) => {
        renderer.getDrawingBufferSize(size);
        uniforms.uScale.value = size.y / (2 * Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov) / 2));
    };
    return { points, uniforms };
}
