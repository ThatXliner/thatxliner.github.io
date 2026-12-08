import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Shot } from "../contract";

/** An axis-aligned box from min and max corners. */
export const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) =>
    new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);

/** A horizontal rectangle at height y. */
export const slab = (x0: number, x1: number, z0: number, z1: number, y: number) =>
    new THREE.PlaneGeometry(Math.abs(x1 - x0), Math.abs(z1 - z0)).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, y, (z0 + z1) / 2);

export const merge = (geometries: THREE.BufferGeometry[]) => mergeGeometries(geometries, false)!;

/** World-space planar UVs, `perMetre` repeats per metre, for merged ground patches. */
export function worldUV(g: THREE.BufferGeometry, perMetre: number) {
    const p = g.attributes.position;
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
        uv[i * 2] = p.getX(i) * perMetre;
        uv[i * 2 + 1] = p.getZ(i) * perMetre;
    }
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    return g;
}

const dummy = new THREE.Object3D();
dummy.rotation.order = "YXZ";
/** Queue an instance transform. */
export function put(list: THREE.Matrix4[], x: number, y: number, z: number, ry = 0, sx = 1, sy = sx, sz = sx, rx = 0, rz = 0) {
    dummy.position.set(x, y, z);
    dummy.rotation.set(rx, ry, rz);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    list.push(dummy.matrix.clone());
}

export function instanced(geometry: THREE.BufferGeometry, material: THREE.Material, list: THREE.Matrix4[], colours?: THREE.Color[]) {
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((m, i) => mesh.setMatrixAt(i, m));
    colours?.forEach((c, i) => mesh.setColorAt(i, c));
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    return mesh;
}

type Key = [c: number, back: number, up: number, side: number, ahead: number, fov: number];
/** Camera keyframes eased between, returning one reused Shot. */
export function keyframes(keys: Key[]) {
    const out: Shot = { back: 0, up: 0, side: 0, ahead: 0, fov: 40 };
    return (c: number): Shot => {
        let i = 0;
        while (i < keys.length - 2 && c > keys[i + 1][0]) i++;
        const a = keys[i];
        const b = keys[Math.min(i + 1, keys.length - 1)];
        const t = b[0] === a[0] ? 1 : THREE.MathUtils.smootherstep(c, a[0], b[0]);
        out.back = THREE.MathUtils.lerp(a[1], b[1], t);
        out.up = THREE.MathUtils.lerp(a[2], b[2], t);
        out.side = THREE.MathUtils.lerp(a[3], b[3], t);
        out.ahead = THREE.MathUtils.lerp(a[4], b[4], t);
        out.fov = THREE.MathUtils.lerp(a[5], b[5], t);
        return out;
    };
}

/** A glowing-point cloud (lamps, far lights) with the shared soft sprite. */
export function glowPoints(positions: number[], map: THREE.Texture, size: number, color: number, opacity = 1) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    const m = new THREE.PointsMaterial({ map, size, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    return p;
}
