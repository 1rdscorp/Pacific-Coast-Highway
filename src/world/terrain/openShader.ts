/**
 * Light that the shape of the land keeps away: from hollows and the foot of cliffs a part of the sky is hidden, and places behind a ridge lie in its shade. Both come from
 * map/openness.ts, worked out for every vertex from the real heights, so they cost next to nothing and reach as far as one sees. The shadow pictures of the sun, or what Low
 * has in their place (atmosphere/LandShade.ts), are finer but end a few hundred metres away.
 */
import * as THREE from 'three';
import { TAKES_OVER } from '../atmosphere/ShadeMap';
import { num, vec3 } from './glsl';

/** Half the width of the soft edge of the shade of a ridge, as a difference between sines: 1.6 degrees when the sun is low. */
const SOFT = 0.028;

/**
 * `overRidges(above, away)`: share of the sunlight that ridges nearby let through where no shadow picture tells, so many metres away from the camera. `above` is the height of the sun above the skyline as
 * a difference between sines. Over the last share of the reach of the shadow pictures this shade takes over from them.
 */
export const OVER_RIDGES_GLSL = /* glsl */ `
uniform float uShadowReach;    // metres to which the shadow pictures reach, or what stands in for them
float overRidges(float above, float away) {
  float mine = smoothstep(${num(TAKES_OVER)} * uShadowReach, uShadowReach, away);
  return mix(1.0, smoothstep(${num(-SOFT)}, ${num(SOFT)}, above), mine);
}`;

export const OPEN_HEAD = /* glsl */ `
varying vec3 vOpen;            // share of the sky that is open, bulge from -1 to 1, height of the sun above the skyline as a difference between sines
${OVER_RIDGES_GLSL}
/**
 * Light that comes from all sides, in a hollow: less of it, and it has the colour of the ground, because much of it has touched that before. Hidden sky counts almost twice:
 * the darkest cracks are too fine for the numbers of the map.
 */
vec3 openTo(vec3 ground, float open) {
  float a = clamp(open, 0.0, 1.0);
  a *= a * (1.16 - 0.16 * a);
  // light that is thrown to and fro between the sides of a hollow (after Jimenez and others, 2016)
  vec3 x = 2.0404 * ground - 0.3324, y = -4.7951 * ground + 0.6417, z = 2.7552 * ground + 0.6903;
  return max(vec3(a), ((a * x + y) * a + z) * a);
}`;

/**
 * What gravel, asphalt and dry grass throw back of the light of the sun on them, and how much of that a wall and a loose stone get, on top of what the light from all around has of it. Road and
 * shoulder in front of the shaded side of a cut, and the sunny slope across from it, give as much light as the sky does. A loose stone lies in the middle of its own shade.
 */
const SUNNY_GROUND = [0.27, 0.25, 0.215] as const;
const THROWN_BACK = { wall: 1.5, loose: 0.6 };
const thrownBack = (share: number): string => vec3(SUNNY_GROUND.map((v) => share * v));

/**
 * Replaces <lights_fragment_begin>: the sun shines only where no ridge is in the way. Needs `groundSun`. It leaves in `sunAround` what of it falls on level ground there, whether or not
 * something throws its shadow on this spot. Ask for it when the shader is made: others change this chunk too.
 */
export function openSun(): string {
  const last = 'directLight.color *= sunReaches( cameraPosition + vHazeRay );';
  const chunk = THREE.ShaderChunk.lights_fragment_begin;
  if (!chunk.includes(last)) throw new Error(`three.js r${THREE.REVISION} changed how it adds up lights; openShader.ts needs a look`);
  return `vec3 sunAround = vec3(0.0);
  ${chunk.replace(last, `${last}
    sunAround = directLight.color * max(dot(directLight.direction, viewMatrix[1].xyz), 0.0);
    directLight.color *= groundSun;`)}`;
}

/** Replaces <aomap_fragment>. Needs `groundOpen`, `groundColor` and `groundNormal`. What is steep gets light back from the sunny ground in front of it, and what overhangs gets most. */
export const OPEN_SKY = /* glsl */ `{
  vec3 open = openTo(groundColor, groundOpen);
  #ifdef LOOSE
    const vec3 THROWN_BACK = ${thrownBack(THROWN_BACK.loose)};
  #else
    const vec3 THROWN_BACK = ${thrownBack(THROWN_BACK.wall)};
  #endif
  reflectedLight.indirectDiffuse += sunAround * THROWN_BACK * (0.5 - 0.5 * groundNormal.y) * BRDF_Lambert(material.diffuseContribution);
  reflectedLight.indirectDiffuse *= open;
  reflectedLight.indirectSpecular *= open * open;
}`;
