import { motionEnabled, onMotionChange } from "./motion";

/**
 * The page's backdrop: a sparse scatter of code punctuation in the empty parts of the
 * screens that allow it. Now and then a glyph turns into its twin, `(` into `)`, and
 * scrolling sets off small clusters of sparkle. It thins to nothing before it reaches
 * any text or picture, so it is noticed second.
 */

/** Look-alike twins; each spot holds one pair and shows one side at a time. */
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
const SPARK = "255, 179, 139";

/** What the field keeps clear of: anything that carries words or a picture, and the footer. */
const CONTENT =
    "main :is(h1, h2, h3, p, li, a, hr, nav, img, video, pre, button, .n-pill, .n-phones, .n-window, .n-gear-canvas, [data-field-block]):not(.n-product-ghost), .site-footer";

/** An integer hash of a spot and a salt, to [0, 1). */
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
/** Soft masses a few hundred pixels across, so the glyphs gather in loose drifts. */
const mass = (cx: number, cy: number) =>
    smooth(0.4, 0.7, noise(cx * 0.1, cy * 0.1) * 0.7 + noise(cx * 0.24 + 40, cy * 0.24) * 0.3);

/** A spot's twin flips every 12 to 30 seconds: out over 140ms, then the twin in over 220ms. */
const FADE_OUT = 0.14, FADE_IN = 0.22;

/** A sparkle is anchored to a spot and replaces its glyph while it lasts. */
interface Spark {
    cx: number;
    cy: number;
    born: number;
}
const SPARK_LIFE = 0.9;
/** Up in 90ms, then a quick exponential fall. */
const envelope = (age: number) => (age < 0 ? 0 : age < 0.09 ? 1 - (1 - age / 0.09) ** 2 : Math.exp(-(age - 0.09) / 0.2));

interface Spot {
    cx: number;
    cy: number;
    x: number;
    y: number;
    clear: number;
}

