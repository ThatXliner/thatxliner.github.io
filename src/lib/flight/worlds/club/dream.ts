import * as THREE from "three";
import type { Shot, WorldModule } from "../contract";
import { canvasTexture, pathThrough, random, skyScene, sunlight } from "../kit";
import { createFlock, type Slot } from "./flock";
import { createLanterns, type Lantern } from "./lanterns";
import { sea, starDome } from "./night";

/**
 * A lantern festival of laptops. Hundreds drift up off a still sea into a night full of stars,
 * the moon low over the water; the ones near the path are club members who climb in beside
 * ours, and a flock of lanterns ahead gathers into the outline of a laptop drawn in stars.
 */
const MOON = new THREE.Vector3(-0.5, 0.17, -0.85).normalize();
const TOP = 0x04081a;
const HORIZON = 0x1c2a58;

const WARM = ["#ffa63d", "#ffb454", "#ffc46b", "#ff8a4c", "#ffd28a", "#ffa63d", "#ffb454", "#c9b0ff", "#8fe6d8"];
const PENTATONIC = [69, 72, 74, 76, 79, 81, 84];
const ACCENTS = ["#ffcb6b", "#89ddff", "#c3e88d", "#f78c6c", "#c792ea", "#ff8fa3", "#7ee0c3"];

const SLOTS: Omit<Slot, "join" | "accent" | "from">[] = [
    { right: -0.85, up: 0.1, ahead: 1.3 },
    { right: 0.9, up: 0.18, ahead: 1.8 },
    { right: -1.7, up: 0.25, ahead: 2.6 },
    { right: 1.8, up: 0.32, ahead: 3.1 },
    { right: -2.55, up: 0.45, ahead: 4.0 },
    { right: 2.7, up: 0.52, ahead: 4.5 },
    { right: 0, up: 0.95, ahead: 5.6 },
];
const START: [number, number][] = [
    [-6, 3],
    [6, 3.5],
    [-8, 4.5],
    [8.5, 5],
    [-10, 6],
    [10, 6.5],
    [0, 8],
];

