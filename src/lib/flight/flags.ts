import * as THREE from "three";
import { KEY_H, ROAD_W } from "./road";
import { chapterStart, clamp01, type Frame } from "./timeline";

/**
 * A different kind of challenge: the lights go out. Four flags stand in the dark, one per
 * category, and each one is captured, lit green and named, as you pass it.
 */
export const CATEGORIES = ["Reverse engineering", "Cryptography", "Binary exploitation", "Web security"];
const GREEN = new THREE.Color(0x3dff8f);
const UNLIT = new THREE.Color(0x1b1f1c);

function label(text: string) {
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 128;
    const g = c.getContext("2d")!;
    g.font = "500 52px ui-monospace, SFMono-Regular, Menlo, monospace";
    g.fillStyle = "#3dff8f";
    g.textBaseline = "middle";
    g.fillText(`✓ ${text}`, 8, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

export function createFlags(scene: THREE.Scene) {
    const start = chapterStart("ctf");
    const group = new THREE.Group();
    scene.add(group);
    const pole = new THREE.CylinderGeometry(0.008, 0.008, 0.95, 10).translate(0, 0.475, 0);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x9aa09c, metalness: 0.9, roughness: 0.35 });
    const cloth = new THREE.PlaneGeometry(0.34, 0.22, 24, 12).translate(0.17, 0, 0);
    const time = { value: 0 };

    const flags = CATEGORIES.map((name, i) => {
        const side = i % 2 ? 1 : -1;
        const d = start + 12 + i * 11;
        const root = new THREE.Group();
        root.position.set(side * (ROAD_W / 2 + 0.22), KEY_H, -d);
        root.rotation.y = side > 0 ? Math.PI : 0;
        const stick = new THREE.Mesh(pole, poleMat);
        const material = new THREE.MeshStandardMaterial({ color: UNLIT.clone(), emissive: new THREE.Color(0), roughness: 0.8, side: THREE.DoubleSide });
        material.onBeforeCompile = (shader) => {
            shader.uniforms.time = time;
            shader.vertexShader = shader.vertexShader
                .replace("#include <common>", "#include <common>\nuniform float time;")
                .replace(
                    "#include <begin_vertex>",
                    "#include <begin_vertex>\nfloat k = position.x / 0.34;\ntransformed.z += sin(position.x * 26.0 - time * 5.0 + position.y * 4.0) * 0.022 * k;\ntransformed.y -= k * k * 0.02;",
                );
        };
        const flag = new THREE.Mesh(cloth, material);
        flag.position.y = 0.82;
        const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.1), new THREE.MeshBasicMaterial({ map: label(name), transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
        tag.position.set(0.02, 0.6, 0.002);
        tag.scale.x = side > 0 ? -1 : 1;
        root.add(stick, flag, tag);
        group.add(root);
        const light = new THREE.PointLight(GREEN, 0, 1.6, 1.8);
        light.position.set(0.17, 0.8, 0.15);
        root.add(light);
        return { d, material, tag, light, captured: false, name };
    });

    return {
        /** Calls `onCapture` with the flag's index the frame it's captured; returns how many are. */
        update(frame: Frame, onCapture: (index: number) => void) {
            const near = frame.d > start - 20 && frame.d < start + 70;
            group.visible = near;
            time.value = frame.t;
            if (!near) return frame.d > start ? flags.length : 0;
            for (const [i, f] of flags.entries()) {
                // Captured a few metres out, so you see it happen ahead of you.
                const lit = clamp01((frame.d - f.d + 4) / 1.2);
                if (lit > 0 && !f.captured) onCapture(i);
                f.captured = lit > 0;
                f.material.color.copy(UNLIT).lerp(GREEN, lit * 0.5);
                f.material.emissive.copy(GREEN).multiplyScalar(lit * 0.9);
                (f.tag.material as THREE.MeshBasicMaterial).opacity = lit;
                f.light.intensity = lit * 1.6;
            }
            return flags.filter((f) => f.captured).length;
        },
    };
}
