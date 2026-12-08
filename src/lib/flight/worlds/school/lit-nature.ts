import * as THREE from "three";
import { fbm, terrain } from "../kit";
import { barkTexture, frondTexture, leafClump } from "./lit-tex";
import { canopyGeometry, foliageMaterial, palmCrownGeometry, palmTrunkGeometry, trunkGeometry } from "./foliage";
import { streak, type Env } from "./lit-util";
import { instanced, put } from "./util";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/** Hills all round, rising from the flat campus: dry gold grass, olive scrub, dark oak folds, house lights. */
export function buildHills(env: Env) {
    const { scene, rand } = env;
    const flat = (x: number, z: number) => Math.hypot(Math.max(Math.abs(x) - 118, 0), Math.max(z - 48, 0, -236 - z));
    const hillHeight = (x: number, z: number) => {
        const s = THREE.MathUtils.smoothstep(flat(x, z), 0, 150);
        return -0.06 + s * (34 + fbm(x * 0.006, z * 0.006) * 30 + fbm(x * 0.03, z * 0.03) * 3.5);
    };
    const green = new THREE.Color(0x5a6c38);
    const gold = new THREE.Color(0xa08b4c);
    const scrub = new THREE.Color(0x3b4830);
    const dark = new THREE.Color(0x2a3624);
    const tmp = new THREE.Color();
    scene.add(
        terrain({
            size: 900,
            segments: env.mobile ? 130 : 200,
            centre: [0, -130],
            height: hillHeight,
            colour: (x, z, y) => {
                const n = fbm(x * 0.02, z * 0.02) * 0.5 + 0.5;
                tmp.copy(green).lerp(gold, THREE.MathUtils.smoothstep(n + y * 0.012, 0.3, 0.9));
                tmp.lerp(scrub, Math.max(0, fbm(x * 0.05 + 9, z * 0.05)) * 0.6);
                tmp.lerp(dark, THREE.MathUtils.smoothstep(fbm(x * 0.012 + 4, z * 0.012 - 3), 0.15, 0.4) * 0.55);
                return tmp.multiplyScalar(0.92 + fbm(x * 0.4, z * 0.4) * 0.12);
            },
        }),
    );

    // Chaparral and oak clumps in the folds: shrub masses drawn with the campus shrubs.
    let guard = 0;
    const clumps = env.mobile ? 70 : 150;
    while (env.shrubs.matrices.length < clumps && guard++ < 20000) {
        const x = (rand() - 0.5) * 820;
        const z = -125 - rand() * 330;
        const y = hillHeight(x, z);
        if (y < 3 || y > 22 || fbm(x * 0.012 + 4, z * 0.012 - 3) < 0.12 + rand() * 0.2) continue;
        const s = 3 + rand() * 4;
        put(env.shrubs.matrices, x, y - 0.3, z, rand() * 6.28, s * (1 + rand() * 0.6), s * (0.8 + rand() * 0.5), s);
        env.shrubs.colours.push(new THREE.Color(0.7, 0.78, 0.55).lerp(new THREE.Color(0.9, 0.86, 0.6), rand()));
    }

    // Lights of houses on the hillsides.
    const houses: number[] = [];
    while (houses.length < 3 * 150) {
        const x = (rand() - 0.5) * 760;
        const z = -250 - rand() * 220;
        const y = hillHeight(x, z);
        if (y > 8) houses.push(x, y + 1.5, z);
    }
    env.glowAt.push(...houses);
}

type Variant = { kind: "broad" | "oak" | "pale"; seed: number };
const VARIANTS: Variant[] = [
    { kind: "broad", seed: 1 },
    { kind: "broad", seed: 2 },
    { kind: "oak", seed: 3 },
];

