import * as THREE from "three";
import type { Shot, WorldModule } from "../contract";
import { pathThrough, random, skyScene, sunlight } from "../kit";
import { cloudTop, glowSprite, puffs, type Puff } from "./clouds";
import { createFlock, type Slot } from "./flock";

/**
 * Above the clouds at sunrise. A sea of clouds runs to the horizon with towers standing out
 * of it, the sun comes up ahead, and the other club laptops climb out of the cloud one by one
 * to take up a V beside ours.
 */
const SUN = new THREE.Vector3(-0.42, 0.075, -0.9).normalize();
const HORIZON = 0xffb48c;

const ACCENTS = ["#ffcb6b", "#89ddff", "#c3e88d", "#f78c6c", "#c792ea", "#ff8fa3", "#7ee0c3"];
const PENTATONIC = [72, 74, 76, 79, 81, 84, 86];

const SLOTS: Omit<Slot, "join" | "accent">[] = [
    { right: -0.85, up: 0.1, ahead: 1.3, from: [-5.5, -7, 2] },
    { right: 0.9, up: 0.18, ahead: 1.8, from: [5.5, -7.5, 2.5] },
    { right: -1.7, up: 0.25, ahead: 2.6, from: [-8, -8, 3.5] },
    { right: 1.8, up: 0.32, ahead: 3.1, from: [8, -8.5, 4] },
    { right: -2.55, up: 0.45, ahead: 4.0, from: [-10, -9, 5] },
    { right: 2.7, up: 0.52, ahead: 4.5, from: [10, -9, 5.5] },
    { right: 0, up: 0.95, ahead: 5.6, from: [0, -9.5, 7] },
];

const KEYS: [c: number, back: number, up: number, side: number, ahead: number, fov: number][] = [
    [0, 1.5, 0.5, -0.3, 3.4, 44],
    [0.16, 2.0, 0.8, -0.6, 2.6, 46],
    [0.4, 3.0, 1.2, -1.0, 2.4, 50],
    [0.62, 0.7, 0.35, -1.2, 1.2, 42],
    [0.82, 1.5, 0.55, 1.2, 1.6, 44],
    [1, 3.3, 1.4, -0.4, 3.0, 52],
];

function shot(c: number): Shot {
    let i = 0;
    while (i < KEYS.length - 2 && c > KEYS[i + 1][0]) i++;
    const a = KEYS[i];
    const b = KEYS[i + 1];
    const t = THREE.MathUtils.smoothstep(c, a[0], b[0]);
    const l = (k: number) => THREE.MathUtils.lerp(a[k], b[k], t);
    return { back: l(1), up: l(2), side: l(3), ahead: l(4), fov: l(5) };
}

const LIT = new THREE.Color().setRGB(2.1, 1.6, 1.15);
const MID = new THREE.Color().setRGB(1.05, 0.62, 0.72);
const DEEP = new THREE.Color().setRGB(0.3, 0.3, 0.62);
const GOLD = new THREE.Color().setRGB(2.4, 1.2, 0.45);

/** A cloud's colour from how far up its own bank it sits (0 under, 1 crown) and how much it faces the rising sun. */
function tintFor(x: number, z: number, lift: number, out: THREE.Color) {
    out.copy(DEEP).lerp(MID, THREE.MathUtils.smoothstep(lift, 0.05, 0.55)).lerp(LIT, THREE.MathUtils.smoothstep(lift, 0.5, 0.95));
    const len = Math.hypot(x, z + 40) || 1;
    const facing = Math.max(0, (x / len) * SUN.x + ((z + 40) / len) * SUN.z);
    out.lerp(GOLD, Math.pow(facing, 3) * 0.6 * lift);
    return out;
}

