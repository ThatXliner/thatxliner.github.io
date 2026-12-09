import * as THREE from "three";

/**
 * The story is eight worlds. Each one is a stretch of road the laptop flies down, and you
 * leave each one the way you leave the last: the laptop stops, its screen shows the next
 * world, and you dive into it.
 */
export const CHAPTERS = ["music", "code", "school", "club", "robot", "billion", "ctf", "home"] as const;
export type ChapterId = (typeof CHAPTERS)[number];

/** Metres of road per world. Worlds sit end to end along -z, each in its own scene. */
export const CHAPTER_LEN = 64;
export const ROAD_LEN = CHAPTERS.length * CHAPTER_LEN;
/** How far the laptop gets down a world's road before it stops for the dive. */
export const CRUISE_LEN = CHAPTER_LEN - 10;
/** Where the laptop lands in the last world. */
export const LANDING = 38;

/** Scroll progress spent on the piano before the road begins. */
export const INTRO = 0.07;
/** Each world's share of the scroll, and the part of that share spent diving into the screen. */
export const SHARE = (1 - INTRO) / CHAPTERS.length;
export const DIVE_SHARE = 0.26;
/** In the last world: where the landing ends, the dive into the photograph runs, and the photo has taken over. */
export const HOME = { landed: 0.5, dive: [0.55, 0.86] as const, photo: [0.84, 0.9] as const };

export const chapterStart = (id: ChapterId) => CHAPTERS.indexOf(id) * CHAPTER_LEN;

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const span = (x: number, a: number, b: number) => clamp01((x - a) / (b - a));
export const smooth = (t: number) => t * t * (3 - 2 * t);
export const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
export const inOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Exponential approach that behaves the same at 60 and 120 Hz. */
export const approach = (from: number, to: number, rate: number, dt: number) => to + (from - to) * Math.exp(-rate * dt);

/** Where the scroll has taken you. */
export interface Place {
    /** Index into CHAPTERS. */
    index: number;
    id: ChapterId;
    /** 0..1 through this world's share of the scroll. */
    u: number;
    /** Metres along the whole road (the world's start plus how far into it). */
    d: number;
    /** 0..1 into the dive at the end of this world. */
    dive: number;
}

/**
 * Scroll progress to a place. Inside a world the laptop comes out of the previous screen at
 * speed and glides to a stop, a quarter sine, so it's always arriving rather than starting.
 */
export function placeAt(p: number): Place {
    const k = Math.min(CHAPTERS.length - 1, Math.max(0, Math.floor((p - INTRO) / SHARE)));
    const u = p < INTRO ? 0 : clamp01((p - INTRO) / SHARE - k);
    const id = CHAPTERS[k];
    if (id === "home") {
        const travelled = Math.sin((span(u, 0, HOME.landed) * Math.PI) / 2) * LANDING;
        return { index: k, id, u, d: k * CHAPTER_LEN + travelled, dive: inOut(span(u, ...HOME.dive)) };
    }
    const cruise = span(u, 0, 1 - DIVE_SHARE);
    return { index: k, id, u, d: k * CHAPTER_LEN + Math.sin((cruise * Math.PI) / 2) * CRUISE_LEN, dive: inOut(span(u, 1 - DIVE_SHARE, 1)) };
}

/** Scroll progress at the start of a world, a little way in so its card is up. */
export const progressAt = (id: ChapterId) => INTRO + CHAPTERS.indexOf(id) * SHARE + SHARE * 0.12;

/** Everything a world needs to know this frame. */
export interface Frame {
    p: number;
    d: number;
    t: number;
    dt: number;
    /** Metres per second along the road. */
    speed: number;
    /** The laptop's position in the world. */
    laptop: THREE.Vector3;
    vx: number;
    still: boolean;
}
