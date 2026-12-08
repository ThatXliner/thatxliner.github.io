import * as THREE from "three";
import { blendByChapter, chapterStart, CHAPTER_LEN, clamp01, ROAD_LEN, type ChapterId, type Frame } from "./timeline";

/** White key pitch on a real piano, in metres. The whole world is built at this scale. */
export const WK = 0.0235;
export const N_WHITE = 52;
export const KEY_LEN = 0.15;
export const KEY_H = 0.022;
export const ROAD_W = N_WHITE * WK;
const STEPS = [0, 2, 3, 5, 7, 8, 10]; // A B C D E F G, semitones above A
export const whiteX = (i: number) => (i - (N_WHITE - 1) / 2) * WK;
export const midiOf = (i: number) => 21 + 12 * Math.floor(i / 7) + STEPS[i % 7];
export const keyUnder = (x: number) => Math.round(x / WK + (N_WHITE - 1) / 2);

/** What the road is made of in each chapter: the keys' colour, how rough, and whether the black keys run on as lane marks. */
interface Skin {
    white: THREE.Color;
    black: THREE.Color;
    rough: number;
    dashes: number;
}
const skin = (white: number, black: number, rough: number, dashes: number): Skin => ({ white: new THREE.Color(white), black: new THREE.Color(black), rough, dashes });
const SKINS: Record<ChapterId, Skin> = {
    music: skin(0xefe9dc, 0x050506, 0.3, 1),
    code: skin(0x121419, 0x0b0c10, 0.5, 0),
    school: skin(0x10131b, 0x0b0c10, 0.5, 0),
    club: skin(0x16141e, 0x0b0b10, 0.45, 0),
    robot: skin(0x2f3540, 0x22262d, 0.95, 0),
    billion: skin(0x0e1017, 0x0a0b10, 0.35, 0),
    ctf: skin(0x060807, 0x040504, 0.6, 0),
    home: skin(0xeadfcd, 0x070606, 0.3, 1),
};
const mixSkin = (a: Skin, b: Skin, t: number): Skin => ({
    white: a.white.clone().lerp(b.white, t),
    black: a.black.clone().lerp(b.black, t),
    rough: a.rough + (b.rough - a.rough) * t,
    dashes: a.dashes + (b.dashes - a.dashes) * t,
});
export const skinAt = (d: number) => blendByChapter(SKINS, d, mixSkin, 10);

/** The road's colour and roughness baked along its length, read by the key shader. */
function skinTexture(which: "white" | "black") {
    const W = 2048;
    const data = new Uint8Array(W * 4);
    for (let i = 0; i < W; i++) {
        const s = skinAt(((i + 0.5) / W) * ROAD_LEN);
        const c = s[which].clone().convertLinearToSRGB();
        data.set([c.r * 255, c.g * 255, c.b * 255, s.rough * 255], i * 4);
    }
    const tex = new THREE.DataTexture(data, W, 1, THREE.RGBAFormat);
    tex.colorSpace = THREE.NoColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
}

/** Colours a key by where along the road each fragment is, so one long key changes material as it runs through the chapters. */
function skinned(material: THREE.MeshPhysicalMaterial, map: THREE.Texture) {
    material.onBeforeCompile = (shader) => {
        shader.uniforms.skinMap = { value: map };
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying float vRoad;")
            .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvRoad = -(modelMatrix * instanceMatrix * vec4(transformed, 1.0)).z;");
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", `#include <common>\nvarying float vRoad;\nuniform sampler2D skinMap;\nvec4 skinHere() { vec4 s = texture2D(skinMap, vec2(clamp(vRoad / ${ROAD_LEN.toFixed(1)}, 0.0, 1.0), 0.5)); return vec4(pow(s.rgb, vec3(2.2)), s.a); }`)
            .replace("#include <color_fragment>", "#include <color_fragment>\nvec4 skinC = skinHere();\ndiffuseColor.rgb = skinC.rgb;")
            .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = skinC.a;")
            .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.clearcoat *= 1.0 - smoothstep(0.6, 0.9, skinC.a);");
    };
    return material;
}

