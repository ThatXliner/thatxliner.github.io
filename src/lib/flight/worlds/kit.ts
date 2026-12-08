import * as THREE from "three";

/**
 * Small building blocks for worlds: a sky, terrain, a sun that keeps the laptop's shadow
 * sharp wherever it flies, deterministic randomness and noise, instanced scattering, and
 * canvas textures. Everything here is plain three.js; use as much or as little as fits.
 */

/** Deterministic random numbers, so a world looks the same on every visit. */
export function random(seed = 1) {
    let s = seed >>> 0 || 1;
    return () => {
        s ^= s << 13;
        s ^= s >>> 17;
        s ^= s << 5;
        return (s >>> 0) / 4294967296;
    };
}

/** Smooth 2D value noise in roughly -1..1. */
export function noise2(x: number, y: number) {
    const hash = (i: number, j: number) => {
        const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
        return h - Math.floor(h);
    };
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi);
    const b = hash(xi + 1, yi);
    const c = hash(xi, yi + 1);
    const d = hash(xi + 1, yi + 1);
    return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}

/** Fractal noise: several octaves of noise2. */
export function fbm(x: number, y: number, octaves = 4) {
    let sum = 0;
    let amp = 0.5;
    let f = 1;
    for (let i = 0; i < octaves; i++) {
        sum += noise2(x * f, y * f) * amp;
        f *= 2;
        amp *= 0.5;
    }
    return sum;
}

/** A new scene with a gradient sky dome and matching fog. Colours are hex. */
export function skyScene(opts: { top: number; horizon: number; bottom?: number; fog?: [near: number, far: number]; sun?: { dir: THREE.Vector3; color: number; size?: number } }) {
    const scene = new THREE.Scene();
    const horizon = new THREE.Color(opts.horizon);
    scene.background = horizon.clone();
    if (opts.fog) scene.fog = new THREE.Fog(horizon, opts.fog[0], opts.fog[1]);
    const uniforms = {
        top: { value: new THREE.Color(opts.top) },
        horizon: { value: horizon },
        bottom: { value: new THREE.Color(opts.bottom ?? opts.horizon) },
        sunDir: { value: (opts.sun?.dir ?? new THREE.Vector3(0, -1, 0)).clone().normalize() },
        sunColor: { value: new THREE.Color(opts.sun?.color ?? 0x000000) },
        sunSize: { value: opts.sun?.size ?? 0.03 },
    };
    const dome = new THREE.Mesh(
        new THREE.SphereGeometry(1, 48, 24),
        new THREE.ShaderMaterial({
            uniforms,
            side: THREE.BackSide,
            depthWrite: false,
            fog: false,
            vertexShader: "varying vec3 vDir; void main() { vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }",
            fragmentShader: /* glsl */ `
                uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunColor; uniform float sunSize;
                varying vec3 vDir;
                void main() {
                    float h = vDir.y;
                    vec3 c = h > 0.0 ? mix(horizon, top, pow(smoothstep(0.0, 1.0, h), 0.6)) : mix(horizon, bottom, smoothstep(0.0, -0.3, h));
                    float d = max(dot(normalize(vDir), sunDir), 0.0);
                    c += sunColor * (smoothstep(1.0 - sunSize, 1.0 - sunSize * 0.6, d) * 0.9 + pow(d, 60.0) * 0.2);
                    gl_FragColor = vec4(c, 1.0);
                    #include <tonemapping_fragment>
                    #include <colorspace_fragment>
                }`,
        }),
    );
    dome.frustumCulled = false;
    dome.renderOrder = -1;
    // Stays centred on the camera, so it's always at the horizon.
    dome.onBeforeRender = (_r, _s, camera) => dome.position.copy(camera.position);
    dome.scale.setScalar(500);
    scene.add(dome);
    return { scene, sky: uniforms };
}

/**
 * A terrain plane centred on (cx, cz), `size` metres across, with height from `height(x, z)`.
 * Vertex-coloured by `colour(x, z, y)` if given.
 */
export function terrain(opts: {
    size: number;
    segments: number;
    centre?: [number, number];
    height: (x: number, z: number) => number;
    colour?: (x: number, z: number, y: number) => THREE.Color;
    material?: THREE.MeshStandardMaterialParameters;
}) {
    const [cx, cz] = opts.centre ?? [0, 0];
    const geometry = new THREE.PlaneGeometry(opts.size, opts.size, opts.segments, opts.segments).rotateX(-Math.PI / 2);
    const pos = geometry.attributes.position;
    const colours = opts.colour ? new Float32Array(pos.count * 3) : null;
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i) + cx;
        const z = pos.getZ(i) + cz;
        const y = opts.height(x, z);
        pos.setXYZ(i, x, y, z);
        if (colours) opts.colour!(x, z, y).toArray(colours, i * 3);
    }
    if (colours) geometry.setAttribute("color", new THREE.BufferAttribute(colours, 3));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ roughness: 0.95, vertexColors: !!colours, ...opts.material }));
    mesh.receiveShadow = true;
    return mesh;
}

/**
 * Sun and sky light. The sun's shadow camera follows the laptop, so the laptop always casts a
 * crisp shadow on whatever it flies over. Call `follow(laptopPosition)` in update().
 */
export function sunlight(scene: THREE.Scene, opts: { dir: THREE.Vector3; color: number; intensity: number; sky: number; ground: number; ambient: number; shadow?: number; mobile?: boolean }) {
    const hemi = new THREE.HemisphereLight(opts.sky, opts.ground, opts.ambient);
    const sun = new THREE.DirectionalLight(opts.color, opts.intensity);
    const dir = opts.dir.clone().normalize();
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(opts.mobile ? 1024 : 2048);
    const r = opts.shadow ?? 3;
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.1, far: 40 });
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.02;
    scene.add(hemi, sun, sun.target);
    return {
        sun,
        hemi,
        follow(at: THREE.Vector3) {
            sun.target.position.copy(at);
            sun.position.copy(at).addScaledVector(dir, 15);
        },
    };
}

/** Many copies of one mesh, placed by `place(i, dummy)` setting the dummy's position/rotation/scale. */
export function scatter(geometry: THREE.BufferGeometry, material: THREE.Material, count: number, place: (i: number, dummy: THREE.Object3D) => void | THREE.Color) {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
        dummy.position.set(0, 0, 0);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        const colour = place(i, dummy);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        if (colour) mesh.setColorAt(i, colour);
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
}

/** A texture drawn with the 2D canvas API. */
export function canvasTexture(width: number, height: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, opts: { srgb?: boolean; repeat?: [number, number] } = {}) {
    const c = document.createElement("canvas");
    c.width = width;
    c.height = height;
    draw(c.getContext("2d")!, width, height);
    const tex = new THREE.CanvasTexture(c);
    if (opts.srgb !== false) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    if (opts.repeat) {
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(...opts.repeat);
    }
    return tex;
}

/** A smooth path through points, for `WorldInstance.path`. */
export const pathThrough = (points: [number, number, number][], tension = 0.5) =>
    new THREE.CatmullRomCurve3(
        points.map((p) => new THREE.Vector3(...p)),
        false,
        "catmullrom",
        tension,
    );
