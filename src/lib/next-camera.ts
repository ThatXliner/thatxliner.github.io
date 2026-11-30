import * as THREE from "three";
import { bodies, lenses } from "./gear/catalog";
import { loadModelLibrary } from "./gear/models";
import { studioEnvironment } from "./gear/studio";

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (t: number) => t * t * (3 - 2 * t);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

interface Part {
    object: THREE.Object3D;
    home: THREE.Vector3;
    away: THREE.Vector3;
    spin: THREE.Euler;
    /** Where in the assembly this part starts moving, 0 to 1. */
    start: number;
}

/**
 * The R7 with the adapter and the 28-135mm, the same models and studio light as
 * the gear viewer. It starts as an exploded view and locks together as you scroll,
 * body shells first, then the adapter, then the lens. Then it turns to face you, you go
 * into the lens, and the shutter takes the photograph that opens the next section.
 */
export async function initCamera(section: HTMLElement, canvas: HTMLCanvasElement, animate: boolean) {
    const r7 = bodies.find((b) => b.id === "r7")!;
    const zoom = lenses.find((l) => l.id === "28-135")!;
    const small = matchMedia("(pointer: coarse)").matches || innerWidth < 760;
    const factory = await loadModelLibrary(["r7", "adapter", "28-135"], undefined, small);

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.25 : 1.75));
    renderer.toneMapping = THREE.AgXToneMapping;
    const scene = new THREE.Scene();
    const env = studioEnvironment(renderer);
    scene.environment = env.texture;
    scene.environmentIntensity = 0.7;
    for (const [color, intensity, x, y, z] of [
        ["#fff4e6", 40, -3, 4, 5],
        ["#f4f6ff", 50, -3, 3, -5],
        ["#ffd9c2", 30, 4, 2, 2],
    ] as const) {
        const light = new THREE.SpotLight(color, intensity, 30, Math.PI / 3, 0.8, 2);
        light.position.set(x, y, z);
        light.target.position.set(0, 0, 0.8);
        scene.add(light, light.target);
    }

    const rig = new THREE.Group();
    scene.add(rig);
    const body = factory.body(r7);
    const adapter = factory.adapter();
    const lens = factory.lens(zoom);
    adapter.position.z = 0.53;
    lens.position.z = 0.53 - 0.088 + 24 / 55;
    rig.add(body, adapter, lens);
    rig.updateMatrixWorld(true);
    const glass = new THREE.Box3().setFromObject(lens);

    // Every mesh becomes a part, positioned in the rig's space so it can move on its own.
    const parts: Part[] = [];
    const bodyCentre = new THREE.Box3().setFromObject(body).getCenter(new THREE.Vector3());
    const collect = (group: THREE.Object3D, kind: "body" | "adapter" | "lens") => {
        const meshes: THREE.Mesh[] = [];
        group.traverse((o) => o instanceof THREE.Mesh && meshes.push(o));
        const centres = meshes.map((m) => new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3()));
        // Optical parts leave along the axis, in the order they sit in the barrel.
        const order = centres.map((c, i) => ({ c, i })).sort((a, b) => a.c.z - b.c.z).map((x) => x.i);
        meshes.forEach((mesh, i) => {
            const rank = order.indexOf(i) / Math.max(1, meshes.length - 1);
            const home = mesh.getWorldPosition(new THREE.Vector3());
            const quaternion = mesh.getWorldQuaternion(new THREE.Quaternion());
            const scale = mesh.getWorldScale(new THREE.Vector3());
            rig.attach(mesh);
            mesh.position.copy(home);
            mesh.quaternion.copy(quaternion);
            mesh.scale.copy(scale);
            let away: THREE.Vector3, start: number;
            if (kind === "body") {
                const out = centres[i].clone().sub(bodyCentre);
                if (out.lengthSq() < 1e-4) out.set(0, 0, -1);
                away = out.normalize().multiplyScalar(0.9 + Math.random() * 0.8).add(new THREE.Vector3(0, 0, -0.6));
                start = Math.random() * 0.25;
            } else if (kind === "adapter") {
                away = new THREE.Vector3(0, 0, 1.4 + rank * 0.8);
                start = 0.3 + rank * 0.1;
            } else {
                away = new THREE.Vector3(0, 0, 1.6 + rank * 2.2);
                start = 0.42 + (1 - rank) * 0.3;
            }
            parts.push({
                object: mesh,
                home,
                away,
                spin: new THREE.Euler((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5, kind === "lens" ? (Math.random() - 0.5) * 1.6 : (Math.random() - 0.5) * 0.4),
                start,
            });
        });
    };
    collect(body, "body");
    collect(adapter, "adapter");
    collect(lens, "lens");
    rig.remove(body, adapter, lens);

    // Centre the assembled camera on its own middle.
    const assembled = new THREE.Box3().setFromObject(rig);
    const centre = assembled.getCenter(new THREE.Vector3());
    rig.position.sub(centre);
    // The middle of the front element, where the push into the lens ends.
    const front = new THREE.Vector3((glass.min.x + glass.max.x) / 2, (glass.min.y + glass.max.y) / 2, glass.max.z).sub(centre);
    const pivot = new THREE.Group();
    scene.remove(rig);
    pivot.add(rig);
    scene.add(pivot);

    const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
    let W = 1, H = 1;
    function size() {
        const { width, height } = canvas.getBoundingClientRect();
        if (!width || !height) return;
        W = width;
        H = height;
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
    }
    size();

    const lensView = section.querySelector<HTMLElement>("[data-lens]");
    const spot = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();
    const eye = new THREE.Vector3(), aim = new THREE.Vector3(), wide = new THREE.Vector3();
    let lastS = -1;
    /**
     * One scroll position, s from 0 to 1, drives the whole section:
     * 0.05-0.35 the parts lock together, 0.3-0.5 the camera turns to face you,
     * 0.5-0.8 you go into the lens, and past 0.82 the shutter fires.
     */
    function render() {
        const r = section.getBoundingClientRect();
        const pin = clamp(-r.top / Math.max(1, r.height - innerHeight));
        // Enter from below the fold too, so the parts are already drifting when the section pins.
        const enter = clamp(1 - r.top / innerHeight);
        const s = animate ? clamp(enter * 0.15 + pin * 0.85) : 0.35;
        if (s === lastS) return;
        lastS = s;
        const together = clamp((s - 0.05) / 0.3);
        const turn = animate ? smooth(clamp((s - 0.3) / 0.2)) : 0;
        const push = clamp((s - 0.5) / 0.3) ** 2;
        for (const part of parts) {
            const t = smooth(clamp((together - part.start) / 0.45));
            const apart = 1 - t;
            spot.copy(part.home).addScaledVector(part.away, apart);
            part.object.position.copy(spot);
            e.set(part.spin.x * apart, part.spin.y * apart, part.spin.z * apart);
            q.setFromEuler(e);
            part.object.quaternion.copy(part.object.userData.home).premultiply(q);
        }
        // A three-quarter view that settles square-on, the lens pointing at you.
        const toFront = 1 - smooth(clamp(s / 0.5));
        pivot.rotation.set(0.12 * toFront, 0.95 * toFront, 0);

        // Wide while the parts are scattered, pushing in as they lock together.
        const phone = camera.aspect < 1;
        const near = phone ? 17 : 8.6, far = phone ? 27 : 15;
        const distance = far + (near - far) * smooth(together);
        wide.set(0, distance * 0.13, distance);
        // Square-on to the lens, then straight down its axis to the glass.
        eye.set(front.x, front.y, front.z + (phone ? 9 : 5.5) * (1 - push) + 0.02);
        camera.position.lerpVectors(wide, eye, turn);
        aim.set(front.x * turn, front.y * turn, 0);
        camera.lookAt(aim);
        // Beside the copy at first: right of it on a wide screen, above it on a phone.
        const shift = 1 - turn;
        camera.setViewOffset(W, H, phone ? 0 : -0.14 * W * shift, phone ? 0.17 * H * shift : 0, W, H);

        section.style.setProperty("--turn", turn.toFixed(3));
        section.style.setProperty("--dark", smooth(clamp((push - 0.55) / 0.4)).toFixed(3));
        if (lensView) {
            if (s > 0.82) lensView.dataset.fired = "";
            else if (s < 0.79) delete lensView.dataset.fired;
        }
        renderer.render(scene, camera);
    }
    for (const part of parts) part.object.userData.home = part.object.quaternion.clone();
    render();
    addEventListener("scroll", () => requestAnimationFrame(render), { passive: true });
    addEventListener("resize", () => {
        size();
        lastS = -1;
        render();
    });
    section.classList.add("is-loaded");
}
