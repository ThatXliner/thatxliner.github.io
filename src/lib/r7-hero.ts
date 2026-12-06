import * as THREE from "three";
import { bodies, lenses } from "./gear/catalog";
import { loadModelLibrary } from "./gear/models";
import { studioEnvironment } from "./gear/studio";

/** Where the camera is focused: following the pointer, or locked onto something on the page. */
type Focus = { kind: "free"; x: number; y: number } | { kind: "locked"; el: HTMLElement };

interface Callout {
    el: HTMLElement;
    /** The point on the camera this label belongs to, in the rig's space. */
    anchor: THREE.Vector3;
    /** The part that can come between this label's point and you. */
    blocker: THREE.Object3D;
}

/** How the camera is drawn: lit and shaded as it is, or printed as halftone dots in one ink. */
type Look = { kind: "photo" } | { kind: "halftone"; ink: THREE.Color };

/**
 * Redraws the lit render as dots on a 45° screen, the way a print does. Each dot's area
 * tracks the brightness under it, so midtones keep their weight instead of going grey.
 */
function halftonePass(source: THREE.Texture, ink: THREE.Color) {
    const material = new THREE.ShaderMaterial({
        transparent: true,
        depthTest: false,
        uniforms: {
            source: { value: source },
            ink: { value: ink },
            size: { value: new THREE.Vector2(1, 1) },
            cell: { value: 7 },
        },
        vertexShader: /* glsl */ `
            varying vec2 vUv;
            void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
        `,
        fragmentShader: /* glsl */ `
            uniform sampler2D source;
            uniform vec3 ink;
            uniform vec2 size;
            uniform float cell;
            varying vec2 vUv;
            const float TURN = 0.7853982;
            void main() {
                vec2 px = vUv * size;
                mat2 rot = mat2(cos(TURN), -sin(TURN), sin(TURN), cos(TURN));
                vec2 grid = rot * px / cell;
                vec2 centre = (floor(grid) + 0.5) * cell;
                vec2 at = (transpose(rot) * centre) / size;
                vec4 c = texture2D(source, at);
                float lum = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
                // Edges print dense, the way an engraver cuts a contour: ring steps, buttons and
                // lettering survive even where the paint around them is black.
                vec2 o = vec2(cell * 0.6) / size;
                float l1 = dot(texture2D(source, at + vec2(o.x, 0.0)).rgb, vec3(0.333));
                float l2 = dot(texture2D(source, at - vec2(o.x, 0.0)).rgb, vec3(0.333));
                float l3 = dot(texture2D(source, at + vec2(0.0, o.y)).rgb, vec3(0.333));
                float l4 = dot(texture2D(source, at - vec2(0.0, o.y)).rgb, vec3(0.333));
                float contour = length(vec2(l1 - l2, l3 - l4));
                lum = max(lum, contour * 4.0);
                // Below the floor is paper: no stray dots on the empty page.
                float tone = smoothstep(0.015, 0.05, lum) * clamp(pow(lum, 0.5), 0.0, 1.0);
                float radius = sqrt(tone) * 0.7;
                float d = length(fract(grid) - 0.5);
                float aa = fwidth(d);
                float a = 1.0 - smoothstep(radius - aa, radius + aa, d);
                a *= step(0.001, radius);
                gl_FragColor = vec4(ink * a, a);
            }
        `,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    const scene = new THREE.Scene();
    scene.add(quad);
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    return { scene, camera, material };
}

/** Exponential approach that behaves the same at 60 and 120 Hz. */
const approach = (from: number, to: number, rate: number, dt: number) => to + (from - to) * Math.exp(-rate * dt);

/**
 * The R7 in the hero. Its lens follows what it is focused on: the pointer, or the link
 * or line of type under it, which the AF frame locks onto. Clicking takes a picture.
 */
export async function initR7Hero(hero: HTMLElement, look: Look = { kind: "photo" }) {
    const canvas = hero.querySelector<HTMLCanvasElement>("[data-r7-canvas]")!;
    const frame = hero.querySelector<HTMLElement>("[data-af]")!;
    const counter = hero.querySelector<HTMLElement>("[data-frames]")!;
    const flash = hero.querySelector<HTMLElement>("[data-flash]")!;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "off";
    const touch = matchMedia("(pointer: coarse)").matches;
    const small = touch || innerWidth < 760;

    const factory = await loadModelLibrary(["r7", "adapter", "28-135"], undefined, small);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2));
    renderer.toneMapping = THREE.AgXToneMapping;
    // Dots need light to exist: black metal that reads fine shaded is empty paper in print.
    if (look.kind === "halftone") renderer.toneMappingExposure = 2.2;
    const scene = new THREE.Scene();
    scene.environment = studioEnvironment(renderer).texture;
    // Print wants hard light: a dense lit side, an empty shadow side, a rim to hold the edge.
    const printed = look.kind === "halftone";
    scene.environmentIntensity = printed ? 0.5 : 0.75;
    const lights = printed
        ? ([
              ["#ffffff", 120, -5, 5, 6],
              ["#ffffff", 70, 6, 3, -3],
              ["#ffffff", 10, 2, -3, 6],
          ] as const)
        : ([
              ["#fff4e6", 46, -4, 4, 6],
              ["#f4f6ff", 40, 3, 3, -5],
              ["#ffd9c2", 26, 5, 1, 3],
          ] as const);
    for (const [color, intensity, x, y, z] of lights) {
        const light = new THREE.SpotLight(color, intensity, 30, Math.PI / 3, 0.8, 2);
        light.position.set(x, y, z);
        scene.add(light, light.target);
    }

    const rig = new THREE.Group();
    const body = factory.body(bodies.find((b) => b.id === "r7")!);
    const adapter = factory.adapter();
    const lens = factory.lens(lenses.find((l) => l.id === "28-135")!);
    adapter.position.z = 0.53;
    lens.position.z = 0.53 - 0.088 + 24 / 55;
    rig.add(body, adapter, lens);
    rig.updateMatrixWorld(true);
    const whole = new THREE.Box3().setFromObject(rig);
    const centre = whole.getCenter(new THREE.Vector3());
    rig.position.sub(centre);
    const bodyBox = new THREE.Box3().setFromObject(body).translate(centre.clone().negate());
    const lensBox = new THREE.Box3().setFromObject(lens).translate(centre.clone().negate());
    const pivot = new THREE.Group();
    pivot.add(rig);
    scene.add(pivot);

    // Each label sits on the surface itself: a ray dropped onto the part at a chosen spot
    // on its footprint, kept where it hits.
    pivot.updateMatrixWorld(true);
    const ray = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0), back = new THREE.Vector3(0, 0, -1);
    function onSurface(part: THREE.Object3D, origin: THREE.Vector3, direction: THREE.Vector3) {
        ray.set(origin, direction);
        const hit = ray.intersectObject(part, true)[0];
        if (!hit) return null;
        return { anchor: rig.worldToLocal(hit.point.clone()) };
    }
    // The lens's own box is lopsided by its switch panel; the front glass gives the true axis.
    let glassMesh: THREE.Object3D = lens;
    lens.traverse((o) => o.name.endsWith("| Optical glass") && (glassMesh = o));
    const glassBox = new THREE.Box3().setFromObject(glassMesh);
    const axis = glassBox.getCenter(new THREE.Vector3());
    const lensRadius = (lensBox.max.y - lensBox.min.y) / 2;
    const spots = {
        // The front ring, low on the side nearest the headline.
        lens: onSurface(lens, new THREE.Vector3(axis.x - lensRadius * 0.62, axis.y - lensRadius * 0.62, 10), back),
        // The viewfinder hump, centred over the mount.
        body: onSurface(body, new THREE.Vector3(axis.x, 10, bodyBox.min.z * 0.5 + bodyBox.max.z * 0.5), down),
        // The shutter button, at the front of the grip.
        grip: onSurface(body, new THREE.Vector3(bodyBox.min.x * 0.86, 10, bodyBox.max.z * 0.55 + bodyBox.min.z * 0.45), down),
    };
    // Stand-ins for occlusion: the full meshes take 100ms+ to raycast, a cylinder and a box take none.
    // They live on their own layer, so the renderer never draws them.
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(lensRadius * 0.96, lensRadius * 0.96, lensBox.max.z - lensBox.min.z, 24).rotateX(Math.PI / 2));
    barrel.position.copy(rig.worldToLocal(new THREE.Vector3(axis.x, axis.y, (lensBox.min.z + lensBox.max.z) / 2)));
    const shell = new THREE.Mesh(new THREE.BoxGeometry(...bodyBox.getSize(new THREE.Vector3()).multiplyScalar(0.9).toArray()));
    shell.position.copy(rig.worldToLocal(bodyBox.getCenter(new THREE.Vector3())));
    for (const proxy of [barrel, shell]) {
        proxy.layers.set(1);
        rig.add(proxy);
    }
    const blockers = { lens: shell, body: barrel, grip: barrel };
    const callouts: Callout[] = Object.entries(spots).flatMap(([name, spot]) => {
        const el = hero.querySelector<HTMLElement>(`[data-callout="${name}"]`);
        return el && spot ? [{ el, ...spot, blocker: blockers[name as keyof typeof blockers] }] : [];
    });

    const camera = new THREE.PerspectiveCamera(26, 1, 0.01, 100);
    const lit = look.kind === "halftone" ? new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }) : null;
    const print = lit && look.kind === "halftone" ? halftonePass(lit.texture, look.ink) : null;
    let W = 1, H = 1, phone = false;
    function size() {
        const r = canvas.getBoundingClientRect();
        W = r.width || 1;
        H = r.height || 1;
        phone = W < H;
        renderer.setSize(W, H, false);
        if (lit && print) {
            const ratio = renderer.getPixelRatio();
            lit.setSize(Math.round(W * ratio), Math.round(H * ratio));
            print.material.uniforms.size.value.set(W * ratio, H * ratio);
            print.material.uniforms.cell.value = (phone ? 4 : 5) * ratio;
        }
        camera.aspect = W / H;
        camera.position.set(0, phone ? 1.2 : 0.9, phone ? 15 : 9.6);
        camera.lookAt(0, 0, 0);
        // The camera sits right of the headline on a wide screen, above it on a phone.
        camera.setViewOffset(W, H, phone ? 0 : -0.21 * W, phone ? 0.16 * H : 0.02 * H, W, H);
        camera.updateProjectionMatrix();
    }
    size();

    // The resting focus is the headline, so before you move, the camera is looking at the words.
    const headline = hero.querySelector<HTMLElement>("[data-af-rest]")!;
    let focus: Focus = { kind: "locked", el: headline };
    const box = { x: 0, y: 0, w: 0, h: 0 };
    const goal = { x: 0, y: 0, w: 0, h: 0 };
    let locked = true, primed = false;

    function measure() {
        if (focus.kind === "locked") {
            const r = focus.el.getBoundingClientRect();
            const pad = 12;
            goal.x = r.left - pad;
            goal.y = r.top - pad;
            goal.w = r.width + pad * 2;
            goal.h = r.height + pad * 2;
        } else {
            goal.w = 64;
            goal.h = 46;
            goal.x = focus.x - goal.w / 2;
            goal.y = focus.y - goal.h / 2;
        }
        if (!primed) {
            Object.assign(box, goal);
            primed = true;
        }
    }

    const focusables = [...hero.querySelectorAll<HTMLElement>("a, button, [data-af-target]")];
    if (!still && !touch) {
        addEventListener("pointermove", (e) => {
            const target = (e.target as Element | null)?.closest<HTMLElement>("a, button, [data-af-target]");
            const next: Focus = target && focusables.includes(target) ? { kind: "locked", el: target } : { kind: "free", x: e.clientX, y: e.clientY };
            if (next.kind !== focus.kind || (next.kind === "locked" && focus.kind === "locked" && next.el !== focus.el)) {
                // Refocusing: the frame drops its lock and confirms again when it lands.
                locked = false;
                frame.dataset.state = "hunting";
            }
            focus = next;
        });
        document.documentElement.addEventListener("pointerleave", () => {
            focus = { kind: "locked", el: headline };
            locked = false;
        });
    }
    for (const el of focusables) {
        el.addEventListener("focus", () => {
            focus = { kind: "locked", el };
            locked = false;
        });
    }

    let frames = 0;
    hero.addEventListener("click", (e) => {
        if ((e.target as Element).closest("a, button")) return;
        frames++;
        counter.textContent = String(frames).padStart(4, "0");
        if (still) return;
        flash.getAnimations().forEach((a) => a.cancel());
        flash.animate([{ opacity: 1 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }], { duration: 260, easing: "cubic-bezier(.2,.7,.2,1)" });
        kick = 1;
    });

    const aim = new THREE.Vector3(), ndc = new THREE.Vector3(), dir = new THREE.Vector3();
    const want = new THREE.Quaternion(), helper = new THREE.Object3D();
    const point = new THREE.Vector3(), toEye = new THREE.Vector3();
    const sight = new THREE.Raycaster();
    sight.layers.set(1);
    let kick = 0, last = performance.now(), visible = true;

    /** Where the lens should point: the frame's centre, pushed into the space between the camera and you. */
    function target(cx: number, cy: number) {
        const rect = canvas.getBoundingClientRect();
        ndc.set(((cx - rect.left) / W) * 2 - 1, -((cy - rect.top) / H) * 2 + 1, 0.5).unproject(camera);
        dir.copy(ndc).sub(camera.position).normalize();
        // The plane the lens tracks across sits a few units in front of the body.
        const t = (5.5 - camera.position.z) / dir.z;
        return aim.copy(camera.position).addScaledVector(dir, t);
    }

    function place() {
        const rect = canvas.getBoundingClientRect();
        for (const c of callouts) {
            point.copy(c.anchor);
            rig.localToWorld(point);
            point.project(camera);
            const x = rect.left + ((point.x + 1) / 2) * W;
            const y = rect.top + ((1 - point.y) / 2) * H - hero.getBoundingClientRect().top;
            c.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
            // Hidden when another part of the camera is between it and you.
            rig.localToWorld(point.copy(c.anchor));
            sight.set(camera.position, toEye.copy(point).sub(camera.position).normalize());
            sight.far = point.distanceTo(camera.position) - 0.02;
            c.el.toggleAttribute("data-shown", sight.intersectObject(c.blocker, false).length === 0);
        }
    }

    function tick(now: number) {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        measure();
        const rate = locked ? 18 : 11;
        box.x = approach(box.x, goal.x, rate, dt);
        box.y = approach(box.y, goal.y, rate, dt);
        box.w = approach(box.w, goal.w, rate, dt);
        box.h = approach(box.h, goal.h, rate, dt);
        const settled = Math.abs(box.x - goal.x) + Math.abs(box.y - goal.y) + Math.abs(box.w - goal.w) + Math.abs(box.h - goal.h) < 3;
        if (settled && !locked && focus.kind === "locked") {
            locked = true;
            frame.dataset.state = "locked";
        } else if (focus.kind === "free" && settled) frame.dataset.state = "free";
        const heroTop = hero.getBoundingClientRect().top;
        frame.style.transform = `translate3d(${box.x.toFixed(1)}px, ${(box.y - heroTop).toFixed(1)}px, 0)`;
        frame.style.width = `${box.w.toFixed(1)}px`;
        frame.style.height = `${box.h.toFixed(1)}px`;

        target(box.x + box.w / 2, box.y + box.h / 2);
        helper.position.set(0, 0, 0);
        helper.lookAt(aim);
        want.copy(helper.quaternion);
        if (still) pivot.quaternion.copy(want);
        else pivot.quaternion.slerp(want, 1 - Math.exp(-4.5 * dt));
        // A picture taken: the body dips a hair, the way a hand does when the shutter goes.
        kick = approach(kick, 0, 9, dt);
        pivot.position.y = -0.03 * kick;
        if (lit && print) {
            renderer.setRenderTarget(lit);
            renderer.clear();
            renderer.render(scene, camera);
            renderer.setRenderTarget(null);
            renderer.render(print.scene, print.camera);
        } else renderer.render(scene, camera);
        place();
        if (visible && !still) requestAnimationFrame(tick);
    }

    new IntersectionObserver(([entry]) => {
        const was = visible;
        visible = entry.isIntersecting;
        if (visible && !was && !still) {
            last = performance.now();
            requestAnimationFrame(tick);
        }
    }).observe(hero);
    addEventListener("resize", () => {
        size();
        if (still) tick(performance.now());
    });
    if (still) {
        // Settle once on the headline and stay there.
        tick(performance.now());
        document.fonts.ready.then(() => tick(performance.now()));
    } else requestAnimationFrame(tick);
    frame.dataset.state = "locked";
    hero.classList.add("is-loaded");
    setTimeout(() => hero.classList.add("is-settled"), 1800);
}
