import * as THREE from "three";
import type { WorldModule } from "../contract";
import { canvasTexture, pathThrough, random, skyScene, sunlight } from "../kit";
import { lightShaft, motes, pentatonic, restKeyboard, track } from "./shared";

/**
 * Inside a grand piano, built about 50x life size so its interior is a landscape for a 0.31 m
 * laptop. Plan: x across (the spine on the left at -38, the keyboard's treble to the right), depth
 * runs away along -z from the nameboard at z = 0 to the tail at about z = -135, y up. The key bed
 * and the nameboard's front face are the only life-size part: the laptop rests on a real keyboard
 * at the foot of the nameboard wall, then lifts over it into the strings.
 */
const HALF = 38;
const WALL_TOP = 12;
const STRING_Y = 4.4;
const PLATE_TOP = 3;
const STAGE_Y = -36;
const LID_ANGLE = (36 * Math.PI) / 180;
const SUN = new THREE.Vector3(0.55, 0.62, 0.2).normalize();

/** The case's inner outline in (x, depth): the front, the curved side, and the straight spine. */
const CURVE = new THREE.CubicBezierCurve(new THREE.Vector2(HALF, 35), new THREE.Vector2(HALF, 85), new THREE.Vector2(6, 138), new THREE.Vector2(-HALF, 135));
const CURVE_PTS = CURVE.getPoints(64);
const OUTLINE: THREE.Vector2[] = [new THREE.Vector2(-HALF, 0), new THREE.Vector2(HALF, 0), ...CURVE_PTS, new THREE.Vector2(-HALF, 0)].slice(0, -1);
/** How deep the case reaches at x. */
const depthAt = (x: number) => {
    for (let i = 0; i < CURVE_PTS.length - 1; i++) {
        const a = CURVE_PTS[i];
        const b = CURVE_PTS[i + 1];
        if (x <= a.x && x >= b.x) return THREE.MathUtils.lerp(a.y, b.y, (a.x - x) / Math.max(a.x - b.x, 1e-6));
    }
    return 135;
};

/** A vertical ribbon of wall along the outline, from y0 to y1, plus a flat cap of the given thickness at y1. */
function wallGeometry(y0: number, y1: number, thick: number) {
    const n = OUTLINE.length;
    const centre = new THREE.Vector2(0, 65);
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
        const p = OUTLINE[i];
        const t = OUTLINE[(i + 1) % n].clone().sub(OUTLINE[(i + n - 1) % n]);
        const nrm = new THREE.Vector2(t.y, -t.x).normalize();
        if (nrm.dot(p.clone().sub(centre)) < 0) nrm.negate();
        const out = p.clone().addScaledVector(nrm, thick);
        // inner bottom, inner top, outer top, outer bottom
        pos.push(p.x, y0, -p.y, p.x, y1, -p.y, out.x, y1, -out.y, out.x, y0, -out.y);
    }
    for (let i = 0; i < n; i++) {
        const a = i * 4;
        const b = ((i + 1) % n) * 4;
        for (const [u, v] of [
            [0, 1],
            [1, 2],
            [2, 3],
        ]) idx.push(a + u, b + u, b + v, a + u, b + v, a + v);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
}

const shapeOf = (pts: THREE.Vector2[]) => new THREE.Shape(pts);
const scaleAbout = (pts: THREE.Vector2[], k: number) => pts.map((p) => new THREE.Vector2(p.x * k, 65 + (p.y - 65) * k));

/** Spruce grain: fine stripes along the board. */
const grainTexture = (base: [number, number, number], seed: number) =>
    canvasTexture(
        512,
        512,
        (g, w, h) => {
            const rand = random(seed);
            g.fillStyle = `rgb(${base.join(",")})`;
            g.fillRect(0, 0, w, h);
            for (let i = 0; i < 520; i++) {
                const x = rand() * w;
                const a = 0.04 + rand() * 0.12;
                g.strokeStyle = rand() > 0.5 ? `rgba(70,35,10,${a})` : `rgba(255,225,170,${a * 0.8})`;
                g.lineWidth = 0.6 + rand() * 2.4;
                g.beginPath();
                g.moveTo(x, 0);
                g.bezierCurveTo(x + (rand() - 0.5) * 14, h * 0.33, x + (rand() - 0.5) * 14, h * 0.66, x + (rand() - 0.5) * 6, h);
                g.stroke();
            }
        },
        { repeat: [1 / 24, 1 / 24] },
    );

