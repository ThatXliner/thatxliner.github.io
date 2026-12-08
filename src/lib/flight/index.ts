import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { loadLaptop } from "./laptop";
import { KEY_H, KEY_LEN, keyUnder, midiOf, N_WHITE } from "./road";
import { createScreen } from "./screen";
import { createSound } from "./sound";
import { approach, CHAPTER_LEN, chapterStart, DIVE_SHARE, easeOut, HOME, inOut, INTRO, lerp, placeAt, progressAt, smooth, span, type ChapterId, type Frame } from "./timeline";
import { createWorlds, RIDE, type World } from "./world";

/** Scroll smoothing: a critically damped spring, so each wheel notch changes acceleration, not speed. */
const SPRING = 42;
const DAMPING = 2 * Math.sqrt(SPRING);
/** The last part of each dive, over which the next world fades up over the screen filling the frame. */
const HANDOFF = [0.78, 1] as const;
/** How far back the open display leans, so the dive meets it square on. */
const SCREEN_LEAN = 0.35;

const loadImage = (src: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.decoding = "async";
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error(`Couldn't load ${src}`));
        img.src = src;
    });

/** Draws a render target over the frame, tone-mapped like a normal render, at some opacity. */
function createOverlay(texture: THREE.Texture) {
    const material = new THREE.ShaderMaterial({
        uniforms: { map: { value: texture }, opacity: { value: 0 } },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
        fragmentShader: /* glsl */ `
            uniform sampler2D map;
            uniform float opacity;
            varying vec2 vUv;
            void main() {
                gl_FragColor = vec4(texture2D(map, vUv).rgb, opacity);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`,
    });
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));
    return { scene, camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), material };
}

