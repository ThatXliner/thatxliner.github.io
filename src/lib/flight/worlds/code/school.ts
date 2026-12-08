import * as THREE from "three";
import { canvasTexture, random } from "../kit";
import { haze, lamps } from "./city";

/** Warm windows in a grid on stucco, as a colour map and a matching glow map. */
function windows(cols: number, rows: number, seed: number, opts: { door?: boolean; lit?: number } = {}) {
    const rand = random(seed);
    const W = 128 * cols;
    const H = 128 * rows + 64;
    const cells: boolean[] = [];
    for (let i = 0; i < cols * rows; i++) cells.push(rand() < (opts.lit ?? 0.8));
    const paint = (glow: boolean) => (g: CanvasRenderingContext2D) => {
        g.fillStyle = glow ? "#000" : "#d9c6a6";
        g.fillRect(0, 0, W, H);
        if (!glow) {
            g.fillStyle = "rgba(90,70,50,0.18)";
            g.fillRect(0, H - 40, W, 40);
        }
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                if (opts.door && r === rows - 1 && c === Math.floor(cols / 2)) continue;
                const x = c * 128 + 30;
                const y = r * 128 + 22;
                const lit = cells[r * cols + c];
                g.fillStyle = glow ? (lit ? "#ffcf8c" : "#000") : lit ? "#ffd9a0" : "#3a4258";
                g.fillRect(x, y, 68, 92);
                g.fillStyle = glow ? "#000" : "#7a6650";
                g.fillRect(x + 32, y, 4, 92);
                g.fillRect(x, y + 44, 68, 4);
                g.fillRect(x - 4, y + 92, 76, 8);
            }
        }
        if (opts.door) {
            const x = Math.floor(cols / 2) * 128 + 22;
            g.fillStyle = glow ? "#ffe0a8" : "#ffe0a8";
            g.beginPath();
            g.roundRect(x, H - 64 - 128 + 24, 84, 168, [42, 42, 0, 0]);
            g.fill();
            g.fillStyle = glow ? "#000" : "#6a4c36";
            g.fillRect(x + 40, H - 64 - 128 + 60, 4, 132);
        }
    };
    return { map: canvasTexture(W, H, paint(false)), glow: canvasTexture(W, H, paint(true)) };
}

function clockFace() {
    return canvasTexture(256, 256, (g) => {
        g.fillStyle = "#fff1d6";
        g.beginPath();
        g.arc(128, 128, 120, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = "#3b2f26";
        g.lineWidth = 8;
        g.stroke();
        g.fillStyle = "#3b2f26";
        for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2;
            g.fillRect(128 + Math.sin(a) * 96 - 3, 128 - Math.cos(a) * 96 - 3, 6, 6);
        }
        g.lineCap = "round";
        g.lineWidth = 9;
        g.beginPath();
        g.moveTo(128, 128);
        g.lineTo(128 - 30, 128 - 34);
        g.stroke();
        g.lineWidth = 6;
        g.beginPath();
        g.moveTo(128, 128);
        g.lineTo(128 + 6, 128 - 76);
        g.stroke();
    });
}

/** A triangular prism: a gabled roof, ridge along x. */
function gable(w: number, h: number, length: number) {
    const a = [-length / 2, 0, -w / 2];
    const b = [-length / 2, 0, w / 2];
    const c = [-length / 2, h, 0];
    const d = [length / 2, 0, -w / 2];
    const e = [length / 2, 0, w / 2];
    const f = [length / 2, h, 0];
    const tri = (p: number[][]) => p.flat();
    const pos = [...tri([b, a, c]), ...tri([d, e, f]), ...tri([a, d, f]), ...tri([a, f, c]), ...tri([e, b, c]), ...tri([e, c, f])];
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
}

/**
 * A school at dusk: a long two-storey hall with a clock tower, a lit door under a portico,
 * a lawn with a flagpole and trees. Local +z is the front; it spans 22 x 22 m, a city block.
 */
