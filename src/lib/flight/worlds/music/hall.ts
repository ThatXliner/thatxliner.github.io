import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries as mergeRaw } from "three/addons/utils/BufferGeometryUtils.js";
import { canvasTexture, random } from "../kit";
import { lightShaft } from "./shared";

/**
 * The concert hall the piano stands in, at the same 50x scale as the piano. The stage floor is at
 * `stageY`, the audience sits to +x in curved, raked rows facing the stage, with two balconies,
 * side boxes, a gilded proscenium, a back wall, a ceiling and dimmed house lights. Everything is
 * built once; nothing here moves.
 */
export const HALL_X = -10;
export const HALL_Z = -65;
const WALL_R = 770;
const PROSCENIUM_X = 135;
const CEILING_Y = 300;

export interface HallOptions {
    stageY: number;
    mobile: boolean;
    /** Where the stage lamps point. */
    beamTarget: THREE.Vector3;
}

/** Merge geometries of mixed kinds: all non-indexed, with position, normal and uv only. */
function mergeGeometries(list: THREE.BufferGeometry[], _groups = false) {
    return mergeRaw(
        list.map((g) => {
            const n = g.index ? g.toNonIndexed() : g.clone();
            for (const k of Object.keys(n.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") n.deleteAttribute(k);
            if (!n.attributes.uv) n.setAttribute("uv", new THREE.BufferAttribute(new Float32Array((n.attributes.position.count) * 2), 2));
            return n;
        }),
        false,
    )!;
}

/** An annular sector (an arc-shaped block), centred on the hall's focus, standing from y0 to y1. */
function sector(r0: number, r1: number, span: number, y0: number, y1: number, steps: number) {
    const s = new THREE.Shape();
    for (let i = 0; i <= steps; i++) {
        const a = -span + (2 * span * i) / steps;
        if (i === 0) s.moveTo(r1 * Math.cos(a), r1 * Math.sin(a));
        else s.lineTo(r1 * Math.cos(a), r1 * Math.sin(a));
    }
    for (let i = steps; i >= 0; i--) {
        const a = -span + (2 * span * i) / steps;
        s.lineTo(r0 * Math.cos(a), r0 * Math.sin(a));
    }
    const g = new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false, curveSegments: 1 });
    g.rotateX(-Math.PI / 2).translate(HALL_X, y0, HALL_Z);
    return g;
}

/** A curved wall at radius r, open top and bottom, spanning ±span about the hall's axis. */
function curvedWall(r: number, y0: number, y1: number, span: number, segs: number) {
    const g = new THREE.CylinderGeometry(r, r, y1 - y0, segs, 1, true, Math.PI / 2 - span, 2 * span);
    g.translate(HALL_X, (y0 + y1) / 2, HALL_Z);
    return g;
}

/** How far round a curve of radius r can run before it meets the proscenium wall. */
const spanAt = (r: number, cap = 1.37) => Math.min(cap, Math.acos(Math.min(1, (PROSCENIUM_X + 30 - HALL_X) / r)));

/** A curtain: a vertical sheet with soft folds, facing +x. */
function curtain(width: number, height: number, folds: number, depth: number, segsX: number) {
    const g = new THREE.PlaneGeometry(width, height, segsX, 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
        const u = p.getX(i) / width;
        const sag = (p.getY(i) / height + 0.5) * 0.35;
        p.setZ(i, Math.sin(u * folds * Math.PI * 2) * depth * (0.65 + sag) + Math.sin(u * folds * 5.3) * depth * 0.18);
    }
    g.computeVertexNormals();
    g.rotateY(Math.PI / 2);
    return g;
}

/** A soft round glow drawn once, for lamps. */
function glowPoints(positions: THREE.Vector3[], size: number, colour: number, opacity: number) {
    const pos = new Float32Array(positions.length * 3);
    positions.forEach((v, i) => v.toArray(pos, i * 3));
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const map = canvasTexture(64, 64, (c, w, h) => {
        const grad = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        grad.addColorStop(0, "rgba(255,255,255,1)");
        grad.addColorStop(0.25, "rgba(255,255,255,0.35)");
        grad.addColorStop(1, "rgba(255,255,255,0)");
        c.fillStyle = grad;
        c.fillRect(0, 0, w, h);
    });
    const m = new THREE.PointsMaterial({ map, size, color: colour, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, fog: false });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    return pts;
}