const CODE = `def follow(bill):
    """Walk a bill from introduction to law."""
    for step in bill.history:
        yield Event(step.date, step.action)

async def fetch_votes(chamber: str) -> list[Vote]:
    async with httpx.AsyncClient() as client:
        r = await client.get(f"{API}/{chamber}/votes")
        r.raise_for_status()
        return [Vote(**v) for v in r.json()]

class Branch:
    def __init__(self, parent=None):
        self.parent = parent
        self.text = ""

    def fork(self):
        return Branch(parent=self)

@app.get("/health")
def health():
    return {"ok": True}

for i in range(10):
    print("hello, world", i)
`.split("\n");
export const CODE_LINES = CODE;

const SYNTAX = { keyword: "#c792ea", string: "#c3e88d", type: "#ffcb6b", number: "#f78c6c", punct: "#89ddff", plain: "#e6e1d6", comment: "rgba(255,255,255,0.22)" };
const KEYWORD = /^(def|async|await|with|as|return|for|in|yield|class|if|import|from|self|None|True)$/;
export function tokenColour(token: string) {
    if (token.startsWith('"') || token.startsWith('f"')) return SYNTAX.string;
    if (KEYWORD.test(token)) return SYNTAX.keyword;
    if (/^[A-Z]/.test(token)) return SYNTAX.type;
    if (/^\d+$/.test(token)) return SYNTAX.number;
    if (/^[()[\]{}:,.=@*-]$/.test(token)) return SYNTAX.punct;
    return SYNTAX.plain;
}
export const tokens = (line: string) => line.split(/(\s+|[()[\]{}:,."=@*])/).filter(Boolean);

/** Code laid across the road, one line per row, the first line nearest you. */
function codeTexture(renderer: THREE.WebGLRenderer) {
    const W = 2048;
    const LINE = 64;
    const ROWS = 64;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = LINE * ROWS;
    const g = c.getContext("2d")!;
    g.fillStyle = "#121419";
    g.fillRect(0, 0, W, c.height);
    g.font = "500 38px ui-monospace, SFMono-Regular, Menlo, monospace";
    g.textBaseline = "middle";
    const lines = [...CODE, ...CODE, ...CODE].slice(0, ROWS);
    lines.forEach((line, n) => {
        const y = c.height - (n + 0.5) * LINE;
        g.fillStyle = SYNTAX.comment;
        g.textAlign = "right";
        g.fillText(String(n + 1), 150, y);
        g.textAlign = "left";
        let x = 200;
        for (const token of tokens(line)) {
            g.fillStyle = tokenColour(token);
            g.fillText(token, x, y);
            x += g.measureText(token).width;
        }
    });
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return { tex, rows: ROWS };
}

const DASH_GAP = 2.2;

export function createRoad(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    const unit = new THREE.BoxGeometry(1, 1, 1).translate(0, -0.5, -0.5);
    const whites = new THREE.InstancedMesh(unit, skinned(new THREE.MeshPhysicalMaterial({ roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.18 }), skinTexture("white")), N_WHITE);
    whites.receiveShadow = true;
    // Its bounds change every frame while the keys stretch.
    whites.frustumCulled = false;
    scene.add(whites);

    const blackCols: number[] = [];
    for (let i = 0; i < N_WHITE - 1; i++) if ([0, 2, 3, 5, 6].includes(i % 7)) blackCols.push(i);

    // The real black keys first, then the lane marks they turn into, nearest first, so
    // drawing the first n instances shows exactly the road built so far.
    const dashes: { col: number; front: number; length: number; height: number }[] = [];
    for (let front = -KEY_LEN - 1.2; -front < ROAD_LEN; front -= DASH_GAP) {
        const s = skinAt(-front);
        if (s.dashes < 0.02) continue;
        const near = clamp01((-front - 1) / 6);
        for (const col of blackCols) dashes.push({ col, front, length: 0.12 + near * 0.5, height: (0.012 - near * 0.008) * s.dashes });
    }
    const blacks = new THREE.InstancedMesh(unit, skinned(new THREE.MeshPhysicalMaterial({ roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.06 }), skinTexture("black")), blackCols.length + dashes.length);
    blacks.castShadow = true;
    blacks.receiveShadow = true;
    blacks.frustumCulled = false;
    scene.add(blacks);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const v = new THREE.Vector3();
    const s = new THREE.Vector3();
    dashes.forEach((dash, n) => {
        v.set(whiteX(dash.col) + WK / 2, KEY_H + dash.height, dash.front);
        s.set(0.0135, dash.height, dash.length);
        blacks.setMatrixAt(blackCols.length + n, m4.compose(v, q, s));
    });

    // The key slip and cheeks: the black wood framing the keys, so the start reads as a piano.
    const wood = new THREE.MeshPhysicalMaterial({ color: 0x050506, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 });
    const slip = new THREE.Mesh(new THREE.BoxGeometry(ROAD_W + 0.06, 0.05, 0.026), wood);
    slip.position.set(0, -0.006, 0.013);
    slip.receiveShadow = true;
    const cheekGeo = new THREE.BoxGeometry(0.03, 0.06, 0.2);
    const cheeks = [-1, 1].map((side) => {
        const cheek = new THREE.Mesh(cheekGeo, wood);
        cheek.position.set(side * (ROAD_W / 2 + 0.015), 0.012, -0.074);
        return cheek;
    });
    const fallboard = new THREE.Mesh(new THREE.BoxGeometry(ROAD_W + 0.06, 0.07, 0.03), wood);
    fallboard.position.set(0, 0.03, -KEY_LEN - 0.03);
    const piano = new THREE.Group();
    piano.add(slip, ...cheeks, fallboard);
    scene.add(piano);

    const { tex: codeMap, rows } = codeTexture(renderer);
    const TILE = 5.2;
    const from = chapterStart("code");
    const to = chapterStart("club") - 6;
    codeMap.repeat.set(1, (to - from) / TILE);
    const codeMat = new THREE.MeshBasicMaterial({ map: codeMap, transparent: true, depthWrite: false });
    codeMat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying float vRoad;")
            .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvRoad = -(modelMatrix * vec4(transformed, 1.0)).z;");
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", "#include <common>\nvarying float vRoad;")
            .replace("#include <map_fragment>", `#include <map_fragment>\ndiffuseColor.a *= smoothstep(${from.toFixed(1)}, ${(from + 8).toFixed(1)}, vRoad) * (1.0 - smoothstep(${(to - 14).toFixed(1)}, ${to.toFixed(1)}, vRoad));`);
    };
    const code = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W, to - from).rotateX(-Math.PI / 2), codeMat);
    code.position.set(0, KEY_H + 0.0015, -(from + to) / 2);
    code.renderOrder = 2;
    scene.add(code);

    const press = new Float32Array(N_WHITE);

    /** Lay out the keys. `len` is how far the road has stretched; under the piano it's one key long. */
    function update(frame: Frame, len: number) {
        for (let i = 0; i < N_WHITE; i++) {
            press[i] = frame.still ? 0 : press[i] * Math.exp(-7 * frame.dt);
            v.set(whiteX(i), KEY_H - press[i] * 0.007, 0);
            s.set(WK - 0.0011, KEY_H, len);
            whites.setMatrixAt(i, m4.compose(v, q, s));
        }
        whites.instanceMatrix.needsUpdate = true;
        blackCols.forEach((col, n) => {
            const down = Math.max(press[col], press[col + 1]) * 0.3;
            v.set(whiteX(col) + WK / 2, KEY_H + 0.011 - down * 0.004, -0.052);
            s.set(0.0135, 0.024, 0.096);
            blacks.setMatrixAt(n, m4.compose(v, q, s));
        });
        let shown = 0;
        while (shown < dashes.length && -dashes[shown].front < len - 0.1) shown++;
        blacks.count = blackCols.length + shown;
        blacks.instanceMatrix.needsUpdate = true;
        // The fallboard rides the far end of the keys until they outrun it.
        fallboard.visible = len < 0.4;
        fallboard.position.z = -len - 0.03;
    }

    return {
        update,
        press: (i: number) => {
            if (i >= 0 && i < N_WHITE) press[i] = 1;
        },
        pressed: press,
        codeRows: rows,
        codeTile: TILE,
        codeFrom: from,
        codeTo: to,
        chapterLen: CHAPTER_LEN,
    };
}
export type Road = ReturnType<typeof createRoad>;
