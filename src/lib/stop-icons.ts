/** The stitched drawings for each stop on "How I got here": the /room rug and the home page. */
export const ICONS: Record<string, (g: CanvasRenderingContext2D, s: number) => void> = {
    music(g, s) {
        // Two beamed eighth notes.
        const h = s * 0.42;
        g.beginPath();
        g.ellipse(-s * 0.2, h * 0.55, s * 0.12, s * 0.09, -0.4, 0, Math.PI * 2);
        g.ellipse(s * 0.22, h * 0.4, s * 0.12, s * 0.09, -0.4, 0, Math.PI * 2);
        g.moveTo(-s * 0.09, h * 0.5);
        g.lineTo(-s * 0.09, -h);
        g.lineTo(s * 0.33, -h * 1.15);
        g.lineTo(s * 0.33, h * 0.35);
        g.moveTo(-s * 0.09, -h * 0.62);
        g.lineTo(s * 0.33, -h * 0.77);
        g.stroke();
    },
    code(g, s) {
        const w = s * 0.42;
        g.beginPath();
        g.moveTo(-w * 0.45, -w * 0.6);
        g.lineTo(-w, 0);
        g.lineTo(-w * 0.45, w * 0.6);
        g.moveTo(w * 0.45, -w * 0.6);
        g.lineTo(w, 0);
        g.lineTo(w * 0.45, w * 0.6);
        g.moveTo(w * 0.18, -w * 0.75);
        g.lineTo(-w * 0.18, w * 0.75);
        g.stroke();
    },
    school(g, s) {
        const w = s * 0.4;
        g.beginPath();
        g.rect(-w, -w * 0.1, w * 2, w * 0.95);
        g.moveTo(-w * 1.15, -w * 0.1);
        g.lineTo(0, -w * 0.75);
        g.lineTo(w * 1.15, -w * 0.1);
        g.rect(-w * 0.2, w * 0.35, w * 0.4, w * 0.5);
        g.moveTo(0, -w * 0.75);
        g.lineTo(0, -w * 1.15);
        g.lineTo(w * 0.35, -w * 1.02);
        g.lineTo(0, -w * 0.9);
        for (const x of [-w * 0.65, w * 0.65]) g.rect(x - w * 0.15, w * 0.1, w * 0.3, w * 0.25);
        g.stroke();
    },
    club(g, s) {
        // Three people, the middle one a step forward.
        const person = (x: number, y: number, r: number) => {
            g.moveTo(x + r, y);
            g.arc(x, y, r, 0, Math.PI * 2);
            g.moveTo(x - r * 1.7, y + r * 3.2);
            g.quadraticCurveTo(x, y + r * 0.9, x + r * 1.7, y + r * 3.2);
        };
        g.beginPath();
        person(-s * 0.26, -s * 0.12, s * 0.09);
        person(s * 0.26, -s * 0.12, s * 0.09);
        person(0, -s * 0.2, s * 0.11);
        g.stroke();
    },
    robot(g, s) {
        const w = s * 0.32;
        g.beginPath();
        g.roundRect(-w, -w * 0.55, w * 2, w * 1.5, w * 0.25);
        g.moveTo(0, -w * 0.55);
        g.lineTo(0, -w * 1.05);
        g.moveTo(w * 0.12, -w * 1.15);
        g.arc(0, -w * 1.15, w * 0.12, 0, Math.PI * 2);
        g.moveTo(-w * 0.3 + w * 0.16, w * 0.05);
        g.arc(-w * 0.4, w * 0.05, w * 0.16, 0, Math.PI * 2);
        g.moveTo(w * 0.56, w * 0.05);
        g.arc(w * 0.4, w * 0.05, w * 0.16, 0, Math.PI * 2);
        g.moveTo(-w * 0.4, w * 0.6);
        g.lineTo(w * 0.4, w * 0.6);
        g.moveTo(-w, w * 0.2);
        g.lineTo(-w * 1.3, w * 0.2);
        g.moveTo(w, w * 0.2);
        g.lineTo(w * 1.3, w * 0.2);
        g.stroke();
    },
    app(g, s) {
        // A phone with a bar chart: an app that explains what's changing.
        const w = s * 0.26;
        const h = s * 0.46;
        g.beginPath();
        g.roundRect(-w, -h, w * 2, h * 2, w * 0.35);
        g.moveTo(-w * 0.3, -h * 0.78);
        g.lineTo(w * 0.3, -h * 0.78);
        for (const [x, top] of [[-w * 0.45, 0.25], [0, -0.15], [w * 0.45, -0.45]] as const) {
            g.moveTo(x, h * 0.55);
            g.lineTo(x, h * top);
        }
        g.stroke();
    },
    flag(g, s) {
        const h = s * 0.46;
        g.beginPath();
        g.moveTo(-s * 0.22, h);
        g.lineTo(-s * 0.22, -h);
        g.moveTo(-s * 0.22, -h * 0.95);
        g.quadraticCurveTo(0, -h * 1.15, s * 0.1, -h * 0.85);
        g.quadraticCurveTo(s * 0.22, -h * 0.6, s * 0.36, -h * 0.75);
        g.lineTo(s * 0.36, -h * 0.05);
        g.quadraticCurveTo(s * 0.22, h * 0.1, s * 0.1, -h * 0.12);
        g.quadraticCurveTo(0, -h * 0.4, -s * 0.22, -h * 0.2);
        g.moveTo(-s * 0.4, h);
        g.lineTo(-s * 0.04, h);
        g.stroke();
    },
};
