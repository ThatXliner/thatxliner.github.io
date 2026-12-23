// A top-down koi pond. The floor (stones and the name) and the koi are drawn
// into an offscreen "underwater" image; a height-field wave simulation bends
// that image, throws caustics on it and catches the sun. Ducks, lily pads,
// food and lanterns float on top.

type Pt = { x: number; y: number };

type Koi = {
    x: number;
    y: number;
    heading: number;
    speed: number;
    turn: number;
    length: number;
    width: number;
    seed: number;
    palette: number;
    depth: number;
    restDepth: number;
    phase: number;
    trail: Pt[];
};

type Duck = { x: number; y: number; heading: number; speed: number; dip: number; wake: number; bob: number; seed: number };
type Pellet = { x: number; y: number; age: number };
type Pad = { x: number; y: number; r: number; rot: number; flower: number; phase: number };
type Lantern = { x: number; y: number; vx: number; vy: number; phase: number };

const SIM_SCALE = 3;
const MAX_DROPS = 16;
const MAX_LANTERNS = 4;

const FULLSCREEN_VS = `#version 300 es
const vec2 P[3] = vec2[3](vec2(-1., -1.), vec2(3., -1.), vec2(-1., 3.));
out vec2 vUv;
void main() { vec2 p = P[gl_VertexID]; vUv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;

const COMMON = `
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
    return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 17.1; a *= .5; } return s; }
`;

const SIM_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uState; uniform vec2 uTexel; uniform vec2 uSize;
uniform vec4 uDrops[${MAX_DROPS}]; uniform int uDropCount;
void main() {
    vec4 s = texture(uState, vUv);
    vec2 tx = vec2(uTexel.x, 0.), ty = vec2(0., uTexel.y);
    float edges = texture(uState, vUv + tx).r + texture(uState, vUv - tx).r + texture(uState, vUv + ty).r + texture(uState, vUv - ty).r;
    float diags = texture(uState, vUv + tx + ty).r + texture(uState, vUv + tx - ty).r + texture(uState, vUv - tx + ty).r + texture(uState, vUv - tx - ty).r;
    float avg = (edges * 2. + diags) / 12.;
    s.g += (avg - s.r) * 2.;
    s.g *= .993;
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

const FLOOR_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform vec2 uRes; uniform sampler2D uText;
${COMMON}
vec3 voro(vec2 p) {
    vec2 g = floor(p), f = fract(p); float d1 = 8., d2 = 8., id = 0.;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec2 b = vec2(i, j); vec2 r = b + hash22(g + b) * .85 - f; float d = dot(r, r);
        if (d < d1) { d2 = d1; d1 = d; id = hash12(g + b); } else if (d < d2) d2 = d;
    }
    return vec3(sqrt(d1), sqrt(d2), id);
}
// Nearest feature point: offset to it, second-nearest distance, cell id.
vec4 cell(vec2 p, out float id) {
    vec2 g = floor(p), f = fract(p); vec2 best = vec2(8.); float d1 = 8., d2 = 8.;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec2 b = vec2(i, j); vec2 r = b + hash22(g + b) * .8 + .1 - f; float d = dot(r, r);
        if (d < d1) { d2 = d1; d1 = d; best = r; id = hash12(g + b); } else if (d < d2) d2 = d;
    }
    return vec4(best, sqrt(d1), sqrt(d2));
}
// One layer of pebbles lying in sand: colour where covered, alpha = coverage.
vec4 pebbles(vec2 p, float size, float fill, float sparse, vec3 L) {
    float id; vec4 c = cell(p / size, id);
    float rad = mix(.22, .5, pow(fract(id * 4.7), .7)) * fill;
    float ang = fract(id * 6.1) * 3.14159; vec2 r = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * c.xy / rad; r.x *= mix(.7, 1.15, fract(id * 9.3));
    float d = length(r);
    float m = smoothstep(1., .82, d) * smoothstep(0., .06, c.w - c.z) * step(sparse, fract(id * 2.9));
    vec3 n = normalize(vec3(-r * .9, sqrt(max(0., 1. - min(d * d, 1.)))));
    vec3 pal = mix(vec3(.56, .51, .43), vec3(.68, .62, .52), fract(id * 7.13));
    pal = mix(pal, vec3(.47, .47, .45), step(.75, fract(id * 3.31)));
    pal = mix(pal, vec3(.6, .44, .32), step(.88, fract(id * 5.77)));
    pal = mix(pal, vec3(.78, .74, .66), step(.94, fract(id * 8.1)));
    pal *= .85 + .3 * noise(p * .4 + id * 50.);
    vec3 col = pal * (.62 + .45 * max(dot(n, L), 0.)) + pow(max(dot(n, normalize(L + vec3(0, 0, 1))), 0.), 30.) * .12;
    return vec4(col, m);
}
void main() {
    vec2 px = vec2(vUv.x, 1. - vUv.y) * uRes;
    float scale = clamp(uRes.x / 1400., .6, 1.2);
    vec2 c = (vUv - .5) * vec2(uRes.x / uRes.y, 1.);
    vec3 L = normalize(vec3(-.45, -.55, .75));

    vec3 col = vec3(.6, .54, .43) * (.86 + .1 * noise(px * .3) + .1 * fbm(px * .01));
    float middle = smoothstep(.2, .75, length(c * vec2(.75, 1.1)));
    // Contact shadow: sand darkens near each stone before the stone is drawn.
    for (int k = 0; k < 2; k++) {
        float size = (k == 0 ? 42. : 21.) * scale;
        float fill = mix(.45, 1., middle);
        float sparse = k == 0 ? mix(.45, .1, middle) : mix(.85, .55, middle);
        vec4 sh = pebbles(px - vec2(-3., -4.) * scale, size, fill * 1.12, sparse, L);
        col *= 1. - sh.a * .16;
        vec4 p = pebbles(px + float(k) * 91.7, size, fill, sparse, L);
        col = mix(col, p.rgb, p.a);
    }

    float id; vec4 big = cell(px / (150. * scale) + 7., id);
    vec2 rb = big.xy / mix(.38, .48, fract(id * 3.7));
    float db = length(rb);
    float edge = smoothstep(.55, 1., length(c * vec2(.9, 1.2)));
    float bm = smoothstep(1., .9, db) * step(.35, fract(id * 5.3)) * edge;
    vec3 bn = normalize(vec3(-rb * 1.1, sqrt(max(0., 1. - min(db * db, 1.)))));
    vec3 bigCol = mix(vec3(.3, .31, .28), vec3(.46, .45, .39), fract(id * 9.1)) * (.4 + .75 * max(dot(bn, L), 0.));
    bigCol = mix(bigCol, vec3(.22, .34, .15), .6 * smoothstep(.5, .78, fbm(px * .015 + id * 9.)) * smoothstep(.3, 1., bn.z));
    col *= 1. - .4 * smoothstep(1.25, .9, length(rb - vec2(-.08, -.1))) * step(.35, fract(id * 5.3)) * edge;
    col = mix(col, bigCol, bm);

    vec2 sh = vec2(-5., 7.) * scale / uRes;
    float shadow = textureLod(uText, vUv + sh, 3.).a;
    col *= 1. - shadow * .4;
    float t = texture(uText, vUv).a;
    vec3 inlay = vec3(.98, .95, .88) * (.92 + .08 * noise(px * .6));
    col = mix(col, inlay, t);
    o = vec4(col, t * .7);
}`;