const panelTexture = (seed: number) =>
    canvasTexture(
        256,
        512,
        (g, w, h) => {
            const rand = random(seed);
            g.fillStyle = "#3b0f15";
            g.fillRect(0, 0, w, h);
            for (let i = 0; i < 700; i++) {
                g.fillStyle = `rgba(${rand() > 0.5 ? "255,160,120" : "0,0,0"},${0.02 + rand() * 0.05})`;
                g.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 3 + rand() * 14);
            }
            g.strokeStyle = "rgba(232,184,92,0.85)";
            g.lineWidth = 3;
            g.strokeRect(18, 22, w - 36, h - 44);
            g.strokeStyle = "rgba(232,184,92,0.4)";
            g.lineWidth = 1.5;
            g.strokeRect(34, 38, w - 68, h - 76);
            g.fillStyle = "rgba(0,0,0,0.25)";
            g.fillRect(40, 44, w - 80, h - 88);
        },
        { repeat: [34, 2] },
    );

const gildTexture = () =>
    canvasTexture(
        256,
        64,
        (g, w, h) => {
            g.fillStyle = "#c18d33";
            g.fillRect(0, 0, w, h);
            const grad = g.createLinearGradient(0, 0, 0, h);
            grad.addColorStop(0, "rgba(255,230,160,0.55)");
            grad.addColorStop(0.5, "rgba(80,40,0,0.15)");
            grad.addColorStop(1, "rgba(255,230,160,0.4)");
            g.fillStyle = grad;
            g.fillRect(0, 0, w, h);
            g.strokeStyle = "rgba(90,50,5,0.7)";
            g.lineWidth = 2;
            for (const cx of [32, 160]) {
                g.beginPath();
                g.ellipse(cx, h / 2, 22, 20, 0, 0, Math.PI * 2);
                g.stroke();
                g.beginPath();
                g.ellipse(cx, h / 2, 12, 11, 0, 0, Math.PI * 2);
                g.stroke();
            }
            g.beginPath();
            g.moveTo(0, 8);
            g.lineTo(w, 8);
            g.moveTo(0, h - 8);
            g.lineTo(w, h - 8);
            g.stroke();
            for (let x = 4; x < w; x += 10) g.fillRect(x, 2, 4, 4);
        },
        { repeat: [48, 1] },
    );

const plankTexture = () =>
    canvasTexture(
        512,
        512,
        (g, w, h) => {
            const rand = random(41);
            g.fillStyle = "#6a3d1d";
            g.fillRect(0, 0, w, h);
            for (let x = 0; x < w; x += 64) {
                g.fillStyle = `rgba(${rand() > 0.5 ? "255,190,120" : "20,5,0"},${0.06 + rand() * 0.1})`;
                g.fillRect(x, 0, 64, h);
                g.fillStyle = "rgba(10,3,0,0.55)";
                g.fillRect(x, 0, 2, h);
                for (let i = 0; i < 40; i++) {
                    g.strokeStyle = `rgba(30,10,0,${0.05 + rand() * 0.1})`;
                    g.beginPath();
                    const gx = x + 4 + rand() * 56;
                    g.moveTo(gx, 0);
                    g.lineTo(gx + (rand() - 0.5) * 6, h);
                    g.stroke();
                }
            }
        },
        { repeat: [14, 12] },
    );