export const literal: WorldModule = {
    name: "club-literal",
    async build(ctx) {
        const { scene, sky } = skyScene({ top: 0x3a5c9c, horizon: HORIZON, bottom: 0xa88aa8, fog: [60, 430], sun: { dir: SUN, color: 0xffd9a0, size: 0.0012 } });
        scene.environment = ctx.environment;
        scene.environmentIntensity = 0.55;

        const path = pathThrough([
            [0, 2.2, 14],
            [1.5, 2.0, -10],
            [-2.5, 2.7, -38],
            [-1, 3.3, -66],
            [2.4, 3.0, -92],
            [0, 3.7, -120],
        ]);
        // The path sampled by depth, so clouds near it can be kept below the laptop.
        const samples = Array.from({ length: 80 }, (_, i) => path.getPointAt(i / 79));
        const alongZ = (z: number) => {
            let k = 0;
            while (k < samples.length - 2 && samples[k + 1].z > z) k++;
            const a = samples[k];
            const b = samples[k + 1];
            const t = THREE.MathUtils.clamp((a.z - z) / (a.z - b.z || 1), 0, 1);
            return { x: THREE.MathUtils.lerp(a.x, b.x, t), y: THREE.MathUtils.lerp(a.y, b.y, t) };
        };

        const R = random(31);
        const list: Puff[] = [];
        const colour = new THREE.Color();
        const add = (x: number, y: number, z: number, size: number, squash: number, lift: number, opacity = 1) => list.push({ x, y, z, size, squash, colour: tintFor(x, z, lift, colour.clone()).multiplyScalar(0.92 + R() * 0.16), opacity });

        // The surface: three layers of puffs under every sample, so the sea has depth under its tops.
        const surface = ctx.mobile ? 900 : 1700;
        for (let i = 0; i < surface; i++) {
            const x = (R() - 0.5) * 660;
            const z = 60 - R() * 520;
            const p = alongZ(z);
            const corridor = Math.exp(-((x - p.x) ** 2) / (2 * 9 * 9));
            let top = cloudTop(x, z);
            top = THREE.MathUtils.lerp(top, Math.min(top, p.y - 2.3), corridor);
            const dist = Math.hypot(x, z - 10);
            const size = 4 + dist * 0.045 + R() * 4;
            const l = 0.75 + R() * 0.25;
            add(x, top, z, size, 0.6, l);
            add(x + (R() - 0.5) * 3, top - 2.4, z + (R() - 0.5) * 3, size * 1.1, 0.62, 0.38 + R() * 0.2, 0.95);
            add(x + (R() - 0.5) * 4, top - 5.5, z + (R() - 0.5) * 4, size * 1.3, 0.66, 0.1, 0.9);
        }
        // Closer to the path, smaller puffs, so the tops read as cauliflower rather than haze.
        for (let i = 0; i < (ctx.mobile ? 900 : 2100); i++) {
            const z = 50 - R() * 190;
            const p = alongZ(z);
            const x = p.x + (R() - 0.5) * 90;
            const corridor = Math.exp(-((x - p.x) ** 2) / (2 * 9 * 9));
            let top = cloudTop(x, z) + 0.4;
            top = THREE.MathUtils.lerp(top, Math.min(top, p.y - 2.5), corridor);
            add(x, top, z, 2.6 + R() * 3.4, 0.62, 0.7 + R() * 0.3);
            if (i % 3 === 0) add(x, top - 1.6, z, 7 + R() * 5, 0.6, 0.3 + R() * 0.2, 0.95);
        }

        // Towers standing out of the sea, each a stack of shrinking puffs.
        const towers: [x: number, z: number, h: number, r: number][] = [
            [-24, -28, 15, 7],
            [27, -52, 22, 9],
            [-46, -84, 19, 9],
            [38, -108, 13, 7],
            [-72, -20, 30, 12],
            [74, -42, 34, 14],
            [-20, -128, 21, 8],
            [92, -92, 28, 12],
            [-110, -150, 40, 16],
            [60, -180, 36, 15],
            [-30, -230, 30, 14],
        ];
        for (const [tx, tz, h, r] of towers) {
            const base = cloudTop(tx, tz) - 1;
            const count = Math.round(h * 1.9);
            for (let i = 0; i < count; i++) {
                const u = Math.pow(i / count, 0.85);
                const rad = r * (1 - 0.6 * Math.pow(u, 1.4)) * (0.75 + R() * 0.45);
                const a = R() * Math.PI * 2;
                const d = rad * Math.sqrt(R()) * 0.8;
                add(tx + Math.cos(a) * d, base + u * h, tz + Math.sin(a) * d, rad * 1.7 + 2, 0.78, Math.min(1, 0.15 + u * 0.95 + (R() - 0.5) * 0.2), 0.95);
            }
            // A crown of tight, bright puffs.
            for (let i = 0; i < 6; i++) add(tx + (R() - 0.5) * r * 0.7, base + h + R() * 2, tz + (R() - 0.5) * r * 0.7, r * (0.9 + R() * 0.5), 0.7, 1);
        }

        // A lower deck seen through the gaps, and high streaks of cirrus catching the first light.
        for (let i = 0; i < 380; i++) add((R() - 0.5) * 900, -13 - R() * 3, 80 - R() * 640, 34 + R() * 26, 0.4, 0.06, 0.9);
        const cirrus = new THREE.Color().setRGB(1.45, 0.95, 0.8);
        for (let i = 0; i < 34; i++) list.push({ x: (R() - 0.5) * 700, y: 30 + R() * 45, z: -40 - R() * 380, size: 110 + R() * 90, squash: 0.045 + R() * 0.04, colour: cirrus.clone().lerp(LIT, R() * 0.4), opacity: 0.32 });

        const sea = puffs(list, { fog: new THREE.Color(HORIZON), fogRange: [70, 440] });
        scene.add(sea.mesh);

        // A flat deck underneath everything, so the gaps are never the void.
        const deck = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x6a608c }));
        deck.position.y = -18;
        scene.add(deck);

        // The sun's halo and the warm bloom around the horizon under it, riding with the camera.
        const halo = glowSprite(0xffb070, 200, 0.32);
        const core = glowSprite(0xfff2d8, 24, 0.9);
        const wash = glowSprite(0xff9a70, 700, 0.28);
        for (const s of [wash, halo, core]) {
            s.onBeforeRender = (_r, _s, camera) => s.position.copy(camera.position).addScaledVector(rising, 380);
            s.frustumCulled = false;
            scene.add(s);
        }
        wash.renderOrder = -0.5;

        const rising = SUN.clone();
        const light = sunlight(scene, { dir: SUN.clone().setY(0.2), color: 0xffbf8a, intensity: 3.4, sky: 0xffd2b8, ground: 0x9a88b8, ambient: 0.95, mobile: ctx.mobile });
        light.sun.castShadow = false;
        const fill = new THREE.DirectionalLight(0xffc9c0, 1.0);
        fill.position.set(0.5, 0.7, 1);
        scene.add(fill);

        const members = SLOTS.slice(0, ctx.mobile ? 5 : 7).map((s, i): Slot => ({ ...s, join: 0.13 + i * 0.095, accent: ACCENTS[i] }));
        const flock = createFlock(scene, ctx.laptop, members, { glow: 0xffd2a0, glowSize: 0.9, span: 0.12, midi: PENTATONIC });

        return {
            scene,
            exposure: 1.0,
            path,
            steer: 1.6,
            shot,
            update(f) {
                // The sun climbs a few degrees over the length of the flight.
                rising.copy(SUN).setY(THREE.MathUtils.lerp(0.035, 0.15, f.c)).normalize();
                sky.sunDir.value.copy(rising);
                sea.time.value = f.still ? 0 : f.t;
                light.follow(f.laptop);
                return { screen: "club", joined: flock.update(f) };
            },
        };
    },
};