const KEYS: [c: number, back: number, up: number, side: number, ahead: number, fov: number][] = [
    [0, 1.4, 0.55, -0.3, 3.5, 44],
    [0.2, 2.2, 1.0, -0.7, 2.6, 48],
    [0.42, 3.1, 1.5, -1.1, 2.6, 52],
    [0.62, 0.7, 0.4, -1.2, 1.4, 42],
    [0.82, 2.0, 0.55, 1.0, 12, 50],
    [1, 2.6, 0.9, -0.2, 14, 54],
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

/** The outline of a laptop, in metres, with the lines that join its stars. */
function constellation() {
    const pts: [number, number][] = [];
    const links: [number, number][] = [];
    const chain = (list: [number, number][], close = false) => {
        const first = pts.length;
        pts.push(...list);
        for (let i = 0; i < list.length - 1; i++) links.push([first + i, first + i + 1]);
        if (close) links.push([first + list.length - 1, first]);
        return first;
    };
    const along = (a: [number, number], b: [number, number], n: number) => Array.from({ length: n }, (_, i) => [THREE.MathUtils.lerp(a[0], b[0], i / n), THREE.MathUtils.lerp(a[1], b[1], i / n)] as [number, number]);
    const corners: [number, number][] = [
        [-11, 3],
        [11, 3],
        [11, 17],
        [-11, 17],
    ];
    const screen = corners.flatMap((c, i) => along(c, corners[(i + 1) % 4], i % 2 ? 4 : 6));
    chain(screen, true);
    const deck = chain(along([-14, 0], [14, 0], 9).concat([[14, 0]]));
    // The deck's ends join the screen's bottom corners.
    const bottomLeft = 0;
    const bottomRight = 6;
    links.push([deck, bottomLeft], [deck + 9, bottomRight]);
    chain([[-7, 13], [-3, 13], [1, 13]]);
    chain([[-4, 10], [0, 10], [4, 10]]);
    chain([[-7, 7], [-2, 7], [3, 7]]);
    return { pts, links };
}

export const dream: WorldModule = {
    name: "club-dream",
    async build(ctx) {
        const { scene } = skyScene({ top: TOP, horizon: HORIZON, bottom: 0x05070f, fog: [60, 700] });
        // The sky's own dome draws first, so the water sits over it.
        const skyDome = scene.children.find((o) => o.renderOrder === -1);
        if (skyDome) skyDome.renderOrder = -3;
        scene.environment = ctx.environment;
        scene.environmentIntensity = 0.25;

        const stars = starDome(MOON);
        scene.add(stars.dome);
        const water = sea({ top: TOP, horizon: HORIZON, deep: 0x02040a, moonDir: MOON });
        scene.add(water.water);

        const path = pathThrough([
            [0, 5, 20],
            [2, 5.6, -5],
            [-3, 7, -35],
            [-1, 9.4, -65],
            [2.5, 11.6, -95],
            [0, 13.5, -120],
        ]);
        const end = path.getPointAt(1);
        const at = new THREE.Vector3();
        const pathX = (z: number) => {
            let best = 0;
            let d = Infinity;
            for (let i = 0; i <= 40; i++) {
                path.getPointAt(i / 40, at);
                if (Math.abs(at.z - z) < d) {
                    d = Math.abs(at.z - z);
                    best = at.x;
                }
            }
            return best;
        };

        const R = random(41);
        const palette = WARM.map((c) => new THREE.Color(c));
        const lanterns: Lantern[] = [];
        const field = ctx.mobile ? 190 : 340;
        const pathXs = Array.from({ length: 36 }, (_, i) => pathX(60 - (i * 400) / 35));
        for (let i = 0; i < field; i++) {
            const z = 50 - R() * 360;
            let x = (R() < 0.5 ? -1 : 1) * (9 + R() * R() * 100);
            const px = pathXs[Math.min(35, Math.max(0, Math.round(((60 - z) * 35) / 400)))];
            x += px;
            const hd = Math.abs(x - px);
            lanterns.push({
                position: new THREE.Vector3(x, 80 * Math.pow(R(), 1.7), z),
                scale: 1.0 + hd * 0.03 + R() * 0.5,
                yaw: (R() - 0.5) * 1.3,
                speed: 0.5 + R() * 0.9,
                phase: R() * 6.283,
                colour: palette[Math.floor(R() * palette.length)].clone().multiplyScalar(0.8 + R() * 0.5),
                seed: R(),
            });
        }
        // The flock that becomes a laptop in the sky, ahead of where the path ends.
        const shape = constellation();
        const mid = new THREE.Vector3(end.x, end.y + 3.5, end.z - 52);
        const size = 0.9;
        shape.pts.forEach(([px, py], i) => {
            const target = new THREE.Vector3(mid.x + px * size, mid.y + py * size, mid.z);
            lanterns.push({
                position: target.clone().add(new THREE.Vector3((R() - 0.5) * 120, (R() - 0.3) * 30, (R() - 0.5) * 70 + 15)),
                scale: 1.9,
                yaw: 0,
                speed: 0,
                phase: R() * 6.283,
                colour: new THREE.Color(0xcfe0ff).multiplyScalar(0.9),
                target,
                seed: i / shape.pts.length,
            });
        });
        const glow = canvasTexture(128, 128, (g, w) => {
            const grad = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
            grad.addColorStop(0, "rgba(255,255,255,1)");
            grad.addColorStop(0.08, "rgba(255,255,255,0.5)");
            grad.addColorStop(0.25, "rgba(255,255,255,0.12)");
            grad.addColorStop(0.6, "rgba(255,255,255,0.02)");
            grad.addColorStop(1, "rgba(255,255,255,0)");
            g.fillStyle = grad;
            g.fillRect(0, 0, w, w);
        });
        const festival = createLanterns(lanterns, { map: glow });
        for (const mesh of festival.meshes) scene.add(mesh);

        // The lines that draw the constellation once its lanterns have settled.
        const lineGeometry = new THREE.BufferGeometry().setFromPoints(
            shape.links.flatMap(([a, b]) => {
                const point = (k: number) => new THREE.Vector3(mid.x + shape.pts[k][0] * size, mid.y + shape.pts[k][1] * size, mid.z);
                return [point(a), point(b)];
            }),
        );
        const lineMaterial = new THREE.LineBasicMaterial({ color: 0xaec4ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
        scene.add(new THREE.LineSegments(lineGeometry, lineMaterial));

        const light = sunlight(scene, { dir: MOON.clone().setY(0.25), color: 0xbdd0ff, intensity: 1.4, sky: 0x6072b0, ground: 0x151c36, ambient: 0.55, mobile: ctx.mobile });
        light.sun.castShadow = false;
        const lantern = new THREE.DirectionalLight(0xffb070, 0.9);
        lantern.position.set(0.3, -0.4, 1);
        scene.add(lantern);

        const members = SLOTS.slice(0, ctx.mobile ? 5 : 7).map((s, i): Slot => {
            const join = 0.13 + i * 0.095;
            // They start at the water's surface and climb.
            const startY = 0.4 - path.getPointAt(join).y;
            return { ...s, join, accent: ACCENTS[i], from: [START[i][0], startY, START[i][1]] };
        });
        const flock = createFlock(scene, ctx.laptop, members, { glow: 0xffb070, glowSize: 1.5, span: 0.12, midi: PENTATONIC });

        return {
            scene,
            exposure: 1.25,
            path,
            steer: 1.6,
            shot,
            update(f) {
                const t = f.still ? 14 : 14 + f.t;
                const join = THREE.MathUtils.smoothstep(f.c, 0.3, 0.9);
                festival.set(t, join);
                stars.time.value = f.still ? 0 : f.t;
                water.time.value = f.still ? 0 : f.t;
                lineMaterial.opacity = 0.6 * THREE.MathUtils.smoothstep(join, 0.85, 1);
                light.follow(f.laptop);
                return { screen: "club", joined: flock.update(f) };
            },
        };
    },
};