const COPY_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o; uniform sampler2D uTex;
void main() { o = texture(uTex, vUv); }`;

const KOI_VS = `#version 300 es
in vec2 aPos; in vec2 aSA; in vec4 aMeta;
uniform vec2 uRes; uniform vec2 uShadowOff; uniform float uShadow;
out vec2 vSA; out vec4 vMeta;
void main() {
    vec2 p = aPos + uShadow * uShadowOff * (.35 + aMeta.z);
    vec2 c = p / uRes * 2. - 1.;
    gl_Position = vec4(c.x, -c.y, 0., 1.);
    vSA = aSA; vMeta = aMeta;
}`;

const KOI_FS = `#version 300 es
precision highp float;
in vec2 vSA; in vec4 vMeta; out vec4 o;
uniform float uShadow; uniform float uDusk;
${COMMON}
vec3 paletteBase(float p) {
    if (p < .5) return vec3(.96, .94, .9);
    if (p < 1.5) return vec3(.08, .08, .09);
    if (p < 2.5) return vec3(.98, .72, .2);
    return vec3(.62, .66, .7);
}
vec3 palettePatch(float p) {
    if (p < .5) return vec3(.93, .3, .1);
    if (p < 1.5) return vec3(.92, .32, .12);
    if (p < 2.5) return vec3(1., .82, .4);
    return vec3(.88, .55, .25);
}
void main() {
    float s = vSA.x, a = vSA.y, kind = vMeta.y, seed = vMeta.x, depth = vMeta.z, pal = vMeta.w;
    if (uShadow > .5) {
        float m = kind > .5 ? (1. - smoothstep(.3, 1., length(vec2(s * 2. - 1., a)))) * .6 : smoothstep(1.25, .1, abs(a));
        if (kind < .5 && s > .8) m *= .5;
        o = vec4(0., .02, .03, m * (.42 - depth * .22));
        return;
    }
    vec3 col; float alpha;
    if (kind > .5) {
        float r = length(vec2(s * 2. - 1., a));
        alpha = (1. - smoothstep(.5, 1., r)) * .4 * smoothstep(0., .25, s);
        alpha *= .7 + .3 * sin(atan(a, s + .2) * 14.);
        col = mix(palettePatch(pal), vec3(1.), .55);
    } else {
        alpha = smoothstep(1.2, .92, abs(a));
        float n = fbm(vec2(s * 3.2, a * .9) + seed * 31.);
        float patchM = smoothstep(.5, .56, n + (pal > 2.5 ? -.08 : 0.));
        col = mix(paletteBase(pal), palettePatch(pal), patchM);
        if (pal > .5 && pal < 1.5) col = mix(col, vec3(.95, .93, .88), smoothstep(.55, .6, fbm(vec2(s * 5., a) + seed * 7.)) * (1. - patchM));
        if (pal > 2.5) col *= .85 + .3 * smoothstep(.2, .9, abs(sin(s * 40. + a * 2.)));
        float cyl = sqrt(max(0., 1. - a * a));
        col *= .5 + .62 * cyl;
        col += pow(cyl, 10.) * .14 * smoothstep(.15, .5, s) * (1. - smoothstep(.6, .8, s));
        if (s > .8) {
            float tt = (s - .8) / .2;
            alpha *= .7 - tt * .25;
            alpha *= .78 + .22 * sin(a * 22.);
            alpha *= 1. - smoothstep(.55, .95, tt) * smoothstep(.45, 0., abs(a));
            col = mix(col, vec3(1.), .25);
        }
        float eye = length(vec2((s - .085) * 9., abs(a) - .62));
        col = mix(col, vec3(.02), smoothstep(.16, .1, eye));
    }
    vec3 water = mix(vec3(.16, .38, .42), vec3(.04, .08, .16), uDusk);
    col = mix(col, water, depth * .22);
    o = vec4(col, alpha);
}`;

const WATER_FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uScene, uHeight; uniform vec2 uRes, uSimTexel; uniform float uTime, uDusk;
uniform vec4 uLanterns[${MAX_LANTERNS}];
#define TAU 6.28318530718
float caustic(vec2 uv, float time) {
    vec2 p = mod(uv * TAU, TAU) - 250.;
    vec2 i = p; float c = 1.; float inten = .005;
    for (int n = 0; n < 5; n++) {
        float t = time * (1. - (3.5 / float(n + 1)));
        i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
        c += 1. / length(vec2(p.x / (sin(i.x + t) / inten), p.y / (cos(i.y + t) / inten)));
    }
    c /= 5.; c = 1.17 - pow(c, 1.4);
    return pow(abs(c), 8.);
}
float H(vec2 uv) { return texture(uHeight, uv).r; }
void main() {
    vec2 px = vec2(vUv.x, 1. - vUv.y) * uRes;
    float hL = H(vUv - vec2(uSimTexel.x, 0.)), hR = H(vUv + vec2(uSimTexel.x, 0.));
    float hD = H(vUv - vec2(0., uSimTexel.y)), hU = H(vUv + vec2(0., uSimTexel.y)), h0 = H(vUv);
    vec2 g = vec2(hR - hL, hU - hD);
    float t = uTime;
    g += .006 * vec2(sin(px.x * .017 + t * 1.1 + sin(px.y * .011 + t * .4) * 2.), cos(px.y * .02 - t * .9 + sin(px.x * .009 - t * .3) * 2.));
    g += .003 * vec2(sin(px.y * .043 + t * 1.7), cos(px.x * .039 - t * 1.5));
    vec3 n = normalize(vec3(-g * 5., 1.));

    vec2 off = n.xy * .045; off.x *= uRes.y / uRes.x;
    vec3 under = vec3(texture(uScene, vUv + off).r, texture(uScene, vUv + off * 1.04).g, texture(uScene, vUv + off * 1.08).b);

    vec2 cuv = px / 600. + n.xy * .35;
    float caus = caustic(cuv, t * .32) * .65 + caustic(cuv * 1.41 + .37, t * .27 + 3.) * .45;
    float lap = hL + hR + hU + hD - 4. * h0;
    caus += clamp(-lap * 26., -.3, 1.4);

    vec2 e = abs(vUv - .5) * 2.;
    float edge = pow(max(e.x, e.y), 3.5) * .55 + dot(e, e) * .08;

    vec3 tint = mix(vec3(.5, .86, .92), vec3(.2, .3, .5), uDusk);
    vec3 deep = mix(vec3(.02, .2, .3), vec3(.01, .03, .08), uDusk);
    float clarity = texture(uScene, vUv + off).a * (1. - uDusk * .7);
    vec3 col = under * mix(tint, vec3(.94, .98, .97), clarity) * mix(1., .35, uDusk);
    col += under * caus * mix(vec3(1., .97, .85) * 1.25, vec3(.3, .45, .8) * .12, uDusk);
    for (int i = 0; i < ${MAX_LANTERNS}; i++) {
        vec4 l = uLanterns[i];
        if (l.z <= 0.) continue;
        vec2 d = px - l.xy + n.xy * 30.;
        float r2 = dot(d, d) / (l.w * l.w);
        col += under * vec3(1., .62, .3) * l.z * exp(-r2) * 1.5;
        col += vec3(1., .5, .2) * l.z * .025 * exp(-r2 * .3);
    }
    col = mix(col, deep, clamp(edge, 0., .8));

    vec3 sky = mix(vec3(.78, .9, 1.), vec3(.12, .16, .3), uDusk);
    col = mix(col, sky, clamp(.03 + (1. - n.z) * 3.5, 0., .3));
    vec3 L = normalize(vec3(-.45, .55, .75));
    float spec = pow(max(dot(n, normalize(L + vec3(0., 0., 1.))), 0.), 160.);
    col += spec * mix(vec3(1., .97, .88) * 1.6, vec3(1., .75, .45) * .5, uDusk);
    o = vec4(col, 1.);
}`;

