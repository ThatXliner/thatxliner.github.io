import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createBillboards } from "./billboards";
import { createCampus } from "./campus";
import { createField } from "./field";
import { createFlags } from "./flags";
import { createFlock } from "./flock";
import { loadLaptop } from "./laptop";
import { createRoad, KEY_H, KEY_LEN, keyUnder, midiOf, skinAt } from "./road";
import { createScreen } from "./screen";
import { createSound } from "./sound";
import {
    approach,
    blendByChapter,
    chapterAt,
    chapterStart,
    distanceAt,
    easeOut,
    inOut,
    INTRO,
    LANDING,
    lerp,
    OUTRO,
    ROAD_LEN,
    smooth,
    span,
    type ChapterId,
    type Frame,
} from "./timeline";

/** The air in each chapter: sky and fog, the key light and the rim light. */
interface Air {
    sky: THREE.Color;
    near: number;
    far: number;
    key: THREE.Color;
    keyI: number;
    rim: THREE.Color;
    rimI: number;
    fill: number;
    /** How much the surroundings reflect: glossy keys mirror the room, so dark chapters need it low. */
    env: number;
    exposure: number;
}
const air = (sky: number, near: number, far: number, key: number, keyI: number, rim: number, rimI: number, fill: number, env: number, exposure = 1.05): Air => ({
    sky: new THREE.Color(sky),
    near,
    far,
    key: new THREE.Color(key),
    keyI,
    rim: new THREE.Color(rim),
    rimI,
    fill,
    env,
    exposure,
});
const AIR: Record<ChapterId, Air> = {
    music: air(0x07080a, 2.5, 22, 0xfff1dc, 2.6, 0x8fb4ff, 0.9, 0.35, 0.6),
    code: air(0x06080f, 2, 20, 0xcfd8ff, 1.5, 0x7a8cff, 1.3, 0.25, 0.12),
    school: air(0x0a0e1c, 3, 24, 0xffd2a6, 1.8, 0x6d8cff, 1.3, 0.3, 0.12),
    club: air(0x0d0b16, 3, 26, 0xffe6c7, 1.6, 0xc49bff, 1.1, 0.3, 0.12),
    robot: air(0x0b0e13, 4, 30, 0xffffff, 2.2, 0x9fc6ff, 1.2, 0.4, 0.2, 1.1),
    billion: air(0x05060b, 3, 24, 0xdfe6ff, 1.2, 0x5c7cff, 1.4, 0.2, 0.08),
    ctf: air(0x010201, 0.8, 11, 0x2a3a2e, 0.2, 0x3dff8f, 0.35, 0.03, 0.01, 1),
    home: air(0x2a1a30, 3, 32, 0xffb896, 2.6, 0xc9a2ff, 1.1, 0.5, 0.5, 1.1),
};
const mixAir = (a: Air, b: Air, t: number): Air => ({
    sky: a.sky.clone().lerp(b.sky, t),
    near: lerp(a.near, b.near, t),
    far: lerp(a.far, b.far, t),
    key: a.key.clone().lerp(b.key, t),
    keyI: lerp(a.keyI, b.keyI, t),
    rim: a.rim.clone().lerp(b.rim, t),
    rimI: lerp(a.rimI, b.rimI, t),
    fill: lerp(a.fill, b.fill, t),
    env: lerp(a.env, b.env, t),
    exposure: lerp(a.exposure, b.exposure, t),
});

/** Where the camera rides behind the laptop in each chapter. */
interface Ride {
    back: number;
    up: number;
    ahead: number;
    fov: number;
    hover: number;
}
const RIDE: Record<ChapterId, Ride> = {
    music: { back: 0.62, up: 0.1, ahead: 1.6, fov: 38, hover: 0.11 },
    code: { back: 0.62, up: 0.11, ahead: 1.6, fov: 40, hover: 0.11 },
    school: { back: 0.74, up: 0.13, ahead: 1.8, fov: 44, hover: 0.13 },
    club: { back: 1.2, up: 0.3, ahead: 2.2, fov: 44, hover: 0.15 },
    robot: { back: 0.95, up: 0.16, ahead: 2, fov: 44, hover: 0.18 },
    billion: { back: 0.85, up: 0.14, ahead: 2, fov: 42, hover: 0.14 },
    ctf: { back: 0.58, up: 0.09, ahead: 1.5, fov: 38, hover: 0.1 },
    home: { back: 0.7, up: 0.18, ahead: 1.6, fov: 38, hover: 0.11 },
};
const mixRide = (a: Ride, b: Ride, t: number): Ride => ({
    back: lerp(a.back, b.back, t),
    up: lerp(a.up, b.up, t),
    ahead: lerp(a.ahead, b.ahead, t),
    fov: lerp(a.fov, b.fov, t),
    hover: lerp(a.hover, b.hover, t),
});

