import * as THREE from "three";
import { canvasTexture, fbm, random } from "../kit";

/** A soft round glow, white with alpha. For sprites and halos. */
export const glowTexture = () =>
    canvasTexture(
        128,
        128,
        (g, w, h) => {
            const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
            r.addColorStop(0, "rgba(255,255,255,1)");
            r.addColorStop(0.2, "rgba(255,255,255,0.5)");
            r.addColorStop(0.55, "rgba(255,255,255,0.1)");
            r.addColorStop(1, "rgba(255,255,255,0)");
            g.fillStyle = r;
            g.fillRect(0, 0, w, h);
        },
        { srgb: false },
    );

type RGB = [number, number, number];

function paintMarble(size: number, base: RGB, vein: RGB, seed: number, gain: number) {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const g = c.getContext("2d", { willReadFrequently: true })!;
    const img = g.createImageData(size, size);
    const d = img.data;
    const clamp = (x: number) => Math.min(1, Math.max(0, x));
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const nx = x / size + seed * 7.31;
            const ny = y / size + seed * 3.17;
            const warp = fbm(nx * 2.6, ny * 2.6, 3);
            const v = fbm(nx * 4.2 + warp * 1.7, ny * 4.2 + warp * 1.7, 3);
            const line = 1 - Math.min(1, Math.abs(v) / 0.07);
            const cloud = 0.5 + 0.5 * fbm(nx * 1.7 + 20, ny * 1.7, 3);
            const t = clamp(line * line * gain + (1 - cloud) * 0.16);
            const i = (y * size + x) * 4;
            d[i] = base[0] * (1 - t) + vein[0] * t;
            d[i + 1] = base[1] * (1 - t) + vein[1] * t;
            d[i + 2] = base[2] * (1 - t) + vein[2] * t;
            d[i + 3] = 255;
        }
    }
    g.putImageData(img, 0, 0);
    return c;
}

/** A checkerboard of cream and green-grey marble, 4 x 4 squares. One repeat is 8 m when squares are 2 m. */
export function marbleFloorTexture(mobile: boolean) {
    const sq = mobile ? 256 : 512;
    // The veins are noise, painted per pixel: at half size and drawn up, a quarter of the work (it ran 400 ms).
    const vein = sq / 2;
    const cream = [paintMarble(vein, [236, 227, 211], [150, 128, 104], 1, 0.55), paintMarble(vein, [232, 224, 208], [160, 140, 116], 2, 0.5)];
    const slate = [paintMarble(vein, [92, 104, 100], [214, 214, 204], 3, 0.42), paintMarble(vein, [86, 98, 96], [200, 204, 196], 4, 0.4)];
    const tex = canvasTexture(
        sq * 4,
        sq * 4,
        (g) => {
            for (let j = 0; j < 4; j++) {
                for (let i = 0; i < 4; i++) {
                    const src = (i + j) % 2 === 0 ? cream : slate;
                    const piece = src[(i * 3 + j) % 2];
                    g.save();
                    g.translate(i * sq + (j % 2 ? sq : 0), j * sq + (i % 2 ? sq : 0));
                    g.scale(j % 2 ? -1 : 1, i % 2 ? -1 : 1);
                    g.drawImage(piece, 0, 0, sq, sq);
                    g.restore();
                    g.strokeStyle = "rgba(60,54,48,0.28)";
                    g.lineWidth = 3;
                    g.strokeRect(i * sq, j * sq, sq, sq);
                }
            }
        },
        { repeat: [1, 1] },
    );
    return tex;
}

/** Courses of warm limestone blocks, tile = 4 m x 4 m (four courses of 1 m, blocks 2 m long). */
export function ashlarTexture(mobile: boolean, tone: RGB = [196, 178, 150]) {
    const S = mobile ? 512 : 1024;
    const rand = random(41);
    return canvasTexture(S, S, (g) => {
        const course = S / 4;
        const block = S / 2;
        for (let r = 0; r < 4; r++) {
            for (let b = -1; b < 3; b++) {
                const x = b * block + (r % 2 ? block / 2 : 0);
                const k = 0.93 + rand() * 0.12;
                g.fillStyle = `rgb(${tone[0] * k | 0},${tone[1] * k | 0},${tone[2] * k | 0})`;
                g.fillRect(x, r * course, block, course);
                const grad = g.createLinearGradient(0, r * course, 0, (r + 1) * course);
                grad.addColorStop(0, "rgba(255,255,255,0.08)");
                grad.addColorStop(1, "rgba(0,0,0,0.1)");
                g.fillStyle = grad;
                g.fillRect(x, r * course, block, course);
                g.strokeStyle = "rgba(70,58,44,0.55)";
                g.lineWidth = S / 300;
                g.strokeRect(x, r * course, block, course);
            }
        }
        for (let i = 0; i < 2600; i++) {
            g.fillStyle = `rgba(${rand() > 0.5 ? "255,250,240" : "80,66,50"},${0.03 + rand() * 0.06})`;
            const s = 1 + rand() * (S / 90);
            g.fillRect(rand() * S, rand() * S, s, s);
        }
    }, { repeat: [1, 1] });
}