const SPRITE_VS = `#version 300 es
in vec2 aCorner;
uniform vec2 uRes, uCenter; uniform float uHalf, uAngle;
out vec2 vLocal;
void main() {
    vLocal = aCorner * uHalf;
    float c = cos(uAngle), s = sin(uAngle);
    vec2 p = uCenter + vec2(c * vLocal.x - s * vLocal.y, s * vLocal.x + c * vLocal.y);
    vec2 cl = p / uRes * 2. - 1.;
    gl_Position = vec4(cl.x, -cl.y, 0., 1.);
}`;

const SPRITE_FS = `#version 300 es
precision highp float;
in vec2 vLocal; out vec4 o;
uniform int uKind; uniform float uScale, uAngle, uDip, uFlower, uAlpha, uDusk, uSeed;
${COMMON}
vec2 toLocal(vec2 world) { float c = cos(-uAngle), s = sin(-uAngle); return vec2(c * world.x - s * world.y, s * world.x + c * world.y); }
vec3 toWorld(vec3 n) { float c = cos(uAngle), s = sin(uAngle); return vec3(c * n.x - s * n.y, s * n.x + c * n.y, n.z); }

// Each duck part is an ellipsoid seen from above: returns height, writes normal and coverage.
float part(vec2 p, vec2 c, vec3 ax, float base, inout vec3 n, inout float cover, inout float best, inout float second, inout float id, float pid) {
    vec2 q = (p - c) / ax.xy; float r2 = dot(q, q);
    float aa = fwidth(r2) * 1.2 + 1e-4;
    cover = max(cover, smoothstep(1., 1. - aa, r2));
    if (r2 >= 1.) return best;
    float z = sqrt(1. - r2); float h = base + z * ax.z;
    if (h > best) { second = best; best = h; n = normalize(vec3(q.x / ax.x, q.y / ax.y, z / ax.z)); id = pid; }
    else if (h > second) second = h;
    return best;
}

vec4 duck(vec2 p) {
    vec3 L = normalize(vec3(-.45, -.55, .75));
    vec2 sp = p - toLocal(vec2(7., 9.) * uScale);
    sp /= uScale;
    float sh = smoothstep(1.35, .15, length((sp - vec2(-3., 0.)) / vec2(36., 24.))) * .55
             + smoothstep(1.3, .1, length((sp - vec2(24. + uDip * 8., 0.)) / vec2(14., 12.))) * .35;
    vec4 shadow = vec4(0., .03, .05, min(sh, .5) * (1. - uDusk * .5));

    vec2 q = p / uScale;
    vec3 n = vec3(0, 0, 1); float cover = 0., best = -1., second = -1., id = 0.;
    float hf = uDip * 9.;
    float hb = 15. - uDip * 11.;
    part(q, vec2(-26., 0.), vec3(13., 9., 9.), 6., n, cover, best, second, id, 1.);
    part(q, vec2(-4., 0.), vec3(30., 20., 15.), 0., n, cover, best, second, id, 1.);
    part(q, vec2(-9., 0.), vec3(23., 16.5, 17.5), 0., n, cover, best, second, id, 2.);
    part(q, vec2(10., 0.), vec3(16., 15., 13.), 0., n, cover, best, second, id, 1.);
    part(q, vec2(22. + hf, 0.), vec3(11.5, 10.5, 11.), hb, n, cover, best, second, id, 3.);
    part(q, vec2(34.5 + hf, 0.), vec3(8.5, 5.5, 3.), hb + 4., n, cover, best, second, id, 4.);
    if (cover <= 0.) return shadow;

    vec3 nw = toWorld(n);
    float dif = max(dot(nw, L), 0.);
    float ao = mix(.72, 1., smoothstep(0., 3.5, best - second));
    vec3 base = id > 3.5 ? vec3(1., .58, .14) : vec3(.97, .95, .9);
    if (id > 1.5 && id < 2.5) base *= .97;
    vec3 amb = mix(vec3(.78, .86, .9), vec3(.42, .45, .58), uDusk);
    vec3 sun = mix(vec3(1., .97, .9), vec3(.75, .55, .4), uDusk);
    vec3 col = base * (amb * .78 + sun * dif * .42) * ao;
    col += pow(max(dot(reflect(-L, nw), vec3(0, 0, 1)), 0.), 24.) * .25 * sun;
    vec2 eq = vec2(q.x - (27. + hf), abs(q.y) - 6.5);
    col = mix(col, vec3(.03), smoothstep(2.4, 1.6, length(eq)) * step(2.5, id) * step(id, 3.5));
    col = mix(col, vec3(.5, .62, .66) * .6, (1. - smoothstep(0., 2., best)) * .5);
    return vec4(mix(shadow.rgb, col, cover), max(shadow.a, cover));
}

vec4 pad(vec2 p) {
    vec2 sp = (p - toLocal(vec2(5., 7.))) / uScale;
    float shadow = smoothstep(1.15, .85, length(sp)) * .35;
    vec2 q = p / uScale;
    float ang = atan(q.y, q.x);
    float r = length(q) * (1. + .025 * sin(ang * 7. + uSeed * 20.) + .015 * sin(ang * 13. + uSeed * 7.));
    float notch = smoothstep(.16, .12, abs(ang)) * step(.06, r);
    float aa = fwidth(r) * 1.5;
    float cover = smoothstep(1., 1. - aa, r) * (1. - notch);
    vec3 green = mix(vec3(.24, .38, .17), vec3(.38, .48, .22), uSeed);
    vec3 col = green * (.85 + .25 * fbm(q * 4. + uSeed * 9.));
    col = mix(col, vec3(.55, .58, .25), .35 * smoothstep(.55, .8, fbm(q * 2.5 + uSeed * 3.)));
    col = mix(col, vec3(.45, .22, .16), smoothstep(.9, 1., r) * .55);
    float veins = smoothstep(.06, 0., abs(sin(ang * 9. + uSeed * 3.)) - .0) * smoothstep(.12, .3, r);
    col = mix(col, col * 1.3 + .05, veins * .35);
    col *= .8 + .25 * smoothstep(1., .7, r);
    col = mix(col, col * .7, smoothstep(.86, .98, r));
    col += vec3(.9, 1., .9) * .12 * smoothstep(.5, .0, length(q - vec2(-.3, -.35)));
    col *= mix(1., .32, uDusk);
    vec4 res = vec4(mix(vec3(0., .03, .05), col, cover), max(shadow * (1. - cover), cover));
    if (uFlower > .5) {
        vec2 fq = (q - vec2(-.25, .2)) / .55;
        float fr = length(fq), fa = atan(fq.y, fq.x);
        float petals1 = .55 + .45 * pow(abs(cos(fa * 4. + uSeed * 2.)), .6);
        float petals2 = .45 + .4 * pow(abs(cos(fa * 4. + .8 + uSeed * 2.)), .6);
        float m1 = smoothstep(petals1, petals1 - .06, fr);
        float m2 = smoothstep(petals2 * .8, petals2 * .8 - .06, fr);
        vec3 pet = mix(vec3(.98, .86, .9), vec3(1., .96, .97), smoothstep(.2, .8, fr));
        pet *= .8 + .2 * cos(fa * 8.);
        vec3 fcol = mix(pet * .88, pet, m2);
        fcol = mix(fcol, vec3(1., .8, .25), smoothstep(.17, .12, fr));
        fcol *= mix(1., .45, uDusk);
        float fsh = smoothstep(1.1, .4, length(fq - vec2(.12, .16))) * .3 * (1. - m1);
        res.rgb = mix(res.rgb * (1. - fsh), fcol, m1);
        res.a = max(res.a, m1);
    }
    return res;
}

vec4 pellet(vec2 p) {
    vec2 q = p / uScale;
    float r = length(q);
    float cover = smoothstep(1., .8, r);
    vec3 col = vec3(.5, .34, .2) * (.7 + .5 * smoothstep(.9, 0., length(q - vec2(-.35, -.35))));
    float sh = smoothstep(1.6, .6, length(q - vec2(.6, .8))) * .35;
    return vec4(mix(vec3(0., .02, .03), col * mix(1., .45, uDusk), cover), max(cover, sh) * uAlpha);
}

vec4 lantern(vec2 p) {
    vec2 q = p / uScale;
    float r = length(q);
    float body = smoothstep(1., .9, r);
    float glow = exp(-r * r * .45) * .45;
    vec3 col = mix(vec3(1., .55, .2), vec3(1., .9, .65), smoothstep(.9, .1, r));
    col *= .9 + .1 * smoothstep(.0, .25, abs(fract(q.x * 2.5) - .5));
    col = mix(col, vec3(.35, .12, .06), smoothstep(.82, .95, r));
    vec4 b = vec4(col, body);
    vec4 g = vec4(vec3(1., .6, .3), glow * (1. - body));
    return vec4(b.rgb * b.a + g.rgb * g.a, max(b.a, g.a)) * uAlpha;
}

void main() {
    vec4 c;
    if (uKind == 0) c = duck(vLocal);
    else if (uKind == 1) c = pad(vLocal);
    else if (uKind == 2) c = pellet(vLocal);
    else { c = lantern(vLocal); o = c; return; }
    o = vec4(c.rgb * c.a, c.a);
}`;

