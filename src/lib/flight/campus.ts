import * as THREE from "three";
import { CODE_LINES, ROAD_W, tokenColour, tokens } from "./road";
import { chapterStart, CHAPTER_LEN, clamp01, smooth, type Frame } from "./timeline";

/**
 * Building for my school: the code on the road stands up into buildings. Each floor is
 * one line of code, as long as the line and set in by its indentation, coloured by its
 * first word. Buildings ahead of you go up floor by floor as you approach.
 */
const FLOOR = 0.034;
const GAP = 0.01;
const CHAR = 0.011;

interface Tower {
    d: number;
    x: number;
    side: number;
    floors: { indent: number; length: number; colour: THREE.Color }[];
    first: number;
}

export function createCampus(scene: THREE.Scene) {
    const start = chapterStart("school");
    const lines = CODE_LINES.filter((l) => l.trim());
    const towers: Tower[] = [];
    let total = 0;
    let n = 0;
    for (let d = start + 4; d < start + CHAPTER_LEN - 6; d += 3.4) {
        for (const side of [-1, 1]) {
            const count = 14 + ((n * 7) % 17) + Math.round(Math.sin(n) * 4);
            const floors = Array.from({ length: count }, (_, i) => {
                const line = lines[(n * 5 + i) % lines.length];
                const indent = line.length - line.trimStart().length;
                // Coloured by a word from the line, picked so neighbouring floors rarely match.
                const words = tokens(line.trim()).filter((t) => t.trim());
                const word = words[(i * 3 + n) % words.length] ?? "";
                return { indent, length: line.trim().length, colour: new THREE.Color(tokenColour(word)) };
            });
            towers.push({ d: d + (side > 0 ? 1.7 : 0), x: side * (ROAD_W / 2 + 0.28 + ((n * 3) % 5) * 0.09), side, floors, first: total });
            total += count;
            n++;
        }
    }

    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ toneMapped: false }), total);
    mesh.frustumCulled = false;
    const dim = new THREE.Color();
    towers.forEach((tower) => tower.floors.forEach((floor, i) => mesh.setColorAt(tower.first + i, dim.copy(floor.colour).multiplyScalar(0.85))));
    scene.add(mesh);

    // The glow they throw on the road.
    const glow = new THREE.PointLight(0x8a7dff, 0, 6, 1.6);
    scene.add(glow);

    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const v = new THREE.Vector3();
    const s = new THREE.Vector3();
    const hidden = new THREE.Matrix4().makeScale(0, 0, 0);

    return {
        update(frame: Frame) {
            const near = frame.d > start - 30 && frame.d < start + CHAPTER_LEN + 30;
            mesh.visible = near;
            glow.intensity = near ? 0.9 * clamp01(1 - Math.abs(frame.d - (start + CHAPTER_LEN / 2)) / 50) : 0;
            glow.position.set(0, 0.8, frame.laptop.z - 3);
            if (!near) return;
            for (const tower of towers) {
                // A building starts going up 26 m before you reach it and tops out as you pass.
                const built = clamp01((frame.d - (tower.d - 26)) / 24) * tower.floors.length;
                tower.floors.forEach((floor, i) => {
                    const grow = smooth(clamp01(built - i));
                    if (grow <= 0) return mesh.setMatrixAt(tower.first + i, hidden);
                    const length = Math.max(3, floor.length) * CHAR;
                    const z = -tower.d - floor.indent * CHAR * 0.5;
                    v.set(tower.x, i * (FLOOR + GAP) + (1 - grow) * -0.06, z - length / 2);
                    s.set(0.2, FLOOR * grow, length);
                    mesh.setMatrixAt(tower.first + i, m4.compose(v, q, s));
                });
            }
            mesh.instanceMatrix.needsUpdate = true;
        },
    };
}
