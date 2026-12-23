// A developing tray under an amber safelight. A print of one of Bryan's
// photographs lies under the developer and comes up slowly on its own;
// stirring the liquid brings it up faster wherever the ripples pass.

import { FULLSCREEN_VS, NOISE, SURFACE, bindTex, canvasTexture, fit, freeTarget, loadImage, loop, pass, program, target, waveSim, type Target, type World, type WorldContext } from "./gl";

export type Photo = { src: string; title: string };

const MAX_TOUCH = 8;

const DEV_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uDev, uHeight; uniform vec2 uSize; uniform float uRate, uAgitate, uReset;
uniform vec4 uTouch[${MAX_TOUCH}]; uniform int uTouchCount;
void main() {
    float v = texture(uDev, vUv).r;
    v += uRate + abs(texture(uHeight, vUv).g) * uAgitate;
    for (int i = 0; i < ${MAX_TOUCH}; i++) {
        if (i >= uTouchCount) break;
        vec4 t = uTouch[i];
        float a = max(0., 1. - length((vUv - t.xy) * uSize) / t.z);
        v += a * a * t.w;
    }
    o = vec4(uReset > .5 ? .12 : min(v, 1.6), 0., 0., 1.);
}`;

const FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uHeight, uDev, uPrint, uOverlay; uniform vec2 uRes, uSimTexel; uniform float uTime, uLights;
uniform vec4 uTray; uniform vec4 uPrintRect; uniform float uPrintShift; uniform vec2 uLamp;
${NOISE}
${SURFACE}
float box(vec2 p, vec4 r, float rad) {
    vec2 c = (r.xy + r.zw) * .5, h = (r.zw - r.xy) * .5 - rad;
    vec2 q = abs(p - c) - h;
    return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - rad;
}
float luma(vec3 c) { return dot(c, vec3(.299, .587, .114)); }
void main() {
    vec2 px = vec2(vUv.x, 1. - vUv.y) * uRes;
    float t = uTime;
    float trayD = box(px, uTray, 26.);
    float waterD = box(px, uTray + vec4(14., 14., -14., -14.), 16.);
    vec3 col;

    if (waterD < 0.) {
        vec2 g = surfaceSlope(vUv, px, t * .5, .0018);
        float edge = smoothstep(-40., 0., waterD);
        g += normalize(px - (uTray.xy + uTray.zw) * .5) * edge * edge * .02;
        vec3 n = normalize(vec3(-g * 5., 1.));
        vec2 rpx = px + n.xy * 55.;

        // Tray floor: white plastic with drainage ribs.
        float ribs = .5 + .5 * sin(rpx.y * .16);
        vec3 bottom = vec3(.9, .9, .88) * (.86 + .1 * smoothstep(.3, .9, ribs) + .04 * noise(rpx * .1));
        bottom *= .92 + .08 * smoothstep(-60., 0., -box(rpx, uTray, 26.) - 60.);

        vec4 pr = uPrintRect + vec4(uPrintShift, 0., uPrintShift, 0.);
        float sh = box(rpx - vec2(6., 9.), pr, 2.);
        bottom *= 1. - .35 * (1. - smoothstep(-6., 16., sh));

        float pd = box(rpx, pr, 1.5);
        if (pd < 0.) {
            vec2 puv = (rpx - pr.xy) / (pr.zw - pr.xy);
            vec4 content = texture(uPrint, vec2(puv.x, 1. - puv.y));
            float dev = texture(uDev, vec2(rpx.x, uRes.y - rpx.y) / uRes).r;
            float lum = luma(content.rgb);
            float amount = smoothstep(0., 1., dev * (1.9 - lum * 1.3));
            vec3 paper = vec3(.97, .96, .93) * (.96 + .04 * noise(rpx * .7));
            vec3 shown = mix(paper, content.rgb * .96, amount * content.a);
            bottom = mix(bottom, shown, smoothstep(0., -1.5, pd));
        }

        vec3 liquid = mix(vec3(.96, .93, .84), vec3(1.), uLights * .4);
        col = bottom * liquid;
        col *= 1. - .25 * edge;
        float curv = surfaceCurvature(vUv);
        col *= 1. + clamp(-curv * 14., -.15, .25);

        // Reflections of the light overhead in the surface.
        vec2 rp = px + n.xy * 420.;
        float lampR = mix(110., 60., uLights);
        vec2 ld = (rp - uLamp) / vec2(mix(1., 5., uLights), 1.);
        float lamp = exp(-dot(ld, ld) / (lampR * lampR));
        float fres = .05 + (1. - n.z) * 4.;
        col += vec3(1., .95, .85) * lamp * min(fres + .25, .8);
        col += vec3(1.) * pow(max(dot(n, normalize(vec3(.3, .4, 1.))), 0.), 300.) * .25;
        col = mix(col, col * .9 + .08, smoothstep(-3., 0., waterD));
    } else if (trayD < 0.) {
        // The rim: rounded lip catching light on its inner edge.
        float rim = clamp(-trayD / 14., 0., 1.);
        col = vec3(.93, .93, .9) * (.72 + .28 * sin(rim * 3.14159));
        col *= .9 + .1 * noise(px * .5);
    } else {
        // Counter: dark matte with faint grain, and the tray's shadow.
        col = vec3(.1, .1, .1) * (.8 + .3 * fbm(px * .008)) * (.9 + .1 * noise(px * .9));
        col *= 1. - .6 * (1. - smoothstep(0., 40., box(px - vec2(8., 14.), uTray, 26.)));
    }

    vec4 over = texture(uOverlay, vUv);
    col = mix(col, over.rgb, over.a);

    float pool = exp(-pow(length(px - uLamp) / max(uRes.x, uRes.y), 2.) * 2.2);
    vec3 safe = vec3(1., .42, .1) * pow(luma(col), 1.15) * (.22 + .75 * pool);
    col = mix(safe, col, uLights);
    col *= 1. - .3 * pow(length(vUv - .5) * 1.3, 2.4);
    o = vec4(col, 1.);
}`;

