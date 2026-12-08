import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { WorldContext, WorldFrame } from "../contract";
import { canvasTexture, random } from "../kit";
import { buildCity } from "./city";
import { glowPoints } from "./common";
import * as M from "./materials";

/** Where the rotunda stands. The oculus, the dome and the floor grate are all on this vertical axis. */
export const AXIS = { x: 0, z: -62 };
export const PLAZA_Y = -0.9;
const R = 20.4;
const DRUM_H = 18;
const OCULUS_R = 4.2;
const NAVE = { half: 12, z0: -3.7, z1: AXIS.z + R, h: 12.5 };
/** The grate in the rotunda floor, when there is one. */
export const GRATE_R = 3.2;

const SUN_DIR = new THREE.Vector3(0.24, 1, 0.06).normalize();
export const SUN_DOWN = SUN_DIR.clone().negate();

/** A box whose texture coordinates are in metres divided by `tile`, so stone courses keep their size. */
export function tiledBox(w: number, h: number, d: number, tile = 4) {
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv;
    const dims = [
        [d, h],
        [d, h],
        [w, d],
        [w, d],
        [w, h],
        [w, h],
    ];
    for (let i = 0; i < uv.count; i++) {
        const f = Math.floor(i / 4);
        uv.setXY(i, (uv.getX(i) * dims[f][0]) / tile, (uv.getY(i) * dims[f][1]) / tile);
    }
    return g;
}

/** A classical column: plinth, base, fluted tapering shaft, flared capital, abacus. Origin at its foot. */
export function columnGeometry(h: number, r: number) {
    const plinth = new THREE.BoxGeometry(r * 3.0, r * 0.5, r * 3.0).translate(0, r * 0.25, 0);
    const base = new THREE.CylinderGeometry(r * 1.22, r * 1.32, r * 0.5, 36).translate(0, r * 0.75, 0);
    const shaftH = h - r * 3.3;
    const shaft = new THREE.CylinderGeometry(r * 0.88, r, shaftH, 72, 10).translate(0, r + shaftH / 2, 0);
    const pos = shaft.attributes.position;
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const f = 1 - 0.04 * (0.5 + 0.5 * Math.cos(Math.atan2(z, x) * 20));
        pos.setXYZ(i, x * f, pos.getY(i), z * f);
    }
    shaft.computeVertexNormals();
    const echinus = new THREE.CylinderGeometry(r * 1.55, r * 0.9, r * 1.5, 36).translate(0, h - r * 1.55, 0);
    const abacus = new THREE.BoxGeometry(r * 3.2, r * 0.8, r * 3.2).translate(0, h - r * 0.4, 0);
    return mergeGeometries([plinth, base, shaft, echinus, abacus])!;
}

export const columnMaterial = () => new THREE.MeshPhysicalMaterial({ color: 0xf0e8da, roughness: 0.34, clearcoat: 0.4, clearcoatRoughness: 0.3, envMapIntensity: 0.9 });

function archShape(w: number, h: number) {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0);
    s.lineTo(w / 2, 0);
    s.lineTo(w / 2, h - w / 2);
    s.absarc(0, h - w / 2, w / 2, 0, Math.PI, false);
    s.lineTo(-w / 2, 0);
    const g = new THREE.ShapeGeometry(s, 16);
    const uv = g.attributes.uv;
    const p = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h);
    return g;
}

export interface HallOptions {
    /** Cut a hatch in the rotunda floor, with two leaves that slide apart. */
    grate: boolean;
}

