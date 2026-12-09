import * as THREE from "three";
import type { Shot, WorldModule } from "../contract";
import { canvasTexture, pathThrough, random, skyScene, sunlight } from "../kit";
import { carpetTexture, HALF } from "./arena";
import { moteCloud } from "./air";
import { glowSprite, puffs, type Puff } from "./clouds";
import { buildRobot, glowTexture, Parts, pieceMesh, robotKit, type Alliance, type RobotRig } from "./gear";

/**
 * Above the clouds at sunset. Elevators as tall as towers climb out of the cloud sea, each
 * carrying a glowing game piece. A carpeted field floats in the air, scaled up eight times,
 * and robots the size of buildings drift past it. The laptop descends between the towers,
 * skims the field, and climbs the last tower beside its rising carriage.
 */
const smooth = (x: number) => {
    const k = Math.min(1, Math.max(0, x));
    return k * k * (3 - 2 * k);
};

const SUN = new THREE.Vector3(0.38, 0.14, -0.91).normalize();
const FIELD = { x: 0, y: 70, z: -150, scale: 8 };

const GRAPHITE = 0x2b2f38;
const BRUSHED = 0x8d95a2;
const ANODISED = { red: 0xb3202c, blue: 0x2548c4 } as const;
const HOT = { red: 0xff6a4a, blue: 0x5a8aff } as const;

/** A square lattice mast: anodised team-colour chords, brushed braces, dark rings and a collar every fourth bay. */
function mast(p: Parts, width: number, height: number, bays: number, team: Alliance) {
    const h = width / 2;
    const bay = height / bays;
    const corners = [[-h, -h], [h, -h], [h, h], [-h, h]] as const;
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    for (const [x, z] of corners) p.box(width * 0.085, height, width * 0.085, ANODISED[team], [x, height / 2, z]);
    for (let i = 0; i <= bays; i++) {
        const y = i * bay;
        for (let k = 0; k < 4; k++) {
            const [x0, z0] = corners[k];
            const [x1, z1] = corners[(k + 1) % 4];
            p.strut(v(x0, y, z0), v(x1, y, z1), width * 0.024, GRAPHITE, 5);
            if (i < bays) {
                const flip = (i + k) % 2 === 0;
                p.strut(v(x0, flip ? y : y + bay, z0), v(x1, flip ? y + bay : y, z1), width * 0.018, BRUSHED, 4);
            }
        }
        if (i % 4 === 0) {
            p.box(width + 0.3, 0.7, 0.3, GRAPHITE, [0, y, h]);
            p.box(width + 0.3, 0.7, 0.3, GRAPHITE, [0, y, -h]);
            p.box(0.3, 0.7, width + 0.3, GRAPHITE, [h, y, 0]);
            p.box(0.3, 0.7, width + 0.3, GRAPHITE, [-h, y, 0]);
            p.box(width * 0.5, 0.22, 0.34, HOT[team], [0, y, h + 0.02]);
            p.box(width * 0.5, 0.22, 0.34, HOT[team], [0, y, -h - 0.02]);
        }
    }
}

