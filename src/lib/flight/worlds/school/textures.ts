import * as THREE from "three";
import { canvasTexture, random } from "../kit";

type G = CanvasRenderingContext2D;

export const FACADE_LEN = 64;
export const FACADE_H = 4.8;

/** A copy of a texture sharing its image, with its own repeat and offset. */
export function tiled(tex: THREE.Texture, rx: number, ry: number) {
    const t = tex.clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.needsUpdate = true;
    return t;
}

function speckle(g: G, w: number, h: number, rand: () => number, density: number, light: string, dark: string) {
    for (let i = 0; i < (w * h) / density; i++) {
        g.fillStyle = rand() < 0.5 ? light : dark;
        g.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 1 + rand() * 2);
    }
}

/** A projected school-platform dashboard: sidebar, stat cards, a line chart, a schedule with coloured blocks. */
function dashboard(g: G, x: number, y: number, w: number, h: number, rand: () => number) {
    g.fillStyle = "#e4eeff";
    g.fillRect(x, y, w, h);
    g.fillStyle = "#2f6fe0";
    g.fillRect(x, y, w, h * 0.13);
    g.fillStyle = "#b9cdf2";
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
    g.lineWidth = Math.max(1, h * 0.04);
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
        const bw = w * (0.12 + rand() * 0.2);
        g.fillRect(x + w * 0.6, y + h * (0.19 + r * 0.15), bw, h * 0.11);
    }
}

/** Stucco school walls with rows of classroom windows: dark glass, some lit warm, some showing a dashboard. Returns colour and emissive maps. */
export function facadeTextures(seed: number, mobile: boolean) {
    const ppm = mobile ? 24 : 48;
    const W = FACADE_LEN * ppm;
    const H = Math.round(FACADE_H * ppm);
    const rand = random(seed);
    const wins: { x: number; state: 0 | 1 | 2 }[] = [];
    for (let b = 0; b < FACADE_LEN / 8; b++)
        for (const off of [0.8, 4.4]) {
            const r = rand();
            wins.push({ x: b * 8 + off, state: r < 0.25 ? 0 : r < 0.62 ? 1 : 2 });
        }
    const wy = 1.0;
    const ww = 2.8;
    const wh = 1.9;
    const each = (fn: (x: number, y: number, w: number, h: number, s: 0 | 1 | 2) => void) => wins.forEach((win) => fn(win.x * ppm, wy * ppm, ww * ppm, wh * ppm, win.state));

    const map = canvasTexture(W, H, (g) => {
        const r = random(seed + 1);
        g.fillStyle = "#d9c8a8";
        g.fillRect(0, 0, W, H);
        speckle(g, W, H, r, 40, "rgba(255,244,220,0.18)", "rgba(80,60,40,0.14)");
        g.fillStyle = "#9c8b70";
        g.fillRect(0, H - 0.55 * ppm, W, 0.55 * ppm);
        g.fillStyle = "#33616b";
        g.fillRect(0, 0.28 * ppm, W, 0.34 * ppm);
        const top = g.createLinearGradient(0, 0, 0, 0.9 * ppm);
        top.addColorStop(0, "rgba(40,30,20,0.35)");
        top.addColorStop(1, "rgba(40,30,20,0)");
        g.fillStyle = top;
        g.fillRect(0, 0, W, 0.9 * ppm);
        for (let b = 0; b <= FACADE_LEN / 8; b++) {
            g.fillStyle = "rgba(70,55,40,0.22)";
            g.fillRect(b * 8 * ppm - 2, 0, 4, H);
        }
        each((x, y, w, h) => {
            g.fillStyle = "#3d434b";
            g.fillRect(x - 4, y - 4, w + 8, h + 8);
            const glass = g.createLinearGradient(0, y, 0, y + h);
            glass.addColorStop(0, "#38486a");
            glass.addColorStop(1, "#10151f");
            g.fillStyle = glass;
            g.fillRect(x, y, w, h);
            g.fillStyle = "#3d434b";
            g.fillRect(x + w / 2 - 2, y, 4, h);
            g.fillRect(x, y + h * 0.3, w, 3);
            g.fillStyle = "#c9bda5";
            g.fillRect(x - 8, y + h + 4, w + 16, 6);
        });
    });
    const glow = canvasTexture(W, H, (g) => {
        const r = random(seed + 2);
        g.fillStyle = "#000";
        g.fillRect(0, 0, W, H);
        each((x, y, w, h, s) => {
            if (s === 1) {
                const lit = g.createLinearGradient(0, y, 0, y + h);
                lit.addColorStop(0, "#ffe6b0");
                lit.addColorStop(1, "#d98f4a");
                g.fillStyle = lit;
                g.fillRect(x, y, w, h);
                g.fillStyle = "rgba(60,30,10,0.35)";
                for (let k = 0; k < 4; k++) g.fillRect(x, y + k * 5, w, 2);
                g.fillStyle = "rgba(255,255,240,0.9)";
                g.fillRect(x + w * 0.1, y + h * 0.12, w * 0.8, 3);
            } else if (s === 2) dashboard(g, x, y, w, h, r);
            if (s) {
                g.fillStyle = "#000";
                g.fillRect(x + w / 2 - 2, y, 4, h);
                g.fillRect(x, y + h * 0.3, w, 3);
            }
        });
    });
    for (const t of [map, glow]) t.wrapS = THREE.RepeatWrapping;
    return { map, glow };
}

