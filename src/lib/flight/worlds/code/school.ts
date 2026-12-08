import * as THREE from "three";
import { canvasTexture, random } from "../kit";
import { haze } from "./city";
import { belfry, clockFace, grass, leaves, pavers, pool, tile, TILE, wall, windowRows, type Surface } from "./school-art";

// ---- small geometry kit: indexed, flat-faced, with metric uvs so one tile covers TILE metres ----

class Faces {
    private pos: number[] = [];
    private uv: number[] = [];
    private idx: number[] = [];
    face(p: number[][], uv: number[][]) {
        const n = this.pos.length / 3;
        p.forEach((v, i) => {
            this.pos.push(...v);
            this.uv.push(uv[i][0] / TILE, uv[i][1] / TILE);
        });
        for (let i = 1; i < p.length - 1; i++) this.idx.push(n, n + i, n + i + 1);
    }
    build() {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
        g.setIndex(this.idx);
        g.computeVertexNormals();
        return g;
    }
}

function box(w: number, h: number, d: number, x: number, y: number, z: number) {
    const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
        const ax = Math.abs(n.getX(i));
        const ay = Math.abs(n.getY(i));
        if (ax > 0.5) uv.setXY(i, p.getZ(i) / TILE, p.getY(i) / TILE);
        else if (ay > 0.5) uv.setXY(i, p.getX(i) / TILE, p.getZ(i) / TILE);
        else uv.setXY(i, p.getX(i) / TILE, p.getY(i) / TILE);
    }
    return g;
}

