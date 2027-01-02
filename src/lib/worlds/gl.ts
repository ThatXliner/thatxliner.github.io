// Small WebGL2 kit shared by the worlds: programs, render targets, a
// full-screen pass, and a height-field wave simulation that any world can
// drop ripples into.

export const FULLSCREEN_VS = `#version 300 es
const vec2 P[3] = vec2[3](vec2(-1., -1.), vec2(3., -1.), vec2(-1., 3.));
out vec2 vUv;
void main() { vec2 p = P[gl_VertexID]; vUv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;

export const NOISE = `
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
    return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 17.1; a *= .5; } return s; }
`;

export type Program = { p: WebGLProgram; u: (name: string) => WebGLUniformLocation | null };
export type Target = { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number };

export function program(gl: WebGL2RenderingContext, vs: string, fs: string): Program {
    const compile = (type: number, src: string) => {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
        return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link");
    const cache = new Map<string, WebGLUniformLocation | null>();
    return {
        p,
        u: (name) => {
            if (!cache.has(name)) cache.set(name, gl.getUniformLocation(p, name));
            return cache.get(name)!;
        },
    };
}

export function target(gl: WebGL2RenderingContext, w: number, h: number, float = false): Target {
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (float) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return { tex, fbo, w, h };
}

export function freeTarget(gl: WebGL2RenderingContext, t: Target | null | undefined) {
    if (!t) return;
    gl.deleteTexture(t.tex);
    gl.deleteFramebuffer(t.fbo);
}

/** Draws one full-screen triangle into `t`, or the canvas when `t` is null. */
export function pass(gl: WebGL2RenderingContext, vao: WebGLVertexArrayObject, t: Target | null) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null);
    gl.viewport(0, 0, t ? t.w : gl.drawingBufferWidth, t ? t.h : gl.drawingBufferHeight);
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
}

export function bindTex(gl: WebGL2RenderingContext, prog: Program, name: string, unit: number, tex: WebGLTexture) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(prog.u(name), unit);
}

export function canvasTexture(gl: WebGL2RenderingContext, source: TexImageSource, mips = true, tex = gl.createTexture()!) {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
}

export function loadImage(src: string) {
    return new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.decoding = "async";
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = src;
    });
}

const MAX_DROPS = 24;
const SIM_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uState; uniform vec2 uTexel; uniform vec2 uSize; uniform float uDamp;
uniform vec4 uDrops[${MAX_DROPS}]; uniform int uDropCount;
void main() {
    vec4 s = texture(uState, vUv);
    vec2 tx = vec2(uTexel.x, 0.), ty = vec2(0., uTexel.y);
    float edges = texture(uState, vUv + tx).r + texture(uState, vUv - tx).r + texture(uState, vUv + ty).r + texture(uState, vUv - ty).r;
    float diags = texture(uState, vUv + tx + ty).r + texture(uState, vUv + tx - ty).r + texture(uState, vUv - tx + ty).r + texture(uState, vUv - tx - ty).r;
    float avg = (edges * 2. + diags) / 12.;
    s.g += (avg - s.r) * 2.;
    s.g *= uDamp;
    s.r += s.g;
    s.r *= .998;
    for (int i = 0; i < ${MAX_DROPS}; i++) {
        if (i >= uDropCount) break;
        vec4 d = uDrops[i];
        float a = max(0., 1. - length((vUv - d.xy) * uSize) / d.z);
        a = .5 - cos(a * 3.14159265) * .5;
        s.r += a * d.w;
    }
    o = s;
}`;

/**
 * Ripples on a grid a third of screen resolution. `height` holds the surface:
 * R is height, G is vertical velocity.
 */
