import * as THREE from "three";
import { canvasTexture, random } from "../kit";

/** Pixels per metre on painted walls. */
const PX = 80;

export interface Pane {
    /** Centre, metres from the wall's left edge. */
    cx: number;
    /** Metres above the wall's foot. */
    bottom: number;
    w: number;
    h: number;
    arch?: boolean;
    door?: boolean;
    lit: boolean;
    cols: number;
    rows: number;
    /** Silhouettes of students and a teacher in the lit room. */
    people?: boolean;
}

export interface WallSpec {
    w: number;
    h: number;
    plinth: number;
    /** Heights of string courses, metres. */
    bands: number[];
    panes: Pane[];
    seed: number;
    /** Limestone instead of brick. */
    stone?: boolean;
    /** Cornice with dentils along the top. */
    cornice?: boolean;
}

export interface Surface {
    map: THREE.Texture;
    bump: THREE.Texture;
    glow: THREE.Texture;
}

const STONE = "#d6ccb6";
const STONE_BUMP = 175;

type Mode = "map" | "bump" | "glow";

function brickField(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, mode: Mode, rand: () => number, tone: number[]) {
    if (mode === "glow") return;
    const bw = 22;
    const bh = 7;
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.fillStyle = mode === "map" ? "#8d7c6c" : "#4a4a4a";
    g.fillRect(x, y, w, h);
    for (let r = 0; r * bh < h + bh; r++) {
        const off = (r % 2) * (bw / 2);
        for (let cx = -off; cx < w; cx += bw) {
            const j = rand() * 34 - 17;
            const k = rand() < 0.06 ? -30 : rand() < 0.05 ? 22 : 0;
            if (mode === "map") g.fillStyle = `rgb(${tone[0] + j + k},${tone[1] + j * 0.55 + k * 0.5},${tone[2] + j * 0.45 + k * 0.4})`;
            else {
                const v = 190 + rand() * 50;
                g.fillStyle = `rgb(${v},${v},${v})`;
            }
            g.fillRect(x + cx + 1, y + r * bh + 1, bw - 2, bh - 2);
        }
    }
    g.restore();
}

function ashlar(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, mode: Mode, rand: () => number, course = 22, long = 48) {
    if (mode === "glow") return;
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.fillStyle = mode === "map" ? "#a79b86" : "#8a8a8a";
    g.fillRect(x, y, w, h);
    for (let r = 0; r * course < h + course; r++) {
        const off = (r % 2) * (long / 2) + rand() * 6;
        for (let cx = -off; cx < w; cx += long) {
            const j = rand() * 16 - 8;
            if (mode === "map") g.fillStyle = `rgb(${214 + j},${204 + j},${182 + j})`;
            else {
                const v = STONE_BUMP + rand() * 30;
                g.fillStyle = `rgb(${v},${v},${v})`;
            }
            g.fillRect(x + cx + 1.5, y + r * course + 1.5, long - 3, course - 3);
        }
    }
    g.restore();
}

function archPath(g: CanvasRenderingContext2D, x: number, top: number, w: number, bottom: number) {
    const r = w / 2;
    g.beginPath();
    g.moveTo(x, bottom);
    g.lineTo(x, top + r);
    g.arc(x + r, top + r, r, Math.PI, 0);
    g.lineTo(x + w, bottom);
    g.closePath();
}

