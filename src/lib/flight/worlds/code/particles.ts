import * as THREE from "three";
import { GLYPH_COLS, GLYPH_ROWS, glyphSheet } from "./atlas";

const size = new THREE.Vector2();

export interface GlyphSpec {
    /** Where it begins. */
    at: THREE.Vector3;
    /** Where it has got to when its life is spent. */
    travel: THREE.Vector3;
    colour: THREE.Color;
    /** Metres across. */
    size: number;
    /** Lives per second. */
    speed: number;
    phase: number;
}

export interface GlyphOptions {
    /** 1 for a straight line, 2 for something that falls and speeds up. */
    pow: number;
    /** Life fraction by which it has faded in, and when it starts to fade out. */
    fade: [number, number];
    opacity?: number;
}

/**
 * Characters as particles, all moving in the vertex shader: each starts at `at`, travels
 * along `travel` over its life, and fades at both ends. One draw call for any number.
 */
export function glyphPoints(specs: GlyphSpec[], rand: () => number, opts: GlyphOptions) {
    const n = specs.length;
    const base = new Float32Array(n * 3);
    const travel = new Float32Array(n * 3);
    const colour = new Float32Array(n * 3);
    const life = new Float32Array(n * 4);
    specs.forEach((s, i) => {
        s.at.toArray(base, i * 3);
        s.travel.toArray(travel, i * 3);
        s.colour.toArray(colour, i * 3);
        life.set([s.phase, s.speed, s.size, Math.floor(rand() * GLYPH_COLS * GLYPH_ROWS)], i * 4);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(base, 3));
    geometry.setAttribute("aTravel", new THREE.BufferAttribute(travel, 3));
    geometry.setAttribute("aColour", new THREE.BufferAttribute(colour, 3));
    geometry.setAttribute("aLife", new THREE.BufferAttribute(life, 4));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const material = new THREE.ShaderMaterial({
        uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uMap: { value: glyphSheet() }, uScale: { value: 500 }, uPow: { value: opts.pow }, uFade: { value: new THREE.Vector2(...opts.fade) }, uOpacity: { value: opts.opacity ?? 1 } }]),
        fog: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
            #include <fog_pars_vertex>
            attribute vec3 aTravel; attribute vec3 aColour; attribute vec4 aLife;
            uniform float uTime; uniform float uScale; uniform float uPow; uniform vec2 uFade;
            varying vec3 vColour; varying float vAlpha; varying float vGlyph;
            void main() {
                float p = fract(aLife.x + uTime * aLife.y);
                vec3 world = position + aTravel * pow(p, uPow);
                world.x += sin(uTime * 0.7 + aLife.x * 40.0) * 0.12 * p;
                vec4 mvPosition = modelViewMatrix * vec4(world, 1.0);
                gl_Position = projectionMatrix * mvPosition;
                gl_PointSize = clamp(aLife.z * uScale / -mvPosition.z, 1.0, 96.0);
                vAlpha = smoothstep(0.0, uFade.x, p) * (1.0 - smoothstep(uFade.y, 1.0, p)) * smoothstep(1.5, 6.0, -mvPosition.z);
                vColour = aColour;
                vGlyph = aLife.w;
                #include <fog_vertex>
            }`,
        fragmentShader: /* glsl */ `
            #include <fog_pars_fragment>
            uniform sampler2D uMap; uniform float uOpacity;
            varying vec3 vColour; varying float vAlpha; varying float vGlyph;
            void main() {
                vec2 cell = vec2(mod(vGlyph, ${GLYPH_COLS}.0), floor(vGlyph / ${GLYPH_COLS}.0));
                vec2 uv = vec2((cell.x + gl_PointCoord.x) / ${GLYPH_COLS}.0, 1.0 - (cell.y + gl_PointCoord.y) / ${GLYPH_ROWS}.0);
                float m = texture2D(uMap, uv).a * vAlpha * uOpacity;
                if (m < 0.01) discard;
                gl_FragColor = vec4(vColour * m * 1.1, 1.0);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
                #include <fog_fragment>
            }`,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    return {
        points,
        /** Call each frame. Sizes are metres, turned to pixels for a typical 46 degree view. */
        update(t: number, renderer: THREE.WebGLRenderer) {
            material.uniforms.uTime.value = t;
            material.uniforms.uScale.value = renderer.getDrawingBufferSize(size).y / (2 * Math.tan((46 * Math.PI) / 360));
        },
    };
}
