// The photographs as 35mm slides on a light table. Slides can be picked up,
// pivot around the point you hold them by, and slide to a stop when thrown.
// The loupe is an object on the table too: drag it over a slide to see it 4×.

type Slide = { el: HTMLElement; mirror: HTMLElement; x: number; y: number; rot: number; vx: number; vy: number; vr: number };
type Held =
    | { kind: "slide"; slide: Slide; id: number; gx: number; gy: number; px: number; py: number; lx: number; ly: number; vx: number; vy: number }
    | { kind: "loupe"; id: number; dx: number; dy: number };

const MAG = 4;
const SLIDE_FRICTION = 4.5;
const SPIN_FRICTION = 6;

/** Swaps the scrolling photo strip for the light table. Call before initNext. */
export function swapInLightTable() {
    const strip = document.querySelector<HTMLElement>("[data-photos]");
    const section = document.querySelector<HTMLElement>("[data-table]");
    if (!strip || !section) return;
    strip.remove();
    section.hidden = false;
    section.id = "photographs";
    startLightTable(section);
}

function startLightTable(section: HTMLElement) {
    const glass = section.querySelector<HTMLElement>("[data-table-glass]")!;
    const loupe = glass.querySelector<HTMLElement>("[data-loupe]")!;
    const view = loupe.querySelector<HTMLElement>("[data-loupe-view]")!;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "off";

    // The loupe looks at a copy of the table, moved and scaled so the point
    // under its centre fills it.
    const world = document.createElement("div");
    world.className = "n-loupe-world";
    view.append(world);

    const slides: Slide[] = [...glass.querySelectorAll<HTMLElement>("[data-slide]")].map((el) => {
        const mirror = el.cloneNode(true) as HTMLElement;
        mirror.removeAttribute("data-slide");
        mirror.querySelector("img")!.loading = "eager";
        mirror.querySelector("img")!.alt = "";
        world.append(mirror);
        return { el, mirror, x: 0, y: 0, rot: 0, vx: 0, vy: 0, vr: 0 };
    });

    let W = 0, H = 0, S = 0, L = 0;
    let loupeX = 0, loupeY = 0;
    let held: Held | null = null;
    let top = slides.length;
    let raf = 0, last = 0;

    const place = (s: Slide, lift = 1) => {
        const t = `translate(${s.x - S / 2}px, ${s.y - S / 2}px) rotate(${s.rot}rad)`;
        s.el.style.transform = `${t} scale(${lift})`;
        s.mirror.style.transform = t;
    };
    const placeLoupe = () => {
        loupe.style.transform = `translate(${loupeX - L / 2}px, ${loupeY - L / 2}px)`;
        // The glass sits inside a 9px rim, so its centre is (L - 18) / 2 from its corner.
        const c = L / 2 - 9;
        world.style.transform = `translate(${c - loupeX * MAG}px, ${c - loupeY * MAG}px) scale(${MAG})`;
    };
    const raise = (s: Slide) => {
        s.el.style.zIndex = s.mirror.style.zIndex = String(++top);
    };

    // Where the slides first lie, as fractions of the table, wide and tall.
    // Hand placed so they read as dropped there, a couple overlapping.
    const WIDE = [[0.13, 0.3, -0.06], [0.34, 0.26, 0.04], [0.57, 0.34, -0.03], [0.83, 0.28, 0.07], [0.2, 0.74, 0.05], [0.46, 0.7, -0.08], [0.73, 0.73, 0.02]];
    const TALL = [[0.3, 0.14, -0.06], [0.71, 0.17, 0.05], [0.33, 0.42, 0.04], [0.7, 0.46, -0.07], [0.29, 0.68, -0.02], [0.69, 0.72, 0.08], [0.47, 0.85, -0.04]];

    function scatter() {
        const spots = W > H * 1.2 ? WIDE : TALL;
        slides.forEach((s, i) => {
            const [fx, fy, rot] = spots[i % spots.length];
            s.x = fx * W;
            s.y = fy * H;
            s.rot = rot;
            place(s);
        });
        // Rest the loupe on a corner of the first slide, so it is already doing something.
        loupeX = slides[0].x + S * 0.3;
        loupeY = slides[0].y + S * 0.22;
        placeLoupe();
    }

    function measure() {
        const r = glass.getBoundingClientRect();
        const first = W === 0;
        const kx = first ? 1 : r.width / W, ky = first ? 1 : r.height / H;
        W = r.width;
        H = r.height;
        S = Math.max(118, Math.min(270, W * (W > H * 1.2 ? 0.2 : 0.4)));
        L = Math.max(140, Math.min(230, S * 0.95));
        glass.style.setProperty("--s", `${S}px`);
        glass.style.setProperty("--l", `${L}px`);
        world.style.width = `${W}px`;
        world.style.height = `${H}px`;
        if (first) return scatter();
        for (const s of slides) {
            s.x *= kx;
            s.y *= ky;
            place(s);
        }
        loupeX *= kx;
        loupeY *= ky;
        placeLoupe();
    }

    const local = (e: PointerEvent) => {
        const r = glass.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    for (const s of slides) {
        s.el.addEventListener("pointerdown", (e) => {
            if (held || e.button > 0) return;
            const p = local(e);
            // Where on the slide it was grabbed, in the slide's own frame.
            const dx = p.x - s.x, dy = p.y - s.y, c = Math.cos(-s.rot), sn = Math.sin(-s.rot);
            held = { kind: "slide", slide: s, id: e.pointerId, gx: dx * c - dy * sn, gy: dx * sn + dy * c, px: p.x, py: p.y, lx: p.x, ly: p.y, vx: 0, vy: 0 };
            s.el.setPointerCapture(e.pointerId);
            s.el.classList.add("is-held");
            raise(s);
            wake();
        });
    }
    loupe.addEventListener("pointerdown", (e) => {
        if (held || e.button > 0) return;
        const p = local(e);
        held = { kind: "loupe", id: e.pointerId, dx: loupeX - p.x, dy: loupeY - p.y };
        loupe.setPointerCapture(e.pointerId);
        loupe.classList.add("is-held");
    });
    glass.addEventListener("pointermove", (e) => {
        if (!held || e.pointerId !== held.id) return;
        const p = local(e);
        if (held.kind === "loupe") {
            loupeX = Math.max(0, Math.min(W, p.x + held.dx));
            loupeY = Math.max(0, Math.min(H, p.y + held.dy));
            placeLoupe();
        } else {
            held.px = p.x;
            held.py = p.y;
        }
    });
    const drop = (e: PointerEvent) => {
        if (!held || e.pointerId !== held.id) return;
        if (held.kind === "slide") {
            const s = held.slide;
            s.el.classList.remove("is-held");
            if (reduced) s.vx = s.vy = s.vr = 0;
            else {
                s.vx = held.vx;
                s.vy = held.vy;
            }
            place(s);
        } else loupe.classList.remove("is-held");
        held = null;
    };
    glass.addEventListener("pointerup", drop);
    glass.addEventListener("pointercancel", drop);

    function wake() {
        if (raf) return;
        last = performance.now();
        raf = requestAnimationFrame(frame);
    }

    function frame(now: number) {
        const dt = Math.min(0.05, (now - last) / 1000) || 1 / 60;
        last = now;
        let moving = false;

        if (held?.kind === "slide") {
            const h = held, s = h.slide;
            // Pointer velocity, smoothed so a release throws with the recent motion.
            const k = 1 - Math.exp(-dt * 18);
            h.vx += ((h.px - h.lx) / dt - h.vx) * k;
            h.vy += ((h.py - h.ly) / dt - h.vy) * k;
            h.lx = h.px;
            h.ly = h.py;
            // Pulling on a point off the centre turns the slide so the centre trails.
            const c = Math.cos(s.rot), sn = Math.sin(s.rot);
            const rx = h.gx * c - h.gy * sn, ry = h.gx * sn + h.gy * c;
            if (!reduced) s.vr += ((rx * h.vy - ry * h.vx) / (S * S)) * 9 * dt;
            s.vr *= Math.exp(-dt * SPIN_FRICTION);
            s.vr = Math.max(-8, Math.min(8, s.vr));
            s.rot += s.vr * dt;
            const c2 = Math.cos(s.rot), s2 = Math.sin(s.rot);
            s.x = h.px - (h.gx * c2 - h.gy * s2);
            s.y = h.py - (h.gx * s2 + h.gy * c2);
            place(s, 1.05);
            moving = true;
        }

        for (const s of slides) {
            if (held?.kind === "slide" && held.slide === s) continue;
            if (Math.abs(s.vx) + Math.abs(s.vy) < 2 && Math.abs(s.vr) < 0.02) continue;
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            s.rot += s.vr * dt;
            s.vx *= Math.exp(-dt * SLIDE_FRICTION);
            s.vy *= Math.exp(-dt * SLIDE_FRICTION);
            s.vr *= Math.exp(-dt * SPIN_FRICTION);
            // The table's rim stops a slide; it never leaves more than a third of itself over the edge.
            const m = S * 0.2;
            if (s.x < m || s.x > W - m) { s.x = Math.max(m, Math.min(W - m, s.x)); s.vx *= -0.35; }
            if (s.y < m || s.y > H - m) { s.y = Math.max(m, Math.min(H - m, s.y)); s.vy *= -0.35; }
            place(s);
            moving = true;
        }

        raf = moving ? requestAnimationFrame(frame) : 0;
    }

    // The table's light comes on, with a fluorescent stutter, the first time it is seen.
    const seen = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        section.classList.add(reduced ? "is-lit-now" : "is-lit");
        seen.disconnect();
    }, { threshold: 0.35 });
    seen.observe(glass);

    new ResizeObserver(measure).observe(glass);
}