function merge(parts: THREE.BufferGeometry[]) {
    const pos: number[] = [];
    const nor: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    let base = 0;
    for (const g of parts) {
        pos.push(...Array.from(g.attributes.position.array));
        nor.push(...Array.from(g.attributes.normal.array));
        uv.push(...Array.from(g.attributes.uv.array));
        const index = g.index!;
        for (let i = 0; i < index.count; i++) idx.push(index.getX(i) + base);
        base += g.attributes.position.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    out.setIndex(idx);
    return out;
}

/** A hip roof over a rectangle, ridge along z, eaves at y = 0. */
function hip(w: number, d: number, h: number, over: number) {
    const A = w / 2 + over;
    const B = d / 2 + over;
    const r = B - A;
    const L = Math.hypot(h, A);
    const f = new Faces();
    f.face([[-A, 0, B], [A, 0, B], [0, h, r]], [[-A, 0], [A, 0], [0, L]]);
    f.face([[A, 0, -B], [-A, 0, -B], [0, h, -r]], [[-A, 0], [A, 0], [0, L]]);
    f.face([[A, 0, B], [A, 0, -B], [0, h, -r], [0, h, r]], [[B, 0], [-B, 0], [-r, L], [r, L]]);
    f.face([[-A, 0, -B], [-A, 0, B], [0, h, r], [0, h, -r]], [[-B, 0], [B, 0], [r, L], [-r, L]]);
    return f.build();
}

/** A pediment: triangle in x-y facing +z, running back from z1 to z0. */
function pediment(span: number, h: number, z0: number, z1: number) {
    const s = span / 2;
    const L = Math.hypot(h, s);
    const f = new Faces();
    f.face([[-s, 0, z1], [s, 0, z1], [0, h, z1]], [[-s, 0], [s, 0], [0, h]]);
    f.face([[-s, 0, z0], [-s, 0, z1], [0, h, z1], [0, h, z0]], [[z0, 0], [z1, 0], [z1, L], [z0, L]]);
    f.face([[s, 0, z1], [s, 0, z0], [0, h, z0], [0, h, z1]], [[z1, 0], [z0, 0], [z0, L], [z1, L]]);
    f.face([[-s, 0, z1], [-s, 0, z0], [s, 0, z0], [s, 0, z1]], [[0, 0], [0, 1], [1, 1], [1, 0]]);
    return f.build();
}

// ---- trees ----

interface TreeSpot {
    x: number;
    z: number;
    h: number;
    r: number;
}

let crownGeometry: THREE.BufferGeometry | null = null;
/** A lumpy ball with smooth normals and baked shade: darker under, lighter on top. */
function crown() {
    if (crownGeometry) return crownGeometry;
    const g = new THREE.SphereGeometry(1, 16, 12);
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const col = new Float32Array(p.count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).normalize();
        const k = 1 + 0.17 * Math.sin(v.x * 5.1 + 1.3) * Math.sin(v.y * 4.3 + 0.4) + 0.11 * Math.sin(v.z * 7.3 + v.x * 3.1) + 0.06 * Math.sin(v.x * 13 + v.y * 9);
        p.setXYZ(i, v.x * k, v.y * k, v.z * k);
        n.setXYZ(i, v.x, v.y, v.z);
        const shade = 0.34 + 0.66 * THREE.MathUtils.smoothstep(v.y, -0.85, 0.85);
        col[i * 3] = shade;
        col[i * 3 + 1] = shade;
        col[i * 3 + 2] = shade;
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    crownGeometry = g;
    return g;
}

/** Mature trees: a tapering trunk, a few limbs and three tiers of lobed canopy. */
function trees(rand: () => number, spots: TreeSpot[], shrubs: { x: number; z: number; r: number }[] = [], leafSeed = 5) {
    const lobes: { p: THREE.Vector3; s: THREE.Vector3; tone: number }[] = [];
    const limbs: { a: THREE.Vector3; b: THREE.Vector3; t: number }[] = [];
    for (const t of spots) {
        const top = t.h * 0.34;
        for (let tier = 0; tier < 3; tier++) {
            const y = top + (t.h - top) * (0.08 + 0.3 * tier);
            const ring = t.r * (0.7 - 0.15 * tier);
            const n = 9 - tier * 2;
            const lr = t.r * (0.36 - 0.04 * tier);
            const a0 = rand() * 6.28;
            for (let k = 0; k < n; k++) {
                const a = a0 + (k / n) * 6.28 + (rand() - 0.5) * 0.45;
                const rr = ring * (0.85 + rand() * 0.3);
                const s = lr * (0.8 + rand() * 0.5);
                const yy = y + (rand() - 0.5) * 0.7 - (tier === 0 ? 0.35 : 0);
                lobes.push({ p: new THREE.Vector3(t.x + Math.cos(a) * rr, yy, t.z + Math.sin(a) * rr), s: new THREE.Vector3(s, s * 0.66, s), tone: 0.78 + tier * 0.1 + rand() * 0.22 });
                if (k === 0 && tier < 2) limbs.push({ a: new THREE.Vector3(t.x, top * (0.8 + tier * 0.1), t.z), b: new THREE.Vector3(t.x + Math.cos(a) * rr * 0.8, yy - 0.3, t.z + Math.sin(a) * rr * 0.8), t: 0.1 });
                if (k === 4 && tier === 0) limbs.push({ a: new THREE.Vector3(t.x, top * 0.7, t.z), b: new THREE.Vector3(t.x + Math.cos(a) * rr * 0.9, yy - 0.5, t.z + Math.sin(a) * rr * 0.9), t: 0.09 });
            }
            for (let k = 0; k < 2; k++) {
                const c = lr * (1.35 - tier * 0.12);
                lobes.push({ p: new THREE.Vector3(t.x + (rand() - 0.5) * ring * 0.5, y + 0.25 + k * 0.4, t.z + (rand() - 0.5) * ring * 0.5), s: new THREE.Vector3(c, c * 0.7, c), tone: 0.9 + tier * 0.08 + rand() * 0.15 });
            }
        }
        const cap = t.r * 0.34;
        lobes.push({ p: new THREE.Vector3(t.x, t.h - cap * 0.55, t.z), s: new THREE.Vector3(cap, cap * 0.75, cap), tone: 1.25 }, { p: new THREE.Vector3(t.x + t.r * 0.18, t.h - cap * 1.3, t.z - t.r * 0.1), s: new THREE.Vector3(cap * 0.8, cap * 0.6, cap * 0.8), tone: 1.15 });
    }
    for (const s of shrubs) lobes.push({ p: new THREE.Vector3(s.x, s.r * 0.6, s.z), s: new THREE.Vector3(s.r, s.r * 0.7, s.r), tone: 0.85 + rand() * 0.3 });

    const canopy = new THREE.InstancedMesh(crown(), new THREE.MeshStandardMaterial({ map: leaves(leafSeed), vertexColors: true, roughness: 0.95 }), lobes.length);
    const m = new THREE.Object3D();
    const c = new THREE.Color();
    lobes.forEach((l, i) => {
        m.position.copy(l.p);
        m.scale.copy(l.s);
        m.rotation.set(0, rand() * 6.28, 0);
        m.updateMatrix();
        canopy.setMatrixAt(i, m.matrix);
        c.setRGB(0.55 * l.tone, 0.78 * l.tone, 0.5 * l.tone * (0.9 + rand() * 0.2));
        canopy.setColorAt(i, c);
    });
    canopy.castShadow = true;

    const bark = tile("bark", 17);
    const barkMat = new THREE.MeshStandardMaterial({ map: bark.map, bumpMap: bark.bump, bumpScale: 3, roughness: 1 });
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.15, 0.3, 1, 9, 1).translate(0, 0.5, 0), barkMat, spots.length);
    spots.forEach((t, i) => {
        const w = t.r / 3.2;
        m.position.set(t.x, 0, t.z);
        m.rotation.set(0, 0, 0);
        m.scale.set(w, t.h * 0.5, w);
        m.updateMatrix();
        trunk.setMatrixAt(i, m.matrix);
    });
    const limb = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 1, 1, 6, 1).translate(0, 0.5, 0), barkMat, limbs.length);
    const up = new THREE.Vector3(0, 1, 0);
    const dir = new THREE.Vector3();
    const q = new THREE.Quaternion();
    limbs.forEach((l, i) => {
        dir.subVectors(l.b, l.a);
        const len = dir.length();
        q.setFromUnitVectors(up, dir.normalize());
        m.position.copy(l.a);
        m.quaternion.copy(q);
        m.scale.set(l.t, len, l.t);
        m.updateMatrix();
        limb.setMatrixAt(i, m.matrix);
    });
    trunk.castShadow = limb.castShadow = true;
    return [trunk, limb, canopy];
}

