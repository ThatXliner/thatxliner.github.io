import gsap from "gsap";
import { mountGate } from "./name-gate";

/**
 * /slide: one world per side of me. Swiping sideways grows the next world out of the edge
 * you swiped toward; scrolling down a side lets its world fall away into that side's
 * detail page.
 */
const EASE = "expo.inOut";
const DUR = 1.25;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
    const t = clamp01((x - a) / (b - a));
    return t * t * (3 - 2 * t);
};

interface Floater { el: HTMLElement; z: number }
interface Side {
    el: HTMLElement;
    id: string;
    scene: HTMLElement;
    dim: HTMLElement;
    hero: HTMLElement;
    heroInner: HTMLElement;
    word: HTMLElement;
    copy: HTMLElement;
    lines: HTMLElement[];
    floaters: Floater[];
    /** Detail elements that drift against the scroll; the attribute is how far. */
    scrubs: HTMLElement[];
}

function readSide(el: HTMLElement): Side {
    const one = (selector: string) => el.querySelector<HTMLElement>(selector)!;
    return {
        el,
        id: el.id,
        scene: one("[data-scene]"),
        dim: one("[data-dim]"),
        hero: one("[data-hero]"),
        heroInner: one("[data-hero-inner]"),
        word: one("[data-word]"),
        copy: one("[data-copy]"),
        lines: [...el.querySelectorAll<HTMLElement>("[data-copy] .s-line > span")],
        floaters: [...el.querySelectorAll<HTMLElement>("[data-float]")].map((f) => ({ el: f, z: Number(f.dataset.z) })),
        scrubs: [...el.querySelectorAll<HTMLElement>("[data-scrub], [data-scrub-x]")],
    };
}

