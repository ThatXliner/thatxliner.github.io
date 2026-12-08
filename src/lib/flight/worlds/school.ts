import * as THREE from "three";
import type { WorldModule } from "./contract";
import { fbm, pathThrough, random, skyScene, sunlight, terrain } from "./kit";
import { signTexture, streakTexture, FACADE_H, FACADE_LEN, FIELD, LOT, LOT_BANDS, chainlinkTexture, concreteTexture, facadeTextures, fieldTexture, glowTexture, grassTexture, lockerTexture, lotTexture, tiled } from "./school/textures";
import { box, glowPoints, instanced, keyframes, merge, put, slab, worldUV } from "./school/util";

export { dream } from "./school/dream";

/**
 * A generic California public high school at golden hour. The laptop flies down a covered
 * walkway past the lockers, out over the quad between low classroom wings (some windows lit
 * with schedule dashboards), through a breezeway, and low across the sports field as the stadium
 * lights come on, with the parking lot and the hills beyond.
 */
const FIELD_Z = -150;
const FIELD_LIGHTS: [number, number][] = [[-43, -112], [43, -112], [-43, -188], [43, -188]];
const STUCCO = 0xd9c9ab;

type Wing = { face: "+x" | "-x" | "+z" | "-z"; at: number; depth: number; a: number; b: number; seed: number };