const FLIGHT = 1 - INTRO - OUTRO;
/** Scroll smoothing: stiffness, and the damping that makes it critical (no overshoot). */
const SPRING = 42;
const DAMPING = 2 * Math.sqrt(SPRING);
const CRUISE = LANDING - 30;
/** Scroll progress at which the laptop is `d` metres down the road, while cruising. */
const progressAt = (d: number) => INTRO + (Math.min(d, CRUISE) / CRUISE) * FLIGHT;
/** The last stretch of scroll: into the screen, then the photo. */
const DIVE = [INTRO + FLIGHT + OUTRO * 0.5, INTRO + FLIGHT + OUTRO * 0.88] as const;

const loadImage = (src: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.decoding = "async";
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error(`Couldn't load ${src}`));
        img.src = src;
    });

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

    const scene = new THREE.Scene();
    scene.background = new THREE.Color();
    scene.fog = new THREE.Fog(0x000000, 2, 22);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.6;
    const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 60);

    const fill = new THREE.HemisphereLight(0xbfd0ff, 0x0a0806, 0.35);
    const key = new THREE.DirectionalLight(0xffffff, 2.6);
    key.castShadow = true;
    key.shadow.mapSize.setScalar(coarse ? 1024 : 2048);
    Object.assign(key.shadow.camera, { left: -0.7, right: 0.7, top: 0.7, bottom: -0.7, near: 0.1, far: 5 });
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.01;
    const rim = new THREE.DirectionalLight(0xffffff, 1);
    const glow = new THREE.PointLight(0x9fc0ff, 0, 0.9, 2);
    scene.add(fill, key, key.target, rim, rim.target, glow);

    // Load everything before the first frame, with the progress on the hero card.
    let modelShare = 0;
    let imagesDone = 0;
    const billionSources = billionScreens.split("|");
    const report = () => bar.style.setProperty("--done", String(modelShare * 0.8 + (imagesDone / (billionSources.length + 2)) * 0.2));
    const counted = <T,>(promise: Promise<T>) => promise.then((v) => (imagesDone++, report(), v));
    let parts;
    try {
        const [billionImage, homeImage] = await Promise.all([counted(loadImage(billion)), counted(loadImage(photo))]);
        const screen = createScreen({ billion: billionImage, home: homeImage });
        const [laptop, billboards] = await Promise.all([
            loadLaptop(model, screen.texture, (f) => ((modelShare = f), report())),
            counted(createBillboards(scene, billionSources)),
        ]);
        parts = { screen, laptop, billboards };
    } catch (error) {
        console.error(error);
        root.classList.add("is-static");
        return;
    }
    const { screen, laptop, billboards } = parts;
    scene.add(laptop.root);
    const road = createRoad(scene, renderer);
    const campus = createCampus(scene);
    const flock = createFlock(scene, laptop);
    const field = createField(scene);
    const flags = createFlags(scene);
    const sound = createSound();

    // ---- input ----
    const steer = { pointer: 0, keys: 0, touching: false };
    addEventListener("pointermove", (e) => {
        if (e.pointerType === "mouse") steer.pointer = (e.clientX / innerWidth) * 2 - 1;
        else if (steer.touching) steer.pointer = (e.clientX / innerWidth) * 2 - 1;
    });
    addEventListener("pointerdown", (e) => {
        if (e.pointerType !== "mouse") {
            steer.touching = true;
            steer.pointer = (e.clientX / innerWidth) * 2 - 1;
        }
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
            goTo(target === "top" ? 0 : target === "end" ? 1 : progressAt(chapterStart(target as ChapterId) + 10));
        });
    }

    function resize() {
        renderer.setSize(innerWidth, innerHeight, false);
        camera.aspect = innerWidth / innerHeight;
    }
    addEventListener("resize", resize);
    resize();

    // ---- the frame ----
    const laptopPos = new THREE.Vector3();
    const frame: Frame = { p: 0, d: 0, t: 0, dt: 0, speed: 0, laptop: laptopPos, vx: 0, still: false };
    const camPos = new THREE.Vector3();
    const camLook = new THREE.Vector3();
    const pianoPos = new THREE.Vector3();
    const pianoLook = new THREE.Vector3();
    const ridePos = new THREE.Vector3();
    const rideLook = new THREE.Vector3();
    const screenPos = new THREE.Vector3();
    const screenNormal = new THREE.Vector3();
    const screenBox = new THREE.Box3();
    const v = new THREE.Vector3();
    let p = scrollP();
    let pv = 0;
    let paintTick = 0;
    let camX = 0;
    let first2 = true;
    let x = 0;
    let first = true;
    let lastD = 0;
    let lastKey = -1;
    let lastLine = -1;
    let shot = false;
    let last = performance.now();
    let raf = 0;
    const timer = { t: 0 };

    function render(now: number) {
        const dt = Math.min((now - last) / 1000, 1 / 20);
        last = now;
        timer.t += dt;
        const still = reduced.matches;
        // A critically damped spring rather than an exponential chase: each wheel notch changes the
        // acceleration, not the speed, so the flight never lurches between notches.
        if (forced !== null || still) {
            p = scrollP();
            pv = 0;
        } else {
            pv += (SPRING * (scrollP() - p) - DAMPING * pv) * dt;
            p += pv * dt;
        }
        const d = distanceAt(p);
        const speed = Math.abs(d - lastD) / Math.max(dt, 1e-3);
        lastD = d;
        Object.assign(frame, { p, d, t: timer.t, dt, speed, still });

        // The opening, scrubbed by scroll: lid up, lift off, keys stretch into the road, camera drops behind.
        const open = easeOut(span(p, 0.012, 0.05));
        const lift = inOut(span(p, 0.034, 0.072));
        const stretch = span(p, 0.045, INTRO + 0.012);
        const chase = inOut(span(p, 0.042, INTRO + 0.008));
        const len = KEY_LEN * Math.pow(ROAD_LEN / KEY_LEN, Math.pow(stretch, 1.6));
        const land = smooth(span(d, LANDING - 16, LANDING));
        const dive = inOut(span(p, DIVE[0], DIVE[1]));

        const ride = blendByChapter(RIDE, d, mixRide, 16);
        const target = (steer.pointer * 0.42 + steer.keys * 0.42) * lift * (1 - land);
        // On the first frame (say, a reload halfway down) start where the laptop should be, not swinging in from the middle.
        const prevX = first ? target : x;
        x = first ? target : approach(x, target, 2.2, dt);
        first = false;
        frame.vx = (x - prevX) / Math.max(dt, 1e-3);
        const bob = still ? 0 : Math.sin(timer.t * 0.9) * 0.003;
        const hover = lerp(KEY_H + 0.001, ride.hover + bob, lift * (1 - land));
        laptopPos.set(x, hover, -0.09 - d);
        laptop.root.position.copy(laptopPos);
        // A gentle lean into turns, never more than about 6°, and a steady nose-down attitude.
        laptop.tilt.rotation.z = still ? 0 : approach(laptop.tilt.rotation.z, THREE.MathUtils.clamp(-frame.vx * 0.35, -0.1, 0.1) * lift, 3, dt);
        laptop.tilt.rotation.x = -0.08 * lift * (1 - land);
        laptop.setLid(open);

        // The keys sing where the laptop flies over a piano stretch of road.
        const k = keyUnder(x);
        const piano = lift > 0.6 && skinAt(d).dashes > 0.5 && dive === 0;
        if (piano && k !== lastKey && k >= 0 && k < 52) {
            road.press(k);
            sound.key(midiOf(k), 0.5 + Math.min(0.5, Math.abs(frame.vx) * 0.6));
        }
        lastKey = piano ? k : -1;
        road.update(frame, len);

        // Lines of code passing under the laptop tick like keystrokes.
        if (d > road.codeFrom + 4 && d < road.codeTo - 10) {
            const line = Math.floor((d - road.codeFrom) / (road.codeTile / road.codeRows));
            if (line !== lastLine) sound.tick();
            lastLine = line;
        }

        campus.update(frame);
        flock.update(frame, (i) => sound.join(i));
        const motor = field.update(frame);
        billboards.update(frame);
        const captured = flags.update(frame, (i) => sound.capture(i));

        // Air and light.
        const a = blendByChapter(AIR, d, mixAir, 14);
        (scene.background as THREE.Color).copy(a.sky);
        scene.fog!.color.copy(a.sky);
        (scene.fog as THREE.Fog).near = a.near;
        (scene.fog as THREE.Fog).far = a.far;
        renderer.toneMappingExposure = a.exposure;
        fill.intensity = a.fill;
        scene.environmentIntensity = a.env;
        key.color.copy(a.key);
        key.intensity = a.keyI;
        rim.color.copy(a.rim);
        rim.intensity = a.rimI;
        key.position.set(laptopPos.x + 1.1, 1.0, laptopPos.z + 0.2);
        key.target.position.copy(laptopPos);
        rim.position.set(laptopPos.x - 1, 0.4, laptopPos.z - 2);
        rim.target.position.copy(laptopPos);
        glow.position.set(laptopPos.x, laptopPos.y + 0.12, laptopPos.z + 0.12);
        glow.intensity = open * (chapterAt(d) === "ctf" ? 1.4 : 0.6);

        // Camera: from sitting at the piano, to riding behind, to diving into the screen.
        const narrow = camera.aspect < 0.8 ? 1.5 : 1;
        // On a portrait screen the piano needs a step back to fit the laptop and some keys either side.
        pianoPos.set(0.12, 0.44 * narrow * narrow, 0.3 * narrow * narrow);
        pianoLook.set(laptopPos.x * 0.5, laptopPos.y * 0.5, -0.1);
        // The camera trails the laptop sideways a little later than the laptop moves, like a follow car.
        camX = first2 ? x : approach(camX, x, 1.6, dt);
        first2 = false;
        ridePos.set(camX * 0.7, hover + ride.up * narrow, laptopPos.z + ride.back * narrow);
        rideLook.set(camX * 0.5, hover - 0.02, laptopPos.z - ride.ahead);
        camPos.lerpVectors(pianoPos, ridePos, chase);
        camLook.lerpVectors(pianoLook, rideLook, chase);
        const fov = lerp(38, ride.fov, chase) + (narrow > 1 ? 14 : 0);
        if (dive > 0) {
            // Straight down the line of sight into the display, stopping where it covers the frame.
            screenBox.setFromObject(laptop.display).getCenter(screenPos);
            screenNormal.copy(ridePos).sub(screenPos).normalize();
            const tan = Math.tan(THREE.MathUtils.degToRad(fov / 2));
            const cover = Math.min((0.5 * 0.19) / tan, (0.5 * 0.29) / (tan * camera.aspect));
            camPos.lerp(v.copy(screenPos).addScaledVector(screenNormal, cover), dive);
            camLook.lerp(screenPos, dive);
        }
        camera.fov = fov;
        camera.updateProjectionMatrix();
        camera.position.copy(camPos);
        camera.lookAt(camLook);

        // The photograph takes over the frame as the screen fills it; the shutter fires once.
        const reveal = span(p, DIVE[1] - 0.012, DIVE[1] + 0.006);
        home.style.setProperty("--reveal", reveal.toFixed(3));
        home.toggleAttribute("data-visible", reveal > 0);
        home.toggleAttribute("data-shown", reveal > 0.99);
        if (reveal > 0.5 && !shot) {
            shot = true;
            sound.shutter();
        } else if (reveal < 0.1) shot = false;

        sound.update({ d, p, speed, lift, open, stretch, motor });
        // The screen is a 1024 px canvas uploaded as a texture: 30 fps is plenty for what's on it, and halves the upload.
        if ((paintTick = (paintTick + 1) % 2) === 0) screen.paint({ d, t: timer.t, wake: open, keys: road.pressed, joined: flock.joinedCount(d), captured });

        const chapter = chapterAt(d);
        for (const card of cards) {
            const id = card.dataset.card;
            const on = id === "intro" ? p < 0.03 : id === chapter && lift > 0.9 && dive < 0.2 && d < LANDING - 4 + (id === "home" ? 30 : 0);
            card.toggleAttribute("data-on", on);
        }
        const current = p < INTRO ? null : dive > 0.5 ? "end" : chapter;
        for (const button of rail) button.toggleAttribute("aria-current", button.dataset.goto === current);

        renderer.render(scene, camera);
        raf = requestAnimationFrame(render);
    }

    // Warm every shader up before showing anything, so the first scroll doesn't hitch.
    renderer.compile(scene, camera);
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
