import * as THREE from "three";

/**
 * The one sheet of code every facade, island and slab in the code worlds is cut from:
 * 64 lines, one per floor, syntax-coloured and glowing on near black. It repeats every
 * ATLAS_METRES, so geometry only has to say where on the sheet it sits.
 */
export const ATLAS_METRES = 64;
export const FLOOR = 1;

const CORPUS = `# my first program
name = input("what's your name? ")
print("hello,", name)
for i in range(10):
    print(i * i)

def fib(n):
    a, b = 0, 1
    while n > 0:
        a, b = b, a + b
        n -= 1
    return a

class Player:
    def __init__(self, x, y):
        self.x = x
        self.y = y
        self.speed = 4

    def move(self, dx):
        self.x += dx * self.speed

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
let score = 0;

function loop(t) {
  ctx.clearRect(0, 0, 800, 600);
  player.update(t);
  if (player.hits(ball)) {
    score += 1;
  }
  requestAnimationFrame(loop);
}

public static void main(String[] args) {
    Scanner in = new Scanner(System.in);
    int total = 0;
    while (in.hasNextInt()) {
        total += in.nextInt();
    }
    System.out.println(total);
}

<button onclick="start()">play</button>
async function load(id) {
  const res = await fetch("/api/" + id);
  return res.json();
}

# the school's first website
@app.get("/students/{id}")
def student(id: int):
    row = db.query(Student).get(id)
    return {"name": row.name, "grade": 8}

for (let i = 0; i < 12; i++) {
  tiles.push(new Tile(i, 0));
}
// it works. don't touch it.
return true;`.split("\n");

const KEYWORD = /^(def|class|return|if|else|elif|for|while|in|import|from|const|let|var|function|async|await|public|static|void|new|int|true|false|None|True|False|self|this|print|and|or|not)$/;
const PALETTE = { keyword: "#c792ea", string: "#c3e88d", type: "#ffcb6b", number: "#f78c6c", punct: "#7fdbff", call: "#82aaff", comment: "#5b6b86", plain: "#e8e2d4" };
const TOKEN = /("[^"]*"|'[^']*'|#.*$|\/\/.*$|\w+|\s+|[^\w\s])/g;

/** Splits a line into coloured pieces. */
export function colourise(line: string): { text: string; colour: string }[] {
    const parts = line.match(TOKEN) ?? [];
    return parts.map((text, i) => {
        let colour = PALETTE.plain;
        if (text.startsWith("#") || text.startsWith("//")) colour = PALETTE.comment;
        else if (text[0] === '"' || text[0] === "'") colour = PALETTE.string;
        else if (KEYWORD.test(text)) colour = PALETTE.keyword;
        else if (/^\d+$/.test(text)) colour = PALETTE.number;
        else if (/^[A-Z]\w+$/.test(text)) colour = PALETTE.type;
        else if (/^\w+$/.test(text) && parts[i + 1] === "(") colour = PALETTE.call;
        else if (/^[^\w\s]$/.test(text)) colour = PALETTE.punct;
        return { text, colour };
    });
}

const atlases = new Map<boolean, THREE.CanvasTexture>();

export function codeAtlas(mobile: boolean) {
    const hit = atlases.get(mobile);
    if (hit) return hit;
    const size = mobile ? 2048 : 4096;
    const perMetre = size / ATLAS_METRES;
    const rows = ATLAS_METRES / FLOOR;
    const lineH = perMetre * FLOOR;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#050813";
    g.fillRect(0, 0, size, size);
    const font = Math.round(lineH * 0.52);
    g.font = `500 ${font}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
    g.textBaseline = "middle";
    for (let r = 0; r < rows; r++) {
        const y = r * lineH;
        if (r % 2) {
            g.fillStyle = "rgba(120,150,255,0.03)";
            g.fillRect(0, y, size, lineH);
        }
        g.fillStyle = "rgba(130,160,255,0.10)";
        g.fillRect(0, y + lineH - Math.max(2, lineH * 0.04), size, Math.max(2, lineH * 0.04));
    }
    for (const pass of [0, 1]) {
        for (let r = 0; r < rows; r++) {
            const line = CORPUS[r % CORPUS.length].replace(/\s+$/, "");
            const y = r * lineH + lineH * 0.5;
            let x = lineH * 0.35;
            for (const { text, colour } of colourise(line)) {
                const w = g.measureText(text).width;
                if (text.trim()) {
                    g.shadowColor = pass ? "transparent" : colour;
                    g.shadowBlur = pass ? 0 : lineH * 0.3;
                    g.fillStyle = colour;
                    g.fillText(text, x, y);
                }
                x += w;
            }
        }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 16;
    atlases.set(mobile, tex);
    return tex;
}

/** An 8 by 4 sheet of glowing characters, for falling and drifting particles. */
export const GLYPH_COLS = 8;
export const GLYPH_ROWS = 4;
let glyphs: THREE.CanvasTexture | undefined;
export function glyphSheet() {
    if (glyphs) return glyphs;
    const cell = 64;
    const canvas = document.createElement("canvas");
    canvas.width = cell * GLYPH_COLS;
    canvas.height = cell * GLYPH_ROWS;
    const g = canvas.getContext("2d")!;
    g.font = `600 40px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    const chars = "{}[]()<>/;=+*#01abfn$&|%_~^:?!@xyzdef".slice(0, GLYPH_COLS * GLYPH_ROWS);
    for (let i = 0; i < GLYPH_COLS * GLYPH_ROWS; i++) {
        const x = (i % GLYPH_COLS) * cell + cell / 2;
        const y = Math.floor(i / GLYPH_COLS) * cell + cell / 2;
        g.shadowColor = "white";
        g.shadowBlur = 10;
        g.fillStyle = "white";
        g.fillText(chars[i], x, y);
        g.shadowBlur = 0;
        g.fillText(chars[i], x, y);
    }
    glyphs = new THREE.CanvasTexture(canvas);
    glyphs.colorSpace = THREE.SRGBColorSpace;
    return glyphs;
}

let puff: THREE.CanvasTexture | undefined;
/** A soft round blob, for haze and cloud. */
export function puffSprite() {
    if (puff) return puff;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const g = canvas.getContext("2d")!;
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.35, "rgba(255,255,255,0.55)");
    grad.addColorStop(0.7, "rgba(255,255,255,0.12)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    puff = new THREE.CanvasTexture(canvas);
    puff.colorSpace = THREE.SRGBColorSpace;
    return puff;
}
