import * as THREE from "three";
import type { Shot, WorldContext, WorldInstance } from "../contract";
import { pathThrough } from "../kit";
import { Slabs } from "./facade";
import { NIGHT } from "./city";
import { city } from "./scene";

const lerp = THREE.MathUtils.lerp;

/** Knots of a shot: [c, back, up, side, ahead, fov]. */
export type ShotKey = readonly [number, number, number, number, number, number];
export function shotThrough(keys: readonly ShotKey[]) {
    return (c: number): Shot => {
        let i = 0;
        while (i < keys.length - 2 && c > keys[i + 1][0]) i++;
        const a = keys[i];
        const b = keys[i + 1];
        const t = THREE.MathUtils.smootherstep(c, a[0], b[0]);
        return { back: lerp(a[1], b[1], t), up: lerp(a[2], b[2], t), side: lerp(a[3], b[3], t), ahead: lerp(a[4], b[4], t), fov: lerp(a[5], b[5], t) };
    };
}

export async function build(ctx: WorldContext): Promise<WorldInstance> {
    const world = city(ctx, { seed: 21, look: NIGHT, cols: [-9, 8], rows: [-12, 2], avenue: [30, -420] });
    // Two sky bridges across the avenue, one the laptop flies under and one it climbs past.
    const bridges = new Slabs();
    bridges.add({ x: 0, z: -66, w: 17, d: 5, y0: 24, y1: 28, bright: 1.1, tint: [0.9, 1, 1.15], u: 6, v: 11, underside: true });
    bridges.add({ x: 0, z: -122, w: 17, d: 5, y0: 30, y1: 34, bright: 1.1, tint: [1.1, 0.95, 1.1], u: 3, v: 40, underside: true });
    world.scene.add(new THREE.Mesh(bridges.walls_(), world.wallMaterial), new THREE.Mesh(bridges.plain_(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));

    const path = pathThrough([
        [0, 2.8, 10],
        [-2.4, 3.4, -6],
        [2.6, 5, -24],
        [-2.2, 7, -42],
        [2.4, 8, -60],
        [-1.6, 10, -78],
        [1, 14, -96],
        [0, 24, -110],
        [0, 52, -128],
        [0, 92, -150],
        [0, 120, -176],
    ]);
    const shot = shotThrough([
        [0, 1.5, 0.35, 0, 3, 46],
        [0.22, 2.4, 0.8, 1.4, 4, 50],
        [0.5, 1.7, 0.4, -1.4, 3, 44],
        [0.72, 2.4, 0.9, 0, 4, 50],
        [1, 3.4, 1.6, 0, 5, 58],
    ]);
    let lastStreet = 99;
    return {
        scene: world.scene,
        exposure: 1.05,
        path,
        steer: 1.6,
        halftone: true,
        shot,
        update(f) {
            world.tick(f);
            const street = Math.floor((f.laptop.z + 18) / 36);
            if (street !== lastStreet && f.c > 0.02 && f.c < 0.9) f.sound.tick();
            lastStreet = street;
            return { screen: "code" };
        },
    };
}
