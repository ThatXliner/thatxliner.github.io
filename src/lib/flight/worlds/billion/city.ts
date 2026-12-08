import * as THREE from "three";
import { canvasTexture, random } from "../kit";
import { glowPoints } from "./common";

/** A city at dusk: boxes whose windows are lit procedurally, avenues of lamps, a plaza for the capitol to stand on. */
export function buildCity(opts: { mobile: boolean; plazaY: number; clearX: number; clearZ: [number, number] }) {
    const group = new THREE.Group();
    const rand = random(404);
    const reach = opts.mobile ? 330 : 520;
    const cell = 26;

    const ground = new THREE.Mesh(new THREE.CircleGeometry(900, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1b1a22, roughness: 1 }));
    ground.position.y = opts.plazaY - 0.12;
    ground.receiveShadow = true;
    group.add(ground);

    const plazaTex = canvasTexture(
        512,
        512,
        (g, w) => {
            g.fillStyle = "#7d766c";
            g.fillRect(0, 0, w, w);
            const r = random(5);
            for (let y = 0; y < 8; y++) {
                for (let x = 0; x < 8; x++) {
                    const k = 0.9 + r() * 0.18;
                    g.fillStyle = `rgb(${125 * k | 0},${118 * k | 0},${108 * k | 0})`;
                    g.fillRect((x * w) / 8 + 2, (y * w) / 8 + 2, w / 8 - 4, w / 8 - 4);
                }
            }
        },
        { repeat: [14, 16] },
    );
    const plaza = new THREE.Mesh(new THREE.PlaneGeometry(112, 128).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: plazaTex, roughness: 0.85 }));
    plaza.position.set(0, opts.plazaY - 0.02, 62);
    plaza.receiveShadow = true;
    group.add(plaza);

    // Buildings, each a box; windows are drawn in the shader from world position.
    const spots: { x: number; z: number; w: number; d: number; h: number; tint: number }[] = [];
    for (let gx = -reach; gx <= reach; gx += cell) {
        for (let gz = -reach - 140; gz <= reach; gz += cell) {
            const x = gx + (rand() - 0.5) * 3;
            const z = gz + (rand() - 0.5) * 3;
            const inClear = Math.abs(x) < opts.clearX && z > opts.clearZ[0] && z < opts.clearZ[1];
            if (inClear || Math.hypot(x, z + 60) > reach || rand() < 0.1) continue;
            const dist = Math.hypot(x, z + 60);
            const tall = Math.pow(rand(), 2.4);
            const corridor = z < -100 && Math.abs(x) < 70;
            const h = corridor ? 7 + tall * 16 : 8 + tall * 30 * (0.5 + Math.min(1, dist / 300));
            spots.push({ x, z, w: 12 + rand() * 7, d: 12 + rand() * 7, h, tint: rand() });
        }
    }
    const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.05, envMapIntensity: 0.18 });
    mat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vWP; varying vec3 vWN;")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nvec4 wp4 = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nwp4 = instanceMatrix * wp4;\n#endif\nvWP = (modelMatrix * wp4).xyz; vWN = normal;");
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vWP; varying vec3 vWN;\nfloat hsh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }")
            .replace(
                "#include <emissivemap_fragment>",
                /* glsl */ `#include <emissivemap_fragment>
                {
                    float horiz = abs(vWN.x) > 0.5 ? vWP.z : vWP.x;
                    vec2 cellv = vec2(horiz / 2.6, vWP.y / 3.4);
                    vec2 id = floor(cellv);
                    vec2 f = fract(cellv);
                    float win = step(0.26, f.x) * step(f.x, 0.74) * step(0.3, f.y) * step(f.y, 0.72);
                    win *= step(abs(vWN.y), 0.5) * step(3.0, vWP.y);
                    float bid = hsh(floor(vWP.xz / 30.0));
                    float lit = step(0.5 - 0.25 * bid, hsh(id * vec2(1.3, 1.7) + bid * 40.0));
                    float warm = hsh(id + 7.0);
                    totalEmissiveRadiance += mix(vec3(1.0, 0.66, 0.36), vec3(0.75, 0.82, 1.0), step(0.86, warm)) * win * lit * (0.7 + 0.8 * warm);
                }`,
            );
    };
    const buildings = new THREE.InstancedMesh(geo, mat, spots.length);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    spots.forEach((s, i) => {
        dummy.position.set(s.x, opts.plazaY - 0.1, s.z);
        dummy.scale.set(s.w, s.h, s.d);
        dummy.updateMatrix();
        buildings.setMatrixAt(i, dummy.matrix);
        col.setHSL(0.62 + s.tint * 0.06, 0.2, 0.03 + s.tint * 0.04);
        buildings.setColorAt(i, col);
    });
    group.add(buildings);

    // Lamps down the avenues.
    const lamps: number[] = [];
    const lampCols: number[] = [];
    const warm = new THREE.Color(1.0, 0.7, 0.4);
    for (let a = -reach; a <= reach; a += cell * 2) {
        for (let b = -reach - 140; b <= reach; b += 9) {
            for (const [x, z] of [
                [a + cell / 2, b],
                [b, a + cell / 2],
            ]) {
                if (Math.abs(x) < opts.clearX && z > opts.clearZ[0] && z < opts.clearZ[1]) continue;
                if (Math.hypot(x, z + 60) > reach) continue;
                lamps.push(x, opts.plazaY + 5.2, z);
                warm.toArray(lampCols, lampCols.length);
            }
        }
    }
    // The approach to the portico: two rows of lamps along the plaza.
    const approach = opts.mobile ? 5 : 8;
    for (let i = 0; i < approach; i++) {
        for (const side of [-1, 1]) {
            lamps.push(side * 17, opts.plazaY + 5.0, 14 + i * 11);
            warm.toArray(lampCols, lampCols.length);
        }
    }
    const glow = glowPoints({ positions: new Float32Array(lamps), colors: new Float32Array(lampCols), size: 1.5, fade: 0.0009, maxPx: 7 });
    group.add(glow.points);

    const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.1, 5, 6).translate(0, 2.5, 0), new THREE.MeshStandardMaterial({ color: 0x1a1a1e, roughness: 0.6, metalness: 0.7 }), approach * 2);
    for (let i = 0; i < approach; i++) {
        for (const [k, side] of [-1, 1].entries()) {
            dummy.position.set(side * 17, opts.plazaY, 14 + i * 11);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            poles.setMatrixAt(i * 2 + k, dummy.matrix);
        }
    }
    group.add(poles);

    return { group, glow };
}
