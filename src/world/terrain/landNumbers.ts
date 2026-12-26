/**
 * What the shaders of the ground, of the rock faces and of loose rocks have in common besides their pictures: where the eye is, where the sun stands as openness.ts counts it, and which kind of
 * rock is where (rockKinds.ts). Terrain.ts fills them in every frame, in the block that all shaders share (render/sharedNumbers.ts).
 */
import { SHARED_GLSL, sharedNumbers } from '../../render/sharedNumbers';

const { landValues } = sharedNumbers;
/** Place of the eye in the scene, and the sine of the height of the sun or the moon. */
export const eyeAndSun = landValues.subarray(0, 4);
/** Shares of eight directions, from the east by way of the south, in that of the sun. */
export const sunWay = landValues.subarray(4, 12);
/** Kinds of rock from north to south, as rockKinds.ts writes them. */
export const rockStops = landValues.subarray(12);

export const LAND_GLSL = /* glsl */ `
#ifndef LAND
#define LAND
${SHARED_GLSL}
#define landEye landValues[0].xyz /* not cameraPosition: shadows and reflections must blend levels like the main view */
#define landSunHeight landValues[0].w
#define landSunWay(k) landValues[1 + (k)]
#define landStop(k) landValues[3 + (k)]
#endif`;
