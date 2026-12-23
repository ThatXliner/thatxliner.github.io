// Still, dark water under a string of lights. Every touch strikes a piano
// note; the ripple carries the note's colour outward and bends the reflected
// bulbs. Left to right climbs a pentatonic scale.

import { strike, wake } from "../piano-tone";
import { FULLSCREEN_VS, NOISE, SURFACE, bindTex, canvasTexture, fit, loop, program, waveSim, type World, type WorldContext } from "./gl";

const MAX_NOTES = 16;
const MAX_BULBS = 28;
const SCALE = [0, 2, 4, 7, 9];

const FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uHeight, uText; uniform vec2 uRes, uSimTexel; uniform float uTime;
uniform vec4 uNotes[${MAX_NOTES}]; uniform vec3 uNoteColors[${MAX_NOTES}];
uniform vec3 uBulbs[${MAX_BULBS}];
${NOISE}
${SURFACE}
void main() {
    vec2 px = vec2(vUv.x, 1. - vUv.y) * uRes;
    vec2 g = (surfaceSlope(vUv, px, uTime * .6, .0025) + surfaceSlope(vUv + uSimTexel * vec2(1., .5), px, uTime * .6, .0025) + surfaceSlope(vUv - uSimTexel * vec2(.5, 1.), px, uTime * .6, .0025)) / 3.;
    vec3 n = normalize(vec3(-g * 6., 1.));
    vec2 off = n.xy * .03; off.x *= uRes.y / uRes.x;

    float text = texture(uText, vUv + off).a;
    float grain = fbm(px * .02) * .5 + noise(px * .4) * .15;
    vec3 floorCol = mix(vec3(.04, .05, .065) * (.8 + grain), vec3(.5, .5, .52), text);

    vec3 light = vec3(.2, .22, .27);
    vec3 glow = vec3(0.);
    for (int i = 0; i < ${MAX_NOTES}; i++) {
        vec4 nt = uNotes[i];
        if (nt.w <= 0.) continue;
        vec2 d = px - nt.xy;
        float dist = length(d + n.xy * 40.);
        float radius = nt.z;
        float fade = nt.w;
        float ring = exp(-pow((dist - radius) / (5. + radius * .025), 2.));
        float pool = exp(-dist * dist / (110. * 110.));
        vec3 tone = mix(vec3(1., .9, .78), uNoteColors[i], .45);
        light += tone * (ring * 2.2 + pool * 1.4) * fade;
        glow += tone * ring * fade * .16;
    }
    vec3 col = floorCol * light;

    vec2 rp = px + n.xy * 110.;
    vec3 refl = vec3(0.);
    for (int i = 0; i < ${MAX_BULBS}; i++) {
        vec3 b = uBulbs[i];
        if (b.z <= 0.) continue;
        vec2 d = rp - b.xy;
        float r2 = dot(d, d);
        refl += vec3(1., .72, .42) * (exp(-r2 / (b.z * b.z)) * 1.1 + exp(-r2 / (b.z * b.z * 30.)) * .09);
    }
    float fres = .35 + (1. - n.z) * 6.;
    col += refl * min(fres, 1.);
    col += glow;
    col += vec3(.05, .06, .09) * smoothstep(1.2, 0., length(vUv - vec2(.5, .9)) ) * .4;
    col *= 1. - .35 * pow(length(vUv - .5) * 1.25, 2.5);
    o = vec4(pow(col, vec3(.9)), 1.);
}`;

export async function startSound(ctx: WorldContext): Promise<World> {
    const { canvas, gl, vao, serif, sans } = ctx;
    const prog = program(gl, FULLSCREEN_VS, FS);
    const sim = waveSim(gl, vao, 3, 0.994);
    const textCanvas = document.createElement("canvas");
    const textTex = gl.createTexture()!;
    let W = 0, H = 0;
    let bulbs: number[] = [];
    const notes: { x: number; y: number; age: number; color: [number, number, number] }[] = [];
    let rain = false;
    let rainClock = 0;
    let interacted = false;
    let progress = 0;

    const resize = () => {
        const f = fit(canvas);
        W = f.W; H = f.H;
        sim.resize(W, H);
        textCanvas.width = Math.round(W * f.dpr);
        textCanvas.height = Math.round(H * f.dpr);
        const c = textCanvas.getContext("2d")!;
        c.scale(f.dpr, f.dpr);
        c.fillStyle = "#fff";
        c.textAlign = "center";
        const size = Math.min(W * (W < 640 ? 0.24 : 0.17), H * 0.26);
        c.font = `italic 500 ${size}px ${serif}`;
        c.fillText("Bryan Hu", W / 2, H * 0.53);
        c.font = `400 ${Math.max(13, Math.min(19, size * 0.11))}px ${sans}`;
        c.globalAlpha = 0.8;
        c.fillText("I make things on screens and on film.", W / 2, H * 0.53 + size * 0.5);
        canvasTexture(gl, textCanvas, false, textTex);

        // Two strings of festoon bulbs hang over the water; only their reflections show.
        bulbs = [];
        const strings = [[0.12, 0.2, 13], [0.78, 0.9, 11]] as const;
        for (const [y0, sag, count] of strings) {
            for (let i = 0; i < count; i++) {
                const t = i / (count - 1);
                const x = W * (-0.05 + t * 1.1);
                const y = H * (y0 + (sag - y0) * 4 * t * (1 - t) * 0.6);
                bulbs.push(x, y, Math.min(W, H) * 0.011 + 2);
            }
        }
    };

    const noteAt = (x: number, y: number, loud: boolean) => {
        const steps = Math.floor((x / W) * 13);
        const semis = SCALE[steps % 5] + 12 * Math.floor(steps / 5) - 12 + (y < H * 0.35 ? 12 : 0);
        if (loud || interacted) {
            const release = strike(semis);
            setTimeout(release, loud ? 900 : 400);
        }
        const hue = 0.08 + (steps / 13) * 0.55;
        const c = (k: number) => {
            const t = Math.abs(((hue * 6 + k) % 6) - 3) - 1;
            return Math.max(0, Math.min(1, t)) * 0.75 + 0.25;
        };
        notes.push({ x, y, age: 0, color: [c(0), c(4), c(2)] });
        if (notes.length > MAX_NOTES) notes.shift();
        sim.drop(x, y, loud ? 16 : 10, loud ? -0.8 : -0.35);
    };

    let lastPlayed: { x: number; y: number } | null = null;
    let down = false;
    const onDown = (e: PointerEvent) => {
        interacted = true;
        ctx.onInteract();
        down = true;
        lastPlayed = { x: e.clientX, y: e.clientY };
        noteAt(e.clientX, e.clientY, true);
    };
    const onMove = (e: PointerEvent) => {
        if (down && lastPlayed && Math.hypot(e.clientX - lastPlayed.x, e.clientY - lastPlayed.y) > Math.min(W, H) * 0.07) {
            lastPlayed = { x: e.clientX, y: e.clientY };
            noteAt(e.clientX, e.clientY, true);
        } else {
            sim.drop(e.clientX, e.clientY, 10, 0.012);
        }
    };
    const onUp = () => { down = false; wake(); };
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    addEventListener("pointerup", onUp);
    addEventListener("resize", resize);
    resize();

    const noteArr = new Float32Array(MAX_NOTES * 4);
    const colorArr = new Float32Array(MAX_NOTES * 3);
    const bulbArr = new Float32Array(MAX_BULBS * 3);

    const render = (dt: number, t: number) => {
        rainClock -= dt;
        if ((rain || progress > 0.05) && rainClock <= 0) {
            rainClock = progress > 0.05 ? 0.5 / (0.3 + progress * 4) * Math.random() + 0.04 : 0.35 + Math.random() * 0.9;
            noteAt(W * (0.08 + Math.random() * 0.84), H * (0.12 + Math.random() * 0.76), false);
        }
        sim.step();
        noteArr.fill(0);
        colorArr.fill(0);
        notes.forEach((nt, i) => {
            nt.age += dt;
            noteArr.set([nt.x, nt.y, nt.age * 170, Math.pow(Math.max(0, 1 - nt.age / 2.6), 1.6)], i * 4);
            colorArr.set(nt.color, i * 3);
        });
        bulbArr.fill(0);
        bulbArr.set(bulbs.slice(0, MAX_BULBS * 3));
        gl.useProgram(prog.p);
        bindTex(gl, prog, "uHeight", 0, sim.texture);
        bindTex(gl, prog, "uText", 1, textTex);
        gl.uniform2f(prog.u("uRes"), W, H);
        gl.uniform2f(prog.u("uSimTexel"), ...sim.texel);
        gl.uniform1f(prog.u("uTime"), t);
        gl.uniform4fv(prog.u("uNotes"), noteArr);
        gl.uniform3fv(prog.u("uNoteColors"), colorArr);
        gl.uniform3fv(prog.u("uBulbs"), bulbArr);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.bindVertexArray(vao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const stop = ctx.reduced ? (render(0.016, 0), () => {}) : loop(render);
    if (ctx.reduced) canvas.addEventListener("pointerdown", () => render(0.016, 0));

    return {
        setProgress(p: number) { progress = p; },
        actions: [{ label: "Rain", run: () => { rain = !rain; interacted = true; ctx.onInteract(); }, pressed: () => rain }],
        destroy() {
            stop();
            removeEventListener("pointerup", onUp);
            removeEventListener("resize", resize);
            sim.dispose();
        },
    };
}