export function school(seed: number) {
    const rand = random(seed);
    const group = new THREE.Group();
    const stucco = (map: THREE.Texture, glow: THREE.Texture) => new THREE.MeshStandardMaterial({ map, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: 1.0, roughness: 0.9 });
    const plain = new THREE.MeshStandardMaterial({ color: 0xd8c6a8, roughness: 0.95 });
    const slate = new THREE.MeshStandardMaterial({ color: 0x3a3e58, roughness: 0.8 });

    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(22, 22).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x24402e }));
    lawn.position.y = 0.04;
    lawn.receiveShadow = true;
    const path = new THREE.Mesh(new THREE.PlaneGeometry(3, 9).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xb8a68a, emissive: 0x3a2a1a }));
    path.position.set(0, 0.06, 6.6);
    group.add(lawn, path);

    // The hall.
    const front = windows(8, 2, seed, { door: true, lit: 0.85 });
    const back = windows(8, 2, seed + 1, { lit: 0.4 });
    const side = windows(4, 2, seed + 2, { lit: 0.7 });
    const faces = [side, side, null, null, front, back].map((t) => (t ? stucco(t.map, t.glow) : plain));
    const hall = new THREE.Mesh(new THREE.BoxGeometry(20, 7.4, 9), faces);
    hall.position.set(0, 3.7, -3.5);
    const roof = new THREE.Mesh(gable(10.6, 3.2, 20.8), slate);
    roof.position.set(0, 7.4, -3.5);
    group.add(hall, roof);

    // Clock tower over the door.
    const tower = new THREE.Mesh(new THREE.BoxGeometry(4.4, 10, 4.4), plain);
    tower.position.set(0, 12.4, 0.6);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(3.5, 4.4, 4).rotateY(Math.PI / 4), slate);
    cap.position.set(0, 19.6, 0.6);
    const face = new THREE.Mesh(new THREE.CircleGeometry(1.35, 32), new THREE.MeshBasicMaterial({ map: clockFace(), toneMapped: false }));
    face.position.set(0, 14, 2.82);
    const glowFace = new THREE.Mesh(new THREE.CircleGeometry(2.4, 32), new THREE.MeshBasicMaterial({ color: 0xffb86c, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false }));
    glowFace.position.set(0, 14, 2.85);
    group.add(tower, cap, face, glowFace);

    // Portico.
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(6, 0.3, 2.6), plain);
    canopy.position.set(0, 3.7, 3.1);
    group.add(canopy);
    for (const x of [-2.5, -0.9, 0.9, 2.5]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 3.6, 10), plain);
        col.position.set(x, 1.8, 4.2);
        group.add(col);
    }

    // Flagpole.
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 9, 8), new THREE.MeshStandardMaterial({ color: 0xcfd2dc, metalness: 0.6, roughness: 0.4 }));
    pole.position.set(7.5, 4.5, 7.5);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.15), new THREE.MeshStandardMaterial({ color: 0x2f4fd0, side: THREE.DoubleSide, roughness: 0.9, emissive: 0x0a1030 }));
    flag.position.set(7.5, 8.2, 8.4);
    flag.rotation.y = Math.PI / 2;
    group.add(pole, flag);

    // Trees round the lawn.
    const spots: [number, number][] = [];
    for (const x of [-9, -6.4, 6.4, 9]) spots.push([x, 5.5 + rand() * 3]);
    for (const x of [-8.4, -3.8, 3.8, 8.4]) spots.push([x, 9.5 + rand()]);
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.2, 2.6, 6).translate(0, 1.3, 0), new THREE.MeshStandardMaterial({ color: 0x3a2a22, roughness: 1 }), spots.length);
    const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x2f5a3a, roughness: 1, flatShading: true }), spots.length * 2);
    const m = new THREE.Object3D();
    spots.forEach(([x, z], i) => {
        const s = 1.2 + rand() * 0.7;
        m.position.set(x, 0, z);
        m.scale.setScalar(1);
        m.updateMatrix();
        trunks.setMatrixAt(i, m.matrix);
        for (let k = 0; k < 2; k++) {
            m.position.set(x + (k ? 0.5 : -0.3), 3.4 + k * 0.9, z + (k ? -0.3 : 0.2));
            m.scale.set(s * (1 - k * 0.25), s * 0.85, s * (1 - k * 0.25));
            m.updateMatrix();
            crowns.setMatrixAt(i * 2 + k, m.matrix);
        }
    });
    trunks.castShadow = crowns.castShadow = true;
    group.add(trunks, crowns);

    // Lamps along the path, with their glow.
    const lampPts = [-1.9, 1.9].flatMap((x) => [4.5, 8, 11].map((z) => ({ x, z: z - 0 })));
    for (const l of lamps(lampPts, 3.2)) group.add(l);
    group.add(haze([{ at: new THREE.Vector3(0, 12, 5), size: 14, colour: new THREE.Color(0xffa860).multiplyScalar(0.6) }], 0.5, true));
    group.traverse((o) => {
        if (o instanceof THREE.Mesh) o.receiveShadow = true;
    });
    return group;
}

/** A floodlit field, for the block beside the school. */
export function field() {
    const group = new THREE.Group();
    const tex = canvasTexture(512, 512, (g, w) => {
        g.fillStyle = "#1d4030";
        g.fillRect(0, 0, w, w);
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
    for (const l of lamps(posts, 11)) group.add(l);
    return group;
}

/** A small park of trees on a lawn, for the block across from the school. */
export function park(seed: number) {
    const rand = random(seed);
    const group = new THREE.Group();
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(22, 22).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x1f3a2a }));
    lawn.position.y = 0.04;
    group.add(lawn);
    const n = 18;
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.24, 3, 6).translate(0, 1.5, 0), new THREE.MeshStandardMaterial({ color: 0x3a2a22, roughness: 1 }), n);
    const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x2c5638, roughness: 1, flatShading: true }), n * 2);
    const m = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
        const x = (rand() - 0.5) * 19;
        const z = (rand() - 0.5) * 19;
        const s = 1.6 + rand() * 1.4;
        m.position.set(x, 0, z);
        m.scale.set(1, s / 2, 1);
        m.updateMatrix();
        trunks.setMatrixAt(i, m.matrix);
        for (let k = 0; k < 2; k++) {
            m.position.set(x + (k - 0.5) * 0.5, s * 1.5 + k * 0.7, z);
            m.scale.set(s, s * 0.85, s);
            m.updateMatrix();
            crowns.setMatrixAt(i * 2 + k, m.matrix);
        }
    }
    group.add(trunks, crowns);
    return group;
}
