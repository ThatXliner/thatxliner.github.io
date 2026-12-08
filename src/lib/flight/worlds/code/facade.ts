import * as THREE from "three";
import { ATLAS_METRES } from "./atlas";

export interface Slab {
    x: number;
    z: number;
    w: number;
    d: number;
    y0: number;
    y1: number;
    yaw?: number;
    /** Overall glow, around 1. */
    bright?: number;
    tint?: readonly [number, number, number];
    /** Where on the code sheet the wall starts, metres. */
    u?: number;
    v?: number;
    roof?: readonly [number, number, number] | null;
    /** Also close the underside, for things seen from below. */
    underside?: boolean;
}

const FACES = [
    { px: -1, pz: 1, rx: 1, rz: 0, nx: 0, nz: 1, wide: "w", shade: 1 },
    { px: 1, pz: -1, rx: -1, rz: 0, nx: 0, nz: -1, wide: "w", shade: 0.55 },
    { px: 1, pz: 1, rx: 0, rz: -1, nx: 1, nz: 0, wide: "d", shade: 0.85 },
    { px: -1, pz: -1, rx: 0, rz: 1, nx: -1, nz: 0, wide: "d", shade: 0.7 },
] as const;
const DARK = [0.012, 0.014, 0.03] as const;

class Buffers {
    pos: number[] = [];
    col: number[] = [];
    uv: number[] = [];
    idx: number[] = [];
    quad(p: number[][], c: number[][], uv?: number[][]) {
        const n = this.pos.length / 3;
        for (let i = 0; i < 4; i++) {
            this.pos.push(...p[i]);
            this.col.push(...c[i]);
            if (uv) this.uv.push(...uv[i]);
        }
        this.idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
    geometry(withUv: boolean) {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
        g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
        if (withUv) g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
        g.setIndex(this.idx);
        g.computeBoundingSphere();
        return g;
    }
}

/**
 * Boxes whose walls are windows onto the code sheet, merged into one draw. Roofs, ledges and
 * undersides go in a second, plain geometry.
 */
export class Slabs {
    private walls = new Buffers();
    private plain = new Buffers();

    add(s: Slab) {
        const yaw = s.yaw ?? 0;
        const cos = Math.cos(yaw);
        const sin = Math.sin(yaw);
        const bright = s.bright ?? 1;
        const tint = s.tint ?? [1, 1, 1];
        const u0 = s.u ?? 0;
        const v0 = s.v ?? 0;
        const hx = s.w / 2;
        const hz = s.d / 2;
        const at = (lx: number, lz: number, y: number) => [s.x + lx * cos + lz * sin, y, s.z - lx * sin + lz * cos];
        const shade = (y: number, k: number) => {
            const g = (0.5 + 0.5 * THREE.MathUtils.smoothstep(y, 0, 24)) * bright * k;
            return [tint[0] * g, tint[1] * g, tint[2] * g];
        };
        for (const f of FACES) {
            const width = f.wide === "w" ? s.w : s.d;
            const wx = f.nx * cos + f.nz * sin;
            const wz = -f.nx * sin + f.nz * cos;
            const k = 0.55 + 0.6 * Math.max(0, wx * -0.5 + wz * 0.7);
            const p0x = f.px * hx;
            const p0z = f.pz * hz;
            const p1x = p0x + f.rx * width;
            const p1z = p0z + f.rz * width;
            this.walls.quad(
                [at(p0x, p0z, s.y0), at(p1x, p1z, s.y0), at(p1x, p1z, s.y1), at(p0x, p0z, s.y1)],
                [shade(s.y0, k), shade(s.y0, k), shade(s.y1, k), shade(s.y1, k)],
                [
                    [u0 / ATLAS_METRES, (v0 + s.y0) / ATLAS_METRES],
                    [(u0 + width) / ATLAS_METRES, (v0 + s.y0) / ATLAS_METRES],
                    [(u0 + width) / ATLAS_METRES, (v0 + s.y1) / ATLAS_METRES],
                    [u0 / ATLAS_METRES, (v0 + s.y1) / ATLAS_METRES],
                ],
            );
        }
        if (s.roof !== null) {
            const c = [...(s.roof ?? DARK)];
            this.plain.quad([at(-hx, -hz, s.y1), at(-hx, hz, s.y1), at(hx, hz, s.y1), at(hx, -hz, s.y1)], [c, c, c, c]);
        }
        if (s.underside) {
            const c = [...DARK];
            this.plain.quad([at(-hx, -hz, s.y0), at(hx, -hz, s.y0), at(hx, hz, s.y0), at(-hx, hz, s.y0)], [c, c, c, c]);
        }
    }

    /** A dark spar with no windows: antennas, masts. */
    spar(x: number, z: number, w: number, y0: number, y1: number) {
        const c = [0.02, 0.022, 0.04];
        const hw = w / 2;
        const corners = [[-hw, -hw], [hw, -hw], [hw, hw], [-hw, hw]];
        for (let i = 0; i < 4; i++) {
            const a = corners[i];
            const b = corners[(i + 1) % 4];
            this.plain.quad([[x + a[0], y0, z + a[1]], [x + b[0], y0, z + b[1]], [x + b[0], y1, z + b[1]], [x + a[0], y1, z + a[1]]], [c, c, c, c]);
        }
    }

    walls_() {
        return this.walls.geometry(true);
    }
    plain_() {
        return this.plain.geometry(false);
    }
}
