import type { Lang } from "../data/showcase";

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const KEYWORDS = new Set([
    "fn", "let", "struct", "impl", "pub", "mut", "raw_new",
    "import", "async", "await", "def", "for", "in", "with",
]);

/** Just enough colour to read the shape of a line: strings, keywords, types, punctuation. */
export function highlight(line: string, lang: Lang): string {
    if (lang === "log") {
        return escape(line).replace(/^(→|←)/, (arrow) => `<i class="${arrow === "→" ? "k" : "s"}">${arrow}</i>`);
    }
    if (lang === "markdown") {
        return escape(line).replace(/^(#+)|(\*+)/g, (m) => `<i class="p">${m}</i>`);
    }
    const tokens = line.match(/"[^"]*"|[A-Za-z_][\w!]*|\d+(?:\.\d+)?|\s+|./g) ?? [];
    return tokens
        .map((t) => {
            const e = escape(t);
            if (t.startsWith('"')) return `<i class="s">${e}</i>`;
            if (KEYWORDS.has(t)) return `<i class="k">${e}</i>`;
            if (/^[A-Z]/.test(t) || /^(i32|f64)$/.test(t)) return `<i class="t">${e}</i>`;
            if (/^\d/.test(t)) return `<i class="n">${e}</i>`;
            if (/^[(){}\[\];:,]$/.test(t)) return `<i class="p">${e}</i>`;
            return e;
        })
        .join("");
}