export async function startDarkroom(ctx: WorldContext, photos: Photo[]): Promise<World> {
    const { canvas, gl, vao, serif, sans } = ctx;
    const prog = program(gl, FULLSCREEN_VS, FS);
    const devProg = program(gl, FULLSCREEN_VS, DEV_FS);
    const sim = waveSim(gl, vao, 3, 0.993);
    const printTex = gl.createTexture()!;
    const overlayTex = gl.createTexture()!;
    const images = await Promise.all(photos.map((p) => loadImage(p.src)));
    await document.fonts.load(`24px "Patrick Hand"`).catch(() => {});

    let W = 0, H = 0, dpr = 1;
    let devA: Target | null = null, devB: Target | null = null;
    let tray = [0, 0, 0, 0], print = [0, 0, 0, 0];
    let index = 0;
    let lights = 0, lightsTarget = 0;
    let shift = 0, swapping = 0;
    let reset = true;
    const touches: number[] = [];

    const buildPrint = () => {
        const img = images[index];
        const aspect = img.naturalWidth / img.naturalHeight;
        const tw = tray[2] - tray[0], th = tray[3] - tray[1];
        const border = 0.055, foot = 0.17;
        // Fit paper (photo + borders) inside the tray with room to slosh.
        let pw = tw * 0.74;
        let photoW = pw * (1 - 2 * border);
        let ph = photoW / aspect + pw * border + pw * foot;
        if (ph > th * 0.8) {
            ph = th * 0.8;
            const photoH = ph - pw * border - pw * foot;
            photoW = photoH * aspect;
            pw = photoW / (1 - 2 * border);
            ph = photoH + pw * border + pw * foot;
        }
        const cx = (tray[0] + tray[2]) / 2, cy = (tray[1] + tray[3]) / 2;
        print = [cx - pw / 2, cy - ph / 2, cx + pw / 2, cy + ph / 2];

        const c = document.createElement("canvas");
        c.width = Math.round(pw * dpr);
        c.height = Math.round(ph * dpr);
        const g = c.getContext("2d")!;
        g.scale(dpr, dpr);
        const b = pw * border;
        g.drawImage(img, b, b, photoW, photoW / aspect);
        g.fillStyle = "#151515";
        const nameSize = pw * foot * 0.42;
        g.font = `italic 500 ${nameSize}px ${serif}`;
        g.textBaseline = "middle";
        const footY = b + photoW / aspect + (ph - b - photoW / aspect) / 2;
        g.fillText("Bryan Hu", b, footY);
        g.font = `400 ${Math.max(10, nameSize * 0.3)}px ${sans}`;
        g.textAlign = "right";
        g.globalAlpha = 0.75;
        g.fillText(photos[index].title, pw - b, footY);
        canvasTexture(gl, c, false, printTex);
    };

    const buildOverlay = () => {
        const c = document.createElement("canvas");
        c.width = Math.round(W * dpr);
        c.height = Math.round(H * dpr);
        const g = c.getContext("2d")!;
        g.scale(dpr, dpr);
        // Masking tape on the rim, labelled by hand.
        const x = tray[0] + 70, y = tray[1] - 4;
        g.save();
        g.translate(x, y);
        g.rotate(-0.035);
        g.fillStyle = "rgba(232, 222, 196, 0.96)";
        g.shadowColor = "rgba(0,0,0,.25)";
        g.shadowBlur = 4;
        g.beginPath();
        g.moveTo(0, -12); g.lineTo(150, -13); g.lineTo(153, 13); g.lineTo(2, 14);
        g.closePath();
        g.fill();
        g.shadowBlur = 0;
        g.fillStyle = "#2a2520";
        g.font = `22px "Patrick Hand", ${sans}`;
        g.textBaseline = "middle";
        g.fillText("DEVELOPER", 16, 1);
        g.restore();
        canvasTexture(gl, c, false, overlayTex);
    };

    const resize = () => {
        const f = fit(canvas);
        W = f.W; H = f.H; dpr = f.dpr;
        sim.resize(W, H);
        freeTarget(gl, devA);
        freeTarget(gl, devB);
        devA = target(gl, Math.ceil(W / 3), Math.ceil(H / 3), true);
        devB = target(gl, Math.ceil(W / 3), Math.ceil(H / 3), true);
        const mx = W < 640 ? 14 : W * 0.08, top = W < 640 ? 120 : H * 0.13, bottom = W < 640 ? 90 : H * 0.11;
        tray = [mx, top, W - mx, H - bottom];
        buildPrint();
        buildOverlay();
        reset = true;
    };

    const inTray = (x: number, y: number) => x > tray[0] + 14 && x < tray[2] - 14 && y > tray[1] + 14 && y < tray[3] - 14;
    const onRim = (x: number, y: number) => !inTray(x, y) && x > tray[0] - 30 && x < tray[2] + 30 && y > tray[1] - 30 && y < tray[3] + 30;
    let down = false;
    let lastMove = { x: 0, y: 0 };
    // Tilt of the tray, -1..1 on each axis. Grabbing the rim lifts that side.
    const tilt = { x: 0, y: 0, tx: 0, ty: 0 };
    let grab: { x: number; y: number } | null = null;
    let rocking = 0;
    let progress = 0;
    const onDown = (e: PointerEvent) => {
        ctx.onInteract();
        down = true;
        if (onRim(e.clientX, e.clientY)) {
            grab = { x: e.clientX, y: e.clientY };
            canvas.style.cursor = "grabbing";
            return;
        }
        if (!inTray(e.clientX, e.clientY)) return;
        sim.drop(e.clientX, e.clientY, 22, -0.8);
        touches.push(e.clientX, e.clientY, 160, 0.03);
    };
    const onMove = (e: PointerEvent) => {
        if (grab) {
            tilt.tx = Math.max(-1, Math.min(1, (e.clientX - grab.x) / (W * 0.12)));
            tilt.ty = Math.max(-1, Math.min(1, (e.clientY - grab.y) / (H * 0.12)));
            return;
        }
        canvas.style.cursor = onRim(e.clientX, e.clientY) ? "grab" : "";
        if (!inTray(e.clientX, e.clientY)) return;
        const d = Math.hypot(e.clientX - lastMove.x, e.clientY - lastMove.y);
        if (d < 14) return;
        lastMove = { x: e.clientX, y: e.clientY };
        sim.drop(e.clientX, e.clientY, down ? 18 : 12, down ? -0.25 : 0.03);
        if (down) touches.push(e.clientX, e.clientY, 170, 0.012);
    };
    const onUp = () => {
        down = false;
        if (grab) { grab = null; tilt.tx = 0; tilt.ty = 0; canvas.style.cursor = ""; }
    };
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    addEventListener("pointerup", onUp);
    addEventListener("resize", resize);
    resize();

    const rock = () => {
        ctx.onInteract();
        rocking = 2.6;
    };

    // Tipping the tray sends the developer to the low side: a line of push
    // along the edge that just rose, as strong as the tilt was quick.
    const slosh = (dx: number, dy: number) => {
        const k = 4.5;
        if (Math.abs(dx) > 0.002) {
            const x = dx > 0 ? tray[0] + 26 : tray[2] - 26;
            for (let i = 0; i < 10; i++) sim.drop(x, tray[1] + 30 + ((tray[3] - tray[1] - 60) * i) / 9, 46, -Math.min(0.5, Math.abs(dx) * k));
        }
        if (Math.abs(dy) > 0.002) {
            const y = dy > 0 ? tray[1] + 26 : tray[3] - 26;
            for (let i = 0; i < 10; i++) sim.drop(tray[0] + 30 + ((tray[2] - tray[0] - 60) * i) / 9, y, 46, -Math.min(0.5, Math.abs(dy) * k));
        }
    };

    const next = () => {
        ctx.onInteract();
        if (swapping) return;
        swapping = 1;
    };

    const touchArr = new Float32Array(MAX_TOUCH * 4);
    const render = (dt: number, t: number) => {
        if (rocking > 0) {
            rocking = Math.max(0, rocking - dt);
            const phase = (2.6 - rocking) * Math.PI * 2 / 1.3;
            tilt.tx = Math.sin(phase) * 0.8 * Math.min(1, rocking);
            tilt.ty = Math.sin(phase * 0.5) * 0.25 * Math.min(1, rocking);
        }
        const px0 = tilt.x, py0 = tilt.y;
        tilt.x += (tilt.tx - tilt.x) * Math.min(1, dt * 7);
        tilt.y += (tilt.ty - tilt.y) * Math.min(1, dt * 7);
        slosh(tilt.x - px0, tilt.y - py0);
        // Scrolling away finishes the print, turns the lights on and leans in to it.
        const z = progress * progress * (3 - 2 * progress);
        const zoom = 1 + z * Math.max(0, Math.min((W * 0.96) / (print[2] - print[0]), (H * 0.96) / (print[3] - print[1])) - 1);
        const cx = (print[0] + print[2]) / 2, cy = (print[1] + print[3]) / 2;
        canvas.style.transformOrigin = `${cx}px ${cy}px`;
        canvas.style.transform = `perspective(1400px) rotateY(${tilt.x * 9}deg) rotateX(${-tilt.y * 9}deg) translate(${(W / 2 - cx) * z}px, ${(H / 2 - cy) * z}px) scale(${zoom})`;
        lights += (Math.max(lightsTarget, z) - lights) * Math.min(1, dt * 4);
        if (swapping) {
            // Out to the right, then a fresh sheet in from the left.
            const speed = W * 1.6 * dt;
            if (swapping === 1) {
                shift += speed;
                if (shift > W) {
                    index = (index + 1) % images.length;
                    buildPrint();
                    reset = true;
                    shift = -W;
                    swapping = 2;
                }
            } else {
                shift = Math.min(0, shift + speed * Math.max(0.15, -shift / W * 1.4));
                if (shift >= -0.5) { shift = 0; swapping = 0; }
            }
            if (Math.random() < 0.5) sim.drop(print[0] + shift + Math.random() * (print[2] - print[0]), print[1] + Math.random() * (print[3] - print[1]), 30, 0.08);
        }

        sim.step();

        gl.useProgram(devProg.p);
        bindTex(gl, devProg, "uDev", 0, devA!.tex);
        bindTex(gl, devProg, "uHeight", 1, sim.texture);
        gl.uniform2f(devProg.u("uSize"), devA!.w, devA!.h);
        gl.uniform1f(devProg.u("uRate"), ctx.reduced ? 2 : dt / 30 + progress * dt * 3);
        gl.uniform1f(devProg.u("uAgitate"), 0.06);
        gl.uniform1f(devProg.u("uReset"), reset ? 1 : 0);
        const n = Math.min(MAX_TOUCH, touches.length / 4);
        touchArr.fill(0);
        for (let i = 0; i < n; i++) touchArr.set([touches[i * 4] / W, 1 - touches[i * 4 + 1] / H, touches[i * 4 + 2] / 3, touches[i * 4 + 3]], i * 4);
        touches.length = 0;
        gl.uniform4fv(devProg.u("uTouch"), touchArr);
        gl.uniform1i(devProg.u("uTouchCount"), n);
        pass(gl, vao, devB);
        [devA, devB] = [devB, devA];
        if (reset) { reset = false; }

        gl.useProgram(prog.p);
        bindTex(gl, prog, "uHeight", 0, sim.texture);
        bindTex(gl, prog, "uDev", 1, devA!.tex);
        bindTex(gl, prog, "uPrint", 2, printTex);
        bindTex(gl, prog, "uOverlay", 3, overlayTex);
        gl.uniform2f(prog.u("uRes"), W, H);
        gl.uniform2f(prog.u("uSimTexel"), ...sim.texel);
        gl.uniform1f(prog.u("uTime"), t);
        gl.uniform1f(prog.u("uLights"), lights);
        gl.uniform4f(prog.u("uTray"), tray[0], tray[1], tray[2], tray[3]);
        gl.uniform4f(prog.u("uPrintRect"), print[0], print[1], print[2], print[3]);
        gl.uniform1f(prog.u("uPrintShift"), shift);
        gl.uniform2f(prog.u("uLamp"), W * 0.68, H * 0.24);
        pass(gl, vao, null);
    };

    let stop = () => {};
    if (ctx.reduced) {
        render(0.016, 0);
        render(0.016, 0);
        canvas.addEventListener("pointerdown", () => render(0.016, 0));
    } else stop = loop(render);

    return {
        setProgress(p: number) { progress = p; if (ctx.reduced) render(0.016, 0); },
        actions: [
            { label: "Rock the tray", run: rock },
            { label: "Next print", run: next },
            { label: "Lights", run: () => { ctx.onInteract(); lightsTarget = lightsTarget ? 0 : 1; if (ctx.reduced) { lights = lightsTarget; render(0.016, 0); } }, pressed: () => lightsTarget === 1 },
        ],
        destroy() {
            stop();
            canvas.style.transform = "";
            removeEventListener("pointerup", onUp);
            removeEventListener("resize", resize);
            sim.dispose();
            freeTarget(gl, devA);
            freeTarget(gl, devB);
        },
    };
}
