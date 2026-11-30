/**
 * The open-source work on the home page, each with a demo taken from its own
 * README: what goes in, and what comes out.
 */
export type Lang = "lisp" | "rust" | "python" | "markdown" | "log";

export interface Showcase {
    repo: string;
    name: string;
    /** Where the headline number comes from. */
    metric: "stars" | "downloads";
    pypi?: string;
    blurb: string;
    url: string;
    demo: {
        input: { file: string; lang: Lang; lines: string[] };
        output: { file: string; lang: Lang; lines: string[] };
    };
}

export const showcase: Showcase[] = [
    {
        repo: "rust-but-lisp",
        name: "rust-but-lisp",
        metric: "stars",
        blurb: "Rust, written as Lisp. S-expressions go in, real Rust comes out, and rustc still does the type and borrow checking. A weekend project that ended up on Hacker News.",
        url: "https://github.com/ThatXliner/rust-but-lisp",
        demo: {
            input: {
                file: "point.lisp",
                lang: "lisp",
                lines: ["(struct Point (x f64) (y f64))", "(fn add ((x i32) (y i32)) i32 (+ x y))", "(let p (raw_new Point (x 1.0) (y 2.0)))"],
            },
            output: {
                file: "point.rs",
                lang: "rust",
                lines: ["struct Point { x: f64, y: f64 }", "fn add(x: i32, y: i32) -> i32 { (x + y) }", "let p = Point { x: 1.0, y: 2.0 };"],
            },
        },
    },
    {
        repo: "unmarkd",
        name: "unmarkd",
        metric: "downloads",
        pypi: "unmarkd",
        blurb: "HTML back into Markdown, configurable down to each tag. It is fuzzed against the CommonMark spec so the round trip holds.",
        url: "https://github.com/ThatXliner/unmarkd",
        demo: {
            input: {
                file: "convert.py",
                lang: "python",
                lines: ["import unmarkd", "", 'unmarkd.unmark("<h1>Sample Markdown</h1>")', 'unmarkd.unmark("<b>I <i>love</i> markdown!</b>")'],
            },
            output: { file: "stdout", lang: "markdown", lines: ["# Sample Markdown", "**I *love* markdown!**"] },
        },
    },
    {
        repo: "aioudp",
        name: "aioudp",
        metric: "downloads",
        pypi: "aioudp",
        blurb: "A websockets-style API for UDP. You loop over incoming packets with async for, instead of wiring up asyncio's transport and protocol classes.",
        url: "https://github.com/ThatXliner/aioudp",
        demo: {
            input: {
                file: "echo.py",
                lang: "python",
                lines: [
                    "async def handler(connection):",
                    "    async for message in connection:",
                    "        await connection.send(message)",
                    "",
                    'async with aioudp.serve("localhost", 9999, handler):',
                    "    await stop",
                ],
            },
            output: { file: "udp://localhost:9999", lang: "log", lines: ['→ b"ping"', '← b"ping"', '→ b"hello"', '← b"hello"'] },
        },
    },
];
