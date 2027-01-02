/**
 * The /v2 film: frames rendered in Blender (see scripts/film/), played back by scroll.
 * Frame numbers below index the whole sequence, shot after shot.
 */
export const film = {
    frames: 570,
    /** Frames live at /v2/frames/<size>/NNNN.webp. */
    sizes: { wide: { width: 1280, height: 720 } },
    chapters: [
        { name: "The camera", from: 0 },
        { name: "The aperture", from: 100 },
        { name: "Photographs", from: 170 },
        { name: "Software", from: 314 },
        { name: "Night", from: 489 },
    ],
    /** Frame where the camera is squarest to each print in the gallery. */
    prints: [
        { title: "October", frame: 190 },
        { title: "Rosewater", frame: 210 },
        { title: "Counterweight", frame: 230 },
        { title: "Homeward", frame: 250 },
        { title: "Steeple", frame: 270 },
        { title: "Fallen Light", frame: 290 },
    ],
} as const;
