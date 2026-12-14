import type { ChapterId } from "../timeline";
import type { StickerId } from "../stickers";
import type { WorldModule } from "./contract";
import * as billion from "./billion";
import * as club from "./club";
import * as code from "./code";
import * as ctf from "./ctf";
import * as home from "./home";
import * as music from "./music";
import * as robot from "./robot";
import * as school from "./school";

/** A world in a variant, and which story cards show while you're in it (over its 0..1 path). */
export interface Stop {
    module: WorldModule;
    cards: { chapter: ChapterId; from: number; to: number }[];
    /** Share of the scroll relative to other stops (default 1). */
    weight?: number;
    /**
     * Metres above (+) or below (-) its path the laptop meets the cloud at this stop's start (`in`)
     * and end (`out`), so it visibly climbs into the cloud or drops out of it.
     */
    rise?: { in?: number; out?: number };
    /**
     * Where on its 0..1 path the camera swings round to the lid's back, and the sticker this place
     * leaves there. Each one stays for the rest of the flight.
     */
    lid?: { at: number; sticker?: StickerId };
}

const only = (chapter: ChapterId) => [{ chapter, from: 0.04, to: 1 }];

export const VARIANTS = {
    /** One flight with no cuts: each place hands over to the next through cloud. */
    one: [
        { module: school.literal, cards: only("school"), rise: { out: 22 }, lid: { at: 0.58, sticker: "vc-assist" } },
        { module: club.literal, cards: only("club"), rise: { in: -7, out: -10 }, lid: { at: 0.58, sticker: "dev-club" } },
        { module: robot.literal, cards: only("robot"), rise: { in: 7 }, lid: { at: 0.58, sticker: "frc" } },
        { module: home.literal, cards: only("home"), lid: { at: 0.3 } },
    ],
    /** Real places, one per stop. */
    literal: [
        { module: music.literal, cards: only("music") },
        { module: code.literal, cards: only("code") },
        { module: school.literal, cards: only("school") },
        { module: club.literal, cards: only("club") },
        { module: robot.literal, cards: only("robot") },
        { module: billion.literal, cards: only("billion") },
        { module: ctf.literal, cards: only("ctf") },
        { module: home.literal, cards: only("home") },
    ],
    /** The same stops as surreal, playful places. */
    dream: [
        { module: music.dream, cards: only("music") },
        { module: code.dream, cards: only("code") },
        { module: school.dream, cards: only("school") },
        { module: club.dream, cards: only("club") },
        { module: robot.dream, cards: only("robot") },
        { module: billion.dream, cards: only("billion") },
        { module: ctf.dream, cards: only("ctf") },
        { module: home.dream, cards: only("home") },
    ],
    /** Fewer, bigger worlds: several stops share one long place. */
    big: [
        { module: music.literal, cards: only("music") },
        {
            module: code.big,
            weight: 2.4,
            cards: [
                { chapter: "code", from: 0.03, to: 0.33 },
                { chapter: "school", from: 0.36, to: 0.64 },
                { chapter: "club", from: 0.67, to: 1 },
            ],
        },
        { module: robot.literal, weight: 1.2, cards: only("robot") },
        {
            module: billion.big,
            weight: 1.8,
            cards: [
                { chapter: "billion", from: 0.03, to: 0.48 },
                { chapter: "ctf", from: 0.52, to: 1 },
            ],
        },
        { module: home.literal, cards: only("home") },
    ],
} satisfies Record<string, Stop[]>;
export type VariantId = keyof typeof VARIANTS;
