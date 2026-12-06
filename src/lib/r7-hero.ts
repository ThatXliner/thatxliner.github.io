import * as THREE from "three";
import { bodies, lenses } from "./gear/catalog";
import { loadModelLibrary } from "./gear/models";
import { studioEnvironment } from "./gear/studio";
import { pinLabels, placeLabels } from "./gear/labels";
import { createAfFrame } from "./af-frame";
import { lifetime, motionEnabled } from "./motion";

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
    const counter = hero.querySelector<HTMLElement>("[data-frames]")!;
    const flash = hero.querySelector<HTMLElement>("[data-flash]")!;
    const still = !motionEnabled();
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
    const pivot = new THREE.Group();
    pivot.add(rig);
    scene.add(pivot);

    const labelLayer = hero.querySelector<HTMLElement>("[data-r7-labels]")!;
    const labels = pinLabels(labelLayer, rig, body, lens);
    if (touch) labelLayer.querySelector('[data-callout="grip"] b')!.textContent = "Tap anywhere";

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
    const focus = { x: 0, y: 0 };
    const af = createAfFrame({
        targets: "a, button, [data-af-target], [data-af-rest]",
        rest: headline,
        signal: lifetime(),
        onMove: (x, y) => {
            focus.x = x;
            focus.y = y;
        },
    });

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

    function tick(now: number) {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        target(focus.x, focus.y);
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
        placeLabels(labels, rig, camera, W, H);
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
        document.fonts.ready.then(() => {
            af.refresh();
            tick(performance.now());
        });
    } else requestAnimationFrame(tick);
    hero.classList.add("is-loaded");
    setTimeout(() => labelLayer.classList.add("is-settled"), 1800);
}