export function initField(canvas: HTMLCanvasElement) {
    const g = canvas.getContext("2d")!;
    const content = [...document.querySelectorAll<HTMLElement>(CONTENT)];
    // Each section sets how strongly the field may show while it fills the screen.
    const sections = [...document.querySelectorAll<HTMLElement>("main [data-field]")];

    let animate = motionEnabled();
    let dpr = 1, W = 0, H = 0, cell = 60, sizes = [11, 13, 16];
    function size() {
        dpr = Math.min(devicePixelRatio, 3);
        W = canvas.clientWidth;
        H = canvas.clientHeight;
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
        const phone = W < 760;
        cell = phone ? 52 : 60;
        sizes = phone ? [10, 12, 14] : [11, 13, 16];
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

    let time = 0;
    const sparks: Spark[] = [];
    // Content boxes are measured again only when the page has moved.
    let boxes: DOMRect[] = [], measuredAt = NaN, strength = 0;
    function measure() {
        measuredAt = scrollY;
        strength = level();
        boxes = [];
        if (strength < 0.01) return;
        for (const el of content) {
            const r = el.getBoundingClientRect();
            if ((r.width || r.height) && r.bottom > -160 && r.top < H + 160) boxes.push(r);
        }
    }

    /** 0 within 32px of content or the screen's edge, rising to 1 by 140px from content. */
    function clearance(x: number, y: number) {
        const edge = smooth(8, 48, Math.min(x, y, W - x, H - y));
        if (edge <= 0) return 0;
        let d = Infinity;
        for (const r of boxes) {
            const dx = Math.max(r.left - x, 0, x - r.right), dy = Math.max(r.top - y, 0, y - r.bottom);
            d = Math.min(d, Math.hypot(dx, dy));
            if (d < 32) return 0;
        }
        return edge * smooth(32, 140, d);
    }

    /** Paints one frame and returns the spots a sparkle may land on. */
    function draw() {
        if (scrollY !== measuredAt) measure();
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, W, H);
        if (strength < 0.01) return [];

        // The field moves a little with the page so it sits behind it. The whole-pixel part is
        // drawn; the rest moves the canvas, so the glyphs slide rather than tick.
        const shift = animate ? -scrollY * 0.08 : 0;
        const whole = Math.floor(shift * dpr) / dpr;
        canvas.style.transform = `translate3d(0, ${(shift - whole).toFixed(3)}px, 0)`;
        const r0 = Math.floor(-whole / cell) - 1, rows = Math.ceil(H / cell) + 2, cols = Math.ceil(W / cell) + 1;

        const lit = new Map<string, number>();
        for (const s of sparks) {
            const key = `${s.cx},${s.cy}`;
            lit.set(key, Math.max(lit.get(key) ?? 0, envelope(time - s.born)));
        }

        g.textAlign = "center";
        g.textBaseline = "middle";
        const spots: Spot[] = [];
        for (let j = 0; j < rows; j++) {
            for (let cx = 0; cx < cols; cx++) {
                const cy = r0 + j;
                const m = mass(cx, cy);
                if (m <= 0 || hash(cx, cy, 2) > 0.8 * m) continue;
                // One glyph per cell, placed loosely inside it so no lattice shows.
                const x = (cx + 0.5 + (hash(cx, cy, 7) - 0.5) * 0.5) * cell;
                const y = (cy + 0.5 + (hash(cx, cy, 8) - 0.5) * 0.5) * cell + whole;
                const clear = clearance(x, y);
                if (clear <= 0) continue;
                spots.push({ cx, cy, x, y, clear });
                const pair = PAIRS[Math.floor(hash(cx, cy, 3) * PAIRS.length)];
                const period = 12 + 18 * hash(cx, cy, 5);
                const phase = (animate ? time : 0) / period + hash(cx, cy, 6);
                const t = (phase - Math.floor(phase)) * period;
                const flip = animate ? smooth(0, FADE_IN, t) * (1 - smooth(period - FADE_OUT, period, t)) : 1;
                const alpha =
                    (0.1 + 0.06 * hash(cx, cy, 4)) * (0.6 + 0.4 * m) * clear * strength * flip * (1 - (lit.get(`${cx},${cy}`) ?? 0));
                if (alpha < 0.004) continue;
                g.font = `500 ${sizes[Math.floor(hash(cx, cy, 9) * 3)]}px ui-monospace, "SF Mono", Menlo, monospace`;
                g.fillStyle = `rgba(${INK}, ${alpha.toFixed(3)})`;
                g.fillText(pair[Math.floor(phase) % 2], x, y);
            }
        }

        // Sparkles: a small cross that grows and turns into a four-pointed star as it fades.
        g.lineCap = "round";
        g.shadowColor = `rgba(${SPARK}, 0.6)`;
        g.shadowBlur = 8;
        for (const s of sparks) {
            const age = time - s.born, env = envelope(age);
            if (env <= 0.01) continue;
            const x = (s.cx + 0.5 + (hash(s.cx, s.cy, 7) - 0.5) * 0.5) * cell;
            const y = (s.cy + 0.5 + (hash(s.cx, s.cy, 8) - 0.5) * 0.5) * cell + whole;
            const peak = (0.2 + 0.35 * strength) * clearance(x, y);
            const arm = 4 * (1 + 0.6 * Math.min(1, age / 0.3));
            const diagonal = smooth(0.03, 0.11, age) * (1 - smooth(0.11, 0.3, age));
            g.strokeStyle = `rgba(${SPARK}, ${(peak * env).toFixed(3)})`;
            g.lineWidth = 1.2;
            g.beginPath();
            g.moveTo(x - arm, y);
            g.lineTo(x + arm, y);
            g.moveTo(x, y - arm);
            g.lineTo(x, y + arm);
            g.stroke();
            if (diagonal > 0.01) {
                const d = arm * 0.45;
                g.strokeStyle = `rgba(${SPARK}, ${(peak * env * diagonal).toFixed(3)})`;
                g.lineWidth = 1;
                g.beginPath();
                g.moveTo(x - d, y - d);
                g.lineTo(x + d, y + d);
                g.moveTo(x - d, y + d);
                g.lineTo(x + d, y - d);
                g.stroke();
            }
        }
        g.shadowBlur = 0;
        return spots.filter((s) => s.clear > 0.9 && s.x > 24 && s.x < W - 24 && s.y > 24 && s.y < H - 24);
    }

    /** Three sparkles close together, a beat apart. */
    function cluster(spots: Spot[]) {
        if (!spots.length || strength < 0.3) return;
        const first = spots[Math.floor(Math.random() * spots.length)];
        const near = spots.filter((s) => s !== first && Math.abs(s.cx - first.cx) <= 3 && Math.abs(s.cy - first.cy) <= 3);
        sparks.push({ cx: first.cx, cy: first.cy, born: time });
        [0.07, 0.17].forEach((delay) => {
            const s = near.splice(Math.floor(Math.random() * near.length), 1)[0];
            if (s) sparks.push({ cx: s.cx, cy: s.cy, born: time + delay });
        });
    }

    // Scrolling sets sparkles off at once and then about every 400px; at rest, rarely.
    let frameId = 0, last = 0, lastScroll = scrollY, travelled = 0, still = 1, lastCluster = -1;
    function frame(now: number) {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        time += dt;
        const moved = Math.abs(scrollY - lastScroll);
        lastScroll = scrollY;
        for (let k = sparks.length - 1; k >= 0; k--) if (time - sparks[k].born > SPARK_LIFE) sparks.splice(k, 1);
        const spots = draw();
        if (moved > 0) {
            travelled += moved;
            if ((still > 0.3 || travelled > 400) && time - lastCluster > 0.35) {
                cluster(spots);
                travelled = 0;
                lastCluster = time;
            }
            still = 0;
        } else {
            still += dt;
            if (Math.random() < 0.12 * dt) cluster(spots);
        }
        frameId = requestAnimationFrame(frame);
    }

    function start() {
        cancelAnimationFrame(frameId);
        sparks.length = 0;
        measuredAt = NaN;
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
        measuredAt = NaN;
        if (!animate) requestAnimationFrame(() => draw());
    });
    document.addEventListener("visibilitychange", start);
    onMotionChange(() => {
        animate = motionEnabled();
        start();
    }, new AbortController().signal);
    document.fonts.ready.then(start);
}
