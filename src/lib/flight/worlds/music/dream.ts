import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { WorldModule } from "../contract";
import { canvasTexture, fbm, noise2, pathThrough, random, skyScene, sunlight } from "../kit";
import { BLACK_AFTER, motes, pentatonic, restKeyboard, track } from "./shared";

/**
 * Night over a sea of piano keys. Giant keys roll away in swells to the horizon under a huge soft
 * moon, rising and falling in waves and pressing down, with a note, as the laptop passes over.
 * Brass trombones drift high above like whales. A life-size keyboard lies on one giant white key
 * at the start, and the laptop rests on it.
 */
const MOON = new THREE.Vector3(-0.3, 0.3, -1).normalize();
const FIELD = { z0: -14, rankLen: 3.4, ranks: 44, halfWidth: 50 };

const smoothstep = THREE.MathUtils.smoothstep;
/** Where the laptop's path runs in x, by z. */
const pathX = (z: number) => 7 * Math.sin(z / 38);
/** The big, slow swells and the near-path calm. `amp` is how much of the swell reaches that point. */
const calm = (x: number, z: number) => THREE.MathUtils.lerp(0.22, 1, smoothstep(Math.abs(x - pathX(z)), 3, 26));
const startFade = (z: number) => smoothstep(-z, 16, 60);
const swell = (x: number, z: number) => (noise2(x * 0.021 + 3, z * 0.021) * 9 + fbm(x * 0.05, z * 0.05, 3) * 3.2) * calm(x, z) * startFade(z);
const ripple = (x: number, z: number, t: number) =>
    (2.4 * Math.sin(x * 0.06 + z * 0.045 - t * 0.5) + 1.6 * Math.sin(z * 0.09 + t * 0.7 + x * 0.03) + 0.9 * Math.sin(x * 0.17 - z * 0.1 + t * 0.9)) * calm(x, z) * startFade(z);

function moonTexture() {
    return canvasTexture(512, 512, (g, w, h) => {
        const halo = g.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, w / 2);
        halo.addColorStop(0, "rgba(190,205,255,0.5)");
        halo.addColorStop(0.35, "rgba(150,170,240,0.16)");
        halo.addColorStop(1, "rgba(120,140,220,0)");
        g.fillStyle = halo;
        g.fillRect(0, 0, w, h);
        const r = w * 0.2;
        g.save();
        g.beginPath();
        g.arc(w / 2, h / 2, r, 0, Math.PI * 2);
        g.clip();
        const disc = g.createRadialGradient(w / 2 - r * 0.3, h / 2 - r * 0.3, r * 0.1, w / 2, h / 2, r);
        disc.addColorStop(0, "#f7f8ff");
        disc.addColorStop(1, "#c9d2f0");
        g.fillStyle = disc;
        g.fillRect(0, 0, w, h);
        const rand = random(9);
        for (let i = 0; i < 14; i++) {
            const a = rand() * 6.283;
            const d = rand() * r * 0.8;
            g.fillStyle = `rgba(110,125,175,${0.05 + rand() * 0.09})`;
            g.beginPath();
            g.ellipse(w / 2 + Math.cos(a) * d, h / 2 + Math.sin(a) * d, r * (0.08 + rand() * 0.2), r * (0.06 + rand() * 0.16), rand() * 3, 0, Math.PI * 2);
            g.fill();
        }
        g.restore();
        const rim = g.createRadialGradient(w / 2, h / 2, r * 0.96, w / 2, h / 2, r * 1.5);
        rim.addColorStop(0, "rgba(215,225,255,0.55)");
        rim.addColorStop(1, "rgba(215,225,255,0)");
        g.fillStyle = rim;
        g.fillRect(0, 0, w, h);
    });
}

/** Key stripes for the far plain: seven white keys with black keys across the back of each. */
function keysTexture() {
    return canvasTexture(
        512,
        512,
        (g, w, h) => {
            const kw = w / 7;
            g.fillStyle = "#cfc9e0";
            g.fillRect(0, 0, w, h);
            g.fillStyle = "#8f8aab";
            for (let i = 0; i <= 7; i++) g.fillRect(i * kw - 3, 0, 6, h);
            g.fillRect(0, 0, w, 5);
            g.fillStyle = "#12131f";
            for (let i = 0; i < 6; i++) if ([true, false, true, true, false, true, true][i]) g.fillRect((i + 1) * kw - kw * 0.3, 0, kw * 0.6, h * 0.62);
        },
        { repeat: [190, 190] },
    );
}

