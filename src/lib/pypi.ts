import { withDevCache } from "./github";

/**
 * All-time downloads per package, from ClickHouse's public copy of PyPI's download logs
 * (the data behind clickpy.clickhouse.com). A package it has no rows for is left out.
 */
export function getTotalDownloads(packages: string[]): Promise<Record<string, number>> {
    return withDevCache(".cache/pypi-total-downloads.json", async () => {
        const counts: Record<string, number> = {};
        const names = packages.filter((name) => /^[\w.-]+$/.test(name));
        if (!names.length) return counts;
        const query = `SELECT project, sum(count) FROM pypi.pypi_downloads WHERE project IN (${names.map((n) => `'${n}'`).join(",")}) GROUP BY project FORMAT JSONCompact`;
        try {
            const response = await fetch("https://sql-clickhouse.clickhouse.com/?user=demo", { method: "POST", body: query });
            if (response.ok) {
                for (const [name, total] of (await response.json()).data as [string, string][]) counts[name] = Number(total);
            }
        } catch {
            // An unreachable stats service hides the number; it never fails the build.
        }
        return counts;
    });
}