export function mountSlide(root: HTMLElement) {
    const sides = [...root.querySelectorAll<HTMLElement>("[data-side]")].map(readSide);
    const dots = [...root.querySelectorAll<HTMLButtonElement>("[data-dot]")];
    const counter = root.querySelector<HTMLElement>("[data-counter]")!;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "off";
    const pointer = { x: 0, y: 0 };
    let current = 0;
    let busy = false;

    function paint(i: number) {
        const s = sides[i];
        const h = innerHeight;
        const depth = s.el.scrollTop / h;
        const k = clamp01(depth);
        s.dim.style.opacity = String(smooth(0, 1, depth) * 0.86);
        s.scene.style.opacity = String(1 - smooth(0.03, 0.42, depth));
        s.scene.style.visibility = depth > 0.45 ? "hidden" : "";
        s.heroInner.style.translate = `${pointer.x * -10}px ${pointer.y * -8 - k * h * 0.22}px`;
        s.heroInner.style.scale = String(1 - k * 0.12);
        s.word.style.translate = `${pointer.x * 14}px ${pointer.y * 8 - k * h * 0.1}px`;
        s.copy.style.translate = `0 ${-k * h * 0.12}px`;
        for (const f of s.floaters) {
            f.el.style.translate = `${pointer.x * f.z * -28}px ${pointer.y * f.z * -20 - k * h * (0.2 + (f.z + 2) * 0.14)}px`;
        }
        root.classList.toggle("is-deep", depth > 0.45);
        if (still) return;
        for (const el of s.scrubs) {
            const r = el.getBoundingClientRect();
            if (r.bottom < -h || r.top > 2 * h) continue;
            if (el.dataset.scrub) el.style.translate = `0 ${((r.top + r.height / 2 - h / 2) / h) * Number(el.dataset.scrub) * 100}px`;
            else {
                // A row wider than the screen slides across while it passes the middle of the screen.
                const progress = smooth(0, 1, (h * 0.85 - r.top) / (h * 0.7));
                el.style.translate = `${-progress * Math.max(0, el.scrollWidth - innerWidth)}px 0`;
            }
        }
    }

    // Details reveal once, as they arrive, inside whichever side is scrolling.
    const counted = new WeakSet<Element>();
    function arrive(el: Element) {
        el.classList.add("is-in");
        if (!(el instanceof HTMLElement)) return;
        for (const n of [el, ...el.querySelectorAll<HTMLElement>("[data-count]")]) {
            if (!n.dataset.count || counted.has(n)) continue;
            counted.add(n);
            const target = Number(n.dataset.count);
            if (still) continue;
            const v = { n: 0 };
            gsap.to(v, { n: target, duration: 1.6, ease: "expo.out", onUpdate: () => (n.textContent = Math.round(v.n).toLocaleString("en-US")) });
        }
    }
    if (still) root.querySelectorAll("[data-in]").forEach(arrive);
    else {
        root.dataset.anim = "";
        for (const s of sides) {
            const io = new IntersectionObserver(
                (entries) => entries.forEach((e) => {
                    if (!e.isIntersecting) return;
                    arrive(e.target);
                    io.unobserve(e.target);
                }),
                { root: s.el, rootMargin: "0px 0px -12% 0px" },
            );
            s.el.querySelectorAll("[data-in]").forEach((el) => io.observe(el));
        }
    }

    for (const [i, s] of sides.entries()) {
        let queued = false;
        s.el.addEventListener("scroll", () => {
            if (queued || i !== current) return;
            queued = true;
            requestAnimationFrame(() => {
                queued = false;
                paint(i);
            });
        }, { passive: true });
    }
    addEventListener("resize", () => paint(current));

    // The address names a side once you change sides, so the home page itself stays at /.
    function mark(i: number, address = true) {
        dots.forEach((d, j) => d.setAttribute("aria-current", String(j === i)));
        counter.textContent = String(i + 1).padStart(2, "0");
        root.style.setProperty("--tint", sides[i].el.style.getPropertyValue("--bg"));
        if (address) history.replaceState(null, "", `#${sides[i].id}`);
    }

    function settle(i: number, address = true) {
        sides.forEach((s, j) => {
            s.el.classList.toggle("is-on", j === i);
            s.el.inert = j !== i;
        });
        gsap.set(sides[i].el, { zIndex: 2, clipPath: "none" });
        current = i;
        mark(i, address);
        paint(i);
    }

    function go(target: number, direction?: number) {
        const i = (target + sides.length) % sides.length;
        if (busy || i === current) return;
        const dir = direction ?? (i > current ? 1 : -1);
        const from = sides[current];
        const to = sides[i];
        if (still) {
            to.el.scrollTop = 0;
            from.el.scrollTop = 0;
            settle(i);
            to.el.focus({ preventScroll: true });
            return;
        }
        busy = true;
        to.el.scrollTop = 0;
        sides.forEach((s) => gsap.set(s.el, { zIndex: 0 }));
        gsap.set(from.el, { zIndex: 1 });
        gsap.set(to.el, { zIndex: 2 });
        to.el.classList.add("is-on");
        current = i;
        mark(i);
        paint(i);

        const edge = dir > 0 ? "100%" : "0%";
        const travel = innerWidth;
        const tl = gsap.timeline({
            defaults: { ease: EASE, duration: DUR },
            onComplete() {
                from.el.classList.remove("is-on");
                from.el.inert = true;
                to.el.inert = false;
                gsap.set([from.hero, from.word, ...from.floaters.map((f) => f.el)], { x: 0, opacity: 1, scale: 1 });
                gsap.set(from.hero, { rotation: 0 });
                gsap.set(from.lines, { yPercent: 0 });
                from.el.scrollTop = 0;
                to.el.focus({ preventScroll: true });
                busy = false;
            },
        });

        // The new world grows out of the edge you swiped toward.
        tl.fromTo(to.el, { clipPath: `circle(0% at ${edge} 52%)` }, { clipPath: `circle(150% at ${edge} 52%)`, duration: DUR * 1.1 }, 0);

        // Everything leaving goes the other way, near things fastest.
        tl.to(from.hero, { x: -dir * travel * 0.38, rotation: -dir * 8, scale: 0.85 }, 0);
        tl.to(from.word, { x: -dir * travel * 0.2, opacity: 0 }, 0);
        from.floaters.forEach((f) => tl.to(f.el, { x: -dir * travel * (0.3 + (f.z + 2) * 0.12) }, 0));
        tl.to(from.lines, { yPercent: -110, duration: 0.7, ease: "power3.in", stagger: 0.04 }, 0);

        // The new hero lands from the far side with a little swing.
        tl.fromTo(to.hero, { x: dir * travel * 0.45, rotation: dir * 14, scale: 0.8 }, { x: 0, rotation: 0, scale: 1, duration: DUR * 1.15 }, 0.08);
        tl.fromTo(to.word, { x: dir * travel * 0.3, opacity: 0 }, { x: 0, opacity: 1 }, 0.1);
        to.floaters.forEach((f, k) =>
            tl.fromTo(f.el, { x: dir * travel * (0.35 + (f.z + 2) * 0.14) }, { x: 0, duration: DUR * (1.05 + (f.z + 2) * 0.06) }, 0.1 + k * 0.03),
        );
        tl.fromTo(to.lines, { yPercent: 110 }, { yPercent: 0, duration: 0.9, ease: "power3.out", stagger: 0.06 }, DUR * 0.55);
    }

    // Floaters sit centred on their spot, tilted, and drift there forever.
    for (const s of sides) {
        gsap.set(s.hero, { xPercent: -50, yPercent: -50 });
        for (const f of s.floaters) {
            gsap.set(f.el, { xPercent: -50, yPercent: -50, rotation: Number(f.el.dataset.r) });
            if (still) continue;
            gsap.to(f.el.firstElementChild, {
                y: gsap.utils.random(-14, 14),
                rotation: gsap.utils.random(-4, 4),
                duration: gsap.utils.random(3.5, 6),
                ease: "sine.inOut",
                yoyo: true,
                repeat: -1,
                delay: -gsap.utils.random(0, 6),
            });
        }
    }
    if (!still) root.querySelectorAll("[data-spin]").forEach((v) => gsap.to(v, { rotation: 360, duration: 9, ease: "none", repeat: -1 }));

    if (!still && matchMedia("(pointer: fine)").matches) {
        addEventListener("pointermove", (e) => {
            gsap.to(pointer, {
                x: e.clientX / innerWidth - 0.5,
                y: e.clientY / innerHeight - 0.5,
                duration: 1.2,
                ease: "power3.out",
                overwrite: true,
                onUpdate: () => paint(current),
            });
        });
    }

    for (const s of sides) mountPicks(s, still);

    // Controls. Things you can play with keep their own drags and arrow keys.
    const playable = (t: EventTarget | null) => t instanceof Element && !!t.closest("a, button, input, .playable-piano, .playable-trombone");
    dots.forEach((d) => d.addEventListener("click", () => go(Number(d.dataset.dot))));
    root.querySelectorAll<HTMLElement>("[data-step]").forEach((b) => b.addEventListener("click", () => go(current + Number(b.dataset.step), Number(b.dataset.step))));
    root.querySelectorAll<HTMLElement>("[data-next]").forEach((b) => b.addEventListener("click", () => go(current + 1, 1)));
    addEventListener("keydown", (e) => {
        if (e.target instanceof Element && e.target.closest(".playable-piano, input")) return;
        if (e.key === "ArrowRight") go(current + 1, 1);
        if (e.key === "ArrowLeft") go(current - 1, -1);
    });
    let start: { x: number; y: number } | null = null;
    root.addEventListener("pointerdown", (e) => {
        start = playable(e.target) ? null : { x: e.clientX, y: e.clientY };
    });
    root.addEventListener("pointerup", (e) => {
        if (!start) return;
        const dx = e.clientX - start.x;
        const dy = e.clientY - start.y;
        start = null;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(current - Math.sign(dx), -Math.sign(dx));
    });
    let wheelLock = 0;
    root.addEventListener("wheel", (e) => {
        if (Math.abs(e.deltaX) < 30 || Math.abs(e.deltaX) < Math.abs(e.deltaY) || Date.now() < wheelLock) return;
        wheelLock = Date.now() + 1400;
        go(current + Math.sign(e.deltaX), Math.sign(e.deltaX));
    }, { passive: true });

    const looks = [...root.querySelectorAll<HTMLButtonElement>("[data-look-choice]")];
    const setLook = (look: string) => {
        root.dataset.look = look;
        looks.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lookChoice === look)));
    };
    looks.forEach((b) => b.addEventListener("click", () => {
        setLook(b.dataset.lookChoice!);
        try {
            localStorage.setItem("slide-look", b.dataset.lookChoice!);
        } catch {}
    }));
    try {
        const saved = localStorage.getItem("slide-look");
        if (saved) setLook(saved);
    } catch {}
    const asked = new URLSearchParams(location.search).get("look");
    if (asked) setLook(asked);

    const linked = () => sides.findIndex((s) => `#${s.id}` === location.hash);
    const named = linked();
    settle(Math.max(0, named), named >= 0);
    addEventListener("hashchange", () => {
        if (linked() >= 0) go(linked());
    });
    sides[current].el.focus({ preventScroll: true });

    /** The first side arriving. Through the gate, it keeps the fall going: things land from in front of you. */
    const entrance = (fromGate = false) => {
        if (still) return;
        const s = sides[current];
        gsap.from(s.lines, { yPercent: 110, duration: 1, ease: "power3.out", stagger: 0.06, delay: fromGate ? 0.45 : 0.2 });
        if (fromGate) {
            gsap.from(s.hero, { scale: 1.35, opacity: 0, duration: 1.6, ease: "expo.out", delay: 0.15 });
            gsap.from(s.word, { scale: 1.2, opacity: 0, duration: 1.8, ease: "expo.out" });
            s.floaters.forEach((f) =>
                gsap.from(f.el, { scale: 1.8 + f.z * 0.25, opacity: 0, duration: 1.5 + (2 - f.z) * 0.12, ease: "expo.out", delay: (2 - f.z) * 0.06 }),
            );
            return;
        }
        gsap.from(s.hero, { y: 60, opacity: 0, duration: 1.4, ease: "expo.out" });
        gsap.from(s.floaters.map((f) => f.el), { opacity: 0, scale: 0.6, duration: 1.4, ease: "expo.out", stagger: 0.05 });
    };

    // On the home page the sides wait behind the name, unless a link asked for one of them.
    const gateEl = root.querySelector<HTMLElement>("[data-gate]");
    if (gateEl && named < 0) {
        const stage = root.querySelector<HTMLElement>(".s-stage")!;
        const chrome = [...root.querySelectorAll<HTMLElement>(".s-stage, .s-picker, .s-looks, .s-count")];
        const hold = (held: boolean) => {
            chrome.forEach((el) => (el.inert = held));
            root.classList.toggle("is-gated", held);
        };
        hold(true);
        const gate = mountGate(gateEl, still, () => {
            hold(false);
            sides[current].el.focus({ preventScroll: true });
            entrance(true);
        });
        // Scrolling up from the top of a side rises back out through the name, but not on
        // the momentum of the scroll that just reached the top.
        let scrolled = 0;
        stage.addEventListener("scroll", () => (scrolled = performance.now()), { capture: true, passive: true });
        stage.addEventListener("wheel", (e) => {
            if (gate.open && !busy && performance.now() - scrolled > 500 && e.deltaY < -24 && Math.abs(e.deltaY) > Math.abs(e.deltaX) && sides[current].el.scrollTop <= 0) {
                hold(true);
                gate.close();
            }
        }, { passive: true });
        root.querySelector(".s-name")?.addEventListener("click", (e) => {
            e.preventDefault();
            sides[current].el.scrollTo({ top: 0 });
            hold(true);
            gate.close();
        });
    } else {
        gateEl?.remove();
        entrance();
    }

    // Other sides' images wait until the first world is up, then load before anyone swipes.
    addEventListener("load", () => root.querySelectorAll<HTMLImageElement>("[data-scene] img[loading=lazy]").forEach((img) => (img.loading = "eager")), { once: true });
}

