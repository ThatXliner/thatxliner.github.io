import * as THREE from "three";
import { mergePainted as mergePaintedLocal, addStatic, addStaticAt, carGeometry, lampGeometries, personGeometries, streak, type Env } from "./lit-util";
import { flagTexture } from "./lit-tex";
import { glowPoints, instanced, put } from "./util";

/** Lamp posts, plaza benches, bins, students and runners, the flagpole and a flag that ripples. */
export function buildProps(env: Env, benches: { list: THREE.Matrix4[]; geo: THREE.BufferGeometry }) {
    const { scene, rand } = env;
    const { post, lens } = lampGeometries();
    const posts: THREE.Matrix4[] = [];
    const lenses: THREE.Matrix4[] = [];
    const pools: THREE.Matrix4[] = [];
    const glow: number[] = [];
    const lamp = (x: number, z: number, s: number, ry: number) => {
        put(posts, x, 0, z, ry, s);
        put(lenses, x, 0, z, ry, s);
        const gx = x + Math.cos(ry) * 0.85 * s;
        const gz = z - Math.sin(ry) * 0.85 * s;
        glow.push(gx, 4.36 * s, gz);
        put(pools, gx, 0.09, gz, 0, 3.4 * s, 1, 3.4 * s);
        streak(env, x, z, s * 4.4 * 5, 0.22 * s);
    };
    for (let z = -34; z > -84; z -= 12) {
        lamp(-5, z, 1, 0);
        lamp(5, z, 1, Math.PI);
    }
    for (const z of [-92, -108]) {
        lamp(-6, z, 1, 0);
        lamp(6, z, 1, Math.PI);
    }
    for (const x of [61.5, 85.5])
        for (let z = -112; z > -164; z -= 16) lamp(x, z, 1.8, x < 70 ? Math.PI : 0);
    addStaticAt(env, post, posts);
    const lensMesh = instanced(lens, new THREE.MeshBasicMaterial({ color: 0xffe2b0, side: THREE.DoubleSide }), lenses);
    scene.add(lensMesh);
    const lensMat = lensMesh.material as THREE.MeshBasicMaterial;
    const glowMesh = glowPoints([...glow, ...env.glowAt], env.glow, 2.8, 0xffc88a, 0.9);
    scene.add(glowMesh);
    const poolMat = new THREE.MeshBasicMaterial({ map: env.glow, color: 0xff9f50, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3 });
    scene.add(instanced(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), poolMat, pools));

    // Benches: those along the walkway, plus a ring around the plaza.
    const seats: THREE.Matrix4[] = [...benches.list];
    for (let i = 0; i < 10; i++) {
        const a = (i / 10) * 6.28;
        if (Math.abs(Math.cos(a)) < 0.5) continue;
        put(seats, Math.cos(a) * 7.8, 0.05, -56 + Math.sin(a) * 7.8, Math.atan2(-Math.cos(a), -Math.sin(a)));
    }
    addStaticAt(env, benches.geo, seats);

    // Bins.
    const bin = mergePaintedLocal([
        [new THREE.CylinderGeometry(0.26, 0.23, 0.8, 12).translate(0, 0.45, 0), 0x2f4a3c],
        [new THREE.CylinderGeometry(0.28, 0.28, 0.07, 12).translate(0, 0.88, 0), 0x1d1f22],
    ]);
    const bins: THREE.Matrix4[] = [];
    for (const [x, z] of [[2.9, -2], [2.9, -17], [-3.6, -88], [3.6, -88], [5.6, -48], [-5.6, -64], [5.6, -70]]) put(bins, x, 0.05, z);
    addStaticAt(env, bin, bins);

    // Students heading home, and a few runners on the field.
    const { shirt, body } = personGeometries();
    const tones = [0x35476a, 0x6b3a36, 0x3a5a54, 0x8a7a58, 0x44434c, 0x8e4d48, 0xb8b0a0, 0x2e3a3e];
    const kids: THREE.Matrix4[] = [];
    const kidCols: THREE.Color[] = [];
    const kid = (x: number, z: number) => {
        const s = 0.92 + rand() * 0.2;
        put(kids, x, 0.05, z, rand() * 6.28, s);
        kidCols.push(new THREE.Color(tones[Math.floor(rand() * tones.length)]));
        streak(env, x, z, s * 1.7 * 5, 0.42);
    };
    for (let i = 0; i < 22; i++) {
        const onPath = rand() < 0.6;
        const z = -32 - rand() * 50;
        const x = onPath ? (rand() < 0.5 ? -1 : 1) * (7 + rand() * 4) : (rand() - 0.5) * 36;
        if (Math.abs(x) < 6) continue;
        kid(x, z);
    }
    // Pairs walking together.
    for (const [x, z] of [[-2, -45], [1.4, -72], [18, -40]]) {
        kid(x, z);
        kid(x + 0.55, z + 0.1);
    }
    for (let i = 0; i < 12; i++) kid((rand() < 0.5 ? -1 : 1) * (6 + rand() * 24), -112 - rand() * 80);
    const shirtMesh = instanced(shirt, new THREE.MeshStandardMaterial({ roughness: 0.9 }), kids, kidCols);
    shirtMesh.castShadow = true;
    const bodyMesh = instanced(body, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), kids);
    bodyMesh.castShadow = true;
    scene.add(shirtMesh, bodyMesh);

    // Flagpole with a school pennant.
    addStatic(env, [
        [new THREE.CylinderGeometry(0.05, 0.1, 11, 10).translate(11, 5.5, -45), 0xd5d7da],
        [new THREE.SphereGeometry(0.12, 10, 8).translate(11, 11.1, -45), 0xe0b44a],
        [new THREE.CylinderGeometry(0.4, 0.5, 0.2, 14).translate(11, 0.1, -45), 0x8d806a],
    ]);
    const flagGeo = new THREE.PlaneGeometry(1.9, 1.2, 10, 5).translate(0.95, 0, 0);
    const flag = new THREE.Mesh(flagGeo, new THREE.MeshStandardMaterial({ map: flagTexture(), side: THREE.DoubleSide, roughness: 0.85 }));
    flag.position.set(11.05, 10.1, -45);
    scene.add(flag);
    streak(env, 11, -45, 11 * 4.4, 0.25);
    const base = Float32Array.from(flagGeo.attributes.position.array);
    const fp = flagGeo.attributes.position;
    const ripple = (t: number) => {
        for (let i = 0; i < fp.count; i++) {
            const x = base[i * 3];
            fp.setZ(i, Math.sin(x * 3.2 - t * 3.4) * 0.11 * x + Math.sin(x * 6 - t * 5.2 + base[i * 3 + 1] * 2) * 0.03 * x);
        }
        fp.needsUpdate = true;
    };
    ripple(0);

    return { lampGlow: glowMesh, lensMat, poolMat, ripple };
}

