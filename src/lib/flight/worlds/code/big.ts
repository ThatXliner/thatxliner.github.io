import * as THREE from "three";
import type { WorldContext, WorldInstance } from "../contract";
import { canvasTexture, pathThrough } from "../kit";
import { colourise } from "./atlas";
import { DUSK, GLOW, NIGHT, PITCH } from "./city";
import { shotThrough } from "./literal";
import { field, park, school } from "./school";
import { city, skyline } from "./scene";

const clamp01 = THREE.MathUtils.clamp;
const span = (x: number, a: number, b: number) => clamp01((x - a) / (b - a), 0, 1);
const smooth = (t: number) => t * t * (3 - 2 * t);

const ACCENTS = ["#ffcb6b", "#c3e88d", "#89ddff", "#f78c6c", "#c792ea", "#ff8fa3", "#7ee0c3"];
const SNIPPETS = ["def follow(bill):", "    for step in bill.history:", "        yield Event(step)", "const club = new Club();", "club.meet(\"fridays\");", "function join(me) {", "  return members.push(me);", "}", "print(\"hello, world\")", "if (ready) { ship(); }", "class Member:", "    def __init__(self, name):", "        self.name = name"];

function memberScreen(accent: string, seed: number) {
    const tex = canvasTexture(512, 330, (g, w) => {
        g.fillStyle = "#0d0f14";
        g.fillRect(0, 0, w, 330);
        g.fillStyle = accent;
        g.fillRect(0, 0, w, 6);
        g.font = "500 17px ui-monospace, Menlo, monospace";
        for (let i = 0; i < 13; i++) {
            const line = SNIPPETS[(seed * 4 + i) % SNIPPETS.length];
            let x = 26;
            for (const { text, colour } of colourise(line)) {
                g.fillStyle = i % 4 === 0 ? accent : colour;
                g.fillText(text, x, 40 + i * 22);
                x += g.measureText(text).width;
            }
        }
    });
    tex.flipY = false;
    return tex;
}

/** Slots in a V that fans out ahead of the leader, in its frame: x right, y up, z behind (negative is ahead). */
const SLOTS: [number, number, number][] = [
    [-0.78, 0.02, -0.5],
    [0.78, 0.02, -0.5],
    [-1.56, 0.1, -1.05],
    [1.56, 0.1, -1.05],
    [-2.34, 0.2, -1.6],
    [2.34, 0.2, -1.6],
    [0, 0.62, -1.5],
];
const MIDI = [76, 79, 83, 86, 88, 91, 95];
/** The flock are copies of the leader, a little larger so the formation reads from the camera. */
const MEMBER_SCALE = 1.3;
const FIRST = 0.74;
const GAP = 0.03;
const ARRIVE = 0.05;

