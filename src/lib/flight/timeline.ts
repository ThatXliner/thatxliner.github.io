import * as THREE from "three";

/**
 * The flight is one road. Every chapter of the story owns an equal stretch of it, and
 * everything in the world (the road's colour, the air, what stands beside it, the
 * laptop's screen) is looked up by how far along the road it is.
 */
export const CHAPTERS = ["music", "code", "school", "club", "robot", "billion", "ctf", "home"] as const;
export type ChapterId = (typeof CHAPTERS)[number];

/** Metres of road per chapter. */
export const CHAPTER_LEN = 64;
export const ROAD_LEN = CHAPTERS.length * CHAPTER_LEN;
/** Where the laptop comes to rest in the last chapter. */
export const LANDING = ROAD_LEN - 26;

/** Scroll progress spent on the piano before the road begins. */
export const INTRO = 0.075;
/** Scroll progress spent arriving home: slowing, landing, then into the screen. */
export const OUTRO = 0.1;

export const chapterStart = (id: ChapterId) => CHAPTERS.indexOf(id) * CHAPTER_LEN;
export const chapterAt = (d: number): ChapterId => CHAPTERS[Math.min(CHAPTERS.length - 1, Math.max(0, Math.floor(d / CHAPTER_LEN)))];
/** 0 at a chapter's start, 1 at its end. */
export const within = (id: ChapterId, d: number) => clamp01((d - chapterStart(id)) / CHAPTER_LEN);

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const span = (x: number, a: number, b: number) => clamp01((x - a) / (b - a));
export const smooth = (t: number) => t * t * (3 - 2 * t);
export const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
export const inOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Exponential approach that behaves the same at 60 and 120 Hz. */
export const approach = (from: number, to: number, rate: number, dt: number) => to + (from - to) * Math.exp(-rate * dt);

/**
 * Scroll progress to metres travelled. Constant speed through the chapters, then a
 * long ease into the landing so the arrival reads as slowing down, not stopping.
 */
export function distanceAt(p: number) {
    const flight = 1 - INTRO - OUTRO;
    const cruise = LANDING - 30;
    if (p <= INTRO) return 0;
    if (p < INTRO + flight) return ((p - INTRO) / flight) * cruise;
    return cruise + easeOut(span(p, INTRO + flight, INTRO + flight + OUTRO * 0.55)) * 30;
}

/** Everything the world needs to know this frame. */
export interface Frame {
    /** Smoothed scroll progress, 0..1. */
    p: number;
    /** Metres along the road. */
    d: number;
    /** Seconds since start, for idle motion. */
    t: number;
    dt: number;
    /** Metres per second along the road, from scrolling. */
    speed: number;
    /** The laptop's position in the world. */
    laptop: THREE.Vector3;
    /** The laptop's sideways velocity, for banking and for the keys. */
    vx: number;
    still: boolean;
}

/**
 * Per-chapter values that blend across each chapter boundary, so one world turns into
 * the next over a few metres rather than cutting.
 */
export function blendByChapter<T>(table: Record<ChapterId, T>, d: number, mix: (a: T, b: T, t: number) => T, width = 14): T {
    const i = Math.min(CHAPTERS.length - 1, Math.max(0, Math.floor(d / CHAPTER_LEN)));
    const into = d - i * CHAPTER_LEN;
    const here = table[CHAPTERS[i]];
    // Blend into the next chapter over the last `width` metres of this one.
    if (i < CHAPTERS.length - 1 && into > CHAPTER_LEN - width) {
        return mix(here, table[CHAPTERS[i + 1]], smooth((into - (CHAPTER_LEN - width)) / width));
    }
    return here;
}