export async function initFlight(root: HTMLElement) {
    const canvas = root.querySelector<HTMLCanvasElement>("[data-world]")!;
    const cards = [...root.querySelectorAll<HTMLElement>("[data-card]")];
    const rail = [...root.querySelectorAll<HTMLButtonElement>("[data-goto]")];
    const soundButton = root.querySelector<HTMLButtonElement>("[data-sound]")!;
    const loader = root.querySelector<HTMLElement>("[data-loader]")!;
    const bar = root.querySelector<HTMLElement>("[data-progress]")!;
    const home = root.querySelector<HTMLElement>("[data-home]")!;
    const { model, billion, billionScreens, photo } = root.dataset as Record<string, string>;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const coarse = matchMedia("(pointer: coarse)").matches;
    const forced = new URLSearchParams(location.search).get("at");

    let renderer: THREE.WebGLRenderer;
    try {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    } catch {
        root.classList.add("is-static");
        return;
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1.5 : 2));
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    const environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
    const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 60);
    const portalCamera = new THREE.PerspectiveCamera(38, 1, 0.01, 60);
    const portal = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    // A render target's rows run bottom-up; the display's UVs expect an image top-down.
    portal.texture.repeat.set(1, -1);
    portal.texture.offset.set(0, 1);
    const overlay = createOverlay(portal.texture);

    // Load everything before the first frame, with the progress on the hero card.
    let modelShare = 0;
    let imagesDone = 0;
    const billionSources = billionScreens.split("|");
    const report = () => bar.style.setProperty("--done", String(modelShare * 0.8 + (imagesDone / 2) * 0.2));
    const counted = <T,>(promise: Promise<T>) => promise.then((v) => (imagesDone++, report(), v));
    let loaded;
    try {
        const [billionImage, homeImage] = await Promise.all([counted(loadImage(billion)), counted(loadImage(photo))]);
        const screen = createScreen({ billion: billionImage, home: homeImage });
        const laptop = await loadLaptop(model, screen.texture, (f) => ((modelShare = f), report()));
        const worlds = await createWorlds(renderer, laptop, billionSources, environment, coarse ? 1024 : 2048);
        loaded = { screen, laptop, worlds };
    } catch (error) {
        console.error(error);
        root.classList.add("is-static");
        return;
    }
    const { screen, laptop, worlds } = loaded;
    const display = laptop.display.material as THREE.MeshBasicMaterial;
    const glow = new THREE.PointLight(0x9fc0ff, 0, 0.9, 2);
    glow.position.set(0, 0.12, 0.12);
    laptop.root.add(glow);
    const sound = createSound();
    const events = { join: (i: number) => sound.join(i), capture: (i: number) => sound.capture(i) };
    const quiet = { join: () => {}, capture: () => {} };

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
            goTo(target === "top" ? 0 : target === "end" ? 1 : progressAt(target as ChapterId));
        });
    }

    function resize() {
        renderer.setSize(innerWidth, innerHeight, false);
        camera.aspect = portalCamera.aspect = innerWidth / innerHeight;
        // The world through the screen only ever fills the frame as it fades out; half resolution is enough.
        portal.setSize(Math.ceil(renderer.domElement.width / 2), Math.ceil(renderer.domElement.height / 2));
    }
    addEventListener("resize", resize);
    resize();

    // ---- the frame ----
    const laptopPos = new THREE.Vector3();
    const frame: Frame = { p: 0, d: 0, t: 0, dt: 0, speed: 0, laptop: laptopPos, vx: 0, still: false };
    const nextFrame: Frame = { ...frame, laptop: new THREE.Vector3() };
    const pianoPos = new THREE.Vector3();
    const pianoLook = new THREE.Vector3();
    const ridePos = new THREE.Vector3();
    const rideLook = new THREE.Vector3();
    const screenPos = new THREE.Vector3();
    const toCamera = new THREE.Vector3();
    const screenBox = new THREE.Box3();
    let p = scrollP();
    let pv = 0;
    let x = 0;
    let camX = 0;
    let first = true;
    let lastD = 0;
    let lastIndex = -1;
    let lastKey = -1;
    let lastLine = -1;
    let paintTick = 0;
    let shot = false;
    let last = performance.now();
    let raf = 0;
    let t = 0;

    /** The camera riding with a laptop at `at` in world `id`, `c` of the way down its road. */
    function ride(id: ChapterId, at: THREE.Vector3, narrow: number, c: number, pos: THREE.Vector3, look: THREE.Vector3) {
        const r = RIDE[id];
        const up = (r.up + r.rise * c) * narrow;
        pos.set(camX * 0.7 + r.side * narrow, at.y + up, at.z + r.back * narrow);
        // The higher the camera, the more it looks down at the laptop rather than past it.
        look.set(camX * 0.5, at.y - 0.02 - Math.max(0, up - 0.15) * 0.35, at.z - r.ahead);
        return r.fov + (narrow > 1 ? 14 : 0);
    }

    /** Render a world with the laptop in it. */
    function draw(world: World, cam: THREE.Camera, target: THREE.WebGLRenderTarget | null) {
        world.scene.add(laptop.root);
        renderer.toneMappingExposure = world.air.exposure;
        renderer.setRenderTarget(target);
        renderer.render(world.scene, cam);
    }

    function render(now: number) {
        const dt = Math.min((now - last) / 1000, 1 / 20);
        last = now;
        t += dt;
        const still = reduced.matches;
        if (forced !== null || still) {
            p = scrollP();
            pv = 0;
        } else {
            pv += (SPRING * (scrollP() - p) - DAMPING * pv) * dt;
            p += pv * dt;
        }
        const place = placeAt(p);
        const { id, index, d, u, dive } = place;
        const world = worlds[index];
        // Coming out of a screen jumps d to the next world's start; that isn't speed.
        const speed = index === lastIndex ? Math.abs(d - lastD) / Math.max(dt, 1e-3) : 0;
        lastD = d;
        if (index !== lastIndex) lastLine = -1;
        lastIndex = index;
        Object.assign(frame, { p, d, t, dt, speed, still });

        // The opening, scrubbed by scroll: lid up, lift off, keys stretch into the road, camera drops behind.
        const open = easeOut(span(p, 0.012, 0.045));
        const lift = inOut(span(p, 0.03, 0.065));
        const stretch = span(p, 0.04, INTRO + 0.012);
        const chase = inOut(span(p, 0.038, INTRO + 0.006));
        const len = KEY_LEN * Math.pow((CHAPTER_LEN + 9) / KEY_LEN, Math.pow(stretch, 1.6));
        const land = id === "home" ? smooth(span(u, HOME.landed - 0.16, HOME.landed)) : 0;
        const r = RIDE[id];

        const target = (steer.pointer * 0.42 + steer.keys * 0.42) * lift * (1 - land) * (1 - dive);
        const prevX = first ? target : x;
        x = first ? target : approach(x, target, 2.2, dt);
        frame.vx = (x - prevX) / Math.max(dt, 1e-3);
        const bob = still ? 0 : Math.sin(t * 0.9) * 0.003 * (1 - dive);
        const hover = lerp(KEY_H + 0.001, r.hover + bob, lift * (1 - land));
        laptopPos.set(x, hover, -0.09 - d);
        laptop.root.position.copy(laptopPos);
        laptop.tilt.rotation.z = still ? 0 : approach(laptop.tilt.rotation.z, THREE.MathUtils.clamp(-frame.vx * 0.35, -0.1, 0.1) * lift, 3, dt);
        laptop.tilt.rotation.x = -0.08 * lift * (1 - land) * (1 - dive);
        laptop.setLid(open);
        glow.intensity = open * (id === "ctf" ? 1.4 : 0.6);

        // The keys sing wherever the laptop flies over a road made of them.
        const k = keyUnder(x);
        const playing = world.road.plays && lift > 0.6 && dive === 0;
        if (playing && k !== lastKey && k >= 0 && k < N_WHITE) {
            world.road.press(k);
            sound.key(midiOf(k), 0.5 + Math.min(0.5, Math.abs(frame.vx) * 0.6));
        }
        lastKey = playing ? k : -1;
        // Lines of code passing under the laptop tick like keystrokes.
        const code = world.road.code;
        if (code && dive === 0) {
            const line = Math.floor((d - code.from) / (code.tile / code.rows));
            if (lastLine >= 0 && line !== lastLine) sound.tick();
            lastLine = line;
        }
        const echo = world.update(frame, events, id === "music" ? len : undefined);

        // Camera: from sitting at the piano, to riding behind, to diving into the screen.
        camX = first ? x : approach(camX, x, 1.6, dt);
        first = false;
        const narrow = camera.aspect < 0.8 ? 1.5 : 1;
        // On a portrait screen the piano needs a step back to fit the laptop and some keys either side.
        pianoPos.set(0.12, 0.44 * narrow * narrow, 0.3 * narrow * narrow);
        pianoLook.set(laptopPos.x * 0.5, laptopPos.y * 0.5, -0.1);
        const travelled = id === "home" ? span(u, 0, HOME.landed) : span(u, 0, 1 - DIVE_SHARE);
        const fov = lerp(38 + (narrow > 1 ? 14 : 0), ride(id, laptopPos, narrow, inOut(travelled), ridePos, rideLook), id === "music" ? chase : 1);
        if (id === "music") {
            camera.position.lerpVectors(pianoPos, ridePos, chase);
            rideLook.lerpVectors(pianoLook, rideLook, chase);
        } else camera.position.copy(ridePos);
        if (dive > 0) {
            // Straight down the line of sight into the display, stopping where it covers the frame.
            laptop.root.updateMatrixWorld(true);
            screenBox.setFromObject(laptop.display).getCenter(screenPos);
            // Square on to the display, whichever side the shot was from, so it fills the frame evenly.
            toCamera.set(0, Math.sin(SCREEN_LEAN), Math.cos(SCREEN_LEAN));
            const tan = Math.tan(THREE.MathUtils.degToRad(fov / 2));
            const cover = Math.min((0.5 * 0.19) / tan, (0.5 * 0.29) / (tan * camera.aspect));
            camera.position.lerp(screenPos.clone().addScaledVector(toCamera, cover), dive);
            rideLook.lerp(screenPos, dive);
        }
        camera.fov = fov;
        camera.updateProjectionMatrix();
        camera.lookAt(rideLook);

        // Through the screen: the next world, from exactly where the camera will be when you come out.
        const next = id !== "home" && dive > 0 ? worlds[index + 1] : null;
        if (next) {
            const start = chapterStart(next.id);
            nextFrame.laptop.set(x, RIDE[next.id].hover, -0.09 - start);
            Object.assign(nextFrame, { p, d: start, t, dt, speed: 0, vx: 0, still });
            next.update(nextFrame, quiet);
            portalCamera.fov = ride(next.id, nextFrame.laptop, narrow, 0, ridePos, rideLook);
            portalCamera.position.copy(ridePos);
            portalCamera.lookAt(rideLook);
            portalCamera.updateProjectionMatrix();
            laptop.root.position.copy(nextFrame.laptop);
            laptop.tilt.rotation.x = -0.08;
            if ((paintTick = (paintTick + 1) % 2) === 0) screen.paint({ id: next.id, d: start, t, wake: 1, keys: next.road.pressed, joined: 0, captured: 0 });
            display.map = screen.texture;
            draw(next, portalCamera, portal);
            laptop.root.position.copy(laptopPos);
            laptop.tilt.rotation.x = -0.08 * lift * (1 - dive);
            display.map = portal.texture;
        } else {
            display.map = screen.texture;
            if ((paintTick = (paintTick + 1) % 2) === 0) screen.paint({ id, d, t, wake: open, keys: world.road.pressed, joined: echo.joined, captured: echo.captured });
        }

        draw(world, camera, null);
        const handoff = next ? smooth(span(dive, ...HANDOFF)) : 0;
        if (handoff > 0) {
            overlay.material.uniforms.opacity.value = handoff;
            renderer.toneMappingExposure = next!.air.exposure;
            renderer.render(overlay.scene, overlay.camera);
        }

        // The photograph takes over the frame as the screen fills it; the shutter fires once.
        const reveal = id === "home" ? span(u, ...HOME.photo) : 0;
        home.style.setProperty("--reveal", reveal.toFixed(3));
        home.toggleAttribute("data-visible", reveal > 0);
        home.toggleAttribute("data-shown", reveal > 0.99);
        if (reveal > 0.5 && !shot) {
            shot = true;
            sound.shutter();
        } else if (reveal < 0.1) shot = false;

        sound.update({ index, d, speed, lift, open, stretch, dive, motor: echo.motor });

        for (const card of cards) {
            const which = card.dataset.card;
            const on = which === "intro" ? p < 0.025 : which === id && lift > 0.9 && u > 0.04 && dive < 0.12;
            card.toggleAttribute("data-on", on);
        }
        const current = p < INTRO ? null : reveal > 0.5 ? "end" : id;
        for (const button of rail) button.toggleAttribute("aria-current", button.dataset.goto === current);

        raf = requestAnimationFrame(render);
    }

    // Warm every world's shaders up before showing anything, so the first dive doesn't hitch.
    for (const world of worlds) {
        world.scene.add(laptop.root);
        renderer.compile(world.scene, camera);
    }
    renderer.compile(overlay.scene, overlay.camera);
    root.classList.add("is-ready");
    loader.setAttribute("aria-busy", "false");
    raf = requestAnimationFrame(render);
    document.addEventListener("visibilitychange", () => {
        sound.suspend(document.hidden);
        if (document.hidden) cancelAnimationFrame(raf);
        else {
            last = performance.now();
            raf = requestAnimationFrame(render);
        }
    });
    (window as unknown as { __flightReady: boolean }).__flightReady = true;
}
