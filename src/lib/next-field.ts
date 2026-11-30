import { motionEnabled, onMotionChange } from "./motion";

/**
 * The page's backdrop: a sparse constellation of code punctuation in the empty parts
 * of each screen. Each glyph flips now and then to its twin, `(` to `)`, `/` to `\`.
 * The whole field glides slowly, and a few glyphs glint, more often while you scroll.
 * It thins to nothing before it reaches any text or picture, so it is noticed second.
 */

/** Look-alike twins; each cell holds one pair and shows one side at a time. */
const PAIRS = [
    ["(", ")"],
    ["[", "]"],
    ["{", "}"],
    ["<", ">"],
    ["/", "\\"],
    [":", ";"],
    ["~", "^"],
    ["=", "-"],
    ["'", '"'],
];
const INK = "246, 237, 234";
const GLINT = "249, 222, 209";

/** What the field keeps clear of: anything that carries words or a picture. */
const CONTENT =
    "main :is(h1, h2, h3, p, li, a, hr, img, video, pre, button, .n-pill, .n-phones, .n-window, .n-gear-canvas, [data-field-block]):not(.n-product-ghost)";

/** An integer hash of a cell and a salt, to [0, 1). */
function hash(x: number, y: number, salt: number) {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(salt, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const smooth = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};
function noise(x: number, y: number) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy, 1), b = hash(ix + 1, iy, 1), c = hash(ix, iy + 1, 1), d = hash(ix + 1, iy + 1, 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** Soft masses a few hundred pixels across, fixed to the field so they glide with it. */
const mass = (cx: number, cy: number) =>
    smooth(0.45, 0.72, noise(cx * 0.055, cy * 0.055) * 0.7 + noise(cx * 0.13 + 40, cy * 0.13) * 0.3);

interface Glint {
    cx: number;
    cy: number;
    born: number;
}

export function initField(canvas: HTMLCanvasElement) {
    const g = canvas.getContext("2d")!;
    const content = [...document.querySelectorAll<HTMLElement>(CONTENT)];
    // Each section sets how strongly the field may show while it fills the screen.
    const sections = [...document.querySelectorAll<HTMLElement>("main [data-field]")];

    let animate = motionEnabled();
    let dpr = 1, W = 0, H = 0, cell = 32, font = 13;
    function size() {
        dpr = Math.min(devicePixelRatio, 3);
        W = canvas.clientWidth;
        H = canvas.clientHeight;
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
        const phone = W < 760;
        cell = phone ? 26 : 32;
        font = phone ? 12 : 13;
    }
    size();

    /** The field's strength right now: each section's ceiling, weighted by how much of the screen it fills. */
    function level() {
        let sum = 0;
        for (const el of sections) {
            const r = el.getBoundingClientRect();
            const seen = Math.max(0, Math.min(r.bottom, H) - Math.max(r.top, 0)) / H;
            if (seen > 0) sum += seen * Number(el.dataset.field);
        }
        return Math.min(1, sum);
    }

    let glideX = 0, glideY = 0, time = 0, excite = 0, lastScroll = scrollY;
    const glints: Glint[] = [];

    /** Paints one frame and returns the cells a glint may land on. */
    function draw() {
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, W, H);
        const strength = level();
        if (strength < 0.01) return [];
        const boxes: DOMRect[] = [];
        for (const el of content) {
            const r = el.getBoundingClientRect();
            if (r.width && r.height && r.bottom > -160 && r.top < H + 160) boxes.push(r);
        }
        // Clear of content by 32px, fading in over the next 96px.
        const clearance = (x: number, y: number) => {
            let d = Infinity;
            for (const r of boxes) {
                const dx = Math.max(r.left - x, 0, x - r.right), dy = Math.max(r.top - y, 0, y - r.bottom);
                d = Math.min(d, Math.hypot(dx, dy));
                if (d < 32) return 0;
            }
            return smooth(32, 128, d);
        };

        // The field glides; it also moves a little with the page, so it sits behind it.
        const ox = animate ? glideX : 0;
        const oy = animate ? glideY - scrollY * 0.12 : 0;
        const c0 = Math.floor(-ox / cell) - 1, r0 = Math.floor(-oy / cell) - 1;
        const cols = Math.ceil(W / cell) + 2, rows = Math.ceil(H / cell) + 2;
        g.font = `500 ${font}px ui-monospace, "SF Mono", Menlo, monospace`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        const candidates: { cx: number; cy: number }[] = [];
        for (let j = 0; j < rows; j++) {
            for (let i = 0; i < cols; i++) {
                const cx = c0 + i, cy = r0 + j;
                const m = mass(cx, cy);
                if (m <= 0 || hash(cx, cy, 2) > 0.7 * m) continue;
                const x = cx * cell + ox + cell / 2, y = cy * cell + oy + cell / 2;
                const clear = clearance(x, y);
                if (clear <= 0) continue;
                const pair = PAIRS[Math.floor(hash(cx, cy, 3) * PAIRS.length)];
                const alpha = (0.07 + 0.13 * hash(cx, cy, 4)) * (0.55 + 0.45 * m) * clear * strength;
                // Flip to the twin every 0.9 to 2.4 seconds, crossfading over 140ms.
                const period = 0.9 + 1.5 * hash(cx, cy, 5);
                const phase = time / period + hash(cx, cy, 6);
                const side = Math.floor(phase) % 2;
                const fade = smooth(period - 0.14, period, (phase - Math.floor(phase)) * period);
                g.fillStyle = `rgba(${INK}, ${(alpha * (1 - fade)).toFixed(3)})`;
                g.fillText(pair[side], x, y);
                if (fade > 0) {
                    g.fillStyle = `rgba(${INK}, ${(alpha * fade).toFixed(3)})`;
                    g.fillText(pair[1 - side], x, y);
                }
                if (m > 0.35 && clear > 0.5) candidates.push({ cx, cy });
            }
        }

        // Glints: up fast to a cross, a held star, then a slow fade back to the glyph.
        g.shadowColor = `rgba(${GLINT}, 0.35)`;
        g.shadowBlur = 14;
        for (const glint of glints) {
            const age = time - glint.born;
            const x = glint.cx * cell + ox + cell / 2, y = glint.cy * cell + oy + cell / 2;
            const env = age < 0.12 ? 1 - (1 - age / 0.12) ** 2 : age < 0.2 ? 1 : Math.exp(-(age - 0.2) / 0.27);
            const glyph = age >= 0.12 && age < 0.2 ? "*" : "+";
            g.fillStyle = `rgba(${GLINT}, ${(0.8 * env * clearance(x, y) * Math.min(1, strength / 0.3)).toFixed(3)})`;
            g.fillText(glyph, x, y);
        }
        g.shadowBlur = 0;
        return candidates;
    }

    let frameId = 0, last = 0;
    function frame(now: number) {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        time += dt;
        glideX -= 9 * dt;
        glideY -= 5 * dt;
        // Scrolling stirs the field: glints come faster, then settle over about a second.
        const speed = Math.abs(scrollY - lastScroll) / Math.max(dt, 1e-3);
        lastScroll = scrollY;
        excite = Math.max(excite * Math.exp(-dt / 1.2), Math.min(1, speed / 1500));
        for (let k = glints.length - 1; k >= 0; k--) if (time - glints[k].born > 1.2) glints.splice(k, 1);
        const candidates = draw();
        if (candidates.length && Math.random() < (0.6 + 2.4 * excite) * dt) {
            glints.push({ ...candidates[Math.floor(Math.random() * candidates.length)], born: time });
        }
        frameId = requestAnimationFrame(frame);
    }

    function start() {
        cancelAnimationFrame(frameId);
        glints.length = 0;
        if (animate && !document.hidden) {
            last = performance.now();
            frameId = requestAnimationFrame(frame);
        } else {
            // Still: one frame, redrawn only when the page moves under it.
            requestAnimationFrame(() => draw());
        }
    }
    addEventListener(
        "scroll",
        () => {
            if (!animate) requestAnimationFrame(() => draw());
        },
        { passive: true },
    );
    addEventListener("resize", () => {
        size();
        if (!animate) requestAnimationFrame(() => draw());
    });
    document.addEventListener("visibilitychange", start);
    onMotionChange(() => {
        animate = motionEnabled();
        start();
    }, new AbortController().signal);
    document.fonts.ready.then(start);
}