/** The shared tower parts, built at a nominal 8 m wide and 120 m per stage, one set per alliance. */
function towerKit() {
    const W = 8;
    const H = 120;
    const stage = (width: number, team: Alliance) => {
        const p = new Parts();
        mast(p, width, H, 12, team);
        return p.build();
    };
    const carriage = (team: Alliance) => {
        const c = new Parts();
        const cw = 6.1;
        for (const y of [-1.8, 1.8]) {
            c.box(cw + 1.4, 0.7, 0.7, GRAPHITE, [0, y, cw / 2 + 0.35]);
            c.box(cw + 1.4, 0.7, 0.7, GRAPHITE, [0, y, -cw / 2 - 0.35]);
            c.box(0.7, 0.7, cw + 1.4, GRAPHITE, [cw / 2 + 0.35, y, 0]);
            c.box(0.7, 0.7, cw + 1.4, GRAPHITE, [-cw / 2 - 0.35, y, 0]);
        }
        for (const s of [-1, 1]) {
            c.box(0.5, 0.5, 9, BRUSHED, [s * 2.2, 0, cw / 2 + 4.5]);
            c.cyl(0.45, 4.4, ANODISED[team], [s * 2.2, 0, cw / 2 + 6.2], "x", 14);
        }
        c.box(4.8, 3.6, 0.4, GRAPHITE, [0, 0, cw / 2 + 0.2]);
        c.box(4.8, 0.5, 0.45, HOT[team], [0, 1.5, cw / 2 + 0.25]);
        return c.build();
    };
    const kitFor = (team: Alliance) => ({ s1: stage(W, team), s2: stage(W * 0.8, team), s3: stage(W * 0.6, team), carriage: carriage(team) });
    return {
        red: kitFor("red"),
        blue: kitFor("blue"),
        metal: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.7, roughness: 0.4, envMapIntensity: 0.45 }),
        ring: new THREE.TorusGeometry(1, 0.17, 12, 48),
        collar: new THREE.TorusGeometry(1, 0.035, 8, 40).rotateX(Math.PI / 2),
        ringMat: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 0.5, 0.07), toneMapped: false }),
        haloMat: new THREE.SpriteMaterial({ map: glowTexture(128, 1.8), color: 0xff9a3c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.32, toneMapped: false }),
    };
}

interface Tower {
    root: THREE.Group;
    s2: THREE.Mesh;
    s3: THREE.Mesh;
    carriage: THREE.Group;
    scale: number;
    speed: number;
    phase: number;
    prev: number;
}

const BASE = -64;
/** The last tower: its carriage holds near the end of the path, ring facing the laptop. */
const END_TOWER = 10;