export function waveSim(gl: WebGL2RenderingContext, vao: WebGLVertexArrayObject, scale = 3, damp = 0.993) {
    const prog = program(gl, FULLSCREEN_VS, SIM_FS);
    let a: Target | null = null, b: Target | null = null;
    let W = 1, H = 1, w = 1, h = 1;
    const drops: number[] = [];
    const arr = new Float32Array(MAX_DROPS * 4);
    return {
        resize(cssW: number, cssH: number) {
            freeTarget(gl, a);
            freeTarget(gl, b);
            W = cssW; H = cssH;
            w = Math.ceil(W / scale); h = Math.ceil(H / scale);
            a = target(gl, w, h, true);
            b = target(gl, w, h, true);
        },
        /** x, y and radius in CSS pixels; negative strength pushes the surface down. */
        drop(x: number, y: number, r: number, s: number) {
            if (drops.length / 4 < MAX_DROPS) drops.push(x, y, r, s);
        },
        step(passes = 2) {
            gl.disable(gl.BLEND);
            gl.useProgram(prog.p);
            gl.uniform2f(prog.u("uTexel"), 1 / w, 1 / h);
            gl.uniform2f(prog.u("uSize"), w, h);
            gl.uniform1f(prog.u("uDamp"), damp);
            for (let i = 0; i < passes; i++) {
                const n = i === 0 ? drops.length / 4 : 0;
                arr.fill(0);
                for (let j = 0; j < n; j++) arr.set([drops[j * 4] / W, 1 - drops[j * 4 + 1] / H, drops[j * 4 + 2] / scale, drops[j * 4 + 3]], j * 4);
                gl.uniform4fv(prog.u("uDrops"), arr);
                gl.uniform1i(prog.u("uDropCount"), n);
                bindTex(gl, prog, "uState", 0, a!.tex);
                pass(gl, vao, b);
                [a, b] = [b, a];
            }
            drops.length = 0;
        },
        get texture() { return a!.tex; },
        get texel(): [number, number] { return [1 / w, 1 / h]; },
        dispose() { freeTarget(gl, a); freeTarget(gl, b); gl.deleteProgram(prog.p); },
    };
}

export type WaveSim = ReturnType<typeof waveSim>;

/** Surface normal from the wave height field, plus a little ambient breeze. Needs uHeight, uSimTexel. */
export const SURFACE = `
vec2 surfaceSlope(vec2 uv, vec2 px, float t, float breeze) {
    float hL = texture(uHeight, uv - vec2(uSimTexel.x, 0.)).r, hR = texture(uHeight, uv + vec2(uSimTexel.x, 0.)).r;
    float hD = texture(uHeight, uv - vec2(0., uSimTexel.y)).r, hU = texture(uHeight, uv + vec2(0., uSimTexel.y)).r;
    vec2 g = vec2(hR - hL, hU - hD);
    g += breeze * vec2(sin(px.x * .017 + t * 1.1 + sin(px.y * .011 + t * .4) * 2.), cos(px.y * .02 - t * .9 + sin(px.x * .009 - t * .3) * 2.));
    g += breeze * .5 * vec2(sin(px.y * .043 + t * 1.7), cos(px.x * .039 - t * 1.5));
    return g;
}
float surfaceCurvature(vec2 uv) {
    float h0 = texture(uHeight, uv).r;
    return texture(uHeight, uv - vec2(uSimTexel.x, 0.)).r + texture(uHeight, uv + vec2(uSimTexel.x, 0.)).r
         + texture(uHeight, uv - vec2(0., uSimTexel.y)).r + texture(uHeight, uv + vec2(0., uSimTexel.y)).r - 4. * h0;
}
`;

export type WorldAction = { label: string; run: () => void; pressed?: () => boolean };
/** `setProgress` hears how far the page has scrolled through the hero, 0 to 1. */
export type World = { actions?: WorldAction[]; setProgress?: (p: number) => void; destroy: () => void };

export type WorldContext = {
    canvas: HTMLCanvasElement;
    gl: WebGL2RenderingContext;
    vao: WebGLVertexArrayObject;
    reduced: boolean;
    serif: string;
    sans: string;
    onInteract: () => void;
};

/** Runs `frame` every animation frame until the returned stop is called. */
export function loop(frame: (dt: number, t: number) => void) {
    let raf = 0, last = performance.now(), t = 0, live = true;
    const tick = (now: number) => {
        if (!live) return;
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        if (!document.hidden) {
            t += dt;
            frame(dt, t);
        }
        raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { live = false; cancelAnimationFrame(raf); };
}

/** Matches the canvas backing store to its CSS size. Returns CSS width and height. */
export function fit(canvas: HTMLCanvasElement) {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const W = canvas.clientWidth, H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    return { W, H, dpr };
}
