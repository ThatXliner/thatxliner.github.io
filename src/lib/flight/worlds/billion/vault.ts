import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { WorldContext, WorldFrame } from "../contract";
import { canvasTexture, random } from "../kit";
import { clamp, glowPoints } from "./common";
import { AXIS, GRATE_R } from "./hall";
import * as M from "./materials";

/**
 * The server vault under the rotunda: rows of racks in the dark with their status lights
 * going, a floor like black water, and four flags that light up green as they are captured.
 */
export const VAULT = { ceil: -5, floor: -19, z0: -40, z1: -172, half: 38, aisleY: -17.3 };
export const FLAG_NAMES = ["Reverse engineering", "Cryptography", "Binary exploitation", "Web security"];
export const FLAG_Z = [-84, -100, -116, -132];
const GREEN = new THREE.Color(0x3dff8f);
const UNLIT = new THREE.Color(0x2b342f);

function rackTexture() {
    const rand = random(9);
    return canvasTexture(128, 256, (g, w, h) => {
        g.fillStyle = "#14181a";
        g.fillRect(0, 0, w, h);
        const units = 10;
        const uh = h / units;
        for (let i = 0; i < units; i++) {
            const y = i * uh;
            g.fillStyle = "#202629";
            g.fillRect(4, y + 3, w - 8, uh - 5);
            g.fillStyle = "#2c3337";
            g.fillRect(4, y + 3, w - 8, 2);
            g.fillStyle = "#0b0d0e";
            for (let v = 0; v < 14; v++) g.fillRect(w * 0.42 + v * 5, y + uh * 0.3, 2.4, uh * 0.4);
            g.fillStyle = "#3b444a";
            g.fillRect(8, y + uh * 0.35, 12, 3);
            if (rand() < 0.4) g.fillRect(8, y + uh * 0.55, 8, 2);
        }
        g.fillStyle = "rgba(0,0,0,0.5)";
        g.fillRect(0, 0, 3, h);
        g.fillRect(w - 3, 0, 3, h);
    });
}

function rackGlow() {
    const rand = random(12);
    return canvasTexture(128, 256, (g, w, h) => {
        g.fillStyle = "#000";
        g.fillRect(0, 0, w, h);
        const uh = h / 10;
        for (let i = 0; i < 10; i++) {
            g.fillStyle = "rgba(20,80,48,0.55)";
            g.fillRect(4, i * uh + 3, w - 8, 1.5);
            for (let k = 0; k < 3; k++) {
                if (rand() < 0.35) continue;
                const r = rand();
                g.fillStyle = r < 0.7 ? "#3dff8f" : r < 0.9 ? "#3d9bff" : "#ffb04a";
                g.fillRect(8 + k * 6, i * uh + uh * 0.4, 3, 3);
            }
        }
    });
}

function labelTexture(text: string, index: number) {
    return canvasTexture(1024, 160, (g, w, h) => {
        g.font = "500 54px ui-monospace, SFMono-Regular, Menlo, monospace";
        g.textBaseline = "middle";
        g.fillStyle = "#3dff8f";
        g.fillText(`✓ ${text}`, 10, h / 2);
        g.font = "500 30px ui-monospace, SFMono-Regular, Menlo, monospace";
        g.fillStyle = "rgba(61,255,143,0.55)";
        g.textAlign = "right";
        g.fillText(`0${index + 1} / 04`, w - 10, h / 2);
    });
}

function screenTexture() {
    const rand = random(3);
    return canvasTexture(256, 160, (g, w, h) => {
        g.fillStyle = "#04120b";
        g.fillRect(0, 0, w, h);
        g.font = "500 15px ui-monospace, Menlo, monospace";
        g.fillStyle = "#3dff8f";
        for (let i = 0; i < 8; i++) {
            let line = "";
            const n = 8 + Math.floor(rand() * 14);
            for (let k = 0; k < n; k++) line += "0123456789abcdef"[Math.floor(rand() * 16)];
            g.globalAlpha = 0.45 + rand() * 0.5;
            g.fillText(i === 0 ? "$ cat flag.txt" : line, 10, 22 + i * 17);
        }
    });
}

