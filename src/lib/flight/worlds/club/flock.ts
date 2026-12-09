import * as THREE from "three";
import type { Laptop } from "../../laptop";
import { CODE_LINES, tokenColour, tokens } from "../../road";
import type { WorldFrame } from "../contract";
import { canvasTexture } from "../kit";

/** One club member: where it settles beside our laptop, where it climbs in from, and when. */
export interface Slot {
    /** Metres to the laptop's right, up, and ahead of it, once settled. */
    right: number;
    up: number;
    ahead: number;
    /** The same offsets where it starts, out of sight. */
    from: [right: number, up: number, ahead: number];
    /** Path position c where it starts to climb in. */
    join: number;
    accent: string;
}

const UP = new THREE.Vector3(0, 1, 0);
const smooth = (x: number) => x * x * (3 - 2 * x);
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

function memberScreen(accent: string, seed: number) {
    const tex = canvasTexture(512, 330, (g, w, h) => {
        g.fillStyle = "#0d0f14";
        g.fillRect(0, 0, w, h);
        g.fillStyle = accent;
        g.fillRect(0, 0, w, 6);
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
    });
    tex.flipY = false;
    return tex;
}

function glowTexture() {
    return canvasTexture(128, 128, (g, w, h) => {
        const grad = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        grad.addColorStop(0, "rgba(255,255,255,1)");
        grad.addColorStop(0.25, "rgba(255,255,255,0.35)");
        grad.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
    });
}

/**
 * Club members flying in to take up formation around our laptop, one at a time. Each climbs a
 * curve from its start to its slot, levels out, and rings a chime as it settles. Positions are
 * a pure function of c, so scrolling back un-joins them.
 */
export function createFlock(scene: THREE.Scene, laptop: Laptop, slots: Slot[], opts: { glow: number; glowSize: number; span: number; midi: number[] }) {
    const glowMap = glowTexture();
    // One copy of the laptop supplies the parts. Its bodies are drawn instanced for every member at once,
    // so seven members cost the draw calls of one; only the screens differ and stay separate meshes.
    const proto = laptop.copy(memberScreen(slots[0].accent, 0));
    const parts = proto.children as THREE.Mesh[];
    const screenGeometry = parts[parts.length - 1].geometry;
    const bodies = parts.slice(0, -1).map((part) => {
        const mesh = new THREE.InstancedMesh(part.geometry, part.material, slots.length);
        mesh.frustumCulled = false;
        for (let i = 0; i < slots.length; i++) mesh.setMatrixAt(i, HIDDEN);
        scene.add(mesh);
        return mesh;
    });
    const members = slots.map((slot, i) => {
        const root = new THREE.Group();
        const pivot = new THREE.Group();
        pivot.add(new THREE.Mesh(screenGeometry, new THREE.MeshBasicMaterial({ map: memberScreen(slot.accent, i), toneMapped: false })));
        root.add(pivot);
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color: new THREE.Color(slot.accent).lerp(new THREE.Color(opts.glow), 0.5), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
        root.add(halo);
        root.visible = false;
        scene.add(root);
        return { slot, root, pivot, halo, phase: i * 1.7, joined: false };
    });
    const shown = slots.map(() => false);
    const basis = new THREE.Matrix4();
    const zero = new THREE.Vector3();
    const right = new THREE.Vector3();
    const from = new THREE.Vector3();
    const ctrl = new THREE.Vector3();
    const to = new THREE.Vector3();
    const rel = new THREE.Vector3();

    return {
        /** Moves the members for this frame; returns how many have settled. */
        update(f: WorldFrame) {
            right.crossVectors(f.heading, UP).normalize();
            let joined = 0;
            for (const [i, m] of members.entries()) {
                const arrive = THREE.MathUtils.clamp((f.c - m.slot.join) / opts.span, 0, 1);
                m.root.visible = arrive > 0;
                if (arrive === 0) {
                    m.joined = false;
                    if (shown[i]) for (const b of bodies) b.setMatrixAt(i, HIDDEN);
                    shown[i] = false;
                    continue;
                }
                shown[i] = true;
                if (arrive === 1) {
                    joined++;
                    if (!m.joined) {
                        m.joined = true;
                        f.sound.chime(opts.midi[i % opts.midi.length]);
                    }
                }
                // A quadratic curve that climbs nearly straight up from the start, then levels into the slot.
                const e = smooth(arrive);
                const s = m.slot;
                from.set(...s.from);
                to.set(s.right, s.up, s.ahead);
                ctrl.set(from.x * 0.85 + to.x * 0.15, to.y - 0.15, from.z * 0.6 + to.z * 0.4);
                rel.copy(from).lerp(ctrl, e);
                from.copy(ctrl).lerp(to, e);
                rel.lerp(from, e);
                const bob = f.still ? 0 : Math.sin(f.t * 0.9 + m.phase) * 0.012 * e;
                m.root.position.copy(f.laptop).addScaledVector(right, rel.x).addScaledVector(f.heading, rel.z);
                m.root.position.y += rel.y + bob;
                m.root.scale.setScalar(smooth(Math.min(1, arrive / 0.1)));
                m.root.quaternion.setFromRotationMatrix(basis.lookAt(zero, f.heading, UP));
                const climbing = 1 - e;
                m.pivot.rotation.set(0.5 * climbing * Math.sin(Math.PI * Math.min(1, arrive * 1.4)) + (f.still ? 0 : Math.sin(f.t * 0.7 + m.phase) * 0.02), 0, -Math.sign(s.right) * 0.45 * Math.sin(Math.PI * e) * climbing);
                const mat = m.halo.material;
                mat.opacity = 0.16 + 0.5 * Math.sin(Math.PI * Math.min(1, arrive * 1.15)) * 0.8 + 0.08 * Math.sin(f.t * 1.3 + m.phase) * (f.still ? 0 : 1);
                m.halo.scale.setScalar(opts.glowSize * (0.7 + 0.5 * Math.sin(Math.PI * arrive)));
                m.root.updateMatrixWorld(true);
                for (const b of bodies) b.setMatrixAt(i, m.pivot.matrixWorld);
            }
            for (const b of bodies) b.instanceMatrix.needsUpdate = true;
            return joined;
        },
    };
}
