// Puts an interactive world in the home page hero when the URL asks for one
// (?hero=window and so on), with a picker to flip between them in place.

import type { World } from "./gl";
import { WORLDS, isWorld, mountWorld, type WorldId } from "./mount";
import { swapInLightTable } from "./table";

export function initWorldHero() {
    const section = document.querySelector<HTMLElement>("[data-hero]");
    const asked = new URLSearchParams(location.search).get("hero");
    if (!section || !isWorld(asked)) return;
    swapInLightTable();

    const stage = section.querySelector<HTMLElement>("[data-hero-world]")!;
    const pick = section.querySelector<HTMLElement>("[data-hero-pick]")!;
    const tabsEl = pick.querySelector<HTMLElement>("[role=tablist]")!;
    const hint = pick.querySelector<HTMLElement>("[data-hero-pick-hint]")!;
    const actionsEl = pick.querySelector<HTMLElement>("[data-hero-pick-actions]")!;
    const photos = JSON.parse(section.dataset.worldPhotos!);
    pick.hidden = false;

    let current: World | null = null;
    let token = 0;
    let progress = 0;
    section.addEventListener("heroprogress", (e) => {
        progress = (e as CustomEvent<number>).detail;
        current?.setProgress?.(progress);
        pick.style.opacity = String(1 - Math.min(1, progress * 6));
        pick.style.visibility = progress > 0.17 ? "hidden" : "";
    });

    const tabs = WORLDS.map((w) => {
        const b = document.createElement("button");
        b.type = "button";
        b.setAttribute("role", "tab");
        b.textContent = w.label;
        b.addEventListener("click", () => show(w.id));
        tabsEl.append(b);
        return b;
    });

    async function show(id: WorldId) {
        const mine = ++token;
        section!.dataset.world = id;
        current?.destroy();
        current = null;
        actionsEl.replaceChildren();
        WORLDS.forEach((w, i) => tabs[i].setAttribute("aria-selected", String(w.id === id)));
        hint.textContent = WORLDS.find((w) => w.id === id)!.hint;
        const url = new URL(location.href);
        url.searchParams.set("hero", id);
        history.replaceState(null, "", url);
        const world = await mountWorld(id, stage, photos, () => {});
        if (mine !== token) { world?.destroy(); return; }
        current = world;
        world?.setProgress?.(progress);
        for (const action of world?.actions ?? []) {
            const b = document.createElement("button");
            b.type = "button";
            b.textContent = action.label;
            const sync = () => action.pressed && b.setAttribute("aria-pressed", String(action.pressed()));
            sync();
            b.addEventListener("click", () => { action.run(); sync(); });
            actionsEl.append(b);
        }
    }

    section.dataset.world = asked;
    show(asked);
}
