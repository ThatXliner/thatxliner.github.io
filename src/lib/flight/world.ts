import * as THREE from "three";
import { createBillboards } from "./billboards";
import { createCampus } from "./campus";
import { createField } from "./field";
import { createFlags } from "./flags";
import { createFlock } from "./flock";
import type { Laptop } from "./laptop";
import { createRoad, type Road } from "./road";
import { CHAPTERS, type ChapterId, type Frame } from "./timeline";

/** The air in a world: sky and fog, key and rim light, how much the surroundings reflect, exposure. */
interface Air {
    sky: number;
    near: number;
    far: number;
    key: number;
    keyI: number;
    rim: number;
    rimI: number;
    fill: number;
    env: number;
    exposure: number;
}
const AIR: Record<ChapterId, Air> = {
    music: { sky: 0x07080a, near: 2.5, far: 22, key: 0xfff1dc, keyI: 2.6, rim: 0x8fb4ff, rimI: 0.9, fill: 0.35, env: 0.6, exposure: 1.05 },
    code: { sky: 0x06080f, near: 2, far: 20, key: 0xcfd8ff, keyI: 1.5, rim: 0x7a8cff, rimI: 1.3, fill: 0.25, env: 0.12, exposure: 1.05 },
    school: { sky: 0x0a0e1c, near: 3, far: 24, key: 0xffd2a6, keyI: 1.8, rim: 0x6d8cff, rimI: 1.3, fill: 0.3, env: 0.12, exposure: 1.05 },
    club: { sky: 0x0d0b16, near: 3, far: 26, key: 0xffe6c7, keyI: 1.6, rim: 0xc49bff, rimI: 1.1, fill: 0.3, env: 0.12, exposure: 1.05 },
    robot: { sky: 0x0b0e13, near: 4, far: 30, key: 0xffffff, keyI: 2.2, rim: 0x9fc6ff, rimI: 1.2, fill: 0.4, env: 0.2, exposure: 1.1 },
    billion: { sky: 0x05060b, near: 3, far: 24, key: 0xdfe6ff, keyI: 1.2, rim: 0x5c7cff, rimI: 1.4, fill: 0.2, env: 0.08, exposure: 1.05 },
    ctf: { sky: 0x010201, near: 0.8, far: 11, key: 0x2a3a2e, keyI: 0.2, rim: 0x3dff8f, rimI: 0.35, fill: 0.03, env: 0.01, exposure: 1 },
    home: { sky: 0x2a1a30, near: 3, far: 32, key: 0xffb896, keyI: 2.6, rim: 0xc9a2ff, rimI: 1.1, fill: 0.5, env: 0.5, exposure: 1.1 },
};

/**
 * The shot in each world, so no two look alike: how far behind and above the camera rides,
 * how far off to the side, how much it cranes up (or down) by the end of the road, the lens,
 * and how high the laptop flies.
 */
export interface Ride {
    back: number;
    up: number;
    side: number;
    rise: number;
    ahead: number;
    fov: number;
    hover: number;
}
export const RIDE: Record<ChapterId, Ride> = {
    music: { back: 0.62, up: 0.1, side: 0, rise: 0, ahead: 1.6, fov: 38, hover: 0.11 },
    // Low and close, reading the code going under you.
    code: { back: 0.46, up: 0.06, side: 0.08, rise: 0, ahead: 1.2, fov: 40, hover: 0.08 },
    // A crane: from between the buildings to above them, looking down on a city of code.
    school: { back: 0.8, up: 0.14, side: 0, rise: 0.95, ahead: 1.8, fov: 44, hover: 0.13 },
    // Tracking alongside the formation, from the right.
    club: { back: 0.55, up: 0.22, side: 1.25, rise: 0.1, ahead: 1.2, fov: 46, hover: 0.15 },
    // On the carpet, wide, looking up at the elevators.
    robot: { back: 0.85, up: 0.03, side: -0.35, rise: 0, ahead: 2, fov: 52, hover: 0.18 },
    // Low, so the screens tower.
    billion: { back: 0.95, up: 0.02, side: 0, rise: 0, ahead: 2, fov: 48, hover: 0.12 },
    // Tight in the dark.
    ctf: { back: 0.42, up: 0.07, side: 0, rise: 0, ahead: 1.3, fov: 36, hover: 0.1 },
    // Coming down out of the sky to the landing.
    home: { back: 1.3, up: 0.8, side: 0, rise: -0.62, ahead: 1.4, fov: 38, hover: 0.11 },
};

/** What a world reports back each frame, for the sound and the screen. */
export interface Echo {
    joined: number;
    captured: number;
    motor: number;
}
export interface WorldEvents {
    join(index: number): void;
    capture(index: number): void;
}

export interface World {
    id: ChapterId;
    scene: THREE.Scene;
    road: Road;
    air: Air;
    /** Lights follow the laptop; the set piece plays to where it is. */
    update(frame: Frame, events: WorldEvents, len?: number): Echo;
}

export async function createWorlds(
    renderer: THREE.WebGLRenderer,
    laptop: Laptop,
    billionScreens: string[],
    environment: THREE.Texture,
    shadowSize: number,
): Promise<World[]> {
    return Promise.all(
        CHAPTERS.map(async (id) => {
            const air = AIR[id];
            const scene = new THREE.Scene();
            scene.background = new THREE.Color(air.sky);
            scene.fog = new THREE.Fog(air.sky, air.near, air.far);
            scene.environment = environment;
            scene.environmentIntensity = air.env;

            const fill = new THREE.HemisphereLight(0xbfd0ff, 0x0a0806, air.fill);
            const key = new THREE.DirectionalLight(air.key, air.keyI);
            key.castShadow = true;
            key.shadow.mapSize.setScalar(shadowSize);
            Object.assign(key.shadow.camera, { left: -0.7, right: 0.7, top: 0.7, bottom: -0.7, near: 0.1, far: 5 });
            key.shadow.bias = -0.0004;
            key.shadow.normalBias = 0.01;
            const rim = new THREE.DirectionalLight(air.rim, air.rimI);
            scene.add(fill, key, key.target, rim, rim.target);

            const road = createRoad(scene, renderer, id);
            const none: Echo = { joined: 0, captured: 0, motor: 0 };
            let piece: (frame: Frame, events: WorldEvents) => Partial<Echo> = () => none;
            if (id === "school") {
                const campus = createCampus(scene);
                piece = (frame) => (campus.update(frame), {});
            } else if (id === "club") {
                const flock = createFlock(scene, laptop);
                piece = (frame, events) => (flock.update(frame, events.join), { joined: flock.joinedCount(frame.d) });
            } else if (id === "robot") {
                const field = createField(scene);
                piece = (frame) => ({ motor: field.update(frame) });
            } else if (id === "billion") {
                const boards = await createBillboards(scene, billionScreens);
                piece = (frame) => (boards.update(frame), {});
            } else if (id === "ctf") {
                const flags = createFlags(scene);
                piece = (frame, events) => ({ captured: flags.update(frame, events.capture) });
            }

            return {
                id,
                scene,
                road,
                air,
                update(frame, events, len) {
                    const at = frame.laptop;
                    key.position.set(at.x + 1.1, 1.0, at.z + 0.2);
                    key.target.position.copy(at);
                    rim.position.set(at.x - 1, 0.4, at.z - 2);
                    rim.target.position.copy(at);
                    road.update(frame, len);
                    return { ...none, ...piece(frame, events) };
                },
            } satisfies World;
        }),
    );
}
