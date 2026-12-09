import type * as THREE from "three";
import type { Laptop } from "../laptop";
import type { ChapterId } from "../timeline";

/**
 * The contract every world implements. A world is a whole place in its own scene: sky,
 * ground to the horizon, things all around, and a path the laptop flies along through it.
 * The engine owns the laptop, the camera, scroll, cards, sound mixing and the dive from one
 * world's screen into the next; a world only builds its place and animates it.
 *
 * Scale: metres. The laptop is 0.31 m wide. A world's path is typically 40-160 m long.
 */
export interface WorldContext {
    renderer: THREE.WebGLRenderer;
    /** A neutral studio environment map for reflections; set `scene.environment` to it if useful. */
    environment: THREE.Texture;
    /** For worlds that need more laptops (a flock): `laptop.copy(screenTexture)` gives a cheap open copy. */
    laptop: Laptop;
    images: {
        /** Billion's phone screenshots (portrait). */
        billionScreens: HTMLImageElement[];
        /** Billion's website (portrait-ish). */
        billionSite: HTMLImageElement;
        /** The Homeward photograph. */
        homeward: HTMLImageElement;
    };
    /** Lower settings on phones. */
    mobile: boolean;
}

/** Where the camera sits relative to the laptop, in the laptop's own frame (forward along its path). */
export interface Shot {
    /** Metres behind. */
    back: number;
    /** Metres above. */
    up: number;
    /** Metres to the right (negative: left). */
    side: number;
    /** How far ahead of the laptop the camera looks, metres. */
    ahead: number;
    /** Vertical field of view, degrees. */
    fov: number;
}

/** Sounds a world can make. All are no-ops while sound is off or while the world is only seen through a screen. */
export interface WorldSound {
    /** A struck string (piano-like), MIDI note number, velocity 0..1. */
    note(midi: number, velocity: number): void;
    /** A soft keystroke click. */
    tick(): void;
    /** A glassy bell, MIDI note number. */
    chime(midi: number): void;
    /** A short rising "captured" arpeggio; `i` shifts its pitch. */
    capture(i: number): void;
    /** A motor/servo hum, 0..1, set every frame you want it (decays when not set). */
    motor(level: number): void;
}

export interface WorldFrame {
    /** 0..1 along this world's path. */
    c: number;
    /** Seconds since start, for idle motion. */
    t: number;
    dt: number;
    /** True under prefers-reduced-motion: keep idle motion still. */
    still: boolean;
    /** The laptop's position in this world. */
    laptop: THREE.Vector3;
    /** Unit vector the laptop is flying along. */
    heading: THREE.Vector3;
    /** Metres per second along the path. */
    speed: number;
    sound: WorldSound;
}

/** What a world tells the laptop's screen, which the engine paints. */
export interface ScreenHint {
    /** Which chapter's screen to show (see screen.ts painters). */
    screen: ChapterId;
    /** Club members joined so far (club screen). */
    joined?: number;
    /** Flags captured so far (ctf screen). */
    captured?: number;
}

export interface WorldInstance {
    scene: THREE.Scene;
    /** Tone-mapping exposure for this world (AgX). */
    exposure: number;
    /**
     * The laptop's flight path, sampled with `getPointAt(c)` (arc length), c in 0..1.
     * The laptop is placed on it (plus the visitor's sideways steering) and faces along it.
     */
    path: THREE.Curve<THREE.Vector3>;
    /** The camera at `c`. Change it over c for crane moves, tracking shots, reveals. */
    shot(c: number): Shot;
    /** How far the visitor may steer the laptop sideways, metres (0 to lock it). */
    steer: number;
    /** Draw this world through the halftone print pass when the "mix" look is on. */
    halftone?: boolean;
    /** Animate the place. Called every frame the world is drawn (including when seen through a screen). */
    update(frame: WorldFrame): ScreenHint;
    /**
     * Opening world only: where the laptop rests, shut, before the flight starts, and the
     * camera's opening view of it. The engine opens the lid, lifts it to path(0), and moves
     * the camera from here to shot(0).
     */
    rest?: { laptop: THREE.Vector3; heading: THREE.Vector3; camera: THREE.Vector3; target: THREE.Vector3 };
    /** Last world only: the laptop lands at path(1) and the engine dives into its screen, which shows Homeward. */
    ending?: boolean;
}

export interface WorldModule {
    /** Short id, used in ?solo= for testing a world on its own. */
    name: string;
    build(ctx: WorldContext): Promise<WorldInstance>;
}
