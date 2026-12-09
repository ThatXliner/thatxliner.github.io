import * as THREE from "three";
import type { WorldInstance, WorldModule } from "./contract";
import { pathThrough, skyScene } from "./kit";
import { buildDream } from "./billion/dream";
import { buildBig } from "./billion/big";
import { AXIS, buildHall } from "./billion/hall";
import { helix, lerp, shotTrack, smoothstep, type P3 } from "./billion/common";

const DUSK = { top: 0x1d2352, horizon: 0xf2a37e, bottom: 0x2b2233, sun: 0xffb98a };

/** Capitol hall waypoints: up the steps, through the doors, down the nave, into the rotunda and round it, rising. */
export function hallApproach(): P3[] {
    return [
        [0, 1.9, 30],
        [0, 1.95, 18],
        [0, 2.3, 8],
        [0, 2.9, 0],
        [0, 3.2, -10],
        [0, 3.5, -24],
        [0, 3.8, -36],
        [1.0, 3.9, -46],
        [3.8, 4.0, -52],
        [7.6, 4.1, -57.5],
    ];
}

/** Cumulative share of a waypoint list's polyline length, to place camera keys at landmarks. */
export function shares(pts: P3[]) {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
    return (i: number) => cum[Math.min(i, cum.length - 1)] / cum[cum.length - 1];
}

export const literal: WorldModule = {
    name: "billion-literal",
    async build(ctx): Promise<WorldInstance> {
        const { scene } = skyScene({ top: DUSK.top, horizon: DUSK.horizon, bottom: DUSK.bottom, fog: [90, 500], sun: { dir: new THREE.Vector3(-0.7, 0.05, -0.6), color: DUSK.sun, size: 0.02 } });
        const hall = buildHall(scene, ctx, { grate: false });
        (scene.fog as THREE.Fog).color.set(0xc4766f);

        const pts = hallApproach();
        const helixStart = pts.length;
        const N = 150;
        const spiral: P3[] = [];
        helix(
            spiral,
            AXIS,
            Math.PI / 2,
            Math.PI * 4.5,
            (s) => (s < 0.45 ? lerp(10, 9.4, s / 0.45) : lerp(9.4, 1.6, smoothstep(s, 0.45, 0.95))),
            (s) => lerp(4.3, 36.4, s * s * (3 - 2 * s) * 0.5 + s * 0.5),
            (Math.PI * 4) / N,
        );
        pts.push(...spiral);
        const helixEnd = pts.length - 1;
        pts.push([2.0, 40.5, -63.8], [2.6, 44.5, -68.5], [3.6, 50, -80], [4.6, 56, -100], [5, 61, -130], [5, 64, -170]);
        const share = shares(pts);
        const at = (s: number) => share(helixStart + Math.round(s * (helixEnd - helixStart)));

        const shot = shotTrack([
            [0, 0.85, 0.28, 0, 2.4, 40],
            [share(2), 2.3, 0.8, 0.5, 6, 46],
            [share(4), 1.9, 0.4, 0.2, 7, 50],
            [share(6), 2.4, 0.2, 0.0, 6, 54],
            [at(0.02), 2.7, -0.2, 1.0, 3, 56],
            [at(0.22), 3.2, -1.6, 1.5, 2, 62],
            [at(0.48), 3.4, -2.0, 2.0, 1.5, 66],
            [at(0.74), 3.0, -1.6, 1.0, 1.4, 64],
            [at(0.95), 2.6, -1.3, 0.2, 1.0, 62],
            [share(helixEnd + 1), 3.0, -0.4, 0, 1, 58],
            [share(helixEnd + 3), 3.6, 0.9, 0.8, 3, 52],
            [share(helixEnd + 4), 3.0, 2.0, 0.6, 6, 50],
            [1, 1.1, 0.5, 0, 3, 42],
        ]);

        const instance: WorldInstance = {
            scene,
            exposure: 0.95,
            path: pathThrough(pts),
            steer: 1.1,
            shot,
            update(f) {
                hall.update(f, ctx.renderer);
                const out = smoothstep(f.laptop.y, 33, 46);
                hall.hemi.intensity = lerp(0.24, 0.55, out);
                instance.exposure = lerp(0.95, 1.05, out);
                return { screen: "billion" };
            },
        };
        return instance;
    },
};

export const dream: WorldModule = { name: "billion-dream", build: buildDream };
export const big: WorldModule = { name: "billion-big", build: buildBig };