// ---- lamps ----

/** Cast-iron lamp posts with a glass lantern. Returns the meshes and the lantern positions. */
function lampPosts(points: { x: number; z: number }[], height: number) {
    const iron = new THREE.MeshStandardMaterial({ color: 0x1b1d26, roughness: 0.45, metalness: 0.7 });
    const n = points.length;
    const base = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.15, 0.22, 0.7, 10).translate(0, 0.35, 0), iron, n);
    const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 0.07, height, 8).translate(0, height / 2, 0), iron, n);
    const lantern = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.15, 0.1, 0.5, 8).translate(0, height + 0.25, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc882).multiplyScalar(2.1) }), n);
    const cap = new THREE.InstancedMesh(new THREE.ConeGeometry(0.2, 0.2, 8).translate(0, height + 0.6, 0), iron, n);
    const m = new THREE.Object3D();
    points.forEach((p, i) => {
        m.position.set(p.x, 0, p.z);
        m.updateMatrix();
        for (const o of [base, pole, lantern, cap]) o.setMatrixAt(i, m.matrix);
    });
    return [base, pole, lantern, cap];
}

// ---- the school ----

const PL = 0.55;
const H1 = 9.6;
const H2 = 8.6;
const TX = 0;
const TZ = -2.6;

export interface School {
    group: THREE.Group;
    /** Idle motion: the flag. */
    update(t: number, still: boolean): void;
}

/**
 * A brick school at dusk: two wings and a central entrance pavilion with a portico, a clock tower
 * rising over it, a paved forecourt with lamps, lawns, a street wall and mature trees. Local +z is
 * the front; it fills a 22 x 22 m city block.
 */
