import * as THREE from "three";
import type { WorldContext, WorldInstance } from "../contract";
import { pathThrough, skyScene } from "../kit";
import { HalvesCurve, helix, lerp, shotTrack, smoothstep, type P3 } from "./common";
import { AXIS, buildHall } from "./hall";
import { buildVault, VAULT } from "./vault";

const DUSK = { top: 0x1d2352, horizon: 0xf2a37e, bottom: 0x2b2233, sun: 0xffb98a };

function shareOf(pts: P3[]) {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
    return (i: number) => cum[Math.min(Math.max(0, i), cum.length - 1)] / cum[cum.length - 1];
}

/**
 * One long world with two stops. First the capitol hall (Billion): doors, nave, a rising loop
 * round the rotunda, then a dive through a hatch in the floor. Below it, the server vault
 * (picoCTF): racks in the dark, and four flags lighting green as they are captured.
 */
export async function buildBig(ctx: WorldContext): Promise<WorldInstance> {
    const { scene } = skyScene({ top: DUSK.top, horizon: DUSK.horizon, bottom: DUSK.bottom, fog: [60, 440], sun: { dir: new THREE.Vector3(-0.7, 0.05, -0.6), color: DUSK.sun, size: 0.02 } });
    const hall = buildHall(scene, ctx, { grate: true });
    const vault = buildVault(scene, ctx);

    // ---- first half: the hall, ending hovering over the hatch ----
    const hp: P3[] = [
        [0, 1.9, 30],
        [0, 1.95, 18],
        [0, 2.3, 8],
        [0, 2.9, 0],
        [0, 3.2, -10],
        [0, 3.5, -24],
        [0, 3.8, -36],
        [1.0, 3.9, -46],
        [3.8, 4.0, -52],
        [7.6, 4.1, -57.5],
    ];
    const loopStart = hp.length;
    const loop: P3[] = [];
    helix(loop, AXIS, Math.PI / 2, Math.PI * 3, (s) => lerp(10, 9.4, s), (s) => lerp(4.3, 13, s * s * (3 - 2 * s) * 0.5 + s * 0.5), 0.14);
    hp.push(...loop);
    const swoopStart = hp.length - 1;
    const swoop: P3[] = [];
    helix(swoop, AXIS, Math.PI * 3, Math.PI * 4.5, (s) => lerp(9.4, 1.3, smoothstep(s, 0, 1)), (s) => lerp(13, 2.6, smoothstep(s, 0.05, 1)), 0.14);
    swoop.shift();
    hp.push(...swoop);
    const swoopEnd = hp.length - 1;
    const hs = shareOf(hp);

    // ---- second half: down the shaft, out into the vault, along the aisle ----
    const vp: P3[] = [];
    const last = hp[hp.length - 1];
    vp.push(last);
    const drop: P3[] = [];
    helix(drop, AXIS, Math.PI * 4.5, Math.PI * 8.5, (s) => (s < 0.5 ? 1.3 : lerp(1.3, 0.25, smoothstep(s, 0.5, 1))), (s) => lerp(2.6, -16.9, smoothstep(s, 0, 1) * 0.55 + s * 0.45), 0.14);
    drop.shift();
    vp.push(...drop);
    const dropEnd = vp.length - 1;
    vp.push([0.1, -17.1, -66], [0, VAULT.aisleY, -80], [0, VAULT.aisleY, -110], [0, VAULT.aisleY, -150]);
    const vs = shareOf(vp);
    const path = new HalvesCurve(pathThrough(hp), pathThrough(vp));

    const H = (i: number) => hs(i) * 0.5;
    const V = (i: number) => 0.5 + vs(i) * 0.5;
    const iShaft = vp.findIndex((p) => p[1] < -5);
    const shot = shotTrack([
        [0, 0.85, 0.28, 0, 2.4, 40],
        [H(2), 2.3, 0.8, 0.5, 6, 46],
        [H(4), 1.9, 0.4, 0.2, 7, 50],
        [H(6), 2.4, 0.2, 0, 6, 54],
        [H(loopStart + 2), 2.7, -0.2, 1.0, 3, 56],
        [H(loopStart + Math.round(loop.length * 0.3)), 3.2, -1.4, 1.5, 2, 62],
        [H(loopStart + Math.round(loop.length * 0.7)), 3.4, -1.6, 2.0, 1.5, 64],
        [H(swoopStart), 3.0, -0.6, 1.2, 3, 58],
        [H(swoopStart + Math.round(swoop.length * 0.6)), 2.6, 0.7, 0.8, 4, 58],
        [0.5, 1.5, 0.4, 0, 1.5, 56],
        [V(iShaft), 1.8, 0.2, 0.6, 3, 58],
        [V(dropEnd), 2.2, 0.4, 0.8, 6, 56],
        [V(dropEnd + 2), 2.6, 0.5, 0.6, 8, 52],
        [V(dropEnd + 3), 2.2, 0.3, -0.5, 8, 54],
        [0.9, 1.8, 0.25, 0.8, 6, 50],
        [1, 0.95, 0.3, 0, 2.6, 42],
    ]);

    const cOpenFrom = H(swoopStart);
    const cOpenTo = H(swoopStart + Math.round(swoop.length * 0.4));
    const hallFog = (scene.fog as THREE.Fog).color.clone();
    const vaultFog = new THREE.Color(0x03100b);
    const hallBg = (scene.background as THREE.Color).clone();
    const fog = scene.fog as THREE.Fog;
    const bg = scene.background as THREE.Color;
    const keyHall = new THREE.Color(0xfff0dc);
    const keyVault = new THREE.Color(0x8fffc8);

    const instance: WorldInstance = {
        scene,
        exposure: 1.0,
        path,
        steer: 0.9,
        shot,
        update(f) {
            const y = f.laptop.y;
            const v = 1 - smoothstep(y, -5.5, 1.5);
            hall.group.visible = y > -8;
            vault.group.visible = y < 3.5;
            if (hall.mirror) hall.mirror.visible = y > -3;
            if (vault.mirror) vault.mirror.visible = y < -3;
            hall.update(f, ctx.renderer, smoothstep(f.c, cOpenFrom, cOpenTo));
            const captured = vault.update(f, ctx.renderer, y < -6);
            fog.color.lerpColors(hallFog, vaultFog, v);
            bg.lerpColors(hallBg, vaultFog, v);
            fog.near = lerp(60, 5, v);
            fog.far = lerp(440, 90, v);
            hall.hemi.intensity = lerp(0.24, 0.12, v);
            hall.sun.intensity = lerp(9, 0, v);
            hall.key.color.lerpColors(keyHall, keyVault, v);
            hall.key.intensity = lerp(2.2, 1.1, v);
            scene.environmentIntensity = lerp(0.3, 0.05, v);
            instance.exposure = lerp(1.0, 1.05, v);
            return f.c < 0.5 ? { screen: "billion" } : { screen: "ctf", captured };
        },
    };
    return instance;
}
