import * as THREE from "three";
import type { WorldModule } from "../contract";
import { pathThrough, random, skyScene, sunlight } from "../kit";
import { box, glowPoints, instanced, keyframes, merge, put } from "./util";
import { chalkboardTexture, cloudTexture, glowTexture, lockerTexture, tiled, tileTexture } from "./textures";

/**
 * School, as a dream. An endless hall of lockers under glowing ceiling panels, loose pages
 * lifting out of it. The ceiling gives out and the hall walls climb into a peach and violet
 * sky; the floor breaks into drifting tiles and the laptop flies on over a sea of cloud, through
 * floating classroom desks, chalkboards with diagrams, and open books, with a flock of paper
 * airplanes gliding along beside it.
 */
const HALL = { z0: 14, z1: -86, w: 3.4, ceiling: 4.4, ceilingEnd: -38, wallH: 16 };

/** Something that bobs in place: its home pose, a bob, a slow spin. */
interface Floater {
    x: number;
    y: number;
    z: number;
    ry: number;
    rx: number;
    rz: number;
    s: number;
    ph: number;
    amp: number;
    spin: number;
    targets: [THREE.InstancedMesh, number][];
}

const o = new THREE.Object3D();
o.rotation.order = "YXZ";

function drift(list: Floater[], t: number) {
    for (const f of list) {
        o.position.set(f.x, f.y + Math.sin(t * 0.4 + f.ph) * f.amp, f.z);
        o.rotation.set(f.rx + Math.sin(t * 0.3 + f.ph) * 0.06, f.ry + t * f.spin, f.rz + Math.sin(t * 0.35 + f.ph * 1.3) * 0.05);
        o.scale.setScalar(f.s);
        o.updateMatrix();
        for (const [mesh, i] of f.targets) mesh.setMatrixAt(i, o.matrix);
    }
}

function flagged(...meshes: THREE.InstancedMesh[]) {
    for (const m of meshes) m.instanceMatrix.needsUpdate = true;
}

/** A classroom desk with its chair attached: wood top, steel frame, book rack. Vertex-coloured. */
function deskGeometry() {
    const wood = new THREE.Color(0xc79a62);
    const steel = new THREE.Color(0x6b7480);
    const parts: [THREE.BufferGeometry, THREE.Color][] = [
        [box(-0.3, 0.3, 0.72, 0.76, -0.22, 0.22), wood],
        [box(-0.26, 0.26, 0.48, 0.5, -0.18, 0.18), steel],
        [box(-0.28, -0.25, 0, 0.72, -0.2, -0.17), steel],
        [box(0.25, 0.28, 0, 0.72, -0.2, -0.17), steel],
        [box(-0.28, -0.25, 0, 0.72, 0.17, 0.2), steel],
        [box(0.25, 0.28, 0, 0.72, 0.17, 0.2), steel],
        [box(-0.2, 0.2, 0.42, 0.45, 0.28, 0.62), wood],
        [box(-0.2, 0.2, 0.45, 0.78, 0.6, 0.63), wood],
        [box(-0.18, -0.15, 0, 0.42, 0.3, 0.33), steel],
        [box(0.15, 0.18, 0, 0.42, 0.3, 0.33), steel],
    ];
    for (const [g, c] of parts) {
        const n = g.attributes.position.count;
        const col = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) c.toArray(col, i * 3);
        g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    }
    return merge(parts.map(([g]) => g));
}

function bookGeometry() {
    const cover = new THREE.Color(0x2f5f6b);
    const pages = new THREE.Color(0xf1e8d2);
    const half = (sign: number) => {
        const c = box(0, 0.22 * sign, 0, 0.012, -0.15, 0.15);
        const p = box(0, 0.2 * sign, 0.012, 0.03, -0.14, 0.14);
        for (const [g, col] of [[c, cover], [p, pages]] as const) {
            const n = g.attributes.position.count;
            const a = new Float32Array(n * 3);
            for (let i = 0; i < n; i++) col.toArray(a, i * 3);
            g.setAttribute("color", new THREE.BufferAttribute(a, 3));
        }
        return merge([c, p]).rotateZ(-sign * 0.28);
    };
    return merge([half(1), half(-1)]);
}