/** Trees in layered leaf-card crowns on real trunks, palms along the lot, and shrubs at the building feet. */
export function buildTrees(env: Env) {
    const { scene, rand } = env;
    const sun = env.sunToward;
    const barkTex = barkTexture("#5b4636", "rgba(140,115,90,0.45)");
    const barkMat = new THREE.MeshStandardMaterial({ map: barkTex, roughness: 1, side: THREE.DoubleSide });
    const mats = {
        broad: foliageMaterial(leafClump(11, "broad"), sun, 0.4),
        oak: foliageMaterial(leafClump(12, "oak"), sun, 0.36),
        pale: foliageMaterial(leafClump(13, "pale"), sun, 0.4),
    };
    const canopies = VARIANTS.map((v) => canopyGeometry(rand, { centre: [0, 1.38, 0], radii: v.kind === "oak" ? [1.05, 0.62, 1.05] : [0.92, 0.7, 0.92], lobes: 26, perLobe: env.mobile ? 9 : 15, fill: env.mobile ? 50 : 90, cardSize: v.kind === "oak" ? [0.3, 0.44] : [0.26, 0.4] }));
    const trunks = VARIANTS.map((v) => trunkGeometry(rand, { forkAt: v.kind === "oak" ? 0.45 : 0.7, limbs: v.kind === "oak" ? 5 : 4, reach: 0.55, top: 1.4 }));
    const lists = VARIANTS.map(() => ({ crown: [] as THREE.Matrix4[], trunk: [] as THREE.Matrix4[], cols: [] as THREE.Color[] }));
    const tintA = new THREE.Color(0.92, 1.0, 0.86);
    const tintB = new THREE.Color(1.06, 1.02, 0.82);
    const placed: [number, number, number][] = [];
    const tree = (x: number, z: number, size: number) => {
        const vi = Math.floor(rand() * VARIANTS.length);
        const l = lists[vi];
        const ry = rand() * 6.28;
        const sx = size * (0.9 + rand() * 0.2);
        const sy = size * (0.88 + rand() * 0.24);
        put(l.trunk, x, 0, z, ry, sx, sy, sx);
        put(l.crown, x, 0, z, ry, sx, sy, sx);
        l.cols.push(tintA.clone().lerp(tintB, Math.pow(rand(), 1.6)).multiplyScalar(0.92 + rand() * 0.16));
        placed.push([x, z, size]);
        streak(env, x, z, size * 5.2, size * 1.6);
    };
    const grove = (n: number, x0: number, x1: number, z0: number, z1: number, s0: number, s1: number, gap: number) => {
        let made = 0;
        let tries = 0;
        while (made < n && tries++ < n * 40) {
            const x = x0 + rand() * (x1 - x0);
            const z = z0 + rand() * (z1 - z0);
            if (placed.some(([px, pz, ps]) => Math.hypot(px - x, pz - z) < gap * Math.max(ps, 4) * 0.5 + gap * 2)) continue;
            tree(x, z, s0 + rand() * (s1 - s0));
            made++;
        }
    };
    const q = env.mobile ? 0.6 : 1;
    grove(Math.floor(9 * q), -17, -8.5, -34, -80, 4.6, 6.2, 1.2);
    grove(Math.floor(9 * q), 8.5, 17, -34, -80, 4.6, 6.2, 1.2);
    grove(Math.floor(5 * q), 9, 19, 10, -26, 4.6, 6.2, 1.2);
    grove(Math.floor(16 * q), -110, -52, 10, -230, 5, 7.5, 1.1);
    grove(Math.floor(14 * q), 52, 110, 10, -100, 5, 7.5, 1.1);
    grove(Math.floor(12 * q), -60, 60, -234, -214, 5, 7.5, 1.1);
    grove(Math.floor(10 * q), -60, 60, 24, 40, 5, 7.5, 1.1);
    VARIANTS.forEach((v, i) => {
        const l = lists[i];
        if (!l.crown.length) return;
        const trunk = instanced(trunks[i], barkMat, l.trunk);
        const crown = instanced(canopies[i], mats[v.kind], l.crown, l.cols);
        crown.castShadow = true;
        scene.add(trunk, crown);
    });

    // Palms along the lot and the field edge: tall ringed trunks, fan crowns with a skirt of dead fronds.
    const palmTrunkGeo = palmTrunkGeometry(0.05);
    const live = palmCrownGeometry(rand, false);
    const dry = palmCrownGeometry(rand, true);
    const dc = dry.attributes.color;
    for (let i = 0; i < dc.count; i++) dc.setXYZ(i, dc.getX(i) * 1.15, dc.getY(i) * 0.78, dc.getZ(i) * 0.5);
    const crownGeo = mergeGeometries([live, dry], false)!;
    const trunkList: THREE.Matrix4[] = [];
    const crownList: THREE.Matrix4[] = [];
    for (let i = 0; i < 22; i++) {
        const x = i < 11 ? 44 + (i % 3) * 2 : -50 - (i % 3) * 3;
        const z = -100 - (i % 11) * 9.5;
        const h = 10 + rand() * 5;
        const ry = rand() * 6.28;
        const lean = 0.05 * h;
        put(trunkList, x, 0, z, ry, h, h, h);
        const s = 0.9 + rand() * 0.35;
        put(crownList, x + Math.cos(ry) * lean, h, z - Math.sin(ry) * lean, rand() * 6.28, s, s, s);
        streak(env, x, z, h * 3.2, 1.2);
    }
    const palmTrunk = instanced(palmTrunkGeo, new THREE.MeshStandardMaterial({ map: barkTexture("#7a6246", "rgba(190,165,130,0.3)", true), roughness: 1 }), trunkList);
    const palmCrown = instanced(crownGeo, foliageMaterial(frondTexture(false), sun, 0.55), crownList);
    scene.add(palmTrunk, palmCrown);

    // Shrubs: low rounded masses at the building feet and under the walkway columns.
    const bushGeo = canopyGeometry(rand, { centre: [0, 0.42, 0], radii: [0.9, 0.42, 0.7], lobes: 8, perLobe: 7, fill: 14, cardSize: [0.3, 0.46] });
    const bushes = env.shrubs.matrices;
    const bushCols = env.shrubs.colours;
    for (const [x, sgn, z0, z1] of [[-22, 1, -30, -84], [22, -1, -27, 16], [22, -1, -30, -84]] as [number, number, number, number][]) {
        for (let z = Math.max(z0, z1) - 1; z > Math.min(z0, z1) + 1; z -= 2.6 + rand() * 3.2) {
            const s = 0.8 + rand() * 0.7;
            put(bushes, x + sgn * (0.7 + rand() * 0.25), 0, z, rand() * 6.28, s * 1.1, s, s);
            bushCols.push(new THREE.Color(0.8, 1, 0.7).lerp(new THREE.Color(1.1, 0.9, 0.6), rand() * 0.6));
        }
    }
    const bush = instanced(bushGeo, mats.broad, bushes, bushCols);
    scene.add(bush);
}