interface Project {
    name: string;
    tag: string;
    body: string;
    stat: { big: string; rest: string; href?: string };
    shot: string;
    frame: string;
}

/**
 * On a side with projects, each floater is a project. Picking one swaps it with the hero:
 * the picked one flies in from its spot and comes into focus while the old hero shrinks
 * back into that spot and blurs.
 */
function mountPicks(side: Side, still: boolean) {
    const data = side.el.querySelector("[data-projects]");
    if (!data) return;
    const projects: Project[] = JSON.parse(data.textContent!);
    const heroes = [...side.el.querySelectorAll<HTMLElement>("[data-project]")];
    const copy = (name: string) => side.el.querySelector<HTMLElement>(`[data-${name}]`)!;
    const [tag, body, stat] = ["tag", "body", "stat"].map(copy);
    const lines = [tag, body, stat];
    let shown = 0;
    let busy = false;

    function write(p: Project) {
        tag.textContent = p.tag;
        body.textContent = p.body;
        const link = stat.querySelector("a")!;
        if (p.stat.href) link.href = p.stat.href;
        else link.removeAttribute("href");
        link.querySelector("b")!.textContent = p.stat.big;
        link.childNodes[1].textContent = `\u00a0 ${p.stat.rest} `;
        link.querySelector("i")!.textContent = p.stat.href ? (p.stat.href.startsWith("/") ? "→" : "↗") : "";
    }

    const blurOf = (z: number) => (z === -2 ? 7 : z === -1 ? 3 : z === 2 ? 5 : 0);
    const centre = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

    function pick(button: HTMLButtonElement) {
        const next = Number(button.dataset.pick);
        if (busy || next === shown) return;
        const from = heroes[shown];
        const to = heroes[next];
        const look = button.querySelector<HTMLElement>("[data-look]")!;
        const img = look.querySelector("img")!;
        const name = button.querySelector<HTMLElement>("[data-pick-name]")!;
        button.classList.add("is-swapping");
        const z = Number(button.dataset.z);
        const tilt = Number(button.dataset.r);
        const outgoing = projects[shown];
        button.dataset.pick = String(shown);
        button.setAttribute("aria-label", `Show ${outgoing.name}`);
        name.textContent = outgoing.name;
        shown = next;

        if (still) {
            from.hidden = true;
            to.hidden = false;
            img.src = outgoing.shot;
            look.className = `s-${outgoing.frame}`;
            write(projects[next]);
            return;
        }
        busy = true;
        const slot = look.getBoundingClientRect();
        const was = from.getBoundingClientRect();
        to.hidden = false;
        const now = to.getBoundingClientRect();
        const at = centre(slot);
        const into = (r: DOMRect) => ({ x: at.x - centre(r).x, y: at.y - centre(r).y, scale: slot.width / r.width, rotation: tilt });

        const tl = gsap.timeline({
            defaults: { duration: 1.1, ease: "expo.inOut" },
            onComplete() {
                from.hidden = true;
                button.classList.remove("is-swapping");
                gsap.set(from, { clearProps: "all" });
                gsap.set(to, { clearProps: "all" });
                busy = false;
            },
        });
        tl.set(look, { opacity: 0 }, 0);
        tl.fromTo(to, { ...into(now), filter: `blur(${blurOf(z)}px)`, zIndex: 1 }, { x: 0, y: 0, scale: 1, rotation: 0, filter: "blur(0px)" }, 0);
        tl.to(from, { ...into(was), filter: `blur(${blurOf(z) + 2}px)`, opacity: 0, zIndex: 0 }, 0);
        tl.add(() => {
            img.src = outgoing.shot;
            look.className = `s-${outgoing.frame}`;
        }, 0.5);
        tl.to(look, { opacity: 1, duration: 0.5, ease: "power2.out" }, 0.85);
        tl.to(lines, { yPercent: -110, duration: 0.45, ease: "power3.in", stagger: 0.04 }, 0);
        tl.add(() => write(projects[next]), 0.55);
        tl.fromTo(lines, { yPercent: 110 }, { yPercent: 0, duration: 0.8, ease: "power3.out", stagger: 0.06 }, 0.58);
    }

    side.el.querySelectorAll<HTMLButtonElement>("[data-pick]").forEach((b) => b.addEventListener("click", () => pick(b)));
}