/** A trombone: slide and return tubing in a loop, a mouthpiece, and a wide flared bell. */
function trombone() {
    const brass = new THREE.MeshStandardMaterial({ color: 0xd9a64e, metalness: 1, roughness: 0.27 });
    const g = new THREE.Group();
    const loop = new THREE.CatmullRomCurve3(
        [
            [-6, 0.8, 0],
            [0, 0.8, 0],
            [5.4, 0.8, 0],
            [6.3, 0.2, 0],
            [5.4, -0.6, 0],
            [0, -0.6, 0],
            [-5.2, -0.6, 0],
            [-6.6, -0.1, 0.6],
            [-6.2, 0.5, 0.4],
        ].map((p) => new THREE.Vector3(...p)),
        false,
        "catmullrom",
        0.4,
    );
    g.add(new THREE.Mesh(new THREE.TubeGeometry(loop, 120, 0.22, 10), brass));
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 11, 8).rotateZ(Math.PI / 2), brass);
    rod.position.set(0.3, 0.8, 0.5);
    const rod2 = rod.clone();
    rod2.position.set(0.3, -0.6, 0.5);
    g.add(rod, rod2);
    const profile: THREE.Vector2[] = [];
    for (let i = 0; i <= 24; i++) {
        const u = i / 24;
        profile.push(new THREE.Vector2(0.24 + 4.2 * Math.pow(u, 3.2), u * 6.5));
    }
    const bell = new THREE.Mesh(new THREE.LatheGeometry(profile, 36).rotateZ(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xe0ae55, metalness: 1, roughness: 0.22, side: THREE.DoubleSide }));
    bell.position.set(-0.4, 0.1, 0);
    bell.rotation.y = 0;
    const mouth = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.18, 0.7, 14).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf0e2b0, metalness: 1, roughness: 0.18 }));
    mouth.position.set(-6.9, 0.4, 0.5);
    g.add(bell, mouth);
    return g;
}

