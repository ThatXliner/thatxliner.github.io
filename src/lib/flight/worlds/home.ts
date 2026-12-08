import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import type { Shot, WorldModule } from "./contract";
import { canvasTexture, fbm, pathThrough, random, skyScene, sunlight } from "./kit";

/**
 * Home. The last world, built from the Homeward photograph: a dry hillside at dusk, a trail
 * climbing between oaks to a crest, a pink and violet sky. The laptop comes down out of the
 * sky, lands on the trail, and the engine dives into its screen, which shows the photo.
 */
const DUSK = { top: 0x2a2352, horizon: 0xe99aa0, bottom: 0x1a1420, sun: 0xffc690 };

/** An oak in silhouette: a short trunk under a wide, lumpy crown. Returns trunk and crown blob transforms. */
function oak(rand: () => number, at: THREE.Vector3, size: number) {
    const blobs: THREE.Matrix4[] = [];
    const trunk = new THREE.Matrix4().compose(at.clone().add(new THREE.Vector3(0, size * 0.45, 0)), new THREE.Quaternion().setFromEuler(new THREE.Euler((rand() - 0.5) * 0.2, 0, (rand() - 0.5) * 0.2)), new THREE.Vector3(size * 0.09, size * 0.9, size * 0.09));
    const crown = 7 + Math.floor(rand() * 6);
    for (let i = 0; i < crown; i++) {
        const a = rand() * Math.PI * 2;
        const r = rand() * size * 0.75;
        const p = at.clone().add(new THREE.Vector3(Math.cos(a) * r, size * (0.85 + rand() * 0.45), Math.sin(a) * r * 0.8));
        const s = size * (0.35 + rand() * 0.3);
        blobs.push(new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(), rand(), rand())), new THREE.Vector3(s, s * 0.7, s)));
    }
    return { trunk, blobs };
}

function forest(scene: THREE.Scene, trees: { at: THREE.Vector3; size: number }[], seed: number) {
    const rand = random(seed);
    const parts = trees.map((t) => oak(rand, t.at, t.size));
    const bark = new THREE.MeshStandardMaterial({ color: 0x120f0d, roughness: 1 });
    const leaf = new THREE.MeshStandardMaterial({ color: 0x161a12, roughness: 1, flatShading: true });
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.8, 1, 7), bark, parts.length);
    parts.forEach((p, i) => trunks.setMatrixAt(i, p.trunk));
    const all = parts.flatMap((p) => p.blobs);
    const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), leaf, all.length);
    all.forEach((m, i) => crowns.setMatrixAt(i, m));
    for (const mesh of [trunks, crowns]) {
        mesh.castShadow = mesh.receiveShadow = true;
        scene.add(mesh);
    }
}

/** A person standing on the crest, in silhouette. */
function figure(at: THREE.Vector3) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x0c0a0c, roughness: 1 });
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.85, 4, 10), mat);
    body.position.y = 0.95;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), mat);
    head.position.y = 1.62;
    g.add(body, head);
    g.position.copy(at);
    g.traverse((o) => (o.castShadow = true));
    return g;
}

