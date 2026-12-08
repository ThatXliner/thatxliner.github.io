import * as THREE from "three";

/** Shared GLSL: a night sky of stars, a faint Milky Way and a low moon, as a function of direction. */
export const NIGHT_GLSL = /* glsl */ `
    float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
    float vnoise(vec3 p) {
        vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y),
                   mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y), f.z);
    }
    float starLayer(vec3 d, float scale, float density, float size, float t) {
        vec3 p = d * scale; vec3 id = floor(p); vec3 f = fract(p) - 0.5;
        float r = h31(id);
        if (r < density) return 0.0;
        vec3 off = vec3(h31(id + 7.1), h31(id + 13.7), h31(id + 3.3)) - 0.5;
        float b = smoothstep(size, 0.0, length(f - off * 0.6));
        return b * (0.35 + 0.65 * h31(id + 1.9)) * (0.72 + 0.28 * sin(t * (1.5 + r * 3.0) + r * 40.0));
    }
    vec3 nightLayer(vec3 d, float t, vec3 moonDir) {
        float up = smoothstep(-0.02, 0.05, d.y);
        float s = starLayer(d, 95.0, 0.955, 0.17, t) + starLayer(d, 44.0, 0.985, 0.24, t) * 1.7;
        vec3 col = vec3(0.82, 0.9, 1.0) * s * 1.5;
        float band = dot(d, normalize(vec3(0.35, 0.5, -0.8)));
        float dens = exp(-band * band * 12.0);
        float cl = vnoise(d * 6.0) * 0.6 + vnoise(d * 15.0) * 0.4;
        col += mix(vec3(0.22, 0.3, 0.6), vec3(0.6, 0.42, 0.5), vnoise(d * 3.0)) * dens * cl * cl * 0.85;
        float m = dot(d, moonDir);
        col += vec3(1.0, 0.88, 0.7) * (smoothstep(0.99988, 0.99992, m) * 3.0 + pow(max(m, 0.0), 260.0) * 0.1 + pow(max(m, 0.0), 700.0) * 0.5);
        return col * up;
    }
`;

/** The stars, galaxy and moon on a dome that rides with the camera, added over the sky gradient. */
export function starDome(moonDir: THREE.Vector3) {
    const uniforms = { time: { value: 0 }, moonDir: { value: moonDir.clone().normalize() } };
    const dome = new THREE.Mesh(
        new THREE.SphereGeometry(1, 48, 24),
        new THREE.ShaderMaterial({
            uniforms,
            side: THREE.BackSide,
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            fog: false,
            vertexShader: "varying vec3 vDir; void main() { vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }",
            fragmentShader: /* glsl */ `
                uniform float time; uniform vec3 moonDir; varying vec3 vDir;
                ${NIGHT_GLSL}
                void main() {
                    gl_FragColor = vec4(nightLayer(normalize(vDir), time, moonDir), 1.0);
                    #include <tonemapping_fragment>
                    #include <colorspace_fragment>
                }`,
        }),
    );
    dome.frustumCulled = false;
    dome.renderOrder = -1;
    dome.onBeforeRender = (_r, _s, camera) => dome.position.copy(camera.position);
    dome.scale.setScalar(480);
    return { dome, time: uniforms.time };
}

/** A calm sea that mirrors the night sky through slow ripples; the moon breaks into a glitter path. */
export function sea(opts: { top: number; horizon: number; deep: number; moonDir: THREE.Vector3 }) {
    const uniforms = {
        time: { value: 0 },
        top: { value: new THREE.Color(opts.top) },
        horizon: { value: new THREE.Color(opts.horizon) },
        deep: { value: new THREE.Color(opts.deep) },
        moonDir: { value: opts.moonDir.clone().normalize() },
    };
    const water = new THREE.Mesh(
        new THREE.PlaneGeometry(2600, 2600).rotateX(-Math.PI / 2),
        new THREE.ShaderMaterial({
            uniforms,
            fog: false,
            depthWrite: false,
            vertexShader: "varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
            fragmentShader: /* glsl */ `
                uniform float time; uniform vec3 top; uniform vec3 horizon; uniform vec3 deep; uniform vec3 moonDir; varying vec3 vW;
                ${NIGHT_GLSL}
                vec2 slope(vec2 p, float t, float far) {
                    vec2 n = vec2(0.0);
                    n += vec2(0.8, 0.6) * cos(dot(p, vec2(0.8, 0.6)) * 0.9 + t * 0.9) * 0.016;
                    n += vec2(-0.5, 0.86) * cos(dot(p, vec2(-0.5, 0.86)) * 1.7 + t * 1.3) * 0.009 * far;
                    n += (vec2(0.97, -0.2) * cos(dot(p, vec2(0.97, -0.2)) * 3.1 + t * 1.9) * 0.005 + vec2(0.1, 1.0) * cos(dot(p, vec2(0.1, 1.0)) * 6.3 + t * 2.6) * 0.003) * far * far;
                    return n;
                }
                void main() {
                    vec3 toCam = cameraPosition - vW;
                    float dist = length(toCam);
                    vec3 V = toCam / dist;
                    vec2 n = slope(vW.xz, time, 1.0 / (1.0 + dist * 0.03)) * (1.0 - 0.92 * smoothstep(60.0, 320.0, dist));
                    vec3 N = normalize(vec3(-n.x, 1.0, -n.y));
                    vec3 R = reflect(-V, N);
                    R.y = abs(R.y);
                    float s = pow(smoothstep(0.0, 1.0, R.y), 0.6);
                    vec3 sky = mix(horizon, top, s) + nightLayer(R, time, moonDir);
                    float fres = 0.03 + 0.97 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
                    vec3 col = mix(deep, sky, fres);
                    gl_FragColor = vec4(col, 1.0);
                    #include <tonemapping_fragment>
                    #include <colorspace_fragment>
                }`,
        }),
    );
    water.frustumCulled = false;
    water.renderOrder = -2;
    water.onBeforeRender = (_r, _s, camera) => {
        water.position.x = camera.position.x;
        water.position.z = camera.position.z;
    };
    return { water, time: uniforms.time };
}
