import * as THREE from "three";
import { chainlinkTexture } from "./textures";
import { fieldTexture, lampBankTexture } from "./lit-tex";
import { addStatic, streak, type Env } from "./lit-util";
import { glowPoints, merge } from "./util";

export const FIELD = { w: 76, l: 104 };
export const FIELD_Z = -150;
export const FIELD_LIGHTS: [number, number][] = [[-43, -112], [43, -112], [-43, -188], [43, -188]];

/** The stadium: striped turf and track, goals, bleachers with a press box, a chain-link fence, four light towers. */
export function buildField(env: Env) {
    const { scene } = env;
    const field = new THREE.Mesh(new THREE.PlaneGeometry(FIELD.w, FIELD.l).rotateX(-Math.PI / 2).translate(0, 0.06, FIELD_Z), new THREE.MeshStandardMaterial({ map: fieldTexture(FIELD, env.mobile), roughness: 0.95, alphaTest: 0.5 }));
    field.receiveShadow = true;
    scene.add(field);

    const goalParts: [THREE.BufferGeometry, number][] = [];
    for (const z of [-114, -186]) {
        goalParts.push([new THREE.CylinderGeometry(0.08, 0.08, 3, 8).translate(0, 1.5, z), 0xe9c84a]);
        goalParts.push([new THREE.CylinderGeometry(0.08, 0.08, 5.6, 8).rotateZ(Math.PI / 2).translate(0, 3, z), 0xe9c84a]);
        for (const x of [-2.8, 2.8]) goalParts.push([new THREE.CylinderGeometry(0.06, 0.06, 4.4, 8).translate(x, 5.2, z), 0xe9c84a]);
        goalParts.push([new THREE.CylinderGeometry(0.2, 0.2, 1.8, 8).translate(0, 0.9, z + (z < -150 ? 0.4 : -0.4)), 0xefefea]);
    }
    addStatic(env, goalParts);
    for (const z of [-114, -186]) streak(env, 0, z, 26, 3.5);

    // Bleachers on the west side: planks, risers, a back rail, trusses, and a press box on top.
    const stand: [THREE.BufferGeometry, number][] = [];
    const b = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: number) => stand.push([new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), c]);
    const rows = 7;
    for (let i = 0; i < rows; i++) {
        const x = -44.5 - i * 0.9;
        const y = 0.5 + i * 0.5;
        b(x - 0.9, x, y - 0.05, y, -178, -122, 0xaeb3b8);
        b(x, x + 0.04, y - 0.5, y, -178, -122, 0x8a9096);
        b(x - 0.45, x - 0.3, y - 0.2, y - 0.05, -178, -122, 0x777c82);
    }
    for (let z = -178; z <= -122; z += 4) {
        b(-51.5, -51.35, 0, 3.85, z - 0.04, z + 0.04, 0x6d7278);
        for (let i = 0; i < rows; i++) b(-44.5 - i * 0.9 - 0.5, -44.5 - i * 0.9 - 0.42, 0, 0.5 + i * 0.5, z - 0.04, z + 0.04, 0x6d7278);
    }
    b(-51.5, -51.4, 3.85, 4.9, -178, -122, 0x8a9096);
    b(-51.55, -51.35, 4.85, 4.95, -178, -122, 0x6d7278);
    b(-57.8, -54.6, 7.2, 9.8, -156, -144, 0xdcd2bb);
    b(-58.0, -54.4, 9.8, 10.1, -156.4, -143.6, 0x2f6a73);
    b(-54.55, -54.4, 7.7, 9.3, -155.4, -144.6, 0x1a2030);
    addStatic(env, stand);

    // Fence: chain link between steel posts with a top rail.
    const chain = chainlinkTexture();
    chain.wrapS = chain.wrapT = THREE.RepeatWrapping;
    const fenceParts = [-40, 40].map((x) => {
        const g = new THREE.PlaneGeometry(104, 3);
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 52, uv.getY(i) * 1.5);
        return g.rotateY(Math.PI / 2).translate(x, 1.5, FIELD_Z);
    });
    scene.add(new THREE.Mesh(merge(fenceParts), new THREE.MeshBasicMaterial({ map: chain, transparent: true, alphaTest: 0.2, side: THREE.DoubleSide, opacity: 0.6 })));
    const fenceSteel: [THREE.BufferGeometry, number][] = [];
    for (let z = -98; z >= -202; z -= 6) for (const x of [-40, 40]) fenceSteel.push([new THREE.CylinderGeometry(0.05, 0.05, 3, 6).translate(x, 1.5, z), 0x585c62]);
    for (const x of [-40, 40]) fenceSteel.push([new THREE.CylinderGeometry(0.035, 0.035, 104, 6).rotateX(Math.PI / 2).translate(x, 3, FIELD_Z), 0x585c62]);
    addStatic(env, fenceSteel);

    // Light towers: tapered steel poles carrying banks of lamps that come on.
    const poles: [THREE.BufferGeometry, number][] = [];
    const banks: THREE.BufferGeometry[] = [];
    const towerGlow: number[] = [];
    for (const [x, z] of FIELD_LIGHTS) {
        poles.push([new THREE.CylinderGeometry(0.2, 0.42, 26, 10).translate(x, 13, z), 0x80858c]);
        poles.push([new THREE.BoxGeometry(0.3, 0.3, 7).translate(x, 25.6, z), 0x5a5e64]);
        const face = x < 0 ? 1 : -1;
        poles.push([new THREE.BoxGeometry(0.4, 3.5, 6.8).translate(x + face * 0.25, 27.3, z), 0x26282c]);
        banks.push(new THREE.PlaneGeometry(6.6, 3.3).rotateY((face * Math.PI) / 2).translate(x + face * 0.5, 27.3, z));
        for (let i = 0; i < 6; i++) towerGlow.push(x + face * 0.9, 26.2 + (i % 2) * 2.2, z - 2.5 + i);
    }
    addStatic(env, poles);
    const bankMat = new THREE.MeshBasicMaterial({ map: lampBankTexture(), color: 0xffffff, toneMapped: false });
    scene.add(new THREE.Mesh(merge(banks), bankMat));
    const towerPoints = glowPoints(towerGlow, env.glow, 13, 0xfff0d0, 0);
    scene.add(towerPoints);
    for (const [x, z] of FIELD_LIGHTS) streak(env, x, z, 26 * 5, 0.8);
    return { bankMat, towerPoints };
}
