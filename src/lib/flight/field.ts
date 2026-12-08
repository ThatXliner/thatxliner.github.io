import * as THREE from "three";
import { KEY_H, ROAD_W } from "./road";
import { chapterStart, CHAPTER_LEN, clamp01, inOut, type Frame } from "./timeline";

/**
 * Code met the real world: the road turns to field carpet with white tape, and robot
 * elevators stand along it. Each carriage climbs through the scoring levels as you pass,
 * on a frame wrapped in red or blue bumpers with the team number.
 */
function bumperTexture(colour: string) {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 96;
    const g = c.getContext("2d")!;
    g.fillStyle = colour;
    g.fillRect(0, 0, c.width, c.height);
    // Fabric: fine horizontal weave.
    g.globalAlpha = 0.08;
    g.fillStyle = "#000";
    for (let y = 0; y < c.height; y += 3) g.fillRect(0, y, c.width, 1);
    g.globalAlpha = 1;
    g.fillStyle = "#fff";
    g.font = "800 64px -apple-system, 'Helvetica Neue', Arial, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("3256", c.width / 2, c.height / 2 + 3);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
}

export function createField(scene: THREE.Scene) {
    const start = chapterStart("robot");
    const group = new THREE.Group();
    scene.add(group);

    const tape = new THREE.MeshStandardMaterial({ color: 0xf4f4f2, roughness: 0.8 });
    const edge = new THREE.BoxGeometry(0.05, 0.002, CHAPTER_LEN - 6);
    for (const side of [-1, 1]) {
        const line = new THREE.Mesh(edge, tape);
        line.position.set(side * (ROAD_W / 2 - 0.05), KEY_H + 0.001, -(start + CHAPTER_LEN / 2 + 2));
        line.receiveShadow = true;
        group.add(line);
    }
    const cross = new THREE.BoxGeometry(ROAD_W - 0.1, 0.002, 0.05);
    for (let d = start + 10; d < start + CHAPTER_LEN - 4; d += 9) {
        const line = new THREE.Mesh(cross, tape);
        line.position.set(0, KEY_H + 0.001, -d);
        line.receiveShadow = true;
        group.add(line);
    }

    const aluminium = new THREE.MeshStandardMaterial({ color: 0xc9ccd1, metalness: 1, roughness: 0.32 });
    const darkAl = new THREE.MeshStandardMaterial({ color: 0x24262b, metalness: 0.8, roughness: 0.4 });
    const bumpers = { red: bumperTexture("#c8242f"), blue: bumperTexture("#1f4fbf") };
    const rail = new THREE.BoxGeometry(0.04, 1.3, 0.04);
    const elevators: { carriage: THREE.Group; d: number; side: number; last: number }[] = [];
    let n = 0;
    for (let d = start + 8; d < start + CHAPTER_LEN - 6; d += 9.5) {
        const side = n % 2 ? 1 : -1;
        const robot = new THREE.Group();
        robot.position.set(side * (ROAD_W / 2 + 0.62), KEY_H, -d);
        robot.rotation.y = side * -0.35;
        const bumper = new THREE.MeshStandardMaterial({ map: n % 2 ? bumpers.blue : bumpers.red, roughness: 0.9 });
        // The frame perimeter, wrapped in bumpers.
        for (const [w, dd, x, z, ry] of [
            [0.8, 0.1, 0, 0.36, 0],
            [0.8, 0.1, 0, -0.36, Math.PI],
            [0.62, 0.1, 0.36, 0, Math.PI / 2],
            [0.62, 0.1, -0.36, 0, -Math.PI / 2],
        ] as const) {
            const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, dd), [darkAl, darkAl, darkAl, darkAl, bumper, darkAl]);
            b.position.set(x, 0.07, z);
            b.rotation.y = ry;
            b.castShadow = b.receiveShadow = true;
            robot.add(b);
        }
        const deck = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.03, 0.62), darkAl);
        deck.position.y = 0.06;
        robot.add(deck);
        for (const x of [-0.17, 0.17]) {
            const r = new THREE.Mesh(rail, aluminium);
            r.position.set(x, 0.75, -0.1);
            r.castShadow = true;
            robot.add(r);
        }
        const top = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.04, 0.04), aluminium);
        top.position.set(0, 1.4, -0.1);
        robot.add(top);
        const carriage = new THREE.Group();
        const plate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.03), darkAl);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.02, 0.22), aluminium);
        arm.position.set(0, -0.05, 0.11);
        const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.28, 16).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3ad17a, roughness: 0.6 }));
        roller.position.set(0, -0.03, 0.22);
        carriage.add(plate, arm, roller);
        carriage.position.set(0, 0.25, -0.06);
        carriage.traverse((o) => (o.castShadow = true));
        robot.add(carriage);
        group.add(robot);
        elevators.push({ carriage, d, side, last: 0.25 });
        n++;
    }
    // Arena lights: a row of cool overheads.
    const overhead = new THREE.SpotLight(0xe8f0ff, 0, 9, 0.9, 0.6, 1.2);
    overhead.position.set(0, 3, 0);
    scene.add(overhead, overhead.target);

    const LEVELS = [0.25, 0.5, 0.82, 1.22];
    return {
        /** Returns how fast the carriages are moving, for the motor sound. */
        update(frame: Frame) {
            const near = frame.d > start - 24 && frame.d < start + CHAPTER_LEN + 24;
            group.visible = near;
            overhead.intensity = near ? 30 * clamp01(1 - Math.abs(frame.d - (start + CHAPTER_LEN / 2)) / 46) : 0;
            overhead.position.set(frame.laptop.x, 3, frame.laptop.z - 1);
            overhead.target.position.set(frame.laptop.x, 0, frame.laptop.z - 3);
            if (!near) return 0;
            let motion = 0;
            for (const e of elevators) {
                // Through the levels in steps, holding at each like a driver lining up a score.
                const k = clamp01((frame.d - (e.d - 14)) / 13) * (LEVELS.length - 1);
                const i = Math.min(LEVELS.length - 2, Math.floor(k));
                const y = LEVELS[i] + (LEVELS[i + 1] - LEVELS[i]) * inOut(clamp01((k - i) * 1.6));
                motion += Math.abs(y - e.last);
                e.last = y;
                e.carriage.position.y = y;
            }
            return motion / Math.max(frame.dt, 1e-3);
        },
    };
}
