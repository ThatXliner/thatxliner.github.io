// A fogged window with one of Bryan's photographs behind it. His name is
// written in the condensation; dragging wipes the glass clear, the fog creeps
// back, and drops gather and run down, each one a tiny upside-down lens.

import { FULLSCREEN_VS, NOISE, bindTex, canvasTexture, fit, freeTarget, loadImage, loop, pass, program, target, type Target, type World, type WorldContext } from "./gl";
import type { Photo } from "./darkroom";

const MAX_WIPES = 32;

const FOG_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uFog, uText; uniform vec2 uRes; uniform float uRegrow, uReveal, uInit, uSqueegee;
uniform vec4 uWipes[${MAX_WIPES}]; uniform float uWipeR[${MAX_WIPES}]; uniform int uWipeCount;
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0., 1.); return length(pa - ba * h); }
void main() {
    vec2 px = vec2(vUv.x, 1. - vUv.y) * uRes;
    float f = uInit > .5 ? 1. : texture(uFog, vUv).r;
    f += (1. - f) * uRegrow;
    for (int i = 0; i < ${MAX_WIPES}; i++) {
        if (i >= uWipeCount) break;
        float r = uWipeR[i];
        float d = seg(px, uWipes[i].xy, uWipes[i].zw);
        f *= mix(1., smoothstep(r * .55, r, d), .85);
    }
    float written = texture(uText, vUv).a * smoothstep(uReveal, uReveal - 60., px.x);
    f = min(f, 1. - written * .92);
    f *= smoothstep(uSqueegee - 40., uSqueegee, px.y);
    o = vec4(f, 0., 0., 1.);
}`;

const DROP_VS = `#version 300 es
in vec2 aPos; in vec2 aLocal;
uniform vec2 uRes;
out vec2 vLocal;
void main() { vec2 c = aPos / uRes * 2. - 1.; gl_Position = vec4(c.x, -c.y, 0., 1.); vLocal = aLocal; }`;

const DROP_FS = `#version 300 es
precision highp float;
in vec2 vLocal; out vec4 o;
void main() {
    float r = length(vLocal);
    float a = smoothstep(1., .86, r);
    vec2 n = vLocal * .5 + .5;
    o = vec4(n, 0., a);
}`;

const FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uPhoto, uFog, uDrops; uniform vec2 uRes; uniform vec4 uCover; uniform float uTime, uZoom;
${NOISE}
vec3 photo(vec2 uv, float lod) { uv = .5 + (uv - .5) / uZoom; return textureLod(uPhoto, uCover.xy + uv * uCover.zw, lod).rgb; }
void main() {
    vec2 px = vec2(vUv.x, 1. - vUv.y) * uRes;
    vec2 uv = vec2(vUv.x, 1. - vUv.y);
    float f = texture(uFog, vUv).r;

    // Fine condensation beads: each scatters the view a little.
    vec2 bp = px / 4.5 + vec2(noise(px * .05), noise(px * .05 + 9.)) * 3.;
    vec2 cell = floor(bp), fr = fract(bp) - .5 - (hash22(cell) - .5) * .7;
    float bead = smoothstep(.12 + hash12(cell) * .25, .05, length(fr)) * step(.45, hash12(cell + 3.));
    vec2 beadOff = fr * bead * .012;

    vec3 sharp = photo(uv, 0.);
    vec3 blurred = photo(uv + beadOff * f, 5.2) * .55 + photo(uv, 3.2) * .25;
    vec3 fogCol = blurred + vec3(.62, .66, .7) * .3 + vec3(.04) * fbm(px * .01 + uTime * .02);
    fogCol += bead * f * .025;
    vec3 col = mix(sharp, fogCol, smoothstep(.05, .95, f));

    vec4 d = texture(uDrops, vUv);
    if (d.a > .01) {
        vec2 n = (d.xy / max(d.a, 1e-3)) * 2. - 1.;
        float z = sqrt(max(0., 1. - dot(n, n)));
        vec2 lo = -n * vec2(.07, .07 * uRes.x / uRes.y);
        vec3 lens = photo(uv + lo, 1.) * .6 + photo(uv + lo, 4.) * .4;
        lens = lens * 1.15 + .04;
        lens = mix(lens, lens * .35, smoothstep(.8, 1., length(n)) * .8);
        vec3 nn = normalize(vec3(n.x, -n.y, z));
        lens += pow(max(dot(nn, normalize(vec3(-.4, .5, .77))), 0.), 40.) * .9;
        lens += smoothstep(.55, .95, length(n)) * smoothstep(0., .6, -n.y) * .25;
        col = mix(col, lens, d.a);
    }
    col *= 1. - .25 * pow(length(vUv - .5) * 1.35, 2.5);
    o = vec4(col, 1.);
}`;