export function school(seed: number): School {
    const rand = random(seed);
    const group = new THREE.Group();

    const brickTile = tile("brick", seed);
    const stoneTile = tile("stone", seed + 3);
    const slateTile = tile("slate", seed + 5);
    const brick = new THREE.MeshStandardMaterial({ map: brickTile.map, bumpMap: brickTile.bump, bumpScale: 2, roughness: 0.9 });
    const stone = new THREE.MeshStandardMaterial({ map: stoneTile.map, bumpMap: stoneTile.bump, bumpScale: 2, roughness: 0.85 });
    const slate = new THREE.MeshStandardMaterial({ map: slateTile.map, bumpMap: slateTile.bump, bumpScale: 2, roughness: 0.55, metalness: 0.1 });
    const surface = (s: Surface) => new THREE.MeshStandardMaterial({ map: s.map, bumpMap: s.bump, bumpScale: 2.2, emissiveMap: s.glow, emissive: 0xffffff, emissiveIntensity: 1.1, roughness: 0.88, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });

    // Ground: lawn, forecourt, the walk to the gate.
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(22, 22).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: grass(seed), roughness: 1 }));
    lawn.position.y = 0.03;
    const forecourt = new THREE.Mesh(new THREE.PlaneGeometry(22, 6.8).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: pavers(seed, [5.5, 1.7]), roughness: 0.9 }));
    forecourt.position.set(0, 0.045, 2.8);
    const walk = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 4.6).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: pavers(seed + 1, [0.85, 1.15]), roughness: 0.9 }));
    walk.position.set(0, 0.045, 8.7);
    group.add(lawn, forecourt, walk);

    // Walls, as painted surfaces over a brick carcass.
    const bricks: THREE.BufferGeometry[] = [];
    const stones: THREE.BufferGeometry[] = [];
    bricks.push(box(8.4, H1, 10.4, 0, H1 / 2, -3.8), box(6.6, H2, 8.4, -7.5, H2 / 2, -4.8), box(6.6, H2, 8.4, 7.5, H2 / 2, -4.8), box(4.6, 4.4, 4.6, TX, H1 + 2.2, TZ));

    const centre = surface(wall({ w: 8.4, h: H1, plinth: PL, bands: [PL + 4.2], cornice: true, seed: seed + 10, panes: windowRows({ w: 8.4, plinth: PL, floors: 2, floorH: 4.2, bays: 5, paneW: 1.1, paneH: 2.2, sill: 1.0, lit: 0.85, seed: seed + 10, door: 2, doorW: 1.7, doorH: 3.0 }) }));
    const wingA = surface(wall({ w: 6.6, h: H2, plinth: PL, bands: [PL + 3.9], cornice: true, seed: seed + 11, panes: windowRows({ w: 6.6, plinth: PL, floors: 2, floorH: 3.9, bays: 4, paneW: 1.15, paneH: 2.05, sill: 0.95, lit: 0.8, seed: seed + 11 }) }));
    const wingB = surface(wall({ w: 6.6, h: H2, plinth: PL, bands: [PL + 3.9], cornice: true, seed: seed + 12, panes: windowRows({ w: 6.6, plinth: PL, floors: 2, floorH: 3.9, bays: 4, paneW: 1.15, paneH: 2.05, sill: 0.95, lit: 0.7, seed: seed + 12 }) }));
    const flankA = surface(wall({ w: 8.4, h: H2, plinth: PL, bands: [PL + 3.9], cornice: true, seed: seed + 13, panes: windowRows({ w: 8.4, plinth: PL, floors: 2, floorH: 3.9, bays: 4, paneW: 1.2, paneH: 2.05, sill: 0.95, lit: 0.65, seed: seed + 13 }) }));
    const flankB = surface(wall({ w: 8.4, h: H2, plinth: PL, bands: [PL + 3.9], cornice: true, seed: seed + 14, panes: windowRows({ w: 8.4, plinth: PL, floors: 2, floorH: 3.9, bays: 4, paneW: 1.2, paneH: 2.05, sill: 0.95, lit: 0.65, seed: seed + 14 }) }));
    const shaft = surface(wall({ w: 4.6, h: 4.4, plinth: 0, bands: [3.55], seed: seed + 15, panes: [{ cx: 2.3, bottom: 0.8, w: 0.95, h: 2.5, arch: true, lit: true, cols: 2, rows: 3 }] }));
    const bell = surface(belfry(3.8, 2.4, seed + 16));

    const plane = (w: number, h: number, mat: THREE.Material, x: number, y: number, z: number, yaw = 0) => {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
        p.position.set(x, y, z);
        p.rotation.y = yaw;
        group.add(p);
        return p;
    };
    const e = 0.012;
    plane(8.4, H1, centre, 0, H1 / 2, 1.4 + e);
    plane(6.6, H2, wingA, -7.5, H2 / 2, -0.6 + e);
    plane(6.6, H2, wingB, 7.5, H2 / 2, -0.6 + e);
    plane(8.4, H2, flankA, -10.8 - e, H2 / 2, -4.8, -Math.PI / 2);
    plane(8.4, H2, flankB, 10.8 + e, H2 / 2, -4.8, Math.PI / 2);
    plane(4.6, 4.4, shaft, TX, H1 + 2.2, TZ + 2.3 + e);
    plane(4.6, 4.4, shaft, TX - 2.3 - e, H1 + 2.2, TZ, -Math.PI / 2);
    plane(4.6, 4.4, shaft, TX + 2.3 + e, H1 + 2.2, TZ, Math.PI / 2);

    // Clock stage, belfry, spire.
    stones.push(box(5.0, 3.6, 5.0, TX, 15.8, TZ), box(5.45, 0.35, 5.45, TX, 13.95, TZ), box(5.5, 0.4, 5.5, TX, 17.8, TZ), box(3.8, 2.4, 3.8, TX, 19.2, TZ), box(4.4, 0.3, 4.4, TX, 20.55, TZ));
    plane(3.8, 2.4, bell, TX, 19.2, TZ + 1.9 + e);
    plane(3.8, 2.4, bell, TX, 19.2, TZ - 1.9 - e, Math.PI);
    plane(3.8, 2.4, bell, TX - 1.9 - e, 19.2, TZ, -Math.PI / 2);
    plane(3.8, 2.4, bell, TX + 1.9 + e, 19.2, TZ, Math.PI / 2);

    const copper = new THREE.MeshStandardMaterial({ color: 0x4f8f7e, roughness: 0.5, metalness: 0.35, flatShading: true });
    const spire = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(2.95, 0), new THREE.Vector2(2.35, 0.75), new THREE.Vector2(1.55, 1.85), new THREE.Vector2(0.8, 3.1), new THREE.Vector2(0.06, 4.6)], 4).rotateY(Math.PI / 4), copper);
    spire.position.set(TX, 20.7, TZ);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8), new THREE.MeshStandardMaterial({ color: 0xd8b25a, metalness: 0.8, roughness: 0.3 }));
    finial.position.set(TX, 25.4, TZ);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 1.6, 6), new THREE.MeshStandardMaterial({ color: 0xd8b25a, metalness: 0.8, roughness: 0.3 }));
    mast.position.set(TX, 26.1, TZ);
    group.add(spire, finial, mast);

    // Clocks on three faces.
    const dialTex = clockFace();
    const dial = new THREE.MeshStandardMaterial({ map: dialTex, emissiveMap: dialTex, emissive: 0xffc07a, emissiveIntensity: 0.85, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    const bronze = new THREE.MeshStandardMaterial({ color: 0x7a5a2c, metalness: 0.7, roughness: 0.4 });
    const handsMat = new THREE.MeshStandardMaterial({ color: 0x15110d, roughness: 0.5 });
    const faces = [
        { yaw: 0, x: TX, z: TZ + 2.5 },
        { yaw: -Math.PI / 2, x: TX - 2.5, z: TZ },
        { yaw: Math.PI / 2, x: TX + 2.5, z: TZ },
    ];
    const bezel = new THREE.InstancedMesh(new THREE.TorusGeometry(1.27, 0.09, 10, 48), bronze, faces.length);
    const hour = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.72, 0.04).translate(0, 0.3, 0), handsMat, faces.length);
    const minute = new THREE.InstancedMesh(new THREE.BoxGeometry(0.075, 1.05, 0.035).translate(0, 0.45, 0), handsMat, faces.length);
    const o = new THREE.Object3D();
    const CLOCK_Y = 15.8;
    for (const [i, f] of faces.entries()) {
        const d = new THREE.Mesh(new THREE.CircleGeometry(1.2, 56), dial);
        d.position.set(f.x + Math.sin(f.yaw) * 0.02, CLOCK_Y, f.z + Math.cos(f.yaw) * 0.02);
        d.rotation.y = f.yaw;
        group.add(d);
        const place = (mesh: THREE.InstancedMesh, lift: number, angle: number) => {
            o.position.set(f.x + Math.sin(f.yaw) * lift, CLOCK_Y, f.z + Math.cos(f.yaw) * lift);
            o.rotation.set(0, f.yaw, 0);
            o.rotateZ(-angle);
            o.updateMatrix();
            mesh.setMatrixAt(i, o.matrix);
        };
        place(bezel, 0.03, 0);
        place(hour, 0.06, (10 / 12 + 8 / 720) * Math.PI * 2);
        place(minute, 0.085, (8 / 60) * Math.PI * 2);
    }
    group.add(bezel, hour, minute);

    // Roofs: slate hips on the wings, a deck and parapet on the pavilion.
    for (const x of [-7.5, 7.5]) {
        const r = new THREE.Mesh(hip(6.6, 8.4, 2.5, 0.55), slate);
        r.position.set(x, H2, -4.8);
        r.castShadow = true;
        group.add(r);
    }
    const deck = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 10.2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x262a38, roughness: 0.9 }));
    deck.position.set(0, H1 + 0.04, -3.8);
    group.add(deck);
    stones.push(box(8.8, 0.45, 0.4, 0, H1 + 0.22, 1.4), box(8.8, 0.45, 0.4, 0, H1 + 0.22, -9), box(0.4, 0.45, 10.4, -4.2, H1 + 0.22, -3.8), box(0.4, 0.45, 10.4, 4.2, H1 + 0.22, -3.8));
    // Chimneys.
    bricks.push(box(0.9, 2.6, 0.9, -8.6, H2 + 2.2, -6.6), box(0.9, 2.6, 0.9, 8.6, H2 + 2.2, -6.6));
    stones.push(box(1.1, 0.18, 1.1, -8.6, H2 + 3.58, -6.6), box(1.1, 0.18, 1.1, 8.6, H2 + 3.58, -6.6));

    // Portico: landing, steps, four columns, entablature and pediment.
    stones.push(box(7.6, 0.3, 2.7, 0, 0.4, 2.75), box(5.6, 0.18, 0.7, 0, 0.28, 4.45), box(5.8, 0.1, 0.7, 0, 0.14, 5.1), box(7.9, 0.6, 3.0, 0, 4.5, 2.7));
    const ped = pediment(8.2, 0.95, 1.2, 4.2);
    ped.translate(0, 4.8, 0);
    stones.push(ped);
    const colX = [-3.2, -1.2, 1.2, 3.2];
    const columns = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.24, 0.29, 3.4, 18, 1).translate(0, 1.7, 0), stone, colX.length);
    const plinths = new THREE.InstancedMesh(new THREE.BoxGeometry(0.78, 0.22, 0.78).translate(0, 0.11, 0), stone, colX.length);
    const capitals = new THREE.InstancedMesh(new THREE.BoxGeometry(0.72, 0.22, 0.72).translate(0, 0.11, 0), stone, colX.length);
    colX.forEach((x, i) => {
        o.rotation.set(0, 0, 0);
        o.position.set(x, 0.55, 3.8);
        o.updateMatrix();
        columns.setMatrixAt(i, o.matrix);
        o.position.set(x, 0.55, 3.8);
        o.updateMatrix();
        plinths.setMatrixAt(i, o.matrix);
        o.position.set(x, 3.95, 3.8);
        o.updateMatrix();
        capitals.setMatrixAt(i, o.matrix);
    });
    columns.castShadow = true;
    group.add(columns, plinths, capitals);
    // Kerb along the forecourt and the street wall with its gate piers.
    stones.push(box(9.3, 0.14, 0.3, -6.35, 0.07, 6.35), box(9.3, 0.14, 0.3, 6.35, 0.07, 6.35), box(0.3, 0.14, 4.6, -1.85, 0.07, 8.7), box(0.3, 0.14, 4.6, 1.85, 0.07, 8.7));
    bricks.push(box(8.9, 0.75, 0.36, -6.45, 0.375, 10.6), box(8.9, 0.75, 0.36, 6.45, 0.375, 10.6), box(0.6, 1.7, 0.6, -2.15, 0.85, 10.6), box(0.6, 1.7, 0.6, 2.15, 0.85, 10.6), box(0.6, 1.4, 0.6, -10.7, 0.7, 10.6), box(0.6, 1.4, 0.6, 10.7, 0.7, 10.6));
    stones.push(box(9.2, 0.1, 0.5, -6.4, 0.8, 10.6), box(9.2, 0.1, 0.5, 6.4, 0.8, 10.6), box(0.78, 0.14, 0.78, -2.15, 1.77, 10.6), box(0.78, 0.14, 0.78, 2.15, 1.77, 10.6), box(0.78, 0.14, 0.78, -10.7, 1.47, 10.6), box(0.78, 0.14, 0.78, 10.7, 1.47, 10.6));

    const brickMesh = new THREE.Mesh(merge(bricks), brick);
    const stoneMesh = new THREE.Mesh(merge(stones), stone);
    brickMesh.castShadow = stoneMesh.castShadow = true;
    group.add(brickMesh, stoneMesh);

    // Flag.
    const px = 5.4;
    const pz = 6.6;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.07, 9, 8), new THREE.MeshStandardMaterial({ color: 0xcfd2dc, metalness: 0.6, roughness: 0.4 }));
    pole.position.set(px, 4.5, pz);
    const flagGeo = new THREE.PlaneGeometry(1.4, 0.88, 10, 4);
    const flagBase = flagGeo.attributes.position.array.slice() as Float32Array;
    const flag = new THREE.Mesh(flagGeo, new THREE.MeshStandardMaterial({ color: 0x2c4a9a, side: THREE.DoubleSide, roughness: 0.85, emissive: 0x0a1230 }));
    flag.position.set(px + 0.72, 8.3, pz);
    group.add(pole, flag);

    // Trees and foundation planting.
    const spots: TreeSpot[] = [
        { x: -9, z: 4.4, h: 8.6, r: 3 },
        { x: 9, z: 4.8, h: 9, r: 3.1 },
        { x: -9.3, z: -8.6, h: 10, r: 3.3 },
        { x: 9.4, z: -9, h: 9.4, r: 3.2 },
        { x: -4.4, z: -10.2, h: 8.2, r: 2.8 },
        { x: 3.4, z: -10.3, h: 8.8, r: 2.9 },
        { x: -8.4, z: 8.7, h: 6.8, r: 2.4 },
        { x: 8.6, z: 8.9, h: 7.2, r: 2.5 },
    ];
    const shrubs: { x: number; z: number; r: number }[] = [];
    for (const x of [-10, -8.6, -7.2, -5.8, 5.8, 7.2, 8.6, 10]) shrubs.push({ x, z: 0.2, r: 0.5 + rand() * 0.2 });
    for (const x of [-4, 4]) shrubs.push({ x, z: 1.9, r: 0.6 });
    group.add(...trees(rand, spots, shrubs, seed));

    // Lamps, their glow, and light spilling from the windows onto the forecourt.
    const lampAt = [-2.6, 2.6].flatMap((x) => [3.0, 5.8, 8.8].map((z) => ({ x, z }))).concat([{ x: -8.4, z: 2.2 }, { x: 8.4, z: 2.2 }]);
    group.add(...lampPosts(lampAt, 3.6));
    const lights = haze([...lampAt.map((p) => ({ at: new THREE.Vector3(p.x, 4.0, p.z), size: 4.2, colour: new THREE.Color(0xff9a50).multiplyScalar(0.8) })), { at: new THREE.Vector3(TX, CLOCK_Y, TZ + 2.6), size: 7, colour: new THREE.Color(0xffa860).multiplyScalar(0.45) }, { at: new THREE.Vector3(0, 2.4, 4.6), size: 7, colour: new THREE.Color(0xffb870).multiplyScalar(0.55) }], 0.5, true);
    group.add(lights);

    const pools: { x: number; z: number; w: number; d: number; k: number; warm: number }[] = lampAt.map((p) => ({ x: p.x, z: p.z, w: 6.4, d: 6.4, k: 0.55, warm: 1 }));
    for (const x of [-9.3, -7.5, -5.7, 5.7, 7.5, 9.3]) pools.push({ x, z: 1.8, w: 2.8, d: 3.4, k: 0.4, warm: 0.85 });
    pools.push({ x: 0, z: 3.4, w: 6, d: 4.4, k: 0.7, warm: 1 }, { x: -2.2, z: 2.4, w: 3, d: 2.6, k: 0.35, warm: 0.9 }, { x: 2.2, z: 2.4, w: 3, d: 2.6, k: 0.35, warm: 0.9 });
    const spill = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: pool(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), pools.length);
    const col = new THREE.Color();
    pools.forEach((p, i) => {
        o.position.set(p.x, 0.07, p.z);
        o.rotation.set(0, 0, 0);
        o.scale.set(p.w, 1, p.d);
        o.updateMatrix();
        spill.setMatrixAt(i, o.matrix);
        col.setRGB(1.0, 0.68 * p.warm, 0.34 * p.warm).multiplyScalar(p.k);
        spill.setColorAt(i, col);
    });
    group.add(spill);

    group.traverse((n) => {
        if (n instanceof THREE.Mesh || n instanceof THREE.InstancedMesh) n.receiveShadow = true;
    });

    const flagPos = flagGeo.attributes.position;
    return {
        group,
        update(t, still) {
            if (still) return;
            for (let i = 0; i < flagPos.count; i++) {
                const x = flagBase[i * 3];
                const k = (x + 0.7) / 1.4;
                flagPos.setZ(i, Math.sin(x * 3.2 - t * 2.4) * 0.12 * k + Math.sin(x * 5.1 - t * 3.3) * 0.03 * k);
                flagPos.setY(i, flagBase[i * 3 + 1] - Math.sin(x * 3.2 - t * 2.4) * 0.02 * k);
            }
            flagPos.needsUpdate = true;
        },
    };
}

