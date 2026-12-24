/**
 * Haze: with distance things lose contrast and take on the colour of the sky behind them.
 *
 * three.js has a simple fog built into every material. This file swaps its shader code, once and before
 * anything is compiled, for haze that is thicker near the sea than up high, lets red light through better
 * than blue (which is why far ridges look blue) and glows towards the sun. A material gets it by having
 * `fog` switched on, which is the default. A hand-written ShaderMaterial calls `throughHaze` itself and
 * lists `hazeUniforms` among its uniforms.
 */
import * as THREE from 'three';
import { AIR_SCATTER, HAZE_LOBES, type HazeAmount, type HazeLight, type Rgb } from './skyModel';

/**
 * Four numbers per row, shared by every material in the game:
 *   0  light lost per metre of clean air (rgb), 1 / height over which haze thins out
 *   1  direction to the sun, light lost per metre of haze at sea level
 *   2, 3, 4  haze colour: base, side and glow (see HazeLight)
 */
const values = new Float32Array(20);

/** One object shared by reference, so a change reaches all materials at once. */
export const hazeUniforms = { hazeValues: { value: values } };

/** hazePhase of skyModel.ts for shaders. The guards here and below let a shader include several of these pieces. */
export const HAZE_PHASE_GLSL = /* glsl */ `
#ifndef HAZE_PHASE
#define HAZE_PHASE
float hazePhase(float c) { // c = cosine of the angle to the sun
  const vec2 g = vec2(${HAZE_LOBES.broad.toFixed(3)}, ${HAZE_LOBES.narrow.toFixed(3)});
  vec2 q = 1.0 + g * g - 2.0 * g * c;
  vec2 lobes = 0.0795775 * (1.0 - g * g) / (q * sqrt(q));
  return mix(lobes.x, lobes.y, ${HAZE_LOBES.narrowShare.toFixed(3)});
}
#endif`;

export const HAZE_GLSL = /* glsl */ `
${HAZE_PHASE_GLSL}
#ifndef THROUGH_HAZE
#define THROUGH_HAZE
uniform vec4 hazeValues[5];

/** What is left of a colour after the trip to the eye, plus the light picked up. ray = eye to point, metres. */
vec3 throughHaze(vec3 colour, vec3 ray) {
  float far = max(length(ray), 0.001);
  float k = hazeValues[0].w;
  float here = exp(-k * cameraPosition.y);
  float there = exp(-k * (cameraPosition.y + ray.y));
  float climb = k * ray.y;
  float dust = hazeValues[1].w * (abs(climb) < 0.001 ? here : (here - there) / climb); // average along the way
  vec3 kept = exp(-far * (hazeValues[0].rgb + dust));
  float c = dot(ray, hazeValues[1].xyz) / far;
  vec3 light = hazeValues[2].rgb + hazeValues[3].rgb * (1.0 + c * c) + hazeValues[4].rgb * hazePhase(c);
  return colour * kept + light * (1.0 - kept);
}
#endif`;

export function setHaze(amount: HazeAmount, sun: THREE.Vector3, light: HazeLight): void {
  values.set(AIR_SCATTER, 0);
  values[3] = 1 / amount.height;
  values.set([sun.x, sun.y, sun.z, amount.density], 4);
  const rows: Rgb[] = [light.base, light.side, light.glow];
  rows.forEach((c, k) => values.set(c, 8 + k * 4));
}

// ---------------------------------------------------------------- the one patch of three.js
const chunks = THREE.ShaderChunk as Record<string, string>;
chunks.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vHazeRay;
#endif`;
chunks.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vHazeRay = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz; // eye to point, turned back to world axes
#endif`;
chunks.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  varying vec3 vHazeRay;
  #define vFogDepth length(vHazeRay)
  ${HAZE_GLSL}
#endif`;
chunks.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  gl_FragColor.rgb = throughHaze(gl_FragColor.rgb, vHazeRay);
#endif`;
Object.assign(THREE.UniformsLib.fog, hazeUniforms);
for (const shader of Object.values(THREE.ShaderLib)) {
  if ('fogColor' in shader.uniforms) Object.assign(shader.uniforms, hazeUniforms);
}