export function buildVault(scene: THREE.Scene, ctx: WorldContext) {
    const mobile = ctx.mobile;
    const group = new THREE.Group();
    scene.add(group);
    const rand = random(1717);
    const dummy = new THREE.Object3D();
    const { ceil, floor, z0, z1, half } = VAULT;
    const midZ = (z0 + z1) / 2;
    const lenZ = z0 - z1;

    // ---- shell: floor mirror and tile, walls, ceiling with the shaft cut through it ----
    const dark = new THREE.MeshStandardMaterial({ color: 0x0d1213, roughness: 0.85, metalness: 0.3 });
    const walls = mergeGeometries([
        new THREE.PlaneGeometry(lenZ, ceil - floor).rotateY(Math.PI / 2).translate(-half, (ceil + floor) / 2, midZ),
        new THREE.PlaneGeometry(lenZ, ceil - floor).rotateY(-Math.PI / 2).translate(half, (ceil + floor) / 2, midZ),
        new THREE.PlaneGeometry(half * 2, ceil - floor).translate(0, (ceil + floor) / 2, z1),
        new THREE.PlaneGeometry(half * 2 + 0.2, ceil - floor).rotateY(Math.PI).translate(0, (ceil + floor) / 2, z0),
    ])!;
    group.add(new THREE.Mesh(walls, dark));

    const floorShape = new THREE.Shape();
    floorShape.moveTo(-half, -z0);
    floorShape.lineTo(half, -z0);
    floorShape.lineTo(half, -z1);
    floorShape.lineTo(-half, -z1);
    floorShape.closePath();
    const floorGeo = new THREE.ShapeGeometry(floorShape);
    const tileTex = canvasTexture(
        256,
        256,
        (g, w) => {
            g.fillStyle = "#171c1e";
            g.fillRect(0, 0, w, w);
            for (let i = 0; i < 4; i++) {
                for (let j = 0; j < 4; j++) {
                    const k = 0.9 + rand() * 0.2;
                    g.fillStyle = `rgb(${24 * k | 0},${29 * k | 0},${31 * k | 0})`;
                    g.fillRect((i * w) / 4 + 2, (j * w) / 4 + 2, w / 4 - 4, w / 4 - 4);
                }
            }
        },
        { repeat: [1 / 2.4, 1 / 2.4] },
    );
    const floorMesh = new THREE.Mesh(floorGeo, new THREE.MeshPhysicalMaterial({ map: tileTex, roughness: 0.4, clearcoat: 0.3, clearcoatRoughness: 0.3, transparent: !mobile, opacity: 0.82 }));
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = floor;
    floorMesh.receiveShadow = true;
    group.add(floorMesh);
    let mirror: Reflector | null = null;
    if (!mobile) {
        mirror = new Reflector(floorGeo, { color: 0x8a9a94, textureWidth: 1024, textureHeight: 1024, clipBias: 0.003, multisample: 2 });
        mirror.rotation.x = -Math.PI / 2;
        mirror.position.y = floor - 0.004;
        group.add(mirror);
    }

    // The ceiling: a slab with the shaft through it.
    const ceilShape = new THREE.Shape();
    ceilShape.moveTo(-half, z1);
    ceilShape.lineTo(half, z1);
    ceilShape.lineTo(half, -30);
    ceilShape.lineTo(-half, -30);
    ceilShape.closePath();
    const hole = new THREE.Path();
    hole.absarc(AXIS.x, AXIS.z, GRATE_R, 0, Math.PI * 2, true);
    ceilShape.holes.push(hole);
    const ceiling = new THREE.Mesh(new THREE.ShapeGeometry(ceilShape, 48).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x0c1112, roughness: 0.6, metalness: 0.5 }));
    ceiling.position.y = ceil;
    ceiling.castShadow = ceiling.receiveShadow = true;
    group.add(ceiling);

    // ---- the shaft down from the hatch ----
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(GRATE_R, GRATE_R, -ceil + 0.3, 48, 1, true).translate(AXIS.x, ceil / 2 + 0.15, AXIS.z), new THREE.MeshStandardMaterial({ color: 0x151b1c, roughness: 0.45, metalness: 0.8, side: THREE.DoubleSide }));
    shaft.castShadow = shaft.receiveShadow = true;
    group.add(shaft);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const RINGS = 6;
    const ringBase = new THREE.Color(0.2, 1.0, 0.55);
    const ringCol = new THREE.Color();
    const rings = new THREE.InstancedMesh(new THREE.TorusGeometry(GRATE_R - 0.05, 0.028, 8, 64).rotateX(Math.PI / 2), ringMat, RINGS);
    for (let i = 0; i < RINGS; i++) {
        rings.setColorAt(i, ringBase);
        dummy.position.set(AXIS.x, -0.4 - i * 0.9, AXIS.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        rings.setMatrixAt(i, dummy.matrix);
    }
    group.add(rings);
    const topLight = new THREE.PointLight(0xffd2a0, 26, 16, 2);
    topLight.position.set(AXIS.x, 3.5, AXIS.z);
    const wellLight = new THREE.PointLight(0x40ff90, 14, 9, 2);
    wellLight.position.set(AXIS.x, -3, AXIS.z);
    scene.add(topLight, wellLight);

    // ---- racks ----
    const aisles = mobile ? [-9, 0, 9] : [-18, -9, 0, 9, 18];
    const zFrom = -46;
    const zTo = mobile ? -120 : -162;
    const pitch = 0.66;
    const perRow = Math.floor((zFrom - zTo) / pitch);
    const rows: { x: number; front: number }[] = [];
    for (const a of aisles) rows.push({ x: a - 3, front: 1 }, { x: a + 3, front: -1 });
    const rackCount = rows.length * perRow;
    const rackTex = rackTexture();
    const racks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.64, 2.3, 0.95), new THREE.MeshStandardMaterial({ map: rackTex, emissiveMap: rackGlow(), emissive: 0xffffff, emissiveIntensity: 1.1, roughness: 0.5, metalness: 0.6 }), rackCount);
    const ledPos: number[] = [];
    const ledCol: number[] = [];
    const ledSeed: number[] = [];
    let n = 0;
    for (const row of rows) {
        for (let i = 0; i < perRow; i++) {
            const z = zFrom - i * pitch - 0.3;
            // a gap in the row now and then, like a missing blade
            dummy.position.set(row.x, floor + 1.15, z);
            dummy.rotation.set(0, row.front > 0 ? Math.PI / 2 : -Math.PI / 2, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            racks.setMatrixAt(n++, dummy.matrix);
            const leds = 5 + Math.floor(rand() * 3);
            for (let k = 0; k < leds; k++) {
                const r = rand();
                if (r < 0.04) continue;
                const col = r < 0.76 ? [0.2, 1.0, 0.42] : r < 0.84 ? [1.0, 0.58, 0.12] : r < 0.97 ? [0.18, 0.5, 1.0] : [1.0, 0.12, 0.1];
                ledPos.push(row.x + row.front * 0.485, floor + 0.28 + Math.floor(rand() * 9) * 0.22 + 0.1, z + (rand() - 0.5) * 0.36);
                ledCol.push(...col);
                ledSeed.push(rand(), rand() < 0.55 ? 0 : 0.25 + rand() * 2.8);
            }
        }
    }
    racks.castShadow = false;
    racks.receiveShadow = true;
    group.add(racks);
    const leds = glowPoints({ positions: new Float32Array(ledPos), colors: new Float32Array(ledCol), seeds: new Float32Array(ledSeed), size: 0.13, fade: 0.01, maxPx: 30 });
    group.add(leds.points);

    // Rails of green light along the floor, structural pillars, cable trays and ceiling strips.
    const stripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 1.3, 0.6) });
    const stripGeo = new THREE.BoxGeometry(0.06, 0.03, -(zTo - zFrom));
    const strips = new THREE.InstancedMesh(stripGeo, stripMat, aisles.length * 2);
    aisles.forEach((a, i) => {
        for (const [k, side] of [-1, 1].entries()) {
            dummy.position.set(a + side * 2.38, floor + 0.02, (zFrom + zTo) / 2);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            strips.setMatrixAt(i * 2 + k, dummy.matrix);
        }
    });
    group.add(strips);
    const lightStrips = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.04, 9), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.22, 0.45, 0.8) }), aisles.length * 14);
    let ls = 0;
    for (const a of aisles) {
        for (let i = 0; i < 14; i++) {
            dummy.position.set(a, ceil - 0.03, zFrom - 6 - i * 12);
            dummy.updateMatrix();
            lightStrips.setMatrixAt(ls++, dummy.matrix);
        }
    }
    lightStrips.count = ls;
    group.add(lightStrips);
    const trays = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 0.12, -(zTo - zFrom)), new THREE.MeshStandardMaterial({ color: 0x1b2123, metalness: 0.8, roughness: 0.4 }), aisles.length);
    aisles.forEach((a, i) => {
        dummy.position.set(a, floor + 3.5, (zFrom + zTo) / 2);
        dummy.updateMatrix();
        trays.setMatrixAt(i, dummy.matrix);
    });
    group.add(trays);
    const pillars = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, ceil - floor, 1.1), dark, 24);
    let pi = 0;
    for (const x of [-27, -13.5 + 0.0, 13.5, 27]) {
        for (let i = 0; i < 6 && pi < 24; i++) {
            dummy.position.set(x, (ceil + floor) / 2, -50 - i * 22);
            dummy.updateMatrix();
            pillars.setMatrixAt(pi++, dummy.matrix);
        }
    }
    pillars.count = pi;
    group.add(pillars);

    // ---- the flags ----
    const poleGeo = new THREE.CylinderGeometry(0.018, 0.018, 2.1, 10).translate(0, 1.05, 0);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x9aa09c, metalness: 0.9, roughness: 0.35 });
    const cloth = new THREE.PlaneGeometry(0.9, 0.58, 28, 14).translate(0.45, 0, 0);
    const timeU = { value: 0 };
    const plinthGeo = new THREE.BoxGeometry(0.62, 0.9, 0.62).translate(0, 0.45, 0);
    const plinthMat = new THREE.MeshStandardMaterial({ color: 0x151b1c, metalness: 0.7, roughness: 0.35 });
    const glowTex = M.glowTexture();
    const screenTex = screenTexture();
    const flags = FLAG_NAMES.map((name, i) => {
        const side = i % 2 ? 1 : -1;
        const root = new THREE.Group();
        root.position.set(side * 1.9, floor, FLAG_Z[i]);
        const stick = new THREE.Mesh(poleGeo, poleMat);
        const base = new THREE.Mesh(plinthGeo, plinthMat);
        stick.position.y = 0.9;
        const material = new THREE.MeshStandardMaterial({ color: UNLIT.clone(), emissive: new THREE.Color(0), roughness: 0.8, side: THREE.DoubleSide });
        material.onBeforeCompile = (shader) => {
            shader.uniforms.time = timeU;
            shader.vertexShader = shader.vertexShader
                .replace("#include <common>", "#include <common>\nuniform float time;")
                .replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat k = position.x / 0.9;\ntransformed.z += sin(position.x * 9.0 - time * 3.2 + position.y * 3.0) * 0.07 * k;\ntransformed.y -= k * k * 0.05;");
        };
        const flag = new THREE.Mesh(cloth, material);
        flag.position.set(0.02, 2.55, 0);
        flag.rotation.y = side > 0 ? Math.PI : 0;
        const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.31), new THREE.MeshBasicMaterial({ map: screenTex, color: new THREE.Color(0.1, 0.1, 0.1), toneMapped: false }));
        screen.position.set(-side * 0.0, 0.86, 0.32);
        screen.rotation.x = -0.9;
        const tag = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.28), new THREE.MeshBasicMaterial({ map: labelTexture(name, i), transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
        tag.position.set(0, 1.5, 0.45);
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: GREEN, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
        halo.scale.setScalar(4.2);
        halo.position.set(0.4 * -side, 2.3, 0);
        root.add(stick, base, flag, screen, tag, halo);
        group.add(root);
        return { material, tag, screen, halo, lit: 0, on: false };
    });

    const size = new THREE.Vector2();
    let captured = 0;
    return {
        group,
        mirror,
        /** Updates the flags and blinking; returns how many flags are captured. */
        update(f: WorldFrame, renderer: THREE.WebGLRenderer, inVault: boolean) {
            const t = f.still ? 0 : f.t;
            timeU.value = t;
            leds.update(renderer, t);
            for (let i = 0; i < RINGS; i++) {
                const k = (((t * 0.55 - i * 0.17) % 1) + 1) % 1;
                ringCol.copy(ringBase).multiplyScalar(0.18 + 1.5 * Math.pow(1 - k, 3));
                rings.setColorAt(i, ringCol);
            }
            if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
            renderer.getDrawingBufferSize(size);
            if (!inVault) return captured;
            let count = 0;
            for (const [i, fl] of flags.entries()) {
                const reached = f.laptop.z < FLAG_Z[i] + 5;
                const released = f.laptop.z > FLAG_Z[i] + 8;
                if (reached && !fl.on) {
                    fl.on = true;
                    f.sound.capture(i);
                } else if (released) fl.on = false;
                fl.lit = clamp(fl.lit + (fl.on ? 1 : -1) * Math.min(f.dt, 0.1) * 2.4, 0, 1);
                if (fl.on) count++;
                fl.material.color.copy(UNLIT).lerp(GREEN, fl.lit * 0.3);
                fl.material.emissive.copy(GREEN).multiplyScalar(fl.lit * 0.38);
                (fl.tag.material as THREE.MeshBasicMaterial).opacity = fl.lit;
                (fl.screen.material as THREE.MeshBasicMaterial).color.setScalar(0.1 + fl.lit * 1.6);
                (fl.halo.material as THREE.SpriteMaterial).opacity = fl.lit * 0.55;
            }
            captured = count;
            return captured;
        },
    };
}
export type Vault = ReturnType<typeof buildVault>;
