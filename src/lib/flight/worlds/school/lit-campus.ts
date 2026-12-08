import * as THREE from "three";
import { canvasTexture, fbm } from "../kit";
import { addStatic, benchGeometry, boxShadow, patchDecal, triplanarUV, type Env } from "./lit-util";
import { BAY, CLERESTORY, FACADE_H, WIN, asphaltTexture, facadeTextures, grassTile, hallSign, hallWallTexture, lockerTexture, roofTexture, sandBump, slabTexture, stuccoTexture } from "./lit-tex";
import { box, instanced, merge, put, worldUV } from "./util";

const TEAL = 0x2f6a73;
const CREAM = 0xe9dcc0;
const BRONZE = 0x3b3226;
const STUCCO_TILE = 4;

type Wing = { face: "+x" | "-x" | "+z" | "-z"; at: number; depth: number; a: number; b: number; bay0: number };

const WINGS: Wing[] = [
    { face: "+x", at: -22, depth: 14, a: -30, b: -55, bay0: 0 },
    { face: "+x", at: -22, depth: 14, a: -58, b: -84, bay0: 3 },
    { face: "-x", at: 22, depth: 14, a: -27, b: -6, bay0: 5 },
    { face: "-x", at: 22, depth: 14, a: -3, b: 16, bay0: 2 },
    { face: "-x", at: 22, depth: 14, a: -30, b: -48, bay0: 6 },
    { face: "-x", at: 22, depth: 14, a: -51, b: -84, bay0: 1 },
    { face: "+z", at: -84, depth: 14, a: -42, b: -4.5, bay0: 4 },
    { face: "+z", at: -84, depth: 14, a: 4.5, b: 42, bay0: 7 },
];

/** Ground: lawn with mown stripes and dry drift, concrete walks with joints and wear. */
export function buildGround(env: Env) {
    const { scene } = env;
    const nx = env.mobile ? 78 : 157;
    const nz = env.mobile ? 95 : 189;
    const lawn = new THREE.PlaneGeometry(236, 284, nx, nz).rotateX(-Math.PI / 2).translate(0, 0, -94);
    const p = lawn.attributes.position;
    const cols = new Float32Array(p.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const z = p.getZ(i);
        const n = fbm(x * 0.045, z * 0.045) * 0.5 + 0.5;
        const dry = THREE.MathUtils.smoothstep(n + Math.max(0, Math.abs(x) - 60) * 0.004, 0.55, 0.9);
        c.setRGB(0.86 + n * 0.16, 1.0 + n * 0.1 - dry * 0.06, 0.8 - dry * 0.14);
        const quad = Math.abs(x) < 20 && z < -30 && z > -84 ? 1 : 0;
        const stripe = Math.sin(z * 0.62) * 0.5 + 0.5;
        const mow = 1 + quad * (stripe - 0.5) * 0.12;
        c.multiplyScalar(mow * (0.9 + fbm(x * 0.2, z * 0.2) * 0.14));
        c.toArray(cols, i * 3);
    }
    lawn.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    worldUV(lawn, 1 / 4);
    const grass = new THREE.Mesh(lawn, new THREE.MeshStandardMaterial({ map: grassTile(env.mobile ? 512 : 1024), vertexColors: true, roughness: 1 }));
    grass.receiveShadow = true;
    scene.add(grass);

    const slabs: [number, number, number, number][] = [
        [-3.4, 3.4, 8, -30],
        [-3.2, 3.2, -28, -86],
        [-22, 22, -57.8, -54.2],
        [-4.6, 4.6, -84, -98],
        [-3.2, 3.2, -98, -106],
        [-22, -17.6, -29, -84],
        [22, 17.6, -27, 16],
        [22, 17.6, -50, -84],
        [-47, 47, -84.2, -98.2],
    ];
    const parts: THREE.BufferGeometry[] = slabs.map(([x0, x1, z0, z1]) => box(x0, x1, 0, 0.05, z0, z1));
    parts.push(new THREE.CylinderGeometry(8.5, 8.5, 0.05, 56).translate(0, 0.025, -56));
    const paving = new THREE.Mesh(worldUV(merge(parts), 1 / 12), new THREE.MeshStandardMaterial({ map: slabTexture(env.mobile ? 1024 : 2048), roughness: 0.9 }));
    paving.receiveShadow = true;
    scene.add(paving);

    // Plaza inlay: stone rings.
    addStatic(env, [new THREE.RingGeometry(6.6, 7.0, 64), new THREE.RingGeometry(1.8, 2.1, 48)].map((g) => [g.rotateX(-Math.PI / 2).translate(0, 0.056, -56), 0x6c645a] as [THREE.BufferGeometry, number]));
}

