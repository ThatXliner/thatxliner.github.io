import * as THREE from "three";
import { canvasTexture } from "../kit";

export const CATEGORIES = ["Reverse engineering", "Cryptography", "Binary exploitation", "Web security"];

const GREEN = new THREE.Color(0x3dff8f);
const UNLIT = new THREE.Color(0x1d2320);
const GLOW_TEXTURE = canvasTexture(
    64,
    64,
    (g, w, h) => {
        const grad = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        grad.addColorStop(0, "rgba(255,255,255,1)");
        grad.addColorStop(0.35, "rgba(255,255,255,0.25)");
        grad.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
    },
    { srgb: false },
);

export interface Flag {
    root: THREE.Group;
    /** `lit` 0..1: how captured the flag is. */
    set(lit: number): void;
}

/** A tall flag on a metal pole that waves, lights green and names its category when captured. */
export function createFlag(name: string, time: { value: number }, size = 1): Flag {
    const root = new THREE.Group();
    const height = 2.5 * size;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018 * size, 0.026 * size, height, 12).translate(0, height / 2, 0), new THREE.MeshStandardMaterial({ color: 0xa8b0ac, metalness: 0.9, roughness: 0.3 }));
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * size, 0.24 * size, 0.06 * size, 28).translate(0, 0.03 * size, 0), new THREE.MeshStandardMaterial({ color: 0x22282a, metalness: 0.8, roughness: 0.4 }));
    const cw = 1.4 * size;
    const ch = 0.9 * size;
    const cloth = new THREE.MeshStandardMaterial({ color: UNLIT.clone(), emissive: new THREE.Color(0), roughness: 0.75, side: THREE.DoubleSide });
    cloth.onBeforeCompile = (shader) => {
        shader.uniforms.time = time;
        const amp = (0.09 * size).toFixed(4);
        const wave = `position.x * 5.0 - time * 3.4 + position.y * 1.6`;
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", `#include <common>\nuniform float time;`)
            .replace(
                "#include <beginnormal_vertex>",
                `#include <beginnormal_vertex>\nfloat kk = position.x / ${cw.toFixed(3)};\nfloat cs = cos(${wave}) * ${amp} * kk;\nobjectNormal = normalize(vec3(-cs * 5.0 - sin(${wave}) * ${amp} / ${cw.toFixed(3)}, -cs * 1.6, 1.0));`,
            )
            .replace("#include <begin_vertex>", `#include <begin_vertex>\ntransformed.z += sin(${wave}) * ${amp} * kk;\ntransformed.y -= kk * kk * 0.07 * ${size.toFixed(3)};`);
    };
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(cw, ch, 28, 12).translate(cw / 2, 0, 0), cloth);
    flag.position.set(0.02 * size, height - ch / 2 - 0.08 * size, 0);
    const tag = new THREE.Mesh(
        new THREE.PlaneGeometry(3.2 * size, 0.4 * size),
        new THREE.MeshBasicMaterial({
            map: canvasTexture(1024, 128, (g) => {
                g.font = "500 62px ui-monospace, SFMono-Regular, Menlo, monospace";
                g.fillStyle = "#3dff8f";
                g.textBaseline = "middle";
                g.textAlign = "center";
                g.fillText(`✓ ${name}`, 512, 66);
            }),
            transparent: true,
            opacity: 0,
            depthWrite: false,
            toneMapped: false,
        }),
    );
    tag.position.set(0.75 * size, height + 0.36 * size, 0);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(4.2 * size, 4.2 * size), new THREE.MeshBasicMaterial({ map: GLOW_TEXTURE, color: GREEN, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    glow.position.set(cw / 2, height - ch / 2, 0.02);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.25 * size, 0.34 * size, 40).rotateX(-Math.PI / 2).translate(0, 0.07 * size, 0), new THREE.MeshBasicMaterial({ color: GREEN, transparent: true, opacity: 0, toneMapped: false }));
    root.add(pole, foot, flag, tag, glow, ring);
    return {
        root,
        set(lit) {
            cloth.color.copy(UNLIT).lerp(GREEN, lit * 0.3);
            cloth.emissive.copy(GREEN).multiplyScalar(lit * 0.5);
            (tag.material as THREE.MeshBasicMaterial).opacity = lit;
            (glow.material as THREE.MeshBasicMaterial).opacity = lit * 0.55;
            (ring.material as THREE.MeshBasicMaterial).opacity = lit;
        },
    };
}
