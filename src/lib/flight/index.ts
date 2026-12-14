import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { loadLaptop } from "./laptop";
import { createScreen } from "./screen";
import { createSound } from "./sound";
import { createStickers } from "./stickers";
import { approach, clamp01, easeOut, inOut, lerp, smooth, span, type ChapterId } from "./timeline";
import type { ScreenHint, Shot, WorldContext, WorldFrame, WorldInstance, WorldSound } from "./worlds/contract";
import { VARIANTS, type Stop, type VariantId } from "./worlds/registry";

/** Scroll smoothing: a critically damped spring, so each wheel notch changes acceleration, not speed. */
const SPRING = 42;
const DAMPING = 2 * Math.sqrt(SPRING);
/** Scroll progress spent at rest, opening the laptop, before the first flight. */
const INTRO = 0.06;
/**
 * Scroll progress over which one place thickens into cloud and the next thins out of it, half on
 * each side of the handover. The flight never stops: the laptop flies on through the cloud.
 */
const SEAM = 0.036;
/** The camera on the laptop while it's in the cloud between two places, so both places' shots meet it. */
const TRANSIT: Shot = { back: 1.45, up: 0.42, side: -0.55, ahead: 6, fov: 48 };
/** In the last world: flying to the landing, the dive into the photograph, the photo taking over. */
const ENDING = { landed: 0.5, dive: [0.55, 0.86] as const, photo: [0.84, 0.9] as const };
/** How far back the open display leans, so dives meet it square on. */
const SCREEN_LEAN = 0.35;
const UP = new THREE.Vector3(0, 1, 0);
const NO_KEYS = new Float32Array(52);

const loadImage = (src: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.decoding = "async";
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error(`Couldn't load ${src}`));
        img.src = src;
    });

/**
 * The cloud between two places, over the frame: patchy where it's thin, and pushing past the
 * camera so you feel the flight carry on through it.
 */
function createCloud() {
    const material = new THREE.ShaderMaterial({
        uniforms: { color: { value: new THREE.Color() }, cover: { value: 0 }, veil: { value: 1 }, time: { value: 0 }, aspect: { value: 1 } },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
        fragmentShader: /* glsl */ `
            uniform vec3 color; uniform float cover; uniform float veil; uniform float time; uniform float aspect;
            varying vec2 vUv;
            float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
            float noise(vec2 p) {
                vec2 i = floor(p), f = fract(p);
                f = f * f * (3.0 - 2.0 * f);
                return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
            }
            float fbm(vec2 p) {
                float s = 0.0, a = 0.5;
                for (int i = 0; i < 5; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; }
                return s;
            }
            void main() {
                vec2 q = (vUv - 0.5) * vec2(aspect, 1.0);
                // Two layers growing past the camera and trading places: an endless push in.
                float n = 0.0, w = 0.0;
                for (int k = 0; k < 2; k++) {
                    float f = fract(time * 0.3 + float(k) * 0.5);
                    float wk = sin(3.14159 * f);
                    n += wk * fbm(q * 2.2 * exp2(-2.0 * f) + float(k) * 7.3);
                    w += wk;
                }
                n /= w;
                float a = smoothstep(0.0, 0.22, cover * 1.6 - 0.3 - n * 0.75);
                // Lit tops and shadowed hollows, so it reads as cloud and not a fade.
                float lit = smoothstep(0.3, 0.75, n);
                vec3 body = mix(color, vec3(0.92, 0.93, 0.97), 0.45);
                vec3 c = mix(body * vec3(0.7, 0.73, 0.82), body * 1.15 + 0.05, lit);
                gl_FragColor = vec4(c, a * veil);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`,
    });
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));
    return { scene, camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), material };
}

/**
 * Draws a render target over the frame, tone-mapped like a normal render, at some opacity,
 * either as it is or printed as colour halftone dots on a 45° screen.
 */
function createPrint(texture: THREE.Texture) {
    const material = new THREE.ShaderMaterial({
        uniforms: { map: { value: texture }, opacity: { value: 1 }, dots: { value: 0 }, size: { value: new THREE.Vector2(1, 1) }, cell: { value: 7 }, paper: { value: new THREE.Color(0x07080a) } },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
        fragmentShader: /* glsl */ `
            uniform sampler2D map; uniform float opacity; uniform float dots; uniform vec2 size; uniform float cell; uniform vec3 paper;
            varying vec2 vUv;
            const float TURN = 0.7853982;
            void main() {
                vec3 c = texture2D(map, vUv).rgb;
                if (dots > 0.5) {
                    vec2 px = vUv * size;
                    mat2 rot = mat2(cos(TURN), -sin(TURN), sin(TURN), cos(TURN));
                    vec2 grid = rot * px / cell;
                    vec2 at = (transpose(rot) * ((floor(grid) + 0.5) * cell)) / size;
                    vec3 s = texture2D(map, at).rgb;
                    float lum = dot(s, vec3(0.2126, 0.7152, 0.0722));
                    float radius = sqrt(clamp(pow(lum, 0.6) * 1.15, 0.0, 1.0)) * 0.72;
                    float d = length(fract(grid) - 0.5);
                    float aa = fwidth(d);
                    float ink = 1.0 - smoothstep(radius - aa, radius + aa, d);
                    // Dots carry the colour under them, brightened so the hue survives the print.
                    vec3 hue = s / max(max(s.r, max(s.g, s.b)), 1e-3);
                    c = mix(paper, hue * min(1.0, lum * 3.0 + 0.35), ink);
                }
                gl_FragColor = vec4(c, opacity);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`,
    });
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));
    return { scene, camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), material };
}