export function buildHall(scene: THREE.Scene, opts: HallOptions) {
    const { stageY, mobile } = opts;
    const rand = random(29);
    const dummy = new THREE.Object3D();
    const segs = mobile ? 40 : 90;

    const gold = new THREE.MeshStandardMaterial({ color: 0xe0ad4a, metalness: 0.85, roughness: 0.36, envMapIntensity: 1.5, emissive: 0x4a2a08, emissiveIntensity: 0.55 });
    const goldPanel = new THREE.MeshStandardMaterial({ map: gildTexture(), metalness: 0.7, roughness: 0.4, envMapIntensity: 1.2, emissive: 0x4a2a08, emissiveIntensity: 0.5, side: THREE.DoubleSide });
    const carpet = new THREE.MeshStandardMaterial({ color: 0x3a0b13, roughness: 1 });
    const plaster = new THREE.MeshStandardMaterial({ color: 0x24100c, roughness: 0.95, side: THREE.DoubleSide });

    // Stage: polished boards, running out to an apron in front of the proscenium.
    const stage = new THREE.Mesh(new THREE.BoxGeometry(520, 6, 560), new THREE.MeshStandardMaterial({ map: plankTexture(), roughness: 0.32, metalness: 0.1, envMapIntensity: 0.8 }));
    stage.position.set(-90, stageY - 3, HALL_Z);
    stage.receiveShadow = true;
    scene.add(stage);
    const stageFront = new THREE.Mesh(new THREE.BoxGeometry(4, 34, 560), gold);
    stageFront.position.set(168, stageY - 12, HALL_Z);
    scene.add(stageFront);

    // The floor of the hall, below the stage, and the raked main floor in curved tiers.
    const pitY = stageY - 22;
    const hallFloor = new THREE.Mesh(new THREE.CircleGeometry(WALL_R, 64).rotateX(-Math.PI / 2), carpet);
    hallFloor.position.set(HALL_X, pitY, HALL_Z);
    scene.add(hallFloor);

    interface Row {
        r: number;
        y: number;
        span: number;
    }
    const rows: Row[] = [];
    const blocks: THREE.BufferGeometry[] = [];
    const steps = mobile ? 24 : 56;

    const MAIN_ROWS = 14;
    for (let i = 0; i < MAIN_ROWS; i++) {
        const r = 270 + i * 27;
        const y = stageY - 10 + i * 3.4;
        const span = 0.73;
        blocks.push(sector(r - 13, r + 13, span + 0.015, pitY, y, steps));
        rows.push({ r, y, span });
    }
    blocks.push(sector(270 + (MAIN_ROWS - 1) * 27 + 13, WALL_R, spanAt(630), pitY, stageY - 10 + (MAIN_ROWS - 1) * 3.4, steps));

    // Two balconies overhanging the back of the stalls, each with a gilded front.
    const balconies = [
        { y: 64, rf: 575, rows: 4 },
        { y: 124, rf: 608, rows: 3 },
    ];
    const parapetWalls: THREE.BufferGeometry[] = [];
    const rosettes: { r: number; a: number; y: number }[] = [];
    const dividers: { r: number; a: number; y: number }[] = [];
    for (const b of balconies) {
        const span = spanAt(b.rf - 13, 1.3);
        blocks.push(sector(b.rf - 13, WALL_R, span, b.y - 10, b.y, steps));
        for (let k = 0; k < b.rows; k++) {
            const r = b.rf + 22 + k * 24;
            const y = b.y + (k + 1) * 3.8;
            const sp = spanAt(r - 13, 1.3);
            blocks.push(sector(r - 13, r + 13, sp, b.y, y, steps));
            rows.push({ r, y, span: sp - 0.02 });
        }
        const lastR = b.rf + 22 + (b.rows - 1) * 24;
        blocks.push(sector(lastR + 13, WALL_R, spanAt(lastR + 13, 1.3), b.y, b.y + b.rows * 3.8, steps));
        parapetWalls.push(curvedWall(b.rf - 19, b.y - 10, b.y + 9, span, segs));
        // A velvet cap along the top of the front, and a gold fillet under it.
        blocks.push(sector(b.rf - 23, b.rf - 14, span, b.y + 9, b.y + 12.5, steps));
        const n = Math.floor((2 * span * (b.rf - 13)) / 15);
        for (let i = 0; i <= n; i++) rosettes.push({ r: b.rf - 20.5, a: -span + (2 * span * i) / n, y: b.y - 1 });
        for (let a = 0.8; a < span - 0.03; a += 0.075) {
            dividers.push({ r: b.rf + 8, a, y: b.y + 8 });
            dividers.push({ r: b.rf + 8, a: -a, y: b.y + 8 });
        }
    }
    const terraces = new THREE.Mesh(mergeGeometries(blocks, false), carpet);
    scene.add(terraces);
    const parapets = new THREE.Mesh(mergeGeometries(parapetWalls, false), goldPanel);
    scene.add(parapets);
    // Velvet caps are the thin blocks above; re-colour by drawing them again in velvet at the same place.
    const rosetteMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(3, 10, 6).scale(1, 1, 0.45), gold, rosettes.length);
    rosettes.forEach((o, i) => {
        dummy.position.set(HALL_X + o.r * Math.cos(o.a), o.y, HALL_Z - o.r * Math.sin(o.a));
        dummy.rotation.set(0, o.a, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        rosetteMesh.setMatrixAt(i, dummy.matrix);
    });
    scene.add(rosetteMesh);
    const dividerMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(46, 15, 2.2), new THREE.MeshStandardMaterial({ color: 0x5a2a12, metalness: 0.5, roughness: 0.45, emissive: 0x2a1204, emissiveIntensity: 0.5 }), dividers.length);
    dividers.forEach((o, i) => {
        dummy.position.set(HALL_X + o.r * Math.cos(o.a), o.y, HALL_Z - o.r * Math.sin(o.a));
        dummy.rotation.set(0, o.a - Math.PI / 2 + Math.PI / 2, 0);
        dummy.updateMatrix();
        dividerMesh.setMatrixAt(i, dummy.matrix);
    });
    scene.add(dividerMesh);

    // Seats: red velvet, curved rows, aisles every so often.
    const cushionG = new RoundedBoxGeometry(12, 4, 14.2, 1, 1.4).translate(-0.5, 2.4, 0);
    const backG = new RoundedBoxGeometry(3.2, 15, 14.2, 1, 1.4).rotateZ(-0.1).translate(6, 11.4, 0);
    const armG = new THREE.BoxGeometry(12, 1.6, 1.6);
    const armL = armG.clone().translate(-0.4, 8, 7.8);
    const armR = armG.clone().translate(-0.4, 8, -7.8);
    const seatG = mergeGeometries([cushionG, backG, armL, armR], false);
    const seatMat = new THREE.MeshPhysicalMaterial({ color: 0x560a19, roughness: 0.95, sheen: 0.6, sheenColor: new THREE.Color(0xd04a5a), sheenRoughness: 0.5 });
    const seatPlaces: { x: number; z: number; y: number; a: number }[] = [];
    const aisle = 0.3;
    for (const row of rows) {
        const spacing = 17.5;
        const n = Math.floor((2 * row.span * row.r) / spacing);
        for (let i = 0; i < n; i++) {
            const a = -row.span + ((i + 0.5) * 2 * row.span) / n;
            if (Math.abs(Math.abs(a) - aisle) * row.r < 11) continue;
            seatPlaces.push({ x: HALL_X + row.r * Math.cos(a), z: HALL_Z - row.r * Math.sin(a), y: row.y, a });
        }
    }
    const seats = new THREE.InstancedMesh(seatG, seatMat, seatPlaces.length);
    const tint = new THREE.Color();
    seatPlaces.forEach((s, i) => {
        dummy.position.set(s.x, s.y, s.z);
        dummy.rotation.set(0, s.a, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        seats.setMatrixAt(i, dummy.matrix);
        seats.setColorAt(i, tint.setScalar(0.8 + rand() * 0.4));
    });
    scene.add(seats);

    // A few people in the dark, as silhouettes against the seats.
    const headG = new THREE.SphereGeometry(4.2, 10, 8).translate(2.2, 28.5, 0);
    const bodyG = new RoundedBoxGeometry(5.5, 17, 11, 1, 2.4).translate(3.6, 14.5, 0);
    const personG = mergeGeometries([headG, bodyG], false);
    const people = seatPlaces.filter(() => rand() < 0.24);
    const audience = new THREE.InstancedMesh(personG, new THREE.MeshStandardMaterial({ color: 0x050203, roughness: 0.9 }), people.length);
    people.forEach((s, i) => {
        dummy.position.set(s.x, s.y + 2, s.z);
        dummy.rotation.set(0, s.a + (rand() - 0.5) * 0.35, (rand() - 0.5) * 0.06);
        const k = 0.92 + rand() * 0.18;
        dummy.scale.set(k, k, 0.85 + rand() * 0.2);
        dummy.updateMatrix();
        audience.setMatrixAt(i, dummy.matrix);
    });
    scene.add(audience);

    // The back wall: panelled, with sconces.
    const wallMat = new THREE.MeshStandardMaterial({ map: panelTexture(7), roughness: 0.9, side: THREE.DoubleSide, emissive: 0x1a0508, emissiveIntensity: 0.6 });
    const wall = new THREE.Mesh(curvedWall(WALL_R, pitY, CEILING_Y, spanAt(WALL_R, 1.5), segs), wallMat);
    scene.add(wall);
    const ceiling = new THREE.Mesh(new THREE.CircleGeometry(WALL_R + 40, 48).rotateX(Math.PI / 2), plaster);
    ceiling.position.set(HALL_X, CEILING_Y, HALL_Z);
    scene.add(ceiling);
    // The cove light running round the ceiling, and its coffer rings.
    const coveMat = new THREE.MeshBasicMaterial({ color: 0xffb468, fog: false });
    const coves = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.012, 6, 96).rotateX(Math.PI / 2), coveMat, 3);
    [400, 560, 720].forEach((r, i) => {
        dummy.position.set(HALL_X, CEILING_Y - 3, HALL_Z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(r);
        dummy.updateMatrix();
        coves.setMatrixAt(i, dummy.matrix);
    });
    dummy.scale.setScalar(1);
    scene.add(coves);

    // Sconces on the wall under each balcony and on the balcony rear, dimmed.
    const lampPositions: THREE.Vector3[] = [];
    const sconceLevels = [stageY + 30, 40, 100, 170];
    const wallSpan = spanAt(WALL_R, 1.5) - 0.06;
    const nSconce = mobile ? 13 : 21;
    for (const y of sconceLevels) {
        for (let i = 0; i < nSconce; i++) {
            const a = -wallSpan + (2 * wallSpan * i) / (nSconce - 1);
            lampPositions.push(new THREE.Vector3(HALL_X + (WALL_R - 4) * Math.cos(a), y, HALL_Z - (WALL_R - 4) * Math.sin(a)));
        }
    }
    const sconceMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(2.2, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffc27c, fog: false }), lampPositions.length);
    lampPositions.forEach((p, i) => {
        dummy.position.copy(p);
        dummy.updateMatrix();
        sconceMesh.setMatrixAt(i, dummy.matrix);
    });
    scene.add(sconceMesh, glowPoints(lampPositions, 55, 0xffa65a, 0.5));

    // Chandelier over the stalls.
    const chandelier: THREE.Vector3[] = [];
    for (const [rad, yy, count] of [
        [26, 238, 18],
        [17, 246, 12],
        [8, 254, 7],
    ] as const) {
        for (let i = 0; i < count; i++) {
            const a = (i / count) * Math.PI * 2;
            chandelier.push(new THREE.Vector3(390 + Math.cos(a) * rad, yy, HALL_Z + Math.sin(a) * rad));
        }
    }
    const chandMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1.8, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd9a0, fog: false }), chandelier.length);
    chandelier.forEach((p, i) => {
        dummy.position.copy(p);
        dummy.updateMatrix();
        chandMesh.setMatrixAt(i, dummy.matrix);
    });
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, CEILING_Y - 254, 6), gold);
    stem.position.set(390, (CEILING_Y + 254) / 2, HALL_Z);
    scene.add(chandMesh, stem, glowPoints([new THREE.Vector3(390, 246, HALL_Z), ...chandelier], 80, 0xffb868, 0.55));

    // The proscenium: a wall with an arched opening, a gilded surround, curtains and a valance.
    const openH = 100;
    const openW = 205;
    const arch = (g: THREE.Path | THREE.Shape, w: number, rise: number, h0: number) => {
        g.moveTo(-w, h0);
        g.lineTo(w, h0);
        g.lineTo(w, openH);
        g.quadraticCurveTo(0, openH + rise, -w, openH);
        g.closePath();
    };
    const plate = new THREE.Shape();
    plate.moveTo(-WALL_R, -60);
    plate.lineTo(WALL_R, -60);
    plate.lineTo(WALL_R, CEILING_Y - stageY);
    plate.lineTo(-WALL_R, CEILING_Y - stageY);
    plate.closePath();
    const hole = new THREE.Path();
    arch(hole, openW, 100, 0);
    plate.holes.push(hole);
    const toWorld = (g: THREE.BufferGeometry, x0: number) => g.rotateY(-Math.PI / 2).translate(x0, stageY, HALL_Z);
    const wallPlate = new THREE.Mesh(toWorld(new THREE.ExtrudeGeometry(plate, { depth: 14, bevelEnabled: false, curveSegments: 18 }), PROSCENIUM_X), new THREE.MeshStandardMaterial({ map: panelTexture(11), roughness: 0.9, emissive: 0x1a0508, emissiveIntensity: 0.6 }));
    scene.add(wallPlate);
    const frame = new THREE.Shape();
    arch(frame, openW + 16, 100, -8);
    const frameHole = new THREE.Path();
    arch(frameHole, openW, 100, 0);
    frame.holes.push(frameHole);
    const surround = new THREE.Mesh(toWorld(new THREE.ExtrudeGeometry(frame, { depth: 22, bevelEnabled: true, bevelSize: 2, bevelThickness: 2, bevelSegments: 2, curveSegments: 24 }), PROSCENIUM_X + 6), gold);
    scene.add(surround);
    // Gilded pilasters either side of the arch, and a cornice above it.
    for (const sgn of [-1, 1]) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(18, CEILING_Y - stageY - 20, 26), goldPanel);
        pil.position.set(PROSCENIUM_X + 12, stageY + (CEILING_Y - stageY) / 2 - 10, HALL_Z + sgn * (openW + 56));
        scene.add(pil);
    }
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(22, 10, 2 * (openW + 66)), gold);
    cornice.position.set(PROSCENIUM_X + 12, stageY + 205, HALL_Z);
    scene.add(cornice);

    const drape = new THREE.MeshPhysicalMaterial({ color: 0x7c0f1f, roughness: 0.9, sheen: 1, sheenColor: new THREE.Color(0xff6a6a), side: THREE.DoubleSide, emissive: 0x2a0408, emissiveIntensity: 0.6 });
    const curtains: THREE.BufferGeometry[] = [];
    for (const sgn of [-1, 1]) {
        const g = curtain(78, 145, 9, 5, 54).translate(PROSCENIUM_X - 2, stageY + 72, HALL_Z + sgn * (openW - 38));
        curtains.push(g);
    }
    curtains.push(curtain(2 * openW + 20, 46, 18, 4, 120).translate(PROSCENIUM_X - 6, stageY + 118, HALL_Z));
    scene.add(new THREE.Mesh(mergeGeometries(curtains, false), drape));
    const backCurtain = new THREE.Mesh(curtain(520, 330, 26, 6, 160).translate(-330, stageY + 165, HALL_Z), new THREE.MeshPhysicalMaterial({ color: 0x5e0d1a, roughness: 0.95, sheen: 1, sheenColor: new THREE.Color(0xff6a6a), side: THREE.DoubleSide, emissive: 0x2a0408, emissiveIntensity: 0.5 }));
    scene.add(backCurtain);
    // Stage house walls and ceiling so the stage reads as a room.
    const house: THREE.BufferGeometry[] = [];
    for (const sgn of [-1, 1]) house.push(new THREE.PlaneGeometry(470, 340).translate(-95, stageY + 160, HALL_Z + sgn * 285));
    house.push(new THREE.PlaneGeometry(470, 580).rotateX(Math.PI / 2).translate(-95, stageY + 330, HALL_Z));
    scene.add(new THREE.Mesh(mergeGeometries(house, false), plaster));

    // Stage lamps on a truss, and the light they throw: shafts, and a spot that spills over the first rows.
    const truss = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 330), new THREE.MeshStandardMaterial({ color: 0x1a1a1c, metalness: 0.8, roughness: 0.4 }));
    truss.position.set(110, 262, HALL_Z);
    scene.add(truss);
    const up = new THREE.Vector3(0, 1, 0);
    const dir = new THREE.Vector3();
    const lampSources: THREE.Vector3[] = [];
    for (let i = 0; i < 5; i++) {
        const source = new THREE.Vector3(110, 258, -65 - 120 + i * 60);
        lampSources.push(source);
        const shaft = lightShaft(source.distanceTo(opts.beamTarget), 34 - Math.abs(i - 2) * 5, 0xffd7a0, 0.32);
        dir.copy(source).sub(opts.beamTarget).normalize();
        shaft.quaternion.setFromUnitVectors(up, dir);
        shaft.position.copy(opts.beamTarget).lerp(source, 0.5);
        scene.add(shaft);
    }
    const cans = new THREE.InstancedMesh(new THREE.CylinderGeometry(5, 7, 12, 10), new THREE.MeshStandardMaterial({ color: 0x151517, metalness: 0.7, roughness: 0.4 }), lampSources.length);
    lampSources.forEach((p, i) => {
        dummy.position.set(p.x, p.y - 6, p.z);
        dummy.updateMatrix();
        cans.setMatrixAt(i, dummy.matrix);
    });
    scene.add(cans, glowPoints(lampSources.map((p) => new THREE.Vector3(p.x, p.y - 10, p.z)), 70, 0xfff0d0, 0.9));

    const spill = new THREE.SpotLight(0xffd29a, 3.2, 0, 0.62, 1, 0);
    spill.position.set(108, 254, HALL_Z);
    spill.target.position.set(330, stageY, HALL_Z);
    scene.add(spill, spill.target);

    return { gold };
}
