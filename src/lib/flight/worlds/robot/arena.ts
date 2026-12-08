import * as THREE from "three";
import type { Shot, WorldModule } from "../contract";
import { canvasTexture, pathThrough, random, skyScene, sunlight } from "../kit";
import { aimBeam, beamGeometry, beamMaterial, moteCloud } from "./air";
import { buildRobot, CARRIAGE, glowTexture, Parts, pieceMesh, robotKit, type Alliance, type RobotRig } from "./gear";

/**
 * A competition arena in the middle of a match. A carpeted field with white tape and
 * polycarbonate walls, scoring racks at both ends, six robots cycling between loading and
 * scoring, a crowd on three sides, truss rigs overhead throwing light through haze, and a
 * video wall with the match clock. The laptop comes in over the crowd, swoops down the
 * field between the robots, and climbs past the scoreboard.
 */
const HX = 4.3;
const HZ = 8.5;
const TIERS = [0.5, 0.88, 1.26, 1.62];
const RED = 0xff3b3b;
const BLUE = 0x3b72ff;

const smooth = (x: number) => {
    const k = Math.min(1, Math.max(0, x));
    return k * k * (3 - 2 * k);
};

/** Where a robot sits in its scoring cycle. */
interface Agent {
    rig: RobotRig;
    lane: number;
    dir: 1 | -1;
    pickup: number;
    goal: number;
    phase: number;
    period: number;
    offset: number;
    row: number;
    prevE: number;
    shown: number;
}

function truss(p: Parts, a: THREE.Vector3, b: THREE.Vector3, u: THREE.Vector3, v: THREE.Vector3, s = 0.5) {
    const axis = new THREE.Vector3().subVectors(b, a);
    const len = axis.length();
    axis.divideScalar(len);
    const bays = Math.max(1, Math.round(len / s));
    const corner = (i: number, cu: number, cv: number) => a.clone().addScaledVector(axis, (i / bays) * len).addScaledVector(u, cu * s * 0.5).addScaledVector(v, cv * s * 0.5);
    const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
    for (const [cu, cv] of cs) p.strut(corner(0, cu, cv), corner(bays, cu, cv), 0.026, 0x8a909a, 6);
    for (let i = 0; i < bays; i++) {
        for (let k = 0; k < 4; k++) {
            const [u0, v0] = cs[k];
            const [u1, v1] = cs[(k + 1) % 4];
            const flip = (i + k) % 2 === 0;
            p.strut(corner(flip ? i : i + 1, u0, v0), corner(flip ? i + 1 : i, u1, v1), 0.011, 0x6f757f, 4);
        }
    }
}

export function carpetTexture() {
    const rand = random(41);
    return canvasTexture(1024, 2048, (g, w, h) => {
        const px = (x: number) => ((x + HX) / (2 * HX)) * w;
        const pz = (z: number) => ((z + HZ) / (2 * HZ)) * h;
        g.fillStyle = "#2b3039";
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 26000; i++) {
            const l = 28 + rand() * 24;
            g.fillStyle = `hsl(215 14% ${l}%)`;
            g.globalAlpha = 0.5;
            g.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 1 + rand() * 2);
        }
        g.globalAlpha = 1;
        // Alliance zones, tinted.
        g.fillStyle = "rgba(190,34,44,0.28)";
        g.fillRect(0, 0, w, pz(-HZ + 3.6));
        g.fillStyle = "rgba(34,76,200,0.28)";
        g.fillRect(0, pz(HZ - 3.6), w, h);
        g.fillStyle = "#e9ebe6";
        const line = (x0: number, z0: number, x1: number, z1: number, th = 7) => {
            g.fillRect(px(Math.min(x0, x1)) - th / 2, pz(Math.min(z0, z1)) - th / 2, Math.abs(px(x1) - px(x0)) + th, Math.abs(pz(z1) - pz(z0)) + th);
        };
        const m = 0.1;
        line(-HX + m, -HZ + m, HX - m, -HZ + m);
        line(-HX + m, HZ - m, HX - m, HZ - m);
        line(-HX + m, -HZ + m, -HX + m, HZ - m);
        line(HX - m, -HZ + m, HX - m, HZ - m);
        line(-HX + m, 0, HX - m, 0);
        line(-HX + m, -HZ + 3.6, HX - m, -HZ + 3.6);
        line(-HX + m, HZ - 3.6, HX - m, HZ - 3.6);
        // Loading marks and a centre ring.
        for (const z of [-3.1, 3.1]) for (const x of [-2.5, 2.5]) { line(x - 0.35, z, x + 0.35, z, 5); line(x, z - 0.35, x, z + 0.35, 5); }
        g.strokeStyle = "#e9ebe6";
        g.lineWidth = 6;
        g.beginPath();
        g.arc(px(0), pz(0), 1.1 * (w / (2 * HX)), 0, Math.PI * 2);
        g.stroke();
        // Coloured start lines in each zone.
        g.fillStyle = "#d9303c";
        line(-HX + m, -HZ + 1.0, HX - m, -HZ + 1.0, 5);
        g.fillStyle = "#2f5ee0";
        line(-HX + m, HZ - 1.0, HX - m, HZ - 1.0, 5);
    });
}

function floorTexture() {
    const rand = random(9);
    return canvasTexture(
        512,
        512,
        (g, w, h) => {
            g.fillStyle = "#0f1218";
            g.fillRect(0, 0, w, h);
            for (let i = 0; i < 5000; i++) {
                g.fillStyle = `hsl(220 12% ${8 + rand() * 10}%)`;
                g.globalAlpha = 0.4;
                g.fillRect(rand() * w, rand() * h, 1 + rand() * 3, 1 + rand() * 3);
            }
            g.globalAlpha = 1;
            g.strokeStyle = "#0e1117";
            g.lineWidth = 3;
            g.strokeRect(0, 0, w, h);
        },
        { repeat: [38, 38] },
    );
}

