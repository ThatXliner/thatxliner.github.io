import { Spring } from "./motion";

/** Where the frame is aimed: following the pointer, locked onto an element, or put away. */
type Focus = { kind: "free"; x: number; y: number } | { kind: "locked"; el: Element } | { kind: "away" };

interface Options {
    /** What the frame locks onto when the pointer rests on it. */
    targets: string;
    /** Locked onto before the pointer arrives and after it leaves the window, if given. */
    rest?: Element | null;
    signal: AbortSignal;
    /** Called whenever the frame moves, with its centre in viewport pixels. */
    onMove?: (x: number, y: number) => void;
}

/** The frame's centre in viewport pixels, for anything that should look where it looks. */
export const afCentre = { x: 0, y: 0, active: false };

const FREE = { w: 64, h: 46 };
const PAD = 12;
const EDGE = 8;
const SPRING = { stiffness: 320, damping: 34, precision: 0.3 };

/**
 * An autofocus frame that follows the pointer the way an AF point tracks through a finder.
 * Over a target it reshapes to the target's box and confirms green once it lands; between
 * targets it is a small free frame. Scrolling carries a locked frame 1:1 with its target.
 */
export function createAfFrame({ targets, rest, signal, onMove }: Options) {
    const el = document.createElement("div");
    el.className = "af";
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = "<i></i><i></i><i></i><i></i>";
    document.body.append(el);
    signal.addEventListener("abort", () => el.remove());

    const box = { x: 0, y: 0, w: 0, h: 0 };
    let settled = 0;
    const draw = () => {
        el.style.transform = `translate3d(${box.x.toFixed(1)}px, ${box.y.toFixed(1)}px, 0)`;
        el.style.width = `${box.w.toFixed(1)}px`;
        el.style.height = `${box.h.toFixed(1)}px`;
        afCentre.x = box.x + box.w / 2;
        afCentre.y = box.y + box.h / 2;
        onMove?.(afCentre.x, afCentre.y);
    };
    const landed = () => {
        if (++settled === 4 && focus.kind === "locked") el.dataset.state = "locked";
    };
    const springs = (["x", "y", "w", "h"] as const).map(
        (key) =>
            new Spring(0, SPRING, (v) => {
                box[key] = v;
                draw();
            }, landed),
    );

    let focus: Focus = { kind: "away" };
    let pointer: { x: number; y: number } | null = null;

    function goal(): [number, number, number, number] | null {
        if (focus.kind === "free") return [focus.x - FREE.w / 2, focus.y - FREE.h / 2, FREE.w, FREE.h];
        if (focus.kind === "away") return null;
        const r = focus.el.getBoundingClientRect();
        // A target taller or wider than the screen is framed where it is on screen.
        const left = Math.max(EDGE, r.left - PAD);
        const top = Math.max(EDGE, r.top - PAD);
        const right = Math.min(innerWidth - EDGE, r.right + PAD);
        const bottom = Math.min(innerHeight - EDGE, r.bottom + PAD);
        if (right <= left || bottom <= top) return null;
        return [left, top, right - left, bottom - top];
    }

    /** Moves the frame toward its focus; `jump` carries it there with no motion, as scrolling does. */
    function aim(jump = false) {
        const g = goal();
        el.toggleAttribute("data-away", !g);
        afCentre.active = !!g;
        if (!g) return;
        const first = box.w === 0;
        settled = 0;
        springs.forEach((s, i) => (jump || first ? s.set(g[i]) : s.to(g[i])));
        if (jump || first) {
            settled = 4;
            el.dataset.state = focus.kind === "locked" ? "locked" : "free";
        }
    }

    function focusAt(x: number, y: number): Focus {
        const hit = document.elementFromPoint(x, y)?.closest(targets);
        return hit ? { kind: "locked", el: hit } : { kind: "free", x, y };
    }

    function refocus(next: Focus) {
        const sameLock = next.kind === "locked" && focus.kind === "locked" && next.el === focus.el;
        if (sameLock) return;
        el.dataset.state = next.kind === "locked" ? "hunting" : "free";
        focus = next;
        aim();
    }

    addEventListener(
        "pointermove",
        (e) => {
            if (e.pointerType !== "mouse") return;
            pointer = { x: e.clientX, y: e.clientY };
            refocus(focusAt(e.clientX, e.clientY));
        },
        { signal, passive: true },
    );
    document.documentElement.addEventListener(
        "pointerleave",
        () => {
            pointer = null;
            refocus(rest ? { kind: "locked", el: rest } : { kind: "away" });
        },
        { signal },
    );
    addEventListener(
        "scroll",
        () => {
            // The page moved under a still pointer: whatever is under it now is the subject.
            const next = pointer ? focusAt(pointer.x, pointer.y) : focus;
            if (next.kind === "locked" && focus.kind === "locked" && next.el === focus.el) aim(true);
            else refocus(next);
        },
        { signal, passive: true },
    );
    addEventListener("resize", () => aim(true), { signal });
    // A half-press: the frame tightens while the button is down.
    addEventListener("pointerdown", () => el.toggleAttribute("data-pressed", true), { signal });
    addEventListener("pointerup", () => el.toggleAttribute("data-pressed", false), { signal });
    document.addEventListener(
        "focusin",
        (e) => {
            const target = (e.target as Element).closest(targets);
            if (target) refocus({ kind: "locked", el: target });
        },
        { signal },
    );

    if (rest) {
        focus = { kind: "locked", el: rest };
        aim(true);
    } else el.toggleAttribute("data-away", true);

    return {
        el,
        /** Re-measures the focus, for layout that moved without a scroll or resize. */
        refresh: () => aim(true),
    };
}
