import * as THREE from "three";
import { canvasTexture, random } from "../kit";

type G = CanvasRenderingContext2D;

export const FACADE_LEN = 64;
export const FACADE_H = 4.8;
export const BAY = 8;
/** Window geometry, metres from the ground. */
export const WIN = { x0: 0.9, x1: 4.6, w: 2.5, y0: 0.95, h: 1.9 };
export const DOOR = { x: 4.7, w: 1.7, h: 2.45 };
export const CLERESTORY = { y0: 3.85, h: 0.55 };

export type Win = { x: number; state: 0 | 1 | 2 | 3 };

/** Per-pixel brightness noise, seamless because it is pixel-local. */
function grain(g: G, w: number, h: number, seed: number, amp: number, warm = 0) {
    const img = g.getImageData(0, 0, w, h);
    const d = img.data;
    let s = (seed * 2654435761) >>> 0 || 1;
    for (let i = 0; i < d.length; i += 4) {
        s ^= s << 13;
        s ^= s >>> 17;
        s ^= s << 5;
        const n = ((s >>> 0) / 4294967296 - 0.5) * amp;
        d[i] += n * (1 + warm);
        d[i + 1] += n;
        d[i + 2] += n * (1 - warm);
    }
    g.putImageData(img, 0, 0);
}

/** A soft round blotch, drawn wrapped so a texture still tiles. */
function blot(g: G, w: number, h: number, x: number, y: number, r: number, rgba: string, wrap = true) {
    const xs = wrap ? [-w, 0, w] : [0];
    const ys = wrap ? [-h, 0, h] : [0];
    for (const ox of xs)
        for (const oy of ys) {
            const cx = x + ox;
            const cy = y + oy;
            if (cx + r < 0 || cx - r > w || cy + r < 0 || cy - r > h) continue;
            const grad = g.createRadialGradient(cx, cy, 0, cx, cy, r);
            grad.addColorStop(0, rgba);
            grad.addColorStop(1, rgba.replace(/[\d.]+\)$/, "0)"));
            g.fillStyle = grad;
            g.fillRect(cx - r, cy - r, r * 2, r * 2);
        }
}

/** Stucco with fine sand grain and slow tonal drift; tiles. */
export function stuccoTexture(tint = "#d6c4a2", size = 512) {
    const map = canvasTexture(size, size, (g, w, h) => {
        const rand = random(11);
        g.fillStyle = tint;
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 60; i++) blot(g, w, h, rand() * w, rand() * h, 40 + rand() * 120, rand() < 0.5 ? `rgba(255,240,210,${0.06 + rand() * 0.07})` : `rgba(110,85,55,${0.05 + rand() * 0.07})`);
        grain(g, w, h, 3, 26, 0.12);
        // Trowel swirls: a few long faint arcs.
        g.lineWidth = 3;
        for (let i = 0; i < 90; i++) {
            g.strokeStyle = rand() < 0.5 ? "rgba(255,245,225,0.05)" : "rgba(90,70,45,0.05)";
            g.beginPath();
            g.arc(rand() * w, rand() * h, 8 + rand() * 30, rand() * 6, rand() * 6 + 2);
            g.stroke();
        }
        grain(g, w, h, 8, 12);
    });
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    return map;
}

/** A bump map for sand-finish walls: grey noise, tiles. */
export function sandBump(size = 256) {
    const t = canvasTexture(
        size,
        size,
        (g, w, h) => {
            g.fillStyle = "#808080";
            g.fillRect(0, 0, w, h);
            grain(g, w, h, 5, 150);
            const rand = random(6);
            for (let i = 0; i < 400; i++) {
                g.fillStyle = rand() < 0.5 ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.1)";
                g.beginPath();
                g.arc(rand() * w, rand() * h, 1 + rand() * 3, 0, 6.3);
                g.fill();
            }
        },
        { srgb: false },
    );
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
}

/** A dashboard on a classroom board: sidebar, stat cards, line chart, schedule blocks. */
function dashboard(g: G, x: number, y: number, w: number, h: number, rand: () => number) {
    g.fillStyle = "#e6eefc";
    g.fillRect(x, y, w, h);
    g.fillStyle = "#2f6fe0";
    g.fillRect(x, y, w, h * 0.13);
    g.fillStyle = "#bcd0f3";
    g.fillRect(x, y + h * 0.13, w * 0.15, h * 0.87);
    const accent = ["#19a39a", "#f0a93a", "#ef6f5e", "#7a6cf0"];
    for (let i = 0; i < 3; i++) {
        g.fillStyle = "#ffffff";
        g.fillRect(x + w * (0.19 + i * 0.13), y + h * 0.19, w * 0.11, h * 0.2);
        g.fillStyle = accent[i];
        g.fillRect(x + w * (0.19 + i * 0.13), y + h * 0.19, w * 0.11, h * 0.04);
    }
    g.fillStyle = "#ffffff";
    g.fillRect(x + w * 0.19, y + h * 0.44, w * 0.38, h * 0.5);
    g.strokeStyle = "#2f6fe0";
    g.lineWidth = Math.max(1, h * 0.035);
    g.beginPath();
    for (let i = 0; i <= 8; i++) {
        const px = x + w * (0.21 + i * 0.043);
        const py = y + h * (0.84 - (0.12 + 0.5 * rand() * (i / 8 + 0.3)) * 0.8);
        if (i) g.lineTo(px, py);
        else g.moveTo(px, py);
    }
    g.stroke();
    for (let r = 0; r < 5; r++) {
        g.fillStyle = accent[Math.floor(rand() * 4)];
        g.fillRect(x + w * 0.6, y + h * (0.19 + r * 0.15), w * (0.12 + rand() * 0.2), h * 0.11);
    }
}