function numberPlate(label: string, colour: string) {
    return canvasTexture(256, 96, (g, w, h) => {
        g.fillStyle = colour;
        g.fillRect(0, 0, w, h);
        g.fillStyle = "rgba(255,255,255,0.12)";
        g.fillRect(0, 0, w, h / 2);
        g.fillStyle = "#fff";
        g.font = "800 68px 'Helvetica Neue', Arial, sans-serif";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(label, w / 2, h / 2 + 4);
    });
}

const RED_TEAMS = ["3256", "4721", "6830"];
const BLUE_TEAMS = ["1144", "2910", "8007"];

function drawScoreboard(g: CanvasRenderingContext2D, w: number, h: number, t: number) {
    const left = 150 - (t % 150);
    const mm = Math.floor(left / 60);
    const ss = Math.floor(left % 60);
    const red = 18 + Math.floor((t % 150) / 3.2) * 3;
    const blue = 12 + Math.floor((t % 150) / 3.7) * 3;
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#0a0f1c");
    bg.addColorStop(1, "#04060b");
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(120,160,255,0.07)";
    g.lineWidth = 2;
    for (let x = 0; x < w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    const panel = (x: number, colour: string, dark: string, label: string, score: number, teams: string[]) => {
        const grad = g.createLinearGradient(0, 70, 0, h - 70);
        grad.addColorStop(0, colour);
        grad.addColorStop(1, dark);
        g.fillStyle = grad;
        g.beginPath();
        g.roundRect(x, 70, 640, h - 140, 28);
        g.fill();
        g.fillStyle = "rgba(255,255,255,0.88)";
        g.font = "700 46px 'Helvetica Neue', Arial, sans-serif";
        g.textAlign = "left";
        g.fillText(label, x + 44, 140);
        g.textAlign = "center";
        g.fillStyle = "#fff";
        g.font = "800 310px 'Helvetica Neue', Arial, sans-serif";
        g.fillText(String(score), x + 320, 400);
        g.font = "700 62px 'Helvetica Neue', Arial, sans-serif";
        teams.forEach((tm, i) => g.fillText(tm, x + 120 + i * 200, h - 110));
    };
    panel(60, "#d12a38", "#6d111c", "RED ALLIANCE", red, RED_TEAMS);
    panel(w - 700, "#2a5ae0", "#14307c", "BLUE ALLIANCE", blue, BLUE_TEAMS);
    g.textAlign = "center";
    g.fillStyle = "rgba(190,205,235,0.8)";
    g.font = "700 44px 'Helvetica Neue', Arial, sans-serif";
    g.fillText(left > 30 ? "TELEOP" : "ENDGAME", w / 2, 150);
    g.fillStyle = left > 30 ? "#f4f6fb" : "#ffb454";
    g.font = "800 300px 'Helvetica Neue', Arial, sans-serif";
    g.fillText(`${mm}:${String(ss).padStart(2, "0")}`, w / 2, 430);
    g.fillStyle = "rgba(255,255,255,0.12)";
    g.fillRect(w / 2 - 330, h - 150, 660, 16);
    g.fillStyle = left > 30 ? "#7fb2ff" : "#ffb454";
    g.fillRect(w / 2 - 330, h - 150, 660 * (left / 150), 16);
    g.fillStyle = "rgba(190,205,235,0.7)";
    g.font = "600 40px 'Helvetica Neue', Arial, sans-serif";
    g.fillText("QUALIFICATION 42", w / 2, h - 80);
}

export const HALF = { x: HX, z: HZ };

export const literal: WorldModule = {
    name: "robot-literal",
    async build(ctx) {
        const { scene } = skyScene({ top: 0x05070b, horizon: 0x0b111a, fog: [18, 150] });
        scene.fog = new THREE.FogExp2(0x0b121c, 0.0085);
        scene.environment = ctx.environment;
        scene.environmentIntensity = 0.35;
        const rand = random(3256);
        const mobile = ctx.mobile;
        const kit = robotKit();

        // ---- the building: floor and a dark shell ----
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(150, 150).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: floorTexture(), color: 0x8a8f99, roughness: 0.4, metalness: 0.3 }));
        floor.position.set(0, 0, 5);
        floor.receiveShadow = true;
        const shell = new THREE.Mesh(new THREE.BoxGeometry(120, 30, 120), new THREE.MeshStandardMaterial({ color: 0x0a0d12, roughness: 1, side: THREE.BackSide }));
        shell.position.set(0, 14, 6);
        scene.add(floor, shell);

        // ---- the field ----
        const carpet = new THREE.Mesh(new THREE.PlaneGeometry(HX * 2, HZ * 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: carpetTexture(), roughness: 0.96 }));
        carpet.position.y = 0.012;
        carpet.receiveShadow = true;
        scene.add(carpet);

        const frame = new Parts();
        const glass = new Parts();
        for (const sx of [-1, 1]) {
            glass.box(0.02, 0.78, HZ * 2, 0xffffff, [sx * HX, 0.58, 0]);
            frame.box(0.06, 0.2, HZ * 2, 0xc2c6cc, [sx * HX, 0.1, 0]);
            frame.box(0.07, 0.05, HZ * 2, 0xc2c6cc, [sx * HX, 0.99, 0]);
            for (let z = -HZ; z <= HZ + 0.01; z += 1.7) frame.box(0.07, 0.95, 0.07, 0x9aa0a8, [sx * HX, 0.5, z]);
        }
        for (const sz of [-1, 1]) {
            glass.box(HX * 2, 0.78, 0.02, 0xffffff, [0, 0.58, sz * HZ]);
            frame.box(HX * 2, 0.2, 0.06, 0xc2c6cc, [0, 0.1, sz * HZ]);
            frame.box(HX * 2, 0.05, 0.07, 0xc2c6cc, [0, 0.99, sz * HZ]);
            for (let x = -HX; x <= HX + 0.01; x += 1.7) frame.box(0.07, 0.95, 0.07, 0x9aa0a8, [x, 0.5, sz * HZ]);
        }
        const frameMesh = new THREE.Mesh(frame.build(), kit.metal);
        frameMesh.castShadow = frameMesh.receiveShadow = true;
        const glassMesh = new THREE.Mesh(glass.build(), new THREE.MeshStandardMaterial({ color: 0xb7d4ea, transparent: true, opacity: 0.13, roughness: 0.05, depthWrite: false, side: THREE.DoubleSide }));
        scene.add(frameMesh, glassMesh);

        // Alliance-coloured light strips along the base of the walls.
        const ledMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
        const led = new Parts();
        for (const sx of [-1, 1]) {
            led.box(0.03, 0.04, HZ, 0xff2a38, [sx * (HX + 0.05), 0.05, -HZ / 2]);
            led.box(0.03, 0.04, HZ, 0x2a63ff, [sx * (HX + 0.05), 0.05, HZ / 2]);
        }
        scene.add(new THREE.Mesh(led.build(), ledMat));

        // ---- scoring racks at both ends ----
        const racks = new Parts();
        const rackLed = new Parts();
        for (const sz of [-1, 1]) {
            const colour = sz < 0 ? 0xff2a38 : 0x2a63ff;
            for (const sx of [-1, 1]) {
                const cx = sx * 2.45;
                const zf = sz * 7.55;
                const zc = sz * 7.8;
                racks.box(3.2, 0.34, 0.6, 0x1b1e24, [cx, 0.17, zc]);
                for (const ex of [-1.55, 1.55]) racks.box(0.07, 1.9, 0.07, 0xb6bac2, [cx + ex, 0.95, zc + sz * 0.22]);
                racks.box(3.2, 0.06, 0.07, 0xb6bac2, [cx, 1.92, zc + sz * 0.22]);
                for (const h of TIERS) {
                    racks.box(3.1, 0.04, 0.46, 0x2a2e36, [cx, h - 0.02, sz * 7.8]);
                    racks.box(3.1, 0.05, 0.03, 0xc2c6cc, [cx, h - 0.02, zf - sz * 0.0]);
                    rackLed.box(3.06, 0.025, 0.015, colour, [cx, h - 0.045, zf - sz * 0.02]);
                    for (let x = -1.4; x <= 1.41; x += 0.35) racks.cyl(0.012, 0.09, 0xd4d8de, [cx + x, h + 0.04, zc + sz * 0.1], "y", 8);
                }
                rackLed.box(0.04, 1.9, 0.015, colour, [cx - 1.55, 0.95, zf - sz * 0.02]);
                rackLed.box(0.04, 1.9, 0.015, colour, [cx + 1.55, 0.95, zf - sz * 0.02]);
            }
        }
        const rackMesh = new THREE.Mesh(racks.build(), kit.metal);
        rackMesh.castShadow = rackMesh.receiveShadow = true;
        scene.add(rackMesh, new THREE.Mesh(rackLed.build(), ledMat));

        // Game pieces already scored, shown as robots score, and loose ones on the carpet.
        const lanes: { x: number; alliance: Alliance; number: string; pickup: number; phase: number }[] = [
            { x: -3.3, alliance: "red", number: "4721", pickup: 2.6, phase: 0.0 },
            { x: -2.2, alliance: "blue", number: "1144", pickup: -2.2, phase: 0.45 },
            { x: -1.15, alliance: "red", number: "3256", pickup: 2.0, phase: 0.7 },
            { x: 1.15, alliance: "blue", number: "2910", pickup: -3.0, phase: 0.2 },
            { x: 2.2, alliance: "red", number: "6830", pickup: 2.2, phase: 0.55 },
            { x: 3.3, alliance: "blue", number: "8007", pickup: -1.8, phase: 0.85 },
        ];
        const slots = pieceMesh(lanes.length * TIERS.length);
        slots.castShadow = true;
        scene.add(slots);
        const loose = pieceMesh(26);
        const tmp = new THREE.Object3D();
        for (let i = 0; i < loose.count; i++) {
            tmp.position.set((rand() - 0.5) * (HX * 2 - 1), 0.03, (rand() - 0.5) * 12);
            tmp.rotation.set(0, rand() * 6, (rand() - 0.5) * 0.08);
            tmp.updateMatrix();
            loose.setMatrixAt(i, tmp.matrix);
        }
        loose.castShadow = loose.receiveShadow = true;
        scene.add(loose);

        // ---- robots ----
        const agents: Agent[] = lanes.map((l, i) => {
            const rig = buildRobot(l.alliance, l.number, l.alliance === "red" ? RED : BLUE);
            const dir = l.alliance === "red" ? -1 : 1;
            rig.root.rotation.y = dir > 0 ? 0 : Math.PI;
            scene.add(rig.root);
            return { rig, lane: l.x, dir, pickup: l.pickup, goal: dir * 7.0, phase: l.phase, period: 15 + (i % 3) * 0.7, offset: i, row: i, prevE: 0, shown: -1 };
        });

        // ---- the stands ----
        const stands = new Parts();
        interface Person { x: number; y: number; z: number; rot: number; seated: boolean }
        const people: Person[] = [];
        const seat = (x: number, y: number, z: number, rot: number) => people.push({ x, y, z, rot, seated: rand() < 0.45 });
        const fill = mobile ? 0.55 : 0.88;
        const addStand = (side: "left" | "right" | "end", rows: number, first: number, rise: number, depth: number, from: number, to: number, start: number) => {
            for (let i = 0; i < rows; i++) {
                const top = first + rise * i;
                const run = start + depth * i;
                const len = to - from;
                const mid = (from + to) / 2;
                if (side === "end") {
                    stands.box(len, top, depth, 0x232830, [mid, top / 2, run + depth / 2]);
                    stands.box(len, 0.04, 0.4, 0x3b4452, [mid, top + 0.02, run + depth * 0.7]);
                } else {
                    const sx = side === "left" ? -1 : 1;
                    stands.box(depth, top, len, 0x232830, [sx * (run + depth / 2), top / 2, mid]);
                    stands.box(0.4, 0.04, len, 0x3b4452, [sx * (run + depth * 0.7), top + 0.02, mid]);
                }
                const n = Math.floor((to - from) / 0.58);
                for (let k = 0; k < n; k++) {
                    if (rand() > fill) continue;
                    const along = from + (k + 0.5 + (rand() - 0.5) * 0.3) * ((to - from) / n);
                    const back = run + depth * (0.62 + rand() * 0.12);
                    if (side === "end") seat(along, top, back, Math.PI);
                    else seat((side === "left" ? -1 : 1) * back, top, along, side === "left" ? Math.PI / 2 : -Math.PI / 2);
                }
            }
        };
        addStand("left", mobile ? 10 : 13, 0.5, 0.38, 0.95, -14, 11, 9.4);
        addStand("right", mobile ? 10 : 13, 0.5, 0.38, 0.95, -14, 11, 9.4);
        addStand("end", mobile ? 12 : 15, 0.5, 0.38, 0.95, -16, 16, 12.5);
        // Drivers and coaches behind the alliance walls.
        for (const sz of [-1, 1]) {
            const z = sz * (HZ + 1.5);
            for (let k = 0; k < 3; k++) for (const dx of [-0.5, 0, 0.5]) people.push({ x: -2.8 + k * 2.8 + dx * 0.6 + (rand() - 0.5) * 0.1, y: 0, z: z + sz * 0.5, rot: sz < 0 ? 0 : Math.PI, seated: false });
        }
        const standsMesh = new THREE.Mesh(stands.build(), kit.matte);
        standsMesh.receiveShadow = true;
        standsMesh.castShadow = true;
        scene.add(standsMesh);

        // ---- alliance stations: counters, screens, number plates ----
        const counters = new Parts();
        const screens = new Parts();
        for (const sz of [-1, 1]) {
            counters.box(8.6, 1.0, 0.7, 0x1a1d23, [0, 0.5, sz * (HZ + 1.0)]);
            counters.box(8.7, 0.05, 0.8, 0x9aa0a8, [0, 1.02, sz * (HZ + 1.0)]);
            for (let k = 0; k < 3; k++) {
                screens.box(0.9, 0.5, 0.03, sz < 0 ? 0x8a2a36 : 0x2a4a9a, [-2.8 + k * 2.8, 1.35, sz * (HZ + 0.9)], [-0.3 * sz, 0, 0]);
                counters.box(0.1, 0.3, 0.1, 0x20242a, [-2.8 + k * 2.8, 1.2, sz * (HZ + 1.0)]);
            }
        }
        const countersMesh = new THREE.Mesh(counters.build(), kit.metal);
        countersMesh.castShadow = countersMesh.receiveShadow = true;
        scene.add(countersMesh, new THREE.Mesh(screens.build(), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })));
        [-1, 1].forEach((sz, si) => {
            [0, 1, 2].forEach((k) => {
                const label = (si === 0 ? RED_TEAMS : BLUE_TEAMS)[k];
                const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.56), new THREE.MeshBasicMaterial({ map: numberPlate(label, si === 0 ? "#b81f2d" : "#1f48b0"), toneMapped: true }));
                plate.position.set(-2.8 + k * 2.8, 2.25, sz * (HZ + 1.35));
                plate.rotation.y = sz < 0 ? 0 : Math.PI;
                scene.add(plate);
            });
        });

        // ---- crowd ----
        const shirts = [0xc72a36, 0xc72a36, 0xe03a46, 0x2c58d8, 0x2c58d8, 0x3a6ee8, 0xeeeeee, 0xdddddd, 0x22252b, 0x6a7080, 0xf0b53a];
        const skins = [0xf1c9a5, 0xd9a87f, 0xb07a55, 0x7d5039, 0x4b2e20, 0xe8b894];
        const bodyParts = new Parts().cyl(0.075, 0.8, 0x15161a, [-0.09, 0.4, 0], "y", 6).cyl(0.075, 0.8, 0x15161a, [0.09, 0.4, 0], "y", 6);
        bodyParts.add(new THREE.CapsuleGeometry(0.19, 0.4, 2, 8), 0xffffff, [0, 1.12, 0], [0, 0, 0], [1, 1, 0.62]);
        const armParts = new Parts();
        for (const s of [-1, 1]) {
            armParts.add(new THREE.CapsuleGeometry(0.052, 0.46, 2, 5), 0xffffff, [s * 0.235, 1.07, 0]);
        }
        const count = people.length;
        const shirtMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
        const timeUniform = { value: 0 };
        const armMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
        armMat.onBeforeCompile = (shader) => {
            shader.uniforms.uTime = timeUniform;
            shader.vertexShader = shader.vertexShader
                .replace("void main() {", "uniform float uTime;\nvoid main() {")
                .replace(
                    "#include <begin_vertex>",
                    /* glsl */ `
                    vec3 transformed = vec3(position);
                    float ph = instanceMatrix[3].x * 0.71 + instanceMatrix[3].z * 1.37;
                    float raise = smoothstep(-0.25, 0.35, sin(uTime * 0.31 + ph * 4.1));
                    float ang = mix(0.12, 2.75, raise) + 0.32 * raise * sin(uTime * (3.2 + fract(ph * 0.37) * 2.4) + ph * 9.0);
                    float side = position.x > 0.0 ? 1.0 : -1.0;
                    vec2 pv = vec2(side * 0.235, 1.34);
                    vec2 d = position.xy - pv;
                    float th = side * ang;
                    transformed.x = pv.x + d.x * cos(th) - d.y * sin(th);
                    transformed.y = pv.y + d.x * sin(th) + d.y * cos(th);`,
                );
        };
        const bodies = new THREE.InstancedMesh(bodyParts.build(), shirtMat, count);
        const arms = new THREE.InstancedMesh(armParts.build(), armMat, count);
        const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.115, 10, 7), new THREE.MeshStandardMaterial({ roughness: 0.7 }), count);
        const hair = new THREE.InstancedMesh(new THREE.SphereGeometry(0.131, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.5).translate(0, 0.02, -0.012), new THREE.MeshStandardMaterial({ roughness: 0.9 }), count);
        const hairs = [0x18120e, 0x2a1b12, 0x4a3020, 0x8a6a3a, 0x0c0c0e, 0xb8b0a0];
        const dummy = new THREE.Object3D();
        const c = new THREE.Color();
        people.forEach((pp, i) => {
            const s = pp.seated ? 0.78 : 1;
            dummy.position.set(pp.x, pp.y - (pp.seated ? 0.42 : 0), pp.z);
            dummy.rotation.set(0, pp.rot + (rand() - 0.5) * 0.5, 0);
            dummy.scale.set(s * (0.9 + rand() * 0.2), s * (0.92 + rand() * 0.14), s);
            dummy.updateMatrix();
            for (const m of [bodies, arms, heads]) m.setMatrixAt(i, dummy.matrix);
            bodies.setColorAt(i, c.setHex(shirts[Math.floor(rand() * shirts.length)]));
            arms.setColorAt(i, c);
            // Heads are positioned with the body: a sphere at the top of the figure.
            heads.setColorAt(i, c.setHex(skins[Math.floor(rand() * skins.length)]));
        });
        // Heads sit on the shoulders, so lift each by the figure's own height.
        for (let i = 0; i < count; i++) {
            bodies.getMatrixAt(i, dummy.matrix);
            dummy.matrix.decompose(dummy.position, dummy.quaternion, dummy.scale);
            const s = dummy.scale.y;
            dummy.position.add(new THREE.Vector3(0, 1.64 * s, 0).applyQuaternion(dummy.quaternion));
            dummy.updateMatrix();
            heads.setMatrixAt(i, dummy.matrix);
            hair.setMatrixAt(i, dummy.matrix);
            hair.setColorAt(i, c.setHex(hairs[Math.floor(rand() * hairs.length)]));
        }
        for (const m of [bodies, arms, heads, hair]) {
            m.receiveShadow = true;
            m.frustumCulled = false;
            scene.add(m);
        }
        arms.castShadow = bodies.castShadow = false;

        // Phone flashes and placards held up in the stands.
        const flashes = (() => {
            const n = mobile ? 90 : 220;
            const pos = new Float32Array(n * 3);
            const seed = new Float32Array(n);
            for (let i = 0; i < n; i++) {
                const pp = people[Math.floor(rand() * people.length)];
                pos[i * 3] = pp.x;
                pos[i * 3 + 1] = pp.y + 2.1;
                pos[i * 3 + 2] = pp.z;
                seed[i] = rand();
            }
            const g = new THREE.BufferGeometry();
            g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
            g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
            const uniforms = { uTime: timeUniform, uScale: { value: 600 } };
            const m = new THREE.ShaderMaterial({
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
                uniforms,
                vertexShader: /* glsl */ `
                    attribute float aSeed; uniform float uTime; uniform float uScale; varying float vA;
                    void main() {
                        vec4 mv = modelViewMatrix * vec4(position, 1.0);
                        gl_Position = projectionMatrix * mv;
                        float p = fract(uTime * (0.08 + aSeed * 0.1) + aSeed * 13.0);
                        vA = pow(max(0.0, 1.0 - p * 9.0), 2.0);
                        gl_PointSize = clamp(0.5 * uScale / -mv.z, 2.0, 24.0);
                    }`,
                fragmentShader: /* glsl */ `
                    varying float vA;
                    void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.0, d) * vA; gl_FragColor = vec4(vec3(1.0, 0.96, 0.88) * a * 2.0, a); }`,
            });
            const pts = new THREE.Points(g, m);
            pts.frustumCulled = false;
            const size = new THREE.Vector2();
            pts.onBeforeRender = (r, _s, cam) => {
                r.getDrawingBufferSize(size);
                uniforms.uScale.value = size.y / (2 * Math.tan(THREE.MathUtils.degToRad((cam as THREE.PerspectiveCamera).fov) / 2));
            };
            return pts;
        })();
        scene.add(flashes);

        // ---- the rigging: trusses, lamps, banners, light shafts ----
        const rig = new Parts();
        const Y = 13.4;
        const X = new THREE.Vector3(1, 0, 0);
        const Yv = new THREE.Vector3(0, 1, 0);
        const Z = new THREE.Vector3(0, 0, 1);
        for (const x of [-11, -4.5, 4.5, 11]) truss(rig, new THREE.Vector3(x, Y, -24.6), new THREE.Vector3(x, Y, 20), X, Yv);
        for (const z of [-24.6, -12, 0, 9, 17]) truss(rig, new THREE.Vector3(-14, Y, z), new THREE.Vector3(14, Y, z), Z, Yv);
        for (const x of [-11, 11]) truss(rig, new THREE.Vector3(x, 0, -24.6), new THREE.Vector3(x, Y, -24.6), X, Z);
        const rigMesh = new THREE.Mesh(rig.build(), kit.metal);
        scene.add(rigMesh);

        // Banners hung from the rig, abstract colour fields.
        const banners = new Parts();
        for (let i = 0; i < 6; i++) {
            const z = -12 + i * 4.8;
            banners.box(0.05, 6.4, 3.0, i % 2 ? 0x1b3c9a : 0x9a1b28, [-17.8, 9.5, z]);
            banners.box(0.05, 6.4, 3.0, i % 2 ? 0x9a1b28 : 0x1b3c9a, [17.8, 9.5, z]);
            banners.box(0.06, 0.5, 1.8, 0xe8e8e4, [-17.75, 7.4, z]);
            banners.box(0.06, 0.5, 1.8, 0xe8e8e4, [17.75, 7.4, z]);
        }
        scene.add(new THREE.Mesh(banners.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })));

        // Lamps: key lights over the field, colour washes from the outer trusses toward the stands.
        interface Lamp { from: THREE.Vector3; base: THREE.Vector3; colour: number; wash: boolean; spread: number }
        const lamps: Lamp[] = [];
        for (const x of [-4.5, 4.5]) for (let k = 0; k < 7; k++) {
            const from = new THREE.Vector3(x, Y - 0.55, -16 + k * 5.3);
            lamps.push({ from, base: new THREE.Vector3((rand() - 0.5) * 5, 0.05, from.z * 0.42 + (rand() - 0.5) * 3), colour: 0xdbe6ff, wash: false, spread: 4.2 });
        }
        for (const x of [-11, 11]) for (let k = 0; k < (mobile ? 3 : 5); k++) {
            const from = new THREE.Vector3(x, Y - 0.55, -14 + k * 7);
            lamps.push({ from, base: new THREE.Vector3(x * 0.2, 0.05, from.z * 0.5), colour: x < 0 ? 0xff3040 : 0x2f62ff, wash: true, spread: 3.6 });
        }
        for (let k = 0; k < 4; k++) {
            const from = new THREE.Vector3(-9 + k * 6, Y - 0.55, 17);
            lamps.push({ from, base: new THREE.Vector3(-8 + k * 5.3, 0.05, 6), colour: k % 2 ? 0xffb86a : 0xffd8a8, wash: true, spread: 3.0 });
        }
        const beams = new THREE.InstancedMesh(beamGeometry(), beamMaterial(mobile ? 0.75 : 0.95), lamps.length);
        beams.frustumCulled = false;
        beams.renderOrder = 5;
        const lampBody = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.17, 0.2, 0.46, 12).translate(0, -0.05, 0), kit.metal, lamps.length);
        const lens = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 14).translate(0, -0.29, 0), new THREE.MeshBasicMaterial({ toneMapped: false }), lamps.length);
        const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTexture(128, 1.5), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0.3 }), lamps.length);
        pools.frustumCulled = false;
        lamps.forEach((l, i) => {
            beams.setColorAt(i, c.setHex(l.colour));
            lens.setColorAt(i, c.setHex(l.colour).multiplyScalar(5));
            tmp.position.copy(l.from);
            tmp.rotation.set(0, 0, 0);
            tmp.scale.setScalar(1);
            tmp.updateMatrix();
            lampBody.setMatrixAt(i, tmp.matrix);
            lens.setMatrixAt(i, tmp.matrix);
            aimBeam(beams, i, l.from, l.base, l.spread);
            tmp.position.copy(l.base).setY(0.03);
            tmp.scale.setScalar(l.spread * 1.35);
            tmp.updateMatrix();
            pools.setMatrixAt(i, tmp.matrix);
            pools.setColorAt(i, c.setHex(l.colour));
        });
        scene.add(beams, lampBody, lens);
        scene.add(pools);
        const beamUniforms = (beams.material as THREE.ShaderMaterial).uniforms;
        const aimTo = new THREE.Vector3();

        const dust = moteCloud({ count: mobile ? 500 : 1400, size: new THREE.Vector3(34, 12, 44), centre: new THREE.Vector3(0, 6.5, 0), colour: 0xcfdcff, pointSize: 0.035, opacity: 0.55, seed: 8 });
        scene.add(dust.points);

        // ---- the video wall with the match clock ----
        const board = document.createElement("canvas");
        board.width = 2048;
        board.height = 704;
        const bg = board.getContext("2d")!;
        const boardTex = new THREE.CanvasTexture(board);
        boardTex.colorSpace = THREE.SRGBColorSpace;
        boardTex.anisotropy = 8;
        drawScoreboard(bg, board.width, board.height, 6);
        boardTex.needsUpdate = true;
        const screenMat = new THREE.MeshBasicMaterial({ map: boardTex, color: new THREE.Color(1.5, 1.5, 1.5), toneMapped: true });
        const wall = new THREE.Mesh(new THREE.PlaneGeometry(18, 6.19), screenMat);
        wall.position.set(0, 9.2, -23.85);
        wall.rotation.y = 0;
        const bezel = new THREE.Mesh(new THREE.BoxGeometry(18.6, 6.7, 0.3), new THREE.MeshStandardMaterial({ color: 0x0a0c10, roughness: 0.5, metalness: 0.6 }));
        bezel.position.set(0, 9.2, -24.15);
        const frameLed = new Parts();
        frameLed.box(18.8, 0.06, 0.05, 0xbfd4ff, [0, 12.6, -23.95]);
        frameLed.box(18.8, 0.06, 0.05, 0xbfd4ff, [0, 5.8, -23.95]);
        frameLed.box(0.06, 6.8, 0.05, 0xbfd4ff, [-9.4, 9.2, -23.95]);
        frameLed.box(0.06, 6.8, 0.05, 0xbfd4ff, [9.4, 9.2, -23.95]);
        scene.add(bezel, wall, new THREE.Mesh(frameLed.build(), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })));
        for (const sx of [-1, 1]) {
            const side = new THREE.Mesh(new THREE.PlaneGeometry(9, 3.1), screenMat);
            side.position.set(sx * 14.5, 9.6, -19.5);
            side.rotation.y = -sx * 0.55;
            scene.add(side);
        }
        const wallGlow = new THREE.PointLight(0x9fb4ff, 60, 30, 1.8);
        wallGlow.position.set(0, 8, -19);
        const redLight = new THREE.PointLight(0xff3a48, 24, 14, 1.8);
        redLight.position.set(0, 2.6, -5.8);
        const blueLight = new THREE.PointLight(0x3a68ff, 24, 14, 1.8);
        blueLight.position.set(0, 2.6, 5.8);
        scene.add(wallGlow, redLight, blueLight);

        // ---- light ----
        const sun = new THREE.Vector3(0.18, 1, 0.22);
        const light = sunlight(scene, { dir: sun, color: 0xe4ecff, intensity: 2.5, sky: 0x8aa0d4, ground: 0x1c2029, ambient: 0.5, shadow: 7, mobile });

        // ---- the flight ----
        const path = pathThrough(
            [
                [-5.0, 12, 36],
                [-3.4, 8.8, 26],
                [-1.4, 6.2, 17],
                [0.3, 4.4, 10.4],
                [0.1, 2.0, 5.8],
                [-0.1, 0.8, 2.4],
                [0.15, 0.62, -1.2],
                [0.0, 0.95, -4.6],
                [-0.1, 1.7, -6.95],
                [0.1, 3.2, -9.5],
                [0.3, 5.0, -11.6],
                [1.0, 6.9, -13.5],
                [1.3, 8.5, -15.0],
            ],
            0.5,
        );
        // The hero robot, number 3256, scores as the laptop flies past it: its moves follow the scroll, not the clock.
        let heroC = 0.6;
        for (let i = 0, best = 1e9; i <= 400; i++) {
            const d = Math.abs(path.getPointAt(i / 400).z - -6.95);
            if (d < best) {
                best = d;
                heroC = i / 400;
            }
        }
        const keys: [number, number, number, number, number, number][] = [
            // c, back, up, side, ahead, fov
            [0.0, 3.6, 1.9, 1.6, 8, 50],
            [0.2, 2.4, 1.0, -1.1, 5.5, 46],
            [heroC - 0.3, 1.8, 0.5, 0.2, 5, 42],
            [heroC - 0.15, 2.2, 0.5, -0.5, 4.5, 44],
            [heroC, 1.8, 0.4, -0.5, 3, 42],
            [heroC + 0.1, 2.0, 0.5, -0.3, 4, 44],
            [heroC + 0.24, 3.0, 0.5, 1.6, 8, 50],
            [1.0, 3.8, 0.9, 1.9, 10, 54],
        ];
        const cur: Shot = { back: 0, up: 0, side: 0, ahead: 0, fov: 0 };
        const shot = (cc: number): Shot => {
            let i = 0;
            while (i < keys.length - 2 && cc > keys[i + 1][0]) i++;
            const a = keys[i];
            const b = keys[i + 1];
            const k = smooth((cc - a[0]) / (b[0] - a[0]));
            cur.back = a[1] + (b[1] - a[1]) * k;
            cur.up = a[2] + (b[2] - a[2]) * k;
            cur.side = a[3] + (b[3] - a[3]) * k;
            cur.ahead = a[4] + (b[4] - a[4]) * k;
            cur.fov = a[5] + (b[5] - a[5]) * k;
            return cur;
        };

        const hero = agents.find((a) => a.rig.root.children.length > 0 && a.lane === -1.15)!;
        hero.row = 0;
        const heroTier = TIERS.length - 1;
        const heroE = (TIERS[heroTier] + 0.06 - CARRIAGE.low) / CARRIAGE.travel;
        const driveHero = (cc: number, dt: number) => {
            const d = cc - heroC;
            const z = -2.6 + (-7.05 - -2.6) * smooth((d + 0.34) / 0.2);
            let e = 0;
            if (d > -0.14 && d < 0.2) e = d < 0.03 ? heroE * smooth((d + 0.14) / 0.12) : heroE * (1 - smooth((d - 0.08) / 0.12));
            hero.rig.root.position.set(hero.lane, 0.012, z);
            hero.rig.root.rotation.y = Math.PI + Math.sin(cc * 9) * 0.03;
            hero.rig.piece.visible = d < 0.07;
            hero.rig.piece.position.z = 0.12 + 0.5 * smooth((d - 0.01) / 0.06);
            hero.rig.extend(e);
            const de = Math.abs(e - hero.prevE) / Math.max(dt, 1e-3);
            hero.prevE = e;
            for (let j = 0; j < TIERS.length; j++) {
                const idx = hero.row * TIERS.length + j;
                const on = j < heroTier || d >= 0.07 ? 1 : 0;
                if (slotShown[idx] === on) continue;
                slotShown[idx] = on;
                slotPos.set(hero.lane, TIERS[j] + 0.03, -7.8);
                slotMatrix.compose(slotPos, slotQuat, on ? SLOT_ON : SLOT_OFF);
                slots.setMatrixAt(idx, slotMatrix);
                slots.instanceMatrix.needsUpdate = true;
            }
            return de;
        };
        let lastBoard = -1;
        const slotShown = new Int8Array(slots.count).fill(-1);
        const slotMatrix = new THREE.Matrix4();
        const SLOT_ON = new THREE.Vector3(1, 1, 1);
        const SLOT_OFF = new THREE.Vector3(0.0001, 0.0001, 0.0001);
        const slotPos = new THREE.Vector3();
        const slotQuat = new THREE.Quaternion();

        return {
            scene,
            exposure: 1.05,
            path,
            steer: 0.3,
            shot,
            update(f) {
                light.follow(f.laptop);
                const t = f.still ? 9 : f.t;
                timeUniform.value = t;
                beamUniforms.uTime.value = t;
                dust.uniforms.uTime.value = t;
                let motor = 0;
                for (const a of agents) {
                    if (a === hero) continue;
                    const T = a.period;
                    const u = t / T + a.phase;
                    const n = Math.floor(u);
                    const ph = u - n;
                    const k = (n + a.row) % TIERS.length;
                    const eK = (TIERS[k] + 0.06 - CARRIAGE.low) / CARRIAGE.travel;
                    let pos = 0;
                    let e = 0;
                    let pieceZ = 0.12;
                    let carrying = true;
                    if (ph < 0.3) pos = smooth(ph / 0.3);
                    else if (ph < 0.64) pos = 1;
                    else if (ph < 0.94) pos = 1 - smooth((ph - 0.64) / 0.3);
                    if (ph >= 0.3 && ph < 0.44) e = eK * smooth((ph - 0.3) / 0.14);
                    else if (ph >= 0.44 && ph < 0.52) e = eK;
                    else if (ph >= 0.52 && ph < 0.64) e = eK * (1 - smooth((ph - 0.52) / 0.12));
                    if (ph >= 0.44 && ph < 0.5) pieceZ = 0.12 + 0.5 * smooth((ph - 0.44) / 0.06);
                    if (ph >= 0.5 && ph < 0.97) carrying = false;
                    a.rig.piece.visible = carrying;
                    a.rig.piece.position.z = pieceZ;
                    a.rig.extend(e);
                    const swing = Math.sin(pos * Math.PI);
                    a.rig.root.position.set(a.lane + swing * 0.1 * (a.row % 2 ? 1 : -1), 0.012, a.pickup + (a.goal - a.pickup) * pos);
                    a.rig.root.rotation.y = (a.dir > 0 ? 0 : Math.PI) + swing * 0.05 * (a.row % 2 ? 1 : -1);
                    const de = Math.abs(e - a.prevE) / Math.max(f.dt, 1e-3);
                    a.prevE = e;
                    const dx = f.laptop.x - a.rig.root.position.x;
                    const dz = f.laptop.z - a.rig.root.position.z;
                    const dy = f.laptop.y - 1;
                    motor += Math.min(de, 1.2) / (1 + (dx * dx + dz * dz + dy * dy) / 18);
                    for (let j = 0; j < TIERS.length; j++) {
                        const idx = a.row * TIERS.length + j;
                        const on = j < k || (j === k && ph >= 0.5) ? 1 : 0;
                        if (slotShown[idx] === on) continue;
                        slotShown[idx] = on;
                        slotPos.set(a.lane, TIERS[j] + 0.03, a.dir * 7.8);
                        slotMatrix.compose(slotPos, slotQuat, on ? SLOT_ON : SLOT_OFF);
                        slots.setMatrixAt(idx, slotMatrix);
                        slots.instanceMatrix.needsUpdate = true;
                    }
                }
                const hdx = f.laptop.x - hero.rig.root.position.x;
                const hdz = f.laptop.z - hero.rig.root.position.z;
                const hdy = f.laptop.y - 1;
                motor += Math.min(driveHero(f.c, f.dt), 1.2) / (1 + (hdx * hdx + hdz * hdz + hdy * hdy) / 8);
                f.sound.motor(Math.min(1, motor * 1.6));
                if (!f.still) {
                    // Colour washes sweep slowly across the stands.
                    let w = 0;
                    for (let i = 0; i < lamps.length; i++) {
                        const l = lamps[i];
                        if (!l.wash) continue;
                        w++;
                        aimTo.set(l.base.x + Math.sin(t * 0.35 + w * 1.7) * 3.2, 0.05, l.base.z + Math.cos(t * 0.27 + w * 2.3) * 3.2);
                        aimBeam(beams, i, l.from, aimTo, l.spread);
                    }
                    beams.instanceMatrix.needsUpdate = true;
                }
                const tick = Math.floor(t * 2);
                if (tick !== lastBoard) {
                    lastBoard = tick;
                    drawScoreboard(bg, board.width, board.height, t);
                    boardTex.needsUpdate = true;
                }
                return { screen: "robot" };
            },
        };
    },
};
