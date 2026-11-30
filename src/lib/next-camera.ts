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
 * the gear viewer. It starts as an exploded view and locks together as you scroll:
 * body shells first, then the adapter, then the lens, its glass and baffles last.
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
    const pivot = new THREE.Group();
    scene.remove(rig);
    pivot.add(rig);
    scene.add(pivot);

    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    function size() {
        const { width, height } = canvas.getBoundingClientRect();
        if (!width || !height) return;
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
    }
    size();

    const spot = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();
    let lastP = -1;
    function render() {
        const r = section.getBoundingClientRect();
        const pin = animate ? clamp(-r.top / Math.max(1, r.height - innerHeight)) : 1;
        // Enter from below the fold too, so the parts are already drifting when the section pins.
        const enter = animate ? clamp(1 - r.top / innerHeight) : 1;
        const p = clamp(enter * 0.25 + pin * 0.95);
        if (p === lastP) return;
        lastP = p;
        const together = clamp((p - 0.05) / 0.7);
        for (const part of parts) {
            const t = smooth(clamp((together - part.start) / 0.45));
            const apart = 1 - t;
            spot.copy(part.home).addScaledVector(part.away, apart);
            part.object.position.copy(spot);
            e.set(part.spin.x * apart, part.spin.y * apart, part.spin.z * apart);
            q.setFromEuler(e);
            part.object.quaternion.copy((part.object.userData.home ??= part.object.quaternion.clone())).premultiply(q);
        }
        // A three-quarter view, turning to show the lens and then the grip.
        pivot.rotation.set(0.12, 0.95 - easeOut(p) * 1.35, 0);
        // Wide while the parts are scattered, pushing in as they lock together.
        const near = camera.aspect < 1 ? 12 : 8.6, far = camera.aspect < 1 ? 19 : 15;
        const distance = far + (near - far) * smooth(together);
        camera.position.set(0, distance * 0.13, distance);
        camera.lookAt(0, 0, 0);
        renderer.render(scene, camera);
    }
    for (const part of parts) part.object.userData.home = part.object.quaternion.clone();
    render();
    addEventListener("scroll", () => requestAnimationFrame(render), { passive: true });
    addEventListener("resize", () => {
        size();
        lastP = -1;
        render();
    });
    section.classList.add("is-loaded");
}
