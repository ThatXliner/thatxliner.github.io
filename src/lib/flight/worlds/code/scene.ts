import * as THREE from "three";
import type { WorldContext, WorldFrame } from "../contract";
import { fbm, random, skyScene, sunlight } from "../kit";
import { atmosphere, beaconLights, matchFog, cityTraffic, ground, haze, lamps, stars, type Look, towers, type TowerOptions } from "./city";

/** How tall the city wants to be: taller toward the middle, tallest along the avenue at x = 0. */
export const skyline = (x: number, z: number) => {
    const n = fbm(x * 0.007 + 9, z * 0.007) * 0.5 + 0.5;
    return 12 + 88 * Math.pow(n, 1.5) * (1 + 0.5 * Math.exp(-(x * x) / 1600));
};

export interface CityConfig {
    seed: number;
    look: Look;
    cols: [number, number];
    rows: [number, number];
    height?: TowerOptions["height"];
    /** Where the key light comes from; the sky's sun can differ. */
    lightDir?: THREE.Vector3;
    reserve?: TowerOptions["reserve"];
    /** z of the first and last lamp down the avenue. */
    avenue: [number, number];
}

/** The code city: sky, ground, towers, traffic, lamps and the lights that keep the laptop in view. */
export function city(ctx: WorldContext, cfg: CityConfig) {
    const { look } = cfg;
    const { scene, sky } = skyScene({ top: look.top.getHex(), horizon: look.horizon.getHex(), bottom: look.bottom.getHex(), fog: [30, look.fogFar], sun: { dir: look.dir, color: look.sun.getHex(), size: look.sunSize } });
    matchFog(scene, 0.5);
    scene.environment = ctx.environment;
    scene.environmentIntensity = 0.12;
    const light = sunlight(scene, { dir: (cfg.lightDir ?? look.dir).clone().setY(0.55), color: look.light.getHex(), intensity: look.lightI, sky: look.hemiSky.getHex(), ground: look.hemiGround.getHex(), ambient: look.hemiI, shadow: 4, mobile: ctx.mobile });
    light.sun.shadow.camera.far = 70;
    light.sun.shadow.camera.updateProjectionMatrix();
    // A little light that rides with the laptop, so it always reads against the dark.
    const glow = new THREE.PointLight(0x9ad8ff, 3.5, 9, 1.6);
    scene.add(glow);

    const starfield = stars(cfg.seed + 2, ctx.mobile ? 300 : 700);
    scene.add(starfield, ground(ctx.mobile));
    const built = towers({ seed: cfg.seed, mobile: ctx.mobile, cols: cfg.cols, rows: cfg.rows, height: cfg.height ?? skyline, reserve: cfg.reserve });
    scene.add(built.wallMesh, built.plainMesh);
    const beacons = beaconLights(built.beacons);
    scene.add(...beacons.groups);
    const cars = cityTraffic({ cols: cfg.cols, rows: cfg.rows, mobile: ctx.mobile, seed: cfg.seed + 5 });
    scene.add(cars.mesh);

    const posts: { x: number; z: number }[] = [];
    for (let z = cfg.avenue[0]; z > cfg.avenue[1]; z -= 18) posts.push({ x: -6.1, z }, { x: 6.1, z: z - 9 });
    scene.add(...lamps(posts));

    // Neon wash hung low over the streets.
    const rand = random(cfg.seed + 9);
    const spots: Parameters<typeof haze>[0] = [];
    for (let i = 0; i < (ctx.mobile ? 60 : 160); i++) {
        const mag = rand() < 0.5;
        spots.push({ at: new THREE.Vector3((Math.floor(rand() * 8) - 4) * 36 + (rand() - 0.5) * 8, 2 + rand() * 24, cfg.avenue[0] - rand() * (cfg.avenue[0] - cfg.avenue[1])), size: 22 + rand() * 30, colour: new THREE.Color(mag ? 0x7a2a9a : 0x1f5aa8).multiplyScalar(0.7) });
    }
    scene.add(haze(spots, 0.22, true));

    const grade = atmosphere(scene, sky, light, [built.material]);
    return {
        scene,
        sky,
        light,
        grade,
        wallMaterial: built.material,
        stars: starfield.material as THREE.PointsMaterial,
        /** Everything that moves by itself, plus the lights that follow the laptop. */
        tick(f: WorldFrame) {
            light.follow(f.laptop);
            glow.position.copy(f.laptop).add(UP_A);
            cars.update(f.still ? 0 : f.t, ctx.renderer);
            beacons.update(f.still ? 0.5 : f.t);
        },
    };
}
const UP_A = new THREE.Vector3(0, 0.5, 0.3);
