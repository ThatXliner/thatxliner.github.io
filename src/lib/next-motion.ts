import { motionEnabled } from "./motion";
import { nameOutline } from "../data/name-outline";
import { ICONS } from "./stop-icons";

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Scroll position through a tall section whose child is sticky: 0 at pin, 1 at release. */
function pinProgress(el: HTMLElement) {
    const r = el.getBoundingClientRect();
    const travel = r.height - innerHeight;
    return travel > 0 ? clamp(-r.top / travel) : r.top < 0 ? 1 : 0;
}

type Scene = { el: HTMLElement; update: () => void };

/* ------------------------------------------------------------------ hero */

interface NameLayout {
    /** Each line's outline, its left edge and its vertical centre, in CSS px at rest. */
    lines: { path: Path2D; x: number; y: number }[];
    size: number;
    stem: { x: number; y: number; w: number };
}

type LineKey = keyof typeof nameOutline.lines;
const outlines = Object.fromEntries(
    Object.entries(nameOutline.lines).map(([key, line]) => [key, { path: new Path2D(line.d), width: line.width }]),
) as Record<LineKey, { path: Path2D; width: number }>;

function heroScene(section: HTMLElement): Scene {
    const canvas = section.querySelector<HTMLCanvasElement>("[data-hero-canvas]")!;
    const ctx = canvas.getContext("2d")!;
    const card = document.createElement("canvas");
    const cctx = card.getContext("2d")!;
    const meta = section.querySelector<HTMLElement>("[data-hero-meta]")!;
    const intro = section.querySelector<HTMLElement>("[data-hero-intro]")!;
    const caption = section.querySelector<HTMLElement>("[data-hero-caption]")!;
    const shade = section.querySelector<HTMLElement>("[data-hero-shade]")!;
    const animate = motionEnabled();

    const photo = new Image();
    photo.decoding = "async";
    photo.src = innerWidth * devicePixelRatio > 1600 ? canvas.dataset.srcLarge! : canvas.dataset.src!;

    let W = 0, H = 0, dpr = 1, layout: NameLayout | null = null, exposedAt = 0, ready = false;

    // Outlines are in em units with the baseline at 0; place each line by its cap-height centre.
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

    function draw(p: number, now: number) {
        if (!layout) return;
        const exposure = animate ? easeOut(clamp((now - exposedAt) / 1800)) : 1;
        const z = animate ? easeInOut(seg(p, 0.02, 0.6)) : 0;
        const { stem, size, lines } = layout;
        // Scale at which the stem alone covers the screen once it is centred.
        const kMax = (Math.hypot(W, H) * 1.15) / stem.w;
        const k = Math.exp(Math.log(kMax) * z);

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = "#08080a";
        ctx.fillRect(0, 0, W, H);
        if (photo.complete && photo.naturalWidth) {
            const cover = Math.max(W / photo.naturalWidth, H / photo.naturalHeight);
            const s = cover * lerp(1.22, 1.02, z) * lerp(1.06, 1, exposure);
            const w = photo.naturalWidth * s, h = photo.naturalHeight * s;
            // At rest, the brightest band of sky sits behind the letters; it settles to centre as we fall in.
            const nameY = lines.reduce((sum, l) => sum + l.y, 0) / lines.length;
            const atRest = clamp(nameY - (lines.length > 1 ? 0.3 : 0.4) * h, H - h, 0);
            ctx.globalAlpha = exposure;
            ctx.drawImage(photo, (W - w) / 2, lerp(atRest, (H - h) / 2, z), w, h);
            ctx.globalAlpha = 1;
        }
        if (z >= 0.999) return;

        // The card: black, with the name punched out. It drifts so the stem ends up centred.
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

    let lastP = -1;
    function update() {
        if (!ready) return;
        const p = animate ? pinProgress(section) : 0;
        const now = performance.now();
        const settling = now - exposedAt < 1900;
        if (p !== lastP || settling) draw(p, now);
        lastP = p;
        if (settling) requestAnimationFrame(update);

        meta.style.opacity = String(1 - seg(p, 0, 0.08));
        meta.style.visibility = p >= 0.08 ? "hidden" : "";
        const t = seg(p, 0.62, 0.82);
        intro.style.setProperty("--t", String(easeOut(t)));
        intro.classList.toggle("on", t > 0);
        caption.style.opacity = String(seg(p, 0.7, 0.86) * (1 - seg(p, 0.9, 1)));
        // The photograph fades to the dark page as the pin ends.
        canvas.style.opacity = String(1 - seg(p, 0.88, 1));
        shade.style.opacity = String(seg(p, 0.55, 0.8) * (1 - seg(p, 0.9, 1)));
    }

    const start = () => {
        resize();
        ready = true;
        exposedAt = performance.now() + 150;
        section.classList.add("is-ready");
        update();
    };
    photo.decode().catch(() => {}).then(start);
    addEventListener("resize", () => {
        if (!ready) return;
        resize();
        lastP = -1;
        update();
    });
    if (!animate) section.classList.add("is-still");
    // The cue falls through the name for you, stopping where the hello has fully risen.
    section.querySelector<HTMLAnchorElement>("[data-hero-cue]")?.addEventListener("click", (e) => {
        if (!animate) return;
        e.preventDefault();
        const top = section.getBoundingClientRect().top + scrollY;
        scrollTo({ top: top + (section.offsetHeight - innerHeight) * 0.84, behavior: "smooth" });
    });
    return { el: section, update };
}

/* ------------------------------------------------------------- statement */

function statementScene(section: HTMLElement): Scene {
    const words = [...section.querySelectorAll<HTMLElement>(".w")];
    // Each run knows where its words start and end in the whole statement, counted in
    // beats of the scroll. A written-in phrase takes several beats, so it finishes
    // tracing before the next word lights.
    const WRITE_BEATS = 8;
    const beat: number[] = [];
    let at = 0;
    const runs = [...section.querySelectorAll<HTMLElement>(".run")].map((el) => {
        const n = el.querySelectorAll(".w").length;
        const writes = el.querySelector(".written") !== null;
        for (let k = 0; k < n; k++) beat.push(at + (writes ? (k * WRITE_BEATS) / n : k));
        const run = { el, at, end: at + (writes ? WRITE_BEATS : n) - 1, writes };
        at = run.end + 1;
        return run;
    });
    const beats = at;
    return {
        el: section,
        update() {
            const p = motionEnabled() ? seg(pinProgress(section), 0.04, 0.86) : 1;
            const head = p * (beats + 3);
            words.forEach((w, i) => w.style.setProperty("--on", (clamp(head - beat[i], 0, 3) / 3).toFixed(3)));
            for (const r of runs) {
                r.el.classList.toggle("reached", head > r.at + 0.5);
                const draw = clamp((head - r.at - 0.5) / (r.end - r.at));
                if (r.writes) {
                    r.el.style.setProperty("--draw", draw.toFixed(3));
                    // A warm glow while the pen is moving, settling once the phrase is written.
                    r.el.style.setProperty("--glow", Math.sin(Math.PI * draw).toFixed(3));
                }
                r.el.classList.toggle("read", r.writes ? draw >= 1 : head > r.end + 2.5);
                r.el.style.setProperty("--lit", clamp((head - r.at) / (r.end - r.at + 3)).toFixed(3));
            }
        },
    };
}

/* --------------------------------------------------------------- product */

function productScene(section: HTMLElement): Scene {
    const ghost = section.querySelector<HTMLElement>("[data-product-ghost]")!;
    const stage = section.querySelector<HTMLElement>("[data-product-stage]")!;
    const flip = section.classList.contains("n-product-flip") ? -1 : 1;
    const copy = section.querySelector<HTMLElement>("[data-product-copy]")!;
    const depth = [...section.querySelectorAll<HTMLElement>("[data-depth]")];
    return {
        el: section,
        update() {
            const r = section.getBoundingClientRect();
            // Enter: from when the section's top reaches the bottom of the screen until it pins.
            const enter = motionEnabled() ? clamp(1 - r.top / innerHeight) : 1;
            const p = motionEnabled() ? pinProgress(section) : 0.5;
            const open = easeOut(seg(enter, 0.15, 1));
            stage.style.setProperty("--zoom", String(lerp(0.92, 1, open)));
            stage.style.setProperty("--shown", String(open));
            ghost.style.transform = `translate3d(${flip * lerp(14, -10, clamp(enter * 0.5 + p * 0.5))}vw,0,0)`;
            depth.forEach((d) => {
                const n = Number(d.dataset.depth);
                d.style.transform = `translate3d(0,${lerp(14 + n * 10, -6 - n * 6, clamp(enter * 0.55 + p * 0.45))}%,0)`;
            });
            copy.classList.toggle("on", enter > 0.85);
        },
    };
}

/* ---------------------------------------------------------- photographs */

function photoScene(section: HTMLElement): Scene {
    const track = section.querySelector<HTMLElement>("[data-track]")!;
    const frames = [...section.querySelectorAll<HTMLElement>("[data-frame]")];
    const imgs = frames.map((f) => f.querySelector<HTMLElement>("img")!);
    const index = section.querySelector<HTMLElement>("[data-photo-index]")!;
    let distance = 0;
    const size = () => {
        if (!motionEnabled()) {
            section.style.height = "";
            return;
        }
        distance = track.scrollWidth - innerWidth;
        section.style.height = `${distance / 1.5 + innerHeight}px`;
    };
    size();
    addEventListener("resize", size);
    addEventListener("load", size);
    let shown = "";
    return {
        el: section,
        update() {
            if (!motionEnabled()) return;
            const p = pinProgress(section);
            track.style.transform = `translate3d(${-p * distance}px,0,0)`;
            let nearest = 0, best = Infinity;
            frames.forEach((f, i) => {
                const r = f.getBoundingClientRect();
                const centre = (r.left + r.width / 2) / innerWidth - 0.5;
                imgs[i].style.transform = `translate3d(${clamp(-centre, -1, 1) * 7}%,0,0) scale(1.16)`;
                if (Math.abs(centre) < best) (best = Math.abs(centre)), (nearest = i);
            });
            const label = String(nearest + 1).padStart(2, "0");
            if (label !== shown) index.textContent = shown = label;
        },
    };
}

/* ------------------------------------------------------------------ path */

/** Each badge is drawn twice, the way the /room rug draws it: stitched at rest, sewn solid once reached. */
function drawBadges() {
    document.querySelectorAll<HTMLCanvasElement>("[data-badge]").forEach((canvas) => {
        const size = canvas.clientWidth || 84;
        const dpr = Math.min(devicePixelRatio, 2);
        canvas.width = canvas.height = size * dpr;
        const g = canvas.getContext("2d")!;
        const lit = canvas.dataset.tone === "lit";
        const R = size * 0.42;
        g.scale(dpr, dpr);
        g.translate(size / 2, size / 2);
        g.beginPath();
        g.arc(0, 0, R, 0, Math.PI * 2);
        g.fillStyle = lit ? "#2a211b" : "#141417";
        g.fill();
        g.lineWidth = lit ? 2 : 1.5;
        g.strokeStyle = lit ? "#ffb28a" : "#5a5a61";
        g.setLineDash(lit ? [] : [3.5, 3]);
        g.stroke();
        g.setLineDash(lit ? [] : [2.5, 2.5]);
        g.lineWidth = lit ? 2 : 1.6;
        g.lineCap = g.lineJoin = "round";
        (ICONS[canvas.dataset.badge!] ?? ICONS.flag)(g, R * 1.15);
    });
}

function pathScene(section: HTMLElement): Scene {
    const list = section.querySelector<HTMLElement>("[data-stops]")!;
    const rest = section.querySelector<SVGPathElement>("[data-thread-rest]")!;
    const thread = section.querySelector<SVGPathElement>("[data-thread]")!;
    const reveal = section.querySelector<SVGPathElement>("[data-thread-reveal]")!;
    const stops = [...section.querySelectorAll<HTMLElement>("[data-stop]")];
    drawBadges();

    // Where along the thread each badge sits, and how far down the list the reading line must be
    // to reach it. A row's second badge is reached halfway to the next row, so the thread sweeps
    // across the row and then bends round.
    let marks: { at: number; length: number }[] = [];
    let total = 0;
    const layout = () => {
        const box = list.getBoundingClientRect();
        const points = stops.map((stop) => {
            const r = stop.querySelector(".n-badge")!.getBoundingClientRect();
            return { x: r.left + r.width / 2 - box.left, y: r.top + r.height / 2 - box.top };
        });
        const oneColumn = points.every((p) => Math.abs(p.x - points[0].x) < 1);
        const width = document.documentElement.clientWidth;

        // Each leg between badges, as a shape the pen roughly follows: straight along a row (or
        // down a single column), or a half-ellipse swinging out past the badges between rows.
        const legs = points.slice(1).map((p, i) => {
            const q = points[i];
            if (oneColumn || Math.abs(p.y - q.y) < 1) return { bend: false, at: (u: number) => ({ x: lerp(q.x, p.x, u), y: lerp(q.y, p.y, u) }) };
            const side = p.x > box.width / 2 ? 1 : -1;
            const room = side > 0 ? width - box.left - p.x : box.left + p.x;
            const rx = Math.min(64 * (0.8 + 0.45 * ((i * 0.618) % 1)), room - 16);
            const [cy, ry] = [(p.y + q.y) / 2, (p.y - q.y) / 2];
            return { bend: true, at: (u: number) => ({ x: q.x + side * rx * Math.cos(Math.PI * (u - 0.5)), y: cy + ry * Math.sin(Math.PI * (u - 0.5)) }) };
        });

        // The pen wanders off each shape and back: a few slow waves, sideways to the line,
        // fading out at the badges so it always lands on them. Seeded by the leg, so it holds still.
        const ink: { x: number; y: number }[] = [points[0]];
        const badgeAt = [0];
        legs.forEach((leg, i) => {
            const amp = leg.bend ? 12 : 4.5;
            const n = leg.bend ? 28 : 18;
            for (let k = 1; k <= n; k++) {
                const u = k / n;
                const here = leg.at(u);
                const ahead = leg.at(Math.min(1, u + 0.01));
                const behind = leg.at(Math.max(0, u - 0.01));
                const [tx, ty] = [ahead.x - behind.x, ahead.y - behind.y];
                const t = Math.hypot(tx, ty) || 1;
                const drift = amp * Math.sin(Math.PI * u) * (Math.sin(u * 5.1 + i * 2.3) * 0.7 + Math.sin(u * 13.7 + i * 0.9) * 0.3);
                ink.push({ x: here.x - (ty / t) * drift, y: here.y + (tx / t) * drift });
            }
            badgeAt.push(ink.length - 1);
        });

        // A smooth stroke through the wandering points (Catmull-Rom as cubic Béziers).
        const pt = (i: number) => ink[Math.max(0, Math.min(ink.length - 1, i))];
        const curves = ink.slice(1).map((p1, j) => {
            const [p0, p2, p3] = [pt(j - 1), pt(j + 2), ink[j]];
            const c1 = { x: p3.x + (p1.x - p0.x) / 6, y: p3.y + (p1.y - p0.y) / 6 };
            const c2 = { x: p1.x - (p2.x - p3.x) / 6, y: p1.y - (p2.y - p3.y) / 6 };
            return `C${c1.x.toFixed(1)} ${c1.y.toFixed(1)} ${c2.x.toFixed(1)} ${c2.y.toFixed(1)} ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
        });
        const start = `M${ink[0].x} ${ink[0].y}`;
        const lengths = badgeAt.map((n) => {
            rest.setAttribute("d", start + curves.slice(0, n).join(""));
            return rest.getTotalLength();
        });
        total = lengths.at(-1)!;
        const line = start + curves.join("");
        reveal.setAttribute("d", line);

        // The ink: the line given a pen's width, pressing harder on the straights, thinning where
        // the hand moves fast through a bend, with a slight wobble at the edge.
        const bendAt = (len: number) => {
            const leg = lengths.findIndex((l) => l >= len) - 1;
            if (leg < 0 || !legs[leg].bend) return 0;
            return Math.sin(Math.PI * clamp((len - lengths[leg]) / (lengths[leg + 1] - lengths[leg])));
        };
        const left: string[] = [];
        const right: string[] = [];
        for (let len = 0; len <= total; len += 3) {
            const a = rest.getPointAtLength(Math.max(0, len - 1));
            const b = rest.getPointAtLength(Math.min(total, len + 1));
            const t = Math.hypot(b.x - a.x, b.y - a.y) || 1;
            const [nx, ny] = [-(b.y - a.y) / t, (b.x - a.x) / t];
            const c = rest.getPointAtLength(len);
            const w = (1.35 + 0.35 * Math.sin(len / 110) + 0.12 * Math.sin(len / 9.3) + 0.08 * Math.sin(len / 4.1)) * (1 - 0.45 * bendAt(len));
            left.push(`${(c.x + nx * w).toFixed(1)} ${(c.y + ny * w).toFixed(1)}`);
            right.push(`${(c.x - nx * w).toFixed(1)} ${(c.y - ny * w).toFixed(1)}`);
        }
        thread.setAttribute("d", `M${left.join("L")}L${right.reverse().join("L")}Z`);
        rest.setAttribute("d", line);
        const mask = reveal.parentElement!;
        for (const [k, v] of Object.entries({ x: -200, y: -200, width: box.width + 400, height: box.height + 400 })) mask.setAttribute(k, String(v));
        marks = points.map((p, i) => {
            const acrossRow = i > 0 && Math.abs(p.y - points[i - 1].y) < 1;
            const below = points.slice(i + 1).find((q) => q.y > p.y + 1);
            return { at: acrossRow ? (p.y + (below?.y ?? p.y + 240)) / 2 : p.y, length: lengths[i] };
        });
        reveal.style.strokeDasharray = `${total} ${total}`;
    };
    layout();
    document.fonts.ready.then(layout);
    new ResizeObserver(layout).observe(list);

    return {
        el: section,
        update() {
            const line = innerHeight * 0.6 - list.getBoundingClientRect().top;
            let drawn = total;
            if (motionEnabled()) {
                const next = marks.findIndex((m) => m.at > line);
                if (next === 0) drawn = 0;
                else if (next > 0) {
                    const [a, b] = [marks[next - 1], marks[next]];
                    drawn = lerp(a.length, b.length, (line - a.at) / (b.at - a.at));
                }
            }
            reveal.style.strokeDashoffset = String(total - drawn);
            stops.forEach((stop, i) => stop.classList.toggle("on", drawn >= marks[i].length - 0.5));
        },
    };
}

/* -------------------------------------------------------------- general */

function fitText(el: HTMLElement) {
    const fit = () => {
        el.style.fontSize = "100px";
        const parent = getComputedStyle(el.parentElement!);
        const avail = el.parentElement!.clientWidth - parseFloat(parent.paddingLeft) - parseFloat(parent.paddingRight);
        el.style.fontSize = `${Math.min(Number(el.dataset.fitMax) || 220, (100 * avail) / el.scrollWidth) * 0.98}px`;
    };
    document.fonts.ready.then(fit);
    addEventListener("resize", fit);
}

function reveals() {
    const io = new IntersectionObserver(
        (entries) =>
            entries.forEach((e) => {
                if (!e.isIntersecting) return;
                e.target.classList.add("on");
                io.unobserve(e.target);
            }),
        { rootMargin: "0px 0px -8% 0px" },
    );
    document.querySelectorAll("[data-in]").forEach((el) => io.observe(el));
}

/** Each demo types its input line by line, then hands off to the output. */
function demos() {
    document.querySelectorAll<HTMLElement>("[data-demo] .n-code").forEach((code) => {
        let at = 300;
        code.querySelectorAll<HTMLElement>(".n-pane-in .ln").forEach((line) => {
            const n = Number(line.style.getPropertyValue("--n")) || 1;
            line.style.setProperty("--at", `${at}ms`);
            at += n * 16 + 120;
        });
        code.style.setProperty("--typed", `${at}ms`);
    });
    const io = new IntersectionObserver(
        (entries) =>
            entries.forEach((e) => {
                if (!e.isIntersecting) return;
                e.target.classList.add("play");
                io.unobserve(e.target);
            }),
        { threshold: 0.45 },
    );
    document.querySelectorAll("[data-demo] .n-code").forEach((el) => io.observe(el));
}

/**
 * Numbers roll into place the first time they come into view, like an odometer: each digit
 * is a strip of 0–9 that spins to its value, the ones column furthest, the left-hand digits
 * landing first. Separators and suffixes stay still.
 */
function counters() {
    const SPINS = 2;
    const roll = (el: HTMLElement) => {
        // data-count is the number as written ("221K"); screen readers get the exact count.
        const text = el.dataset.count!;
        const digits = [...text].filter((c) => /\d/.test(c)).length;
        el.textContent = "";
        const said = document.createElement("span");
        said.className = "sr-only";
        said.textContent = el.dataset.exact ?? text;
        el.append(said);
        let place = digits;
        for (const c of text) {
            if (!/\d/.test(c)) {
                const sep = document.createElement("span");
                sep.className = "roll-sep";
                sep.setAttribute("aria-hidden", "true");
                sep.textContent = c;
                el.append(sep);
                continue;
            }
            place--;
            // Lower places spin further, so the ones column is still turning as the rest settle.
            const stop = Math.round((SPINS * (digits - place)) / digits) * 10 + Number(c);
            const col = document.createElement("span");
            col.className = "roll";
            col.setAttribute("aria-hidden", "true");
            col.style.setProperty("--stop", String(stop));
            col.style.setProperty("--i", String(digits - 1 - place));
            const strip = document.createElement("span");
            strip.className = "roll-strip";
            strip.textContent = Array.from({ length: stop + 1 }, (_, n) => n % 10).join("\n");
            col.append(strip);
            el.append(col);
        }
        el.classList.add("rolling");
        // One frame at zero, then let the strips run.
        requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add("rolled")));
    };
    if (!motionEnabled()) return;
    const io = new IntersectionObserver(
        (entries) =>
            entries.forEach((e) => {
                if (!e.isIntersecting) return;
                io.unobserve(e.target);
                roll(e.target as HTMLElement);
            }),
        { threshold: 0.6 },
    );
    document.querySelectorAll("[data-count]").forEach((el) => io.observe(el));
}

function copyButtons() {
    document.querySelectorAll<HTMLButtonElement>("[data-copy]").forEach((button) => {
        const label = button.textContent;
        let timer = 0;
        button.addEventListener("click", async () => {
            await navigator.clipboard.writeText(button.dataset.copy!);
            button.textContent = "Copied";
            button.classList.add("on");
            clearTimeout(timer);
            timer = window.setTimeout(() => {
                button.textContent = label;
                button.classList.remove("on");
            }, 1600);
        });
    });
}

export function initNext() {
    const root = document.documentElement;
    root.classList.add("n-js");
    if (!motionEnabled()) root.classList.add("n-still");

    const scenes: Scene[] = [];
    const hero = document.querySelector<HTMLElement>("[data-hero]");
    if (hero) scenes.push(heroScene(hero));
    document.querySelectorAll<HTMLElement>("[data-statement]").forEach((s) => scenes.push(statementScene(s)));
    document.querySelectorAll<HTMLElement>("[data-product]").forEach((s) => scenes.push(productScene(s)));
    document.querySelectorAll<HTMLElement>("[data-photos]").forEach((s) => scenes.push(photoScene(s)));
    document.querySelectorAll<HTMLElement>("[data-path]").forEach((s) => scenes.push(pathScene(s)));
    document.querySelectorAll<HTMLElement>("[data-fit]").forEach(fitText);
    reveals();
    copyButtons();
    if (motionEnabled()) {
        demos();
        counters();
    }

    // Scroll is never smoothed: each scene reads the real scroll position once per frame.
    let queued = false;
    const frame = () => {
        queued = false;
        for (const s of scenes) {
            const r = s.el.getBoundingClientRect();
            if (r.bottom > -innerHeight && r.top < innerHeight * 2) s.update();
        }
    };
    const request = () => {
        if (!queued) (queued = true), requestAnimationFrame(frame);
    };
    addEventListener("scroll", request, { passive: true });
    addEventListener("resize", request);
    request();

    const nav = document.querySelector<HTMLElement>(".n-nav");
    let lastY = scrollY;
    addEventListener(
        "scroll",
        () => {
            const y = scrollY;
            nav?.classList.toggle("tuck", y > lastY && y > innerHeight * 0.5);
            lastY = y;
        },
        { passive: true },
    );
}