export const literal: WorldModule = {
    name: "home-literal",
    async build(ctx) {
        const sunDir = new THREE.Vector3(0.05, 0.06, -1).normalize();
        const { scene } = skyScene({ top: DUSK.top, horizon: DUSK.horizon, bottom: DUSK.bottom, fog: [20, 190], sun: { dir: sunDir, color: DUSK.sun, size: 0.012 } });
        // The trail runs up the middle to a crest at z = -100, between rising shoulders either side.
        const crest = -100;
        const height = (x: number, z: number) => {
            const climb = 7 * THREE.MathUtils.smoothstep(-z, 5, -crest) - Math.max(0, -z + crest) * 0.12;
            const shoulders = Math.pow(Math.abs(x) / 30, 1.6) * 9;
            const trail = -0.5 * Math.exp(-(x * x) / 6);
            return climb + shoulders + trail + fbm(x * 0.04, z * 0.04) * 1.6;
        };
        const ground = new THREE.Mesh(
            (() => {
                const g = new THREE.PlaneGeometry(320, 320, 220, 220).rotateX(-Math.PI / 2).translate(0, 0, -100);
                const pos = g.attributes.position;
                const colours = new Float32Array(pos.count * 3);
                const dry = new THREE.Color(0x4a3a2c);
                const dark = new THREE.Color(0x1b1513);
                const dirt = new THREE.Color(0x6a5446);
                const c = new THREE.Color();
                for (let i = 0; i < pos.count; i++) {
                    const x = pos.getX(i);
                    const z = pos.getZ(i);
                    pos.setY(i, height(x, z));
                    c.copy(dark).lerp(dry, 0.5 + fbm(x * 0.15, z * 0.15) * 0.5).lerp(dirt, Math.exp(-(x * x) / 3) * 0.8);
                    c.toArray(colours, i * 3);
                }
                g.setAttribute("color", new THREE.BufferAttribute(colours, 3));
                g.computeVertexNormals();
                return g;
            })(),
            new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
        );
        ground.receiveShadow = true;
        scene.add(ground);

        // Dry grass as fine strokes in the ground's own texture: it reads as grass at every distance, which instanced blades didn't.
        const grassRand = random(7);
        const grass = canvasTexture(
            512,
            512,
            (g, w, h) => {
                g.fillStyle = "#b8b0a8";
                g.fillRect(0, 0, w, h);
                for (let i = 0; i < 9000; i++) {
                    const x = grassRand() * w;
                    const y = grassRand() * h;
                    const l = 4 + grassRand() * 10;
                    const a = -Math.PI / 2 + (grassRand() - 0.5) * 0.9;
                    const v = 150 + grassRand() * 105;
                    g.strokeStyle = `rgba(${v},${v * 0.9},${v * 0.78},0.55)`;
                    g.lineWidth = 0.8 + grassRand() * 0.8;
                    g.beginPath();
                    g.moveTo(x, y);
                    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
                    g.stroke();
                }
            },
            { repeat: [90, 90] },
        );
        (ground.material as THREE.MeshStandardMaterial).map = grass;

        const rand = random(9);
        // The oaks: two big ones framing the crest, as in the photograph, and more down the slope.
        const trees: { at: THREE.Vector3; size: number }[] = [
            { at: new THREE.Vector3(-11, 0, crest + 4), size: 7.5 },
            { at: new THREE.Vector3(12, 0, crest + 1), size: 6.8 },
        ];
        for (let i = 0; i < 46; i++) {
            const side = i % 2 ? 1 : -1;
            const z = 4 - rand() * 108;
            // Kept wide of the trail near the start, where the camera comes down out of the sky.
            const clear = z > -35 ? 12 : 7;
            trees.push({ at: new THREE.Vector3(side * (clear + rand() * 40), 0, z), size: 2.5 + rand() * 4 });
        }
        for (const t of trees) t.at.y = height(t.at.x, t.at.z) - 0.2;
        forest(scene, trees, 11);
        scene.add(figure(new THREE.Vector3(0.6, height(0.6, crest - 6), crest - 6)));

        const light = sunlight(scene, { dir: sunDir.clone().setY(0.25), color: 0xffb27f, intensity: 2.4, sky: 0xb7a2ff, ground: 0x2a1e1c, ambient: 0.75, shadow: 4, mobile: ctx.mobile });

        // Down out of the sky along the trail, to land a little short of the crest.
        const land = new THREE.Vector3(0, 0, crest + 16);
        land.y = height(land.x, land.z) + 0.02;
        const pts: [number, number, number][] = [
            [0, height(0, 0) + 9, 10],
            [2.5, height(2.5, -25) + 5.5, -25],
            [-1.5, height(-1.5, -50) + 2.8, -50],
            [0.5, height(0.5, -70) + 1.1, -70],
            [0, land.y + 0.25, land.z + 6],
            [land.x, land.y, land.z],
        ];
        const path = pathThrough(pts);

        return {
            scene,
            exposure: 1.1,
            path,
            steer: 1.4,
            ending: true,
            // A crane: wide and high as you come down, settling low behind the laptop as it lands.
            shot: (c): Shot => ({ back: THREE.MathUtils.lerp(2.6, 0.75, c), up: THREE.MathUtils.lerp(1.2, 0.2, c), side: 0, ahead: THREE.MathUtils.lerp(6, 1.6, c), fov: THREE.MathUtils.lerp(46, 38, c) }),
            update(f) {
                light.follow(f.laptop);
                return { screen: "home" };
            },
        };
    },
};