/** A wall-mounted display for the hallway. */
export function hallSign() {
    return canvasTexture(1024, 576, (g, w, h) => {
        g.fillStyle = "#0b1220";
        g.fillRect(0, 0, w, h);
        dashboard(g, 24, 24, w - 48, h - 48, random(77));
        g.fillStyle = "#fff";
        g.font = "600 34px system-ui, sans-serif";
        g.fillText("Today", 44, 66);
    });
}

const px = (ppm: number, m: number) => Math.round(m * ppm);

/**
 * One facade strip, 64 m long, tiled across the wings: stucco with pilasters, sill and roofline
 * stains, bronze window frames with mullions, doors, a clerestory band. The emissive map lights
 * some rooms warm (desks, ceiling panels, blinds) and puts a dashboard on others.
 */
export function facadeTextures(seed: number, mobile: boolean) {
    const ppm = mobile ? 32 : 64;
    const W = FACADE_LEN * ppm;
    const H = px(ppm, FACADE_H);
    const rand = random(seed);
    const wins: Win[] = [];
    for (let b = 0; b < FACADE_LEN / BAY; b++) {
        const r = rand();
        wins.push({ x: b * BAY + WIN.x0, state: r < 0.3 ? 0 : r < 0.66 ? 1 : 2 });
        const r2 = rand();
        wins.push({ x: b * BAY + (r2 < 0.28 ? DOOR.x : WIN.x1), state: r2 < 0.28 ? 3 : rand() < 0.4 ? 0 : rand() < 0.5 ? 1 : 2 });
    }
    // y of a height above the ground, in canvas pixels.
    const Y = (m: number) => H - m * ppm;
    const winRect = (win: Win) => {
        if (win.state === 3) return { x: win.x * ppm, y: Y(DOOR.h), w: DOOR.w * ppm, h: DOOR.h * ppm };
        return { x: win.x * ppm, y: Y(WIN.y0 + WIN.h), w: WIN.w * ppm, h: WIN.h * ppm };
    };
    const clerestories: number[] = [];
    for (let b = 0; b < FACADE_LEN / BAY; b++) clerestories.push(b * BAY + 1.4);

    const map = canvasTexture(W, H, (g) => {
        const r = random(seed + 1);
        g.fillStyle = "#d8c6a4";
        g.fillRect(0, 0, W, H);
        for (let i = 0; i < 160; i++) blot(g, W, H, r() * W, r() * H, 60 + r() * 220, r() < 0.5 ? `rgba(255,240,205,${0.05 + r() * 0.07})` : `rgba(110,85,55,${0.04 + r() * 0.07})`, false);
        // Plinth.
        g.fillStyle = "#a79479";
        g.fillRect(0, Y(0.5), W, 0.5 * ppm);
        g.fillStyle = "rgba(0,0,0,0.28)";
        g.fillRect(0, Y(0.5), W, 3);
        g.fillStyle = "rgba(255,240,215,0.3)";
        g.fillRect(0, Y(0.5) + 3, W, 2);
        // Painted band under the roof, in the school teal, and a cream cornice line.
        g.fillStyle = "#2f6a73";
        g.fillRect(0, 0, W, 0.34 * ppm);
        g.fillStyle = "#e9dcc0";
        g.fillRect(0, 0.34 * ppm, W, 0.07 * ppm);
        const top = g.createLinearGradient(0, 0, 0, 1.1 * ppm);
        top.addColorStop(0, "rgba(35,25,15,0.4)");
        top.addColorStop(1, "rgba(35,25,15,0)");
        g.fillStyle = top;
        g.fillRect(0, 0.34 * ppm, W, 1.1 * ppm);
        // Pilasters at each bay edge, with a shadow line on one side and a lit edge on the other.
        for (let b = 0; b <= FACADE_LEN / BAY; b++) {
            const x = b * BAY * ppm;
            g.fillStyle = "rgba(255,244,222,0.22)";
            g.fillRect(x - 0.2 * ppm, 0.41 * ppm, 0.4 * ppm, H);
            g.fillStyle = "rgba(60,45,30,0.3)";
            g.fillRect(x + 0.2 * ppm, 0.41 * ppm, 4, H);
            g.fillStyle = "rgba(255,246,228,0.35)";
            g.fillRect(x - 0.2 * ppm - 3, 0.41 * ppm, 3, H);
        }
        // Control joints, light roof-drip streaks, downspouts.
        for (let i = 0; i < 70; i++) {
            const x = r() * W;
            const len = (0.4 + r() * 1.4) * ppm;
            const gr = g.createLinearGradient(0, 0.4 * ppm, 0, 0.4 * ppm + len);
            gr.addColorStop(0, `rgba(70,52,34,${0.12 + r() * 0.12})`);
            gr.addColorStop(1, "rgba(70,52,34,0)");
            g.fillStyle = gr;
            g.fillRect(x, 0.4 * ppm, 2 + r() * 8, len);
        }
        for (let b = 0; b < FACADE_LEN / BAY; b++) {
            const x = (b * BAY + 7.55) * ppm;
            g.fillStyle = "#8d8070";
            g.fillRect(x, 0.41 * ppm, 0.14 * ppm, H - 0.5 * ppm - 0.41 * ppm);
            g.fillStyle = "rgba(255,255,255,0.18)";
            g.fillRect(x, 0.41 * ppm, 3, H - 0.91 * ppm);
        }
        // Clerestory band above the walkway roof.
        for (const cx of clerestories) {
            for (let k = 0; k < 2; k++) {
                const x = (cx + k * 3.0) * ppm;
                const w = 2.6 * ppm;
                const y = Y(CLERESTORY.y0 + CLERESTORY.h);
                const h = CLERESTORY.h * ppm;
                g.fillStyle = "#3b3226";
                g.fillRect(x - 5, y - 5, w + 10, h + 10);
                const glass = g.createLinearGradient(0, y, 0, y + h);
                glass.addColorStop(0, "#d99a78");
                glass.addColorStop(1, "#1f2735");
                g.fillStyle = glass;
                g.fillRect(x, y, w, h);
                g.fillStyle = "#3b3226";
                for (let m = 1; m < 4; m++) g.fillRect(x + (w * m) / 4 - 2, y, 4, h);
            }
        }
        // Windows and doors.
        for (const win of wins) {
            const { x, y, w, h } = winRect(win);
            if (win.state === 3) {
                // Door canopy shadow, frame, double leaf with narrow lights, push bars.
                g.fillStyle = "rgba(30,20,10,0.35)";
                g.fillRect(x - 12, y - 18, w + 24, 18);
                g.fillStyle = "#2c2a27";
                g.fillRect(x - 6, y - 6, w + 12, h + 6);
                for (let leaf = 0; leaf < 2; leaf++) {
                    const lx = x + (leaf * w) / 2 + 3;
                    const lw = w / 2 - 6;
                    g.fillStyle = "#20505a";
                    g.fillRect(lx, y, lw, h);
                    g.fillStyle = "rgba(255,255,255,0.08)";
                    g.fillRect(lx, y, 3, h);
                    const gl = g.createLinearGradient(0, y + h * 0.08, 0, y + h * 0.6);
                    gl.addColorStop(0, "#d79c7a");
                    gl.addColorStop(1, "#141b28");
                    g.fillStyle = gl;
                    g.fillRect(lx + lw * 0.25, y + h * 0.08, lw * 0.5, h * 0.52);
                    g.fillStyle = "#c9c4b6";
                    g.fillRect(lx + (leaf ? 6 : lw - 9), y + h * 0.55, 3, h * 0.12);
                }
                // Landing and wall lamp.
                g.fillStyle = "rgba(0,0,0,0.12)";
                g.fillRect(x - 20, y + h, w + 40, 6);
                g.fillStyle = "#3a3630";
                g.fillRect(x + w + 20, y + h * 0.15, 10, 18);
                continue;
            }
            // Frame with shadow reveal, glass gradient reflecting the evening sky, mullions, a transom, blind slats, sill.
            g.fillStyle = "rgba(25,18,10,0.35)";
            g.fillRect(x - 10, y - 10, w + 20, h + 20);
            g.fillStyle = "#3d3428";
            g.fillRect(x - 6, y - 6, w + 12, h + 12);
            const glass = g.createLinearGradient(x, y, x + w * 0.5, y + h);
            glass.addColorStop(0, "#c88c6e");
            glass.addColorStop(0.3, "#4c5877");
            glass.addColorStop(1, "#0f141e");
            g.fillStyle = glass;
            g.fillRect(x, y, w, h);
            // Diagonal reflection.
            g.fillStyle = "rgba(255,210,160,0.1)";
            g.beginPath();
            g.moveTo(x + w * 0.1, y);
            g.lineTo(x + w * 0.35, y);
            g.lineTo(x + w * 0.05, y + h);
            g.lineTo(x - w * 0.05, y + h);
            g.fill();
            g.fillStyle = "#3d3428";
            g.fillRect(x + w / 2 - 3, y, 6, h);
            g.fillRect(x, y + h * 0.28 - 2, w, 5);
            g.fillStyle = "rgba(255,255,255,0.13)";
            g.fillRect(x + w / 2 - 3, y, 2, h);
            g.fillRect(x, y + h * 0.28 - 2, w, 1.5);
            g.fillStyle = "#cbbfa6";
            g.fillRect(x - 12, y + h + 6, w + 24, 8);
            g.fillStyle = "rgba(0,0,0,0.3)";
            g.fillRect(x - 12, y + h + 14, w + 24, 5);
            // Rain stain below the sill.
            const st = g.createLinearGradient(0, y + h + 14, 0, y + h + 0.9 * ppm);
            st.addColorStop(0, "rgba(80,60,40,0.22)");
            st.addColorStop(1, "rgba(80,60,40,0)");
            g.fillStyle = st;
            g.fillRect(x + 6, y + h + 14, w - 12, 0.9 * ppm);
        }
        grain(g, W, H, seed + 5, 18, 0.08);
    });

    const glow = canvasTexture(W, H, (g) => {
        const r = random(seed + 2);
        g.fillStyle = "#000";
        g.fillRect(0, 0, W, H);
        // Clerestory: a few rooms lit warm.
        for (const cx of clerestories)
            if (r() < 0.5) {
                const y = Y(CLERESTORY.y0 + CLERESTORY.h);
                for (let k = 0; k < 2; k++) {
                    g.fillStyle = "#e8a25a";
                    g.fillRect(cx * ppm + k * 3 * ppm + 2, y, 2.6 * ppm - 4, CLERESTORY.h * ppm);
                    g.fillStyle = "#000";
                    for (let m = 1; m < 4; m++) g.fillRect(cx * ppm + k * 3 * ppm + (2.6 * ppm * m) / 4 - 2 + k * 0, y, 4, CLERESTORY.h * ppm);
                }
            }
        for (const win of wins) {
            const { x, y, w, h } = winRect(win);
            if (win.state === 0) continue;
            // Warm bleed onto the wall around a lit window.
            blot(g, W, H, x + w / 2, y + h / 2, w * 0.95, "rgba(255,170,90,0.1)", false);
            if (win.state === 3) {
                for (let leaf = 0; leaf < 2; leaf++) {
                    const lx = x + (leaf * w) / 2 + 3;
                    const lw = w / 2 - 6;
                    g.fillStyle = "#e39a52";
                    g.fillRect(lx + lw * 0.25, y + h * 0.08, lw * 0.5, h * 0.52);
                }
                g.fillStyle = "#ffc27a";
                g.fillRect(x + w + 20, y + h * 0.15, 10, 18);
                blot(g, W, H, x + w + 25, y + h * 0.15 + 9, ppm * 0.7, "rgba(255,190,110,0.35)", false);
                continue;
            }
            if (win.state === 1) {
                // A lit classroom: ceiling panels, back wall, a row of desks and a teacher.
                const lit = g.createLinearGradient(0, y, 0, y + h);
                lit.addColorStop(0, "#fff0c8");
                lit.addColorStop(0.3, "#f2b872");
                lit.addColorStop(1, "#c6743a");
                g.fillStyle = lit;
                g.fillRect(x, y, w, h);
                g.fillStyle = "rgba(255,255,235,0.95)";
                g.fillRect(x + w * 0.08, y + h * 0.05, w * 0.36, h * 0.05);
                g.fillRect(x + w * 0.56, y + h * 0.05, w * 0.36, h * 0.05);
                g.fillStyle = "rgba(70,36,14,0.45)";
                for (let d = 0; d < 4; d++) g.fillRect(x + w * (0.07 + d * 0.23), y + h * 0.68, w * 0.16, h * 0.08);
                g.fillStyle = "rgba(70,36,14,0.55)";
                for (let d = 0; d < 4; d++) g.fillRect(x + w * (0.1 + d * 0.23), y + h * 0.5 + r() * h * 0.06, w * 0.08, h * 0.19);
                g.fillStyle = "rgba(60,32,14,0.5)";
                g.fillRect(x + w * 0.8, y + h * 0.4, w * 0.07, h * 0.4);
                g.beginPath();
                g.arc(x + w * 0.835, y + h * 0.36, w * 0.035, 0, 6.3);
                g.fill();
                // Half-drawn blinds.
                const drop = r() * 0.3;
                g.fillStyle = "rgba(90,52,22,0.6)";
                for (let k = 0; k < Math.floor(h * drop / 5); k++) g.fillRect(x, y + k * 5, w, 2);
            } else dashboard(g, x, y, w, h, r);
            g.fillStyle = "#000";
            g.fillRect(x + w / 2 - 3, y, 6, h);
            g.fillRect(x, y + h * 0.28 - 2, w, 5);
        }
        grain(g, W, H, seed + 7, 0);
    });
    for (const t of [map, glow]) t.wrapS = THREE.RepeatWrapping;
    return { map, glow, wins, clerestories };
}