export const dream: WorldModule = {
    name: "robot-dream",
    async build(ctx) {
        const mobile = ctx.mobile;
        const horizon = 0xff9d84;
        const { scene } = skyScene({ top: 0x0c0d38, horizon, bottom: 0x4a2f62, fog: [200, 1400], sun: { dir: SUN, color: 0xffe0b0, size: 0.016 } });
        scene.environment = ctx.environment;
        scene.environmentIntensity = 0.4;
        const rand = random(3256);
        const kit = robotKit();
        const tk = towerKit();

        // Stars high above, faint.
        const starPos = new Float32Array((mobile ? 500 : 1100) * 3);
        for (let i = 0; i < starPos.length / 3; i++) {
            const a = rand() * Math.PI * 2;
            const e = 0.18 + rand() * 0.85;
            const r = 420;
            starPos[i * 3] = Math.cos(a) * Math.cos(e) * r;
            starPos[i * 3 + 1] = Math.sin(e) * r;
            starPos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r;
        }
        const starGeo = new THREE.BufferGeometry();
        starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
        const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xdfe6ff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.55, fog: false, depthWrite: false }));
        stars.frustumCulled = false;
        const starsFollow = stars;
        scene.add(stars);

        // The cloud sea: a dusk floor under billboarded puffs.
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x7a5a92, depthWrite: false }));
        floor.renderOrder = -2;
        floor.position.y = -6;
        scene.add(floor);
        const fogColour = new THREE.Color(horizon);
        const spots: [number, number, number][] = [
            [-48, 100, 1.4], [52, 82, 1.1], [-74, 38, 1.9], [48, 18, 1.6], [-44, -18, 1.2], [70, -34, 2.0],
            [-66, -112, 1.8], [66, -146, 1.5], [-64, -192, 1.3], [72, -214, 2.0], [22, -333, 1.9],
            [-140, -60, 2.3], [146, -96, 2.5], [-150, -210, 2.1], [138, -262, 1.9], [-120, -430, 2.7], [-60, -340, 2.3], [90, -350, 2.4],
        ];
        const cloudRand = random(41);
        const list: Puff[] = [];
        const tint = (y: number, toward: number, k = 1) => {
            const warm = Math.min(1, Math.max(0, (y + 10) / 90)) * 0.6 + toward * 0.55;
            return new THREE.Color().setRGB((0.5 + warm * 0.9) * k, (0.34 + warm * 0.55) * k, (0.62 + warm * 0.1 - toward * 0.1) * k);
        };
        const towardSun = (x: number, z: number) => Math.max(0, (x * SUN.x + z * SUN.z) / 1100);
        const seaCount = mobile ? 520 : 1100;
        for (let i = 0; i < seaCount; i++) {
            const x = (cloudRand() - 0.5) * 1500;
            const z = 260 - cloudRand() * 1400;
            const y = -12 + cloudRand() * 22;
            list.push({ x, y, z, size: 110 + cloudRand() * 130, squash: 0.34 + cloudRand() * 0.16, colour: tint(y, towardSun(x, z)), opacity: 0.8 });
        }
        const banks = mobile ? 60 : 130;
        for (let i = 0; i < banks; i++) {
            const a = (cloudRand() - 0.5) * 2.6 + 0.4 - Math.PI / 2;
            const r = 650 + cloudRand() * 450;
            const x = Math.cos(a) * r;
            const z = Math.sin(a) * r - 60;
            const y = 8 + cloudRand() * 80;
            list.push({ x, y, z, size: 260 + cloudRand() * 260, squash: 0.55 + cloudRand() * 0.2, colour: tint(y + 40, 0.3 + towardSun(x, z) * 1.2, 1.1), opacity: 0.85 });
        }
        for (const [tx, tz, ts] of spots) {
            for (let k = 0; k < 5; k++) {
                const a = k * 1.26 + tx;
                list.push({ x: tx + Math.cos(a) * 30 * ts, y: -4 + cloudRand() * 8, z: tz + Math.sin(a) * 30 * ts, size: 70 * ts, squash: 0.45, colour: tint(6, towardSun(tx, tz)), opacity: 0.9 });
            }
        }
        const wisps = mobile ? 20 : 50;
        for (let i = 0; i < wisps; i++) {
            const x = (cloudRand() - 0.5) * 1400;
            const z = -300 - cloudRand() * 700;
            const y = 160 + cloudRand() * 190;
            list.push({ x, y, z, size: 420 + cloudRand() * 380, squash: 0.1 + cloudRand() * 0.06, colour: new THREE.Color().setRGB(1.5, 0.82, 0.72).multiplyScalar(0.7 + towardSun(x, z)), opacity: 0.3 });
        }
        const sea = puffs(list, { fog: fogColour, fogRange: [500, 1500], sway: 14 });
        scene.add(sea.mesh);
        const sunGlow = glowSprite(0xff9a50, 1500, 0.55);
        const sunCore = glowSprite(0xffd8a0, 520, 0.6);
        scene.add(sunGlow, sunCore);

        // ---- the towers: elevators rising out of the clouds ----
        const towers: (Tower & { piece: THREE.Mesh; halo: THREE.Sprite; fixed: boolean })[] = spots.map(([x, z, s], i) => {
            const root = new THREE.Group();
            root.position.set(x, BASE * s * 2.3, z);
            root.scale.setScalar(s);
            const team: Alliance = i === END_TOWER ? "blue" : x < 0 ? "red" : "blue";
            root.rotation.y = i === END_TOWER ? Math.atan2(10 - x, -296 - z) : Math.atan2(-x, 90);
            const set = tk[team];
            const s1 = new THREE.Mesh(set.s1, tk.metal);
            const s2 = new THREE.Mesh(set.s2, tk.metal);
            const s3 = new THREE.Mesh(set.s3, tk.metal);
            const carriage = new THREE.Group();
            carriage.add(new THREE.Mesh(set.carriage, tk.metal));
            const piece = new THREE.Mesh(tk.ring, tk.ringMat);
            piece.scale.setScalar(i === END_TOWER ? 2.4 : 3.0);
            piece.position.set(0, 0.2, 3.05 + 6.2);
            const halo = new THREE.Sprite(tk.haloMat);
            halo.scale.setScalar(i === END_TOWER ? 30 : 24);
            halo.position.copy(piece.position);
            carriage.add(piece, halo);
            for (const m of [s1, s2, s3]) m.castShadow = m.receiveShadow = true;
            root.add(s1, s2, s3, carriage);
            scene.add(root);
            return { root, s2, s3, carriage, scale: s, speed: 0.09 + rand() * 0.07, phase: rand() * 6.28 + i, prev: 0, piece, halo, fixed: i === END_TOWER };
        });

        // ---- the floating field, scaled up eight times ----
        const field = new THREE.Group();
        field.position.set(FIELD.x, FIELD.y, FIELD.z);
        field.scale.setScalar(FIELD.scale);
        scene.add(field);
        const carpet = new THREE.Mesh(new THREE.PlaneGeometry(HALF.x * 2, HALF.z * 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: carpetTexture(), color: 0xb89aa8, roughness: 0.95 }));
        carpet.position.y = 0.01;
        carpet.receiveShadow = true;
        field.add(carpet);
        const slab = new Parts();
        slab.box(HALF.x * 2 + 0.6, 0.55, HALF.z * 2 + 0.6, 0x20232a, [0, -0.3, 0]);
        const under = new THREE.CylinderGeometry(1, 0.22, 1, 4, 1, false).rotateY(Math.PI / 4);
        under.scale((HALF.x * 2 + 0.6) / Math.SQRT2, 2.6, (HALF.z * 2 + 0.6) / Math.SQRT2);
        under.translate(0, -0.55 - 1.3, 0);
        slab.add(under, 0x181b21, [0, 0, 0]);
        const slabMesh = new THREE.Mesh(slab.build(), kit.metal);
        slabMesh.castShadow = slabMesh.receiveShadow = true;
        field.add(slabMesh);
        const glass = new Parts();
        const frame = new Parts();
        for (const sx of [-1, 1]) {
            glass.box(0.02, 0.78, HALF.z * 2, 0xffffff, [sx * HALF.x, 0.58, 0]);
            frame.box(0.07, 0.05, HALF.z * 2, 0x3a3f49, [sx * HALF.x, 0.99, 0]);
            for (let z = -HALF.z; z <= HALF.z + 0.01; z += 1.7) frame.box(0.07, 0.95, 0.07, 0x4a505a, [sx * HALF.x, 0.5, z]);
        }
        for (const sz of [-1, 1]) {
            glass.box(HALF.x * 2, 0.78, 0.02, 0xffffff, [0, 0.58, sz * HALF.z]);
            frame.box(HALF.x * 2, 0.05, 0.07, 0x3a3f49, [0, 0.99, sz * HALF.z]);
        }
        const glow = new Parts();
        glow.box(HALF.x * 2 + 0.7, 0.06, 0.06, 0xffb070, [0, -0.62, HALF.z + 0.33]);
        glow.box(HALF.x * 2 + 0.7, 0.06, 0.06, 0xffb070, [0, -0.62, -HALF.z - 0.33]);
        glow.box(0.06, 0.06, HALF.z * 2 + 0.7, 0xffb070, [HALF.x + 0.33, -0.62, 0]);
        glow.box(0.06, 0.06, HALF.z * 2 + 0.7, 0xffb070, [-HALF.x - 0.33, -0.62, 0]);
        const frameMesh = new THREE.Mesh(frame.build(), kit.metal);
        frameMesh.castShadow = true;
        field.add(
            frameMesh,
            new THREE.Mesh(glass.build(), new THREE.MeshStandardMaterial({ color: 0xcfe0f0, transparent: true, opacity: 0.14, roughness: 0.05, depthWrite: false, side: THREE.DoubleSide })),
            new THREE.Mesh(glow.build(), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })),
        );
        // A scoring rack at each end, with game pieces glowing on its shelves.
        const racks = new Parts();
        const rackGlow = new Parts();
        for (const sz of [-1, 1]) {
            const colour = sz < 0 ? 0xff3a46 : 0x3a6aff;
            for (const sx of [-1, 1]) {
                const cx = sx * 2.45;
                racks.box(3.2, 0.34, 0.6, 0x1b1e24, [cx, 0.17, sz * 7.8]);
                for (const ex of [-1.55, 1.55]) racks.box(0.09, 1.9, 0.09, sz < 0 ? 0xb3202c : 0x2548c4, [cx + ex, 0.95, sz * 7.9]);
                for (const h of [0.5, 0.88, 1.26, 1.62]) {
                    racks.box(3.1, 0.04, 0.46, 0x2a2e36, [cx, h - 0.02, sz * 7.8]);
                    rackGlow.box(3.06, 0.025, 0.015, colour, [cx, h - 0.045, sz * 7.53]);
                }
            }
        }
        const rackMesh = new THREE.Mesh(racks.build(), kit.metal);
        rackMesh.castShadow = rackMesh.receiveShadow = true;
        field.add(rackMesh, new THREE.Mesh(rackGlow.build(), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })));
        const shelf = pieceMesh(24);
        const tmp = new THREE.Object3D();
        let n = 0;
        for (const sz of [-1, 1]) for (const sx of [-1, 1]) for (const h of [0.5, 0.88, 1.26, 1.62]) for (let k = 0; k < 1 + (n % 2); k++) {
            tmp.position.set(sx * 2.45 + (rand() - 0.5) * 2.6, h + 0.03, sz * 7.8);
            tmp.rotation.set(0, rand() * 3, 0);
            tmp.updateMatrix();
            if (n < shelf.count) shelf.setMatrixAt(n++, tmp.matrix);
        }
        shelf.count = n;
        shelf.castShadow = true;
        field.add(shelf);
        const fieldGlow = new THREE.Mesh(new THREE.PlaneGeometry(HALF.x * 4, HALF.z * 2.4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTexture(128, 1.1), color: 0xffa060, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
        fieldGlow.position.y = -4;
        field.add(fieldGlow);

        // ---- robots the size of buildings, drifting ----
        interface Giant { rig: RobotRig; base: THREE.Vector3; scale: number; yaw: number; phase: number; prev: number }
        const giantSpecs: { at: [number, number, number]; scale: number; yaw: number; alliance: Alliance; number: string; silhouette?: boolean }[] = [
            { at: [-135, 62, -42], scale: 58, yaw: -1.2, alliance: "red", number: "3256" },
            { at: [150, 74, -232], scale: 72, yaw: 1.9, alliance: "blue", number: "1144" },
            { at: [104, 40, 36], scale: 42, yaw: 1.2, alliance: "red", number: "4721" },
            { at: [-118, 90, -262], scale: 50, yaw: -2.0, alliance: "blue", number: "2910" },
            { at: [300, 140, -700], scale: 130, yaw: Math.PI / 2 + 0.25, alliance: "red", number: "254", silhouette: true },
            { at: [170, 130, -560], scale: 120, yaw: -Math.PI / 2 + 0.3, alliance: "blue", number: "118", silhouette: true },
        ];
        const silhouette = new THREE.MeshBasicMaterial({ color: 0x2c1a38 });
        const giants: Giant[] = giantSpecs.map((g, i) => {
            const rig = buildRobot(g.alliance, g.number, g.alliance === "red" ? 0xff5a4a : 0x4a7aff);
            rig.root.scale.setScalar(g.scale);
            rig.root.position.set(...g.at);
            rig.root.rotation.y = g.yaw;
            rig.piece.visible = true;
            if (g.silhouette) {
                rig.root.traverse((o) => {
                    const m = o as THREE.Mesh;
                    if (m.isMesh && m !== rig.piece && (m.material as THREE.Material).type === "MeshStandardMaterial") {
                        m.material = silhouette;
                        m.castShadow = m.receiveShadow = false;
                    }
                });
            }
            scene.add(rig.root);
            return { rig, base: new THREE.Vector3(...g.at), scale: g.scale, yaw: g.yaw, phase: i * 1.9, prev: 0 };
        });

        // ---- game pieces drifting up out of the clouds ----
        const motes = new THREE.InstancedMesh(kit.pieceGeo, tk.ringMat, mobile ? 36 : 80);
        const moteSpec = Array.from({ length: motes.count }, () => ({ x: (rand() - 0.5) * 420, z: 140 - rand() * 480, y: rand() * 300, s: 1.5 + rand() * 7, v: 1.5 + rand() * 4, a: rand() * 6 }));
        motes.frustumCulled = false;
        scene.add(motes);
        const RIDERS = 3;
        const riders = new THREE.InstancedMesh(tk.collar, tk.ringMat, towers.length * RIDERS);
        riders.frustumCulled = false;
        scene.add(riders);
        const dust = moteCloud({ count: mobile ? 300 : 900, size: new THREE.Vector3(120, 60, 120), centre: new THREE.Vector3(0, 90, 0), colour: 0xffd9b8, pointSize: 0.2, opacity: 0.5, seed: 12 });
        scene.add(dust.points);

        const light = sunlight(scene, { dir: SUN.clone(), color: 0xffcf9a, intensity: 4.4, sky: 0xa896ff, ground: 0x7a5a8a, ambient: 0.75, shadow: 8, mobile });
        // A second, cool light from the sky side so shadowed faces still read.
        const fill = new THREE.DirectionalLight(0x8a9cff, 0.6);
        fill.position.set(-0.6, 0.5, 0.7);
        scene.add(fill);

        const path = pathThrough(
            [
                [0, 124, 136],
                [3, 106, 92],
                [-4, 84, 48],
                [2, 70, 8],
                [0, 76, -44],
                [0, 77.2, -92],
                [2, 77.5, -140],
                [-1, 78, -196],
                [-2, 92, -224],
                [1, 112, -250],
                [5, 132, -268],
                [8, 146, -282],
                [10, 152, -296],
            ],
            0.5,
        );
        const endRoot = BASE * spots[END_TOWER][2] * 2.3;
        const endY = 140;
        const keys: [number, number, number, number, number, number][] = [
            [0.0, 4.6, 2.4, 1.4, 16, 52],
            [0.22, 3.0, 1.0, -1.0, 12, 46],
            [0.42, 2.8, 1.2, -0.4, 30, 50],
            [0.58, 3.6, 1.3, -1.8, 24, 52],
            [0.74, 4.0, 0.9, 1.2, 20, 52],
            [0.9, 4.2, 0.2, 1.8, 28, 54],
            [1.0, 3.4, 0.3, 1.6, 30, 56],
        ];
        const cur: Shot = { back: 0, up: 0, side: 0, ahead: 0, fov: 0 };
        const shot = (c: number): Shot => {
            let i = 0;
            while (i < keys.length - 2 && c > keys[i + 1][0]) i++;
            const a = keys[i];
            const b = keys[i + 1];
            const k = smooth((c - a[0]) / (b[0] - a[0]));
            cur.back = a[1] + (b[1] - a[1]) * k;
            cur.up = a[2] + (b[2] - a[2]) * k;
            cur.side = a[3] + (b[3] - a[3]) * k;
            cur.ahead = a[4] + (b[4] - a[4]) * k;
            cur.fov = a[5] + (b[5] - a[5]) * k;
            return cur;
        };

        const dummy = new THREE.Object3D();
        const endTower = towers[END_TOWER];
        const eHold = (t: number, speed: number, phase: number) => 0.36 + 0.6 * smooth(Math.sin(t * speed + phase) * 0.5 + 0.5);
        const placeMotes = (t: number) => {
            for (let i = 0; i < motes.count; i++) {
                const m = moteSpec[i];
                const y = (m.y + t * m.v) % 320;
                dummy.position.set(m.x + Math.sin(t * 0.1 + m.a) * 6, y, m.z);
                dummy.rotation.set(Math.PI / 2 + Math.sin(t * 0.2 + m.a) * 0.5, t * 0.15 + m.a, 0);
                dummy.scale.setScalar(m.s * (0.4 + 0.6 * Math.min(1, y / 40)));
                dummy.updateMatrix();
                motes.setMatrixAt(i, dummy.matrix);
            }
            motes.instanceMatrix.needsUpdate = true;
        };
        placeMotes(14);
        return {
            scene,
            exposure: 1.0,
            path,
            steer: 0.9,
            shot,
            update(f) {
                light.follow(f.laptop);
                const t = f.still ? 14 : f.t;
                dust.uniforms.uTime.value = t;
                dust.points.position.copy(f.laptop);
                let motor = 0;
                for (const tw of towers) {
                    const s = tw.scale;
                    let e: number;
                    if (tw.fixed) {
                        const lift = (Math.max(endY, f.laptop.y + 4) - endRoot) / s;
                        e = THREE.MathUtils.clamp((lift - 112) / 200, 0.3, 0.98) + (f.still ? 0 : Math.sin(t * 0.3) * 0.004);
                    } else e = eHold(t, tw.speed, tw.phase);
                    tw.s2.position.y = e * 100;
                    tw.s3.position.y = e * 200;
                    tw.carriage.position.y = 112 + e * 200;
                    tw.piece.rotation.z = t * 0.2 + tw.phase;
                    const de = Math.abs(e - tw.prev) / Math.max(f.dt, 1e-3);
                    tw.prev = e;
                    const dx = tw.root.position.x - f.laptop.x;
                    const dz = tw.root.position.z - f.laptop.z;
                    motor += Math.min(de, 0.3) * (s * s * 40) / (60 + dx * dx * 0.02 + dz * dz * 0.02);
                }
                let ri = 0;
                for (const tw of towers) {
                    const top = tw.carriage.position.y;
                    for (let k = 0; k < RIDERS; k++) {
                        const u = (k / RIDERS + t * 0.035 * (0.7 + tw.speed * 4) + tw.phase) % 1;
                        const y = u * top;
                        const fade = smooth(u * 9) * smooth((1 - u) * 9);
                        dummy.position.set(tw.root.position.x, tw.root.position.y + (y + 2) * tw.scale, tw.root.position.z);
                        dummy.scale.setScalar(Math.max(0.001, (6.3 - 1.6 * u) * tw.scale * fade));
                        dummy.rotation.set(0, 0, 0);
                        dummy.updateMatrix();
                        riders.setMatrixAt(ri++, dummy.matrix);
                    }
                }
                riders.instanceMatrix.needsUpdate = true;
                sea.time.value = f.still ? 0 : f.t;
                sunGlow.position.copy(f.laptop).addScaledVector(SUN, 430);
                sunCore.position.copy(f.laptop).addScaledVector(SUN, 440);
                for (const g of giants) {
                    const sway = f.still ? 0 : t;
                    g.rig.root.position.set(g.base.x + Math.sin(sway * 0.07 + g.phase) * 9, g.base.y + Math.sin(sway * 0.11 + g.phase * 2) * 4, g.base.z + Math.cos(sway * 0.05 + g.phase) * 9);
                    g.rig.root.rotation.y = g.yaw + Math.sin(sway * 0.04 + g.phase) * 0.14;
                    const e = eHold(t, 0.12, g.phase);
                    g.rig.extend(e);
                    motor += (Math.abs(e - g.prev) / Math.max(f.dt, 1e-3)) * 0.15;
                    g.prev = e;
                }
                if (!f.still) placeMotes(t);
                starsFollow.position.copy(f.laptop);
                f.sound.motor(Math.min(1, 0.12 + motor));
                return { screen: "robot" };
            },
        };
    },
};