/**
 * A grid of recessed coffers in plaster, with a small gold rosette in each.
 * `bump` draws the same layout as a height map.
 */
export function cofferTexture(cols: number, rows: number, w: number, h: number, bump = false) {
    return canvasTexture(
        w,
        h,
        (g) => {
            g.fillStyle = bump ? "#c8c8c8" : "#e2d6bf";
            g.fillRect(0, 0, w, h);
            const cw = w / cols;
            const ch = h / rows;
            const m = Math.min(cw, ch) * 0.1;
            for (let j = 0; j < rows; j++) {
                for (let i = 0; i < cols; i++) {
                    const x = i * cw + m;
                    const y = j * ch + m;
                    const iw = cw - m * 2;
                    const ih = ch - m * 2;
                    if (bump) {
                        g.fillStyle = "#101010";
                        g.fillRect(x, y, iw, ih);
                        g.fillStyle = "#585858";
                        g.fillRect(x + m * 0.8, y + m * 0.8, iw - m * 1.6, ih - m * 1.6);
                        continue;
                    }
                    g.fillStyle = "#a99879";
                    g.fillRect(x, y, iw, ih);
                    const gr = g.createLinearGradient(x, y, x + iw, y + ih);
                    gr.addColorStop(0, "#8d7d62");
                    gr.addColorStop(1, "#cbbb9c");
                    g.fillStyle = gr;
                    g.fillRect(x + m * 0.8, y + m * 0.8, iw - m * 1.6, ih - m * 1.6);
                    const cx = x + iw / 2;
                    const cy = y + ih / 2;
                    const rg = g.createRadialGradient(cx, cy, 0, cx, cy, Math.min(iw, ih) * 0.2);
                    rg.addColorStop(0, "#f3d98d");
                    rg.addColorStop(0.55, "#b98f3e");
                    rg.addColorStop(1, "rgba(185,143,62,0)");
                    g.fillStyle = rg;
                    g.fillRect(cx - iw / 2, cy - ih / 2, iw, ih);
                }
            }
        },
        { srgb: !bump },
    );
}

/** A phone screenshot as a rounded, bezelled card with transparent corners. */
export function phoneTexture(image: HTMLImageElement, width = 460) {
    const H = Math.round((width * image.naturalHeight) / image.naturalWidth);
    const pad = 16;
    const radius = 58;
    const tex = canvasTexture(width + pad * 2, H + pad * 2, (g, w, h) => {
        g.fillStyle = "#0a0b0e";
        g.beginPath();
        g.roundRect(0, 0, w, h, radius + pad);
        g.fill();
        g.strokeStyle = "rgba(255,255,255,0.22)";
        g.lineWidth = 3;
        g.beginPath();
        g.roundRect(1.5, 1.5, w - 3, h - 3, radius + pad);
        g.stroke();
        g.save();
        g.beginPath();
        g.roundRect(pad, pad, width, H, radius);
        g.clip();
        g.drawImage(image, pad, pad, width, H);
        g.restore();
    });
    return { tex, aspect: (width + pad * 2) / (H + pad * 2) };
}

/** A soft rounded-rectangle glow for behind a card of aspect `a`. Returns the texture and how much larger than the card to draw it. */
export function haloTexture(a: number) {
    const rw = 150;
    const rh = rw / a;
    const mx = 90;
    const W = rw + mx * 2;
    const H = Math.round(rh + mx * 2);
    const tex = canvasTexture(
        W,
        H,
        (g) => {
            g.shadowColor = "#fff";
            g.shadowBlur = 70;
            g.fillStyle = "#fff";
            for (let i = 0; i < 3; i++) {
                g.beginPath();
                g.roundRect(mx, mx, rw, rh, 26);
                g.fill();
            }
        },
        { srgb: false },
    );
    return { tex, scaleX: W / rw, scaleY: H / rh };
}

/** A vertical dusk gradient for glowing arched windows. */
export const windowTexture = () =>
    canvasTexture(
        64,
        256,
        (g, w, h) => {
            const gr = g.createLinearGradient(0, 0, 0, h);
            gr.addColorStop(0, "#ffe2b8");
            gr.addColorStop(0.45, "#ffb98a");
            gr.addColorStop(1, "#c8607a");
            g.fillStyle = gr;
            g.fillRect(0, 0, w, h);
            g.fillStyle = "rgba(60,30,30,0.5)";
            g.fillRect(w / 2 - 1.5, 0, 3, h);
            for (const y of [h * 0.34, h * 0.66]) g.fillRect(0, y - 1.5, w, 3);
        },
    );

