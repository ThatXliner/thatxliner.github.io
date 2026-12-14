import * as THREE from "three";
import type { Laptop } from "./laptop";

export type StickerId = "vc-assist" | "dev-club" | "frc";

interface Design {
    /** Metres across, and how tall for each metre across. */
    width: number;
    aspect: number;
    /** Where it sits on the lid's back, metres from the middle, seen from behind. */
    x: number;
    y: number;
    turn: number;
    /** The sticker's outline, in a box `w` by `h`. */
    shape(g: CanvasRenderingContext2D, w: number, h: number): void;
    /** What's printed inside it. */
    print(g: CanvasRenderingContext2D, w: number, h: number, font: string): void;
}

const roundRect = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
};

const DESIGNS: Record<StickerId, Design> = {
    "vc-assist": {
        width: 0.085,
        aspect: 0.46,
        x: -0.068,
        y: 0.042,
        turn: 0.1,
        shape: (g, w, h) => roundRect(g, 0, 0, w, h, h / 2),
        print(g, w, h, font) {
            g.fillStyle = "#1d4ed8";
            g.fill();
            g.fillStyle = "#fff";
            g.beginPath();
            g.arc(h / 2, h / 2, h * 0.27, 0, Math.PI * 2);
            g.fill();
            g.strokeStyle = "#1d4ed8";
            g.lineWidth = h * 0.07;
            g.lineCap = g.lineJoin = "round";
            g.beginPath();
            g.moveTo(h * 0.38, h * 0.51);
            g.lineTo(h * 0.47, h * 0.6);
            g.lineTo(h * 0.63, h * 0.41);
            g.stroke();
            g.fillStyle = "#fff";
            g.font = `700 ${h * 0.4}px ${font}`;
            g.textBaseline = "middle";
            g.fillText("VC Assist", h * 0.88, h * 0.53, w - h * 1.1);
        },
    },
    "dev-club": {
        width: 0.064,
        aspect: 1,
        x: 0.07,
        y: 0.036,
        turn: -0.22,
        shape(g, w) {
            g.beginPath();
            g.arc(w / 2, w / 2, w / 2, 0, Math.PI * 2);
        },
        print(g, w, _h, font) {
            g.fillStyle = "#0d1117";
            g.fill();
            g.textAlign = "center";
            g.textBaseline = "middle";
            g.fillStyle = "#4ade80";
            g.font = `700 ${w * 0.4}px ui-monospace, SFMono-Regular, Menlo, monospace`;
            g.fillText("{ }", w / 2, w * 0.46);
            g.fillStyle = "#e6edf3";
            g.font = `600 ${w * 0.1}px ${font}`;
            g.fillText("VCSD DEV CLUB", w / 2, w * 0.74, w * 0.7);
        },
    },
    frc: {
        width: 0.07,
        aspect: 0.88,
        x: 0.012,
        y: -0.05,
        turn: -0.06,
        shape(g, w, h) {
            g.beginPath();
            for (let k = 0; k < 6; k++) {
                const a = Math.PI / 6 + (k * Math.PI) / 3;
                g.lineTo(w / 2 + (w / 2) * Math.cos(a) * 1.0, h / 2 + (h / 2) * Math.sin(a) * 1.14);
            }
            g.closePath();
        },
        print(g, w, h, font) {
            g.fillStyle = "#111827";
            g.fill();
            g.save();
            g.clip();
            g.fillStyle = "#f59e0b";
            g.fillRect(0, h * 0.7, w, h * 0.06);
            g.restore();
            g.textAlign = "center";
            g.textBaseline = "middle";
            g.fillStyle = "#f59e0b";
            g.font = `700 ${h * 0.13}px ${font}`;
            g.fillText("FRC TEAM", w / 2, h * 0.3);
            g.fillStyle = "#fff";
            g.font = `800 ${h * 0.3}px ${font}`;
            g.fillText("3256", w / 2, h * 0.5);
        },
    },
};

/** Pixels per metre on the sticker textures. */
const DENSITY = 6000;
/** The white vinyl margin a die-cut sticker has round its print, metres. */
const MARGIN = 0.0025;

function texture(design: Design, font: string) {
    const w = design.width * DENSITY;
    const h = w * design.aspect;
    const m = MARGIN * DENSITY;
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(w + 2 * m);
    canvas.height = Math.ceil(h + 2 * m);
    const g = canvas.getContext("2d")!;
    g.translate(m, m);
    design.shape(g, w, h);
    g.lineJoin = "round";
    g.lineWidth = 2 * m;
    g.strokeStyle = "#f4f4f2";
    g.stroke();
    g.fillStyle = "#f4f4f2";
    g.fill();
    design.shape(g, w, h);
    design.print(g, w, h, font);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    return { map, size: [canvas.width / DENSITY, canvas.height / DENSITY] as const };
}

/**
 * Stickers on the lid's back, one for each place the laptop has been. `set` lands one: it drops
 * onto the lid a little large and slightly lifted, and presses flat.
 */
export function createStickers(laptop: Laptop, ids: StickerId[]) {
    const font = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
    const { at, normal, right, up } = laptop.back;
    const basis = new THREE.Matrix4().makeBasis(right, up, normal);
    const facing = new THREE.Quaternion().setFromRotationMatrix(basis);
    const stickers = new Map<StickerId, { mesh: THREE.Mesh; home: THREE.Vector3; turn: number; shown: number }>();
    for (const id of ids) {
        if (stickers.has(id)) continue;
        const design = DESIGNS[id];
        const { map, size } = texture(design, font);
        const material = new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.38, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size[0], size[1]), material);
        mesh.quaternion.copy(facing);
        const home = at.clone().addScaledVector(right, design.x).addScaledVector(up, design.y).addScaledVector(normal, 0.0004);
        mesh.position.copy(home);
        mesh.visible = false;
        mesh.renderOrder = 1;
        laptop.lid.add(mesh);
        stickers.set(id, { mesh, home, turn: design.turn, shown: 0 });
    }
    const spin = new THREE.Quaternion();
    return {
        /** The middle of the lid's back, in the world. */
        middle: (out: THREE.Vector3) => laptop.lid.localToWorld(out.copy(at)),
        /** 0 not there, 1 stuck down. Returns true the moment it touches the lid. */
        set(id: StickerId, k: number) {
            const s = stickers.get(id);
            if (!s) return false;
            const touched = s.shown < 0.6 && k >= 0.6;
            s.shown = k;
            s.mesh.visible = k > 0;
            if (k <= 0) return false;
            const drop = 1 - Math.min(1, k / 0.6);
            s.mesh.scale.setScalar(1 + drop * 0.35);
            s.mesh.position.copy(s.home).addScaledVector(normal, drop * drop * 0.05);
            spin.setFromAxisAngle(normal, s.turn + drop * 0.5);
            s.mesh.quaternion.copy(spin).multiply(facing);
            (s.mesh.material as THREE.MeshStandardMaterial).opacity = Math.min(1, k / 0.25);
            return touched;
        },
    };
}
