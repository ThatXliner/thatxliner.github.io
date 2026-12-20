/**
 * Scroll scrubs a pre-rendered film. Frames stream in coarse to fine (every 16th, then
 * every 8th, …) so the whole scroll is playable early and fills in as the rest arrives.
 */
const FRAMES_PER_SCREEN = 36;
const FADE = 7;

export function play() {
    const beatsRoot = document.getElementById("beats")!;
    const total = Number(beatsRoot.dataset.frames);
    const canvas = document.getElementById("film") as HTMLCanvasElement;
    const ctx = canvas.getContext("2d")!;
    const poster = document.querySelector<HTMLImageElement>(".poster")!;
    const chapterButtons = [...document.querySelectorAll<HTMLButtonElement>(".chapters button")];
    const bar = document.querySelector<HTMLElement>(".chapters .progress")!;
    const beats = [...beatsRoot.querySelectorAll<HTMLElement>(".beat")].map((el) => ({
        el,
        from: Number(el.dataset.from),
        to: Number(el.dataset.to),
    }));

    document.documentElement.style.setProperty("--screens", String(total / FRAMES_PER_SCREEN));

    const frames: (HTMLImageElement | undefined)[] = new Array(total);
    const src = (i: number) => `/v2/frames/wide/${String(i).padStart(4, "0")}.webp`;
    const order: number[] = [];
    for (let stride = 16; stride >= 1; stride /= 2)
        for (let i = 0; i < total; i += stride) if (!order.includes(i)) order.push(i);
    let next = 0;
    const load = () => {
        if (next >= order.length) return;
        const i = order[next++];
        const img = new Image();
        img.decoding = "async";
        img.src = src(i);
        img.decode()
            .then(() => {
                frames[i] = img;
                dirty = true;
            })
            .catch(() => {})
            .finally(load);
    };
    for (let k = 0; k < 6; k++) load();

    const nearest = (i: number) => {
        for (let d = 0; d < total; d++) {
            if (frames[i - d]) return frames[i - d];
            if (frames[i + d]) return frames[i + d];
        }
    };

    let width = 0;
    let height = 0;
    const resize = () => {
        const dpr = Math.min(devicePixelRatio, 2);
        width = canvas.width = Math.round(innerWidth * dpr);
        height = canvas.height = Math.round(innerHeight * dpr);
        dirty = true;
    };
    addEventListener("resize", resize);

    const target = () => {
        const max = document.documentElement.scrollHeight - innerHeight;
        return max > 0 ? (scrollY / max) * (total - 1) : 0;
    };
    let current = target();
    let shown = -1;
    let dirty = true;
    let last = performance.now();
    resize();

    /** Where the subject sits across the frame, so narrow screens crop around it. */
    const focus = (i: number) => (i < 100 ? 0.63 - 0.13 * (i / 99) : 0.5);
    const draw = (img: HTMLImageElement, i: number) => {
        const scale = Math.max(width / img.naturalWidth, height / img.naturalHeight);
        const w = img.naturalWidth * scale;
        const h = img.naturalHeight * scale;
        const x = Math.min(0, Math.max(width - w, width / 2 - focus(i) * w));
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, x, (height - h) / 2, w, h);
    };

    const tick = (now: number) => {
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        const goal = target();
        current += (goal - current) * (1 - Math.exp(-dt * 7));
        if (Math.abs(goal - current) < 0.01) current = goal;
        const index = Math.round(current);
        if (index !== shown || dirty) {
            const img = nearest(index);
            if (img) {
                draw(img, index);
                poster.hidden = true;
                shown = frames[index] ? index : -1;
                dirty = false;
            }
        }
        for (const b of beats) {
            const o = Math.min(1, Math.max(0, Math.min(current - b.from + FADE, b.to - current + FADE) / FADE));
            b.el.style.setProperty("--o", o.toFixed(3));
            b.el.classList.toggle("on", o > 0.02);
        }
        bar.style.setProperty("--p", (current / (total - 1)).toFixed(4));
        let active = 0;
        chapterButtons.forEach((btn, i) => {
            if (current >= Number(btn.dataset.frame) - 1) active = i;
        });
        chapterButtons.forEach((btn, i) => btn.toggleAttribute("aria-current", i === active));
        chapterButtons[active].setAttribute("aria-current", "step");
        requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);

    for (const btn of chapterButtons) {
        btn.addEventListener("click", () => {
            const max = document.documentElement.scrollHeight - innerHeight;
            scrollTo({ top: (Number(btn.dataset.frame) / (total - 1)) * max + 2, behavior: "smooth" });
        });
    }
}
