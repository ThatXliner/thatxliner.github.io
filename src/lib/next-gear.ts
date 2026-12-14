import { bodies, lenses, type Body, type Lens } from "./gear/catalog";
import type { createStudio } from "./gear/scene";

type Connection = { saveData?: boolean; effectiveType?: string };

function lowData() {
    const connection = (navigator as Navigator & { connection?: Connection }).connection;
    return !!connection && (connection.saveData === true || /(^|-)2g$/.test(connection.effectiveType ?? ""));
}

/**
 * The gear viewer beside "In the bag.": the R7 and its zoom turn under the pointer, and a
 * row of the kit puts that body or lens in the studio. The models are about 10 MB, so they
 * load only as the stage nears the screen, and on Save-Data or 2G only when asked.
 */
export function initGear(stage: HTMLElement, kit: HTMLElement) {
    let body: Body = bodies[0];
    let lens: Lens = lenses[0];
    let studio: Awaited<ReturnType<typeof createStudio>> | undefined;
    let starting = false;
    const start = stage.querySelector<HTMLButtonElement>("[data-start-3d]")!;
    const status = stage.querySelector<HTMLElement>(".viewer-status")!;
    const name = stage.parentElement!.querySelector<HTMLElement>("[data-setup-name]")!;
    const photos = stage.parentElement!.querySelector<HTMLAnchorElement>("[data-setup-photos]")!;

    function show() {
        name.innerHTML = "";
        name.append(body.name, Object.assign(document.createElement("span"), { textContent: ` + ${lens.name}` }));
        const frames = kit.querySelector<HTMLElement>(`[data-body="${body.id}"]`)!.dataset.frames;
        photos.hidden = !frames;
        photos.textContent = `${frames} photos →`;
        kit.querySelectorAll<HTMLButtonElement>("[data-body], [data-lens]").forEach((row) =>
            row.setAttribute("aria-pressed", String(row.dataset.body === body.id || row.dataset.lens === lens.id)),
        );
        void studio?.select(body, lens);
    }

    async function load() {
        if (starting || studio) return;
        starting = true;
        start.hidden = false;
        start.disabled = true;
        start.textContent = "Loading 3D…";
        stage.dataset.loading = "";
        try {
            const { createStudio } = await import("./gear/scene");
            studio = await createStudio(stage, body, lens, { breathingRoom: 1.06 });
            await studio.select(body, lens);
            stage.dataset.live = "";
            stage.querySelector(".n-stage-poster")?.remove();
            start.hidden = true;
        } catch (error) {
            console.error("The gear viewer could not start", error);
            status.textContent = "3D could not load here.";
            status.hidden = false;
            start.disabled = false;
            start.textContent = "Try 3D again";
        } finally {
            starting = false;
            delete stage.dataset.loading;
        }
    }

    kit.addEventListener("click", (event) => {
        const row = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-body], [data-lens]");
        if (!row) return;
        if (row.dataset.body) body = bodies.find((b) => b.id === row.dataset.body)!;
        if (row.dataset.lens) lens = lenses.find((l) => l.id === row.dataset.lens)!;
        row.scrollIntoView({ block: "nearest", inline: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        show();
        void load();
    });
    start.addEventListener("click", load);
    show();

    if (lowData()) {
        start.hidden = false;
        return;
    }
    const near = new IntersectionObserver(
        ([entry]) => {
            if (!entry.isIntersecting) return;
            near.disconnect();
            void load();
        },
        { rootMargin: "400px 0px" },
    );
    near.observe(stage);
}