export const literal: WorldModule = {
    name: "school-literal",
    async build(ctx) {
        const rand = random(2022);
        const sunDir = new THREE.Vector3(-0.55, 0.1, -1).normalize();
        const { scene } = skyScene({ top: 0x35427a, horizon: 0xffb677, bottom: 0x2a2430, fog: [40, 350], sun: { dir: sunDir, color: 0xffd9a2, size: 0.022 } });
        const glow = glowTexture();

        // Hills all round, rising away from the flat campus.
        const flat = (x: number, z: number) => Math.hypot(Math.max(Math.abs(x) - 118, 0), Math.max(z - 48, 0, -236 - z));
        const hillHeight = (x: number, z: number) => {
            const s = THREE.MathUtils.smoothstep(flat(x, z), 0, 150);
            return -0.06 + s * (34 + fbm(x * 0.006, z * 0.006) * 30 + fbm(x * 0.03, z * 0.03) * 3.5);
        };
        const green = new THREE.Color(0x56693a);
        const gold = new THREE.Color(0x927f48);
        const scrub = new THREE.Color(0x3a4730);
        const tmp = new THREE.Color();
        scene.add(
            terrain({
                size: 900,
                segments: ctx.mobile ? 150 : 230,
                centre: [0, -130],
                height: hillHeight,
                colour: (x, z, y) => {
                    const n = fbm(x * 0.02, z * 0.02) * 0.5 + 0.5;
                    tmp.copy(green).lerp(gold, THREE.MathUtils.smoothstep(n + y * 0.012, 0.35, 0.95));
                    return tmp.lerp(scrub, Math.max(0, fbm(x * 0.05 + 9, z * 0.05)) * 0.6);
                },
            }),
        );

        // Lights on the hills: a scatter of houses, a few already lit.
        const houses: number[] = [];
        while (houses.length < 3 * 320) {
            const x = (rand() - 0.5) * 760;
            const z = -240 - rand() * 220;
            const y = hillHeight(x, z);
            if (y > 6) houses.push(x, y + 1.5, z);
        }
        scene.add(glowPoints(houses, glow, 5, 0xffc47a, 0.8));

        // Ground: grass across the campus, concrete where people walk.
        const grassTex = tiled(grassTexture(), 230 / 5, 290 / 5);
        const grass = new THREE.Mesh(slab(-118, 118, 48, -236, 0), new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 }));
        grass.receiveShadow = true;
        scene.add(grass);

        const patches = [
            slab(-3.4, 3.4, 8, -30, 0.04),
            slab(-3.2, 3.2, -28, -86, 0.04),
            slab(-22, 22, -57.8, -54.2, 0.04),
            slab(-4.6, 4.6, -84, -98, 0.04),
            slab(-3.2, 3.2, -98, -106, 0.04),
            slab(-22, -17.6, -29, -84, 0.04),
            slab(22, 17.6, -27, 16, 0.04),
            slab(22, 17.6, -50, -84, 0.04),
            slab(-47, 47, -84.2, -98.2, 0.035),
            new THREE.CircleGeometry(8.5, 48).rotateX(-Math.PI / 2).translate(0, 0.045, -56),
        ];
        const paving = new THREE.Mesh(worldUV(merge(patches), 1 / 3), new THREE.MeshStandardMaterial({ map: concreteTexture(), roughness: 0.92 }));
        paving.material.map!.wrapS = paving.material.map!.wrapT = THREE.RepeatWrapping;
        paving.receiveShadow = true;
        scene.add(paving);

        // Buildings: stucco boxes, with the facade planes carrying the lit windows.
        const { map: facadeMap, glow: facadeGlow } = facadeTextures(5, ctx.mobile);
        const wings: Wing[] = [
            { face: "+x", at: -22, depth: 14, a: -30, b: -55, seed: 0.1 },
            { face: "+x", at: -22, depth: 14, a: -58, b: -84, seed: 0.45 },
            { face: "-x", at: 22, depth: 14, a: -27, b: -6, seed: 0.7 },
            { face: "-x", at: 22, depth: 14, a: -3, b: 16, seed: 0.25 },
            { face: "-x", at: 22, depth: 14, a: -30, b: -48, seed: 0.85 },
            { face: "-x", at: 22, depth: 14, a: -51, b: -84, seed: 0.55 },
            { face: "+z", at: -84, depth: 14, a: -42, b: -4.5, seed: 0.35 },
            { face: "+z", at: -84, depth: 14, a: 4.5, b: 42, seed: 0.95 },
        ];
        const walls: THREE.BufferGeometry[] = [box(-18, -3.4, 0, FACADE_H, -30, 8), box(-42, -4.5, 0, FACADE_H, -98, -84), box(4.5, 42, 0, FACADE_H, -98, -84), box(-4.5, 4.5, 3.9, FACADE_H, -98, -84)];
        const faces: THREE.BufferGeometry[] = [];
        const roofs: THREE.BufferGeometry[] = [slab(-18, -3.4, 8, -30, FACADE_H + 0.02), slab(-42, -4.5, -84, -98, FACADE_H + 0.02), slab(4.5, 42, -84, -98, FACADE_H + 0.02)];
        const facing = (face: Wing["face"], at: number, a: number, b: number, seed: number) => {
            const len = Math.abs(b - a);
            const mid = (a + b) / 2;
            const g = new THREE.PlaneGeometry(len, FACADE_H);
            const uv = g.attributes.uv;
            for (let i = 0; i < uv.count; i++) uv.setX(i, seed + (uv.getX(i) * len) / FACADE_LEN);
            if (face === "+x") g.rotateY(Math.PI / 2).translate(at + 0.02, FACADE_H / 2, mid);
            else if (face === "-x") g.rotateY(-Math.PI / 2).translate(at - 0.02, FACADE_H / 2, mid);
            else if (face === "+z") g.translate(mid, FACADE_H / 2, at + 0.02);
            else g.rotateY(Math.PI).translate(mid, FACADE_H / 2, at - 0.02);
            faces.push(g);
        };
        for (const w of wings) {
            const lo = Math.min(w.a, w.b);
            const hi = Math.max(w.a, w.b);
            if (w.face === "+z") {
                facing("+z", w.at, w.a, w.b, w.seed);
                facing("-z", w.at - w.depth, w.a, w.b, w.seed + 0.3);
                continue;
            }
            const near = w.at;
            const far = w.face === "+x" ? w.at - w.depth : w.at + w.depth;
            walls.push(box(Math.min(near, far), Math.max(near, far), 0, FACADE_H, lo, hi));
            roofs.push(slab(Math.min(near, far), Math.max(near, far), lo, hi, FACADE_H + 0.02));
            facing(w.face, w.at, lo, hi, w.seed);
            // Covered walkway along the face, on columns.
            const out = w.face === "+x" ? w.at + 4.4 : w.at - 4.4;
            walls.push(box(Math.min(w.at, out), Math.max(w.at, out), 3.4, 3.66, lo, hi));
            for (let z = lo + 1.5; z < hi; z += 6) walls.push(box(out - 0.2, out + 0.2, 0, 3.4, z - 0.2, z + 0.2));
            for (let i = 0; i < 4; i++) roofs.push(box(lo + 3 + rand() * (hi - lo - 6) - 1, lo + 3 + rand() * (hi - lo - 6) + 1.2, FACADE_H, FACADE_H + 1.1, Math.min(near, far) + 2 + rand() * 6, Math.min(near, far) + 4 + rand() * 6));
        }
        // The walkway: a flat roof on columns beside the locker wall, open to the lawn.
        walls.push(box(-3.4, 3.5, 3.3, 3.58, -28, 8), box(2.65, 3.1, 2.95, 3.3, -28, 8));
        for (let i = 0; i < 8; i++) walls.push(box(2.7, 3.1, 0, 3.3, 5.5 - i * 4.5 - 0.2, 5.5 - i * 4.5 + 0.2));
        const stucco = new THREE.MeshStandardMaterial({ color: STUCCO, emissive: 0x24190e, roughness: 0.95 });
        const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(6.9, 36).rotateX(Math.PI / 2).translate(0.05, 3.29, -10), new THREE.MeshStandardMaterial({ color: 0xf0e6d2, emissive: 0x3a2e20, roughness: 1 }));
        scene.add(ceiling);
        const wallMesh = new THREE.Mesh(merge(walls), stucco);
        wallMesh.castShadow = wallMesh.receiveShadow = true;
        const faceMesh = new THREE.Mesh(merge(faces), new THREE.MeshStandardMaterial({ map: facadeMap, emissiveMap: facadeGlow, emissive: 0xffffff, emissiveIntensity: 1.3, roughness: 0.85 }));
        const roofMesh = new THREE.Mesh(merge(roofs), new THREE.MeshStandardMaterial({ color: 0x5f5850, roughness: 1 }));
        roofMesh.receiveShadow = true;
        scene.add(wallMesh, faceMesh, roofMesh);

        // Lockers down the walkway, and classroom doors between the banks.
        const lockerTex = lockerTexture(["#2d6f78", "#2a4f7a", "#8a3b30", "#4f5d66", "#c28a2e", "#3d7a58"]);
        const banks: [number, number][] = [[-1.5, -9.42], [-12.4, -20.32], [-23.3, -27.26]];
        const lockers = banks.map(([a, b]) => {
            const len = Math.abs(b - a);
            const g = new THREE.PlaneGeometry(len, 1.98).rotateY(Math.PI / 2).translate(-3.38, 1.1, (a + b) / 2);
            const uv = g.attributes.uv;
            for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * len) / 1.98);
            return g;
        });
        const lockerMesh = new THREE.Mesh(merge(lockers), new THREE.MeshStandardMaterial({ map: tiled(lockerTex, 1, 1), roughness: 0.45, metalness: 0.25 }));
        lockerMesh.receiveShadow = true;
        scene.add(lockerMesh);
        const doors: THREE.Matrix4[] = [];
        const doorGlass: THREE.Matrix4[] = [];
        for (const z of [-10.91, -21.81]) {
            put(doors, -3.42, 1.1, z, 0, 0.14, 2.2, 1.15);
            put(doorGlass, -3.33, 1.55, z, Math.PI / 2, 0.3, 1.0, 1);
        }
        scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x243b5c, roughness: 0.5 }), doors));
        scene.add(instanced(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffd896, side: THREE.DoubleSide }), doorGlass));
        const fixtures: THREE.Matrix4[] = [];
        for (let z = 3; z > -28; z -= 4.5) put(fixtures, 0, 3.27, z, 0, 0.35, 0.05, 1.8);
        const benchGeo = merge([box(-0.9, 0.9, 0.42, 0.48, -0.25, 0.25), box(-0.9, 0.9, 0.62, 0.95, -0.28, -0.23), box(-0.8, -0.72, 0, 0.42, -0.2, 0.2), box(0.72, 0.8, 0, 0.42, -0.2, 0.2)]);
        const benchMat = new THREE.MeshStandardMaterial({ color: 0x7a5538, roughness: 0.8 });
        const benches: THREE.Matrix4[] = [];
        for (const z of [-6, -14.5, -23]) put(benches, 2.35, 0, z, -Math.PI / 2);
        // Digital signs on the locker wall show the schedule.
        const signs = merge([-5.2, -16.4].map((z) => new THREE.PlaneGeometry(1.8, 1.0125).rotateY(Math.PI / 2).translate(-3.37, 2.75, z)));
        scene.add(new THREE.Mesh(signs, new THREE.MeshBasicMaterial({ map: signTexture(), toneMapped: false })));
        // Breezeway lights.
        for (const z of [-86, -90, -94]) put(fixtures, 0, 3.86, z, 0, 2.2, 0.05, 0.3);

        scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xfff0cf }), fixtures));

        // Trees: crowns of lumpy blobs on short trunks, kept off the flight corridor.
        const trunks: THREE.Matrix4[] = [];
        const crowns: THREE.Matrix4[] = [];
        const crownColours: THREE.Color[] = [];
        const leafA = new THREE.Color(0x3d6a34);
        const leafB = new THREE.Color(0x8a9440);
        const shadows: THREE.Matrix4[] = [];
        const away = new THREE.Vector2(-sunDir.x, -sunDir.z).normalize();
        const heading = Math.atan2(-away.y, away.x);
        const cast = (x: number, z: number, length: number, width: number) => put(shadows, x + (away.x * length) / 2, 0.07, z + (away.y * length) / 2, heading, length, 1, width);
        const tree = (x: number, z: number, size: number) => {
            cast(x, z, size * 4.2, size * 1.1);
            put(trunks, x, size * 0.5, z, rand() * 6, size * 0.07, size, size * 0.07, (rand() - 0.5) * 0.1);
            const blobs = 6 + Math.floor(rand() * 4);
            for (let i = 0; i < blobs; i++) {
                const a = rand() * 6.28;
                const r = rand() * size * 0.5;
                const s = size * (0.3 + rand() * 0.22);
                put(crowns, x + Math.cos(a) * r, size * (0.95 + rand() * 0.4), z + Math.sin(a) * r, rand() * 6, s, s * 0.78, s, rand(), rand());
                crownColours.push(leafA.clone().lerp(leafB, rand() * 0.7));
            }
        };
        const scatterTrees = (n: number, x0: number, x1: number, z0: number, z1: number, s0: number, s1: number, keep?: (x: number, z: number) => boolean) => {
            for (let i = 0; i < n; i++) {
                const x = x0 + rand() * (x1 - x0);
                const z = z0 + rand() * (z1 - z0);
                if (!keep || keep(x, z)) tree(x, z, s0 + rand() * (s1 - s0));
            }
        };
        const quad = ctx.mobile ? 0.6 : 1;
        scatterTrees(Math.floor(24 * quad), -17, -7.5, -32, -82, 4, 6.5);
        scatterTrees(Math.floor(24 * quad), 7.5, 17, -32, -82, 4, 6.5);
        scatterTrees(Math.floor(10 * quad), 8, 19, 10, -26, 4, 6.5);
        scatterTrees(Math.floor(30 * quad), -110, -52, 10, -230, 5, 8);
        scatterTrees(Math.floor(30 * quad), 52, 110, 10, -100, 5, 8);
        scatterTrees(Math.floor(18 * quad), -60, 60, -232, -218, 5, 8);
        scatterTrees(Math.floor(22 * quad), -60, 60, 24, 40, 5, 8);
        scene.add(instanced(new THREE.CylinderGeometry(0.6, 1, 1, 6), new THREE.MeshStandardMaterial({ color: 0x6a5240, roughness: 1 }), trunks));
        scene.add(instanced(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ roughness: 0.95, emissive: 0x2a2208, emissiveIntensity: 0.6 }), crowns, crownColours));

        // Palms along the lot and the field edge.
        const palmTrunks: THREE.Matrix4[] = [];
        const fronds: THREE.Matrix4[] = [];
        for (let i = 0; i < 22; i++) {
            const x = i < 11 ? 44 + (i % 3) * 2 : -50 - (i % 3) * 3;
            const z = -100 - (i % 11) * 9.5;
            const h = 10 + rand() * 5;
            put(palmTrunks, x, h / 2, z, 0, 0.3, h, 0.3, (rand() - 0.5) * 0.1);
            for (let f = 0; f < 9; f++) put(fronds, x, h, z, (f / 9) * 6.28, 1, 1, 1, 1.15 + rand() * 0.3, 0);
        }
        scene.add(instanced(new THREE.CylinderGeometry(0.6, 1, 1, 6), new THREE.MeshStandardMaterial({ color: 0x5c4a3a, roughness: 1 }), palmTrunks));
        scene.add(instanced(new THREE.ConeGeometry(0.45, 4.8, 4).translate(0, 2.4, 0), new THREE.MeshStandardMaterial({ color: 0x3f5a2d, roughness: 0.9, flatShading: true }), fronds));

        // Lamp posts on the quad and in the lot, glowing points for each.
        const poles: THREE.Matrix4[] = [];
        const heads: THREE.Matrix4[] = [];
        const lampGlow: number[] = [];
        const lampShadows: [number, number, number][] = [];
        const lamp = (x: number, z: number, h: number) => {
            put(poles, x, h / 2, z, 0, 0.07, h, 0.07);
            put(heads, x, h + 0.1, z, 0, 0.38, 0.14, 0.38);
            lampGlow.push(x, h + 0.2, z);
            lampShadows.push([x, z, h]);
        };
        for (let z = -34; z > -84; z -= 12) lamp(-5, z, 4.4), lamp(5, z, 4.4);
        for (const z of [-92, -108]) lamp(-6, z, 4.4), lamp(6, z, 4.4);
        for (const x of [61.5, 85.5])
            for (let z = -112; z > -164; z -= 16) lamp(x, z, 8);
        scene.add(instanced(new THREE.CylinderGeometry(1, 1, 1, 6), new THREE.MeshStandardMaterial({ color: 0x2b2d31, roughness: 0.6 }), poles));
        scene.add(instanced(new THREE.CylinderGeometry(1, 0.7, 1, 8), new THREE.MeshBasicMaterial({ color: 0xffe2b0 }), heads));
        const lampPoints = glowPoints(lampGlow, glow, 4.5, 0xffc88a, 0.9);
        scene.add(lampPoints);

        // Benches around the plaza, and students heading home.
        const seats: THREE.Matrix4[] = [];
        for (let i = 0; i < 10; i++) {
            const a = (i / 10) * 6.28;
            if (Math.abs(Math.cos(a)) < 0.5) continue;
            put(seats, Math.cos(a) * 7.4, 0.04, -56 + Math.sin(a) * 7.4, Math.atan2(-Math.cos(a), -Math.sin(a)));
        }
        scene.add(instanced(benchGeo, benchMat, [...benches, ...seats]));
        const student = merge([new THREE.CapsuleGeometry(0.14, 0.95, 3, 8).translate(0, 0.95, 0), new THREE.SphereGeometry(0.11, 8, 6).translate(0, 1.68, 0)]);
        const kids: THREE.Matrix4[] = [];
        const kidColours: THREE.Color[] = [];
        const tones = [0x22304a, 0x4a2a2a, 0x2c4a45, 0x6a5a40, 0x33323a, 0x7a3b3b];
        for (let i = 0; i < 26; i++) {
            const onPath = rand() < 0.6;
            const z = -32 - rand() * 50;
            const x = onPath ? (rand() < 0.5 ? -1 : 1) * (7 + rand() * 4) : (rand() - 0.5) * 36;
            if (Math.abs(x) < 6) continue;
            put(kids, x, 0.04, z, rand() * 6.28, 1, 0.9 + rand() * 0.25, 1);
            kidColours.push(new THREE.Color(tones[Math.floor(rand() * tones.length)]));
        }

        const runners: THREE.Matrix4[] = [];
        const runnerColours: THREE.Color[] = [];
        for (let i = 0; i < 16; i++) {
            const x = (rand() < 0.5 ? -1 : 1) * (5 + rand() * 24);
            const z = -108 - rand() * 84;
            put(runners, x, 0.08, z, rand() * 6.28, 1, 0.9 + rand() * 0.2, 1);
            runnerColours.push(new THREE.Color(tones[Math.floor(rand() * tones.length)]));
            cast(x, z, 6, 0.5);
        }
        scene.add(instanced(student, new THREE.MeshStandardMaterial({ roughness: 1 }), [...kids, ...runners], [...kidColours, ...runnerColours]));

        // Flagpole in the quad, with a plain teal pennant.
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 11, 8).translate(0, 5.5, 0), new THREE.MeshStandardMaterial({ color: 0xcfd2d6, metalness: 0.6, roughness: 0.35 }));
        pole.position.set(11, 0, -45);
        pole.castShadow = true;
        const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.1), new THREE.MeshStandardMaterial({ color: 0x2f7d86, side: THREE.DoubleSide, roughness: 0.9 }));
        flag.position.set(11.9, 10.2, -45);
        scene.add(pole, flag);

        // The field: track, markings, goals, bleachers, fence, and four light towers.
        const fieldMat = new THREE.MeshStandardMaterial({ map: fieldTexture(ctx.mobile), roughness: 0.95, alphaTest: 0.5 });
        const field = new THREE.Mesh(new THREE.PlaneGeometry(FIELD.w, FIELD.l).rotateX(-Math.PI / 2).translate(0, 0.06, FIELD_Z), fieldMat);
        field.receiveShadow = true;
        scene.add(field);
        const goalMat = new THREE.MeshStandardMaterial({ color: 0xe9c84a, roughness: 0.4, metalness: 0.3 });
        const goals = [-114, -186].map((z) => merge([new THREE.CylinderGeometry(0.07, 0.07, 3, 6).translate(0, 1.5, z), new THREE.CylinderGeometry(0.07, 0.07, 5.6, 6).rotateZ(Math.PI / 2).translate(0, 3, z), new THREE.CylinderGeometry(0.06, 0.06, 4.4, 6).translate(-2.8, 5.2, z), new THREE.CylinderGeometry(0.06, 0.06, 4.4, 6).translate(2.8, 5.2, z)]));
        const goalMesh = new THREE.Mesh(merge(goals), goalMat);
        goalMesh.castShadow = true;
        scene.add(goalMesh);
        const stands: THREE.BufferGeometry[] = [];
        for (let i = 0; i < 6; i++) stands.push(box(-44.5 - i * 0.9, -43.6 - i * 0.9 + 0.9, 0, 0.5 + i * 0.5, -122, -178));
        const bleachers = new THREE.Mesh(merge(stands), new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.5, metalness: 0.4 }));
        bleachers.castShadow = bleachers.receiveShadow = true;
        scene.add(bleachers);
        const chain = chainlinkTexture();
        const fenceParts = [-40, 40].map((x) => {
            const g = new THREE.PlaneGeometry(104, 3);
            const uv = g.attributes.uv;
            for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 26, uv.getY(i) * 0.75);
            return g.rotateY(Math.PI / 2).translate(x, 1.5, FIELD_Z);
        });
        const fence = new THREE.Mesh(merge(fenceParts), new THREE.MeshBasicMaterial({ map: tiled(chain, 1, 1), transparent: true, alphaTest: 0.2, side: THREE.DoubleSide, opacity: 0.55 }));
        scene.add(fence);
        const fencePosts: THREE.Matrix4[] = [];
        for (let z = -98; z >= -202; z -= 6) for (const x of [-40, 40]) put(fencePosts, x, 1.5, z, 0, 0.05, 3, 0.05);
        scene.add(instanced(new THREE.CylinderGeometry(1, 1, 1, 5), new THREE.MeshStandardMaterial({ color: 0x585c62, roughness: 0.6 }), fencePosts));

        const towerPoles: THREE.Matrix4[] = [];
        const banksM: THREE.Matrix4[] = [];
        const towerGlow: number[] = [];
        for (const [x, z] of FIELD_LIGHTS) {
            put(towerPoles, x, 13, z, 0, 0.45, 26, 0.45);
            put(banksM, x, 26.4, z, x < 0 ? Math.PI / 2 : -Math.PI / 2, 6.5, 3.2, 0.5);
            for (let i = 0; i < 6; i++) towerGlow.push(x + (x < 0 ? 0.5 : -0.5), 25.4 + (i % 2) * 2, z - 2.5 + i);
        }
        scene.add(instanced(new THREE.CylinderGeometry(0.8, 1, 1, 6), new THREE.MeshStandardMaterial({ color: 0x70757c, roughness: 0.5, metalness: 0.5 }), towerPoles));
        const bankMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        const bankMesh = instanced(new THREE.BoxGeometry(1, 1, 1), bankMat, banksM);
        bankMesh.castShadow = false;
        scene.add(bankMesh);
        const towerPoints = glowPoints(towerGlow, glow, 13, 0xfff0d0, 0);
        scene.add(towerPoints);

        // The parking lot: asphalt with painted stalls and parked cars.
        const lotW = LOT.x1 - LOT.x0;
        const lotL = LOT.z0 - LOT.z1;
        const asphalt = new THREE.Mesh(new THREE.PlaneGeometry(lotW, lotL).rotateX(-Math.PI / 2).translate((LOT.x0 + LOT.x1) / 2, 0.05, (LOT.z0 + LOT.z1) / 2), new THREE.MeshStandardMaterial({ map: lotTexture(ctx.mobile), roughness: 0.75 }));
        asphalt.receiveShadow = true;
        scene.add(asphalt);
        const carGeo = merge([box(-2.15, 2.15, 0.25, 0.95, -0.9, 0.9), box(-1.2, 1.0, 0.95, 1.5, -0.8, 0.8)]);
        const cc = carGeo.attributes.position.count;
        const carCol = new Float32Array(cc * 3);
        for (let i = 0; i < cc; i++) {
            const dark = carGeo.attributes.position.getY(i) > 0.96 ? 0.12 : 1;
            carCol.set([dark, dark, dark], i * 3);
        }
        carGeo.setAttribute("color", new THREE.BufferAttribute(carCol, 3));
        const cars: THREE.Matrix4[] = [];
        const carColours: THREE.Color[] = [];
        const paint = [0xc9c9cc, 0x1d2430, 0x8a1f24, 0x2c4a7a, 0xe8e8ea, 0x44474d, 0x3f6a52, 0xb3b0a5];
        for (const bx of LOT_BANDS)
            for (let k = 0; k < 22; k++)
                if (rand() < 0.66) {
                    put(cars, bx + (rand() - 0.5) * 0.5, 0.05, LOT.z0 - (k + 0.5) * 2.7, rand() < 0.5 ? 0 : Math.PI);
                    carColours.push(new THREE.Color(paint[Math.floor(rand() * paint.length)]));
                }
        scene.add(instanced(carGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.5 }), cars, carColours));

        for (const [x, z, h] of lampShadows) cast(x, z, h * 4, 0.35);
        for (const z of [-114, -186]) cast(0, z, 24, 6.4);
        const shadowMesh = instanced(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: streakTexture(), color: 0x15122a, transparent: true, opacity: 0.38, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), shadows);
        shadowMesh.castShadow = shadowMesh.receiveShadow = false;
        scene.add(shadowMesh);

        // Birds wheeling over the quad.
        const wing = new THREE.BufferGeometry();
        wing.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0.3, -1.1, 0.1, -0.1, 0, 0, -0.1, 0, 0, 0.3, 1.1, 0.1, -0.1, 0, 0, -0.1], 3));
        wing.computeVertexNormals();
        const birds = new THREE.InstancedMesh(wing, new THREE.MeshBasicMaterial({ color: 0x17141c, side: THREE.DoubleSide }), 16);
        birds.frustumCulled = false;
        scene.add(birds);
        const bird = new THREE.Object3D();

        const light = sunlight(scene, { dir: new THREE.Vector3(-0.55, 0.32, -1), color: 0xff9d52, intensity: 5, sky: 0xb4bcf0, ground: 0xa39b8e, ambient: 1.0, shadow: 5, mobile: ctx.mobile });
        const fill = new THREE.PointLight(0xfff0dc, 0, 12, 1.6);
        scene.add(fill);

        const path = pathThrough([
            [0, 1.55, 8],
            [0, 1.55, -10],
            [0, 1.6, -27],
            [0, 2.0, -34],
            [0.4, 3.8, -44],
            [-0.4, 5.2, -56],
            [0.3, 4.6, -68],
            [0, 3.0, -79],
            [0, 2.3, -89],
            [0, 2.0, -99],
            [0, 1.5, -118],
            [0, 1.2, -142],
            [0.4, 1.4, -160],
            [0, 1.8, -176],
        ]);

        const smooth = THREE.MathUtils.smoothstep;
        return {
            scene,
            exposure: 1.05,
            path,
            steer: 1.2,
            // Close and low in the walkway, a crane up as it opens onto the quad, tight through the breezeway, then skimming the field.
            shot: keyframes([
                [0, 1.2, 0.35, 0.5, 3, 42],
                [0.13, 1.1, 0.3, 0, 3.5, 42],
                [0.24, 3.2, 1.6, -1.4, 7, 50],
                [0.38, 4.6, 2.4, 1.2, 8, 54],
                [0.5, 1.4, 0.4, 0, 4, 42],
                [0.62, 1.8, 0.28, 0.5, 5, 44],
                [0.86, 2.4, 0.5, -0.4, 8, 46],
                [1, 0.8, 0.22, 0, 1.6, 38],
            ]),
            update(f) {
                light.follow(f.laptop);
                const z = f.laptop.z;
                const walk = 1 - smooth(z, -32, -24);
                const breeze = 1 - smooth(Math.abs(z + 91) - 7, 0, 5);
                fill.intensity = 22 * walk + 14 * breeze;
                fill.position.set(f.laptop.x, f.laptop.y + 0.9, f.laptop.z - 0.6);
                const on = smooth(f.c, 0.45, 0.9);
                towerPoints.material.opacity = on;
                const k = 0.35 + 0.65 * on;
                bankMat.color.setRGB(k, k * 0.97, k * 0.88);
                lampPoints.material.opacity = 0.55 + 0.4 * smooth(f.c, 0.1, 0.7);
                if (!f.still) {
                    for (let i = 0; i < 16; i++) {
                        const a = f.t * (0.12 + (i % 4) * 0.02) + i * 1.7;
                        const r = 14 + (i % 5) * 4;
                        bird.position.set(Math.cos(a) * r, 15 + (i % 4) * 2.2 + Math.sin(f.t * 1.3 + i) * 0.4, -56 + Math.sin(a) * r * 1.5);
                        bird.rotation.set(0, -a, Math.sin(f.t * 5 + i * 2) * 0.35);
                        bird.scale.set(1 + 0.15 * Math.sin(f.t * 6 + i), 1, 1);
                        bird.updateMatrix();
                        birds.setMatrixAt(i, bird.matrix);
                    }
                    birds.instanceMatrix.needsUpdate = true;
                    flag.rotation.y = Math.sin(f.t * 1.6) * 0.25;
                }
                return { screen: "school" };
            },
        };
    },
};
