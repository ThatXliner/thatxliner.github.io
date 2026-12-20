import gsap from "gsap";
import { motionEnabled } from "./motion";

/**
 * "How I got here" as colour worlds, the way /slide moves between sides. The stage pins
 * while you scroll past it, and each stretch of scroll is one stage of life: crossing into
 * the next grows its world out of the edge it comes from, while everything in the old one
 * flies the other way, near things fastest.
 */
const EASE = "expo.inOut";
const DUR = 1.15;

interface Floater { el: HTMLElement; z: number }
interface World {
    el: HTMLElement;
    hero: HTMLElement;
    heroInner: HTMLElement;
    word: HTMLElement;
    lines: HTMLElement[];
    typed: HTMLElement[];
    floaters: Floater[];
}

function readWorld(el: HTMLElement): World {
    const one = (selector: string) => el.querySelector<HTMLElement>(selector)!;
    return {
        el,
        hero: one("[data-hero]"),
        heroInner: one("[data-hero-inner]"),
        word: one("[data-word]"),
        lines: [...el.querySelectorAll<HTMLElement>("[data-words] .w-line > span")],
        typed: [...el.querySelectorAll<HTMLElement>(".w-term pre > span")],
        floaters: [...el.querySelectorAll<HTMLElement>("[data-float]")].map((f) => ({ el: f, z: Number(f.dataset.z) })),
    };
}