/** A floodlit field, for the block beside the school. */
export function field() {
    const group = new THREE.Group();
    const tex = canvasTexture(512, 512, (g, w) => {
        g.fillStyle = "#1d4030";
        g.fillRect(0, 0, w, w);
        for (let i = 0; i < 8; i++) {
            g.fillStyle = i % 2 ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.06)";
            g.fillRect(0, (i * w) / 8, w, w / 8);
        }
        g.strokeStyle = "rgba(255,255,255,0.7)";
        g.lineWidth = 5;
        g.strokeRect(40, 70, w - 80, w - 140);
        g.beginPath();
        g.moveTo(40, w / 2);
        g.lineTo(w - 40, w / 2);
        g.stroke();
        g.beginPath();
        g.arc(w / 2, w / 2, 60, 0, Math.PI * 2);
        g.stroke();
    });
    const turf = new THREE.Mesh(new THREE.PlaneGeometry(20, 20).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: tex, emissive: 0x6a8a70, emissiveMap: tex, emissiveIntensity: 0.35 }));
    turf.position.y = 0.04;
    group.add(turf);
    const posts = [-9.5, 9.5].flatMap((x) => [-9.5, 9.5].map((z) => ({ x, z })));
    const iron = new THREE.MeshStandardMaterial({ color: 0x1b1d26, roughness: 0.5, metalness: 0.6 });
    const masts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.18, 11, 8).translate(0, 5.5, 0), iron, posts.length);
    const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 0.22, 0.2).translate(0, 11.2, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff0d0).multiplyScalar(1.4) }), posts.length);
    const m = new THREE.Object3D();
    posts.forEach((p, i) => {
        m.position.set(p.x, 0, p.z);
        m.updateMatrix();
        masts.setMatrixAt(i, m.matrix);
        heads.setMatrixAt(i, m.matrix);
    });
    group.add(masts, heads, haze(posts.map((p) => ({ at: new THREE.Vector3(p.x, 11.2, p.z), size: 9, colour: new THREE.Color(0xffe6b8).multiplyScalar(0.8) })), 0.5, true));
    return group;
}

