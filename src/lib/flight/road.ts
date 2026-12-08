import * as THREE from "three";
import { chapterStart, CHAPTER_LEN, clamp01, type ChapterId, type Frame } from "./timeline";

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
export const skinOf = (id: ChapterId) => SKINS[id];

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
/** Each world's road starts a little behind its first metre, so the camera never sees its near end. */
const LEAD = 3;

/** One world's stretch of road. Music's begins as a piano keyboard and stretches out of it. */
export function createRoad(scene: THREE.Scene, renderer: THREE.WebGLRenderer, id: ChapterId) {
    const skin = SKINS[id];
    const start = chapterStart(id);
    const piano = id === "music";
    const length = CHAPTER_LEN + LEAD + 6;
    const unit = new THREE.BoxGeometry(1, 1, 1).translate(0, -0.5, -0.5);
    const whiteMat = new THREE.MeshPhysicalMaterial({ color: skin.white, roughness: skin.rough, clearcoat: skin.rough > 0.7 ? 0 : 0.6, clearcoatRoughness: 0.18 });
    const whites = new THREE.InstancedMesh(unit, whiteMat, N_WHITE);
    whites.receiveShadow = true;
    // Its bounds change every frame while the keys stretch.
    whites.frustumCulled = false;
    scene.add(whites);

    const blackCols: number[] = [];
    for (let i = 0; i < N_WHITE - 1; i++) if ([0, 2, 3, 5, 6].includes(i % 7)) blackCols.push(i);

    // The real black keys (on the piano), then the lane marks they become, nearest first, so
    // drawing the first n instances shows exactly the road built so far.
    const dashes: { col: number; front: number; length: number; height: number }[] = [];
    if (skin.dashes > 0) {
        for (let front = -start - (piano ? KEY_LEN + 1.2 : 0); -front < start + length - LEAD; front -= DASH_GAP) {
            const near = piano ? clamp01((-front - 1) / 6) : 1;
            for (const col of blackCols) dashes.push({ col, front, length: 0.12 + near * 0.5, height: 0.012 - near * 0.008 });
        }
    }
    const keys = piano ? blackCols.length : 0;
    const blacks = new THREE.InstancedMesh(unit, new THREE.MeshPhysicalMaterial({ color: skin.black, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.06 }), Math.max(1, keys + dashes.length));
    blacks.castShadow = true;
    blacks.receiveShadow = true;
    blacks.frustumCulled = false;
    blacks.count = keys + dashes.length;
    scene.add(blacks);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const v = new THREE.Vector3();
    const s = new THREE.Vector3();
    dashes.forEach((dash, n) => {
        v.set(whiteX(dash.col) + WK / 2, KEY_H + dash.height, dash.front);
        s.set(0.0135, dash.height, dash.length);
        blacks.setMatrixAt(keys + n, m4.compose(v, q, s));
    });

    // The key slip, cheeks and fallboard: the black wood that makes the start read as a piano.
    const fallboard = new THREE.Mesh(new THREE.BoxGeometry(ROAD_W + 0.06, 0.07, 0.03));
    if (piano) {
        const wood = new THREE.MeshPhysicalMaterial({ color: 0x050506, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 });
        const slip = new THREE.Mesh(new THREE.BoxGeometry(ROAD_W + 0.06, 0.05, 0.026), wood);
        slip.position.set(0, -0.006, 0.013);
        slip.receiveShadow = true;
        fallboard.material = wood;
        fallboard.position.set(0, 0.03, -KEY_LEN - 0.03);
        const cheekGeo = new THREE.BoxGeometry(0.03, 0.06, 0.2);
        const cheeks = [-1, 1].map((side) => {
            const cheek = new THREE.Mesh(cheekGeo, wood);
            cheek.position.set(side * (ROAD_W / 2 + 0.015), 0.012, -0.074);
            return cheek;
        });
        scene.add(slip, fallboard, ...cheeks);
    }

    let code: { rows: number; tile: number; from: number; to: number } | null = null;
    if (id === "code" || id === "school") {
        const { tex, rows } = codeTexture(renderer);
        const TILE = 5.2;
        const from = start - LEAD;
        const to = start + length - LEAD;
        tex.repeat.set(1, (to - from) / TILE);
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W, to - from).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex }));
        plane.position.set(0, KEY_H + 0.0015, -(from + to) / 2);
        plane.renderOrder = 2;
        scene.add(plane);
        code = { rows, tile: TILE, from, to };
    }

    const press = new Float32Array(N_WHITE);
    const plays = skin.dashes > 0;

    /** Lay out the keys. On the piano, `len` is how far they've stretched; elsewhere the road is simply there. */
    function update(frame: Frame, len = length) {
        const front = piano ? 0 : -start + LEAD;
        for (let i = 0; i < N_WHITE; i++) {
            press[i] = frame.still ? 0 : press[i] * Math.exp(-7 * frame.dt);
            v.set(whiteX(i), KEY_H - press[i] * 0.007, front);
            s.set(WK - 0.0011, KEY_H, piano ? len : length);
            whites.setMatrixAt(i, m4.compose(v, q, s));
        }
        whites.instanceMatrix.needsUpdate = true;
        if (!piano) return;
        blackCols.forEach((col, n) => {
            const down = Math.max(press[col], press[col + 1]) * 0.3;
            v.set(whiteX(col) + WK / 2, KEY_H + 0.011 - down * 0.004, -0.052);
            s.set(0.0135, 0.024, 0.096);
            blacks.setMatrixAt(n, m4.compose(v, q, s));
        });
        let shown = 0;
        while (shown < dashes.length && -dashes[shown].front < len - 0.1) shown++;
        blacks.count = keys + shown;
        blacks.instanceMatrix.needsUpdate = true;
        // The fallboard rides the far end of the keys until they outrun it.
        fallboard.visible = len < 0.4;
        fallboard.position.z = -len - 0.03;
    }

    return {
        update,
        /** Whether this road is keys you can play. */
        plays,
        press: (i: number) => {
            if (plays && i >= 0 && i < N_WHITE) press[i] = 1;
        },
        pressed: press,
        code,
        length,
    };
}
export type Road = ReturnType<typeof createRoad>;
