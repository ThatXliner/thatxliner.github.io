import * as THREE from "three";
import type { ChapterId } from "../timeline";
import type { WorldModule } from "./contract";
import { pathThrough, skyScene, sunlight } from "./kit";

/** A bare world (sky, flat ground, straight path) standing in until the real one is built. */
export const placeholder = (name: string, screen: ChapterId, colour: number): WorldModule => ({
    name,
    async build(ctx) {
        const { scene } = skyScene({ top: 0x0b1020, horizon: colour, fog: [4, 60] });
        const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.9 }));
        ground.receiveShadow = true;
        scene.add(ground);
        const light = sunlight(scene, { dir: new THREE.Vector3(1, 2, 1), color: 0xffffff, intensity: 2, sky: 0xbfd0ff, ground: 0x202020, ambient: 0.5, mobile: ctx.mobile });
        const path = pathThrough([
            [0, 1.2, 0],
            [0, 1.2, -60],
        ]);
        return {
            scene,
            exposure: 1,
            path,
            steer: 0.5,
            shot: () => ({ back: 0.7, up: 0.15, side: 0, ahead: 2, fov: 42 }),
            update(f) {
                light.follow(f.laptop);
                return { screen };
            },
        };
    },
});
