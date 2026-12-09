import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { canvasTexture } from "../kit";

/** Collects boxes, cylinders and other primitives into one merged, vertex-coloured geometry. */
export class Parts {
    private geos: THREE.BufferGeometry[] = [];
    private matrix = new THREE.Matrix4();
    private quat = new THREE.Quaternion();
    private euler = new THREE.Euler();
    private pos = new THREE.Vector3();
    private scl = new THREE.Vector3(1, 1, 1);
    private col = new THREE.Color();

    add(g: THREE.BufferGeometry, colour: number, at: [number, number, number], rot: [number, number, number] = [0, 0, 0], scale: [number, number, number] = [1, 1, 1]) {
        this.euler.set(rot[0], rot[1], rot[2]);
        this.quat.setFromEuler(this.euler);
        this.pos.set(...at);
        this.scl.set(...scale);
        this.matrix.compose(this.pos, this.quat, this.scl);
        g.applyMatrix4(this.matrix);
        for (const name of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(name)) g.deleteAttribute(name);
        const n = g.attributes.position.count;
        const colours = new Float32Array(n * 3);
        this.col.set(colour);
        for (let i = 0; i < n; i++) this.col.toArray(colours, i * 3);
        g.setAttribute("color", new THREE.BufferAttribute(colours, 3));
        this.geos.push(g);
        return this;
    }

    box(w: number, h: number, d: number, colour: number, at: [number, number, number], rot?: [number, number, number]) {
        return this.add(new THREE.BoxGeometry(w, h, d), colour, at, rot);
    }

    cyl(r: number, length: number, colour: number, at: [number, number, number], axis: "x" | "y" | "z" = "y", segments = 14, r2 = r) {
        const g = new THREE.CylinderGeometry(r, r2, length, segments);
        if (axis === "x") g.rotateZ(Math.PI / 2);
        if (axis === "z") g.rotateX(Math.PI / 2);
        return this.add(g, colour, at);
    }

    /** A thin cylinder from one point to another, for trusses and braces. */
    strut(a: THREE.Vector3, b: THREE.Vector3, r: number, colour: number, segments = 6) {
        const d = new THREE.Vector3().subVectors(b, a);
        const len = d.length();
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(len));
        const e = new THREE.Euler().setFromQuaternion(q);
        return this.add(new THREE.CylinderGeometry(r, r, len, segments, 1, true), colour, [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2], [e.x, e.y, e.z]);
    }

    build() {
        const merged = mergeGeometries(this.geos, false)!;
        for (const g of this.geos) g.dispose();
        this.geos = [];
        return merged;
    }
}

/** Soft radial glow, white in the middle to nothing at the edge. */
export function glowTexture(size = 128, falloff = 1.6) {
    return canvasTexture(size, size, (g, w, h) => {
        const img = g.createImageData(w, h);
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const d = Math.hypot((x + 0.5) / w - 0.5, (y + 0.5) / h - 0.5) * 2;
                const a = Math.pow(Math.max(0, 1 - d), falloff);
                const i = (y * w + x) * 4;
                img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
                img.data[i + 3] = Math.round(a * 255);
            }
        }
        g.putImageData(img, 0, 0);
    });
}

export const BUMPER = { red: "#b81f2d", blue: "#1f48b0" } as const;
export type Alliance = keyof typeof BUMPER;

/** A bumper cover: fabric weave in the alliance colour with the team number in white. */
export function bumperTexture(alliance: Alliance, number: string) {
    const tex = canvasTexture(512, 128, (g, w, h) => {
        const grad = g.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, BUMPER[alliance]);
        grad.addColorStop(1, alliance === "red" ? "#8e1722" : "#173988");
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
        g.globalAlpha = 0.1;
        g.fillStyle = "#000";
        for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1);
        for (let x = 0; x < w; x += 3) g.fillRect(x, 0, 1, h);
        g.globalAlpha = 1;
        g.font = "800 82px 'Helvetica Neue', Arial, sans-serif";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.lineWidth = 7;
        g.strokeStyle = "rgba(0,0,0,0.35)";
        g.strokeText(number, w / 2, h / 2 + 5);
        g.fillStyle = "#fff";
        g.fillText(number, w / 2, h / 2 + 5);
    });
    return tex;
}