/** A small park of mature trees on a lawn, with a gravel path and lamps, across from the school. */
export function park(seed: number) {
    const rand = random(seed);
    const group = new THREE.Group();
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(22, 22).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: grass(seed + 7), roughness: 1 }));
    lawn.position.y = 0.03;
    const path = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 22).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: pavers(seed + 2, [0.6, 5.5]), roughness: 0.95 }));
    path.position.set(0, 0.045, 0);
    group.add(lawn, path);
    const spots: TreeSpot[] = [];
    for (const [x, z] of [[-6.5, -6], [-7, 2], [-5.4, 8], [6.8, -7.5], [7.2, 0.5], [5.6, 7.4], [-8.6, -9.2], [9, -9.6], [-2.6, -9.4], [3.4, 9.6]]) {
        const h = 6.5 + rand() * 3.5;
        spots.push({ x, z, h, r: h * 0.34 });
    }
    group.add(...trees(rand, spots, [], seed + 4));
    const posts = [-2.2, 2.2].flatMap((x) => [-7, 0, 7].map((z) => ({ x, z })));
    group.add(...lampPosts(posts, 3.4));
    group.add(haze(posts.map((p) => ({ at: new THREE.Vector3(p.x, 3.8, p.z), size: 4.2, colour: new THREE.Color(0xff9a50).multiplyScalar(0.8) })), 0.5, true));
    return group;
}