/** Where the scroll has taken you: which world, how far through its share, how far down its path, the dive, and the cloud between places. */
interface Place {
    index: number;
    u: number;
    c: number;
    dive: number;
    /** 0 in the clear, 1 deep in the cloud at the handover to the next place. */
    cover: number;
    /** 0..1 across the whole handover, for blending the two places' fog. */
    across: number;
    /** 0..1 climbing or dropping toward the cloud at this place's end (it starts before the cloud does), and 1..0 settling out of it at its start. */
    leave: number;
    arrive: number;
}

/** The laptop's place and heading in a world. */
interface Pose {
    at: THREE.Vector3;
    /** Horizontal unit heading. */
    fwd: THREE.Vector3;
    /** The path's true tangent, for pitch. */
    tangent: THREE.Vector3;
}
const pose = (): Pose => ({ at: new THREE.Vector3(), fwd: new THREE.Vector3(), tangent: new THREE.Vector3() });

export async function initFlight(root: HTMLElement) {
    const canvas = root.querySelector<HTMLCanvasElement>("[data-world]")!;
    const cardEls = [...root.querySelectorAll<HTMLElement>("[data-card]")];
    const rail = [...root.querySelectorAll<HTMLButtonElement>("[data-goto]")];
    const soundButton = root.querySelector<HTMLButtonElement>("[data-sound]")!;
    const loader = root.querySelector<HTMLElement>("[data-loader]")!;
    const bar = root.querySelector<HTMLElement>("[data-progress]")!;
    const home = root.querySelector<HTMLElement>("[data-home]")!;
    const { model, billion, billionScreens, photo } = root.dataset as Record<string, string>;
    // The full-size photograph is only seen at the very end, so it loads last.
    const showPhoto = () => {
        const img = home.querySelector<HTMLImageElement>("img[data-src]");
        if (img && !img.src) img.src = img.dataset.src!;
    };
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const coarse = matchMedia("(pointer: coarse)").matches;
    const params = new URLSearchParams(location.search);
    const forced = params.get("at");
    const variantId = (params.get("worlds") ?? "literal") as VariantId;
    const look = params.get("look") === "mix" ? "mix" : "shaded";
    for (const button of root.querySelectorAll<HTMLButtonElement>("[data-variant]")) {
        const [key, value] = button.dataset.variant!.split("=");
        button.setAttribute("aria-pressed", String((key === "worlds" ? variantId : look) === value));
        button.addEventListener("click", () => {
            params.set(key, value);
            params.delete("at");
            location.search = params.toString();
        });
    }
    let stops: Stop[] = VARIANTS[variantId] ?? VARIANTS.literal;
    // ?solo=name flies one world on its own, for building and checking it.
    const solo = params.get("solo");
    if (solo) {
        const found = Object.values(VARIANTS)
            .flat()
            .find((s) => s.module.name === solo);
        if (found) stops = [found];
    }

    let renderer: THREE.WebGLRenderer;
    try {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    } catch {
        root.classList.add("is-static");
        showPhoto();
        return;
    }
    // Checking each shader for errors asks the driver synchronously, which waits on any compile
    // still running in parallel: a stall where a background world's first draw should be free.
    renderer.debug.checkShaderErrors = import.meta.env.DEV;
    renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1.5 : 2));
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    const environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
    const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 800);
    const portal = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    // On the laptop's display the render target reads bottom-up; its UVs expect top-down. (Only a
    // material's map honours repeat/offset, so the full-frame handoff below still samples it upright.)
    portal.texture.repeat.set(1, -1);
    portal.texture.offset.set(0, 1);
    const portalOnScreen = portal.texture;
    const frameTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    const print = createPrint(frameTarget.texture);
    const handoff = createPrint(portal.texture);
    const cloud = createCloud();

    // Only the laptop and the first world stand between the visitor and the first frame. The
    // photographs follow on their own, and the later worlds are built and compiled in the background
    // while the visitor is still in the opening (see `prepareRest` below).
    const images = {} as WorldContext["images"];
    // Fetched once the laptop is in, so they don't compete with it for the connection.
    const loadImages = () =>
        Promise.all([loadImage(billion), loadImage(photo), ...billionScreens.split("|").map(loadImage)]).then(([billionSite, homeward, ...screens]) =>
            Object.assign(images, { billionSite, homeward, billionScreens: screens }),
        );
    let imagesReady: Promise<unknown> = Promise.resolve();
    const screen = createScreen({
        get billion() {
            return images.billionSite;
        },
        get home() {
            return images.homeward;
        },
    });
    let ctx: WorldContext;
    const worlds: WorldInstance[] = [];
    try {
        const laptop = await loadLaptop(model, screen.texture, (f) => bar.style.setProperty("--done", String(f * 0.8)));
        ctx = { renderer, environment, laptop, images, mobile: coarse };
        imagesReady = loadImages();
        // ?at= jumps anywhere at once, so it waits for everything.
        if (forced !== null) await imagesReady;
        worlds.push(await stops[0].module.build(ctx));
    } catch (error) {
        console.error(error);
        root.classList.add("is-static");
        showPhoto();
        return;
    }
    const { laptop } = ctx;
    const display = laptop.display.material as THREE.MeshBasicMaterial;
    const glow = new THREE.PointLight(0x9fc0ff, 0, 0.9, 2);
    glow.position.set(0, 0.12, 0.12);
    laptop.root.add(glow);
    // The laptop draws in its own layer, so a halftoned world can be printed without it and the laptop laid on top, real.
    const LAPTOP_LAYER = 1;
    const stickers = createStickers(laptop, stops.flatMap((s) => (s.lid?.sticker ? [s.lid.sticker] : [])));
    laptop.root.traverse((o) => o.layers.set(LAPTOP_LAYER));

    const sound = createSound();
    let motorLevel = 0;
    const loud: WorldSound = {
        note: (m, v) => sound.key(m, v),
        tick: () => sound.tick(),
        chime: (m) => sound.chime(m),
        capture: (i) => sound.capture(i),
        motor: (level) => (motorLevel = Math.max(motorLevel, level)),
    };
    const quiet: WorldSound = { note() {}, tick() {}, chime() {}, capture() {}, motor() {} };

    // ---- the scroll, divided among the worlds ----
    const weights = stops.map((s) => s.weight ?? 1);
    const total = weights.reduce((a, b) => a + b, 0);
    const starts = weights.map((_, i) => INTRO + ((1 - INTRO) * weights.slice(0, i).reduce((a, b) => a + b, 0)) / total);
    const shareOf = (i: number) => ((1 - INTRO) * weights[i]) / total;
    function placeAt(p: number): Place {
        let index = 0;
        while (index < stops.length - 1 && p >= starts[index + 1]) index++;
        const u = p < INTRO ? 0 : clamp01((p - starts[index]) / shareOf(index));
        const half = SEAM / 2;
        const into = index < stops.length - 1 ? span(p, starts[index + 1] - half, starts[index + 1]) : 0;
        const outOf = index > 0 ? 1 - span(p, starts[index], starts[index] + half) : 0;
        const cover = smooth(Math.max(into, outOf));
        const across = into > 0 ? into / 2 : outOf > 0 ? 1 - outOf / 2 : 0;
        const leave = index < stops.length - 1 ? span(p, starts[index + 1] - SEAM * 1.6, starts[index + 1]) : 0;
        const arrive = index > 0 ? 1 - span(p, starts[index], starts[index] + SEAM * 1.2) : 0;
        if (worlds[index].ending) return { index, u, c: Math.sin((span(u, 0, ENDING.landed) * Math.PI) / 2), dive: inOut(span(u, ...ENDING.dive)), cover, across, leave, arrive };
        return { index, u, c: u, dive: 0, cover, across, leave, arrive };
    }
    const progressOf = (chapter: ChapterId) => {
        const i = stops.findIndex((s) => s.cards.some((k) => k.chapter === chapter));
        if (i < 0) return null;
        const card = stops[i].cards.find((k) => k.chapter === chapter)!;
        return starts[i] + Math.max(SEAM / 2 + 0.002, Math.min(0.98, card.from + 0.04) * shareOf(i));
    };

    // ---- input ----
    const steer = { pointer: 0, keys: 0, touching: false };
    addEventListener("pointermove", (e) => {
        if (e.pointerType === "mouse" || steer.touching) steer.pointer = (e.clientX / innerWidth) * 2 - 1;
    });
    addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse") return;
        steer.touching = true;
        steer.pointer = (e.clientX / innerWidth) * 2 - 1;
    });
    const release = () => (steer.touching = false);
    addEventListener("pointerup", release);
    addEventListener("pointercancel", release);
    addEventListener("keydown", (e) => {
        if (e.target instanceof HTMLElement && e.target.closest("a, button, input")) return;
        if (e.key === "ArrowLeft") steer.keys = Math.max(-1, steer.keys - 0.25);
        if (e.key === "ArrowRight") steer.keys = Math.min(1, steer.keys + 0.25);
    });

    const setSound = async (on: boolean) => {
        const now = await sound.set(on);
        soundButton.setAttribute("aria-pressed", String(now));
        soundButton.querySelector("[data-label]")!.textContent = now ? "Sound on" : "Sound off";
    };
    soundButton.addEventListener("click", () => void setSound(!sound.on));
    if (sound.remembered()) {
        // Browsers only start audio from a gesture: pick up the visitor's choice on their first one.
        soundButton.dataset.waiting = "";
        const resume = () => {
            delete soundButton.dataset.waiting;
            void setSound(true);
        };
        addEventListener("pointerdown", resume, { once: true });
        addEventListener("keydown", resume, { once: true });
    }

    const track = root.querySelector<HTMLElement>("[data-track]")!;
    const scrollable = () => Math.max(1, track.offsetHeight - innerHeight);
    const scrollP = () => (forced !== null ? Number(forced) : Math.min(1, Math.max(0, (scrollY - track.offsetTop) / scrollable())));
    const goTo = (p: number) => scrollTo({ top: track.offsetTop + p * scrollable(), behavior: reduced.matches ? "auto" : "smooth" });
    for (const button of rail) {
        button.addEventListener("click", () => {
            const target = button.dataset.goto!;
            const p = target === "top" ? 0 : target === "end" ? 1 : progressOf(target as ChapterId);
            if (p !== null) goTo(p);
        });
    }

    function resize() {
        renderer.setSize(innerWidth, innerHeight, false);
        camera.aspect = innerWidth / innerHeight;
        const w = renderer.domElement.width;
        const h = renderer.domElement.height;
        frameTarget.setSize(w, h);
        // The world through the screen only fills the frame as it fades out; half resolution is enough.
        portal.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
        const cell = 6 * renderer.getPixelRatio();
        print.material.uniforms.size.value.set(w, h);
        print.material.uniforms.cell.value = cell;
        handoff.material.uniforms.size.value.set(Math.ceil(w / 2), Math.ceil(h / 2));
        handoff.material.uniforms.cell.value = cell / 2;
    }
    addEventListener("resize", resize);
    resize();

    // ---- posing the laptop and the camera in a world ----
    const right = new THREE.Vector3();
    const lookAt = new THREE.Vector3();
    const basis = new THREE.Matrix4();
    const origin = new THREE.Vector3();
    function poseOn(world: WorldInstance, c: number, offset: number, out: Pose) {
        world.path.getPointAt(clamp01(c), out.at);
        world.path.getTangentAt(clamp01(Math.min(c, 0.999)), out.tangent);
        out.fwd.set(out.tangent.x, 0, out.tangent.z);
        if (out.fwd.lengthSq() < 1e-6) out.fwd.set(0, 0, -1);
        out.fwd.normalize();
        right.crossVectors(out.fwd, UP).normalize();
        out.at.addScaledVector(right, offset * world.steer);
        return out;
    }
    /** Turn the laptop to fly along `fwd`: the model's screen faces +z, so its back leads. */
    function aim(fwd: THREE.Vector3, pitch: number, bank: number) {
        laptop.root.quaternion.setFromRotationMatrix(basis.lookAt(origin, fwd, UP));
        laptop.tilt.rotation.set(pitch, 0, bank);
    }
    /** The camera for `shot`, riding with a laptop posed at `at`, trailing its steering by `lag`. */
    function shoot(shot: Shot, at: Pose, lag: number, cam: THREE.PerspectiveCamera, narrow: number, climb = 0) {
        right.crossVectors(at.fwd, UP).normalize();
        cam.position
            .copy(at.at)
            .addScaledVector(at.fwd, -shot.back * narrow)
            .addScaledVector(UP, shot.up * narrow)
            .addScaledVector(right, shot.side * narrow - lag);
        // The higher the camera, the more it looks down at the laptop rather than past it.
        const high = Math.max(0, shot.up * narrow - 0.15);
        lookAt
            .copy(at.at)
            .addScaledVector(at.fwd, shot.ahead)
            .addScaledVector(UP, -0.02 - high * 0.35 + climb * shot.ahead * 0.3)
            .addScaledVector(right, -lag * 0.7);
        cam.fov = shot.fov + (narrow > 1 ? 14 : 0);
        cam.updateProjectionMatrix();
        cam.lookAt(lookAt);
    }

    function draw(world: WorldInstance, cam: THREE.Camera, target: THREE.WebGLRenderTarget | null, printed: boolean, cover = 0) {
        world.scene.add(laptop.root);
        renderer.toneMappingExposure = world.exposure;
        cam.layers.enableAll();
        if (!printed && cover === 0) {
            renderer.setRenderTarget(target);
            renderer.render(world.scene, cam);
            return;
        }
        // The world (printed as halftone, or in cloud), then the laptop on top of it, real.
        cam.layers.set(0);
        if (printed) {
            renderer.setRenderTarget(frameTarget);
            renderer.render(world.scene, cam);
            print.material.uniforms.dots.value = 1;
            renderer.setRenderTarget(target);
            renderer.render(print.scene, print.camera);
        } else {
            renderer.setRenderTarget(target);
            renderer.render(world.scene, cam);
        }
        renderer.autoClear = false;
        const veil = (amount: number) => {
            cloud.material.uniforms.cover.value = cover;
            cloud.material.uniforms.veil.value = amount;
            renderer.render(cloud.scene, cloud.camera);
        };
        if (cover > 0) veil(1);
        cam.layers.set(LAPTOP_LAYER);
        const background = world.scene.background;
        world.scene.background = null;
        renderer.clearDepth();
        renderer.render(world.scene, cam);
        // A thinner veil over the laptop too: it's in the cloud, and it hides the change of light at the handover.
        if (cover > 0) veil(0.5 * cover);
        renderer.autoClear = true;
        world.scene.background = background;
        cam.layers.enableAll();
    }
    /** Thicken a world's own fog toward the cloud's colour, so it swallows the far things first. Returns the undo. */
    const fogColor = (world: WorldInstance, out: THREE.Color) =>
        out.copy(world.scene.fog?.color ?? (world.scene.background instanceof THREE.Color ? world.scene.background : out.setRGB(0.8, 0.8, 0.82)));
    function thicken(world: WorldInstance, cover: number, color: THREE.Color) {
        const fog = world.scene.fog;
        if (!fog || cover === 0) return () => {};
        const was = { color: fog.color.clone(), density: (fog as THREE.FogExp2).density, near: (fog as THREE.Fog).near, far: (fog as THREE.Fog).far };
        fog.color.lerp(color, cover);
        if (fog instanceof THREE.FogExp2) fog.density = was.density + cover ** 3 * 0.12;
        else if (fog instanceof THREE.Fog) {
            fog.near = lerp(was.near, 0.3, cover);
            fog.far = lerp(was.far, 5, cover * cover);
        }
        return () => {
            fog.color.copy(was.color);
            if (fog instanceof THREE.FogExp2) fog.density = was.density;
            else if (fog instanceof THREE.Fog) Object.assign(fog, { near: was.near, far: was.far });
        };
    }
    const seamA = new THREE.Color();
    const seamB = new THREE.Color();
    const transit: Shot = { ...TRANSIT };
    const toTransit = (shot: Shot, k: number) => {
        for (const key of ["back", "up", "side", "ahead", "fov"] as const) transit[key] = lerp(shot[key], TRANSIT[key], k);
        return transit;
    };
    const printed = (w: WorldInstance) => look === "mix" && !!w.halftone;

    // ---- the frame ----
    const here = pose();
    const frame: WorldFrame = { c: 0, t: 0, dt: 0, still: false, laptop: here.at, heading: here.fwd, speed: 0, sound: loud };
    const screenPos = new THREE.Vector3();
    const screenNormal = new THREE.Vector3();
    const screenBox = new THREE.Box3();
    const ahead = new THREE.Vector3();
    const lastAt = new THREE.Vector3();
    const restOffset = new THREE.Vector3();
    const rideOffset = new THREE.Vector3();
    const lidMiddle = new THREE.Vector3();
    /** How many worlds, from the first, are built and prepared. */
    let ready = 1;
    /** When the flight last moved under the visitor's scroll. */
    let moved = 0;
    /** As far as the scroll may go: to the edge of the cloud before the first world not yet ready. */
    const reach = () => (ready >= stops.length ? 1 : starts[ready] - SEAM / 2 - 1e-4);
    let p = Math.min(scrollP(), reach());
    let pv = 0;
    let x = 0;
    let lag = 0;
    let first = true;
    let lastIndex = -1;
    let paintTick = 0;
    let shot = false;
    let last = performance.now();
    let raf = 0;
    let t = 0;

    function render(now: number) {
        // Frames stop when the window is covered or the tab is put away, and visibility doesn't always say so.
        if (now - last > 2000) rewarm();
        const dt = Math.min((now - last) / 1000, 1 / 20);
        last = now;
        t += dt;
        const still = reduced.matches;
        const goal = Math.min(scrollP(), reach());
        if (Math.abs(goal - p) > 1e-4 || Math.abs(pv) > 1e-4) moved = now;
        if (forced !== null || still) {
            p = goal;
            pv = 0;
        } else {
            pv += (SPRING * (goal - p) - DAMPING * pv) * dt;
            p += pv * dt;
        }
        const { index, u, c, dive, cover, across, leave, arrive } = placeAt(p);
        const world = worlds[index];
        const ending = !!world.ending;

        // The opening: lid up, lift off the rest, camera from the opening view to the ride.
        const rest = index === 0 ? world.rest : undefined;
        const open = rest ? easeOut(span(p, 0.01, 0.035)) : 1;
        const lift = rest ? inOut(span(p, 0.026, INTRO)) : 1;
        const land = ending ? smooth(span(u, ENDING.landed - 0.16, ENDING.landed)) : 0;

        const steerTarget = THREE.MathUtils.clamp(steer.pointer + steer.keys, -1, 1) * lift * (1 - land) * (1 - dive);
        const prevX = x;
        x = first ? steerTarget : approach(x, steerTarget, 2.2, dt);
        const vx = ((x - prevX) * world.steer) / Math.max(dt, 1e-3);
        // The camera follows the steering a beat late, like a follow car.
        lag = first ? 0 : approach(lag, x * world.steer * 0.3, 1.6, dt);

        poseOn(world, c, x, here);
        if (rest && lift < 1) {
            here.at.lerpVectors(rest.laptop, here.at, lift);
            here.fwd.lerpVectors(rest.heading, here.fwd, lift).normalize();
        }
        here.at.y += still ? 0 : Math.sin(t * 0.9) * 0.003 * lift * (1 - dive) * (1 - land);
        // Climbing into the cloud at a place's end, or dropping out of it at the next one's start.
        const rise = stops[index].rise;
        here.at.y += (rise?.out ?? 0) * leave * leave + (rise?.in ?? 0) * arrive * arrive;
        const climb = 0.7 * (Math.sign(rise?.out ?? 0) * leave - Math.sign(rise?.in ?? 0) * arrive);
        const speed = index === lastIndex ? here.at.distanceTo(lastAt) / Math.max(dt, 1e-3) : 0;
        lastAt.copy(here.at);
        lastIndex = index;
        laptop.root.position.copy(here.at);
        const pitch = (THREE.MathUtils.clamp(-here.tangent.y * 0.6 - climb * 0.5, -0.4, 0.4) - 0.08) * lift * (1 - land) * (1 - dive) * (1 - cover);
        const bank = still ? 0 : approach(laptop.tilt.rotation.z, THREE.MathUtils.clamp(-vx * 0.35, -0.1, 0.1) * lift, 3, dt);
        aim(here.fwd, pitch, bank);
        laptop.setLid(open);
        glow.intensity = open * 0.6;
        // Each place leaves its sticker on the lid, and the camera swings round to watch it land.
        for (const [j, stop] of stops.entries()) {
            if (!stop.lid?.sticker) continue;
            const k = j < index ? 1 : j > index ? 0 : span(u, stop.lid.at - 0.02, stop.lid.at + 0.035);
            if (stickers.set(stop.lid.sticker, k) && !still) loud.tick();
        }
        const beat = p < INTRO ? undefined : stops[index].lid?.at;
        const lidView = beat === undefined ? 0 : smooth(span(u, beat - 0.13, beat - 0.04)) * (1 - smooth(span(u, beat + 0.07, beat + 0.15)));

        Object.assign(frame, { c, t, dt, still, speed, sound: loud });
        motorLevel *= Math.exp(-6 * dt);
        const hint: ScreenHint = world.update(frame);

        // Camera: the opening view, the ride, the dive into the screen.
        const narrow = camera.aspect < 0.8 ? 1.5 : 1;
        shoot(toTransit(world.shot(c), cover), here, lag, camera, narrow, climb * (1 - cover));
        // Ride up with the laptop at the opening's distance, and drop back to the chase only once it
        // has climbed clear: the rest sits inside the piano's case, so a camera pulled back early
        // ends up outside it, looking at the wall.
        const chase = rest ? inOut(span(p, 0.05, INTRO + 0.014)) : 1;
        if (rest && chase < 1) {
            // Blend the camera's offset from the laptop, not its place in the room, so the laptop
            // stays in frame however far it flies to reach the path.
            restOffset.subVectors(rest.camera, rest.laptop);
            rideOffset.subVectors(camera.position, here.at);
            camera.position.copy(here.at).add(restOffset.lerp(rideOffset, chase));
            restOffset.subVectors(rest.target, rest.laptop);
            rideOffset.subVectors(lookAt, here.at);
            ahead.copy(here.at).add(restOffset.lerp(rideOffset, chase));
            camera.fov = lerp(38 + (narrow > 1 ? 14 : 0), camera.fov, chase);
            camera.updateProjectionMatrix();
            camera.lookAt(ahead);
        }
        if (lidView > 0) {
            // Round the laptop on the side the camera already rides, to a three-quarter view of the lid's back.
            laptop.root.updateMatrixWorld(true);
            stickers.middle(lidMiddle);
            rideOffset.subVectors(camera.position, here.at);
            right.crossVectors(here.fwd, UP);
            rideOffset.applyAxisAngle(UP, Math.PI * 0.8 * lidView * (rideOffset.dot(right) > 0 ? 1 : -1));
            rideOffset.setLength(lerp(rideOffset.length(), 0.85, lidView));
            rideOffset.y = lerp(rideOffset.y, 0.24, lidView);
            camera.position.copy(here.at).add(rideOffset);
            camera.fov = lerp(camera.fov, 42, lidView);
            camera.updateProjectionMatrix();
            camera.lookAt(ahead.copy(lookAt).lerp(lidMiddle, lidView));
        }
        if (dive > 0) {
            // Square on to the display, stopping where it covers the frame.
            laptop.root.updateMatrixWorld(true);
            screenBox.setFromObject(laptop.display).getCenter(screenPos);
            screenNormal.set(0, Math.sin(SCREEN_LEAN), Math.cos(SCREEN_LEAN)).applyQuaternion(laptop.root.quaternion);
            const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
            const fill = Math.min((0.5 * 0.19) / tan, (0.5 * 0.29) / (tan * camera.aspect));
            ahead.copy(lookAt);
            camera.position.lerp(screenPos.clone().addScaledVector(screenNormal, fill), dive);
            camera.lookAt(ahead.lerp(screenPos, dive));
        }

        display.map = screen.texture;
        if ((paintTick = (paintTick + 1) % 2) === 0) screen.paint({ id: hint.screen, c, t, wake: open, keys: NO_KEYS, joined: hint.joined ?? 0, captured: hint.captured ?? 0 });

        // In the cloud between two places, its colour runs from one place's fog to the next's.
        const before = across < 0.5 ? world : worlds[index - 1];
        const after = across < 0.5 ? worlds[index + 1] : world;
        if (cover > 0) {
            fogColor(before, seamA).lerp(fogColor(after, seamB), smooth(across));
            cloud.material.uniforms.color.value.copy(seamA);
            cloud.material.uniforms.time.value = p * 40 + t * 0.15;
            cloud.material.uniforms.aspect.value = camera.aspect;
        }
        const undo = thicken(world, cover, seamA);
        draw(world, camera, null, printed(world), cover);
        undo();

        // The photograph takes over the frame as the screen fills it; the shutter fires once.
        const reveal = ending ? span(u, ...ENDING.photo) : 0;
        home.style.setProperty("--reveal", reveal.toFixed(3));
        home.toggleAttribute("data-visible", reveal > 0);
        home.toggleAttribute("data-shown", reveal > 0.99);
        if (reveal > 0.5 && !shot) {
            shot = true;
            sound.shutter();
        } else if (reveal < 0.1) shot = false;

        sound.update({ index, speed, lift, open, stretch: span(p, 0.03, INTRO), dive: Math.max(dive, cover), motor: motorLevel });

        const cards = stops[index].cards;
        for (const card of cardEls) {
            const which = card.dataset.card;
            const on = which === "intro" ? p < 0.022 : lift > 0.9 && dive < 0.12 && cover < 0.05 && lidView < 0.2 && reveal === 0 && cards.some((k) => k.chapter === which && c >= k.from && c < k.to);
            card.toggleAttribute("data-on", on);
        }
        const current = p < INTRO ? null : reveal > 0.5 ? "end" : (cards.find((k) => c >= k.from && c < k.to)?.chapter ?? cards[0].chapter);
        for (const button of rail) button.toggleAttribute("aria-current", button.dataset.goto === current);

        first = false;
        raf = requestAnimationFrame(render);
    }

    // Shaders compile, and textures upload, the first time a world is drawn: unprepared, that's a
    // measured 200-400 ms freeze mid-dive. So each world is compiled and drawn once, with culling and
    // hiding off, before the visitor can reach it. The first one while the loader is up; the rest in
    // the background, compiled off the main thread where the browser can, and drawn off screen.
    const warm: WorldFrame = { ...frame, c: 0, sound: quiet };
    const warmPose = pose();
    /** One world prepared at a time: each poses the shared laptop and camera across awaits. */
    let preparing: Promise<unknown> = Promise.resolve();
    function prepareWorld(world: WorldInstance, background: boolean) {
        const run = preparing.then(() => drawOnce(world, background));
        preparing = run.catch(() => {});
        return run;
    }
    async function drawOnce(world: WorldInstance, background: boolean) {
        world.scene.traverse((o) => (o as THREE.Light).isLight && o.layers.enable(LAPTOP_LAYER));
        // Pose first: a world's update decides what's hidden, and everything below then un-hides it to be drawn once.
        poseOn(world, 0, 0, warmPose);
        laptop.root.position.copy(warmPose.at);
        aim(warmPose.fwd, 0, 0);
        world.update(warm);
        shoot(world.shot(0), warmPose, 0, camera, 1);
        if (background) {
            // Both ways a world is drawn: into a render target (through the screen, or to be printed) and to the canvas.
            world.scene.add(laptop.root);
            camera.layers.enableAll();
            renderer.setRenderTarget(portal);
            const throughScreen = renderer.compileAsync(world.scene, camera);
            renderer.setRenderTarget(null);
            await Promise.all([throughScreen, renderer.compileAsync(world.scene, camera)]);
            // The render loop moved the laptop and camera meanwhile.
            laptop.root.position.copy(warmPose.at);
            aim(warmPose.fwd, 0, 0);
            shoot(world.shot(0), warmPose, 0, camera, 1);
        }
        // Hidden things too (a flock that hasn't arrived yet, the stickers), or they upload the moment they appear.
        world.scene.add(laptop.root);
        const culled: THREE.Object3D[] = [];
        const hidden: THREE.Object3D[] = [];
        const offMaterials: THREE.Material[] = [];
        const empty: [THREE.InstancedMesh, number][] = [];
        world.scene.traverse((o) => {
            const mesh = o as THREE.Mesh;
            for (const m of [mesh.material ?? []].flat()) {
                if (!m.visible) {
                    m.visible = true;
                    offMaterials.push(m);
                }
            }
            if (o instanceof THREE.InstancedMesh && o.count === 0) {
                empty.push([o, o.count]);
                o.count = Math.min(1, o.instanceMatrix.count);
            }
            if (o.frustumCulled) {
                o.frustumCulled = false;
                culled.push(o);
            }
            if (!o.visible) {
                o.visible = true;
                hidden.push(o);
            }
        });
        const map = display.map;
        display.map = portalOnScreen;
        draw(world, camera, portal, false);
        display.map = screen.texture;
        // The canvas needs its own shader variants (it's the only target that's tone-mapped), set up
        // on their first draw. In the background that draw is clipped to one corner pixel, so it
        // doesn't show; it also covers the way a world is drawn in cloud.
        const clip = background;
        if (clip) {
            renderer.setScissorTest(true);
            renderer.setScissor(0, 0, 1, 1);
        }
        draw(world, camera, null, printed(world));
        if (look === "mix") draw(world, camera, null, false);
        draw(world, camera, null, false, 0.5);
        if (clip) renderer.setScissorTest(false);
        display.map = map;
        for (const o of culled) o.frustumCulled = true;
        for (const o of hidden) o.visible = false;
        for (const m of offMaterials) m.visible = false;
        for (const [o, count] of empty) o.count = count;
        world.update(warm);
    }
    /** Lets a frame through. */
    const breathe = () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
    /**
     * Waits for a moment the visitor won't see a dropped frame: the flight holding still, or held
     * up at the dive into a world that isn't ready (where waiting longer only holds it up more).
     * Building a world can take a few hundred milliseconds of the main thread.
     */
    async function calm() {
        do await breathe();
        while (performance.now() - moved < 160 && p < reach() - 0.002);
    }
    async function prepareRest() {
        await imagesReady;
        for (let i = worlds.length; i < stops.length; i++) {
            await calm();
            const world = await stops[i].module.build(ctx);
            worlds.push(world);
            await calm();
            await prepareWorld(world, true);
            ready = i + 1;
            (window as unknown as { __flightPrepared: number }).__flightPrepared = ready;
        }
        showPhoto();
    }
    /**
     * A tab left in the background can lose its GPU uploads, and each world then re-uploads the
     * first time it's drawn again, freezing the flight for up to a second. Draw them all again off
     * screen, nearest first, while the flight holds still.
     */
    let rewarming: Promise<void> | null = null;
    function rewarm() {
        rewarming ??= (async () => {
            await calm();
            const at = placeAt(p).index;
            const order = worlds
                .map((_, i) => i)
                .filter((i) => i !== at && i < ready)
                .sort((a, b) => Math.abs(a - at) - Math.abs(b - at) || b - a);
            for (const i of order) {
                await calm();
                await prepareWorld(worlds[i], true);
            }
        })()
            .catch((error) => console.error(error))
            .finally(() => (rewarming = null));
    }

    await prepareWorld(worlds[0], false);
    const remaining = prepareRest().catch((error) => console.error(error));
    if (forced !== null) await remaining;
    handoff.material.uniforms.opacity.value = 0;
    renderer.render(handoff.scene, handoff.camera);
    root.classList.add("is-ready");
    loader.setAttribute("aria-busy", "false");
    raf = requestAnimationFrame(render);
    document.addEventListener("visibilitychange", () => {
        sound.suspend(document.hidden);
        if (document.hidden) cancelAnimationFrame(raf);
        else {
            last = performance.now();
            raf = requestAnimationFrame(render);
            rewarm();
        }
    });
    (window as unknown as { __flightReady: boolean }).__flightReady = true;
}
