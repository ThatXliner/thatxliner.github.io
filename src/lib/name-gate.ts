import { nameOutline } from "@/data/name-outline";

/**
 * The way into the home page: my name punched out of a black card over a photograph.
 * Scrolling falls through the stem of the H into the picture, and the picture gives way
 * to whatever sits under the gate. Nothing scrolls here, so progress is driven by the
 * wheel, a drag, or the keys, and eases after them.
 */
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

type LineKey = keyof typeof nameOutline.lines;
interface NameLayout {
    lines: { path: Path2D; x: number; y: number }[];
    size: number;
    stem: { x: number; y: number; w: number };
}

export interface Gate {
    /** Whether you are through it. */
    readonly open: boolean;
    /** Rise back out of the picture to the name. */
    close(): void;
}

/**
 * Falling is driven by input. Once you are through the letter, the rest plays on its own
 * clock: the picture blurs and recedes while the page under it opens out of the middle.
 */
type Phase = "fall" | "reveal" | "open" | "unreveal";
const REVEAL_MS = 1400;
const UNREVEAL_MS = 900;

export function mountGate(el: HTMLElement, still: boolean, onEnter: () => void): Gate {
    const canvas = el.querySelector<HTMLCanvasElement>("[data-gate-canvas]")!;
    const meta = el.querySelector<HTMLElement>("[data-gate-meta]")!;
    const ctx = canvas.getContext("2d")!;
    const card = document.createElement("canvas");
    const cctx = card.getContext("2d")!;
    const outlines = Object.fromEntries(
        Object.entries(nameOutline.lines).map(([key, line]) => [key, { path: new Path2D(line.d), width: line.width }]),
    ) as Record<LineKey, { path: Path2D; width: number }>;

    const photo = new Image();
    photo.decoding = "async";
    photo.src = innerWidth * devicePixelRatio > 1600 ? canvas.dataset.srcLarge! : canvas.dataset.src!;

    let W = 0, H = 0, dpr = 1, layout: NameLayout | null = null, exposedAt = 0;
    /** Where input has asked to be, and where the picture is, from 0 (the name) to 1 (through). */
    let target = 0, p = 0;
    let phase: Phase = "fall", frame = 0, idle = 0;
    /** How far the page under the gate has opened, and when that started. */
    let r = 0, phaseAt = 0;

    function fill(g: CanvasRenderingContext2D, lines: NameLayout["lines"], size: number) {
        for (const l of lines) {
            g.save();
            g.translate(l.x, l.y + (nameOutline.capHeight * size) / 2);
            g.scale(size, size);
            g.fill(l.path);
            g.restore();
        }
    }

    function measure(): NameLayout {
        const narrow = W / H < 0.85;
        const keys: LineKey[] = narrow ? ["Bryan", "Hu"] : ["Bryan Hu"];
        const widest = Math.max(...keys.map((k) => outlines[k].width));
        const size = (W * 0.9) / widest;
        const lineGap = size * 0.84;
        const top = H * (narrow ? 0.46 : 0.47) - ((keys.length - 1) * lineGap) / 2;
        const lines = keys.map((k, i) => ({ path: outlines[k].path, x: (W - outlines[k].width * size) / 2, y: top + i * lineGap }));

        // Find the left stem of the H on a rendered copy, so the zoom lands inside a letter.
        const c = document.createElement("canvas");
        c.width = Math.ceil(W);
        c.height = Math.ceil(H);
        const g = c.getContext("2d", { willReadFrequently: true })!;
        fill(g, lines, size);
        const last = lines[lines.length - 1];
        const from = narrow ? last.x : last.x + (outlines.Bryan.width + 0.05) * size;
        const y = Math.round(last.y + nameOutline.capHeight * size * 0.25);
        const row = g.getImageData(0, y, c.width, 1).data;
        const ink = (x: number) => row[x * 4 + 3] > 128;
        let x = Math.max(0, Math.round(from));
        while (x < c.width && !ink(x)) x++;
        let r = x;
        while (r < c.width && ink(r + 1)) r++;
        return { lines, size, stem: { x: (x + r) / 2, y, w: Math.max(1, r - x) } };
    }

    function resize() {
        dpr = Math.min(devicePixelRatio, 2);
        W = canvas.clientWidth;
        H = canvas.clientHeight;
        for (const c of [canvas, card]) {
            c.width = Math.round(W * dpr);
            c.height = Math.round(H * dpr);
        }
        layout = measure();
    }

    function draw(now: number) {
        if (!layout) return;
        const exposure = still ? 1 : easeOut(clamp((now - exposedAt) / 1800));
        const z = easeInOut(p);
        const { stem, size, lines } = layout;
        const kMax = (Math.hypot(W, H) * 1.15) / stem.w;
        const k = Math.exp(Math.log(kMax) * z);

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = "#08080a";
        ctx.fillRect(0, 0, W, H);
        if (photo.complete && photo.naturalWidth) {
            const cover = Math.max(W / photo.naturalWidth, H / photo.naturalHeight);
            const s = cover * lerp(1.22, 1.02, z) * lerp(1.06, 1, exposure);
            const w = photo.naturalWidth * s, h = photo.naturalHeight * s;
            const nameY = lines.reduce((sum, l) => sum + l.y, 0) / lines.length;
            const atRest = clamp(nameY - (lines.length > 1 ? 0.3 : 0.4) * h, H - h, 0);
            ctx.globalAlpha = exposure;
            ctx.drawImage(photo, (W - w) / 2, lerp(atRest, (H - h) / 2, z), w, h);
            ctx.globalAlpha = 1;
        }
        if (z < 0.999) {
            cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            cctx.globalCompositeOperation = "source-over";
            cctx.clearRect(0, 0, W, H);
            cctx.fillStyle = "#08080a";
            cctx.fillRect(0, 0, W, H);
            cctx.globalCompositeOperation = "destination-out";
            cctx.translate(lerp(stem.x, W / 2, z), lerp(stem.y, H / 2, z));
            cctx.scale(k, k);
            cctx.translate(-stem.x, -stem.y);
            fill(cctx, lines, size);
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.drawImage(card, 0, 0);
        }
        meta.style.opacity = String(1 - seg(p, 0, 0.1));
        drawOpening(r);
    }

    /** The page under the gate opens out of the middle through a soft hole, as the picture blurs and falls back. */
    function drawOpening(t: number) {
        const e = easeInOut(t);
        // The picture starts to fall back at once; the hole takes its time to open.
        const back = easeOut(t);
        const diag = Math.hypot(W, H);
        const soft = diag * 0.22;
        const hole = lerp(-soft, diag * 0.62, e);
        const mask = t > 0 ? `radial-gradient(circle at 50% 52%, transparent ${hole}px, #000 ${hole + soft}px)` : "";
        el.style.maskImage = mask;
        el.style.webkitMaskImage = mask;
        canvas.style.filter = t > 0 ? `blur(${back * 22}px) brightness(${1 - back * 0.35})` : "";
        canvas.style.scale = String(1 - back * 0.06);
    }

    function tick(now: number) {
        frame = 0;
        if (phase === "fall") {
            // Let go partway and it settles whichever way you were closer to.
            if (now - idle > 260 && target > 0 && target < 1) target = target < 0.3 ? 0 : 1;
            p += (target - p) * 0.12;
            if (Math.abs(target - p) < 0.001) p = target;
            // The tail of the fall is barely visible, so the opening starts as the letter fills
            // the screen and the fall finishes underneath it.
            if (target === 1 && p > 0.85) {
                phase = "reveal";
                phaseAt = now;
                el.style.pointerEvents = "none";
                onEnter();
            }
        }
        if (phase === "reveal") {
            p += (1 - p) * 0.12;
            r = still ? 1 : clamp((now - phaseAt) / REVEAL_MS);
            if (r === 1) {
                phase = "open";
                el.hidden = true;
                return;
            }
        }
        if (phase === "unreveal") {
            r = still ? 0 : 1 - clamp((now - phaseAt) / UNREVEAL_MS);
            if (r === 0) {
                phase = "fall";
                target = 0;
                idle = now;
            }
        }
        draw(now);
        const moving = phase !== "fall" || p !== target || (target > 0 && target < 1) || now - exposedAt < 1900;
        if (moving) frame = requestAnimationFrame(tick);
    }
    const wake = () => {
        if (!frame) frame = requestAnimationFrame(tick);
    };
    function push(by: number) {
        if (phase !== "fall") return;
        idle = performance.now();
        target = still ? (by > 0 ? 1 : 0) : clamp(target + by);
        if (still) p = target;
        wake();
    }
    const through = () => push(1);

    el.addEventListener("wheel", (e) => push(e.deltaY / (innerHeight * 1.6)), { passive: true });
    let touchY: number | null = null;
    el.addEventListener("touchstart", (e) => (touchY = e.touches[0].clientY), { passive: true });
    el.addEventListener("touchmove", (e) => {
        if (touchY === null) return;
        push((touchY - e.touches[0].clientY) / (innerHeight * 0.9));
        touchY = e.touches[0].clientY;
    }, { passive: true });
    el.addEventListener("touchend", () => (touchY = null));
    addEventListener("keydown", (e) => {
        if (phase === "fall" && ["ArrowDown", "PageDown", " ", "Enter"].includes(e.key)) {
            e.preventDefault();
            through();
        }
    });
    el.querySelector("[data-gate-cue]")!.addEventListener("click", through);

    const start = () => {
        resize();
        exposedAt = performance.now() + 150;
        el.classList.add("is-ready");
        wake();
    };
    photo.decode().catch(() => {}).then(start);
    addEventListener("resize", () => {
        if (!layout) return;
        resize();
        draw(performance.now());
    });

    return {
        get open() {
            return phase === "open" || phase === "reveal";
        },
        close() {
            if (phase !== "open") return;
            phase = "unreveal";
            phaseAt = performance.now();
            p = 1;
            target = 1;
            el.hidden = false;
            el.style.pointerEvents = "";
            wake();
        },
    };
}