/** Parked cars, painted per instance, in the stall bands of the lot. */
export function buildCars(env: Env, lot: { z0: number }, bands: number[]) {
    const { rand } = env;
    const cars: THREE.Matrix4[] = [];
    const cols: THREE.Color[] = [];
    const paint = [0xc9c9cc, 0x1d2430, 0x8a1f24, 0x2c4a7a, 0xe8e8ea, 0x44474d, 0x3f6a52, 0xb3b0a5, 0x6a6f78];
    for (const bx of bands)
        for (let k = 0; k < 22; k++)
            if (rand() < 0.62) {
                const x = bx + (rand() - 0.5) * 0.4;
                const z = lot.z0 - (k + 0.5) * 2.7;
                put(cars, x, 0.05, z, (rand() < 0.5 ? 0 : Math.PI) + (rand() - 0.5) * 0.04);
                cols.push(new THREE.Color(paint[Math.floor(rand() * paint.length)]));
                streak(env, x, z, 1.5 * 5, 1.2);
            }
    const base = carGeometry();
    const bc = base.attributes.color;
    cars.forEach((m, i) => {
        const g = base.clone().applyMatrix4(m);
        const c = g.attributes.color;
        for (let k = 0; k < c.count; k++) if (bc.getX(k) > 0.9) c.setXYZ(k, cols[i].r, cols[i].g, cols[i].b);
        env.statics.push(g);
    });
}
