import * as THREE from "three";

/**
 * A golden-hour sky: deep blue overhead, rose and amber toward the horizon, the sun low ahead
 * with a wide warm halo, and thin stratus streaks lit from below. `horizon` should match the fog.
 */
export function goldenSky(o: { sunDir: THREE.Vector3; horizon: number }) {
    const scene = new THREE.Scene();
    const horizon = new THREE.Color(o.horizon);
    scene.background = horizon.clone();
    const dome = new THREE.Mesh(
        new THREE.SphereGeometry(1, 48, 32),
        new THREE.ShaderMaterial({
            uniforms: { sunDir: { value: o.sunDir.clone().normalize() }, horizon: { value: horizon } },
            side: THREE.BackSide,
            depthWrite: false,
            fog: false,
            vertexShader: "varying vec3 vDir; void main() { vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }",
            fragmentShader: /* glsl */ `
                uniform vec3 sunDir; uniform vec3 horizon;
                varying vec3 vDir;
                float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
                float vnoise(vec2 p) {
                    vec2 i = floor(p); vec2 f = fract(p);
                    f = f * f * (3.0 - 2.0 * f);
                    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
                }
                float fbm(vec2 p) {
                    float s = 0.0; float a = 0.5;
                    for (int i = 0; i < 5; i++) { s += vnoise(p) * a; p = p * 2.03 + 7.1; a *= 0.5; }
                    return s;
                }
                void main() {
                    vec3 d = normalize(vDir);
                    float h = d.y;
                    float sunDot = max(dot(d, sunDir), 0.0);
                    vec3 zenith = vec3(0.06, 0.11, 0.38);
                    vec3 mid = vec3(0.2, 0.3, 0.64);
                    vec3 rose = vec3(0.95, 0.52, 0.4);
                    vec3 amber = horizon;
                    vec3 c = mix(amber, rose, smoothstep(0.0, 0.1, h));
                    c = mix(c, mid, smoothstep(0.06, 0.3, h));
                    c = mix(c, zenith, smoothstep(0.3, 0.9, h));
                    c = h < 0.0 ? mix(amber, vec3(0.2, 0.17, 0.2), smoothstep(0.0, -0.3, h)) : c;
                    // Stratus: long streaks across the sky, shadowed purple on the far side, gold near the sun.
                    vec2 p = vec2(d.x / (h + 0.16) * 0.7, d.z / (h + 0.16) * 2.4);
                    float n = fbm(p * 1.3 + vec2(3.0, 1.0));
                    float n2 = fbm(p * 3.1 + 11.0);
                    float cover = smoothstep(0.36, 0.66, n * 0.8 + n2 * 0.35) * smoothstep(0.03, 0.2, h) * (1.0 - smoothstep(0.55, 0.95, h));
                    vec3 cloudShade = vec3(0.45, 0.38, 0.55);
                    vec3 cloudLit = vec3(1.25, 0.72, 0.42);
                    vec3 cloudCol = mix(cloudShade, cloudLit, pow(sunDot, 0.7) * 0.8 + (1.0 - smoothstep(0.0, 0.4, h)) * 0.3);
                    c = mix(c, cloudCol, cover * 0.85);
                    // Sun: a hard core, a wide halo, and warm scattering along the horizon beneath it.
                    c += vec3(1.7, 0.9, 0.42) * (smoothstep(0.99985, 0.99996, sunDot) * 1.5 + pow(sunDot, 200.0) * 0.8 + pow(sunDot, 40.0) * 0.35 + pow(sunDot, 10.0) * 0.22 + pow(sunDot, 3.0) * 0.07);
                    c += vec3(0.8, 0.32, 0.07) * pow(sunDot, 3.0) * (1.0 - smoothstep(0.0, 0.3, h));
                    gl_FragColor = vec4(c, 1.0);
                    #include <tonemapping_fragment>
                    #include <colorspace_fragment>
                }`,
        }),
    );
    dome.frustumCulled = false;
    dome.renderOrder = -1;
    dome.onBeforeRender = (_r, _s, camera) => dome.position.copy(camera.position);
    dome.scale.setScalar(500);
    scene.add(dome);
    return scene;
}
