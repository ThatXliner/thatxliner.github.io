const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 0, roundingMode: "floor" });

/** A count as a headline: exact while it's short, then whole thousands (or millions), rounded down. */
export const headline = (n: number) => (n < 10_000 ? n.toLocaleString("en-US") : compact.format(n));