/** A little dart: nose, two raised wings and a keel along the fold. Flies toward -z. */
function planeGeometry() {
    const g = new THREE.BufferGeometry();
    const N = [0, 0, -0.18];
    const L = [-0.09, 0.03, 0.14];
    const R = [0.09, 0.03, 0.14];
    const K = [0, -0.03, 0.14];
    g.setAttribute("position", new THREE.Float32BufferAttribute([...N, ...L, ...K, ...N, ...K, ...R], 3));
    g.computeVertexNormals();
    return g;
}

export const dream: WorldModule = {
    name: "school-dream",
    async build(ctx) {
        const rand = random(2023);
        const sunDir = new THREE.Vector3(0.15, 0.11, -1).normalize();
        const { scene } = skyScene({ top: 0x28215f, horizon: 0xff9f8c, bottom: 0x6c4a8c, fog: [14, 260], sun: { dir: sunDir, color: 0xffd8b0, size: 0.014 } });
        scene.environment = ctx.environment;
        scene.environmentIntensity = 0.3;

        const path = pathThrough([
            [0, 1.7, 8],
            [0, 1.7, -22],
            [0, 1.8, -52],
            [0, 2.0, -76],
            [0, 2.7, -89],
            [1.5, 5.2, -104],
            [-2, 8.6, -120],
            [1.2, 10, -136],
            [-1.6, 8.2, -152],
            [0.5, 6.4, -168],
            [0, 5.6, -184],
        ]);
        const trail: THREE.Vector3[] = [];
        for (let i = 0; i <= 120; i++) trail.push(path.getPointAt(i / 120));
        const clearance = (p: THREE.Vector3) => {
            let d = Infinity;
            for (const q of trail) d = Math.min(d, p.distanceTo(q));
            return d;
        };

        // The hall: lockers both sides, a glossy tiled floor, a ceiling of light panels that ends partway.
        const lockerTex = lockerTexture(["#cfa9a2", "#a9bca6", "#dccfb6", "#9fb2c6", "#b99fb6", "#d9ba94"], 8);
        const wallLen = HALL.z0 - HALL.z1;
        const wallGeo = (side: number) => {
            const g = new THREE.PlaneGeometry(wallLen, HALL.wallH);
            const uv = g.attributes.uv;
            for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * wallLen) / 1.98, (uv.getY(i) * HALL.wallH) / 1.98);
            return g.rotateY(side * (Math.PI / 2)).translate(-side * HALL.w, HALL.wallH / 2, (HALL.z0 + HALL.z1) / 2);
        };
        const walls = new THREE.Mesh(merge([wallGeo(1), wallGeo(-1)]), new THREE.MeshStandardMaterial({ map: tiled(lockerTex, 1, 1), roughness: 0.42, metalness: 0.25, emissive: 0x3a302c, emissiveIntensity: 0.55 }));
        walls.receiveShadow = true;
        scene.add(walls);

        const tileTex = tileTexture();
        const floorGeo = new THREE.PlaneGeometry(HALL.w * 2, wallLen).rotateX(-Math.PI / 2).translate(0, 0, (HALL.z0 + HALL.z1) / 2);
        const fuv = floorGeo.attributes.uv;
        for (let i = 0; i < fuv.count; i++) fuv.setXY(i, (fuv.getX(i) * HALL.w * 2) / 1.2, (fuv.getY(i) * wallLen) / 1.2);
        const floor = new THREE.Mesh(floorGeo, new THREE.MeshStandardMaterial({ map: tiled(tileTex, 1, 1), roughness: 0.3, metalness: 0.05 }));
        floor.receiveShadow = true;
        scene.add(floor);

        const ceilLen = HALL.z0 - HALL.ceilingEnd;
        const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(HALL.w * 2, ceilLen).rotateX(Math.PI / 2).translate(0, HALL.ceiling, (HALL.z0 + HALL.ceilingEnd) / 2), new THREE.MeshStandardMaterial({ color: 0xf2e9da, emissive: 0x3a3126, roughness: 1 }));
        scene.add(ceiling);
        const panels: THREE.Matrix4[] = [];
        const pools: THREE.Matrix4[] = [];
        for (let z = 11; z > HALL.ceilingEnd + 1; z -= 3) {
            for (const x of [-1.25, 1.25]) {
                put(panels, x, HALL.ceiling - 0.02, z, 0, 0.45, 0.04, 1.5);
                put(pools, x, 0.03, z, 0, 2.6, 1, 4);
            }
        }
        scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xfff1d2 }), panels));
        const poolMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xffdfae, transparent: true, opacity: 0.14, depthWrite: false, blending: THREE.AdditiveBlending }), pools.length);
        pools.forEach((m, i) => poolMesh.setMatrixAt(i, m));
        scene.add(poolMesh);

        // Pages lifting out of the hall into the open air.
        const sheetGeo = new THREE.PlaneGeometry(0.21, 0.297);
        const sheetCount = ctx.mobile ? 50 : 110;
        const sheets = new THREE.InstancedMesh(sheetGeo, new THREE.MeshStandardMaterial({ color: 0xfaf5ea, emissive: 0x4a443a, side: THREE.DoubleSide, roughness: 0.9 }), sheetCount);
        sheets.frustumCulled = false;
        scene.add(sheets);
        const sheetBase = Array.from({ length: sheetCount }, () => ({ x: (rand() - 0.5) * 5.4, y: rand() * 16, z: HALL.z0 - 4 - rand() * 100, ph: rand() * 6.28, rise: 0.25 + rand() * 0.3 }));

        // Beyond the hall: tiles, locker panels and desks adrift, chalkboards, books, over a sea of cloud.
        const place = (n: number, min: (s: number) => number, spread: number, zMin: number, zMax: number) => {
            const out: THREE.Vector3[] = [];
            let guard = 0;
            while (out.length < n && guard++ < n * 60) {
                const u = rand() * 1.35;
                const base = path.getPointAt(Math.min(u, 1));
                base.z -= Math.max(0, u - 1) * 200;
                if (base.z > zMin) continue;
                const p = new THREE.Vector3(base.x + (rand() - 0.5) * 2 * spread, base.y + (rand() - 0.35) * spread * 0.9, base.z + (rand() - 0.5) * spread);
                if (p.z > zMin || p.z < zMax) continue;
                if (clearance(p) < min(rand())) continue;
                out.push(p);
            }
            return out;
        };
        const floaters: Floater[] = [];
        const mkFloater = (p: THREE.Vector3, s: number, targets: [THREE.InstancedMesh, number][], face = true, spin = 0.04): Floater => ({
            x: p.x,
            y: p.y,
            z: p.z,
            ry: face ? (rand() - 0.5) * 1.3 : rand() * 6.28,
            rx: face ? 0 : (rand() - 0.5) * 1.2,
            rz: (rand() - 0.5) * 0.5,
            s,
            ph: rand() * 6.28,
            amp: 0.15 + rand() * 0.35,
            spin: spin * (rand() - 0.5),
            targets,
        });

        const deskCount = ctx.mobile ? 60 : 150;
        const desks = new THREE.InstancedMesh(deskGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1 }), deskCount);
        desks.castShadow = false;
        desks.frustumCulled = false;
        scene.add(desks);
        place(deskCount, (r) => 3.5 + r * 2, 34, -90, -262).forEach((p, i) => {
            const s = 1.2 + rand() * rand() * 3.2;
            floaters.push(mkFloater(p, s, [[desks, i]], false, 0.12));
        });
        desks.count = floaters.length;

        const boardKinds = 6;
        const frameGeo = box(-1.7, 1.7, -1.1, 1.1, -0.1, 0.0);
        const boardGeo = new THREE.PlaneGeometry(3.2, 2).translate(0, 0, 0.04);
        const perKind = 8;
        const boardMeshes = Array.from({ length: boardKinds }, (_, k) => {
            const m = new THREE.InstancedMesh(boardGeo, new THREE.MeshStandardMaterial({ map: chalkboardTexture(k), roughness: 0.9, emissive: 0x1c2a22 }), perKind);
            m.frustumCulled = false;
            scene.add(m);
            return m;
        });
        const frames = new THREE.InstancedMesh(frameGeo, new THREE.MeshStandardMaterial({ color: 0x8a6240, roughness: 0.6 }), boardKinds * perKind);
        frames.frustumCulled = false;
        scene.add(frames);
        // Big boards flanking the flight, angled in toward it, then a scatter of smaller ones.
        const kindOrder = [2, 5, 0, 1, 3, 4];
        const used = new Array<number>(boardKinds).fill(0);
        const boards: Floater[] = [];
        const addBoard = (p: THREE.Vector3, s: number, ry: number, kind: number) => {
            const f = mkFloater(p, s, [[frames, boards.length], [boardMeshes[kind], used[kind]++]], true, 0);
            f.ry = ry;
            boards.push(f);
        };
        for (let i = 0; i < 10; i++) {
            const base = path.getPointAt(0.5 + (i / 9) * 0.46);
            const side = i % 2 ? 1 : -1;
            addBoard(new THREE.Vector3(base.x + side * (10 + rand() * 7), base.y + (rand() - 0.35) * 8, base.z - rand() * 4), 2.2 + rand() * 1.1, -side * (0.35 + rand() * 0.35), kindOrder[i % 6]);
        }
        for (const [x, y, z, side] of [[-13, 7, -206, -1], [14, 4, -224, 1], [-4, 11, -244, -1]] as const) addBoard(new THREE.Vector3(x, y, z), 2.6 + rand(), -side * 0.3, kindOrder[(boards.length + 2) % 6]);
        const extra = ctx.mobile ? 10 : 30;
        place(extra, (r) => 5 + r * 3, 36, -92, -262).forEach((p, i) => {
            const kind = (i + 3) % boardKinds;
            if (used[kind] < perKind) addBoard(p, 1.1 + rand() * rand() * 2.4, (rand() - 0.5) * 1.1, kind);
        });
        boardMeshes.forEach((m, k) => (m.count = used[k]));
        frames.count = boards.length;

        const slabCount = ctx.mobile ? 24 : 56;
        const slabs = new THREE.InstancedMesh(new THREE.BoxGeometry(1.98, 1.98, 0.4), new THREE.MeshStandardMaterial({ map: tiled(lockerTex, 1, 1), roughness: 0.45, metalness: 0.2, emissive: 0x3a302c, emissiveIntensity: 0.5 }), slabCount);
        slabs.frustumCulled = false;
        scene.add(slabs);
        place(slabCount, (r) => 4 + r * 3, 40, -84, -262).forEach((p, i) => floaters.push(mkFloater(p, 1 + rand() * 2.2, [[slabs, i]], false, 0.06)));
        slabs.count = Math.min(slabCount, floaters.filter((f) => f.targets[0][0] === slabs).length);

        const bookCount = ctx.mobile ? 20 : 48;
        const books = new THREE.InstancedMesh(bookGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }), bookCount);
        books.frustumCulled = false;
        scene.add(books);
        const bookSpots = place(bookCount, (r) => 2.6 + r * 2, 26, -90, -262);
        bookSpots.forEach((p, i) => floaters.push(mkFloater(p, 1.6 + rand() * 2.4, [[books, i]], false, 0.15)));
        books.count = bookSpots.length;

        // The hall floor breaking up into tiles as it leaves the hall.
        const tileCount = ctx.mobile ? 30 : 64;
        const tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.14, 1.6), new THREE.MeshStandardMaterial({ map: tiled(tileTex, 1, 1), roughness: 0.2 }), tileCount);
        tiles.frustumCulled = false;
        scene.add(tiles);
        for (let i = 0; i < tileCount; i++) {
            const k = i / tileCount;
            const z = HALL.z1 - 0.5 - Math.pow(k, 1.3) * 70;
            const spreadX = 3.4 + k * 14;
            const p = new THREE.Vector3((rand() - 0.5) * 2 * spreadX, -k * 6 + (rand() - 0.5) * (1 + k * 10), z);
            if (clearance(p) < 2.4) {
                p.x += p.x < 0 ? -4 : 4;
            }
            floaters.push(mkFloater(p, 1, [[tiles, i]], false, 0.1));
        }

        // Cloud sea beneath, lit peach.
        const cloudCount = ctx.mobile ? 70 : 150;
        const clouds = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: cloudTexture(), color: 0xffc9b4, transparent: true, opacity: 0.6, depthWrite: false }), cloudCount);
        const cloudList: THREE.Matrix4[] = [];
        for (let i = 0; i < cloudCount; i++) put(cloudList, (rand() - 0.5) * 520, -18 - rand() * 14, 40 - rand() * 360, rand() * 6.28, 50 + rand() * 60, 1, 50 + rand() * 60);
        cloudList.forEach((m, i) => clouds.setMatrixAt(i, m));
        scene.add(clouds);
        const underCloud = new THREE.InstancedMesh(clouds.geometry, new THREE.MeshBasicMaterial({ map: clouds.material.map, color: 0x9a78b0, transparent: true, opacity: 0.5, depthWrite: false }), cloudCount);
        for (let i = 0; i < cloudCount; i++) {
            put(cloudList, (rand() - 0.5) * 600, -40 - rand() * 12, 40 - rand() * 360, rand() * 6.28, 80 + rand() * 80, 1, 80 + rand() * 80);
            underCloud.setMatrixAt(i, cloudList[cloudList.length - 1]);
        }
        scene.add(underCloud);

        // Chalk dust and motes caught in the light.
        const motes: number[] = [];
        for (let i = 0; i < 380; i++) {
            const base = path.getPointAt(0.4 + rand() * 0.6);
            motes.push(base.x + (rand() - 0.5) * 60, base.y + (rand() - 0.5) * 40, base.z + (rand() - 0.5) * 50);
        }
        scene.add(glowPoints(motes, glowTexture(), 0.7, 0xffe2c4, 0.7));

        // Paper airplanes: a few gliding in the hall, a flock that joins once it opens up.
        const dart = planeGeometry();
        const paper = new THREE.MeshStandardMaterial({ color: 0xfbf6ec, emissive: 0x5a5448, side: THREE.DoubleSide, roughness: 0.8 });
        const flockN = ctx.mobile ? 14 : 26;
        const flock = new THREE.InstancedMesh(dart, paper, flockN);
        flock.frustumCulled = false;
        scene.add(flock);
        const mate = Array.from({ length: flockN }, (_, i) => {
            const hall = i < 6;
            const sign = rand() < 0.5 ? -1 : 1;
            return { ox: sign * (hall ? 1.2 + rand() * 1.1 : 1.3 + rand() * 5), oy: hall ? (rand() - 0.3) * 1.2 : (rand() - 0.4) * 3.4, oz: -2 + rand() * 9, ph: rand() * 6.28, hall, s: 1 + (hall ? 0 : rand() * 0.8) };
        });
        const loiterN = ctx.mobile ? 20 : 44;
        const loiter = new THREE.InstancedMesh(dart, paper, loiterN);
        loiter.frustumCulled = false;
        scene.add(loiter);
        const orbit = place(loiterN, (r) => 4 + r * 2, 38, -92, -262).map((p) => ({ p, r: 2 + rand() * 4, w: (0.15 + rand() * 0.2) * (rand() < 0.5 ? -1 : 1), ph: rand() * 6.28, s: 2 + rand() * 4 }));
        loiter.count = orbit.length;

        const light = sunlight(scene, { dir: new THREE.Vector3(0.15, 0.4, -1), color: 0xffb88a, intensity: 3.2, sky: 0xd8c0ff, ground: 0xc88a78, ambient: 1.25, shadow: 5, mobile: ctx.mobile });
        const fill = new THREE.PointLight(0xffe6c8, 0, 16, 1.5);
        scene.add(fill);

        const up = new THREE.Vector3(0, 1, 0);
        const right = new THREE.Vector3();
        const smooth = THREE.MathUtils.smoothstep;
        const tmpP = new THREE.Vector3();
        return {
            scene,
            exposure: 1.0,
            path,
            steer: 1.1,
            // Low and centred down the hall, a crane up as the ceiling gives way, tracking beside the laptop through the desks, then in close for the dive.
            shot: keyframes([
                [0, 1.3, 0.45, 0.5, 3, 44],
                [0.18, 1.8, 0.5, 0, 6, 38],
                [0.34, 2.6, 1.0, -0.8, 8, 42],
                [0.46, 5, 3.2, 0, 9, 52],
                [0.62, 3.2, 1.2, 1.8, 7, 46],
                [0.82, 2.4, 0.6, -1.2, 7, 44],
                [1, 0.8, 0.22, 0, 2, 38],
            ]),
            update(f) {
                light.follow(f.laptop);
                fill.intensity = f.laptop.z > HALL.z1 ? 9 : 14;
                fill.position.set(f.laptop.x, f.laptop.y + 0.8, f.laptop.z - 0.4);
                const t = f.still ? 0 : f.t;

                drift(floaters, t);
                drift(boards, t);
                flagged(desks, frames, ...boardMeshes, slabs, books, tiles);

                for (let i = 0; i < sheetCount; i++) {
                    const s = sheetBase[i];
                    const y = (s.y + t * s.rise) % 15;
                    const k = Math.min(smooth(y, 0, 0.8), 1 - smooth(y, 12.5, 15));
                    o.position.set(s.x + Math.sin(t * 0.5 + s.ph) * 0.5, y, s.z + Math.cos(t * 0.4 + s.ph) * 0.6);
                    o.rotation.set(Math.sin(t * 0.7 + s.ph) * 0.9 + 0.4, t * 0.3 + s.ph, Math.cos(t * 0.6 + s.ph) * 0.8);
                    o.scale.setScalar(Math.max(k, 0.001));
                    o.updateMatrix();
                    sheets.setMatrixAt(i, o.matrix);
                }
                sheets.instanceMatrix.needsUpdate = true;

                right.set(-f.heading.z, 0, f.heading.x);
                const yaw = Math.atan2(-f.heading.x, -f.heading.z);
                const open = smooth(f.c, 0.4, 0.5);
                for (let i = 0; i < flockN; i++) {
                    const m = mate[i];
                    const k = m.hall ? 1 : open;
                    const a = t * 0.6 + m.ph;
                    tmpP.copy(f.laptop).addScaledVector(f.heading, m.oz + Math.sin(a * 0.8) * 1.4).addScaledVector(right, m.ox + Math.sin(a) * 0.5).addScaledVector(up, m.oy + Math.sin(a * 1.3) * 0.35);
                    o.position.copy(tmpP);
                    o.rotation.set(Math.sin(a * 1.3) * 0.12, yaw, Math.cos(a) * 0.4);
                    o.scale.setScalar(Math.max(k * m.s, 0.001));
                    o.updateMatrix();
                    flock.setMatrixAt(i, o.matrix);
                }
                flock.instanceMatrix.needsUpdate = true;
                for (let i = 0; i < orbit.length; i++) {
                    const m = orbit[i];
                    const a = t * m.w + m.ph;
                    o.position.set(m.p.x + Math.cos(a) * m.r, m.p.y + Math.sin(a * 2) * 0.4, m.p.z + Math.sin(a) * m.r);
                    const sg = Math.sign(m.w);
                    o.rotation.set(0.1, Math.atan2(Math.sin(a) * sg, -Math.cos(a) * sg), -sg * 0.5);
                    o.scale.setScalar(m.s);
                    o.updateMatrix();
                    loiter.setMatrixAt(i, o.matrix);
                }
                loiter.instanceMatrix.needsUpdate = true;
                return { screen: "school" };
            },
        };
    },
};
