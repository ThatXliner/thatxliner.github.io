# /v2 film

Blender 5.1 (EEVEE) scenes for the scroll-scrubbed film on `/v2`.

1. Decode the gear models next to these scripts (Blender's glTF importer can't read meshopt):
   `node decode.mjs ../../public/models/gear/r7.glb r7.glb` (same for `adapter` and `35`; needs `@gltf-transform/core`, `@gltf-transform/extensions`, `meshoptimizer`).
2. Put 2048px JPEGs of the photographs and app screens used in `world.py` in `tex/`.
3. `./renderall.sh` renders `out/s1`, `out/s2`, `out/world` (about an hour on an M1 Max).
4. `./convert.sh ../../public/v2/frames/wide` numbers them into one WebP sequence.

`src/data/film.ts` holds the frame numbers the page keys its text to. Change it with the camera paths.