type Drop = { x: number; y: number; r: number; vy: number; hold: number; lastTrail: number; bead: boolean; life: number };

export async function startWindow(ctx: WorldContext, photos: Photo[]): Promise<World> {
    const { canvas, gl, vao, serif, sans } = ctx;
    const prog = program(gl, FULLSCREEN_VS, FS);
    const fogProg = program(gl, FULLSCREEN_VS, FOG_FS);
    const dropProg = program(gl, DROP_VS, DROP_FS);
    const images = await Promise.all(photos.map((p) => loadImage(p.src)));
    const photoTex = gl.createTexture()!;
    const textTex = gl.createTexture()!;
    let index = 0;
    canvasTexture(gl, images[0], true, photoTex);

    const dropVao = gl.createVertexArray()!;
    const dropBuf = gl.createBuffer()!;
    gl.bindVertexArray(dropVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, dropBuf);
    const aPos = gl.getAttribLocation(dropProg.p, "aPos"), aLocal = gl.getAttribLocation(dropProg.p, "aLocal");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(aLocal);
    gl.vertexAttribPointer(aLocal, 2, gl.FLOAT, false, 16, 8);
    gl.bindVertexArray(null);

    let W = 0, H = 0;
    let fogA: Target | null = null, fogB: Target | null = null, dropsT: Target | null = null;
    let init = true;
    let progress = 0;
    let reveal = 0;
    const drops: Drop[] = [];
    const wipes: number[] = [];

    const resize = () => {
        const f = fit(canvas);
        W = f.W; H = f.H;
        for (const t of [fogA, fogB, dropsT]) freeTarget(gl, t);
        fogA = target(gl, Math.ceil(W / 2), Math.ceil(H / 2), true);
        fogB = target(gl, Math.ceil(W / 2), Math.ceil(H / 2), true);
        dropsT = target(gl, canvas.width, canvas.height);
        const c = document.createElement("canvas");
        c.width = Math.round(W * f.dpr);
        c.height = Math.round(H * f.dpr);
        const g = c.getContext("2d")!;
        g.scale(f.dpr, f.dpr);
        g.fillStyle = "#fff";
        g.textAlign = "center";
        const size = Math.min(W * (W < 640 ? 0.25 : 0.19), H * 0.3);
        g.font = `italic 500 ${size}px ${serif}`;
        g.fillText("Bryan Hu", W / 2, H * 0.52);
        g.font = `500 ${Math.max(14, Math.min(22, size * 0.12))}px ${sans}`;
        g.fillText("I make things on screens and on film.", W / 2, H * 0.52 + size * 0.48);
        canvasTexture(gl, c, false, textTex);
        init = true;
        reveal = ctx.reduced ? W * 2 : W * 0.12;
        drops.length = 0;
    };

    const cover = () => {
        const img = images[index];
        const ia = img.naturalWidth / img.naturalHeight, va = W / H;
        return ia > va ? [(1 - va / ia) / 2, 0, va / ia, 1] : [0, (1 - ia / va) / 2, 1, ia / va];
    };

    let down = false;
    let last: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
        ctx.onInteract();
        down = true;
        last = { x: e.clientX, y: e.clientY };
        wipes.push(e.clientX, e.clientY, e.clientX, e.clientY, 40);
    };
    const onMove = (e: PointerEvent) => {
        if (!down || !last) return;
        wipes.push(last.x, last.y, e.clientX, e.clientY, 40);
        last = { x: e.clientX, y: e.clientY };
    };
    const onUp = () => { down = false; last = null; };
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    addEventListener("pointerup", onUp);
    addEventListener("resize", resize);
    resize();

    const spawn = (bead = false, x = Math.random() * W, y = Math.random() * H * 0.9) => {
        drops.push({ x, y, r: bead ? 1.6 + Math.random() * 1.4 : 3.5 + Math.random() * 5.5, vy: 0, hold: Math.random() * 3, lastTrail: y, bead, life: bead ? 14 + Math.random() * 10 : 1e9 });
    };
    for (let i = 0; i < 70; i++) spawn(Math.random() < 0.6);

    const verts = new Float32Array(1200 * 24);
    const wipeArr = new Float32Array(MAX_WIPES * 4), wipeR = new Float32Array(MAX_WIPES);

    const update = (dt: number) => {
        if (Math.random() < dt * 3) spawn(false);
        if (drops.length < 900 && Math.random() < dt * 12) spawn(true);
        for (let i = drops.length - 1; i >= 0; i--) {
            const d = drops[i];
            d.life -= dt;
            if (d.bead) {
                if (d.life <= 0) drops.splice(i, 1);
                continue;
            }
            d.hold -= dt;
            const heavy = d.r > 5.5;
            if (d.hold <= 0 && heavy) {
                d.vy = Math.min(d.vy + 400 * dt, 60 + d.r * 22);
                if (Math.random() < dt * 0.8) { d.hold = 0.2 + Math.random() * 0.8; d.vy = 0; }
            } else if (!heavy && Math.random() < dt * 0.4) d.r += 0.6;
            d.y += d.vy * dt;
            d.x += Math.sin(d.y * 0.05 + d.r) * 0.25 * (d.vy > 0 ? 1 : 0);
            if (d.vy > 0) {
                if (wipes.length / 5 < MAX_WIPES - 2) wipes.push(d.x, d.y - d.vy * dt - 2, d.x, d.y, d.r * 1.1);
                if (d.y - d.lastTrail > 10) {
                    d.lastTrail = d.y;
                    if (Math.random() < 0.55) drops.push({ x: d.x + (Math.random() - 0.5) * 2, y: d.y - d.r * 1.6, r: 1.2 + Math.random() * 1.8, vy: 0, hold: 0, lastTrail: 0, bead: true, life: 18 + Math.random() * 10 });
                    d.r = Math.max(3.5, d.r - 0.05);
                }
            }
            // Merge into beads it runs over.
            for (let j = drops.length - 1; j >= 0; j--) {
                const o = drops[j];
                if (o === d || !o.bead || d.vy <= 0) continue;
                if (Math.abs(o.x - d.x) < d.r && Math.abs(o.y - d.y) < d.r) {
                    d.r = Math.min(11, Math.sqrt(d.r * d.r + o.r * o.r * 0.6));
                    drops.splice(j, 1);
                    if (j < i) i--;
                }
            }
            if (d.y > H + 20) drops.splice(i, 1);
        }
        // Wiping clears the drops under the cloth, too.
        for (let k = 0; k < wipes.length; k += 5) {
            const x = wipes[k + 2], y = wipes[k + 3];
            for (let j = drops.length - 1; j >= 0; j--) if (Math.hypot(drops[j].x - x, drops[j].y - y) < 36) drops.splice(j, 1);
        }
    };

    const render = (dt: number, t: number) => {
        update(dt);
        reveal += dt * W * 0.55;

        gl.disable(gl.BLEND);
        gl.useProgram(fogProg.p);
        bindTex(gl, fogProg, "uFog", 0, fogA!.tex);
        bindTex(gl, fogProg, "uText", 1, textTex);
        gl.uniform2f(fogProg.u("uRes"), W, H);
        gl.uniform1f(fogProg.u("uRegrow"), dt / 22);
        gl.uniform1f(fogProg.u("uReveal"), reveal);
        gl.uniform1f(fogProg.u("uInit"), init ? 1 : 0);
        const sweep = Math.min(1, progress / 0.6);
        gl.uniform1f(fogProg.u("uSqueegee"), sweep > 0 ? sweep * (H + 80) : -100);
        if (sweep > 0) for (let j = drops.length - 1; j >= 0; j--) if (drops[j].y < sweep * (H + 80)) drops.splice(j, 1);
        const n = Math.min(MAX_WIPES, wipes.length / 5);
        wipeArr.fill(0);
        for (let i = 0; i < n; i++) {
            wipeArr.set(wipes.slice(i * 5, i * 5 + 4), i * 4);
            wipeR[i] = wipes[i * 5 + 4];
        }
        wipes.length = 0;
        gl.uniform4fv(fogProg.u("uWipes"), wipeArr);
        gl.uniform1fv(fogProg.u("uWipeR"), wipeR);
        gl.uniform1i(fogProg.u("uWipeCount"), n);
        pass(gl, vao, fogB);
        [fogA, fogB] = [fogB, fogA];
        init = false;

        let o = 0;
        for (const d of drops) {
            if (o + 24 > verts.length) break;
            const rx = d.r * (d.vy > 0 ? 0.9 : 1), ry = d.r * (d.vy > 0 ? 1.15 : 1);
            const q = [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]];
            for (const [lx, ly] of q) {
                verts[o++] = d.x + lx * rx; verts[o++] = d.y + ly * ry; verts[o++] = lx; verts[o++] = ly;
            }
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, dropsT!.fbo);
        gl.viewport(0, 0, dropsT!.w, dropsT!.h);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(dropProg.p);
        gl.uniform2f(dropProg.u("uRes"), W, H);
        gl.bindVertexArray(dropVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, dropBuf);
        gl.bufferData(gl.ARRAY_BUFFER, verts.subarray(0, o), gl.DYNAMIC_DRAW);
        gl.drawArrays(gl.TRIANGLES, 0, o / 4);
        gl.disable(gl.BLEND);

        gl.useProgram(prog.p);
        bindTex(gl, prog, "uPhoto", 0, photoTex);
        bindTex(gl, prog, "uFog", 1, fogA!.tex);
        bindTex(gl, prog, "uDrops", 2, dropsT!.tex);
        gl.uniform2f(prog.u("uRes"), W, H);
        gl.uniform4fv(prog.u("uCover"), cover());
        gl.uniform1f(prog.u("uTime"), t);
        gl.uniform1f(prog.u("uZoom"), 1 + 0.08 * progress);
        pass(gl, vao, null);
    };

    let stop = () => {};
    if (ctx.reduced) {
        render(0.016, 0);
        canvas.addEventListener("pointermove", () => down && render(0.016, 0));
    } else stop = loop(render);

    return {
        setProgress(p: number) { progress = p; if (ctx.reduced) render(0.016, 0); },
        actions: [
            {
                label: "Next view",
                run: () => {
                    ctx.onInteract();
                    index = (index + 1) % images.length;
                    canvasTexture(gl, images[index], true, photoTex);
                    if (ctx.reduced) render(0.016, 0);
                },
            },
        ],
        destroy() {
            stop();
            removeEventListener("pointerup", onUp);
            removeEventListener("resize", resize);
            for (const t of [fogA, fogB, dropsT]) freeTarget(gl, t);
        },
    };
}