/** Painted hallway wall: cream above, teal dado, rubber base, door frames. Tiles along u. */
export function hallWallTexture() {
    const t = canvasTexture(512, 512, (g, w, h) => {
        g.fillStyle = "#e6dcc3";
        g.fillRect(0, 0, w, h);
        blot(g, w, h, 100, 160, 140, "rgba(255,245,220,0.18)");
        blot(g, w, h, 380, 300, 160, "rgba(120,95,60,0.1)");
        g.fillStyle = "#2f6a73";
        g.fillRect(0, h * 0.6, w, h * 0.4);
        g.fillStyle = "#e6dcc3";
        g.fillRect(0, h * 0.6 - 5, w, 5);
        g.fillStyle = "rgba(0,0,0,0.25)";
        g.fillRect(0, h * 0.6, w, 3);
        g.fillStyle = "#2a2926";
        g.fillRect(0, h - 22, w, 22);
        grain(g, w, h, 12, 18, 0.05);
        const grad = g.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, "rgba(0,0,0,0.18)");
        grad.addColorStop(0.25, "rgba(0,0,0,0)");
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
}

/** Painted steel lockers, six across: vented doors, latches, number plates, dents, scuffs and floor grime. */
export function lockerTexture(seed = 3) {
    const palette = ["#34727a", "#2e5b82", "#8d4137", "#586670", "#c0902f", "#43805f"];
    return canvasTexture(768, 768, (g, w, h) => {
        const rand = random(seed);
        const lw = w / 6;
        for (let i = 0; i < 6; i++) {
            const x = i * lw;
            const base = palette[(i + (seed % 3)) % palette.length];
            g.fillStyle = base;
            g.fillRect(x, 0, lw, h);
            const sheen = g.createLinearGradient(x, 0, x + lw, 0);
            sheen.addColorStop(0, "rgba(255,255,255,0.14)");
            sheen.addColorStop(0.2, "rgba(255,255,255,0.02)");
            sheen.addColorStop(1, "rgba(0,0,0,0.3)");
            g.fillStyle = sheen;
            g.fillRect(x, 0, lw, h);
            // A faint raised panel with a stamped lip.
            g.strokeStyle = "rgba(0,0,0,0.2)";
            g.lineWidth = 3;
            g.strokeRect(x + lw * 0.1, h * 0.04, lw * 0.8, h * 0.92);
            g.strokeStyle = "rgba(255,255,255,0.1)";
            g.strokeRect(x + lw * 0.1 + 3, h * 0.04 + 3, lw * 0.8, h * 0.92);
            g.fillStyle = "rgba(0,0,0,0.62)";
            for (let s = 0; s < 5; s++) g.fillRect(x + lw * 0.22, h * 0.07 + s * 13, lw * 0.56, 4);
            for (let s = 0; s < 5; s++) g.fillRect(x + lw * 0.22, h * 0.82 + s * 13, lw * 0.56, 4);
            g.fillStyle = "rgba(255,255,255,0.18)";
            for (let s = 0; s < 5; s++) g.fillRect(x + lw * 0.22, h * 0.07 + s * 13 + 4, lw * 0.56, 1.5);
            // Latch and number plate.
            g.fillStyle = "#cfcabb";
            g.fillRect(x + lw * 0.64, h * 0.46, lw * 0.15, h * 0.065);
            g.fillStyle = "rgba(0,0,0,0.4)";
            g.fillRect(x + lw * 0.64, h * 0.46 + h * 0.065, lw * 0.15, 3);
            g.fillStyle = "#e8e0c8";
            g.fillRect(x + lw * 0.3, h * 0.24, lw * 0.4, 16);
            g.fillStyle = "rgba(0,0,0,0.55)";
            g.font = "12px sans-serif";
            g.fillText(String(100 + Math.floor(rand() * 899)), x + lw * 0.36, h * 0.24 + 13);
            // Dents, scuffs, stickers.
            for (let k = 0; k < 4; k++) {
                blot(g, w, h, x + rand() * lw, rand() * h, 8 + rand() * 20, rand() < 0.5 ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.14)", false);
            }
            g.strokeStyle = "rgba(255,255,255,0.1)";
            g.lineWidth = 1;
            for (let k = 0; k < 6; k++) {
                g.beginPath();
                const sx = x + rand() * lw;
                const sy = h * 0.3 + rand() * h * 0.5;
                g.moveTo(sx, sy);
                g.lineTo(sx + rand() * 16 - 8, sy + rand() * 26);
                g.stroke();
            }
            if (rand() < 0.35) {
                g.fillStyle = ["#e9c46a", "#e76f51", "#f4f1de"][Math.floor(rand() * 3)];
                g.fillRect(x + lw * (0.2 + rand() * 0.4), h * (0.3 + rand() * 0.1), 14, 10);
            }
            g.fillStyle = "rgba(0,0,0,0.5)";
            g.fillRect(x, 0, 3, h);
        }
        const dirt = g.createLinearGradient(0, h * 0.8, 0, h);
        dirt.addColorStop(0, "rgba(30,24,16,0)");
        dirt.addColorStop(1, "rgba(30,24,16,0.4)");
        g.fillStyle = dirt;
        g.fillRect(0, h * 0.8, w, h * 0.2);
        g.fillStyle = "rgba(0,0,0,0.6)";
        g.fillRect(0, 0, w, 5);
        g.fillRect(0, h - 5, w, 5);
        grain(g, w, h, 4, 10);
    });
}

/** Four by four broom-finished slabs with joints, hairline cracks, stains and gum; tiles every 12 m. */
export function slabTexture(size: number) {
    const t = canvasTexture(size, size, (g, w, h) => {
        const rand = random(9);
        const n = 4;
        const cell = w / n;
        for (let j = 0; j < n; j++)
            for (let i = 0; i < n; i++) {
                const v = 150 + Math.floor(rand() * 26);
                g.fillStyle = `rgb(${v + 6},${v + 2},${v - 8})`;
                g.fillRect(i * cell, j * cell, cell, cell);
                blot(g, w, h, i * cell + rand() * cell, j * cell + rand() * cell, cell * (0.3 + rand() * 0.4), rand() < 0.5 ? "rgba(255,248,230,0.1)" : "rgba(60,50,40,0.1)", true);
            }
        grain(g, w, h, 21, 30, 0.06);
        // Broom lines across each slab.
        g.lineWidth = 1;
        for (let i = 0; i < 1400; i++) {
            g.strokeStyle = rand() < 0.5 ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)";
            const x = rand() * w;
            const y = rand() * h;
            g.beginPath();
            g.moveTo(x, y);
            g.lineTo(x + 40 + rand() * 80, y + rand() * 2);
            g.stroke();
        }
        // Stains: oil, wet, leaf litter.
        for (let i = 0; i < 26; i++) blot(g, w, h, rand() * w, rand() * h, 14 + rand() * 60, `rgba(${45 + rand() * 20},${40 + rand() * 15},${35},${0.08 + rand() * 0.12})`);
        // Cracks.
        g.strokeStyle = "rgba(40,34,28,0.5)";
        for (let i = 0; i < 9; i++) {
            g.lineWidth = 1 + rand() * 1.2;
            let x = rand() * w;
            let y = rand() * h;
            g.beginPath();
            g.moveTo(x, y);
            for (let k = 0; k < 8; k++) {
                x += (rand() - 0.5) * 40;
                y += 12 + rand() * 30;
                g.lineTo(x, y);
            }
            g.stroke();
        }
        // Gum.
        for (let i = 0; i < 40; i++) {
            g.fillStyle = "rgba(60,56,52,0.5)";
            g.beginPath();
            g.arc(rand() * w, rand() * h, 1.2 + rand() * 1.5, 0, 6.3);
            g.fill();
        }
        // Expansion joints: dark core, lit lip.
        for (let k = 0; k <= n; k++) {
            const p = k * cell;
            g.fillStyle = "rgba(30,26,22,0.78)";
            g.fillRect(p - 2, 0, 4, h);
            g.fillRect(0, p - 2, w, 4);
            g.fillStyle = "rgba(255,250,235,0.22)";
            g.fillRect(p + 2, 0, 2, h);
            g.fillRect(0, p + 2, w, 2);
            g.fillStyle = "rgba(0,0,0,0.12)";
            g.fillRect(p - 5, 0, 3, h);
            g.fillRect(0, p - 5, w, 3);
        }
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
}

export function grassTile(size = 1024) {
    const t = canvasTexture(size, size, (g, w, h) => {
        const rand = random(21);
        g.fillStyle = "#5f8030";
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 90; i++) blot(g, w, h, rand() * w, rand() * h, 40 + rand() * 160, rand() < 0.5 ? "rgba(150,150,60,0.16)" : "rgba(36,60,24,0.18)");
        const blades = (size * size) / 90;
        for (let i = 0; i < blades; i++) {
            const k = rand();
            g.fillStyle = k < 0.32 ? "rgba(168,174,82,0.3)" : k < 0.7 ? "rgba(28,52,20,0.32)" : k < 0.9 ? "rgba(96,122,48,0.3)" : "rgba(196,176,98,0.25)";
            const x = rand() * w;
            const y = rand() * h;
            g.fillRect(x, y, 1.4, 3 + rand() * 6);
            if (x > w - 2) g.fillRect(x - w, y, 1.4, 5);
        }
        // Clover, dry stalks.
        for (let i = 0; i < 700; i++) {
            g.fillStyle = rand() < 0.5 ? "rgba(224,214,150,0.35)" : "rgba(255,255,255,0.14)";
            g.beginPath();
            g.arc(rand() * w, rand() * h, 1 + rand() * 1.4, 0, 6.3);
            g.fill();
        }
        grain(g, w, h, 33, 20, 0.15);
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
}

/** Tar-and-gravel roofing. Tiles. */
export function roofTexture() {
    const t = canvasTexture(512, 512, (g, w, h) => {
        const rand = random(14);
        g.fillStyle = "#6c655c";
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 30; i++) blot(g, w, h, rand() * w, rand() * h, 40 + rand() * 90, rand() < 0.5 ? "rgba(150,140,125,0.14)" : "rgba(30,28,26,0.18)");
        grain(g, w, h, 6, 70, 0.03);
        for (let i = 0; i < 3000; i++) {
            g.fillStyle = rand() < 0.5 ? "rgba(200,190,170,0.35)" : "rgba(30,28,26,0.4)";
            g.beginPath();
            g.arc(rand() * w, rand() * h, 0.8 + rand() * 1.4, 0, 6.3);
            g.fill();
        }
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
}

/** Asphalt lot: tar patches, oil drips, tyre arcs, tonal drift, worn paint stalls. */
export function asphaltTexture(lot: { x0: number; x1: number; z0: number; z1: number }, bands: number[], mobile: boolean) {
    const ppm = mobile ? 8 : 16;
    const W = (lot.x1 - lot.x0) * ppm;
    const H = (lot.z0 - lot.z1) * ppm;
    return canvasTexture(W, H, (g, w, h) => {
        const rand = random(4);
        g.fillStyle = "#35353a";
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 90; i++) blot(g, w, h, rand() * w, rand() * h, 30 + rand() * 110, rand() < 0.5 ? "rgba(90,88,90,0.14)" : "rgba(10,10,12,0.2)", false);
        grain(g, w, h, 4, 34, 0.02);
        // Seal-coat patches and repair strips.
        for (let i = 0; i < 9; i++) {
            g.fillStyle = "rgba(14,14,16,0.5)";
            g.fillRect(rand() * w, rand() * h, 30 + rand() * 90, 6 + rand() * 12);
        }
        // Stall lines, worn and stopped short.
        g.fillStyle = "rgba(236,230,206,0.78)";
        for (const bx of bands) {
            const x0 = (bx - 2.75 - lot.x0) * ppm;
            for (let z = 0; z <= 60 / 2.7; z++) g.fillRect(x0, z * 2.7 * ppm, 5.5 * ppm, Math.max(2, ppm * 0.13));
        }
        g.globalCompositeOperation = "destination-out";
        for (let i = 0; i < 700; i++) {
            g.fillStyle = `rgba(0,0,0,${0.15 + rand() * 0.25})`;
            g.fillRect(rand() * w, rand() * h, 1 + rand() * 4, 1 + rand() * 3);
        }
        g.globalCompositeOperation = "source-over";
        // Oil drips in the stalls and a few cracks.
        for (const bx of bands)
            for (let k = 0; k < 16; k++) {
                const x = (bx + (rand() - 0.5) * 3 - lot.x0) * ppm;
                const y = rand() * h;
                blot(g, w, h, x, y, ppm * (0.3 + rand() * 0.5), "rgba(8,8,10,0.4)", false);
            }
        g.strokeStyle = "rgba(10,10,12,0.5)";
        for (let i = 0; i < 12; i++) {
            let x = rand() * w;
            let y = rand() * h;
            g.lineWidth = 1;
            g.beginPath();
            g.moveTo(x, y);
            for (let k = 0; k < 10; k++) {
                x += (rand() - 0.5) * 18;
                y += (rand() - 0.5) * 18;
                g.lineTo(x, y);
            }
            g.stroke();
        }
    });
}

/** The track and football field: striped turf, cinder-red lanes, painted lines; transparent corners. */
export function fieldTexture(field: { w: number; l: number }, mobile: boolean) {
    const ppm = mobile ? 8 : 14;
    const W = Math.round(field.w * ppm);
    const H = Math.round(field.l * ppm);
    return canvasTexture(W, H, (g) => {
        const rand = random(17);
        const stadium = (inset: number) => {
            g.beginPath();
            g.roundRect((2 + inset) * ppm, (2 + inset) * ppm, (field.w - 4 - inset * 2) * ppm, (field.l - 4 - inset * 2) * ppm, Math.max(2, (26 - inset) * ppm));
        };
        stadium(0);
        g.fillStyle = "#98543f";
        g.fill();
        g.save();
        g.clip();
        for (let i = 0; i < 60; i++) blot(g, W, H, rand() * W, rand() * H, ppm * (4 + rand() * 10), rand() < 0.5 ? "rgba(255,210,170,0.1)" : "rgba(70,20,14,0.12)", false);
        g.restore();
        for (let i = 0; i <= 7; i++) {
            stadium(i * 1.22);
            g.strokeStyle = "rgba(255,255,255,0.8)";
            g.lineWidth = ppm * 0.07;
            g.stroke();
        }
        stadium(8.8);
        g.fillStyle = "#527f33";
        g.fill();
        g.save();
        g.clip();
        for (let i = 0; i < 26; i++) {
            g.fillStyle = i % 2 ? "rgba(190,215,110,0.1)" : "rgba(10,40,10,0.12)";
            g.fillRect(0, (i * H) / 26, W, H / 26);
        }
        for (let i = 0; i < 160; i++) blot(g, W, H, rand() * W, rand() * H, ppm * (2 + rand() * 7), rand() < 0.5 ? "rgba(210,200,110,0.1)" : "rgba(20,50,20,0.14)", false);
        // Worn goalmouths and the centre.
        for (const gz of [H * 0.17, H * 0.83]) blot(g, W, H, W / 2, gz, ppm * 9, "rgba(150,120,70,0.28)", false);
        blot(g, W, H, W / 2, H / 2, ppm * 6, "rgba(150,120,70,0.15)", false);
        g.restore();
        g.strokeStyle = "rgba(255,255,255,0.85)";
        g.lineWidth = ppm * 0.12;
        const fx = (field.w / 2 - 20) * ppm;
        const fy = (field.l / 2 - 36) * ppm;
        g.strokeRect(fx, fy, 40 * ppm, 72 * ppm);
        for (let i = 1; i < 8; i++) {
            g.beginPath();
            g.moveTo(fx, fy + i * 9 * ppm);
            g.lineTo(fx + 40 * ppm, fy + i * 9 * ppm);
            g.stroke();
        }
        g.beginPath();
        g.arc(W / 2, H / 2, 5 * ppm, 0, Math.PI * 2);
        g.stroke();
    });
}

/** A grid of stadium lamps on a dark housing, for a light bank. */
export function lampBankTexture() {
    return canvasTexture(256, 128, (g, w, h) => {
        g.fillStyle = "#26282c";
        g.fillRect(0, 0, w, h);
        for (let j = 0; j < 4; j++)
            for (let i = 0; i < 8; i++) {
                const x = (i + 0.5) * (w / 8);
                const y = (j + 0.5) * (h / 4);
                const grad = g.createRadialGradient(x, y, 0, x, y, 14);
                grad.addColorStop(0, "#ffffff");
                grad.addColorStop(0.5, "#fff2d6");
                grad.addColorStop(1, "#7d7468");
                g.fillStyle = grad;
                g.beginPath();
                g.arc(x, y, 14, 0, 6.3);
                g.fill();
            }
    });
}

/** Bark, vertical furrows. u wraps around the trunk. */
export function barkTexture(base: string, light: string, ring = false) {
    const t = canvasTexture(128, 256, (g, w, h) => {
        const rand = random(ring ? 5 : 8);
        g.fillStyle = base;
        g.fillRect(0, 0, w, h);
        if (ring) {
            for (let y = 0; y < h; y += 6) {
                g.fillStyle = `rgba(30,22,16,${0.25 + rand() * 0.2})`;
                g.fillRect(0, y, w, 2 + rand() * 2);
                g.fillStyle = "rgba(210,190,160,0.14)";
                g.fillRect(0, y + 3, w, 1);
            }
        } else {
            for (let i = 0; i < 90; i++) {
                const x = rand() * w;
                g.fillStyle = rand() < 0.5 ? "rgba(20,14,10,0.4)" : light;
                g.fillRect(x, rand() * h, 1 + rand() * 3, 20 + rand() * 90);
            }
        }
        grain(g, w, h, 2, 40, 0.1);
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
}

/** A clump of leaves on a transparent card: mixed greens with sun-yellow tips and dark gaps. */
export function leafClump(seed: number, kind: "broad" | "oak" | "pale") {
    return canvasTexture(256, 256, (g, w, h) => {
        const rand = random(seed);
        const sets: Record<string, string[]> = {
            broad: ["#27491f", "#33602a", "#427330", "#548534", "#6c9a38", "#9db243"],
            oak: ["#22402a", "#2b5230", "#386332", "#4a7536", "#668c3a", "#94a649"],
            pale: ["#3c5a30", "#4a6c36", "#5e8040", "#729444", "#8aa84c", "#b4b866"],
        };
        const cols = sets[kind];
        const leaf = (x: number, y: number, len: number, ang: number, c: string) => {
            g.save();
            g.translate(x, y);
            g.rotate(ang);
            g.fillStyle = c;
            g.beginPath();
            g.moveTo(0, 0);
            g.quadraticCurveTo(len * 0.5, -len * 0.42, len, 0);
            g.quadraticCurveTo(len * 0.5, len * 0.42, 0, 0);
            g.fill();
            g.restore();
        };
        // Back layer dark, front layers lighter, so the clump has depth of its own.
        for (let pass = 0; pass < 3; pass++) {
            const n = 230;
            for (let i = 0; i < n; i++) {
                const a = rand() * 6.283;
                const rr = Math.sqrt(rand()) * w * 0.4;
                const x = w / 2 + Math.cos(a) * rr;
                const y = h / 2 + Math.sin(a) * rr * 0.92;
                const ci = rand() < 0.04 ? cols.length - 1 : Math.min(cols.length - 2, Math.floor(rand() * (2 + pass * 1.5) + (pass === 2 ? 1 : 0)));
                leaf(x, y, 15 + rand() * 11, rand() * 6.283, cols[ci]);
            }
        }
    });
}

/** A palm frond: a fan of long drooping leaflets from a point at the bottom of the card. */
export function frondTexture(dry: boolean) {
    return canvasTexture(256, 256, (g, w, h) => {
        const rand = random(dry ? 4 : 3);
        const cols = dry ? ["#6a5230", "#80663a", "#9a7e48"] : ["#3a6a2e", "#4a7e34", "#5f9138", "#7fa844"];
        const n = 34;
        for (let i = 0; i < n; i++) {
            const a = -Math.PI / 2 + (i / (n - 1) - 0.5) * 2.5;
            const len = h * (0.88 - Math.abs(i / (n - 1) - 0.5) * 0.55);
            g.save();
            g.translate(w / 2, h * 0.96);
            g.rotate(a + Math.PI / 2);
            g.fillStyle = cols[Math.floor(rand() * cols.length)];
            g.beginPath();
            g.moveTo(-2.5, 0);
            g.quadraticCurveTo(-5, -len * 0.5, 0, -len);
            g.quadraticCurveTo(5, -len * 0.5, 2.5, 0);
            g.fill();
            g.restore();
        }
        g.fillStyle = dry ? "#6a5230" : "#4d7a30";
        g.fillRect(w / 2 - 3, h * 0.78, 6, h * 0.2);
    });
}

/** A school pennant: teal with a cream band. */
export function flagTexture() {
    return canvasTexture(256, 160, (g, w, h) => {
        g.fillStyle = "#2f7d86";
        g.fillRect(0, 0, w, h);
        g.fillStyle = "#efe4c6";
        g.fillRect(0, h * 0.42, w, h * 0.16);
        g.fillStyle = "#e0b44a";
        g.beginPath();
        g.arc(w * 0.22, h * 0.5, h * 0.2, 0, 6.3);
        g.fill();
        grain(g, w, h, 9, 14);
    });
}
