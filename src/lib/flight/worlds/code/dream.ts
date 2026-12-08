import * as THREE from "three";
import type { WorldContext, WorldInstance } from "../contract";
import { canvasTexture, fbm, pathThrough, random, skyScene, sunlight } from "../kit";
import { codeAtlas } from "./atlas";
import { haze, matchFog } from "./city";
import { Slabs } from "./facade";
import { glyphPoints, type GlyphSpec } from "./particles";
import { shotThrough } from "./literal";

/** Twilight: indigo overhead, a peach glow at the horizon, a low sun ahead. */
const SKY = { top: 0x0a0832, horizon: 0xf2805f, sun: 0xffc08a };
const SUN = new THREE.Vector3(0.18, 0.09, -0.97).normalize();

interface IslandSpec {
    x: number;
    y: number;
    z: number;
    r: number;
    /** How far the underside hangs, as a multiple of the radius. */
    depth: number;
    seed: number;
    segments?: number;
}

const rimOf = (i: IslandSpec, angle: number) => 1 + 0.1 * fbm(Math.cos(angle) * 1.6 + i.seed, Math.sin(angle) * 1.6);

/** A floating island: a craggy hanging rock with a flat top, and the top written over in code. */
function island(spec: IslandSpec, atlas: THREE.Texture) {
    const seg = spec.segments ?? 48;
    const g = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.6));
    const pos = g.attributes.position;
    const colours = new Float32Array(pos.count * 3);
    const lip = new THREE.Color(0x4d6a66);
    const warm = new THREE.Color(0x7a5a6c);
    const tip = new THREE.Color(0x2a1c46);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const h = Math.hypot(x, z);
        const angle = Math.atan2(z, x);
        const rim = rimOf(spec, angle);
        let px: number;
        let py: number;
        let pz: number;
        if (y >= 0) {
            px = x * spec.r * rim;
            pz = z * spec.r * rim;
            py = 0;
            c.copy(lip);
        } else {
            const k = -y;
            const crag = fbm(x * 3.2 + spec.seed, z * 3.2 + k * 2.4) * 0.35 + fbm(x * 9 + k * 6, z * 9) * 0.12;
            const rho = spec.r * rim * (1 - Math.pow(k, 1.15)) * (1 + crag * 0.5);
            const dirx = h > 1e-4 ? x / h : 0;
            const dirz = h > 1e-4 ? z / h : 0;
            px = dirx * rho;
            pz = dirz * rho;
            py = -k * spec.depth * spec.r * (1 + crag * 0.6);
            c.copy(warm).lerp(tip, Math.min(1, Math.pow(k, 0.7) * 1.15)).multiplyScalar((0.8 + 0.35 * fbm(x * 5 + spec.seed, z * 5 + k * 3)) * (0.86 + 0.14 * Math.sin(k * 38 + fbm(x * 2, z * 2) * 5)));
            if (k < 0.07) c.lerp(lip, 1 - k / 0.07);
        }
        pos.setXYZ(i, px, py, pz);
        c.toArray(colours, i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(colours, 3));
    g.computeVertexNormals();
    const rock = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));

    // The top: a disc of code, laid out so the lines read from behind, looking down the path.
    const top = new THREE.CircleGeometry(spec.r * 0.9, seg).rotateX(-Math.PI / 2);
    const tp = top.attributes.position;
    const uv = new Float32Array(tp.count * 2);
    for (let i = 0; i < tp.count; i++) {
        uv[i * 2] = (tp.getX(i) + spec.seed * 3) / 64;
        uv[i * 2 + 1] = (-tp.getZ(i) + spec.seed * 5) / 64;
    }
    top.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    const disc = new THREE.Mesh(top, new THREE.MeshLambertMaterial({ color: 0x0c1220, map: atlas, emissiveMap: atlas, emissive: 0xffffff, emissiveIntensity: 1.4 }));
    disc.position.y = 0.04;
    disc.receiveShadow = true;
    rock.receiveShadow = true;
    const group = new THREE.Group();
    group.add(rock, disc);
    group.position.set(spec.x, spec.y, spec.z);
    return group;
}