/** Six lockers across, one row: vented painted doors, latches, numbers, wear. */
export function lockerTexture(palette: string[], seed = 3) {
    return canvasTexture(512, 512, (g, w, h) => {
        const rand = random(seed);
        const lw = w / 6;
        for (let i = 0; i < 6; i++) {
            const x = i * lw;
            const base = palette[i % palette.length];
            const grad = g.createLinearGradient(x, 0, x + lw, 0);
            grad.addColorStop(0, base);
            grad.addColorStop(1, "rgba(0,0,0,0.25)");
            g.fillStyle = base;
            g.fillRect(x, 0, lw, h);
            g.fillStyle = grad;
            g.fillRect(x, 0, lw, h);
            g.fillStyle = "rgba(0,0,0,0.55)";
            g.fillRect(x, 0, 3, h);
            for (let s = 0; s < 4; s++) g.fillRect(x + lw * 0.2, h * 0.07 + s * 9, lw * 0.6, 3);
            for (let s = 0; s < 4; s++) g.fillRect(x + lw * 0.2, h * 0.84 + s * 9, lw * 0.6, 3);
            g.fillStyle = "#cfc9b8";
            g.fillRect(x + lw * 0.62, h * 0.45, lw * 0.18, h * 0.07);
            g.fillStyle = "#e8e0c8";
            g.fillRect(x + lw * 0.3, h * 0.22, lw * 0.4, 12);
            g.fillStyle = "rgba(0,0,0,0.5)";
            g.font = "9px sans-serif";
            g.fillText(String(100 + Math.floor(rand() * 899)), x + lw * 0.34, h * 0.22 + 10);
            g.strokeStyle = "rgba(255,255,255,0.08)";
            for (let k = 0; k < 3; k++) {
                g.beginPath();
                const sx = x + rand() * lw;
                const sy = rand() * h;
                g.moveTo(sx, sy);
                g.lineTo(sx + rand() * 14 - 7, sy + rand() * 30);
                g.stroke();
            }
        }
        g.fillStyle = "rgba(0,0,0,0.6)";
        g.fillRect(0, 0, w, 3);
        g.fillRect(0, h - 3, w, 3);
    });
}

export function concreteTexture() {
    return canvasTexture(256, 256, (g, w, h) => {
        g.fillStyle = "#a59f93";
        g.fillRect(0, 0, w, h);
        speckle(g, w, h, random(9), 14, "rgba(255,255,255,0.12)", "rgba(40,40,40,0.12)");
        g.fillStyle = "rgba(50,45,40,0.5)";
        g.fillRect(0, 0, w, 3);
        g.fillRect(0, 0, 3, h);
    });
}

export function grassTexture() {
    return canvasTexture(512, 512, (g, w, h) => {
        const rand = random(21);
        g.fillStyle = "#657838";
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 9000; i++) {
            g.fillStyle = rand() < 0.5 ? "rgba(150,160,70,0.22)" : "rgba(25,50,20,0.28)";
            g.fillRect(rand() * w, rand() * h, 2, 3 + rand() * 4);
        }
    });
}