export const dream: WorldModule = {
    name: "home-dream",
    async build(ctx) {
        const sunDir = new THREE.Vector3(-0.1, 0.05, -1).normalize();
        const { scene } = skyScene({ top: 0x1e1b45, horizon: 0xf0a0a8, bottom: 0x15121c, fog: [30, 260], sun: { dir: sunDir, color: 0xffd09a, size: 0.015 } });

        // A lake that holds the sky still.
        const water = new Reflector(new THREE.CircleGeometry(400, 64), { textureWidth: ctx.mobile ? 512 : 1024, textureHeight: ctx.mobile ? 512 : 1024, color: 0x8a7f99, clipBias: 0.003 });
        water.rotateX(-Math.PI / 2);
        scene.add(water);

        // Piano keys laid across the water as stepping stones, white and black in their pattern, out to an island.
        const rand = random(5);
        const keyCount = 90;
        const whiteMat = new THREE.MeshPhysicalMaterial({ color: 0xf1ebde, roughness: 0.25, clearcoat: 0.8 });
        const blackMat = new THREE.MeshPhysicalMaterial({ color: 0x0b0b0d, roughness: 0.2, clearcoat: 1 });
        const keyGeo = new THREE.BoxGeometry(1.6, 0.35, 0.45);
        const whites = new THREE.InstancedMesh(keyGeo, whiteMat, keyCount);
        const blacks = new THREE.InstancedMesh(new THREE.BoxGeometry(1.0, 0.5, 0.28), blackMat, keyCount);
        const dummy = new THREE.Object3D();
        let b = 0;
        for (let i = 0; i < keyCount; i++) {
            const z = -i * 1.15;
            const x = Math.sin(i * 0.12) * 3;
            dummy.position.set(x, 0.08 + Math.sin(i * 0.7) * 0.03, z);
            dummy.rotation.set(0, Math.cos(i * 0.12) * 0.36, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            whites.setMatrixAt(i, dummy.matrix);
            if ([0, 2, 3, 5, 6].includes(i % 7)) {
                dummy.position.set(x - 0.3, 0.2, z - 0.55);
                dummy.updateMatrix();
                blacks.setMatrixAt(b++, dummy.matrix);
            }
        }
        blacks.count = b;
        for (const m of [whites, blacks]) {
            m.castShadow = m.receiveShadow = true;
            scene.add(m);
        }
        const islandZ = -keyCount * 1.15 - 9;
        const island = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2a2028, roughness: 1 }));
        island.scale.set(1, 0.22, 1);
        island.position.set(0, -0.3, islandZ);
        island.receiveShadow = true;
        scene.add(island);
        forest(scene, [{ at: new THREE.Vector3(2.5, 1.6, islandZ - 2), size: 6 }], 3);
        // Distant hills ringing the lake, in silhouette.
        for (let i = 0; i < 18; i++) {
            const a = (i / 18) * Math.PI * 2;
            const hill = new THREE.Mesh(new THREE.SphereGeometry(30 + rand() * 30, 24, 12), new THREE.MeshStandardMaterial({ color: 0x1a1522, roughness: 1 }));
            hill.scale.y = 0.3 + rand() * 0.25;
            hill.position.set(Math.sin(a) * 230, -6, Math.cos(a) * 230 - 100);
            scene.add(hill);
        }
        const light = sunlight(scene, { dir: sunDir.clone().setY(0.3), color: 0xffbf90, intensity: 2.2, sky: 0xc0a8ff, ground: 0x221a24, ambient: 0.8, shadow: 4, mobile: ctx.mobile });

        const pts: [number, number, number][] = [];
        for (let i = 0; i <= 10; i++) {
            const k = i * 8;
            pts.push([Math.sin(k * 0.12) * 3, 1.4 - i * 0.12, -k * 1.15]);
        }
        // Up onto the island's crown: its surface is 2.2 m above its base at the centre.
        pts.push([0, 2.4, islandZ + 5], [0.6, 1.9, islandZ + 1]);
        const path = pathThrough(pts);
        return {
            scene,
            exposure: 1.1,
            path,
            steer: 0.9,
            ending: true,
            shot: (c): Shot => ({ back: THREE.MathUtils.lerp(1.6, 0.75, c), up: THREE.MathUtils.lerp(0.55, 0.2, c), side: THREE.MathUtils.lerp(0.6, 0, c), ahead: 2, fov: 40 }),
            update(f) {
                light.follow(f.laptop);
                return { screen: "home" };
            },
        };
    },
};