/** A glowing bracket drawn as strokes, for the gates at each end of a bridge. */
function bracketTexture(char: string, colour: string) {
    return canvasTexture(256, 512, (g, w, h) => {
        const cx = w / 2;
        const top = 70;
        const bottom = h - 70;
        const mid = h / 2;
        const half = 56;
        g.lineWidth = 9;
        g.lineCap = "round";
        g.lineJoin = "round";
        g.strokeStyle = colour;
        g.shadowColor = colour;
        const draw = () => {
            g.beginPath();
            switch (char) {
                case "(":
                    g.moveTo(cx + half, top);
                    g.quadraticCurveTo(cx - half * 1.5, mid, cx + half, bottom);
                    break;
                case ")":
                    g.moveTo(cx - half, top);
                    g.quadraticCurveTo(cx + half * 1.5, mid, cx - half, bottom);
                    break;
                case "[":
                    g.moveTo(cx + half, top);
                    g.lineTo(cx - half, top);
                    g.lineTo(cx - half, bottom);
                    g.lineTo(cx + half, bottom);
                    break;
                case "]":
                    g.moveTo(cx - half, top);
                    g.lineTo(cx + half, top);
                    g.lineTo(cx + half, bottom);
                    g.lineTo(cx - half, bottom);
                    break;
                case "<":
                    g.moveTo(cx + half, top + 40);
                    g.lineTo(cx - half, mid);
                    g.lineTo(cx + half, bottom - 40);
                    break;
                case ">":
                    g.moveTo(cx - half, top + 40);
                    g.lineTo(cx + half, mid);
                    g.lineTo(cx - half, bottom - 40);
                    break;
                default: {
                    const s = char === "{" ? 1 : -1;
                    const x0 = cx + s * half;
                    const x1 = cx - s * half * 0.1;
                    const x2 = cx - s * half;
                    g.moveTo(x0, top);
                    g.bezierCurveTo(x1, top, x1, top + 20, x1, top + 70);
                    g.lineTo(x1, mid - 50);
                    g.bezierCurveTo(x1, mid - 20, x2 + s * 10, mid, x2, mid);
                    g.bezierCurveTo(x2 + s * 10, mid, x1, mid + 20, x1, mid + 50);
                    g.lineTo(x1, bottom - 70);
                    g.bezierCurveTo(x1, bottom - 20, x1, bottom, x0, bottom);
                }
            }
            g.stroke();
        };
        g.shadowBlur = 30;
        draw();
        g.shadowBlur = 8;
        draw();
        g.shadowBlur = 0;
        g.lineWidth = 4;
        g.strokeStyle = "#ffffff";
        draw();
    });
}

interface BridgeSpec {
    from: THREE.Vector3;
    to: THREE.Vector3;
    lift: number;
    colour: number;
    open: string;
    close: string;
}