const SILVER = 0xd0d4da;
const DARK = 0x23262c;
const BLACK = 0x15171a;
const LIME = 0xa6e34a;

/** Stage tubes with T-slot grooves; `x` is the half spacing, `z` the depth of the stage. */
function stage(p: Parts, x: number, z: number, w: number, base: number, height: number, slots: boolean) {
    for (const s of [-1, 1]) {
        p.box(w, height, w * 0.9, SILVER, [s * x, base + height / 2, z]);
        if (slots) for (let y = base + 0.07; y < base + height - 0.04; y += 0.09) p.box(w * 0.5, 0.045, w * 0.9 + 0.004, DARK, [s * x, y, z]);
    }
}

let shared: ReturnType<typeof makeKit> | null = null;

function makeKit() {
    const chassisMetal = new Parts();
    const chassisMatte = new Parts();
    // Perimeter rails and cross rails of the frame.
    for (const s of [-1, 1]) {
        chassisMetal.box(0.72, 0.05, 0.05, SILVER, [0, 0.1, s * 0.335]);
        chassisMetal.box(0.05, 0.05, 0.62, SILVER, [s * 0.335, 0.1, 0]);
        chassisMetal.box(0.045, 0.045, 0.62, SILVER, [s * 0.19, 0.1, 0]);
    }
    chassisMetal.box(0.64, 0.012, 0.64, DARK, [0, 0.07, 0]);
    chassisMetal.box(0.34, 0.04, 0.045, SILVER, [0, 0.1, 0.12]);
    chassisMetal.box(0.34, 0.04, 0.045, SILVER, [0, 0.1, -0.12]);
    // Swerve modules, one per corner: housing, steering pulley, wheel, hub.
    for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
            const x = sx * 0.29;
            const z = sz * 0.29;
            chassisMetal.box(0.11, 0.1, 0.11, DARK, [x, 0.08, z]);
            chassisMetal.box(0.12, 0.012, 0.12, SILVER, [x, 0.135, z]);
            chassisMetal.cyl(0.032, 0.05, 0xf0a828, [x - sx * 0.01, 0.145, z], "y", 12);
            chassisMetal.cyl(0.03, 0.05, SILVER, [sx * 0.345, 0.05, z], "x", 12);
            chassisMatte.cyl(0.05, 0.034, BLACK, [sx * 0.328, 0.05, z], "x", 20);
        }
    }
    // Electronics deck: battery, PDH, controller, radio, wiring.
    chassisMatte.box(0.18, 0.085, 0.13, 0x1a1c20, [0, 0.145, 0.12]);
    chassisMatte.box(0.185, 0.012, 0.135, 0xe8c020, [0, 0.19, 0.12]);
    chassisMatte.box(0.22, 0.012, 0.15, 0x2f5a46, [0.14, 0.12, -0.02]);
    chassisMatte.box(0.12, 0.03, 0.09, 0x4a4f58, [-0.16, 0.125, 0.0]);
    chassisMatte.box(0.09, 0.025, 0.06, 0xd8d8d2, [-0.17, 0.125, 0.18]);
    chassisMatte.box(0.14, 0.02, 0.05, 0xd13b30, [0.1, 0.13, 0.2]);
    chassisMatte.cyl(0.006, 0.18, 0xe8c020, [0.2, 0.2, 0.1], "y", 6);
    // Anti-tip outriggers: two skinny arms with caster wheels behind the bumper.
    for (const s of [-1, 1]) {
        chassisMetal.box(0.03, 0.03, 0.22, SILVER, [s * 0.22, 0.11, -0.4]);
        chassisMetal.box(0.03, 0.1, 0.03, SILVER, [s * 0.22, 0.07, -0.5]);
        chassisMatte.cyl(0.028, 0.02, BLACK, [s * 0.22, 0.03, -0.5], "x", 14);
    }
    // Camera mast at the front-left corner.
    chassisMetal.box(0.02, 0.4, 0.02, SILVER, [-0.28, 0.33, 0.28]);
    chassisMatte.box(0.07, 0.04, 0.05, BLACK, [-0.28, 0.54, 0.29]);
    chassisMatte.cyl(0.013, 0.01, 0x3a6fd8, [-0.28, 0.54, 0.32], "z", 10);
    // Elevator motors and gearbox on stage one.
    chassisMatte.cyl(0.034, 0.12, 0x2a2c33, [-0.11, 0.2, -0.3], "z", 14);
    chassisMatte.cyl(0.034, 0.12, 0x2a2c33, [0.11, 0.2, -0.3], "z", 14);
    chassisMetal.box(0.34, 0.09, 0.04, DARK, [0, 0.2, -0.24]);
    // Stage one: the tubes, top and bottom crossmembers, gussets.
    stage(chassisMetal, 0.15, -0.2, 0.058, 0.1, 0.78, true);
    chassisMetal.box(0.35, 0.03, 0.07, SILVER, [0, 0.13, -0.2]);
    chassisMetal.box(0.35, 0.03, 0.07, SILVER, [0, 0.87, -0.2]);
    for (const s of [-1, 1]) chassisMetal.box(0.03, 0.2, 0.03, SILVER, [s * 0.15, 0.2, -0.3], [0.7, 0, 0]);
    chassisMetal.cyl(0.03, 0.03, DARK, [0, 0.89, -0.2], "x", 14);

    const stage2 = new Parts();
    stage(stage2, 0.115, -0.15, 0.05, 0.1, 0.78, true);
    stage2.box(0.28, 0.025, 0.05, SILVER, [0, 0.87, -0.15]);
    stage2.box(0.28, 0.025, 0.05, SILVER, [0, 0.14, -0.15]);
    stage2.cyl(0.028, 0.03, DARK, [0, 0.9, -0.15], "x", 14);

    const stage3 = new Parts();
    stage(stage3, 0.085, -0.105, 0.044, 0.1, 0.78, true);
    stage3.box(0.22, 0.025, 0.05, SILVER, [0, 0.87, -0.105]);
    stage3.box(0.22, 0.025, 0.05, SILVER, [0, 0.14, -0.105]);
    stage3.cyl(0.026, 0.03, DARK, [0, 0.9, -0.105], "x", 14);

    // The carriage rides stage three; its origin is the intake's centre.
    const carriage = new Parts();
    carriage.box(0.27, 0.2, 0.022, DARK, [0, 0, -0.05]);
    carriage.box(0.27, 0.025, 0.1, SILVER, [0, -0.1, -0.02]);
    for (const s of [-1, 1]) {
        carriage.box(0.022, 0.12, 0.3, SILVER, [s * 0.125, -0.04, 0.1]);
        carriage.box(0.02, 0.04, 0.05, DARK, [s * 0.125, 0.07, -0.04]);
    }
    for (const z of [0.035, 0.2]) {
        carriage.cyl(0.02, 0.24, DARK, [0, -0.045, z], "x", 12);
        for (const s of [-1, -0.5, 0, 0.5, 1]) carriage.cyl(0.036, 0.02, LIME, [s * 0.095, -0.045, z], "x", 16);
    }
    carriage.box(0.2, 0.03, 0.05, SILVER, [0, 0.07, -0.03]);

    // The cable chain: a ribbed black strip with a thin bundle of wire, one unit tall.
    const chain = new Parts();
    chain.box(0.04, 1, 0.014, 0x1a1c20, [0, 0.5, 0]);
    chain.box(0.012, 1, 0.012, 0x3b7ad8, [0.012, 0.5, 0.012]);
    chain.box(0.012, 1, 0.012, 0xe8c020, [-0.012, 0.5, 0.012]);

    // The bumper ring: four covers with rounded corners, texture on the outside.
    const bumper = new Parts();
    bumper.box(0.8, 0.127, 0.075, 0xffffff, [0, 0.165, 0.405]);
    bumper.box(0.8, 0.127, 0.075, 0xffffff, [0, 0.165, -0.405], [0, Math.PI, 0]);
    bumper.box(0.075, 0.127, 0.8, 0xffffff, [0.405, 0.165, 0], [0, Math.PI / 2, 0]);
    bumper.box(0.075, 0.127, 0.8, 0xffffff, [-0.405, 0.165, 0], [0, -Math.PI / 2, 0]);

    const metal = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.85, roughness: 0.34 });
    const matte = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.15, roughness: 0.62 });
    const pieceMat = new THREE.MeshStandardMaterial({ color: 0xffb62b, emissive: 0xff7a00, emissiveIntensity: 0.55, roughness: 0.55 });
    const pieceGeo = new THREE.TorusGeometry(0.115, 0.027, 10, 28).rotateX(Math.PI / 2);
    return {
        chassisMetal: chassisMetal.build(),
        chassisMatte: chassisMatte.build(),
        stage2: stage2.build(),
        stage3: stage3.build(),
        carriage: carriage.build(),
        chain: chain.build(),
        bumper: bumper.build(),
        metal,
        matte,
        pieceMat,
        pieceGeo,
        glowTex: glowTexture(128, 1.3),
    };
}