/** Buildings: textured stucco blocks with parapets, pilasters, sills, a covered walkway on columns, a locker hall. Returns lights and moving parts. */
export function buildBuildings(env: Env, shadowMat: { laptop: { value: THREE.Vector3 } }) {
    const { scene, rand } = env;
    const stuccoMap = stuccoTexture();
    stuccoMap.repeat.set(1 / STUCCO_TILE, 1 / STUCCO_TILE);
    const bump = sandBump();
    bump.repeat.set(2, 2);
    const { map: facadeMap, glow: facadeGlow, wins, clerestories } = facadeTextures(5, env.mobile);
    const facadeBump = bump.clone();
    facadeBump.repeat.set(128, 9.6);
    facadeBump.needsUpdate = true;

    const walls: THREE.BufferGeometry[] = [];
    const faces: THREE.BufferGeometry[] = [];
    const roofs: THREE.BufferGeometry[] = [];
    const painted: [THREE.BufferGeometry, number][] = [];
    const gear: [THREE.BufferGeometry, number][] = [];
    const shadows: THREE.BufferGeometry[] = [];
    const paint = (g: THREE.BufferGeometry, c: number) => painted.push([g, c]);

    // One building block: walls, a roof with a teal parapet and cream coping, HVAC and vents.
    const block = (x0: number, x1: number, z0: number, z1: number, y0 = 0, shade = true) => {
        walls.push(box(x0, x1, y0, FACADE_H, z0, z1));
        roofs.push(new THREE.PlaneGeometry(Math.abs(x1 - x0), Math.abs(z1 - z0)).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, FACADE_H + 0.02, (z0 + z1) / 2));
        const lx = Math.min(x0, x1);
        const hx = Math.max(x0, x1);
        const lz = Math.min(z0, z1);
        const hz = Math.max(z0, z1);
        const pH = 0.5;
        const t = 0.22;
        const ring: [number, number, number, number][] = [
            [lx - 0.04, hx + 0.04, lz - 0.04, lz + t],
            [lx - 0.04, hx + 0.04, hz - t, hz + 0.04],
            [lx - 0.04, lx + t, lz, hz],
            [hx - t, hx + 0.04, lz, hz],
        ];
        for (const [a, b, c, d] of ring) {
            paint(box(a, b, FACADE_H, FACADE_H + pH, c, d), TEAL);
            paint(box(a - 0.07, b + 0.07, FACADE_H + pH, FACADE_H + pH + 0.07, c - 0.07, d + 0.07), CREAM);
        }
        // Rooftop units and vents.
        const n = Math.max(1, Math.floor(((hx - lx) * (hz - lz)) / 90));
        for (let i = 0; i < n; i++) {
            const cx = lx + 2.5 + rand() * Math.max(0.1, hx - lx - 5);
            const cz = lz + 2.5 + rand() * Math.max(0.1, hz - lz - 5);
            gear.push([box(cx - 0.9, cx + 0.9, FACADE_H, FACADE_H + 1.0, cz - 0.6, cz + 0.6), 0xb9bcc0]);
            gear.push([new THREE.CylinderGeometry(0.42, 0.42, 0.08, 14).translate(cx - 0.35, FACADE_H + 1.04, cz), 0x4a4d52]);
            gear.push([box(cx + 0.2, cx + 0.8, FACADE_H + 1.0, FACADE_H + 1.12, cz - 0.5, cz + 0.5), 0x8d9096]);
            if (rand() < 0.6) gear.push([new THREE.CylinderGeometry(0.09, 0.09, 0.9, 8).translate(cx + 1.7, FACADE_H + 0.45, cz + 0.3), 0x6c6f74]);
        }
        if (shade) shadows.push(boxShadow(lx, hx, lz, hz, FACADE_H + pH, env.sunToward));
    };

    // World mapping of facade-local (s along, y up, d out) boxes.
    const fbox = (w: Wing, lo: number, hi: number, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number) => {
        const pt = (s: number, d: number): [number, number] => (w.face === "+x" ? [w.at + d, hi - s] : w.face === "-x" ? [w.at - d, lo + s] : w.face === "+z" ? [lo + s, w.at + d] : [hi - s, w.at - d]);
        const [xa, za] = pt(s0, d0);
        const [xb, zb] = pt(s1, d1);
        return box(xa, xb, y0, y1, za, zb);
    };
    const facing = (w: Wing, face: Wing["face"], at: number, bay0: number) => {
        const lo = Math.min(w.a, w.b);
        const hi = Math.max(w.a, w.b);
        const len = hi - lo;
        const nb = Math.max(1, Math.round(len / BAY));
        const bw = len / nb;
        const fake: Wing = { ...w, face, at };
        for (let k = 0; k < nb; k++) {
            const bay = (bay0 + k) % 8;
            const g = new THREE.PlaneGeometry(bw, FACADE_H);
            const uv = g.attributes.uv;
            for (let i = 0; i < uv.count; i++) uv.setX(i, (bay * BAY + uv.getX(i) * BAY) / 64);
            const mid = lo + (k + 0.5) * bw;
            const dist = 0.02;
            if (face === "+x") g.rotateY(Math.PI / 2).translate(at + dist, FACADE_H / 2, hi - (k + 0.5) * bw);
            else if (face === "-x") g.rotateY(-Math.PI / 2).translate(at - dist, FACADE_H / 2, lo + (k + 0.5) * bw);
            else if (face === "+z") g.translate(mid, FACADE_H / 2, at + dist);
            else g.rotateY(Math.PI).translate(hi - (k + 0.5) * bw, FACADE_H / 2, at - dist);
            faces.push(g);
            const s0 = k * bw;
            const sc = bw / BAY;
            // Pilaster at the bay's start (and the building's end).
            walls.push(fbox(fake, lo, hi, s0 - 0.2, s0 + 0.2, 0.5, FACADE_H, 0, 0.14));
            if (k === nb - 1) walls.push(fbox(fake, lo, hi, s0 + bw - 0.2, s0 + bw + 0.2, 0.5, FACADE_H, 0, 0.14));
            // Sills, and a window-head lip.
            for (const win of wins) {
                if (Math.floor(win.x / BAY) !== bay || win.state === 3) continue;
                const sx = s0 + (win.x - bay * BAY) * sc;
                paint(fbox(fake, lo, hi, sx - 0.12, sx + WIN.w * sc + 0.12, WIN.y0 - 0.08, WIN.y0, 0, 0.2), CREAM);
                paint(fbox(fake, lo, hi, sx - 0.08, sx + WIN.w * sc + 0.08, WIN.y0 + WIN.h, WIN.y0 + WIN.h + 0.06, 0, 0.1), BRONZE);
            }
            for (const cx of clerestories) {
                if (Math.floor(cx / BAY) !== bay) continue;
                const sx = s0 + (cx - bay * BAY) * sc;
                paint(fbox(fake, lo, hi, sx - 0.1, sx + 5.6 * sc + 0.1, CLERESTORY.y0 - 0.07, CLERESTORY.y0, 0, 0.14), CREAM);
            }
        }
    };

    // Locker block (west of the walkway), the breezeway wings and the classroom wings.
    block(-18, -3.4, -30, 8);
    block(-42, -4.5, -98, -84);
    block(4.5, 42, -98, -84);
    walls.push(box(-4.5, 4.5, 3.9, FACADE_H, -98, -84));
    paint(box(-4.6, 4.6, 3.7, 3.94, -84.0, -83.9), TEAL);
    paint(box(-4.6, 4.6, 3.7, 3.94, -98.1, -98.0), TEAL);
    for (const w of WINGS) {
        const lo = Math.min(w.a, w.b);
        const hi = Math.max(w.a, w.b);
        if (w.face === "+z") {
            facing(w, "+z", w.at, w.bay0);
            facing(w, "-z", w.at - w.depth, w.bay0 + 2);
            continue;
        }
        const far = w.face === "+x" ? w.at - w.depth : w.at + w.depth;
        block(w.at, far, lo, hi);
        facing(w, w.face, w.at, w.bay0);
        // Covered walkway on square columns with a teal fascia.
        const out = w.face === "+x" ? w.at + 4.4 : w.at - 4.4;
        const sgn = w.face === "+x" ? 1 : -1;
        walls.push(box(Math.min(w.at, out), Math.max(w.at, out), 3.4, 3.66, lo, hi));
        paint(box(out - 0.05 * sgn, out + 0.05 * sgn, 3.12, 3.7, lo, hi), TEAL);
        for (let z = lo + 1.5; z < hi - 0.5; z += 6) {
            paint(box(out - 0.17, out + 0.17, 0.35, 3.4, z - 0.17, z + 0.17), CREAM);
            paint(box(out - 0.24, out + 0.24, 0, 0.35, z - 0.24, z + 0.24), 0x8d806a);
            paint(box(out - 0.22, out + 0.22, 3.25, 3.4, z - 0.22, z + 0.22), 0xd8c9a8);
        }
    }

    // The walkway beside the lockers.
    walls.push(box(-3.4, 3.5, 3.3, 3.58, -28, 8));
    paint(box(3.45, 3.55, 3.08, 3.62, -28, 8), TEAL);
    paint(box(2.65, 3.1, 2.95, 3.3, -28, 8), TEAL);
    for (let i = 0; i < 8; i++) {
        const z = 5.5 - i * 4.5;
        paint(box(2.65, 3.1, 0.35, 2.95, z - 0.225, z + 0.225), CREAM);
        paint(box(2.58, 3.17, 0, 0.35, z - 0.29, z + 0.29), 0x8d806a);
        paint(box(2.6, 3.15, 2.85, 2.97, z - 0.27, z + 0.27), 0xd8c9a8);
    }
    for (let z = 4; z > -28; z -= 4.5) paint(box(-3.4, 3.5, 3.2, 3.3, z - 0.05, z + 0.05), TEAL);

    const stucco = new THREE.MeshStandardMaterial({ map: stuccoMap, bumpMap: bump, bumpScale: 0.6, roughness: 0.95 });
    const wallMesh = new THREE.Mesh(triplanarUV(merge(walls), 1), stucco);
    wallMesh.castShadow = wallMesh.receiveShadow = true;
    const faceMesh = new THREE.Mesh(merge(faces), new THREE.MeshStandardMaterial({ map: facadeMap, bumpMap: facadeBump, bumpScale: 0.5, emissiveMap: facadeGlow, emissive: 0xffffff, emissiveIntensity: 1.25, roughness: 0.88 }));
    faceMesh.receiveShadow = true;
    const roofTex = roofTexture();
    const roofMesh = new THREE.Mesh(worldUV(merge(roofs), 1 / 3), new THREE.MeshStandardMaterial({ map: roofTex, roughness: 1 }));
    roofMesh.receiveShadow = true;
    addStatic(env, painted);
    addStatic(env, gear);
    scene.add(wallMesh, faceMesh, roofMesh);

    const bm = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, vertexColors: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    // Stencil keeps overlapping shadows from doubling up.
    Object.assign(bm, { stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp });
    patchDecal(bm, shadowMat.laptop, 20, 32, { opacity: 0.4, taper: true });
    const shadowMesh = new THREE.Mesh(merge(shadows.map((g) => g.toNonIndexed())), bm);
    shadowMesh.renderOrder = 1;
    scene.add(shadowMesh);

    // The locker hall: painted wall, deep lockers with vented fronts, doors, display screens, a tile ceiling, lights, benches.
    const hallTex = hallWallTexture();
    const hallGeo = new THREE.PlaneGeometry(36, 3.3).rotateY(Math.PI / 2).translate(-3.39, 1.65, -10);
    const huv = hallGeo.attributes.uv;
    for (let i = 0; i < huv.count; i++) huv.setX(i, huv.getX(i) * 8);
    scene.add(new THREE.Mesh(hallGeo, new THREE.MeshStandardMaterial({ map: hallTex, roughness: 0.8 })));
    const lockerTex = lockerTexture();
    lockerTex.wrapS = lockerTex.wrapT = THREE.RepeatWrapping;
    const banks: [number, number][] = [[-1.5, -9.42], [-12.4, -20.32], [-23.3, -27.26]];
    const fronts: THREE.BufferGeometry[] = [];
    const lockerBody: [THREE.BufferGeometry, number][] = [];
    for (const [a, b] of banks) {
        const len = Math.abs(b - a);
        const g = new THREE.PlaneGeometry(len, 2).rotateY(Math.PI / 2).translate(-2.94, 1.1, (a + b) / 2);
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * len) / 2);
        fronts.push(g);
        lockerBody.push([box(-3.4, -2.95, 0.1, 2.1, a, b), 0x38434a]);
        lockerBody.push([box(-3.4, -2.95, 0, 0.1, a, b), 0x1c1d1f]);
        lockerBody.push([box(-3.4, -2.92, 2.1, 2.2, a, b), 0x38434a]);
    }
    const lockerMesh = new THREE.Mesh(merge(fronts), new THREE.MeshStandardMaterial({ map: lockerTex, roughness: 0.38, metalness: 0.3, envMapIntensity: 0.8 }));
    lockerMesh.receiveShadow = true;
    addStatic(env, lockerBody);
    scene.add(lockerMesh);

    const doorParts: [THREE.BufferGeometry, number][] = [];
    const glassPanes: THREE.Matrix4[] = [];
    for (const z of [-10.91, -21.81]) {
        doorParts.push([box(-3.44, -3.3, 0, 2.3, z - 0.72, z + 0.72), BRONZE]);
        doorParts.push([box(-3.4, -3.34, 0.02, 2.16, z - 0.6, z + 0.6), 0x1f4e5a]);
        doorParts.push([box(-3.36, -3.3, 0.95, 1.05, z + 0.35, z + 0.55), 0xc9c4b6]);
        put(glassPanes, -3.32, 1.45, z, 0, 0.02, 1.1, 0.34);
    }
    const signFrames: [THREE.BufferGeometry, number][] = [];
    const signFaces: THREE.BufferGeometry[] = [];
    for (const z of [-5.2, -16.4]) {
        signFrames.push([box(-3.4, -3.33, 2.18, 3.28, z - 1.0, z + 1.0), 0x15171b]);
        signFaces.push(new THREE.PlaneGeometry(1.8, 1.0125).rotateY(Math.PI / 2).translate(-3.325, 2.73, z));
    }
    addStatic(env, [...doorParts, ...signFrames]);
    scene.add(new THREE.Mesh(merge(signFaces), new THREE.MeshBasicMaterial({ map: hallSign(), toneMapped: false })));

    const ceilTex = canvasTexture(128, 128, (g, w, h) => {
        g.fillStyle = "#e8dfcb";
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 700; i++) {
            g.fillStyle = `rgba(90,80,60,${rand() * 0.12})`;
            g.fillRect(rand() * w, rand() * h, 1, 1);
        }
        g.fillStyle = "rgba(60,50,40,0.5)";
        g.fillRect(0, 0, w, 2);
        g.fillRect(0, 0, 2, h);
    });
    ceilTex.wrapS = ceilTex.wrapT = THREE.RepeatWrapping;
    ceilTex.repeat.set(7 / 0.6, 36 / 0.6);
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(6.9, 36).rotateX(Math.PI / 2).translate(0.05, 3.29, -10), new THREE.MeshStandardMaterial({ map: ceilTex, emissive: 0x4a3a28, roughness: 1 })));

    const fixtures: THREE.Matrix4[] = [];
    for (let z = 3; z > -28; z -= 4.5) put(fixtures, 0, 3.27, z, 0, 0.35, 0.05, 1.8);
    for (const z of [-86, -90, -94]) put(fixtures, 0, 3.86, z, 0, 2.2, 0.05, 0.3);
    fixtures.push(...glassPanes);
    scene.add(instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xfff0cf }), fixtures));

    // Benches along the walkway.
    const benches: THREE.Matrix4[] = [];
    for (const z of [-6, -14.5, -23]) put(benches, 2.35, 0.05, z, -Math.PI / 2);
    return { benches, benchGeo: benchGeometry() };
}

/** The parking lot: asphalt with worn stalls, oil and cracks. */
export function buildLot(env: Env, lot: { x0: number; x1: number; z0: number; z1: number }, bands: number[]) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(lot.x1 - lot.x0, lot.z0 - lot.z1).rotateX(-Math.PI / 2).translate((lot.x0 + lot.x1) / 2, 0.05, (lot.z0 + lot.z1) / 2), new THREE.MeshStandardMaterial({ map: asphaltTexture(lot, bands, env.mobile), roughness: 0.8 }));
    mesh.receiveShadow = true;
    env.scene.add(mesh);
}