/** Two rails, a deck of planks, and a bracket standing at each end: a block of code you cross. */
function bridge(spec: BridgeSpec) {
    const group = new THREE.Group();
    const mid = spec.from.clone().lerp(spec.to, 0.5);
    mid.y += spec.lift;
    const curve = new THREE.QuadraticBezierCurve3(spec.from, mid, spec.to);
    const colour = new THREE.Color(spec.colour);
    const span = new THREE.Vector3().subVectors(spec.to, spec.from).setY(0).normalize();
    const side = new THREE.Vector3(-span.z, 0, span.x);
    const line = new THREE.MeshBasicMaterial({ color: colour.clone().multiplyScalar(1.6) });
    const N = 48;
    const ribbon: number[] = [];
    const index: number[] = [];
    const pts = curve.getPoints(N);
    for (let i = 0; i <= N; i++) {
        const l = pts[i].clone().addScaledVector(side, -0.55);
        const r = pts[i].clone().addScaledVector(side, 0.55);
        ribbon.push(l.x, l.y, l.z, r.x, r.y, r.z);
        if (i < N) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const deck = new THREE.BufferGeometry();
    deck.setAttribute("position", new THREE.Float32BufferAttribute(ribbon, 3));
    deck.setIndex(index);
    group.add(new THREE.Mesh(deck, new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })));
    for (const s of [-1, 1]) {
        const edge = pts.map((p) => p.clone().addScaledVector(side, s * 0.55));
        group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge), 48, 0.03, 5), line));
    }
    // Hanging ticks under the edges, like the strokes of a code block's margin.
    const ticks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.5, 0.03), line, 24);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 24; i++) {
        dummy.position.copy(curve.getPoint((i + 0.5) / 24)).addScaledVector(side, i % 2 ? 0.55 : -0.55).add(new THREE.Vector3(0, -0.28, 0));
        dummy.updateMatrix();
        ticks.setMatrixAt(i, dummy.matrix);
    }
    group.add(ticks);
    // The gates: a bracket upright across the way, facing along the span.
    const yaw = Math.atan2(span.x, span.z);
    for (const [at, char] of [[spec.from, spec.open], [spec.to, spec.close]] as const) {
        const mat = new THREE.MeshBasicMaterial({ map: bracketTexture(char, "#" + colour.getHexString()), transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
        const gate = new THREE.Mesh(new THREE.PlaneGeometry(3, 6), mat);
        gate.position.copy(at).add(new THREE.Vector3(0, 3.3, 0));
        gate.rotation.y = yaw;
        group.add(gate);
    }
    return { group, curve };
}

export async function build(ctx: WorldContext): Promise<WorldInstance> {
    const { scene } = skyScene({ top: SKY.top, horizon: SKY.horizon, bottom: SKY.horizon, fog: [60, 700], sun: { dir: SUN, color: SKY.sun, size: 0.0018 } });
    matchFog(scene, 0.22);
    scene.environment = ctx.environment;
    scene.environmentIntensity = 0.3;
    const light = sunlight(scene, { dir: SUN.clone().setY(0.28), color: 0xff9a60, intensity: 3.2, sky: 0x5a4cc0, ground: 0xc8607a, ambient: 0.55, shadow: 4, mobile: ctx.mobile });
    light.sun.shadow.camera.far = 60;
    light.sun.shadow.camera.updateProjectionMatrix();
    const glow = new THREE.PointLight(0x9ad8ff, 3, 8, 1.6);
    scene.add(glow);

    const atlas = codeAtlas(ctx.mobile);
    const rand = random(404);

    // The main islands, in the order you cross them.
    const mains: IslandSpec[] = [
        { x: 0, y: 0, z: -4, r: 12, depth: 0.95, seed: 1 },
        { x: 3, y: -3, z: -38, r: 10, depth: 1.1, seed: 2 },
        { x: -5, y: 1, z: -68, r: 12.5, depth: 0.9, seed: 3 },
        { x: 2, y: -2, z: -98, r: 9.5, depth: 1.15, seed: 4 },
        { x: 0, y: 3, z: -130, r: 14, depth: 0.95, seed: 5 },
    ];
    // Others all around, near and far, so the sky is full of places.
    const around: IslandSpec[] = [
        { x: -34, y: -6, z: -30, r: 15, depth: 1.0, seed: 11 },
        { x: 38, y: 4, z: -58, r: 17, depth: 0.9, seed: 12 },
        { x: -40, y: 8, z: -96, r: 11, depth: 1.2, seed: 13 },
        { x: 34, y: -8, z: -112, r: 13, depth: 1.0, seed: 14 },
        { x: 24, y: 10, z: -20, r: 7, depth: 1.3, seed: 15 },
        { x: -22, y: 12, z: -52, r: 6, depth: 1.3, seed: 16 },
        { x: 18, y: -14, z: -84, r: 8, depth: 1.2, seed: 17 },
        { x: -16, y: 14, z: -118, r: 8, depth: 1.1, seed: 18 },
        { x: -90, y: -4, z: -70, r: 30, depth: 0.9, seed: 21, segments: 36 },
        { x: 100, y: 6, z: -100, r: 36, depth: 0.85, seed: 22, segments: 36 },
        { x: -60, y: 14, z: -180, r: 26, depth: 1.0, seed: 23, segments: 36 },
        { x: 70, y: -10, z: -190, r: 30, depth: 0.9, seed: 24, segments: 36 },
        { x: 0, y: 8, z: -240, r: 40, depth: 0.9, seed: 25, segments: 36 },
        { x: 150, y: 20, z: -40, r: 28, depth: 1.0, seed: 26, segments: 28 },
        { x: -160, y: 18, z: -20, r: 32, depth: 1.0, seed: 27, segments: 28 },
        { x: -140, y: -6, z: -150, r: 38, depth: 0.9, seed: 28, segments: 28 },
        { x: 160, y: 4, z: -160, r: 34, depth: 0.9, seed: 29, segments: 28 },
    ];
    const islands = [...mains, ...around].map((spec) => {
        const group = island(spec, atlas);
        scene.add(group);
        return { spec, group };
    });

    // Standing stones of code on every island, kept off the line the laptop flies.
    const slabs = new Slabs();
    const tints = [[0.9, 1.05, 1.2], [1.15, 0.95, 1.15], [1.05, 1.1, 0.95]] as const;
    for (const { spec } of islands) {
        const n = Math.round(spec.r * 0.55);
        for (let i = 0; i < n; i++) {
            const a = rand() * Math.PI * 2;
            const d = (0.25 + rand() * 0.6) * spec.r;
            const x = spec.x + Math.cos(a) * d;
            const z = spec.z + Math.sin(a) * d;
            const nearPath = spec.seed <= 5 && Math.abs(x - spec.x * 0.4) < 4.2;
            if (nearPath) continue;
            const h = 1.2 + Math.pow(rand(), 2) * (spec.r > 20 ? 14 : 7);
            const w = 0.9 + rand() * 1.8;
            slabs.add({ x, z, w, d: w * (0.6 + rand() * 0.6), y0: spec.y, y1: spec.y + h, yaw: rand() * 3, bright: 1.1, tint: tints[i % 3], u: rand() * 20, v: Math.floor(rand() * 64) });
        }
    }
    const stoneMaterial = new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true });
    stoneMaterial.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", "outgoingLight += vColor.rgb * vec3(0.012, 0.012, 0.05);\n#include <opaque_fragment>");
    };
    const stones = [new THREE.Mesh(slabs.walls_(), stoneMaterial), new THREE.Mesh(slabs.plain_(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }))];
    for (const m of stones) m.frustumCulled = false;
    scene.add(...stones);

    // Bridges between the main islands.
    const ends: [THREE.Vector3, THREE.Vector3, number, number, string, string][] = [
        [new THREE.Vector3(1.2, 0, -15.2), new THREE.Vector3(2.4, -3, -28.6), 2.2, 0x7fe3ff, "{", "}"],
        [new THREE.Vector3(3, -3, -47), new THREE.Vector3(-4, 1, -56), 2.6, 0xc792ea, "[", "]"],
        [new THREE.Vector3(-4.2, 1, -79.4), new THREE.Vector3(1.4, -2, -88.8), 2.4, 0xffcb6b, "(", ")"],
        [new THREE.Vector3(2.2, -2, -106.8), new THREE.Vector3(0.6, 3, -116.2), 2.2, 0x82f5c8, "<", ">"],
    ];
    const bridges = ends.map(([from, to, lift, colour, open, close]) => bridge({ from, to, lift, colour, open, close }));
    for (const b of bridges) scene.add(b.group);

    // Waterfalls of characters pouring off the rims.
    const specs: GlyphSpec[] = [];
    const palette = [0x7fe3ff, 0xc792ea, 0x82f5c8, 0xffcb6b, 0xff8fb3].map((h) => new THREE.Color(h));
    const fall = (spec: IslandSpec, angle: number, width: number, drop: number, count: number) => {
        const r = spec.r * rimOf(spec, angle) * 0.97;
        const out = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
        const tangent = new THREE.Vector3(-out.z, 0, out.x);
        for (let i = 0; i < count; i++) {
            const s = (rand() - 0.5) * width;
            const at = new THREE.Vector3(spec.x, spec.y + 0.1, spec.z).addScaledVector(out, r + rand() * 0.6).addScaledVector(tangent, s);
            const travel = new THREE.Vector3().addScaledVector(out, 0.8 + rand() * 1.6).setY(-drop * (0.75 + rand() * 0.5));
            specs.push({ at, travel, colour: palette[Math.floor(rand() * palette.length)].clone().multiplyScalar(0.4 + rand() * 0.4), size: 0.4 + rand() * 0.4, speed: 0.08 + rand() * 0.07, phase: rand() });
        }
    };
    const n = ctx.mobile ? 160 : 380;
    fall(mains[1], Math.PI * 0.95, 5, 55, n);
    fall(mains[2], -0.25, 6, 60, n);
    fall(mains[2], Math.PI * 0.55, 4, 50, n * 0.7);
    fall(mains[3], 0.6, 4, 50, n * 0.7);
    fall(mains[4], Math.PI * 1.1, 5, 60, n);
    fall(mains[0], -0.7, 5, 55, n);
    for (const k of [0, 1, 2, 4, 5, 8, 9, 11]) {
        const spec = around[k];
        fall(spec, Math.PI * (0.3 + k * 0.37), spec.r * 0.4, 55 + spec.r, n);
    }
    const falls = glyphPoints(specs, rand, { pow: 1.5, fade: [0.04, 0.55] });
    scene.add(falls.points);

    // Characters adrift in the air around the path.
    const drift: GlyphSpec[] = [];
    for (let i = 0; i < (ctx.mobile ? 220 : 520); i++) {
        drift.push({
            at: new THREE.Vector3((rand() - 0.5) * 70, -10 + rand() * 30, 14 - rand() * 160),
            travel: new THREE.Vector3((rand() - 0.5) * 2, 3 + rand() * 5, (rand() - 0.5) * 2),
            colour: palette[Math.floor(rand() * palette.length)].clone().multiplyScalar(0.35 + rand() * 0.4),
            size: 0.12 + rand() * 0.18,
            speed: 0.04 + rand() * 0.05,
            phase: rand(),
        });
    }
    const adrift = glyphPoints(drift, rand, { pow: 1, fade: [0.3, 0.7] });
    scene.add(adrift.points);

    // A sea of cloud far below, lit from the side, and a bank of it on the horizon.
    const cloudColours = [0xffb4a8, 0xe79ac8, 0xb08ae0, 0xf4c0b4, 0x9a86e0].map((h) => new THREE.Color(h));
    const puffs: Parameters<typeof haze>[0] = [];
    for (let i = 0; i < (ctx.mobile ? 160 : 340); i++) {
        puffs.push({ at: new THREE.Vector3((rand() - 0.5) * 700, -62 - rand() * 14, 80 - rand() * 560), size: 90 + rand() * 120, colour: cloudColours[Math.floor(rand() * cloudColours.length)].clone().multiplyScalar(0.8) });
    }
    for (let i = 0; i < 0; i++) {
        const a = rand() * Math.PI * 2;
        const d = 380 + rand() * 120;
        puffs.push({ at: new THREE.Vector3(Math.cos(a) * d, -30 + rand() * 25, -80 + Math.sin(a) * d), size: 120 + rand() * 120, colour: cloudColours[Math.floor(rand() * 3)].clone().multiplyScalar(0.9) });
    }
    const sea = haze(puffs, 0.5);
    scene.add(sea);

    // The way: through each gate, along each bridge, and across the island between.
    const lift = (p: THREE.Vector3, up: number): [number, number, number] => [p.x, p.y + up, p.z];
    const knots: [number, number, number][] = [[ends[0][0].x * 0.4, ends[0][0].y + 3, ends[0][0].z + 16]];
    bridges.forEach((b, k) => {
        if (k > 0) knots.push(lift(ends[k - 1][1].clone().add(ends[k][0]).multiplyScalar(0.5), 2.4));
        for (const t of [0, 0.3, 0.5, 0.7, 1]) knots.push(lift(b.curve.getPoint(t), 1.7));
    });
    const tail = ends[ends.length - 1][1];
    knots.push([tail.x - 0.6, tail.y + 2.8, tail.z - 8]);
    const path = pathThrough(knots);
    const shot = shotThrough([
        [0, 1.5, 0.5, 0, 3, 46],
        [0.25, 2.4, 1.0, 1.3, 4, 50],
        [0.5, 1.4, 0.35, -1.1, 3, 44],
        [0.78, 2.6, 1.1, 0.8, 4, 50],
        [1, 3.4, 1.4, 0, 5, 54],
    ]);
    return {
        scene,
        exposure: 1.12,
        path,
        steer: 1.6,
        halftone: true,
        shot,
        update(f) {
            light.follow(f.laptop);
            glow.position.copy(f.laptop).add(UP);
            const t = f.still ? 0 : f.t;
            falls.update(t, ctx.renderer);
            adrift.update(t, ctx.renderer);
            return { screen: "code" };
        },
    };
}
const UP = new THREE.Vector3(0, 0.5, 0.3);
