import * as THREE from "three";
import type { Laptop } from "./laptop";
import { CODE_LINES, tokenColour, tokens } from "./road";
import { chapterStart, CHAPTER_LEN, clamp01, inOut, smooth, type Frame } from "./timeline";

/**
 * A place to build together: other laptops fly in and take up formation beside yours,
 * one at a time, and stay through robotics. As Billion begins they peel off.
 */
const SLOTS: [number, number, number][] = [
    [-0.44, 0.03, -0.22],
    [0.44, 0.03, -0.22],
    [-0.88, 0.07, -0.46],
    [0.88, 0.07, -0.46],
    [-1.3, 0.12, -0.7],
    [1.3, 0.12, -0.7],
    [0, 0.24, -0.95],
];
const ACCENTS = ["#ffcb6b", "#c3e88d", "#89ddff", "#f78c6c", "#c792ea", "#ff8fa3", "#7ee0c3"];

function memberScreen(accent: string, seed: number) {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 330;
    const g = c.getContext("2d")!;
    g.fillStyle = "#0d0f14";
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = accent;
    g.fillRect(0, 0, c.width, 6);
    g.font = "500 17px ui-monospace, Menlo, monospace";
    for (let i = 0; i < 13; i++) {
        const line = CODE_LINES[(seed * 4 + i) % CODE_LINES.length];
        let x = 26;
        for (const token of tokens(line)) {
            g.fillStyle = i % 4 === 0 ? accent : tokenColour(token);
            g.fillText(token, x, 40 + i * 22);
            x += g.measureText(token).width;
        }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false;
    return tex;
}

export function createFlock(scene: THREE.Scene, laptop: Laptop) {
    const club = chapterStart("club");
    const leave = chapterStart("billion");
    const members = SLOTS.map((slot, i) => {
        const body = laptop.copy(memberScreen(ACCENTS[i], i));
        const root = new THREE.Group();
        root.add(body);
        root.visible = false;
        scene.add(root);
        return {
            root,
            slot: new THREE.Vector3(...slot),
            joinAt: club + 5 + i * 5.5,
            leaveAt: leave + 2 + i * 2.2,
            // Where it flies in from: high and wide on its own side.
            from: new THREE.Vector3(Math.sign(slot[0] || 1) * (2.6 + i * 0.2), 1.4 + (i % 3) * 0.3, -5 - i * 0.4),
            to: new THREE.Vector3(Math.sign(slot[0] || 1) * 3, 2.2, -8),
            phase: i * 1.7,
            joined: false,
        };
    });
    const at = new THREE.Vector3();
    const was = new THREE.Vector3();

    return {
        /** Calls `onJoin` with the member's index the frame it settles into formation. */
        update(frame: Frame, onJoin: (index: number) => void) {
            for (const [i, m] of members.entries()) {
                const arrive = inOut(clamp01((frame.d - m.joinAt) / 6));
                const depart = smooth(clamp01((frame.d - m.leaveAt) / 9));
                m.root.visible = arrive > 0 && depart < 1 && frame.d < leave + CHAPTER_LEN * 0.5;
                if (!m.root.visible) {
                    if (arrive === 0) m.joined = false;
                    continue;
                }
                if (arrive === 1 && !m.joined) {
                    m.joined = true;
                    onJoin(i);
                }
                was.copy(m.root.position);
                const bob = frame.still ? 0 : Math.sin(frame.t * 1.6 + m.phase) * 0.012;
                at.copy(m.slot).lerp(m.from, 1 - arrive).lerp(m.to, depart);
                m.root.position.set(frame.laptop.x * 0.85 + at.x, frame.laptop.y + at.y + bob, frame.laptop.z + at.z);
                const vx = (m.root.position.x - was.x) / Math.max(frame.dt, 1e-3);
                m.root.rotation.z = THREE.MathUtils.clamp(-vx * 0.25, -0.5, 0.5) * (frame.still ? 0 : 1);
                m.root.rotation.x = -0.1 - (1 - arrive) * 0.3 - depart * 0.4;
            }
        },
        joinedCount(d: number) {
            return members.filter((m) => d >= m.joinAt + 6 && d < m.leaveAt).length;
        },
    };
}