function compile(gl: WebGL2RenderingContext, type: number, src: string) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
    return s;
}

function program(gl: WebGL2RenderingContext, vs: string, fs: string) {
    const p = gl.createProgram()!;
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link");
    const cache = new Map<string, WebGLUniformLocation | null>();
    const u = (name: string) => {
        if (!cache.has(name)) cache.set(name, gl.getUniformLocation(p, name));
        return cache.get(name)!;
    };
    return { p, u };
}

type Target = { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number };

function target(gl: WebGL2RenderingContext, w: number, h: number, internal: number, format: number, type: number): Target {
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null);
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

function freeTarget(gl: WebGL2RenderingContext, t: Target | null) {
    if (!t) return;
    gl.deleteTexture(t.tex);
    gl.deleteFramebuffer(t.fbo);
}

function rand(seed: number) {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function steer(current: number, desired: number, rate: number) {
    const d = wrapAngle(desired - current);
    return current + Math.max(-rate, Math.min(rate, d));
}

// Pushes a heading back toward the middle when it nears an edge.
function edgeHeading(x: number, y: number, heading: number, w: number, h: number, margin: number) {
    let fx = Math.cos(heading), fy = Math.sin(heading);
    if (x < margin) fx += (margin - x) / margin * 2;
    if (x > w - margin) fx -= (x - (w - margin)) / margin * 2;
    if (y < margin) fy += (margin - y) / margin * 2;
    if (y > h - margin) fy -= (y - (h - margin)) / margin * 2;
    return Math.atan2(fy, fx);
}

function koiWidth(s: number, W: number) {
    if (s < 0.3) return W * (0.42 + 0.58 * Math.pow(Math.sin((s / 0.3) * Math.PI * 0.5), 0.7));
    if (s < 0.8) {
        const t = (s - 0.3) / 0.5;
        return W * (1 - 0.82 * t * t * (3 - 2 * t));
    }
    const t = (s - 0.8) / 0.2;
    return W * (0.18 + 0.95 * Math.pow(t, 0.75));
}

const SEGMENTS = 20;
const FLOATS = 8;

export async function startPond(canvas: HTMLCanvasElement, opts: { onFed?: () => void } = {}) {
    const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, premultipliedAlpha: false });
    if (!gl) return null;
    const halfFloat = gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "off";

    const sim = program(gl, FULLSCREEN_VS, SIM_FS);
    const floor = program(gl, FULLSCREEN_VS, FLOOR_FS);
    const copy = program(gl, FULLSCREEN_VS, COPY_FS);
    const water = program(gl, FULLSCREEN_VS, WATER_FS);
    const koiProg = program(gl, KOI_VS, KOI_FS);
    const sprite = program(gl, SPRITE_VS, SPRITE_FS);

    const emptyVao = gl.createVertexArray()!;

    const koiVao = gl.createVertexArray()!;
    const koiBuf = gl.createBuffer()!;
    gl.bindVertexArray(koiVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, koiBuf);
    const stride = FLOATS * 4;
    for (const [name, size, offset] of [["aPos", 2, 0], ["aSA", 2, 8], ["aMeta", 4, 16]] as const) {
        const loc = gl.getAttribLocation(koiProg.p, name);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset);
    }

    const spriteVao = gl.createVertexArray()!;
    gl.bindVertexArray(spriteVao);
    const quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    const cornerLoc = gl.getAttribLocation(sprite.p, "aCorner");
    gl.enableVertexAttribArray(cornerLoc);
    gl.vertexAttribPointer(cornerLoc, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    const textTex = gl.createTexture()!;
    const textCanvas = document.createElement("canvas");

    const serif = getComputedStyle(document.documentElement).getPropertyValue("--font-serif").trim() || "Georgia, serif";
    const sans = getComputedStyle(document.documentElement).getPropertyValue("--font-sans").trim() || "system-ui, sans-serif";
    await Promise.all([document.fonts.load(`italic 500 200px ${serif}`), document.fonts.load(`400 24px ${sans}`)]).catch(() => {});

    let W = 0, H = 0, dpr = 1;
    let simA: Target | null = null, simB: Target | null = null, floorT: Target | null = null, sceneT: Target | null = null;
    let simW = 0, simH = 0;

    const koi: Koi[] = [];
    const ducks: Duck[] = [];
    const pellets: Pellet[] = [];
    const pads: Pad[] = [];
    const lanterns: Lantern[] = [];
    const drops: number[] = [];
    let dusk = 0, duskTarget = 0;
    let fed = false;

    const addDrop = (x: number, y: number, r: number, s: number) => {
        if (drops.length / 4 >= MAX_DROPS) return;
        drops.push(x, y, r, s);
    };

    function drawText() {
        textCanvas.width = Math.round(W * dpr);
        textCanvas.height = Math.round(H * dpr);
        const ctx = textCanvas.getContext("2d")!;
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = "#fff";
        ctx.textAlign = "center";
        ctx.textBaseline = "alphabetic";
        const narrow = W < 640;
        const size = Math.min(W * (narrow ? 0.25 : 0.2), H * 0.3);
        const cy = H * 0.5;
        ctx.font = `italic 500 ${size}px ${serif}`;
        if (narrow) {
            ctx.fillText("Bryan", W / 2, cy - size * 0.05);
            ctx.fillText("Hu", W / 2, cy + size * 0.78);
        } else {
            ctx.fillText("Bryan Hu", W / 2, cy + size * 0.28);
        }
        const small = Math.max(13, Math.min(20, size * 0.11));
        ctx.font = `400 ${small}px ${sans}`;
        ctx.globalAlpha = 0.85;
        ctx.fillText("hi, I’m", W / 2 - size * (narrow ? 0.8 : 1.6), cy - size * (narrow ? 0.85 : 0.55));
        ctx.fillText("I make things on screens and on film.", W / 2, cy + size * (narrow ? 1.25 : 0.72));
        ctx.globalAlpha = 1;

        gl!.bindTexture(gl!.TEXTURE_2D, textTex);
        gl!.pixelStorei(gl!.UNPACK_FLIP_Y_WEBGL, true);
        gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, textCanvas);
        gl!.pixelStorei(gl!.UNPACK_FLIP_Y_WEBGL, false);
        gl!.generateMipmap(gl!.TEXTURE_2D);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR_MIPMAP_LINEAR);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
    }

    function fullscreen(t: Target | null) {
        gl!.bindFramebuffer(gl!.FRAMEBUFFER, t ? t.fbo : null);
        gl!.viewport(0, 0, t ? t.w : canvas.width, t ? t.h : canvas.height);
        gl!.bindVertexArray(emptyVao);
        gl!.drawArrays(gl!.TRIANGLES, 0, 3);
    }

    function renderFloor() {
        gl!.disable(gl!.BLEND);
        gl!.useProgram(floor.p);
        gl!.uniform2f(floor.u("uRes"), W, H);
        gl!.activeTexture(gl!.TEXTURE0);
        gl!.bindTexture(gl!.TEXTURE_2D, textTex);
        gl!.uniform1i(floor.u("uText"), 0);
        fullscreen(floorT);
    }

    function populate() {
        const r = rand(7);
        const scale = Math.max(0.65, Math.min(1.15, Math.min(W, H * 1.4) / 1100));
        koi.length = 0;
        const count = W < 640 ? 6 : 9;
        for (let i = 0; i < count; i++) {
            const length = (78 + r() * 46) * scale;
            const k: Koi = {
                x: r() * W,
                y: r() * H,
                heading: r() * Math.PI * 2,
                speed: 30 + r() * 20,
                turn: 0,
                length,
                width: length * 0.15,
                seed: r() * 10,
                palette: [0, 0, 0, 1, 2, 3, 0, 1, 2][i % 9],
                depth: 0.3 + r() * 0.5,
                restDepth: 0.3 + r() * 0.5,
                phase: r() * 10,
                trail: [],
            };
            k.trail = Array.from({ length: SEGMENTS + 2 }, (_, j) => ({
                x: k.x - Math.cos(k.heading) * (j * k.length) / SEGMENTS,
                y: k.y - Math.sin(k.heading) * (j * k.length) / SEGMENTS,
            }));
            koi.push(k);
        }
        ducks.length = 0;
        const duckCount = W < 640 ? 2 : 3;
        for (let i = 0; i < duckCount; i++) {
            ducks.push({ x: W * (0.25 + 0.25 * i) + r() * 40, y: H * (0.25 + r() * 0.5), heading: r() * 6.28, speed: 12, dip: 0, wake: 0, bob: r() * 6, seed: r() });
        }
        pads.length = 0;
        const padSpots = [
            [0.06, 0.18], [0.13, 0.08], [0.03, 0.4], [0.92, 0.12], [0.97, 0.32], [0.86, 0.05],
            [0.08, 0.86], [0.17, 0.95], [0.9, 0.82], [0.97, 0.66], [0.8, 0.95], [0.03, 0.66],
        ];
        for (const [i, [px, py]] of padSpots.entries()) {
            if (W < 640 && i % 2 === 1) continue;
            pads.push({ x: px * W + (r() - 0.5) * 30, y: py * H + (r() - 0.5) * 30, r: (26 + r() * 24) * scale, rot: r() * 6.28, flower: i % 4 === 1 ? 1 : 0, phase: r() * 6 });
        }
        lanterns.length = 0;
        for (let i = 0; i < (W < 640 ? 2 : 3); i++) {
            lanterns.push({ x: W * (0.2 + 0.3 * i + r() * 0.1), y: H * (0.3 + r() * 0.4), vx: (r() - 0.5) * 8, vy: (r() - 0.5) * 6, phase: r() * 6 });
        }
    }

    function resize() {
        dpr = Math.min(devicePixelRatio || 1, 2);
        W = canvas.clientWidth;
        H = canvas.clientHeight;
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
        for (const t of [simA, simB, floorT, sceneT]) freeTarget(gl!, t);
        simW = Math.ceil(W / SIM_SCALE);
        simH = Math.ceil(H / SIM_SCALE);
        if (halfFloat) {
            simA = target(gl!, simW, simH, gl!.RGBA16F, gl!.RGBA, gl!.HALF_FLOAT);
            simB = target(gl!, simW, simH, gl!.RGBA16F, gl!.RGBA, gl!.HALF_FLOAT);
        }
        floorT = target(gl!, canvas.width, canvas.height, gl!.RGBA8, gl!.RGBA, gl!.UNSIGNED_BYTE);
        sceneT = target(gl!, canvas.width, canvas.height, gl!.RGBA8, gl!.RGBA, gl!.UNSIGNED_BYTE);
        drawText();
        renderFloor();
        populate();
    }

    const koiData = new Float32Array(16 * (SEGMENTS * 6 + 12) * FLOATS);

    function buildKoi() {
        let o = 0;
        const put = (x: number, y: number, s: number, a: number, k: Koi, kind: number) => {
            koiData[o++] = x; koiData[o++] = y; koiData[o++] = s; koiData[o++] = a;
            koiData[o++] = k.seed; koiData[o++] = kind; koiData[o++] = k.depth; koiData[o++] = k.palette;
        };
        for (const k of koi) {
            const spine: Pt[] = [];
            // Walk back along where the head has been, so the body follows its own path.
            let seg = 0, carry = 0;
            let prev: Pt = { x: k.x, y: k.y };
            const pts = [prev, ...k.trail];
            const step = k.length / SEGMENTS;
            spine.push(prev);
            for (let i = 1; i <= SEGMENTS; i++) {
                let need = step - carry;
                carry = 0;
                let p = prev;
                while (seg < pts.length - 1) {
                    const b = pts[seg + 1];
                    const dx = b.x - p.x, dy = b.y - p.y;
                    const d = Math.hypot(dx, dy);
                    if (d >= need && d > 0) {
                        p = { x: p.x + (dx / d) * need, y: p.y + (dy / d) * need };
                        need = 0;
                        break;
                    }
                    need -= d;
                    p = b;
                    seg++;
                }
                if (need > 0) p = { x: p.x - Math.cos(k.heading) * need, y: p.y - Math.sin(k.heading) * need };
                spine.push(p);
                prev = p;
            }
            const amp = k.width * (0.22 + Math.min(1, k.speed / 90) * 0.25);
            const rows: { l: Pt; r: Pt; s: number }[] = [];
            for (let i = 0; i <= SEGMENTS; i++) {
                const s = i / SEGMENTS;
                const a = spine[Math.max(0, i - 1)], b = spine[Math.min(SEGMENTS, i + 1)];
                let tx = a.x - b.x, ty = a.y - b.y;
                const tl = Math.hypot(tx, ty) || 1;
                tx /= tl; ty /= tl;
                const nx = -ty, ny = tx;
                const wag = Math.sin(k.phase - s * 5.5) * amp * Math.pow(s, 1.4);
                const cx = spine[i].x + nx * wag, cy = spine[i].y + ny * wag;
                const w = koiWidth(s, k.width) * 1.2;
                rows.push({ l: { x: cx + nx * w, y: cy + ny * w }, r: { x: cx - nx * w, y: cy - ny * w }, s });
            }
            for (let i = 0; i < SEGMENTS; i++) {
                const A = rows[i], B = rows[i + 1];
                put(A.l.x, A.l.y, A.s, 1.2, k, 0); put(A.r.x, A.r.y, A.s, -1.2, k, 0); put(B.l.x, B.l.y, B.s, 1.2, k, 0);
                put(A.r.x, A.r.y, A.s, -1.2, k, 0); put(B.r.x, B.r.y, B.s, -1.2, k, 0); put(B.l.x, B.l.y, B.s, 1.2, k, 0);
            }
            // Pectoral fins, paddling.
            const fi = Math.round(SEGMENTS * 0.24);
            const root = spine[fi], ahead = spine[fi - 1];
            const fx = root.x - ahead.x, fy = root.y - ahead.y;
            const fl = Math.hypot(fx, fy) || 1;
            const bx = fx / fl, by = fy / fl;
            for (const side of [1, -1]) {
                const flap = 0.55 + 0.25 * Math.sin(k.phase * 0.7 + side);
                const nx = -by * side, ny = bx * side;
                const base = { x: root.x + nx * k.width * 0.55, y: root.y + ny * k.width * 0.55 };
                const dirx = bx * (1 - flap) + nx * flap, diry = by * (1 - flap) + ny * flap;
                const dl = Math.hypot(dirx, diry);
                const ux = dirx / dl, uy = diry / dl;
                const len = k.width * 1.5, half = k.width * 0.45;
                const px = -uy * half, py = ux * half;
                const q = [
                    [base.x - px, base.y - py, 0, -1], [base.x + px, base.y + py, 0, 1],
                    [base.x + ux * len + px, base.y + uy * len + py, 1, 1], [base.x + ux * len - px, base.y + uy * len - py, 1, -1],
                ];
                for (const idx of [0, 1, 2, 0, 2, 3]) put(q[idx][0], q[idx][1], q[idx][2], q[idx][3], k, 1);
            }
        }
        return o / FLOATS;
    }

    function nearestPellet(x: number, y: number, range: number) {
        let best: Pellet | null = null, bd = range * range;
        for (const p of pellets) {
            const d = (p.x - x) ** 2 + (p.y - y) ** 2;
            if (d < bd) { bd = d; best = p; }
        }
        return best;
    }

    const eat = (p: Pellet) => {
        const i = pellets.indexOf(p);
        if (i >= 0) pellets.splice(i, 1);
    };

    function update(dt: number, time: number) {
        dusk += (duskTarget - dusk) * Math.min(1, dt * 1.6);
        const scale = Math.max(0.65, Math.min(1.15, Math.min(W, H * 1.4) / 1100));

        for (const p of pellets) p.age += dt;
        for (let i = pellets.length - 1; i >= 0; i--) if (pellets[i].age > 16) pellets.splice(i, 1);

        for (const k of koi) {
            const food = nearestPellet(k.x, k.y, 280);
            let desired = k.heading + Math.sin(time * 0.3 + k.seed * 3) * 0.9 + Math.sin(time * 0.71 + k.seed) * 0.5;
            let target = 34 + Math.sin(time * 0.2 + k.seed) * 10;
            if (food) {
                desired = Math.atan2(food.y - k.y, food.x - k.x);
                target = 95;
                k.depth += (0.08 - k.depth) * dt * 1.5;
                if (Math.hypot(food.x - k.x, food.y - k.y) < k.width * 0.9) {
                    eat(food);
                    addDrop(k.x, k.y, 9, -0.35);
                }
            } else {
                k.depth += (k.restDepth - k.depth) * dt * 0.3;
            }
            for (const o of koi) {
                if (o === k) continue;
                const dx = k.x - o.x, dy = k.y - o.y;
                const d = Math.hypot(dx, dy);
                if (d < k.length * 0.6 && d > 0) desired = Math.atan2(Math.sin(desired) + dy / d * 0.8, Math.cos(desired) + dx / d * 0.8);
            }
            desired = edgeHeading(k.x, k.y, desired, W, H, 90 * scale);
            k.heading = steer(k.heading, desired, dt * (food ? 3 : 1.3));
            k.speed += (target - k.speed) * dt * 1.5;
            k.x += Math.cos(k.heading) * k.speed * dt;
            k.y += Math.sin(k.heading) * k.speed * dt;
            k.phase += dt * (3 + k.speed * 0.07);
            const last = k.trail[0];
            if (Math.hypot(k.x - last.x, k.y - last.y) > k.length / SEGMENTS / 2) {
                k.trail.unshift({ x: k.x, y: k.y });
                if (k.trail.length > SEGMENTS * 2 + 4) k.trail.pop();
            }
            if (k.depth < 0.15 && Math.random() < dt * 2) addDrop(k.x, k.y, 6, -0.05);
        }

        for (const d of ducks) {
            const food = nearestPellet(d.x, d.y, 2000);
            let desired = d.heading + Math.sin(time * 0.25 + d.seed * 9) * 0.6;
            let target = 10 + Math.sin(time * 0.17 + d.seed * 5) * 6;
            const headX = d.x + Math.cos(d.heading) * 34 * scale, headY = d.y + Math.sin(d.heading) * 34 * scale;
            if (food) {
                desired = Math.atan2(food.y - d.y, food.x - d.x);
                const dist = Math.hypot(food.x - headX, food.y - headY);
                target = Math.min(85, 20 + dist * 0.6);
                if (dist < 14 * scale) {
                    eat(food);
                    d.dip = 1;
                    addDrop(headX, headY, 10, -0.4);
                }
            }
            for (const o of ducks) {
                if (o === d) continue;
                const dx = d.x - o.x, dy = d.y - o.y;
                const dist = Math.hypot(dx, dy);
                if (dist < 80 * scale && dist > 0) {
                    d.x += (dx / dist) * (80 * scale - dist) * dt * 2;
                    d.y += (dy / dist) * (80 * scale - dist) * dt * 2;
                }
            }
            desired = edgeHeading(d.x, d.y, desired, W, H, 70 * scale);
            d.heading = steer(d.heading, desired, dt * (food ? 2.4 : 0.6));
            d.speed += (target - d.speed) * dt * 1.2;
            d.x += Math.cos(d.heading) * d.speed * dt;
            d.y += Math.sin(d.heading) * d.speed * dt;
            d.dip = Math.max(0, d.dip - dt * 2.2);
            d.bob += dt;
            d.wake += dt * (0.4 + d.speed / 25);
            if (d.wake > 0.35) {
                d.wake = 0;
                addDrop(d.x - Math.cos(d.heading) * 26 * scale, d.y - Math.sin(d.heading) * 26 * scale, 16 * scale, 0.04 + d.speed * 0.002);
            }
        }

        for (const p of pads) p.rot += Math.sin(time * 0.2 + p.phase) * dt * 0.02;

        for (const l of lanterns) {
            l.x += (l.vx + Math.sin(time * 0.1 + l.phase) * 4) * dt;
            l.y += (l.vy + Math.cos(time * 0.13 + l.phase) * 3) * dt;
            if (l.x < 60 || l.x > W - 60) l.vx = -l.vx;
            if (l.y < 60 || l.y > H - 60) l.vy = -l.vy;
            l.x = Math.max(40, Math.min(W - 40, l.x));
            l.y = Math.max(40, Math.min(H - 40, l.y));
        }
    }

    function stepSim() {
        if (!simA || !simB) return;
        gl!.disable(gl!.BLEND);
        gl!.useProgram(sim.p);
        gl!.uniform2f(sim.u("uTexel"), 1 / simW, 1 / simH);
        gl!.uniform2f(sim.u("uSize"), simW, simH);
        gl!.uniform1i(sim.u("uState"), 0);
        for (let pass = 0; pass < 2; pass++) {
            const n = pass === 0 ? drops.length / 4 : 0;
            const arr = new Float32Array(MAX_DROPS * 4);
            for (let i = 0; i < n; i++) {
                arr[i * 4] = drops[i * 4] / W;
                arr[i * 4 + 1] = 1 - drops[i * 4 + 1] / H;
                arr[i * 4 + 2] = drops[i * 4 + 2] / SIM_SCALE;
                arr[i * 4 + 3] = drops[i * 4 + 3];
            }
            gl!.uniform4fv(sim.u("uDrops"), arr);
            gl!.uniform1i(sim.u("uDropCount"), n);
            gl!.activeTexture(gl!.TEXTURE0);
            gl!.bindTexture(gl!.TEXTURE_2D, simA.tex);
            fullscreen(simB);
            [simA, simB] = [simB, simA];
        }
        drops.length = 0;
    }

    function drawSprite(kind: number, x: number, y: number, half: number, angle: number, extra: { scale: number; dip?: number; flower?: number; alpha?: number; seed?: number }) {
        gl!.uniform1i(sprite.u("uKind"), kind);
        gl!.uniform2f(sprite.u("uCenter"), x, y);
        gl!.uniform1f(sprite.u("uHalf"), half);
        gl!.uniform1f(sprite.u("uAngle"), angle);
        gl!.uniform1f(sprite.u("uScale"), extra.scale);
        gl!.uniform1f(sprite.u("uDip"), extra.dip ?? 0);
        gl!.uniform1f(sprite.u("uFlower"), extra.flower ?? 0);
        gl!.uniform1f(sprite.u("uAlpha"), extra.alpha ?? 1);
        gl!.uniform1f(sprite.u("uSeed"), extra.seed ?? 0);
        gl!.drawArrays(gl!.TRIANGLES, 0, 6);
    }

    function render(time: number) {
        stepSim();

        // Underwater: floor, then koi shadows, then koi.
        gl!.useProgram(copy.p);
        gl!.disable(gl!.BLEND);
        gl!.activeTexture(gl!.TEXTURE0);
        gl!.bindTexture(gl!.TEXTURE_2D, floorT!.tex);
        gl!.uniform1i(copy.u("uTex"), 0);
        fullscreen(sceneT);

        const verts = buildKoi();
        gl!.bindFramebuffer(gl!.FRAMEBUFFER, sceneT!.fbo);
        gl!.viewport(0, 0, sceneT!.w, sceneT!.h);
        gl!.enable(gl!.BLEND);
        // Alpha carries clarity: shadows leave it alone, koi bodies keep their own colour.
        gl!.blendFuncSeparate(gl!.SRC_ALPHA, gl!.ONE_MINUS_SRC_ALPHA, gl!.ZERO, gl!.ONE);
        gl!.useProgram(koiProg.p);
        gl!.bindVertexArray(koiVao);
        gl!.bindBuffer(gl!.ARRAY_BUFFER, koiBuf);
        gl!.bufferData(gl!.ARRAY_BUFFER, koiData.subarray(0, verts * FLOATS), gl!.DYNAMIC_DRAW);
        gl!.uniform2f(koiProg.u("uRes"), W, H);
        gl!.uniform2f(koiProg.u("uShadowOff"), 14, 18);
        gl!.uniform1f(koiProg.u("uDusk"), dusk);
        gl!.uniform1f(koiProg.u("uShadow"), 1);
        gl!.drawArrays(gl!.TRIANGLES, 0, verts);
        gl!.uniform1f(koiProg.u("uShadow"), 0);
        gl!.blendFuncSeparate(gl!.SRC_ALPHA, gl!.ONE_MINUS_SRC_ALPHA, gl!.SRC_ALPHA, gl!.ONE_MINUS_SRC_ALPHA);
        gl!.drawArrays(gl!.TRIANGLES, 0, verts);

        // The surface.
        gl!.disable(gl!.BLEND);
        gl!.useProgram(water.p);
        gl!.activeTexture(gl!.TEXTURE0);
        gl!.bindTexture(gl!.TEXTURE_2D, sceneT!.tex);
        gl!.uniform1i(water.u("uScene"), 0);
        gl!.activeTexture(gl!.TEXTURE1);
        gl!.bindTexture(gl!.TEXTURE_2D, simA ? simA.tex : floorT!.tex);
        gl!.uniform1i(water.u("uHeight"), 1);
        gl!.uniform2f(water.u("uRes"), W, H);
        gl!.uniform2f(water.u("uSimTexel"), simA ? 1 / simW : 0, simA ? 1 / simH : 0);
        gl!.uniform1f(water.u("uTime"), time);
        gl!.uniform1f(water.u("uDusk"), dusk);
        const lan = new Float32Array(MAX_LANTERNS * 4);
        lanterns.forEach((l, i) => lan.set([l.x, l.y, dusk * (0.85 + 0.15 * Math.sin(time * 3 + l.phase)), Math.min(W, H) * 0.13], i * 4));
        gl!.uniform4fv(water.u("uLanterns"), lan);
        fullscreen(null);

        // On the surface: pads, food, ducks, lanterns.
        gl!.enable(gl!.BLEND);
        gl!.blendFunc(gl!.ONE, gl!.ONE_MINUS_SRC_ALPHA);
        gl!.useProgram(sprite.p);
        gl!.bindVertexArray(spriteVao);
        gl!.uniform2f(sprite.u("uRes"), W, H);
        gl!.uniform1f(sprite.u("uDusk"), dusk);
        const scale = Math.max(0.65, Math.min(1.15, Math.min(W, H * 1.4) / 1100));
        for (const p of pads) drawSprite(1, p.x, p.y, p.r * 1.3, p.rot, { scale: p.r, flower: p.flower, seed: (p.phase % 1) });
        for (const p of pellets) drawSprite(2, p.x, p.y, 9, 0, { scale: 3.6 * scale + 1, alpha: Math.min(1, (16 - p.age) / 3) });
        for (const d of ducks) {
            const bob = 1 + Math.sin(d.bob * 2.1) * 0.012;
            drawSprite(0, d.x, d.y, 70 * scale, d.heading, { scale: scale * 1.15 * bob, dip: d.dip > 0 ? Math.sin(d.dip * Math.PI) : 0 });
        }
        if (dusk > 0.01) {
            gl!.blendFunc(gl!.ONE, gl!.ONE_MINUS_SRC_ALPHA);
            for (const l of lanterns) drawSprite(3, l.x, l.y, 90 * scale, 0, { scale: 24 * scale, alpha: dusk * (0.9 + 0.1 * Math.sin(time * 3 + l.phase)) });
        }
        gl!.bindVertexArray(null);
    }

    let lastMove: Pt | null = null;
    canvas.addEventListener("pointermove", (e) => {
        const p = { x: e.clientX, y: e.clientY };
        if (lastMove && Math.hypot(p.x - lastMove.x, p.y - lastMove.y) < 18) return;
        lastMove = p;
        addDrop(p.x, p.y, 12, 0.025);
    });
    canvas.addEventListener("pointerdown", (e) => {
        addDrop(e.clientX, e.clientY, 18, -0.9);
        const n = 3 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2, r = 6 + Math.random() * 22;
            pellets.push({ x: e.clientX + Math.cos(a) * r, y: e.clientY + Math.sin(a) * r, age: 0 });
        }
        if (pellets.length > 40) pellets.splice(0, pellets.length - 40);
        if (!fed) { fed = true; opts.onFed?.(); }
        if (reduced) frame(performance.now());
    });

    let resizeTimer = 0;
    const onResize = () => {
        clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(resize, 120);
    };
    addEventListener("resize", onResize);
    let live = true;

    resize();

    let last = performance.now();
    let clock = 0;
    function frame(now: number) {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        clock += dt;
        update(dt, clock);
        render(clock);
    }

    if (reduced) {
        for (let i = 0; i < 90; i++) update(1 / 60, i / 60);
        render(0);
    } else {
        const loop = (now: number) => {
            if (!live) return;
            if (!document.hidden) frame(now);
            else last = now;
            requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
    }

    return {
        destroy() {
            live = false;
            removeEventListener("resize", onResize);
        },
        setDusk(on: boolean) {
            duskTarget = on ? 1 : 0;
            if (reduced) { dusk = duskTarget; render(clock); }
        },
    };
}