export const dream: WorldModule = {
    name: "music-dream",
    async build(ctx) {
        const rand = random(41);
        const { scene } = skyScene({ top: 0x03051a, horizon: 0x27346a, bottom: 0x080c22, fog: [25, 460], sun: { dir: MOON, color: 0x4a5a9a, size: 0.004 } });
        scene.environment = ctx.environment;
        scene.environmentIntensity = 0.18;

        // The moon and the stars ride with the camera, so they stay at infinity.
        const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTexture(), transparent: true, depthWrite: false, fog: false }));
        moon.scale.setScalar(300);
        moon.onBeforeRender = (_r, _s, cam) => moon.position.copy(cam.position).addScaledVector(MOON, 440);
        scene.add(moon);
        const starPos: number[] = [];
        for (let i = 0; i < 700; i++) {
            const y = 0.06 + rand() * 0.94;
            const a = rand() * 6.283;
            const r = Math.sqrt(1 - y * y);
            starPos.push(Math.cos(a) * r * 470, y * 470, Math.sin(a) * r * 470);
        }
        const starGeo = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(starPos, 3));
        const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xdfe6ff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.75, depthWrite: false, fog: false }));
        stars.frustumCulled = false;
        stars.onBeforeRender = (_r, _s, cam) => stars.position.copy(cam.position);
        scene.add(stars);

        // The far plain: keys to the horizon, in the same swells as the sea under the laptop.
        const plainGeo = new THREE.PlaneGeometry(1500, 1500, ctx.mobile ? 150 : 260, ctx.mobile ? 150 : 260).rotateX(-Math.PI / 2).translate(0, 0, -500);
        const pp = plainGeo.attributes.position;
        for (let i = 0; i < pp.count; i++) {
            const x = pp.getX(i);
            const z = pp.getZ(i);
            const far = smoothstep(Math.abs(x), 200, 520);
            const mountains = (noise2(x * 0.004 + 9, z * 0.004) * 0.5 + 0.5) * 55 * far * smoothstep(-z, 60, 400);
            pp.setY(i, swell(x, z) - 0.2 + mountains);
        }
        plainGeo.computeVertexNormals();
        const plain = new THREE.Mesh(plainGeo, new THREE.MeshStandardMaterial({ map: keysTexture(), roughness: 0.9, metalness: 0.0, color: 0x424c7c }));
        plain.receiveShadow = true;
        scene.add(plain);

        // The sea: ranks of giant keys that roll, with black keys across the back of each.
        const pitch = ctx.mobile ? 1.6 : 1.15;
        const nKeys = Math.round((FIELD.halfWidth * 2) / pitch);
        const R = ctx.mobile ? 30 : FIELD.ranks;
        const { rankLen: L, z0 } = FIELD;
        const blackIdx: number[] = [];
        for (let k = 0; k < nKeys - 1; k++) if (BLACK_AFTER[k % 7]) blackIdx.push(k);
        const whiteGeo = new RoundedBoxGeometry(pitch * 0.94, 0.9, L - 0.1, 1, 0.12).translate(0, -0.45, 0);
        const blackGeo = new RoundedBoxGeometry(pitch * 0.56, 0.5, L * 0.58, 1, 0.08).translate(0, 0.25, 0);
        const whites = new THREE.InstancedMesh(whiteGeo, new THREE.MeshPhysicalMaterial({ color: 0xcdd3ee, roughness: 0.36, clearcoat: 0.5, clearcoatRoughness: 0.3 }), nKeys * R);
        const blacks = new THREE.InstancedMesh(blackGeo, new THREE.MeshPhysicalMaterial({ color: 0x0b0c18, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.1 }), blackIdx.length * R);
        for (const m of [whites, blacks]) {
            m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            m.frustumCulled = false;
            m.receiveShadow = true;
        }
        blacks.castShadow = !ctx.mobile;
        scene.add(whites, blacks);
        const heights = new Float32Array(nKeys * R);
        const press = new Float32Array(nKeys * R);
        const dummy = new THREE.Object3D();
        const fieldAt = (t: number, dt: number) => {
            const decay = Math.exp(-dt * 2.6);
            for (let r = 0; r < R; r++) {
                const zc = z0 - r * L - L / 2;
                for (let k = 0; k < nKeys; k++) {
                    const xc = (k - (nKeys - 1) / 2) * pitch;
                    const edge = 1 - smoothstep(Math.abs(xc), 34, 50);
                    const i = r * nKeys + k;
                    press[i] *= decay;
                    heights[i] = swell(xc, zc) + ripple(xc, zc, t) * edge - press[i] * 0.6;
                }
            }
            let w = 0;
            let b = 0;
            for (let r = 0; r < R; r++) {
                const zc = z0 - r * L - L / 2;
                const near = r > 0 ? r - 1 : r;
                const far = r < R - 1 ? r + 1 : r;
                for (let k = 0; k < nKeys; k++) {
                    const i = r * nKeys + k;
                    const xc = (k - (nKeys - 1) / 2) * pitch;
                    const slope = (heights[near * nKeys + k] - heights[far * nKeys + k]) / ((far - near || 1) * L);
                    dummy.position.set(xc, heights[i], zc);
                    dummy.rotation.set(-Math.atan(slope), 0, 0);
                    dummy.updateMatrix();
                    whites.setMatrixAt(w++, dummy.matrix);
                }
                for (const k of blackIdx) {
                    const i = r * nKeys + k;
                    const xc = (k + 0.5 - (nKeys - 1) / 2) * pitch;
                    const slope = (heights[near * nKeys + k] - heights[far * nKeys + k]) / ((far - near || 1) * L);
                    const tilt = -Math.atan(slope);
                    dummy.position.set(xc, (heights[i] + heights[i + 1]) / 2 + L * 0.19 * Math.sin(tilt), zc - L * 0.19);
                    dummy.rotation.set(tilt, 0, 0);
                    dummy.updateMatrix();
                    blacks.setMatrixAt(b++, dummy.matrix);
                }
            }
            whites.instanceMatrix.needsUpdate = blacks.instanceMatrix.needsUpdate = true;
        };
        fieldAt(0, 0);

        // Trombones, drifting high like whales.
        const whaleBase: [number, number, number, number][] = [
            [-40, 30, -58, 0.5],
            [46, 38, -100, -0.4],
            [-44, 26, -140, 0.3],
            [34, 44, -30, -0.7],
        ];
        const whales = whaleBase.map(([x, y, z, yaw], i) => {
            const t = trombone();
            t.scale.setScalar(2.4 + i * 0.25);
            t.position.set(x, y, z);
            t.rotation.y = yaw;
            scene.add(t);
            return { t, x, y, z, yaw, i };
        });

        // Fireflies in the dark and a faint light on the sea.
        const specks = motes(ctx.mobile ? 300 : 900, rand, new THREE.Box3(new THREE.Vector3(-34, 0.5, -170), new THREE.Vector3(34, 14, 4)), 0xbfd0ff, 0.2, 2.2);
        scene.add(specks.points);
        const keyboard = restKeyboard({ cx: 0, zFront: 0.34, keys: 40, white: 0xf1ead8, black: 0x08080c });
        scene.add(keyboard.group);

        const light = sunlight(scene, { dir: MOON.clone().setY(0.38), color: 0xaebdff, intensity: 2.2, sky: 0x5a6cb8, ground: 0x10142e, ambient: 0.38, shadow: 6, mobile: ctx.mobile });
        const warm = new THREE.PointLight(0xffd29a, 40, 14, 2);
        scene.add(warm);

        // The path: down the calm lane of the sea, a little above the swell.
        const pts: [number, number, number][] = [[0, 2.6, -2]];
        for (let z = -16; z >= -152; z -= 16) pts.push([pathX(z), swell(pathX(z), z) + 2.7, z]);
        const path = pathThrough(pts);

        const shot = track([
            [0, { back: 4.2, up: 1.4, side: 1.4, ahead: 8, fov: 52 }],
            [0.2, { back: 6, up: 3.4, side: -3.2, ahead: 12, fov: 50 }],
            [0.45, { back: 2.4, up: 0.7, side: 2.6, ahead: 9, fov: 44 }],
            [0.72, { back: 4.5, up: 2, side: -2.2, ahead: 14, fov: 48 }],
            [1, { back: 1.6, up: 0.5, side: 0, ahead: 5, fov: 40 }],
        ]);

        let lastRank = -1;
        const motif = [4, 6, 7, 6, 9, 7, 6, 4, 5, 6, 8, 6, 10, 8, 6, 5];
        let dtLast = 0.016;
        return {
            scene,
            exposure: 1.05,
            path,
            steer: 1.6,
            shot,
            halftone: false,
            rest: {
                laptop: new THREE.Vector3(0, keyboard.blackTop, 0.24),
                heading: new THREE.Vector3(0, 0, -1),
                camera: new THREE.Vector3(0.55, 0.28, 0.95),
                target: new THREE.Vector3(-0.02, 0.05, 0.1),
            },
            update(f) {
                light.follow(f.laptop);
                warm.position.set(f.laptop.x, f.laptop.y + 1.2, f.laptop.z + 0.5);
                dtLast = f.still ? 0 : f.dt;
                const rank = Math.floor((z0 - f.laptop.z) / L);
                if (rank !== lastRank) {
                    lastRank = rank;
                    if (rank >= 0 && rank < R) {
                        const k = Math.round(f.laptop.x / pitch + (nKeys - 1) / 2);
                        f.sound.note(pentatonic(motif[rank % motif.length], 50), 0.5);
                        for (let dr = 0; dr < 2; dr++)
                            for (let dk = -2; dk <= 2; dk++) {
                                const r = rank + dr;
                                const kk = k + dk;
                                if (r < R && kk >= 0 && kk < nKeys) press[r * nKeys + kk] = Math.max(press[r * nKeys + kk], (dr === 0 ? 1 : 0.5) / (1 + Math.abs(dk)));
                            }
                    }
                }
                if (!f.still) {
                    specks.uniforms.time.value = f.t;
                    for (const w of whales) {
                        w.t.position.set(w.x + Math.sin(f.t * 0.11 + w.i) * 7, w.y + Math.sin(f.t * 0.23 + w.i * 2) * 2.2, w.z + Math.cos(f.t * 0.09 + w.i) * 9);
                        w.t.rotation.set(Math.sin(f.t * 0.17 + w.i) * 0.06, w.yaw + Math.sin(f.t * 0.07 + w.i) * 0.12, Math.sin(f.t * 0.13 + w.i * 3) * 0.08);
                    }
                    fieldAt(f.t, dtLast);
                } else if (rank >= 0 && rank < R) fieldAt(0, f.dt);
                return { screen: "music" };
            },
        };
    },
};
