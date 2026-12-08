import * as THREE from "three";
import { CODE_LINES, N_WHITE, tokenColour, tokens } from "./road";
import { CHAPTER_LEN, CHAPTERS, clamp01, smooth, within, type ChapterId } from "./timeline";

/** What the screen needs beyond where we are on the road. */
export interface ScreenState {
    d: number;
    t: number;
    /** 0 asleep, 1 awake: follows the lid. */
    wake: number;
    keys: Float32Array;
    joined: number;
    captured: number;
}

const W = 1024;
const H = 660;
const SANS = "-apple-system, 'SF Pro Display', 'Inter', system-ui, sans-serif";
const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";

export function createScreen(images: { billion: HTMLImageElement; home: HTMLImageElement }) {
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const main = canvas.getContext("2d")!;
    const layer = document.createElement("canvas");
    layer.width = W;
    layer.height = H;
    const layerCtx = layer.getContext("2d")!;
    // Painters draw into whichever context is current, so a crossfade can paint the next screen off to the side.
    let g = main;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = false;
    texture.anisotropy = 8;

    const cover = (img: HTMLImageElement, top = false) => {
        const s = Math.max(W / img.naturalWidth, H / img.naturalHeight);
        const w = img.naturalWidth * s;
        const h = img.naturalHeight * s;
        g.drawImage(img, (W - w) / 2, top ? 0 : (H - h) / 2, w, h);
    };

    const typeCode = (count: number, from = 0, size = 28) => {
        g.font = `500 ${size}px ${MONO}`;
        g.textBaseline = "alphabetic";
        let left = count;
        for (let n = 0; n < 14 && left > 0; n++) {
            const line = CODE_LINES[from + n] ?? "";
            g.fillStyle = "rgba(255,255,255,0.22)";
            g.fillText(String(n + 1).padStart(2), 36, 76 + n * 38);
            let x = 100;
            for (const token of tokens(line)) {
                if (left <= 0) break;
                const shown = token.slice(0, left);
                g.fillStyle = tokenColour(token);
                g.fillText(shown, x, 76 + n * 38);
                x += g.measureText(shown).width;
                left -= token.length;
            }
            left -= 1;
            if (left <= 0 || n === 13) return { x, y: 76 + n * 38 };
        }
        return { x: 100, y: 76 };
    };

    const painters: Record<ChapterId | "asleep", (s: ScreenState) => void> = {
        asleep(s) {
            g.fillStyle = "#08090c";
            g.fillRect(0, 0, W, H);
            g.fillStyle = `rgba(243,241,236,${s.wake})`;
            g.font = `600 64px ${SANS}`;
            g.textAlign = "center";
            g.fillText("hello.", W / 2, H / 2 + 20);
            g.textAlign = "left";
        },
        music(s) {
            g.fillStyle = "#0b0c10";
            g.fillRect(0, 0, W, H);
            const bars = 40;
            for (let b = 0; b < bars; b++) {
                const k = Math.floor((b / bars) * N_WHITE);
                const level = 0.06 + s.keys[k] * 0.85 + 0.05 * Math.sin(s.t * 2 + b * 0.6) ** 2;
                const h = level * H * 0.52;
                g.fillStyle = `hsl(${24 + b * 1.6}, 80%, ${52 + s.keys[k] * 28}%)`;
                g.beginPath();
                g.roundRect(96 + b * 21, H * 0.78 - h, 12, h, 6);
                g.fill();
            }
            g.fillStyle = "#f3f1ec";
            g.font = `600 46px ${SANS}`;
            g.fillText("Now playing", 96, 136);
            g.fillStyle = "rgba(243,241,236,0.55)";
            g.font = `400 32px ${SANS}`;
            g.fillText("whatever you steer over", 96, 184);
        },
        code(s) {
            g.fillStyle = "#0b0c10";
            g.fillRect(0, 0, W, H);
            const at = typeCode(Math.floor(within("code", s.d) * 340));
            if (Math.floor(s.t * 2) % 2) {
                g.fillStyle = "#f3f1ec";
                g.fillRect(at.x + 2, at.y - 26, 14, 32);
            }
        },
        school(s) {
            g.fillStyle = "#f4f5f7";
            g.fillRect(0, 0, W, H);
            g.fillStyle = "#14161c";
            g.font = `650 40px ${SANS}`;
            g.fillText("Today", 64, 92);
            g.fillStyle = "rgba(20,22,28,0.5)";
            g.font = `400 24px ${SANS}`;
            g.fillText("Period 3 starts in 4 min", 64, 130);
            const k = within("school", s.d);
            const rows = ["Period 1", "Period 2", "Period 3", "Period 4", "Lunch", "Period 5"];
            rows.forEach((row, i) => {
                const y = 170 + i * 72;
                const on = clamp01(k * 8 - i);
                g.globalAlpha = on;
                g.fillStyle = i === 2 ? "#2b6cff" : "#ffffff";
                g.beginPath();
                g.roundRect(64, y, W - 128, 58, 14);
                g.fill();
                g.fillStyle = i === 2 ? "#fff" : "#14161c";
                g.font = `600 26px ${SANS}`;
                g.fillText(row, 92, y + 38);
                g.fillStyle = i === 2 ? "rgba(255,255,255,0.75)" : "rgba(20,22,28,0.45)";
                g.font = `400 22px ${SANS}`;
                g.textAlign = "right";
                g.fillText(`${8 + i}:${i % 2 ? "05" : "40"}`, W - 92, y + 37);
                g.textAlign = "left";
                g.globalAlpha = 1;
            });
        },
        club(s) {
            g.fillStyle = "#111217";
            g.fillRect(0, 0, W, H);
            const colours = ["#f3f1ec", "#ffcb6b", "#c3e88d", "#89ddff", "#f78c6c", "#c792ea", "#ff8fa3", "#7ee0c3"];
            for (let i = 0; i < 8; i++) {
                const x = 44 + (i % 4) * 238;
                const y = 64 + Math.floor(i / 4) * 280;
                const here = i === 0 || i <= s.joined;
                g.fillStyle = here ? "#1d2029" : "#15171c";
                g.beginPath();
                g.roundRect(x, y, 222, 260, 18);
                g.fill();
                if (!here) continue;
                g.fillStyle = colours[i];
                g.font = `600 64px ${MONO}`;
                g.textAlign = "center";
                g.fillText("</>", x + 111, y + 150);
                g.textAlign = "left";
            }
        },
        robot(s) {
            g.fillStyle = "#0d1014";
            g.fillRect(0, 0, W, H);
            // A top-down field, with the robot driving a scoring loop.
            g.strokeStyle = "rgba(255,255,255,0.5)";
            g.lineWidth = 3;
            g.strokeRect(60, 70, 620, 520);
            g.fillStyle = "rgba(200,36,47,0.35)";
            g.fillRect(60, 70, 90, 520);
            g.fillStyle = "rgba(31,79,191,0.35)";
            g.fillRect(590, 70, 90, 520);
            const a = s.t * 0.7;
            const rx = 370 + Math.cos(a) * 180;
            const ry = 330 + Math.sin(a * 2) * 150;
            g.save();
            g.translate(rx, ry);
            g.rotate(Math.atan2(Math.cos(a * 2) * 300, -Math.sin(a) * 180));
            g.fillStyle = "#c8242f";
            g.fillRect(-34, -34, 68, 68);
            g.fillStyle = "#f3f1ec";
            g.fillRect(14, -6, 26, 12);
            g.restore();
            const level = 1 + Math.floor(within("robot", s.d) * 4) % 4;
            g.fillStyle = "#f3f1ec";
            g.font = `600 30px ${SANS}`;
            g.fillText("Elevator", 724, 120);
            for (let l = 4; l >= 1; l--) {
                const y = 160 + (4 - l) * 90;
                g.fillStyle = l <= level ? "#3dff8f" : "#2a2e35";
                g.beginPath();
                g.roundRect(724, y, 240, 70, 12);
                g.fill();
                g.fillStyle = l <= level ? "#06140c" : "rgba(243,241,236,0.5)";
                g.font = `600 30px ${MONO}`;
                g.fillText(`L${l}`, 748, y + 46);
            }
            g.fillStyle = "rgba(243,241,236,0.5)";
            g.font = `400 22px ${MONO}`;
            g.fillText("tip: 0.4°  ok", 724, 560);
        },
        billion() {
            g.fillStyle = "#0b0b0d";
            g.fillRect(0, 0, W, H);
            cover(images.billion, true);
        },
        ctf(s) {
            g.fillStyle = "#020403";
            g.fillRect(0, 0, W, H);
            g.font = `500 26px ${MONO}`;
            const lines = ["$ ./solve.py --remote", "[+] opening connection", "[*] leaking canary…", "[*] building payload"];
            lines.forEach((line, i) => {
                g.fillStyle = i === 0 ? "#e6e1d6" : "rgba(61,255,143,0.6)";
                g.fillText(line, 48, 80 + i * 40);
            });
            for (let i = 0; i < s.captured; i++) {
                g.fillStyle = "#3dff8f";
                g.fillText(`picoCTF{fl4g_${["r3v", "cr7pt0", "pwn", "w3b"][i]}_${(0x3256 + i * 977).toString(16)}}`, 48, 280 + i * 44);
            }
            if (Math.floor(s.t * 2) % 2) {
                g.fillStyle = "#3dff8f";
                g.fillRect(48, 268 + s.captured * 44, 14, 30);
            }
        },
        home() {
            g.fillStyle = "#000";
            g.fillRect(0, 0, W, H);
            cover(images.home);
        },
    };

    function paint(s: ScreenState) {
        if (s.wake < 1) {
            painters.asleep(s);
        } else {
            const i = Math.min(CHAPTERS.length - 1, Math.max(0, Math.floor(s.d / CHAPTER_LEN)));
            const into = s.d - i * CHAPTER_LEN;
            painters[CHAPTERS[i]](s);
            // The next chapter's screen fades in over the last few metres of this one.
            const next = CHAPTERS[i + 1];
            const fade = next ? smooth(clamp01((into - (CHAPTER_LEN - 8)) / 6)) : 0;
            if (fade > 0) {
                g = layerCtx;
                painters[next](s);
                g = main;
                main.globalAlpha = fade;
                main.drawImage(layer, 0, 0);
                main.globalAlpha = 1;
            }
        }
        texture.needsUpdate = true;
    }

    return { texture, paint };
}