/** Coffers for a dome from the oculus (theta0) to the springing line, rows sized so each coffer comes out roughly square. */
export function domeCofferTexture(cols: number, rows: number, theta0: number, w: number, h: number, bump = false) {
    const k = -Math.log(Math.tan(theta0 / 2)) / rows;
    const bounds: number[] = [];
    for (let j = 0; j <= rows; j++) {
        const theta = 2 * Math.atan(Math.tan(theta0 / 2) * Math.exp(j * k));
        bounds.push(((theta - theta0) / (Math.PI / 2 - theta0)) * h);
    }
    return canvasTexture(
        w,
        h,
        (g) => {
            g.fillStyle = bump ? "#c8c8c8" : "#e4d8c0";
            g.fillRect(0, 0, w, h);
            const cw = w / cols;
            for (let j = 0; j < rows; j++) {
                const y0 = bounds[j];
                const ch = bounds[j + 1] - y0;
                const m = Math.min(cw, ch) * 0.1;
                for (let i = 0; i < cols; i++) {
                    const x = i * cw + m;
                    const y = y0 + m;
                    const iw = cw - m * 2;
                    const ih = ch - m * 2;
                    if (bump) {
                        g.fillStyle = "#101010";
                        g.fillRect(x, y, iw, ih);
                        g.fillStyle = "#585858";
                        g.fillRect(x + m * 0.8, y + m * 0.8, iw - m * 1.6, ih - m * 1.6);
                        continue;
                    }
                    g.fillStyle = "#a99879";
                    g.fillRect(x, y, iw, ih);
                    const gr = g.createLinearGradient(x, y, x + iw, y + ih);
                    gr.addColorStop(0, "#8d7d62");
                    gr.addColorStop(1, "#cbbb9c");
                    g.fillStyle = gr;
                    g.fillRect(x + m * 0.8, y + m * 0.8, iw - m * 1.6, ih - m * 1.6);
                    const cx = x + iw / 2;
                    const cy = y + ih / 2;
                    g.save();
                    g.translate(cx, cy);
                    g.scale(iw, ih);
                    const rg = g.createRadialGradient(0, 0, 0, 0, 0, 0.2);
                    rg.addColorStop(0, "#f3d98d");
                    rg.addColorStop(0.55, "#b98f3e");
                    rg.addColorStop(1, "rgba(185,143,62,0)");
                    g.fillStyle = rg;
                    g.fillRect(-0.25, -0.25, 0.5, 0.5);
                    g.restore();
                }
            }
        },
        { srgb: !bump },
    );
}

/** A compass-rose medallion inlaid in the floor, on a transparent ground, inside a unit circle. */
export const medallionTexture = () =>
    canvasTexture(1024, 1024, (g, w) => {
        const c = w / 2;
        g.translate(c, c);
        const ring = (r0: number, r1: number, fill: string) => {
            g.beginPath();
            g.arc(0, 0, r1, 0, Math.PI * 2);
            g.arc(0, 0, r0, 0, Math.PI * 2, true);
            g.fillStyle = fill;
            g.fill();
        };
        g.beginPath();
        g.arc(0, 0, c * 0.98, 0, Math.PI * 2);
        g.fillStyle = "#55645e";
        g.fill();
        ring(c * 0.86, c * 0.98, "#e9dfcb");
        ring(c * 0.8, c * 0.84, "#b48a3a");
        ring(c * 0.88, c * 0.9, "#b48a3a");
        for (let i = 0; i < 32; i++) {
            const a = (i / 32) * Math.PI * 2;
            g.save();
            g.rotate(a);
            g.fillStyle = i % 2 ? "#e9dfcb" : "#3d4b46";
            g.fillRect(c * 0.5 - 6, -c * 0.015, c * 0.28, c * 0.03);
            g.restore();
        }
        for (let i = 0; i < 16; i++) {
            const a = (i / 16) * Math.PI * 2;
            const long = i % 2 === 0;
            const rOut = c * (long ? 0.78 : 0.56);
            g.save();
            g.rotate(a);
            g.beginPath();
            g.moveTo(0, 0);
            g.lineTo(-c * 0.075, -rOut * 0.28);
            g.lineTo(0, -rOut);
            g.closePath();
            g.fillStyle = long ? "#efe6d4" : "#c9bea6";
            g.fill();
            g.beginPath();
            g.moveTo(0, 0);
            g.lineTo(c * 0.075, -rOut * 0.28);
            g.lineTo(0, -rOut);
            g.closePath();
            g.fillStyle = long ? "#8c9a92" : "#4e5d57";
            g.fill();
            g.restore();
        }
        ring(0, c * 0.1, "#b48a3a");
        ring(0, c * 0.06, "#efe6d4");
    });
