import { withDevCache } from "./github";

/** Last month's downloads per package from pypistats.org. A package it can't reach is left out. */
export function getMonthlyDownloads(packages: string[]): Promise<Record<string, number>> {
    return withDevCache(".cache/pypi-downloads.json", async () => {
        const counts: Record<string, number> = {};
        for (const name of packages) {
            // pypistats rate-limits bursts, so a 429 waits and tries again.
            for (let attempt = 0; attempt < 4; attempt++) {
                try {
                    const response = await fetch(`https://pypistats.org/api/packages/${name}/recent`);
                    if (response.status === 429) {
                        await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
                        continue;
                    }
                    if (response.ok) counts[name] = (await response.json()).data.last_month;
                } catch {
                    // An unreachable stats service hides the number; it never fails the build.
                }
                break;
            }
        }
        return counts;
    });
}
