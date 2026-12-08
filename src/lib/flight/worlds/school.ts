import * as THREE from "three";
import type { WorldModule } from "./contract";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { pathThrough, random, sunlight } from "./kit";
import { buildBuildings, buildGround, buildLot } from "./school/lit-campus";
import { buildField } from "./school/lit-field";
import { buildHills, buildTrees } from "./school/lit-nature";
import { buildCars, buildProps } from "./school/lit-props";
import { goldenSky } from "./school/lit-sky";
import { LOT_BANDS, LOT, glowTexture, streakTexture } from "./school/textures";
import { patchDecal, type Env } from "./school/lit-util";
import { instanced, keyframes } from "./school/util";

export { dream } from "./school/dream";

/**
 * A generic California public high school at golden hour. The laptop flies down a covered
 * walkway past the lockers, out over the quad between low classroom wings (some windows lit
 * with schedule dashboards), through a breezeway, and low across the sports field as the stadium
 * lights come on, with the parking lot and the hills beyond. The sun sits low ahead, so the
 * whole place is backlit and its shadows run long toward the camera.
 */
const FOG = 0xe9b186;
const SUN = new THREE.Vector3(0.62, 0.2, -1).normalize();

export const literal: WorldModule = {
    name: "school-literal",
    async build(ctx) {
        const scene = goldenSky({ sunDir: SUN, horizon: FOG });
        scene.fog = new THREE.FogExp2(FOG, 0.0031);
        scene.environment = ctx.environment;
        scene.environmentIntensity = 0.2;

        const laptop = { value: new THREE.Vector3() };
        const horiz = Math.hypot(SUN.x, SUN.z);
        const env: Env = {
            scene,
            rand: random(2022),
            sunToward: SUN,
            away: new THREE.Vector2(-SUN.x / horiz, -SUN.z / horiz),
            mobile: ctx.mobile,
            glow: glowTexture(),
            decals: [],
            environment: ctx.environment,
            statics: [],
            glowAt: [],
            shrubs: { matrices: [], colours: [] },
        };

        buildHills(env);
        buildGround(env);
        const { benches, benchGeo } = buildBuildings(env, { laptop });
        buildTrees(env);
        buildLot(env, LOT, LOT_BANDS);
        buildCars(env, LOT, LOT_BANDS);
        const { bankMat, towerPoints } = buildField(env);
        const props = buildProps(env, { list: benches, geo: benchGeo });

        // Everything static and vertex-painted, as one mesh.
        const statics = new THREE.Mesh(mergeGeometries(env.statics, false)!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.2 }));
        statics.castShadow = statics.receiveShadow = true;
        scene.add(statics);

        // Soft long shadows for what the shadow map does not reach, fading out near the laptop.
        const decalMat = patchDecal(new THREE.MeshBasicMaterial({ map: streakTexture(), color: 0x1e1632, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), laptop, 20, 32, { opacity: 0.32 });
        const decals = instanced(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), decalMat, env.decals);
        decals.castShadow = decals.receiveShadow = false;
        scene.add(decals);

        // Birds wheeling over the quad.
        const wing = new THREE.BufferGeometry();
        wing.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0.3, -1.1, 0.1, -0.1, 0, 0, -0.1, 0, 0, 0.3, 1.1, 0.1, -0.1, 0, 0, -0.1], 3));
        wing.computeVertexNormals();
        const birds = new THREE.InstancedMesh(wing, new THREE.MeshBasicMaterial({ color: 0x1b1620, side: THREE.DoubleSide }), 16);
        birds.frustumCulled = false;
        scene.add(birds);
        const bird = new THREE.Object3D();
        const flap = (t: number, wingBeat: boolean) => {
            for (let i = 0; i < 16; i++) {
                const a = t * (0.12 + (i % 4) * 0.02) + i * 1.7;
                const r = 14 + (i % 5) * 4;
                bird.position.set(Math.cos(a) * r, 15 + (i % 4) * 2.2 + Math.sin(t * 1.3 + i) * 0.4, -56 + Math.sin(a) * r * 1.5);
                bird.rotation.set(0, -a, wingBeat ? Math.sin(t * 5 + i * 2) * 0.35 : 0);
                bird.scale.set(1 + (wingBeat ? 0.15 * Math.sin(t * 6 + i) : 0), 1, 1);
                bird.updateMatrix();
                birds.setMatrixAt(i, bird.matrix);
            }
            birds.instanceMatrix.needsUpdate = true;
        };
        flap(0, false);

        const light = sunlight(scene, { dir: SUN, color: 0xffba7a, intensity: 6.2, sky: 0x8a98d0, ground: 0x8a6c4c, ambient: 0.6, shadow: ctx.mobile ? 16 : 26, mobile: ctx.mobile });
        light.sun.shadow.mapSize.setScalar(ctx.mobile ? 2048 : 4096);
        Object.assign(light.sun.shadow.camera, { near: 5, far: 150 });
        light.sun.shadow.camera.updateProjectionMatrix();
        light.sun.shadow.radius = 3;
        light.sun.shadow.bias = -0.0004;
        light.sun.shadow.normalBias = 0.05;
        const fill = new THREE.PointLight(0xfff0dc, 0, 12, 1.6);
        scene.add(fill);

        const path = pathThrough([
            [0, 1.55, 8],
            [0, 1.55, -10],
            [0, 1.6, -27],
            [0, 2.0, -34],
            [0.4, 3.8, -44],
            [-0.4, 5.2, -56],
            [0.3, 4.6, -68],
            [0, 3.0, -79],
            [0, 2.3, -89],
            [0, 2.0, -99],
            [0, 1.5, -118],
            [0, 1.2, -142],
            [0.4, 1.4, -160],
            [0, 1.8, -176],
        ]);

        const smooth = THREE.MathUtils.smoothstep;
        return {
            scene,
            exposure: 1.05,
            path,
            steer: 1.2,
            // Close and low in the walkway, a crane up as it opens onto the quad, tight through the breezeway, then skimming the field.
            shot: keyframes([
                [0, 1.2, 0.35, 0.5, 3, 42],
                [0.13, 1.1, 0.3, 0, 3.5, 42],
                [0.24, 3.2, 1.6, -1.4, 7, 50],
                [0.38, 4.6, 2.4, 1.2, 8, 54],
                [0.5, 1.4, 0.4, 0, 4, 42],
                [0.62, 1.8, 0.28, 0.5, 5, 44],
                [0.86, 2.4, 0.5, -0.4, 8, 46],
                [1, 0.8, 0.22, 0, 1.6, 38],
            ]),
            update(f) {
                // The sun's shadow camera rides with the laptop, from far up-sun so tall things still shade it.
                light.sun.target.position.copy(f.laptop);
                light.sun.position.copy(f.laptop).addScaledVector(SUN, 70);
                laptop.value.copy(f.laptop);
                const z = f.laptop.z;
                const walk = 1 - smooth(z, -32, -24);
                const breeze = 1 - smooth(Math.abs(z + 91) - 7, 0, 5);
                fill.intensity = 22 * walk + 14 * breeze;
                fill.position.set(f.laptop.x, f.laptop.y + 0.9, f.laptop.z - 0.6);
                const stadium = smooth(f.c, 0.45, 0.9);
                towerPoints.material.opacity = stadium;
                const k = 0.4 + 2.6 * stadium;
                bankMat.color.setRGB(k, k * 0.96, k * 0.85);
                const on = smooth(f.c, 0.1, 0.7);
                props.lampGlow.material.opacity = 0.35 + 0.6 * on;
                props.poolMat.opacity = 0.12 + 0.36 * on;
                const lens = 0.8 + 1.6 * on;
                props.lensMat.color.setRGB(lens, lens * 0.86, lens * 0.66);
                if (!f.still) {
                    flap(f.t, true);
                    props.ripple(f.t);
                }
                return { screen: "school" };
            },
        };
    },
};