export const robotKit = () => (shared ??= makeKit());

/** Heights of the carriage over the elevator's travel: where it sits at extension 0 and the metres it gains. */
export const CARRIAGE = { low: 0.3, travel: 1.45 };

export interface RobotRig {
    root: THREE.Group;
    piece: THREE.Mesh;
    carriage: THREE.Group;
    /** Extension 0..1: stages slide up and the carriage follows. */
    extend(e: number): void;
}

/** A swerve-drive robot with a three-stage aluminium elevator, bumpers and a number, facing +z. */
export function buildRobot(alliance: Alliance, number: string, glowColour: number): RobotRig {
    const kit = robotKit();
    const root = new THREE.Group();
    const cast = <T extends THREE.Mesh>(m: T) => {
        m.castShadow = m.receiveShadow = true;
        return m;
    };
    root.add(cast(new THREE.Mesh(kit.chassisMetal, kit.metal)), cast(new THREE.Mesh(kit.chassisMatte, kit.matte)));
    root.add(cast(new THREE.Mesh(kit.bumper, new THREE.MeshStandardMaterial({ map: bumperTexture(alliance, number), roughness: 0.92 }))));
    const s2 = cast(new THREE.Mesh(kit.stage2, kit.metal));
    const s3 = cast(new THREE.Mesh(kit.stage3, kit.metal));
    const carriage = new THREE.Group();
    carriage.add(cast(new THREE.Mesh(kit.carriage, kit.metal)));
    const piece = new THREE.Mesh(kit.pieceGeo, kit.pieceMat);
    piece.position.set(0, -0.02, 0.12);
    piece.castShadow = true;
    carriage.add(piece);
    carriage.position.set(0, CARRIAGE.low, -0.04);
    const chain = new THREE.Mesh(kit.chain, kit.matte);
    chain.position.set(0.215, 0.14, -0.2);
    root.add(s2, s3, carriage, chain);
    const glow = new THREE.Mesh(
        new THREE.PlaneGeometry(2.2, 2.2).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map: kit.glowTex, color: glowColour, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    );
    glow.position.y = 0.014;
    root.add(glow);
    return {
        root,
        piece,
        carriage,
        extend(e) {
            s2.position.y = e * 0.62;
            s3.position.y = e * 1.24;
            const y = CARRIAGE.low + e * CARRIAGE.travel;
            carriage.position.y = y;
            chain.scale.y = Math.max(0.06, y - 0.06);
        },
    };
}

/** A ring of game pieces for floors and shelves. */
export const pieceMesh = (count: number) => new THREE.InstancedMesh(robotKit().pieceGeo, robotKit().pieceMat, count);