function person(g: CanvasRenderingContext2D, cx: number, floorY: number, standing: boolean, rand: () => number) {
    const head = (standing ? 0.115 : 0.1) * PX;
    const bodyH = (standing ? 1.0 : 0.5) * PX;
    const bw = (standing ? 0.5 : 0.44) * PX;
    const topY = floorY - bodyH - head * 1.5;
    g.fillStyle = `rgba(${34 + rand() * 12},${20 + rand() * 6},${14},0.93)`;
    g.beginPath();
    g.arc(cx, topY, head, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.roundRect(cx - bw / 2, topY + head * 1.15, bw, bodyH + head * 0.4, [bw * 0.45, bw * 0.45, 0, 0]);
    g.fill();
    if (!standing && rand() < 0.35) {
        g.lineWidth = 0.07 * PX;
        g.strokeStyle = g.fillStyle;
        g.lineCap = "round";
        g.beginPath();
        g.moveTo(cx + bw * 0.4, topY + head * 2.6);
        g.lineTo(cx + bw * 0.62, topY - head * 1.2);
        g.stroke();
    }
}

function paintPane(g: CanvasRenderingContext2D, p: Pane, H: number, mode: Mode, rand: () => number) {
    const w = p.w * PX;
    const h = p.h * PX;
    const x = p.cx * PX - w / 2;
    const bottom = H - p.bottom * PX;
    const top = bottom - h;
    const fw = (p.door ? 0.07 : 0.06) * PX;
    const shape = () => (p.arch ? archPath(g, x, top, w, bottom) : (g.beginPath(), g.rect(x, top, w, h)));

    if (mode !== "glow") {
        // Stone surround, lintel and sill.
        const s = 0.14 * PX;
        g.fillStyle = mode === "map" ? STONE : `rgb(${STONE_BUMP + 40},${STONE_BUMP + 40},${STONE_BUMP + 40})`;
        if (p.arch) {
            archPath(g, x - s, top - s, w + s * 2, bottom + (p.door ? 0 : 0.1 * PX));
            g.fill();
        } else {
            g.fillRect(x - s, top - 0.3 * PX, w + s * 2, 0.3 * PX + h);
            if (!p.door) g.fillRect(x - s * 1.2, bottom, w + s * 2.4, 0.12 * PX);
        }
        if (mode === "map" && !p.door) {
            const stain = g.createLinearGradient(0, bottom + 0.12 * PX, 0, bottom + 1.1 * PX);
            stain.addColorStop(0, "rgba(0,0,0,0.22)");
            stain.addColorStop(1, "rgba(0,0,0,0)");
            g.fillStyle = stain;
            g.fillRect(x + 4, bottom + 0.12 * PX, w - 8, 1.0 * PX);
        }
    }

    // Glass.
    shape();
    if (mode === "bump") {
        g.fillStyle = "rgb(40,40,40)";
        g.fill();
    } else if (mode === "map") {
        g.fillStyle = p.door ? "#3a2618" : p.lit ? "#2a1a10" : "#121827";
        g.fill();
        if (!p.lit && !p.door) {
            g.save();
            shape();
            g.clip();
            const sheen = g.createLinearGradient(x, top, x + w, bottom);
            sheen.addColorStop(0, "rgba(140,170,230,0.30)");
            sheen.addColorStop(0.55, "rgba(140,170,230,0.04)");
            sheen.addColorStop(1, "rgba(0,0,0,0)");
            g.fillStyle = sheen;
            g.fillRect(x, top, w, h);
            g.restore();
        }
    } else {
        g.save();
        shape();
        g.clip();
        if (p.lit || p.door) {
            const grad = g.createLinearGradient(0, top, 0, bottom);
            grad.addColorStop(0, p.door ? "#ffeccb" : "#ffe6b8");
            grad.addColorStop(1, p.door ? "#ffc878" : "#eca85c");
            g.fillStyle = grad;
            g.fillRect(x, top, w, h);
            if (!p.door) {
                const pool = g.createRadialGradient(x + w / 2, top, 0, x + w / 2, top, w * 0.9);
                pool.addColorStop(0, "rgba(255,255,240,0.9)");
                pool.addColorStop(1, "rgba(255,255,240,0)");
                g.fillStyle = pool;
                g.fillRect(x, top, w, h);
            }
            if (p.people) {
                const n = 1 + Math.floor(rand() * 3);
                for (let i = 0; i < n; i++) person(g, x + w * ((i + 0.5 + (rand() - 0.5) * 0.3) / n), bottom + 0.02 * PX, false, rand);
                if (rand() < 0.4) person(g, x + w * (0.25 + rand() * 0.5), bottom + 0.02 * PX, true, rand);
                // Desk edge and a pendant light.
                g.fillStyle = "rgba(60,30,14,0.8)";
                g.fillRect(x, bottom - 0.14 * PX, w, 0.14 * PX);
            }
            if (rand() < 0.3 && !p.door) {
                g.fillStyle = "rgba(190,120,50,0.55)";
                for (let y = top; y < top + h * 0.35; y += 5) g.fillRect(x, y, w, 2.5);
            }
        } else {
            const refl = g.createLinearGradient(x, top, x + w, bottom);
            refl.addColorStop(0, "rgba(70,120,230,0.32)");
            refl.addColorStop(1, "rgba(120,60,200,0.05)");
            g.fillStyle = refl;
            g.fillRect(x, top, w, h);
            if (rand() < 0.5) {
                g.fillStyle = rand() < 0.5 ? "rgba(90,220,255,0.35)" : "rgba(255,90,200,0.3)";
                g.fillRect(x + w * (0.15 + rand() * 0.5), top, w * 0.07, h);
            }
        }
        g.restore();
    }

    // Frame and muntins.
    const frame = mode === "glow" ? "#000" : mode === "map" ? "#ece4d2" : "rgb(235,235,235)";
    g.strokeStyle = frame;
    g.fillStyle = frame;
    g.lineWidth = fw;
    if (p.arch) {
        archPath(g, x, top, w, bottom);
        g.stroke();
    } else g.strokeRect(x + fw / 2, top + fw / 2, w - fw, h - fw);
    g.lineWidth = fw * 0.55;
    g.beginPath();
    for (let c = 1; c < p.cols; c++) {
        g.moveTo(x + (w * c) / p.cols, top);
        g.lineTo(x + (w * c) / p.cols, bottom);
    }
    for (let r = 1; r < p.rows; r++) {
        const y = top + (h * r) / p.rows;
        g.moveTo(x, y);
        g.lineTo(x + w, y);
    }
    g.stroke();
}

/** A painted wall: brick or limestone, plinth, string courses, cornice, windows with lit rooms behind. */
export function wall(spec: WallSpec): Surface {
    const W = Math.round(spec.w * PX);
    const H = Math.round(spec.h * PX);
    const paint = (mode: Mode) => (g: CanvasRenderingContext2D) => {
        const rand = random(spec.seed);
        g.fillStyle = mode === "glow" ? "#000" : mode === "map" ? "#000" : "#000";
        g.fillRect(0, 0, W, H);
        const plinthH = spec.plinth * PX;
        if (spec.stone) ashlar(g, 0, 0, W, H, mode, rand, 26, 56);
        else brickField(g, 0, 0, W, H - plinthH, mode, rand, [146, 72, 54]);
        if (!spec.stone) ashlar(g, 0, H - plinthH, W, plinthH, mode, rand, 22, 50);
        const stone = mode === "map" ? STONE : `rgb(${STONE_BUMP + 25},${STONE_BUMP + 25},${STONE_BUMP + 25})`;
        if (mode !== "glow") {
            g.fillStyle = stone;
            for (const b of spec.bands) {
                g.fillRect(0, H - b * PX - 0.14 * PX, W, 0.28 * PX);
            }
            if (!spec.stone) {
                // Quoins at both edges.
                let y = 0;
                for (let i = 0; y < H - plinthH; i++) {
                    const qh = 0.3 * PX;
                    const qw = (i % 2 ? 0.34 : 0.56) * PX;
                    g.fillRect(0, y, qw, qh - 2);
                    g.fillRect(W - ((i + 1) % 2 ? 0.34 : 0.56) * PX, y, ((i + 1) % 2 ? 0.34 : 0.56) * PX, qh - 2);
                    y += qh;
                }
            }
            if (spec.cornice) {
                g.fillStyle = stone;
                g.fillRect(0, 0, W, 0.5 * PX);
                g.fillStyle = mode === "map" ? "#8a7e6a" : "rgb(90,90,90)";
                for (let x = 6; x < W - 6; x += 0.3 * PX) g.fillRect(x, 0.5 * PX - 0.14 * PX, 0.16 * PX, 0.14 * PX);
            }
            if (mode === "map") {
                // Soot and damp at the foot, and the last of the sky at the top.
                const foot = g.createLinearGradient(0, H - 2.2 * PX, 0, H);
                foot.addColorStop(0, "rgba(0,0,0,0)");
                foot.addColorStop(1, "rgba(20,10,10,0.35)");
                g.fillStyle = foot;
                g.fillRect(0, H - 2.2 * PX, W, 2.2 * PX);
            }
        } else {
            // Code light from the towers around, washed up the walls.
            const wash = g.createLinearGradient(0, 0, 0, H);
            wash.addColorStop(0, "rgba(70,120,255,0.20)");
            wash.addColorStop(0.45, "rgba(150,80,255,0.05)");
            wash.addColorStop(1, "rgba(0,0,0,0)");
            g.fillStyle = wash;
            g.fillRect(0, 0, W, H);
        }
        const prand = random(spec.seed + 99);
        for (const p of spec.panes) paintPane(g, p, H, mode, prand);
    };
    const tex = (mode: Mode) => canvasTexture(W, H, paint(mode), { srgb: mode !== "bump" });
    return { map: tex("map"), bump: tex("bump"), glow: tex("glow") };
}

/** Panes for a row of windows across a wall, with an optional door at one bay on the ground floor. */
export function windowRows(opts: { w: number; plinth: number; floors: number; floorH: number; bays: number; paneW: number; paneH: number; sill: number; lit: number; seed: number; door?: number; doorW?: number; doorH?: number; mid?: number }): Pane[] {
    const rand = random(opts.seed);
    const out: Pane[] = [];
    const pitch = opts.w / opts.bays;
    for (let f = 0; f < opts.floors; f++) {
        for (let b = 0; b < opts.bays; b++) {
            const cx = (b + 0.5) * pitch;
            if (opts.door === b && f === 0) {
                out.push({ cx, bottom: opts.plinth, w: opts.doorW ?? 1.6, h: opts.doorH ?? 2.9, lit: true, door: true, cols: 2, rows: 3 });
                continue;
            }
            const lit = rand() < opts.lit;
            out.push({ cx, bottom: opts.plinth + f * opts.floorH + opts.sill, w: opts.paneW, h: opts.paneH, lit, cols: 2, rows: 3, people: lit && rand() < 0.7 });
        }
    }
    return out;
}

/** A square brick or limestone tile, repeated by metric uvs (one tile per `TILE` metres). */
export const TILE = 3;
export function tile(kind: "brick" | "stone" | "slate" | "bark", seed: number): { map: THREE.Texture; bump: THREE.Texture } {
    const S = 384;
    const paint = (mode: Mode) => (g: CanvasRenderingContext2D) => {
        const rand = random(seed);
        g.fillStyle = "#000";
        g.fillRect(0, 0, S, S);
        if (kind === "brick") {
            // 3 m: 0.3 m bricks need 38 px; draw at 1.25 px/cm so courses read at distance.
            const bw = 38;
            const bh = 12;
            g.fillStyle = mode === "map" ? "#8d7c6c" : "#4a4a4a";
            g.fillRect(0, 0, S, S);
            for (let r = 0; r * bh < S; r++) {
                const off = (r % 2) * (bw / 2);
                for (let x = -off; x < S; x += bw) {
                    const j = rand() * 34 - 17;
                    if (mode === "map") g.fillStyle = `rgb(${146 + j},${72 + j * 0.55},${54 + j * 0.45})`;
                    else {
                        const v = 190 + rand() * 50;
                        g.fillStyle = `rgb(${v},${v},${v})`;
                    }
                    g.fillRect(x + 1.5, r * bh + 1.5, bw - 3, bh - 3);
                }
            }
        } else if (kind === "stone") {
            ashlar(g, 0, 0, S, S, mode, rand, 48, 96);
        } else if (kind === "slate") {
            g.fillStyle = mode === "map" ? "#262b3c" : "#555";
            g.fillRect(0, 0, S, S);
            const th = 24;
            for (let r = 0; r * th < S; r++) {
                const off = (r % 2) * 20 + rand() * 4;
                for (let x = -off; x < S; x += 40) {
                    const j = rand() * 22 - 11;
                    if (mode === "map") g.fillStyle = `rgb(${52 + j},${60 + j},${84 + j})`;
                    else g.fillStyle = `rgb(${170 + rand() * 60},${170 + rand() * 60},${170 + rand() * 60})`;
                    g.fillRect(x + 1.5, r * th + 1, 37, th - 3);
                }
            }
        } else {
            g.fillStyle = mode === "map" ? "#3a2c24" : "#777";
            g.fillRect(0, 0, S, S);
            for (let i = 0; i < 260; i++) {
                const v = rand() * 60;
                g.fillStyle = mode === "map" ? `rgb(${50 + v * 0.5},${38 + v * 0.35},${30 + v * 0.3})` : `rgb(${90 + v * 2},${90 + v * 2},${90 + v * 2})`;
                g.fillRect(rand() * S, rand() * S, 2 + rand() * 3, 14 + rand() * 40);
            }
        }
    };
    const make = (mode: Mode) => {
        const t = canvasTexture(S, S, paint(mode), { srgb: mode === "map", repeat: [1, 1] });
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        return t;
    };
    return { map: make("map"), bump: make("bump") };
}

/** Clock face: cream dial, roman numerals, minute track. Painted once, lit from inside. */
export function clockFace() {
    return canvasTexture(768, 768, (g, w) => {
        const c = w / 2;
        g.fillStyle = "#2b2118";
        g.fillRect(0, 0, w, w);
        const dial = g.createRadialGradient(c, c, 20, c, c, c);
        dial.addColorStop(0, "#fff4dc");
        dial.addColorStop(1, "#efd9a8");
        g.fillStyle = dial;
        g.beginPath();
        g.arc(c, c, c - 6, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = "#35271b";
        g.lineWidth = 7;
        g.beginPath();
        g.arc(c, c, c - 62, 0, Math.PI * 2);
        g.stroke();
        g.lineWidth = 2.5;
        g.beginPath();
        g.arc(c, c, c - 74, 0, Math.PI * 2);
        g.stroke();
        for (let i = 0; i < 60; i++) {
            const a = (i / 60) * Math.PI * 2;
            const major = i % 5 === 0;
            g.lineWidth = major ? 5 : 2;
            g.beginPath();
            g.moveTo(c + Math.sin(a) * (c - 62), c - Math.cos(a) * (c - 62));
            g.lineTo(c + Math.sin(a) * (c - (major ? 92 : 80)), c - Math.cos(a) * (c - (major ? 92 : 80)));
            g.stroke();
        }
        g.fillStyle = "#2c2016";
        g.font = "600 70px 'Times New Roman', Georgia, serif";
        g.textAlign = "center";
        g.textBaseline = "middle";
        const numerals = ["XII", "I", "II", "III", "IIII", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
        numerals.forEach((n, i) => {
            const a = (i / 12) * Math.PI * 2;
            g.save();
            g.translate(c + Math.sin(a) * (c - 150), c - Math.cos(a) * (c - 150));
            g.rotate(a);
            g.font = `600 ${n.length > 2 ? 52 : 64}px 'Times New Roman', Georgia, serif`;
            g.fillText(n, 0, 0);
            g.restore();
        });
    });
}

/** The arched openings of the belfry, dark inside with a warm glow and a bell. */
export function belfry(w: number, h: number, seed: number): Surface {
    const arches = 3;
    const aw = 0.8;
    const panes: Pane[] = [];
    for (let i = 0; i < arches; i++) panes.push({ cx: ((i + 0.5) * w) / arches, bottom: 0.45, w: aw, h: h - 0.9, arch: true, lit: true, cols: 1, rows: 1 });
    return wall({ w, h, plinth: 0.01, bands: [], panes, seed, stone: true, cornice: false });
}

export function grass(seed: number) {
    const t = canvasTexture(
        512,
        512,
        (g, w) => {
            const rand = random(seed);
            g.fillStyle = "#26442f";
            g.fillRect(0, 0, w, w);
            for (let i = 0; i < 9000; i++) {
                const v = rand();
                g.fillStyle = `rgba(${40 + v * 40},${80 + v * 60},${50 + v * 30},0.5)`;
                g.fillRect(rand() * w, rand() * w, 1.5, 3 + rand() * 4);
            }
            for (let i = 0; i < 40; i++) {
                const grad = g.createRadialGradient(0, 0, 0, 0, 0, 40 + rand() * 60);
                grad.addColorStop(0, `rgba(${rand() < 0.5 ? "16,40,26" : "60,96,56"},0.25)`);
                grad.addColorStop(1, "rgba(0,0,0,0)");
                g.save();
                g.translate(rand() * w, rand() * w);
                g.fillStyle = grad;
                g.fillRect(-100, -100, 200, 200);
                g.restore();
            }
        },
        { repeat: [5, 5] },
    );
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
}

export function pavers(seed: number, repeat: [number, number]) {
    const t = canvasTexture(
        512,
        512,
        (g, w) => {
            const rand = random(seed);
            g.fillStyle = "#6a6258";
            g.fillRect(0, 0, w, w);
            for (let r = 0; r < 16; r++) {
                for (let c = -1; c < 8; c++) {
                    const x = c * 64 + (r % 2) * 32;
                    const v = rand() * 22 - 11;
                    g.fillStyle = `rgb(${156 + v},${142 + v},${124 + v})`;
                    g.fillRect(x + 1.5, r * 32 + 1.5, 61, 29);
                }
            }
        },
        { repeat },
    );
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
}

/** Foliage speckle for tree crowns: light and dark leaf clusters. */
export function leaves(seed: number) {
    const t = canvasTexture(
        256,
        256,
        (g, w) => {
            const rand = random(seed);
            g.fillStyle = "#3b5a3a";
            g.fillRect(0, 0, w, w);
            for (let i = 0; i < 1800; i++) {
                const v = rand();
                g.fillStyle = v < 0.45 ? `rgba(18,38,24,${0.4 + rand() * 0.4})` : v < 0.85 ? `rgba(70,110,62,${0.35 + rand() * 0.4})` : `rgba(130,160,80,${0.3 + rand() * 0.3})`;
                g.beginPath();
                g.ellipse(rand() * w, rand() * w, 2 + rand() * 4, 1.5 + rand() * 3, rand() * 3, 0, Math.PI * 2);
                g.fill();
            }
        },
        { repeat: [4, 3] },
    );
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
}

/** A soft round pool of light, white in the middle, for additive decals. */
export function pool() {
    return canvasTexture(128, 128, (g, w) => {
        const grad = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
        grad.addColorStop(0, "rgba(255,255,255,1)");
        grad.addColorStop(0.35, "rgba(255,255,255,0.45)");
        grad.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = grad;
        g.fillRect(0, 0, w, w);
    });
}