export async function build(ctx: WorldContext): Promise<WorldInstance> {
    // The path leans toward the school as it passes, then climbs out above the skyline.
    const path = pathThrough([
        [0, 3.4, 10],
        [-2.4, 4, -8],
        [2.6, 5.5, -28],
        [-2.2, 7.5, -46],
        [2.4, 8.5, -64],
        [-1.5, 9, -82],
        [1.2, 8.5, -100],
        [0.5, 8.2, -114],
        [-0.6, 8.6, -126],
        [-2.6, 9.6, -137],
        [-6, 12.6, -147],
        [-10, 17, -154],
        [-14.5, 21.5, -158.5],
        [-19, 30, -161.5],
        [-24, 40, -168],
        [-24, 54, -186],
        [-21, 72, -206],
        [-14, 90, -224],
        [-6, 108, -240],
        [0, 118, -258],
        [0, 122, -276],
    ]);
    // The school stands in the block beside the path where it is halfway along.
    const row = Math.round((path.getPointAt(0.5).z - 18) / PITCH);
    const world = city(ctx, {
        seed: 33,
        look: NIGHT,
        cols: [-9, 8],
        rows: [-14, 2],
        avenue: [30, -520],
        lightDir: new THREE.Vector3(0.5, 0.42, -0.75),
        height: (x, z) => skyline(x, z) * (1 - 0.55 * Math.exp(-(((z - PITCH * row) / 55) ** 2)) * Math.exp(-((x / 80) ** 2))),
        reserve: (i, j) => (i === -1 && (j === row || j === row + 1)) || (i === 0 && j === row),
    });
    const scene = world.scene;
    const hall = school(7);
    hall.group.position.set(-18, 0, PITCH * row + 18);
    hall.group.rotation.y = Math.PI / 2;
    const turf = field();
    turf.position.set(-18, 0, PITCH * (row + 1) + 18);
    const green = park(3);
    green.position.set(18, 0, PITCH * row + 18);
    scene.add(hall.group, turf, green);

    const shot = shotThrough([
        [0, 1.5, 0.35, 0, 3, 46],
        [0.12, 2.4, 0.8, 1.4, 4, 50],
        [0.26, 1.7, 0.4, -1.3, 3, 44],
        [0.38, 2.8, 1.5, 1.0, 4, 54],
        [0.46, 3.0, 0.4, 1.2, 5, 58],
        [0.54, 3.2, 0.3, 0.8, 4, 60],
        [0.62, 3.2, 0.8, 0, 3, 56],
        [0.72, 2.6, 0.9, 0, 2, 54],
        [0.8, 2.0, 0.9, 0.2, 1.9, 52],
        [0.9, 2.1, 1.0, 0, 2.1, 54],
        [1, 2.3, 1.1, 0, 2.3, 56],
    ]);

    // The flock: other laptops that join one at a time above the skyline.
    const members = SLOTS.map((slot, i) => {
        const body = ctx.laptop.copy(memberScreen(ACCENTS[i], i));
        const root = new THREE.Group();
        root.rotation.order = "YXZ";
        root.add(body);
        root.visible = false;
        scene.add(root);
        const side = i % 2 ? 1 : -1;
        return { root, slot: new THREE.Vector3(...slot), from: new THREE.Vector3(side * (6 + i * 0.5), 1.5 + (i % 3) * 1.2, -(14 + i * 2.2)), at: FIRST + i * GAP, landed: false, lastX: 0 };
    });
    const right = new THREE.Vector3();
    const pos = new THREE.Vector3();
    const UP = new THREE.Vector3(0, 1, 0);

    const instance: WorldInstance = {
        scene,
        exposure: 1.05,
        path,
        steer: 1.6,
        halftone: true,
        shot,
        update(f) {
            world.tick(f);
            hall.update(f.t, f.still);
            const c = f.c;
            const toDusk = smooth(span(c, 0.14, 0.38));
            const toGlow = smooth(span(c, 0.6, 0.84));
            instance.exposure = c < 0.5 ? world.grade(NIGHT, DUSK, toDusk) : world.grade(DUSK, GLOW, toGlow);
            world.stars.opacity = 0.8 * (1 - toDusk);

            let joined = 0;
            right.set(-f.heading.z, 0, f.heading.x).normalize();
            for (const [i, m] of members.entries()) {
                const raw = span(c, m.at, m.at + ARRIVE);
                const e = smooth(raw);
                m.root.visible = raw > 0;
                if (raw >= 1) joined++;
                if (raw >= 1 && !m.landed) {
                    m.landed = true;
                    f.sound.chime(MIDI[i]);
                } else if (raw < 1) m.landed = false;
                if (!m.root.visible) continue;
                const lx = THREE.MathUtils.lerp(m.from.x, m.slot.x, e);
                const ly = THREE.MathUtils.lerp(m.from.y, m.slot.y, e);
                const lz = THREE.MathUtils.lerp(m.from.z, m.slot.z, e);
                const bob = f.still ? 0 : Math.sin(f.t * 0.9 + i * 1.7) * 0.006;
                pos.copy(f.laptop).addScaledVector(right, lx).addScaledVector(UP, ly + bob).addScaledVector(f.heading, -lz);
                m.root.position.copy(pos);
                m.root.scale.setScalar(MEMBER_SCALE * smooth(span(raw, 0, 0.12)));
                m.root.rotation.y = Math.atan2(-f.heading.x, -f.heading.z);
                const vx = (lx - m.lastX) / Math.max(f.dt, 1e-3);
                m.lastX = lx;
                m.root.rotation.z = f.still ? 0 : THREE.MathUtils.clamp(-vx * 0.06, -0.3, 0.3) * (1 - e);
                m.root.rotation.x = Math.asin(THREE.MathUtils.clamp(f.heading.y, -1, 1)) - 0.1 - (1 - e) * 0.25;
            }
            if (c < 0.34) return { screen: "code" };
            if (c < 0.66) return { screen: "school" };
            return { screen: "club", joined };
        },
    };
    return instance;
}