export const literal: WorldModule = {
    name: "music-literal",
    async build(ctx) {
        const rand = random(17);
        const { scene } = skyScene({ top: 0x0a0605, horizon: 0x1c0f08, bottom: 0x0a0605 });
        scene.fog = new THREE.FogExp2(0x2a170b, 0.0052);
        scene.environment = ctx.environment;
        scene.environmentIntensity = 0.5;

        const lacquer = new THREE.MeshPhysicalMaterial({ color: 0x050506, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.12, side: THREE.DoubleSide });

        // The case: walls, spine, and the nameboard that is the wall behind the laptop.
        const walls = new THREE.Mesh(wallGeometry(-6, WALL_TOP, 2.6), lacquer);
        walls.receiveShadow = true;
        scene.add(walls);

        // The soundboard, spruce, under everything.
        const board = new THREE.Mesh(
            new THREE.ShapeGeometry(shapeOf(OUTLINE)).rotateX(-Math.PI / 2).translate(0, 0, 0),
            new THREE.MeshStandardMaterial({ map: grainTexture([176, 128, 76], 3), roughness: 0.55, side: THREE.DoubleSide }),
        );
        // ShapeGeometry lies in x,y with y = depth; rotateX(-90deg) sends y to -z, which is where depth runs.
        board.receiveShadow = true;
        scene.add(board);

        // The cast-iron plate, bronzed, with its big openings over the soundboard.
        const plateShape = shapeOf(scaleAbout(OUTLINE.map((p) => new THREE.Vector2(p.x, Math.max(p.y, 14))), 0.955));
        const holes: [number, number, number, number][] = [
            [-28, 40, 5, 12],
            [-17, 58, 6, 14],
            [-2, 36, 7, 9],
            [-12, 90, 6.5, 13],
            [8, 66, 6, 12],
            [22, 50, 5, 9],
            [2, 104, 5, 9],
            [-28, 100, 4, 13],
            [-24, 78, 3.5, 8],
        ];
        for (const [hx, hd, rx, rd] of holes) {
            if (hd + rd > depthAt(hx) * 0.9 - 4) continue;
            const hole = new THREE.Path();
            hole.absellipse(hx, hd, rx, rd, 0, Math.PI * 2, true, 0);
            plateShape.holes.push(hole);
        }
        const plateGeometry = new THREE.ExtrudeGeometry(plateShape, { depth: 1.6, bevelEnabled: true, bevelSize: 0.25, bevelThickness: 0.25, bevelSegments: 2, curveSegments: 24 });
        plateGeometry.rotateX(-Math.PI / 2).translate(0, PLATE_TOP - 1.6, 0);
        const plate = new THREE.Mesh(plateGeometry, new THREE.MeshStandardMaterial({ color: 0xc99a45, metalness: 0.8, roughness: 0.38, envMapIntensity: 1.8 }));
        plate.castShadow = plate.receiveShadow = true;
        scene.add(plate);

        // Strings: three to a note, fanned, with a bridge where they end. Bass strings are wound copper.
        const NOTES = 88;
        const noteX = (i: number) => -27 + (i * 54) / (NOTES - 1);
        const stringStart = 10;
        const endDepth = (i: number) => Math.min(THREE.MathUtils.lerp(124, 40, Math.pow(i / (NOTES - 1), 0.9)), depthAt(noteX(i)) * 0.93 - 7);
        const strings = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 6).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf2efe8, metalness: 1, roughness: 0.16, envMapIntensity: 2.6, emissive: 0x3a2412, emissiveIntensity: 0.6 }), NOTES * 3);
        const dummy = new THREE.Object3D();
        const copper = new THREE.Color(0xd08a52);
        const steel = new THREE.Color(0xf4f2ee);
        for (let i = 0; i < NOTES; i++) {
            const end = endDepth(i);
            const thick = i < 20 ? 0.13 : 0.055;
            for (let k = 0; k < 3; k++) {
                dummy.position.set(noteX(i) + (k - 1) * 0.15, STRING_Y, -(stringStart + end) / 2);
                dummy.scale.set(thick, thick, end - stringStart);
                dummy.rotation.set(0, 0, 0);
                dummy.updateMatrix();
                strings.setMatrixAt(i * 3 + k, dummy.matrix);
                strings.setColorAt(i * 3 + k, i < 20 ? copper : steel);
            }
        }
        strings.castShadow = true;
        strings.receiveShadow = true;
        scene.add(strings);

        // The bridge and the pressure bar.
        const bridge = new THREE.Mesh(
            new THREE.TubeGeometry(
                new THREE.CatmullRomCurve3(Array.from({ length: 12 }, (_, j) => new THREE.Vector3(noteX((j * 87) / 11), STRING_Y - 1.0, -endDepth((j * 87) / 11) - 0.4))),
                60,
                0.55,
                8,
            ),
            new THREE.MeshPhysicalMaterial({ color: 0x6c3c1d, roughness: 0.3, clearcoat: 0.7 }),
        );
        bridge.castShadow = bridge.receiveShadow = true;
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 2 * (HALF - 3), 12).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xd9ae55, metalness: 1, roughness: 0.2 }));
        bar.position.set(0, STRING_Y + 0.05, -stringStart + 0.1);
        const pinBlock = new THREE.Mesh(new THREE.BoxGeometry(2 * (HALF - 1), 4.1, 3), new THREE.MeshStandardMaterial({ color: 0x23140c, roughness: 0.5 }));
        pinBlock.position.set(0, 2, -8.6);
        pinBlock.receiveShadow = true;
        scene.add(bridge, bar, pinBlock);

        // The hammers, one under each note, resting below the strings.
        const HAMMER_REST = 1.15;
        const HAMMER_STRIKE = STRING_Y - 0.72;
        const STRIKE_DEPTH = 12.6;
        const felt = new THREE.MeshStandardMaterial({ color: 0xcfc2a8, roughness: 1 });
        const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 14, 10), felt, NOTES);
        const shanks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x5b3a22, roughness: 0.6 }), NOTES);
        heads.castShadow = shanks.castShadow = true;
        heads.receiveShadow = shanks.receiveShadow = true;
        heads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        shanks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        scene.add(heads, shanks);
        const age = new Float32Array(NOTES).fill(99);
        const headAt = new THREE.Vector3();
        const pivot = new THREE.Vector3();
        const place = () => {
            for (let i = 0; i < NOTES; i++) {
                const a = age[i];
                const env = a < 0.06 ? a / 0.06 : Math.max(0, 1 - (a - 0.06) / 0.55) ** 2;
                const s = THREE.MathUtils.lerp(1.25, 0.7, i / (NOTES - 1));
                headAt.set(noteX(i), HAMMER_REST + (HAMMER_STRIKE - HAMMER_REST) * env, -STRIKE_DEPTH);
                dummy.position.copy(headAt);
                dummy.rotation.set(0, 0, 0);
                dummy.scale.set(0.62 * s, 1.0 * s, 1.5 * s);
                dummy.updateMatrix();
                heads.setMatrixAt(i, dummy.matrix);
                pivot.set(noteX(i), 0.35, -3.2);
                const len = pivot.distanceTo(headAt);
                dummy.position.copy(pivot);
                dummy.lookAt(headAt);
                dummy.position.lerpVectors(pivot, headAt, 0.5);
                dummy.scale.set(0.2, 0.28, len);
                dummy.updateMatrix();
                shanks.setMatrixAt(i, dummy.matrix);
            }
            heads.instanceMatrix.needsUpdate = shanks.instanceMatrix.needsUpdate = true;
        };
        place();

        // The lid, propped open on the spine and sloping up to the audience, a ceiling over the strings.
        const lidGeo = new THREE.ShapeGeometry(shapeOf(OUTLINE), 24);
        const lp = lidGeo.attributes.position;
        for (let i = 0; i < lp.count; i++) {
            const along = lp.getX(i) + HALF;
            const d = lp.getY(i);
            lp.setXYZ(i, -HALF + along * Math.cos(LID_ANGLE), WALL_TOP + 0.5 + along * Math.sin(LID_ANGLE), -d);
        }
        lidGeo.computeVertexNormals();
        const lid = new THREE.Mesh(lidGeo, new THREE.MeshPhysicalMaterial({ color: 0x0b0807, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08, emissive: 0x2a1206, emissiveIntensity: 0.5, envMapIntensity: 0.15, side: THREE.DoubleSide }));
        scene.add(lid);
        const prop = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 1, 10), new THREE.MeshStandardMaterial({ color: 0x1a1210, roughness: 0.4, metalness: 0.5 }));
        {
            // The stick stands on the rim and leans to the lid above it.
            const foot = new THREE.Vector3(HALF - 3, WALL_TOP, -22);
            const along = foot.x + HALF;
            const top = new THREE.Vector3(-HALF + along * Math.cos(LID_ANGLE), WALL_TOP + 0.5 + along * Math.sin(LID_ANGLE), foot.z);
            prop.position.lerpVectors(foot, top, 0.5);
            prop.scale.set(1, foot.distanceTo(top), 1);
            prop.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(foot).normalize());
        }
        scene.add(prop);

        // Legs and the stage far below.
        const legMat = new THREE.MeshPhysicalMaterial({ color: 0x08080a, roughness: 0.2, clearcoat: 1 });
        const legGeo = new THREE.CylinderGeometry(2.2, 1.6, 36, 18);
        for (const [x, z] of [
            [-33, -6],
            [33, -6],
            [-26, -110],
        ]) {
            const leg = new THREE.Mesh(legGeo, legMat);
            leg.position.set(x, -6 - 18, z);
            scene.add(leg);
        }
        const stage = new THREE.Mesh(new THREE.CircleGeometry(900, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1c0f08, roughness: 0.4, metalness: 0.1 }));
        stage.position.y = STAGE_Y;
        stage.receiveShadow = true;
        scene.add(stage);
        const pool = new THREE.Mesh(
            new THREE.PlaneGeometry(420, 420).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({
                map: canvasTexture(256, 256, (g, w, h) => {
                    const a = g.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
                    a.addColorStop(0, "rgba(255,196,130,0.8)");
                    a.addColorStop(0.5, "rgba(255,170,100,0.25)");
                    a.addColorStop(1, "rgba(255,150,80,0)");
                    g.fillStyle = a;
                    g.fillRect(0, 0, w, h);
                }),
                transparent: true,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
                fog: false,
            }),
        );
        pool.position.set(0, STAGE_Y + 0.2, -60);
        scene.add(pool);

        // The key bed at the foot of the nameboard: a life-size keyboard under the laptop.
        const REST_X = 18;
        const keyboard = restKeyboard({ cx: REST_X, zFront: 0.34, keys: 40, white: 0xf3ecde, black: 0x070708 });
        scene.add(keyboard.group);
        const slip = new THREE.Mesh(new THREE.PlaneGeometry(160, 120).rotateX(-Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0x0a0809, roughness: 0.22, clearcoat: 1, envMapIntensity: 0.5 }));
        slip.position.set(0, -0.082, 58);
        slip.receiveShadow = true;
        scene.add(slip);
        const inlay = new THREE.Mesh(new THREE.BoxGeometry(2 * HALF, 0.014, 0.01), new THREE.MeshStandardMaterial({ color: 0xd9b25a, metalness: 1, roughness: 0.25 }));
        inlay.position.set(0, 0.62, 0.006);
        scene.add(inlay);
        // A warm reflection of the stage light, laid across the lacquer behind the keys.
        const sheen = new THREE.Mesh(
            new THREE.PlaneGeometry(4, 1.2),
            new THREE.MeshBasicMaterial({
                map: canvasTexture(256, 64, (g, w, h) => {
                    const a = g.createRadialGradient(w / 2, h * 0.2, 2, w / 2, h * 0.2, w * 0.5);
                    a.addColorStop(0, "rgba(255,200,140,0.9)");
                    a.addColorStop(1, "rgba(255,160,80,0)");
                    g.fillStyle = a;
                    g.fillRect(0, 0, w, h);
                }),
                transparent: true,
                opacity: 0.32,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
                fog: false,
            }),
        );
        sheen.position.set(REST_X + 0.6, 0.55, 0.012);
        scene.add(sheen);
        const restLamp = new THREE.PointLight(0xffc690, 3, 6, 2);
        restLamp.position.set(REST_X - 0.5, 0.9, 1.2);
        scene.add(restLamp);

        // The hall: rows of seats in warm darkness, facing the piano.
        const rows = 13;
        const cols = ctx.mobile ? 11 : 23;
        const seatCount = rows * cols;
        const cushion = new THREE.InstancedMesh(new THREE.BoxGeometry(13, 3.5, 13), new THREE.MeshStandardMaterial({ color: 0x3d0b12, roughness: 0.95 }), seatCount);
        const backrest = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 13, 13), new THREE.MeshStandardMaterial({ color: 0x30090f, roughness: 0.95 }), seatCount);
        let s = 0;
        for (let r = 0; r < rows; r++) {
            for (let k = 0; k < cols; k++) {
                const gap = k >= cols / 2 ? 9 : 0;
                const z = (k - (cols - 1) / 2) * 18 + (k >= cols / 2 ? gap : -gap) - 10;
                const x = 130 + r * 28;
                const y = STAGE_Y + 3 + r * 3.2;
                dummy.rotation.set(0, 0, 0);
                dummy.scale.set(1, 1, 1);
                dummy.position.set(x, y, z);
                dummy.updateMatrix();
                cushion.setMatrixAt(s, dummy.matrix);
                dummy.position.set(x + 6.5, y + 8, z);
                dummy.updateMatrix();
                backrest.setMatrixAt(s, dummy.matrix);
                s++;
            }
        }
        cushion.receiveShadow = backrest.receiveShadow = true;
        scene.add(cushion, backrest);
        // Rake under the seats, so the floor reads as a hall and not a void.
        const steps = new THREE.InstancedMesh(new THREE.BoxGeometry(28, 1, 700), new THREE.MeshStandardMaterial({ color: 0x2a1410, roughness: 0.9 }), rows);
        for (let r = 0; r < rows; r++) {
            const top = STAGE_Y + 1.2 + r * 3.2;
            dummy.position.set(130 + r * 28, (top + STAGE_Y) / 2 - 20, -10);
            dummy.scale.set(1, top - STAGE_Y + 40, 1);
            dummy.updateMatrix();
            steps.setMatrixAt(r, dummy.matrix);
        }
        dummy.scale.set(1, 1, 1);
        steps.receiveShadow = true;
        scene.add(steps);

        // Sconces along the back of the hall, and the stage lights hanging over the piano.
        const sconces = new THREE.InstancedMesh(new THREE.SphereGeometry(3, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffb870, fog: false }), 36);
        for (let i = 0; i < 36; i++) {
            dummy.position.set(520, -4 + (i % 3) * 22, (Math.floor(i / 3) - 5.5) * 60);
            dummy.updateMatrix();
            sconces.setMatrixAt(i, dummy.matrix);
        }
        scene.add(sconces);
        const beamTarget = new THREE.Vector3(-4, 0, -60);
        const up = new THREE.Vector3(0, 1, 0);
        const beamDir = new THREE.Vector3();
        const lamps: THREE.Vector3[] = [];
        for (let i = 0; i < 5; i++) {
            const source = new THREE.Vector3(70 + i * 26, 240, -150 + i * 55);
            lamps.push(source);
            const shaft = lightShaft(source.distanceTo(beamTarget), 34 - i * 3, 0xffd7a0, 0.45);
            beamDir.copy(source).sub(beamTarget).normalize();
            shaft.quaternion.setFromUnitVectors(up, beamDir);
            shaft.position.copy(beamTarget).lerp(source, 0.5);
            scene.add(shaft);
        }
        const lampMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(5, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff0d0, fog: false }), lamps.length);
        lamps.forEach((l, i) => {
            dummy.position.copy(l);
            dummy.updateMatrix();
            lampMesh.setMatrixAt(i, dummy.matrix);
        });
        scene.add(lampMesh);

        // Light shafts coming in over the rim, falling across the strings, with dust turning in them.
        const floorHits: [number, number][] = [
            [-14, 30],
            [-6, 62],
            [-18, 92],
        ];
        floorHits.forEach(([x, d], i) => {
            const shaft = lightShaft(90, 14 + i * 3, 0xffc98a, 0.17);
            shaft.quaternion.setFromUnitVectors(up, SUN);
            shaft.position.set(x, STRING_Y, -d).addScaledVector(SUN, 45);
            scene.add(shaft);
        });
        const dust = motes(ctx.mobile ? 500 : 1400, rand, new THREE.Box3(new THREE.Vector3(-34, 2, -125), new THREE.Vector3(30, 40, -6)), 0xffd6a0, 0.2, 1.6);
        scene.add(dust.points);

        const light = sunlight(scene, { dir: SUN, color: 0xffc27a, intensity: 4.2, sky: 0xffdfb0, ground: 0x4a2c18, ambient: 1.0, shadow: 5, mobile: ctx.mobile });
        const glow = new THREE.PointLight(0xffb066, 1600, 90, 2);
        scene.add(glow);

        const pts: [number, number, number][] = [
            [REST_X, 14, 1.4],
            [16.5, 13.5, -5],
            [11, 9.2, -10.2],
            [3, 7.6, -13.8],
            [-6, 7.3, -16.5],
            [-13.5, 7.2, -25],
            [-15, 6.3, -46],
            [-13, 6, -72],
            [-11.5, 6.4, -92],
            [-9, 11, -105],
            [-3, 19, -111],
            [8, 29, -106],
            [32, 41, -98],
            [56, 52, -92],
            [88, 78, -84],
        ];
        const path = pathThrough(pts);

        const shot = track([
            [0, { back: 9, up: 4.5, side: 3, ahead: 9, fov: 56 }],
            [0.1, { back: 6, up: 2.6, side: 3.5, ahead: 8, fov: 52 }],
            [0.22, { back: 3.4, up: 1.3, side: 1.8, ahead: 6, fov: 46 }],
            [0.45, { back: 4.2, up: 1.4, side: -2.2, ahead: 9, fov: 46 }],
            [0.68, { back: 6.5, up: 2.2, side: 2.6, ahead: 12, fov: 50 }],
            [0.74, { back: 7, up: 3, side: -2.5, ahead: 10, fov: 50 }],
            [0.82, { back: 1, up: 4, side: 9, ahead: 1, fov: 48 }],
            [0.89, { back: -8, up: 4, side: 5, ahead: -8, fov: 50 }],
            [0.95, { back: 0, up: 4, side: -9, ahead: 1, fov: 48 }],
            [1, { back: 5, up: 2.2, side: -1, ahead: 6, fov: 44 }],
        ]);

        let lastSound = -1;
        let activeUntil = 0;
        return {
            scene,
            exposure: 1.35,
            path,
            steer: 2.2,
            shot,
            halftone: false,
            rest: {
                laptop: new THREE.Vector3(REST_X, keyboard.blackTop, 0.24),
                heading: new THREE.Vector3(0, 0, -1),
                camera: new THREE.Vector3(REST_X + 0.5, 0.3, 0.98),
                target: new THREE.Vector3(REST_X - 0.02, 0.05, 0.2),
            },
            update(f) {
                light.follow(f.laptop);
                glow.position.set(f.laptop.x + 5, f.laptop.y + 7, f.laptop.z - 3);
                if (!f.still) dust.uniforms.time.value = f.t;
                // Hammers rise and strike under the laptop as it passes over the row.
                if (f.laptop.z < -3 && f.laptop.z > -28) {
                    for (let i = 0; i < NOTES; i++) {
                        if (Math.abs(noteX(i) - f.laptop.x) < 1.15 && age[i] > 1.1) {
                            age[i] = 0;
                            activeUntil = f.t + 1.4;
                            const n = Math.floor((i * 24) / (NOTES - 1));
                            if (f.t - lastSound > 0.05) {
                                f.sound.note(pentatonic(n, 43), 0.55 + 0.3 * ((i * 7) % 5) / 5);
                                lastSound = f.t;
                            }
                        }
                    }
                }
                if (f.t < activeUntil + 0.5) {
                    for (let i = 0; i < NOTES; i++) if (age[i] < 5) age[i] += f.dt;
                    place();
                }
                return { screen: "music" };
            },
        };
    },
};