export function buildHall(scene: THREE.Scene, ctx: WorldContext, opts: HallOptions) {
    const mobile = ctx.mobile;
    const hall = new THREE.Group();
    scene.add(hall);
    scene.environment = ctx.environment;
    scene.environmentIntensity = 0.3;

    const ashlar = M.ashlarTexture(mobile);
    const stone = (tint = 0xffffff, side: THREE.Side = THREE.FrontSide) => new THREE.MeshStandardMaterial({ map: ashlar, color: tint, roughness: 0.88, side });
    const stoneMat = stone();
    const darkStone = stone(0xb9ad9c);
    const marbleWhite = columnMaterial();
    const place = <T extends THREE.Object3D>(o: T, cast = false, receive = true) => {
        o.castShadow = cast;
        o.receiveShadow = receive;
        hall.add(o);
        return o;
    };
    const dummy = new THREE.Object3D();
    const setAt = (mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1) => {
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, ry, 0);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
    };

    // ---- the floor: portico, nave and rotunda as one marble sheet, with a mirror under it ----
    const yI = 62 - Math.sqrt(R * R - NAVE.half * NAVE.half);
    const outline = new THREE.Shape();
    outline.moveTo(-17.5, -4);
    outline.lineTo(17.5, -4);
    outline.lineTo(17.5, 3);
    outline.lineTo(NAVE.half, 3);
    outline.lineTo(NAVE.half, yI);
    const a0 = Math.atan2(yI - 62, NAVE.half);
    outline.absarc(0, 62, R, a0, Math.PI - a0, false);
    outline.lineTo(-NAVE.half, 3);
    outline.lineTo(-17.5, 3);
    outline.closePath();
    if (opts.grate) {
        const hole = new THREE.Path();
        hole.absarc(0, 62, GRATE_R, 0, Math.PI * 2, true);
        outline.holes.push(hole);
    }
    const floorGeo = new THREE.ShapeGeometry(outline, 96);
    const floorTex = M.marbleFloorTexture(mobile);
    floorTex.repeat.set(1 / 8, 1 / 8);
    const floor = new THREE.Mesh(
        floorGeo,
        new THREE.MeshPhysicalMaterial({ map: floorTex, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 0.7, transparent: !mobile, opacity: 0.74 }),
    );
    floor.rotation.x = -Math.PI / 2;
    place(floor, true, true);
    const hiddenInMirror: THREE.Object3D[] = [];
    let mirror: Reflector | null = null;
    if (!mobile) {
        mirror = new Reflector(floorGeo, { color: 0xd8d0c4, textureWidth: 1024, textureHeight: 1024, clipBias: 0.003, multisample: 2 });
        mirror.rotation.x = -Math.PI / 2;
        mirror.position.y = -0.004;
        hall.add(mirror);
        // The floor only needs the hall in its reflection; the city outside would double its draw calls.
        const drawMirror = mirror.onBeforeRender;
        mirror.onBeforeRender = function (this: THREE.Object3D, ...args: Parameters<THREE.Object3D["onBeforeRender"]>) {
            for (const o of hiddenInMirror) o.visible = false;
            drawMirror.apply(this, args);
            for (const o of hiddenInMirror) o.visible = true;
        };
    }
    const medallion = new THREE.Mesh(
        new THREE.RingGeometry(opts.grate ? GRATE_R + 0.05 : 0.01, 9.6, 96),
        new THREE.MeshStandardMaterial({ map: M.medallionTexture(), roughness: 0.22, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }),
    );
    medallion.rotation.x = -Math.PI / 2;
    medallion.position.set(AXIS.x, 0.006, AXIS.z);
    place(medallion);

    // ---- portico and facade ----
    // Static blocks are baked into one mesh per material, to keep draw calls down.
    const stoneParts: THREE.BufferGeometry[] = [];
    const darkParts: THREE.BufferGeometry[] = [];
    const stepParts: THREE.BufferGeometry[] = [];
    const bake = (parts: THREE.BufferGeometry[], g: THREE.BufferGeometry, x: number, y: number, z: number) => {
        g.translate(x, y, z);
        const flat = g.index ? g.toNonIndexed() : g;
        flat.clearGroups();
        parts.push(flat);
    };
    const bakeAll = (parts: THREE.BufferGeometry[], mat: THREE.Material, cast = true) => place(new THREE.Mesh(mergeGeometries(parts)!, mat), cast);
    const bakeInstanced = (list: THREE.InstancedMesh[], mat: THREE.Material, cast: boolean, receive: boolean) => {
        const out: THREE.BufferGeometry[] = [];
        const m = new THREE.Matrix4();
        for (const im of list) {
            for (let i = 0; i < im.count; i++) {
                im.getMatrixAt(i, m);
                out.push(im.geometry.clone().applyMatrix4(m));
            }
        }
        return place(new THREE.Mesh(mergeGeometries(out)!, mat), cast, receive);
    };
    for (let i = 0; i < 3; i++) {
        const top = -0.3 * (i + 1) + 0.0;
        bake(stepParts, tiledBox(37, top - PLAZA_Y, 1.3), 0, (top + PLAZA_Y) / 2, 4.65 + i * 1.3);
    }
    bakeAll(stepParts, stone(0xd8d0c4));
    const facadeH = 13.8;
    for (const side of [-1, 1]) bake(stoneParts, tiledBox(13, facadeH, 1.4), side * 11, facadeH / 2, -3);
    bake(stoneParts, tiledBox(9, 2.8, 1.4), 0, 12.4, -3);
    bake(darkParts, tiledBox(35.4, 2.9, 8.4), 0, 12.35, 0.2);
    const gable = new THREE.Shape();
    gable.moveTo(-17.7, 0);
    gable.lineTo(17.7, 0);
    gable.lineTo(0, 4.6);
    gable.closePath();
    const gableGeo = new THREE.ExtrudeGeometry(gable, { depth: 8.4, bevelEnabled: false });
    {
        const uv = gableGeo.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 4, uv.getY(i) / 4);
    }
    bake(stoneParts, gableGeo, 0, 13.8, -4);
    const porticoCols = new THREE.InstancedMesh(columnGeometry(10.9, 0.85), marbleWhite, 6);
    [-14.5, -9.5, -4.5, 4.5, 9.5, 14.5].forEach((x, i) => setAt(porticoCols, i, x, 0, 3.2));
    // The nave's roof and side walls, from outside.
    const naveLen = NAVE.z0 - NAVE.z1 - 0.2;
    const naveMidZ = (NAVE.z0 + NAVE.z1) / 2;
    for (const side of [-1, 1]) bake(stoneParts, tiledBox(0.9, 13.5, naveLen), side * (NAVE.half + 0.45), 6.75, naveMidZ);
    bake(darkParts, tiledBox(NAVE.half * 2 + 1.8, 1, naveLen), 0, 13.0, naveMidZ);

    // ---- nave interior: coffered ceiling, colonnades, tall windows, banners, lamps ----
    const ceilTex = M.cofferTexture(1, 1, 256, 256);
    ceilTex.repeat.set(NAVE.half * 2 / 3.2, naveLen / 3.2);
    const ceilBump = M.cofferTexture(1, 1, 256, 256, true);
    ceilBump.repeat.copy(ceilTex.repeat);
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(NAVE.half * 2, naveLen).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ map: ceilTex, bumpMap: ceilBump, bumpScale: 3, roughness: 0.8 }));
    ceilTex.wrapS = ceilTex.wrapT = ceilBump.wrapS = ceilBump.wrapT = THREE.RepeatWrapping;
    ceiling.position.set(0, NAVE.h, (NAVE.z0 + NAVE.z1) / 2);
    place(ceiling);

    const bayZ = [-6.45, -12.3, -18.5, -24.7, -30.9, -37.1];
    const colZ = [-9.2, -15.4, -21.6, -27.8, -34, -40.2];
    const naveCols = new THREE.InstancedMesh(columnGeometry(9.6, 0.62), marbleWhite, colZ.length * 2);
    colZ.forEach((z, i) => {
        setAt(naveCols, i * 2, -7.5, 0, z);
        setAt(naveCols, i * 2 + 1, 7.5, 0, z);
    });
    const beamParts: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
        bake(beamParts, tiledBox(1.7, 1.6, naveLen), side * 7.5, 9.6 + 0.8, naveMidZ);
        bake(stoneParts, tiledBox(2.4, 0.5, naveLen), side * 7.5, 11.5, naveMidZ);
        bake(stoneParts, tiledBox(0.2, NAVE.h, naveLen), side * (NAVE.half - 0.1), NAVE.h / 2, naveMidZ);
    }
    bakeAll(beamParts, new THREE.MeshStandardMaterial({ map: ashlar, color: 0xf2eadc, roughness: 0.5 }), false);
    const windowTex = M.windowTexture();
    const windowMat = new THREE.MeshBasicMaterial({ map: windowTex, color: new THREE.Color(1.5, 1.35, 1.2), side: THREE.DoubleSide });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x9a8e7c, roughness: 0.7, side: THREE.DoubleSide });
    const naveWindows = new THREE.InstancedMesh(archShape(2.8, 8.4), windowMat, bayZ.length * 2);
    const naveFrames = new THREE.InstancedMesh(archShape(3.5, 9.1), frameMat, bayZ.length * 2);
    bayZ.forEach((z, i) => {
        for (const [k, side] of [-1, 1].entries()) {
            const ry = side < 0 ? Math.PI / 2 : -Math.PI / 2;
            setAt(naveWindows, i * 2 + k, side * (NAVE.half - 0.2), 2.8, z, ry);
            setAt(naveFrames, i * 2 + k, side * (NAVE.half - 0.22), 2.55, z, ry);
        }
    });

    // Pendant lamps along the nave.
    const lampZ = [-12.3, -24.7, -37.1];
    const lampBulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.32, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 2.2, 1.4) }), lampZ.length);
    const chains = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.02, 0.02, 3, 5), new THREE.MeshStandardMaterial({ color: 0x2b2824, metalness: 0.8, roughness: 0.4 }), lampZ.length);
    const lampLights: THREE.PointLight[] = [];
    lampZ.forEach((z, i) => {
        setAt(lampBulbs, i, 0, 9.2, z);
        setAt(chains, i, 0, 10.9, z);
        const l = new THREE.PointLight(0xffc27d, 38, 20, 2);
        l.position.set(0, 9.0, z);
        scene.add(l);
        lampLights.push(l);
    });
    place(lampBulbs, false, false);
    place(chains, false, false);

    // ---- the rotunda ----
    const gap = 2 * Math.asin(7 / R);
    const drumTex = ashlar.clone();
    drumTex.needsUpdate = true;
    drumTex.repeat.set((2 * Math.PI * R) / 4 * (1 - gap / (2 * Math.PI)), DRUM_H / 4);
    const drum = new THREE.Mesh(
        new THREE.CylinderGeometry(R, R, DRUM_H, 160, 1, true, gap / 2, Math.PI * 2 - gap).translate(AXIS.x, DRUM_H / 2, AXIS.z),
        new THREE.MeshStandardMaterial({ map: drumTex, roughness: 0.88, side: THREE.DoubleSide }),
    );
    drum.material.shadowSide = THREE.DoubleSide;
    place(drum, true);
    bake(stoneParts, tiledBox(14.8, DRUM_H - 11.2, 1.2), 0, (DRUM_H + 11.2) / 2, AXIS.z + R);
    for (const side of [-1, 1]) bake(stoneParts, tiledBox(1.4, 11.4, 2.0), side * 7.4, 5.7, AXIS.z + R - 0.4);
    bakeAll(stoneParts, stoneMat);
    bakeAll(darkParts, darkStone);
    const wainscot = new THREE.Mesh(
        new THREE.CylinderGeometry(R - 0.12, R - 0.12, 1.3, 160, 1, true, gap / 2, Math.PI * 2 - gap).translate(AXIS.x, 0.65, AXIS.z),
        new THREE.MeshPhysicalMaterial({ color: 0x4d5a55, roughness: 0.3, clearcoat: 0.6 }),
    );
    place(wainscot);
    // Entablature ring over the inner colonnade.
    const ringMat = (rx: number, ry: number) => {
        const t = ashlar.clone();
        t.needsUpdate = true;
        t.repeat.set(rx, ry);
        return new THREE.MeshStandardMaterial({ map: t, color: 0xf0e8da, roughness: 0.5, side: THREE.DoubleSide });
    };
    const entab = new THREE.Mesh(new THREE.CylinderGeometry(17.6, 17.6, 1.5, 128, 1, true).translate(AXIS.x, 11.35, AXIS.z), ringMat(28, 0.38));
    place(entab, true);
    const cornice = new THREE.Mesh(new THREE.CylinderGeometry(18.1, 18.1, 0.5, 128, 1, true).translate(AXIS.x, 12.35, AXIS.z), ringMat(28, 0.12));
    place(cornice);
    const ringCols = new THREE.InstancedMesh(columnGeometry(10.6, 0.72), marbleWhite, 16);
    for (let k = 0; k < 16; k++) {
        const a = ((k + 0.5) * Math.PI) / 8;
        setAt(ringCols, k, AXIS.x + 16.5 * Math.sin(a), 0, AXIS.z + 16.5 * Math.cos(a));
    }
    bakeInstanced([porticoCols, naveCols, ringCols], marbleWhite, true, true);

    // Attic windows glowing with the sky.
    const atticWin = new THREE.InstancedMesh(archShape(2.4, 4.2), windowMat, 16);
    const atticFrames = new THREE.InstancedMesh(archShape(3.0, 4.8), frameMat, 16);
    for (let k = 0; k < 16; k++) {
        const a = ((k + 0.5) * Math.PI) / 8;
        const x = AXIS.x + (R - 0.25) * Math.sin(a);
        const z = AXIS.z + (R - 0.25) * Math.cos(a);
        setAt(atticWin, k, x, 13.4, z, a + Math.PI);
        setAt(atticFrames, k, AXIS.x + (R - 0.22) * Math.sin(a), 13.15, AXIS.z + (R - 0.22) * Math.cos(a), a + Math.PI);
    }

    bakeInstanced([naveWindows, atticWin], windowMat, false, false);
    bakeInstanced([naveFrames, atticFrames], frameMat, false, true);

    // The coffered dome, a shell inside and a skin outside, with the oculus open.
    const th0 = Math.asin(OCULUS_R / R);
    const domeTex = M.domeCofferTexture(24, 9, th0, 2048, 2048);
    const domeBump = M.domeCofferTexture(24, 9, th0, 1024, 1024, true);
    const domeInner = new THREE.Mesh(
        new THREE.SphereGeometry(R, 120, 40, 0, Math.PI * 2, th0, Math.PI / 2 - th0).translate(AXIS.x, DRUM_H, AXIS.z),
        new THREE.MeshStandardMaterial({ map: domeTex, bumpMap: domeBump, bumpScale: 6, roughness: 0.82, side: THREE.BackSide }),
    );
    domeInner.material.shadowSide = THREE.DoubleSide;
    place(domeInner, true);
    const Ro = R + 0.7;
    const domeOuter = new THREE.Mesh(
        new THREE.SphereGeometry(Ro, 120, 40, 0, Math.PI * 2, Math.asin(OCULUS_R / Ro), Math.PI / 2 - Math.asin(OCULUS_R / Ro)).translate(AXIS.x, DRUM_H, AXIS.z),
        new THREE.MeshStandardMaterial({ color: 0x7d8f86, roughness: 0.42, metalness: 0.55, envMapIntensity: 1.1 }),
    );
    domeOuter.material.shadowSide = THREE.DoubleSide;
    place(domeOuter, true);
    const rimY = DRUM_H + Math.sqrt(R * R - OCULUS_R * OCULUS_R) + 0.35;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(OCULUS_R + 0.25, 0.5, 14, 72).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xa78450, roughness: 0.3, metalness: 0.85 }));
    rim.position.set(AXIS.x, rimY, AXIS.z);
    place(rim, true);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(OCULUS_R - 0.05, 0.07, 8, 72).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.1, 2.0) }));
    lip.position.set(AXIS.x, rimY - 0.2, AXIS.z);
    place(lip, false, false);
    const drumCap = new THREE.Mesh(new THREE.CylinderGeometry(Ro + 0.2, Ro + 0.2, 1.4, 128, 1, true).translate(AXIS.x, DRUM_H + 0.1, AXIS.z), ringMat(32, 0.35));
    place(drumCap, true);

    // ---- banners: Billion's real screens, hung long and softly lit ----
    const phones = ctx.images.billionScreens.map((img) => M.phoneTexture(img));
    const aspect = phones[0].aspect;
    const halo = M.haloTexture(aspect);
    type Slot = { x: number; y: number; z: number; ry: number; h: number };
    const slots: Slot[] = [];
    bayZ.forEach((z) => {
        slots.push({ x: -7.32, y: 7.35, z, ry: Math.PI / 2, h: 6.5 }, { x: 7.32, y: 7.35, z, ry: -Math.PI / 2, h: 6.5 });
    });
    for (let k = 1; k < 16; k++) {
        const a = (k * Math.PI) / 8;
        slots.push({ x: AXIS.x + (R - 0.7) * Math.sin(a), y: 7.1, z: AXIS.z + (R - 0.7) * Math.cos(a), ry: a + Math.PI, h: 7.6 });
    }
    const swayTime = { value: 0 };
    const bannerGroups = phones.map((p, gi) => {
        const mine = slots.filter((_, i) => i % phones.length === gi);
        const material = new THREE.MeshStandardMaterial({ map: p.tex, emissiveMap: p.tex, emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.55, side: THREE.DoubleSide, alphaTest: 0.5 });
        material.onBeforeCompile = (shader) => {
            shader.uniforms.uTime = swayTime;
            shader.vertexShader = shader.vertexShader
                .replace("#include <common>", "#include <common>\nuniform float uTime;")
                .replace("#include <begin_vertex>", "#include <begin_vertex>\n#ifdef USE_INSTANCING\ntransformed.z += sin(uTime * 0.7 + instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.43) * 0.09 * (0.5 - position.y);\n#endif");
        };
        const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, mine.length);
        mine.forEach((s, i) => setAt(mesh, i, s.x, s.y, s.z, s.ry, s.h * aspect, s.h, 1));
        place(mesh, false, true);
        return mine;
    });
    const haloMesh = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ map: halo.tex, color: new THREE.Color(0.16, 0.22, 0.4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
        slots.length,
    );
    let hi = 0;
    for (const mine of bannerGroups) {
        for (const s of mine) {
            const back = 0.06;
            setAt(haloMesh, hi++, s.x + Math.sin(s.ry) * -back, s.y, s.z + Math.cos(s.ry) * -back, s.ry, s.h * aspect * halo.scaleX, s.h * halo.scaleY, 1);
        }
    }
    place(haloMesh, false, false);
    hiddenInMirror.push(haloMesh);

    // ---- the beam of light through the oculus, ray-marched through a sheared cylinder, and the dust in it ----
    const beamTop = new THREE.Vector3(AXIS.x, rimY - 0.3, AXIS.z);
    const beamLen = beamTop.y / Math.abs(SUN_DOWN.y);
    const beamUniforms = { uTime: { value: 0 }, uStrength: { value: 1 } };
    const beamFloor = beamTop.clone().addScaledVector(SUN_DOWN, beamLen);
    {
        const sx = SUN_DOWN.x / SUN_DOWN.y;
        const sz = SUN_DOWN.z / SUN_DOWN.y;
        const volGeo = new THREE.CylinderGeometry(OCULUS_R * 1.3, OCULUS_R * 1.3, beamTop.y - 0.01, 40, 1, false).translate(0, (beamTop.y - 0.01) / 2 + 0.01, 0);
        const vp = volGeo.attributes.position;
        for (let i = 0; i < vp.count; i++) {
            const y = vp.getY(i);
            vp.setXYZ(i, AXIS.x + vp.getX(i) + sx * (y - beamTop.y), y, AXIS.z + vp.getZ(i) + sz * (y - beamTop.y));
        }
        const right = new THREE.Vector3().crossVectors(SUN_DOWN, new THREE.Vector3(0, 0, 1)).normalize();
        const up2 = new THREE.Vector3().crossVectors(right, SUN_DOWN).normalize();
        const volume = new THREE.Mesh(
            volGeo,
            new THREE.ShaderMaterial({
                uniforms: { ...beamUniforms, uA: { value: beamTop }, uAxis: { value: SUN_DOWN.clone() }, uR: { value: OCULUS_R }, uL: { value: beamLen }, uRight: { value: right }, uUp2: { value: up2 } },
                defines: { STEPS: mobile ? 10 : 18 },
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
                side: THREE.BackSide,
                vertexShader: "varying vec3 vWP; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vWP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
                fragmentShader: /* glsl */ `
                    uniform float uTime; uniform float uStrength; uniform vec3 uA; uniform vec3 uAxis; uniform float uR; uniform float uL; uniform vec3 uRight; uniform vec3 uUp2;
                    varying vec3 vWP;
                    float h31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
                    float vn(vec3 x) {
                        vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
                        return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
                                   mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
                    }
                    void main() {
                        vec3 ro = cameraPosition;
                        vec3 rd = vWP - ro;
                        float tEnd = length(rd);
                        rd /= tEnd;
                        vec3 o = ro - uA;
                        float od = dot(o, uAxis);
                        float dd = dot(rd, uAxis);
                        vec3 oP = o - uAxis * od;
                        vec3 dP = rd - uAxis * dd;
                        float R = uR * 1.25;
                        float a = dot(dP, dP);
                        float b = dot(oP, dP);
                        float c = dot(oP, oP) - R * R;
                        float disc = b * b - a * c;
                        if (disc <= 0.0 || a < 1e-5) discard;
                        float sq = sqrt(disc);
                        float t0 = max((-b - sq) / a, 0.0);
                        float t1 = min((-b + sq) / a, tEnd);
                        if (t1 <= t0) discard;
                        float dt = (t1 - t0) / float(STEPS);
                        float jit = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
                        float acc = 0.0;
                        for (int i = 0; i < STEPS; i++) {
                            float t = t0 + (float(i) + jit) * dt;
                            vec3 p = o + rd * t;
                            float u = od + dd * t;
                            if (u < 0.0 || u > uL) continue;
                            vec3 q = p - uAxis * u;
                            float r = length(q);
                            float e = uR * 0.09 + 0.012 * u;
                            float core = 1.0 - smoothstep(uR - e, uR + e * 0.6, r);
                            float ang = atan(dot(q, uUp2), dot(q, uRight));
                            float ray = 0.2 + 1.6 * vn(vec3(cos(ang) * 2.6 + 5.0, sin(ang) * 2.6, u * 0.035 + uTime * 0.02));
                            float mist = 0.65 + 0.7 * vn(p * 0.24 + vec3(uTime * 0.035, -uTime * 0.02, uTime * 0.025));
                            float vert = smoothstep(0.0, 4.0, u) * (0.55 + 0.45 * u / uL);
                            acc += core * ray * mist * vert * dt;
                        }
                        float k = 1.0 - exp(-acc * 0.028);
                        vec3 col = mix(vec3(1.0, 0.6, 0.28), vec3(1.0, 0.82, 0.58), k) * k * 0.9 * uStrength;
                        gl_FragColor = vec4(col, 1.0);
                        #include <tonemapping_fragment>
                        #include <colorspace_fragment>
                    }`,
            }),
        );
        volume.renderOrder = 2;
        volume.frustumCulled = false;
        hall.add(volume);
        hiddenInMirror.push(volume);
        // Where it lands: a soft pool of light on the marble.
        const pool = new THREE.Mesh(
            new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({
                map: canvasTexture(256, 256, (g, w) => {
                    const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
                    gr.addColorStop(0, "rgba(255,206,150,0.95)");
                    gr.addColorStop(0.45, "rgba(255,170,100,0.35)");
                    gr.addColorStop(1, "rgba(255,150,80,0)");
                    g.fillStyle = gr;
                    g.fillRect(0, 0, w, w);
                }),
                transparent: true,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
                opacity: 0.4,
                toneMapped: false,
            }),
        );
        pool.scale.set(OCULUS_R * 3.4, 1, OCULUS_R * 3.4);
        pool.position.set(beamFloor.x, 0.02, beamFloor.z);
        pool.renderOrder = 3;
        hall.add(pool);
        hiddenInMirror.push(pool);
    }
    const dustCount = mobile ? 500 : 1800;
    const dustPos = new Float32Array(dustCount * 3);
    const dustSeed = new Float32Array(dustCount);
    {
        const rand = random(808);
        const right = new THREE.Vector3().crossVectors(SUN_DIR, new THREE.Vector3(0, 0, 1)).normalize();
        const up2 = new THREE.Vector3().crossVectors(right, SUN_DIR).normalize();
        const p = new THREE.Vector3();
        for (let i = 0; i < dustCount; i++) {
            if (i < dustCount * 0.78) {
                const r = OCULUS_R * Math.sqrt(rand()) * 1.1;
                const th = rand() * Math.PI * 2;
                p.copy(beamTop).addScaledVector(SUN_DOWN, rand() * beamLen).addScaledVector(right, Math.cos(th) * r).addScaledVector(up2, Math.sin(th) * r);
            } else {
                p.set(AXIS.x + (rand() - 0.5) * 34, 1 + rand() * 24, AXIS.z + (rand() - 0.5) * 34);
            }
            p.toArray(dustPos, i * 3);
            dustSeed[i] = rand();
        }
    }
    const dustMat = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uViewH: { value: 800 }, uA: { value: beamTop }, uD: { value: SUN_DOWN.clone() }, uR: { value: OCULUS_R } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
            uniform float uTime; uniform float uViewH; uniform vec3 uA; uniform vec3 uD; uniform float uR;
            attribute float aPh; varying float vB;
            void main() {
                vec3 p = position + vec3(sin(uTime * 0.13 + aPh * 40.0), cos(uTime * 0.11 + aPh * 23.0) * 0.6 - mod(uTime * 0.03, 4.0) * 0.0, sin(uTime * 0.09 + aPh * 17.0)) * 0.9;
                vec3 q = p - uA;
                float along = dot(q, uD);
                float inBeam = (1.0 - smoothstep(uR * 0.72, uR * 1.08, length(q - uD * along))) * step(0.0, along);
                float tw = 0.6 + 0.4 * sin(uTime * (0.7 + aPh * 1.6) + aPh * 60.0);
                vB = (0.07 + 0.93 * inBeam) * tw;
                vec4 mv = modelViewMatrix * vec4(p, 1.0);
                gl_Position = projectionMatrix * mv;
                gl_PointSize = clamp(0.045 * projectionMatrix[1][1] * uViewH * 0.5 / max(-mv.z, 0.1), 1.0, 7.0);
            }`,
        fragmentShader: /* glsl */ `
            varying float vB;
            void main() {
                float d = length(gl_PointCoord - 0.5) * 2.0;
                float a = clamp(1.0 - d, 0.0, 1.0);
                gl_FragColor = vec4(vec3(1.0, 0.82, 0.58) * vB * 1.6, a * vB);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`,
    });
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
    dustGeo.setAttribute("aPh", new THREE.BufferAttribute(dustSeed, 1));
    const dust = new THREE.Points(dustGeo, dustMat);
    dust.frustumCulled = false;
    hall.add(dust);
    hiddenInMirror.push(dust);

    // ---- the hatch in the rotunda floor, and the shaft under it ----
    const hatch: THREE.Mesh[] = [];
    if (opts.grate) {
        const metal = new THREE.MeshStandardMaterial({ color: 0x2a2f2d, roughness: 0.35, metalness: 0.9 });
        for (const side of [-1, 1]) {
            const parts: THREE.BufferGeometry[] = [];
            parts.push(new THREE.TorusGeometry(GRATE_R + 0.1, 0.07, 8, 48, Math.PI).rotateX(Math.PI / 2).rotateY(side < 0 ? -Math.PI / 2 : Math.PI / 2).translate(0, 0.06, 0));
            parts.push(new THREE.BoxGeometry(0.1, 0.1, 2 * (GRATE_R + 0.1)).translate(0, 0.06, 0));
            for (let b = 0; b < 6; b++) {
                const x = side * (0.3 + b * 0.5);
                const len = 2 * Math.sqrt(Math.max(0.01, (GRATE_R + 0.1) ** 2 - x * x));
                parts.push(new THREE.BoxGeometry(0.1, 0.08, len).translate(x, 0.06, 0));
            }
            const m = new THREE.Mesh(mergeGeometries(parts)!, metal);
            m.position.set(AXIS.x, 0.0, AXIS.z);
            m.userData.side = side;
            m.castShadow = true;
            hall.add(m);
            hatch.push(m);
        }
    }

    // ---- outside: sky, plaza, avenues, the city ----
    let city: ReturnType<typeof buildCity>;
    city = buildCity({ mobile, plazaY: PLAZA_Y, clearX: 48, clearZ: [-115, 78] });
    hall.add(city.group);
    hiddenInMirror.push(city.group);

    // ---- light ----
    const hemi = new THREE.HemisphereLight(0xffd7ae, 0x3f3431, 0.24);
    const sun = new THREE.SpotLight(0xffc88c, 9, 0, 0.3, 0.06, 0);
    const target = beamTop.clone().addScaledVector(SUN_DOWN, beamTop.y / Math.abs(SUN_DOWN.y));
    sun.position.copy(target).addScaledVector(SUN_DIR, 95);
    sun.target.position.copy(target);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(mobile ? 1024 : 2048);
    sun.shadow.camera.near = 40;
    sun.shadow.camera.far = 150;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.05;
    const key = new THREE.PointLight(0xfff0dc, 2.2, 7, 2);
    scene.add(hemi, sun, sun.target, key);

    // Warm glints: lamp halos in the nave and along the rotunda cornice.
    const glints: number[] = [];
    const glintCols: number[] = [];
    lampZ.forEach((z) => {
        glints.push(0, 9.2, z);
        glintCols.push(1.2, 0.8, 0.45);
    });
    for (let k = 0; k < 32; k++) {
        const a = (k * Math.PI) / 16;
        glints.push(AXIS.x + 17.9 * Math.sin(a), 12.8, AXIS.z + 17.9 * Math.cos(a));
        glintCols.push(0.7, 0.5, 0.3);
    }
    const glow = glowPoints({ positions: new Float32Array(glints), colors: new Float32Array(glintCols), size: 1.1, maxPx: 90 });
    hall.add(glow.points);
    hiddenInMirror.push(glow.points);

    return {
        group: hall,
        city,
        hemi,
        mirror,
        sun,
        key,
        beamUniforms,
        /** `open` is the hatch, 0 shut to 1 slid apart. */
        update(f: WorldFrame, renderer: THREE.WebGLRenderer, open = 0) {
            const t = f.still ? 0 : f.t;
            swayTime.value = t;
            beamUniforms.uTime.value = t;
            dustMat.uniforms.uTime.value = t;
            renderer.getDrawingBufferSize(tmpV2);
            dustMat.uniforms.uViewH.value = tmpV2.y;
            glow.update(renderer, t);
            city.glow.update(renderer, t);
            key.position.copy(f.laptop).add(KEY_OFFSET);
            for (const h of hatch) h.position.x = AXIS.x + (h.userData.side as number) * open * (GRATE_R + 0.8);
            if (!f.still) for (const [i, l] of lampLights.entries()) l.intensity = 38 + Math.sin(f.t * 1.7 + i * 2.1) * 1.6;
        },
    };
}
const tmpV2 = new THREE.Vector2();
const KEY_OFFSET = new THREE.Vector3(0.5, 1.2, 1.4);
export type Hall = ReturnType<typeof buildHall>;