export const FIELD = { w: 76, l: 104 };
/** The running track and football field, drawn on a transparent card so its corners show the ground. */
export function fieldTexture(mobile: boolean) {
    const ppm = mobile ? 8 : 13.5;
    const W = Math.round(FIELD.w * ppm);
    const H = Math.round(FIELD.l * ppm);
    return canvasTexture(W, H, (g) => {
        const stadium = (inset: number) => {
            const x = (2 + inset) * ppm;
            const y = (2 + inset) * ppm;
            const w = (FIELD.w - 4 - inset * 2) * ppm;
            const h = (FIELD.l - 4 - inset * 2) * ppm;
            g.beginPath();
            g.roundRect(x, y, w, h, Math.max(2, (26 - inset) * ppm));
        };
        stadium(0);
        g.fillStyle = "#a9533a";
        g.fill();
        for (let i = 0; i <= 7; i++) {
            stadium(i * 1.22);
            g.strokeStyle = "rgba(255,255,255,0.8)";
            g.lineWidth = ppm * 0.07;
            g.stroke();
        }
        stadium(8.8);
        g.fillStyle = "#4f7a34";
        g.fill();
        g.save();
        g.clip();
        for (let i = 0; i < 24; i++) {
            g.fillStyle = i % 2 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.07)";
            g.fillRect(0, (i * FIELD.l * ppm) / 24, W, (FIELD.l * ppm) / 24);
        }
        g.restore();
        g.strokeStyle = "rgba(255,255,255,0.85)";
        g.lineWidth = ppm * 0.12;
        const fx = (FIELD.w / 2 - 20) * ppm;
        const fy = (FIELD.l / 2 - 36) * ppm;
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

export const LOT = { x0: 50, x1: 112, z0: -104, z1: -164 };
/** Stall rows at world x of each band centre; the lines run along x. */
export const LOT_BANDS = [53, 70, 77, 94, 101];
export function lotTexture(mobile: boolean) {
    const ppm = mobile ? 8 : 14;
    const W = (LOT.x1 - LOT.x0) * ppm;
    const H = (LOT.z0 - LOT.z1) * ppm;
    return canvasTexture(W, H, (g, w, h) => {
        g.fillStyle = "#2c2d31";
        g.fillRect(0, 0, w, h);
        speckle(g, w, h, random(4), 18, "rgba(255,255,255,0.07)", "rgba(0,0,0,0.2)");
        g.fillStyle = "rgba(240,235,215,0.8)";
        for (const bx of LOT_BANDS) {
            const x0 = (bx - 2.75 - LOT.x0) * ppm;
            for (let z = 0; z <= 60 / 2.7; z++) g.fillRect(x0, z * 2.7 * ppm, 5.5 * ppm, 3);
        }
    });
}

export function glowTexture() {
    return canvasTexture(128, 128, (g, w, h) => {
        const grad = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        grad.addColorStop(0, "rgba(255,255,255,1)");
        grad.addColorStop(0.15, "rgba(255,255,255,0.55)");
        grad.addColorStop(0.5, "rgba(255,255,255,0.12)");
        grad.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
    });
}

export function chainlinkTexture() {
    return canvasTexture(128, 128, (g, w, h) => {
        g.strokeStyle = "rgba(170,175,180,0.9)";
        g.lineWidth = 2;
        for (let i = -h; i < w + h; i += 16) {
            g.beginPath();
            g.moveTo(i, 0);
            g.lineTo(i + h, h);
            g.moveTo(i + h, 0);
            g.lineTo(i, h);
            g.stroke();
        }
    });
}

function chalkLine(g: G, rand: () => number, pts: [number, number][], close = false) {
    g.beginPath();
    pts.forEach(([x, y], i) => {
        const jx = x + (rand() - 0.5) * 1.6;
        const jy = y + (rand() - 0.5) * 1.6;
        if (i) g.lineTo(jx, jy);
        else g.moveTo(jx, jy);
    });
    if (close) g.closePath();
    g.stroke();
}

/** A chalkboard with a diagram: 0 Pythagoras, 1 graphs, 2 system flowchart, 3 atom, 4 equations, 5 timetable. */
export function chalkboardTexture(kind: number) {
    return canvasTexture(1024, 640, (g, w, h) => {
        const rand = random(40 + kind);
        const bg = g.createLinearGradient(0, 0, w, h);
        bg.addColorStop(0, "#27352f");
        bg.addColorStop(1, "#1b2622");
        g.fillStyle = bg;
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 70; i++) {
            g.fillStyle = `rgba(220,230,225,${0.02 + rand() * 0.035})`;
            g.beginPath();
            g.ellipse(rand() * w, rand() * h, 40 + rand() * 120, 8 + rand() * 20, rand() * 3, 0, Math.PI * 2);
            g.fill();
        }
        g.strokeStyle = "rgba(240,238,225,0.92)";
        g.fillStyle = "rgba(240,238,225,0.92)";
        g.lineWidth = 4;
        g.lineCap = "round";
        g.lineJoin = "round";
        g.font = "italic 54px 'Bradley Hand','Segoe Print','Comic Sans MS',cursive";
        const pastel = ["rgba(255,214,150,0.92)", "rgba(160,215,240,0.92)", "rgba(250,170,170,0.92)"];
        if (kind === 0) {
            chalkLine(g, rand, [[250, 470], [610, 470], [250, 200]], true);
            g.strokeStyle = pastel[0];
            chalkLine(g, rand, [[250, 200], [150, 200], [150, 470], [250, 470]]);
            g.strokeStyle = pastel[1];
            chalkLine(g, rand, [[610, 470], [610, 560], [250, 560], [250, 470]]);
            g.fillStyle = "rgba(240,238,225,0.92)";
            g.fillText("a² + b² = c²", 640, 190);
            g.fillText("a", 175, 350);
            g.fillText("b", 420, 548);
            g.fillText("c", 460, 300);
        } else if (kind === 1) {
            chalkLine(g, rand, [[120, 70], [120, 540], [900, 540]]);
            chalkLine(g, rand, [[120, 305], [900, 305]]);
            g.strokeStyle = pastel[1];
            g.beginPath();
            for (let x = 0; x <= 780; x += 6) {
                const y = 305 - Math.sin((x / 780) * Math.PI * 4) * 150;
                if (x) g.lineTo(120 + x, y);
                else g.moveTo(120 + x, y);
            }
            g.stroke();
            g.strokeStyle = pastel[0];
            g.beginPath();
            for (let x = 0; x <= 780; x += 6) {
                const t = (x - 390) / 390;
                const y = 540 - (1 - t * t) * 420 + 20;
                if (x) g.lineTo(120 + x, y);
                else g.moveTo(120 + x, y);
            }
            g.stroke();
            g.fillStyle = "rgba(240,238,225,0.92)";
            g.fillText("y = sin x", 650, 100);
        } else if (kind === 2) {
            const box = (x: number, y: number, label: string, c: string) => {
                g.strokeStyle = c;
                g.fillStyle = c;
                g.lineWidth = 4;
                g.strokeRect(x, y, 230, 110);
                g.font = "italic 44px 'Bradley Hand','Segoe Print',cursive";
                g.fillText(label, x + 30, y + 70);
            };
            box(90, 80, "browser", pastel[1]);
            box(400, 80, "API", pastel[0]);
            box(710, 80, "database", pastel[2]);
            box(90, 400, "students", pastel[1]);
            box(400, 400, "schedule", pastel[0]);
            box(710, 400, "grades", pastel[2]);
            g.strokeStyle = "rgba(240,238,225,0.92)";
            for (const [x1, y1, x2, y2] of [[320, 135, 400, 135], [630, 135, 710, 135], [515, 190, 515, 400], [320, 455, 400, 455], [630, 455, 710, 455]]) {
                chalkLine(g, rand, [[x1, y1], [x2, y2]]);
                const a = Math.atan2(y2 - y1, x2 - x1);
                chalkLine(g, rand, [[x2 - Math.cos(a - 0.5) * 22, y2 - Math.sin(a - 0.5) * 22], [x2, y2], [x2 - Math.cos(a + 0.5) * 22, y2 - Math.sin(a + 0.5) * 22]]);
            }
        } else if (kind === 3) {
            g.strokeStyle = pastel[0];
            for (let i = 0; i < 3; i++) {
                g.beginPath();
                g.ellipse(512, 320, 360, 120, (i * Math.PI) / 3, 0, Math.PI * 2);
                g.stroke();
            }
            g.fillStyle = pastel[2];
            g.beginPath();
            g.arc(512, 320, 22, 0, Math.PI * 2);
            g.fill();
            g.fillStyle = pastel[1];
            for (let i = 0; i < 3; i++) {
                const a = i * 2.1 + 0.4;
                const ang = (i * Math.PI) / 3;
                const ex = Math.cos(a) * 360;
                const ey = Math.sin(a) * 120;
                g.beginPath();
                g.arc(512 + ex * Math.cos(ang) - ey * Math.sin(ang), 320 + ex * Math.sin(ang) + ey * Math.cos(ang), 14, 0, Math.PI * 2);
                g.fill();
            }
        } else if (kind === 4) {
            g.font = "italic 96px 'Bradley Hand','Segoe Print',cursive";
            g.fillText("E = mc²", 90, 170);
            g.font = "italic 72px 'Bradley Hand','Segoe Print',cursive";
            g.fillStyle = pastel[0];
            g.fillText("∫ x² dx = x³/3 + C", 90, 330);
            g.fillStyle = pastel[1];
            g.fillText("f(x) = ax² + bx + c", 90, 470);
            g.fillStyle = pastel[2];
            g.fillText("x = (−b ± √Δ) / 2a", 90, 590);
        } else {
            const cols = ["Mon", "Tue", "Wed", "Thu", "Fri"];
            g.lineWidth = 3;
            chalkLine(g, rand, [[100, 90], [940, 90]]);
            for (let c = 0; c <= 5; c++) chalkLine(g, rand, [[100 + c * 168, 50], [100 + c * 168, 580]]);
            for (let r = 0; r <= 5; r++) chalkLine(g, rand, [[100, 90 + r * 98], [940, 90 + r * 98]]);
            g.font = "italic 38px 'Bradley Hand','Segoe Print',cursive";
            cols.forEach((c, i) => g.fillText(c, 140 + i * 168, 75));
            for (let r = 0; r < 5; r++)
                for (let c = 0; c < 5; c++)
                    if (rand() < 0.7) {
                        g.fillStyle = pastel[Math.floor(rand() * 3)].replace("0.92", "0.5");
                        g.fillRect(108 + c * 168, 98 + r * 98, 152, 82);
                    }
        }
    });
}

/** A long soft shadow: dense at its left end, tapering to nothing. */
export function streakTexture() {
    return canvasTexture(256, 64, (g, w, h) => {
        const img = g.createImageData(w, h);
        for (let y = 0; y < h; y++)
            for (let x = 0; x < w; x++) {
                const u = x / w;
                const v = (y / h) * 2 - 1;
                const along = u < 0.1 ? u / 0.1 : Math.pow(1 - (u - 0.1) / 0.9, 1.4);
                const across = Math.max(0, 1 - v * v) ** 1.5;
                const i = (y * w + x) * 4;
                img.data.set([255, 255, 255, Math.round(255 * along * across)], i);
            }
        g.putImageData(img, 0, 0);
    });
}

/** A wall-mounted display showing a school schedule dashboard. */
export function signTexture() {
    return canvasTexture(1024, 576, (g, w, h) => {
        g.fillStyle = "#0b1220";
        g.fillRect(0, 0, w, h);
        dashboard(g, 24, 24, w - 48, h - 48, random(77));
        g.fillStyle = "#fff";
        g.font = "600 34px system-ui, sans-serif";
        g.fillText("Today", 44, 66);
    });
}

/** Polished hall floor, cream and sage tiles. */
export function tileTexture() {
    return canvasTexture(512, 512, (g, w, h) => {
        const rand = random(12);
        for (let y = 0; y < 2; y++)
            for (let x = 0; x < 2; x++) {
                g.fillStyle = (x + y) % 2 ? "#a3b5a2" : "#ebe1cd";
                g.fillRect((x * w) / 2, (y * h) / 2, w / 2, h / 2);
            }
        speckle(g, w, h, rand, 30, "rgba(255,255,255,0.15)", "rgba(60,50,40,0.1)");
        g.strokeStyle = "rgba(70,60,50,0.35)";
        g.lineWidth = 3;
        g.strokeRect(0, 0, w, h);
        g.beginPath();
        g.moveTo(w / 2, 0);
        g.lineTo(w / 2, h);
        g.moveTo(0, h / 2);
        g.lineTo(w, h / 2);
        g.stroke();
    });
}

/** A soft cloud puff on a transparent card. */
export function cloudTexture() {
    return canvasTexture(256, 256, (g, w, h) => {
        const rand = random(31);
        for (let i = 0; i < 38; i++) {
            const a = rand() * 6.28;
            const r = rand() * w * 0.28;
            const x = w / 2 + Math.cos(a) * r;
            const y = h / 2 + Math.sin(a) * r;
            const rad = w * (0.1 + rand() * 0.16);
            const grad = g.createRadialGradient(x, y, 0, x, y, rad);
            grad.addColorStop(0, "rgba(255,255,255,0.3)");
            grad.addColorStop(1, "rgba(255,255,255,0)");
            g.fillStyle = grad;
            g.fillRect(0, 0, w, h);
        }
    });
}