export function mountWorlds(root: HTMLElement) {
    const stage = root.querySelector<HTMLElement>("[data-stage]")!;
    const worlds = [...root.querySelectorAll<HTMLElement>("[data-world]")].map(readWorld);
    const rail = [...root.querySelectorAll<HTMLButtonElement>("[data-goto]")];
    const railNav = root.querySelector<HTMLElement>(".w-rail")!;
    const still = !motionEnabled();
    const pointer = { x: 0, y: 0 };
    let shown = 0;

    for (const w of worlds) {
        gsap.set(w.hero, { xPercent: -50, yPercent: -50 });
        for (const f of w.floaters) gsap.set(f.el, { xPercent: -50, yPercent: -50, rotation: Number(f.el.dataset.r) });
    }

    // Floaters drift on their spot, but only while the stage is on screen.
    const drifts = still
        ? []
        : worlds.flatMap((w) =>
              w.floaters.map((f) =>
                  gsap.to(f.el.firstElementChild, {
                      y: gsap.utils.random(-14, 14),
                      rotation: gsap.utils.random(-4, 4),
                      duration: gsap.utils.random(3.5, 6),
                      ease: "sine.inOut",
                      yoyo: true,
                      repeat: -1,
                      delay: -gsap.utils.random(0, 6),
                      paused: true,
                  }),
              ),
          );
    new IntersectionObserver(([e]) => drifts.forEach((d) => (e.isIntersecting ? d.play() : d.pause()))).observe(stage);

    function parallax() {
        const w = worlds[shown];
        w.heroInner.style.translate = `${pointer.x * -12}px ${pointer.y * -10}px`;
        w.word.style.translate = `${pointer.x * 16}px ${pointer.y * 10}px`;
        for (const f of w.floaters) f.el.style.translate = `${pointer.x * f.z * -28}px ${pointer.y * f.z * -20}px`;
    }

    // The first world is the portrait, which has its own way in, so the years wait until the story starts.
    function mark(i: number) {
        rail.forEach((b) => b.setAttribute("aria-current", String(Number(b.dataset.goto) === i)));
        root.classList.toggle("is-intro", i === 0);
        railNav.inert = i === 0;
    }

    function settle(i: number) {
        worlds.forEach((w, j) => {
            w.el.classList.toggle("is-on", j === i);
            w.el.inert = j !== i;
            gsap.set(w.el, { zIndex: j === i ? 2 : 0, clipPath: "none" });
        });
    }
    settle(0);
    mark(0);

    function go(i: number) {
        if (i === shown) return;
        const dir = Math.sign(i - shown);
        const from = worlds[shown];
        const to = worlds[i];
        shown = i;
        mark(i);
        parallax();
        if (still) return settle(i);

        // A world still on screen is one this scroll is reversing out of: rewind it instead of starting over.
        const returning = to.el.classList.contains("is-on");
        // A transition still running underneath keeps going; this one lands on top of it.
        worlds.forEach((w) => gsap.set(w.el, { zIndex: 0 }));
        gsap.set(from.el, { zIndex: returning ? 2 : 1 });
        gsap.set(to.el, { zIndex: returning ? 1 : 2 });
        to.el.classList.add("is-on");
        to.el.inert = false;
        from.el.inert = true;

        const edge = dir > 0 ? "100%" : "0%";
        const travel = innerWidth;
        // overwrite: "auto" hands any property an earlier transition is still moving over to this one,
        // so a scroll that outruns a transition carries on from where things are instead of snapping.
        const tl = gsap.timeline({
            defaults: { ease: EASE, duration: DUR, overwrite: "auto" },
            onComplete() {
                if (from === worlds[shown]) return;
                from.el.classList.remove("is-on");
                gsap.set([from.hero, from.word, ...from.floaters.map((f) => f.el)], { x: 0, opacity: 1, scale: 1 });
                gsap.set(from.hero, { rotation: 0 });
                gsap.set(from.lines, { yPercent: 0 });
            },
        });
        const centre = (el: HTMLElement) => el.style.clipPath.match(/at ([^)]+)\)/)?.[1] ?? `${edge} 52%`;

        if (returning) {
            tl.to(from.el, { clipPath: `circle(0% at ${centre(from.el)})`, duration: DUR * 0.9 }, 0);
            tl.to(to.el, { clipPath: `circle(150% at ${centre(to.el)})` }, 0);
        } else tl.fromTo(to.el, { clipPath: `circle(0% at ${edge} 52%)` }, { clipPath: `circle(150% at ${edge} 52%)`, duration: DUR * 1.1 }, 0);

        tl.to(from.hero, { x: -dir * travel * 0.38, rotation: -dir * 8, scale: 0.85 }, 0);
        tl.to(from.word, { x: -dir * travel * 0.2, opacity: 0 }, 0);
        from.floaters.forEach((f) => tl.to(f.el, { x: -dir * travel * (0.3 + (f.z + 2) * 0.12) }, 0));
        tl.to(from.lines, { yPercent: -110, duration: 0.6, ease: "power3.in", stagger: 0.03 }, 0);

        if (returning) {
            tl.to(to.hero, { x: 0, rotation: 0, scale: 1 }, 0.05);
            tl.to(to.word, { x: 0, opacity: 1 }, 0.05);
            to.floaters.forEach((f) => tl.to(f.el, { x: 0 }, 0.05));
            tl.to(to.lines, { yPercent: 0, duration: 0.85, ease: "power3.out", stagger: 0.06 }, DUR * 0.35);
            return;
        }
        tl.fromTo(to.hero, { x: dir * travel * 0.45, rotation: dir * 14, scale: 0.8 }, { x: 0, rotation: 0, scale: 1, duration: DUR * 1.15 }, 0.08);
        tl.fromTo(to.word, { x: dir * travel * 0.3, opacity: 0 }, { x: 0, opacity: 1 }, 0.1);
        to.floaters.forEach((f, k) =>
            tl.fromTo(f.el, { x: dir * travel * (0.35 + (f.z + 2) * 0.14) }, { x: 0, duration: DUR * (1.05 + (f.z + 2) * 0.06) }, 0.1 + k * 0.03),
        );
        tl.fromTo(to.lines, { yPercent: 110 }, { yPercent: 0, duration: 0.85, ease: "power3.out", stagger: 0.06 }, DUR * 0.5);
        // A terminal types itself out once it has landed.
        if (to.typed.length) tl.fromTo(to.typed, { opacity: 0 }, { opacity: 1, duration: 0.01, ease: "none", stagger: 0.32 }, DUR * 0.75);
    }

    // Where the scroll sits says which world is up. The stage also opens as a circle while it rises into view.
    const span = () => root.offsetHeight - innerHeight;
    function update() {
        const top = root.getBoundingClientRect().top;
        const n = worlds.length;
        go(Math.min(n - 1, Math.max(0, Math.floor((-top / span()) * n))));
        if (still) return;
        const rising = Math.min(1, Math.max(0, 1 - top / innerHeight));
        stage.style.clipPath = rising < 1 ? `circle(${rising * 120}% at 50% 100%)` : "";
    }
    let queued = false;
    const request = () => {
        if (!queued) (queued = true), requestAnimationFrame(() => ((queued = false), update()));
    };
    addEventListener("scroll", request, { passive: true });
    addEventListener("resize", request);
    update();

    // Every control just scrolls to that world's stretch, so the scroll stays the one truth.
    const scrollTo = (i: number) => {
        const n = worlds.length;
        const k = Math.min(n - 1, Math.max(0, i));
        scrollBy({ top: root.getBoundingClientRect().top + ((k + 0.5) / n) * span() });
    };
    rail.forEach((b) => b.addEventListener("click", () => scrollTo(Number(b.dataset.goto))));
    // A link out of the section jumps, so a smooth scroll does not flick through every year on the way.
    root.querySelectorAll<HTMLAnchorElement>("a[href^=\"#\"]").forEach((link) =>
        link.addEventListener("click", (e) => {
            const target = document.querySelector(link.hash);
            if (!target) return;
            e.preventDefault();
            target.scrollIntoView({ behavior: "instant" });
            history.pushState(null, "", link.hash);
        }),
    );
    root.querySelectorAll<HTMLElement>("[data-step]").forEach((b) => b.addEventListener("click", () => scrollTo(shown + Number(b.dataset.step))));
    addEventListener("keydown", (e) => {
        const r = stage.getBoundingClientRect();
        if (Math.abs(r.top) > 2 || (e.target instanceof Element && e.target.closest("input, textarea, .playable-piano"))) return;
        if (e.key === "ArrowRight") scrollTo(shown + 1);
        if (e.key === "ArrowLeft") scrollTo(shown - 1);
    });
    let start: { x: number; y: number } | null = null;
    stage.addEventListener("pointerdown", (e) => {
        start = e.target instanceof Element && e.target.closest("a, button") ? null : { x: e.clientX, y: e.clientY };
    });
    stage.addEventListener("pointerup", (e) => {
        if (!start) return;
        const dx = e.clientX - start.x;
        const dy = e.clientY - start.y;
        start = null;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) scrollTo(shown - Math.sign(dx));
    });

    if (!still && matchMedia("(pointer: fine)").matches) {
        stage.addEventListener("pointermove", (e) => {
            gsap.to(pointer, {
                x: e.clientX / innerWidth - 0.5,
                y: e.clientY / innerHeight - 0.5,
                duration: 1.2,
                ease: "power3.out",
                overwrite: true,
                onUpdate: parallax,
            });
        });
    }
}
