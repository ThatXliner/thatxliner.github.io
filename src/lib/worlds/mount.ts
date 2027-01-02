import type { World, WorldContext } from "./gl";
import type { Photo } from "./darkroom";

export const WORLDS = [
    { id: "window", label: "Window", hint: "Drag to wipe the glass" },
    { id: "darkroom", label: "Darkroom", hint: "Stir the developer, or grab the rim to rock the tray" },
    { id: "sound", label: "Sound", hint: "Touch the water to play it" },
    { id: "pond", label: "Pond", hint: "Tap the water to feed the ducks" },
] as const;

export type WorldId = (typeof WORLDS)[number]["id"];
export const isWorld = (id: string | null): id is WorldId => WORLDS.some((w) => w.id === id);

/** Starts world `id` on a fresh canvas inside `stage`, replacing whatever was there. */
export async function mountWorld(id: WorldId, stage: HTMLElement, photos: { prints: Photo[]; views: Photo[] }, onInteract: () => void): Promise<World | null> {
    const style = getComputedStyle(document.documentElement);
    const serif = style.getPropertyValue("--font-serif").trim() || "Georgia, serif";
    const sans = style.getPropertyValue("--font-sans").trim() || "system-ui, sans-serif";
    await Promise.all([document.fonts.load(`italic 500 200px ${serif}`), document.fonts.load(`400 24px ${sans}`)]).catch(() => {});
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "off";

    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    stage.replaceChildren(canvas);

    if (id === "pond") {
        const { startPond } = await import("../pond");
        const pond = await startPond(canvas, { onFed: onInteract });
        if (!pond) return null;
        let dusk = false, scrolledDusk = false;
        return {
            destroy: pond.destroy,
            setProgress: (p) => {
                const on = p > 0.25;
                if (on !== scrolledDusk) { scrolledDusk = on; pond.setDusk(on || dusk); }
            },
            actions: [{ label: "Dusk", run: () => { dusk = !dusk; pond.setDusk(dusk); }, pressed: () => dusk }],
        };
    }
    const gl = canvas.getContext("webgl2", { antialias: true, alpha: false });
    if (!gl || !(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"))) return null;
    const ctx: WorldContext = { canvas, gl, vao: gl.createVertexArray()!, reduced, serif, sans, onInteract };
    if (id === "darkroom") return (await import("./darkroom")).startDarkroom(ctx, photos.prints);
    if (id === "window") return (await import("./window")).startWindow(ctx, photos.views);
    return (await import("./sound")).startSound(ctx);
}
