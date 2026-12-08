import * as THREE from "three";
import { canvasTexture, fbm, random } from "../kit";

/**
 * A sea of clouds built from soft puffs: instanced camera-facing quads whose texture is a lumpy,
 * top-lit blob. Each puff is tinted by its height in the cloud and by how much it faces the sun,
 * so towers glow gold on top and sink to violet underneath. They are sorted far to near once.
 */

/** Four hand-painted puff variants in one atlas. Grey shading only; the instance colour tints it. */
function puffAtlas() {
    const R = random(5);
    return canvasTexture(1024, 1024, (g, w) => {
        const cell = w / 2;
        for (let k = 0; k < 4; k++) {
            const c = document.createElement("canvas");
            c.width = c.height = cell;
            const p = c.getContext("2d")!;
            const lobes: { x: number; y: number; r: number }[] = [];
            for (let i = 0; i < 46; i++) {
                const a = R() * Math.PI * 2;
                const d = Math.pow(R(), 0.7) * cell * 0.26;
                lobes.push({ x: cell / 2 + Math.cos(a) * d * 1.15, y: cell / 2 + Math.sin(a) * d * 0.8 + cell * 0.03, r: cell * (0.07 + R() * 0.09) * (1 - d / (cell * 0.5)) });
            }
            for (const l of lobes) {
                const gr = p.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
                gr.addColorStop(0, "rgba(185,185,192,0.9)");
                gr.addColorStop(0.6, "rgba(185,185,192,0.5)");
                gr.addColorStop(1, "rgba(185,185,192,0)");
                p.fillStyle = gr;
                p.fillRect(l.x - l.r, l.y - l.r, l.r * 2, l.r * 2);
            }
            // The sun-side of every lobe, painted only where there is already cloud.
            p.globalCompositeOperation = "source-atop";
            for (const l of lobes) {
                const x = l.x - l.r * 0.12;
                const y = l.y - l.r * 0.38;
                const gr = p.createRadialGradient(x, y, 0, x, y, l.r * 0.85);
                gr.addColorStop(0, "rgba(255,255,255,0.8)");
                gr.addColorStop(1, "rgba(255,255,255,0)");
                p.fillStyle = gr;
                p.fillRect(x - l.r, y - l.r, l.r * 2, l.r * 2);
            }
            const under = p.createLinearGradient(0, cell * 0.3, 0, cell * 0.78);
            under.addColorStop(0, "rgba(40,40,70,0)");
            under.addColorStop(1, "rgba(40,40,70,0.55)");
            p.fillStyle = under;
            p.fillRect(0, 0, cell, cell);
            p.globalCompositeOperation = "destination-in";
            const edge = p.createRadialGradient(cell / 2, cell / 2, cell * 0.12, cell / 2, cell / 2, cell * 0.5);
            edge.addColorStop(0, "rgba(0,0,0,1)");
            edge.addColorStop(0.7, "rgba(0,0,0,0.9)");
            edge.addColorStop(1, "rgba(0,0,0,0)");
            p.fillStyle = edge;
            p.fillRect(0, 0, cell, cell);
            g.drawImage(c, (k % 2) * cell, Math.floor(k / 2) * cell);
        }
    });
}

export interface Puff {
    x: number;
    y: number;
    z: number;
    /** Width in metres. */
    size: number;
    squash: number;
    colour: THREE.Color;
    opacity: number;
}

/** One draw call for every puff you give it. */
export function puffs(list: Puff[], opts: { fog: THREE.Color; fogRange: [number, number]; additive?: boolean; sway?: number }) {
    const sorted = [...list].sort((a, b) => a.z - b.z);
    const n = sorted.length;
    const geometry = new THREE.PlaneGeometry(1, 1);
    const tint = new Float32Array(n * 4);
    const misc = new Float32Array(n * 2);
    const material = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        uniforms: {
            map: { value: puffAtlas() },
            time: { value: 0 },
            sway: { value: opts.sway ?? 22 },
            fogColor: { value: opts.fog },
            fogRange: { value: new THREE.Vector2(...opts.fogRange) },
        },
        vertexShader: /* glsl */ `
            attribute vec4 aTint; attribute vec2 aMisc;
            uniform float time; uniform float sway; uniform vec2 fogRange;
            varying vec4 vTint; varying vec2 vUv; varying float vFog; varying float vNear; varying float vOp;
            void main() {
                vec4 c = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
                vec2 sc = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
                c.x += sin(time * 0.045 + c.z * 0.004) * sway;
                c.y += sin(time * 0.25 + c.x * 0.07 + c.z * 0.09 + aMisc.x * 6.283) * 0.3;
                vec4 mv = modelViewMatrix * c;
                mv.xy += position.xy * sc;
                float cell = floor(aMisc.x * 4.0);
                vUv = (uv + vec2(mod(cell, 2.0), floor(cell / 2.0))) * 0.5;
                float d = length(mv.xyz);
                vFog = smoothstep(fogRange.x, fogRange.y, d);
                vNear = smoothstep(3.0, 12.0, d);
                vTint = aTint;
                vOp = aMisc.y;
                gl_Position = projectionMatrix * mv;
            }`,
        fragmentShader: /* glsl */ `
            uniform sampler2D map; uniform vec3 fogColor;
            varying vec4 vTint; varying vec2 vUv; varying float vFog; varying float vNear; varying float vOp;
            void main() {
                vec4 t = texture2D(map, vUv);
                vec3 col = mix(vTint.rgb * t.rgb, fogColor, vFog);
                gl_FragColor = vec4(col, t.a * vOp * vNear * (1.0 - vFog * 0.25));
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, n);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const r = random(77);
    sorted.forEach((p, i) => {
        m.compose(new THREE.Vector3(p.x, p.y, p.z), q, s.set(p.size, p.size * p.squash, 1));
        mesh.setMatrixAt(i, m);
        p.colour.toArray(tint, i * 4);
        tint[i * 4 + 3] = 1;
        misc[i * 2] = r() * 0.999;
        misc[i * 2 + 1] = p.opacity;
    });
    geometry.setAttribute("aTint", new THREE.InstancedBufferAttribute(tint, 4));
    geometry.setAttribute("aMisc", new THREE.InstancedBufferAttribute(misc, 2));
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    return { mesh, time: material.uniforms.time };
}

/** Radial glow, additive: the sun's halo and the bloom under it. */
export function glowSprite(colour: number, size: number, opacity: number) {
    const map = canvasTexture(256, 256, (g, w) => {
        const grad = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
        grad.addColorStop(0, "rgba(255,255,255,1)");
        grad.addColorStop(0.12, "rgba(255,255,255,0.55)");
        grad.addColorStop(0.4, "rgba(255,255,255,0.12)");
        grad.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = grad;
        g.fillRect(0, 0, w, w);
    });
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: colour, opacity, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
    sprite.scale.setScalar(size);
    sprite.renderOrder = 0;
    return sprite;
}

/** The height of the cloud tops at (x, z), before the path's corridor is carved out. */
export function cloudTop(x: number, z: number) {
    return -1.2 + fbm(x / 26, z / 26) * 4.2 + fbm(x / 8 + 9, z / 8) * 1.6;
}
