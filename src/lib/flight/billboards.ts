import * as THREE from "three";
import { ROAD_W } from "./road";
import { chapterStart, CHAPTER_LEN, clamp01, easeOut, type Frame } from "./timeline";

/**
 * An entry became a product: Billion's real screens rise out of the dark on both sides
 * of the road, each about three laptops tall.
 */
function phone(image: HTMLImageElement) {
    const W = 620;
    const H = Math.round((W * image.naturalHeight) / image.naturalWidth);
    const pad = 22;
    const c = document.createElement("canvas");
    c.width = W + pad * 2;
    c.height = H + pad * 2;
    const g = c.getContext("2d")!;
    const r = 86;
    g.fillStyle = "#0b0b0d";
    g.beginPath();
    g.roundRect(0, 0, c.width, c.height, r + pad);
    g.fill();
    g.strokeStyle = "rgba(255,255,255,0.18)";
    g.lineWidth = 3;
    g.stroke();
    g.save();
    g.beginPath();
    g.roundRect(pad, pad, W, H, r);
    g.clip();
    g.drawImage(image, pad, pad, W, H);
    g.restore();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return { tex, aspect: c.width / c.height };
}

const load = (src: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.decoding = "async";
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error(`Couldn't load ${src}`));
        img.src = src;
    });

export async function createBillboards(scene: THREE.Scene, sources: string[]) {
    const start = chapterStart("billion");
    const screens = await Promise.all(sources.map(async (src) => phone(await load(src))));
    const group = new THREE.Group();
    scene.add(group);
    const boards: { mesh: THREE.Mesh; d: number; rest: number }[] = [];
    let n = 0;
    for (let d = start + 9; d < start + CHAPTER_LEN - 8; d += 7) {
        const side = n % 2 ? 1 : -1;
        const { tex, aspect } = screens[n % screens.length];
        const height = 0.9;
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(height * aspect, height), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }));
        mesh.position.set(side * (ROAD_W / 2 + 0.55), 0, -d);
        mesh.rotation.y = side * -0.55;
        group.add(mesh);
        boards.push({ mesh, d, rest: height / 2 + 0.06 });
        n++;
    }
    // Their light on the road.
    const spill = new THREE.PointLight(0x9db4ff, 0, 5, 1.4);
    scene.add(spill);

    return {
        update(frame: Frame) {
            const near = frame.d > start - 24 && frame.d < start + CHAPTER_LEN + 20;
            group.visible = near;
            spill.intensity = near ? 1.2 * clamp01(1 - Math.abs(frame.d - (start + CHAPTER_LEN / 2)) / 44) : 0;
            spill.position.set(0, 0.6, frame.laptop.z - 2.5);
            if (!near) return;
            for (const b of boards) {
                const rise = easeOut(clamp01((frame.d - (b.d - 22)) / 12));
                b.mesh.position.y = b.rest - (1 - rise) * 1.1;
                (b.mesh.material as THREE.MeshBasicMaterial).opacity = rise;
            }
        },
    };
}
