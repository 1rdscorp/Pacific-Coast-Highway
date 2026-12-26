/**
 * Haze and fog: with distance things lose contrast and take on the colour of the air in front of them.
 *
 * three.js has a simple fog built into every material. This file swaps its shader code, once and before anything is compiled, for two things. Haze is thicker
 * near the sea than up high, lets red light through better than blue (which is why far ridges look blue), glows towards the sun, and has the colour of the sky
 * behind. Rain does the same, in veils that hang from the clouds. And in some weathers a bank of fog lies in it, which has a shape, a top and a light of its
 * own (bank.glsl.ts). A material gets all of it by having `fog` switched on, which is the default. A hand-written ShaderMaterial calls `throughHaze` itself and
 * lists `hazeUniforms` among its uniforms, for the pictures of the bank and of the rain. All numbers are in the block that every shader shares (render/sharedNumbers.ts).
 */
import * as THREE from 'three';
import { FINITE_GLSL } from '../../core/finite';
import { SHARED_GLSL, sharedNumbers } from '../../render/sharedNumbers';
import { BANK_GLSL, BANK_ROW, WISPS } from './bank.glsl';
import { LAYERS, overheadUniforms, PERIOD } from './overhead';
import { AIR_SCATTER, HAZE_LOBES, type HazeAmount, type Rgb } from './skyModel';

/**
 * Three numbers for red, green and blue and a fourth one per row:
 *   0       light lost per metre of clean air, 1 / height over which haze thins out
 *   1       direction to the sun (or the moon, at night), light lost per metre of haze at sea level
 *   2 to 8  colour of the haze all round the compass, see setHaze
 *   9       glow of the haze around the sun, still to be multiplied by hazePhase
 *   10      the bank: light lost per metre where it is as thick as usual (0 while there is none), height of its highest and of its lowest top, metres, pieces of a line of sight
 *   11      light of the sun (or the moon) that shines on it, on a surface facing that, divided by pi; and the sine of its height
 *   12      light of the sky above it, on level ground, divided by pi; and the height of its top far out at sea, metres
 *   13      how far the wind has carried the wisps in it, metres to the east and to the south; how much of them there is; how far at most one skims through its uneven top, metres
 *   14      light lost per metre of rain, and the height of the clouds from which it falls, metres
 */
const RAIN_ROW = BANK_ROW + 4;
const { hazeValues: values } = sharedNumbers;
/** The colour is given for so many directions, evenly spread. */
export const HAZE_DIRECTIONS = 16;
/** Waves around the compass that it is made of. */
const WAVES = 3;
/** Each of the waves in every direction, and how much it counts: the average first, then the cosine and the sine of each. This is asked for in every frame. */
const SHAPES = Array.from({ length: 1 + 2 * WAVES }, (_, row) => Float64Array.from({ length: HAZE_DIRECTIONS }, (_, i) => {
  const angle = (Math.ceil(row / 2) * i * 2 * Math.PI) / HAZE_DIRECTIONS;
  return ((row ? 2 : 1) * (row % 2 || !row ? Math.cos(angle) : Math.sin(angle))) / HAZE_DIRECTIONS;
}));
const logs = new Float64Array(HAZE_DIRECTIONS);
/** Veils of rain are told apart up to so far away, metres. */
const VEILED = 9000;
/**
 * Where the bank of fog lets less than this share of light through, one sees nothing behind it. Even a lamp at night is no brighter than a hundred times what
 * is around it.
 */
const HIDDEN = 0.0012;
/** Dark enough to count as black: there is no logarithm of nothing. */
const BLACK = 1e-9;

/** One object shared by reference, so a change reaches all materials at once. */
export const hazeUniforms = overheadUniforms;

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
${SHARED_GLSL}
${BANK_GLSL}

/** Colour of thick haze in a direction (one unit long): that of the sky just above the horizon there. */
vec3 hazeColour(vec3 look) {
  vec2 a = look.xz / max(length(look.xz), 1e-5); // straight up and down there is no direction
  vec2 b = vec2(a.x * a.x - a.y * a.y, 2.0 * a.x * a.y); // twice the angle, and three times
  vec2 c = vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x);
  vec3 waves = hazeValues[2].rgb + hazeValues[3].rgb * a.x + hazeValues[4].rgb * a.y
    + hazeValues[5].rgb * b.x + hazeValues[6].rgb * b.y + hazeValues[7].rgb * c.x + hazeValues[8].rgb * c.y;
  return exp(waves) + hazeValues[9].rgb * hazePhase(dot(look, hazeValues[1].xyz));
}

/** Share of light that haze leaves on the way from a height, \`climb\` metres up and \`far\` metres in all. */
vec3 hazeKept(float height, float climb, float far) {
  float k = hazeValues[0].w;
  float here = exp(-k * height);
  float up = k * climb;
  float dust = hazeValues[1].w * (abs(up) < 0.001 ? here : (here - exp(-k * (height + climb))) / up); // average along the way
  return exp(-far * (hazeValues[0].rgb + dust));
}

/**
 * How much rain is in the way, as an optical depth. Around the eye it falls evenly, and further away in veils: that is why hills disappear and come back. It is
 * looked up at three places along the way.
 */
float rainAlong(vec3 eye, vec3 look, float far) {
  vec4 rain = hazeValues[${RAIN_ROW}];
  if (rain.x <= 0.0) return 0.0;
  float to = look.y > 0.0 ? min(far, max(rain.y - eye.y, 0.0) / look.y) : far;
  float reach = min(to, ${VEILED.toFixed(1)}), sum = 0.0;
  for (int k = 0; k < 3; k++) {
    float t = reach * (float(k) + 0.5) / 3.0;
    float veil = textureLod(overhead[0], vec3((eye.xz + look.xz * t + overheadFrame.xy) / ${PERIOD.far.toFixed(1)}, ${LAYERS.shade.toFixed(1)}), 0.0).g;
    sum += mix(1.0, veil, overheadFrame.w * smoothstep(150.0, 1200.0, t)) / 3.0;
  }
  return rain.x * (reach * sum + to - reach);
}

/** All that is in the air between the eye and a point: haze behind the bank of fog, the bank, and haze in front of it. */
struct Air { vec3 haze, behind, clear; vec4 bank; };
Air airTo(vec3 ray) { // eye to point, metres
  Air air;
  float far = max(length(ray), 0.001), front;
  vec3 look = ray / far;
  air.haze = hazeColour(look);
  air.behind = hazeKept(cameraPosition.y, ray.y, far) * exp(-rainAlong(cameraPosition, look, far));
  air.bank = fogBank(cameraPosition, look, far, front);
  air.clear = vec3(1.0);
  if (front > 0.0) {
    air.clear = hazeKept(cameraPosition.y, look.y * front, front);
    air.behind = min(air.behind / max(air.clear, 1e-20), 1.0); // thick haze may leave nothing of either
  }
  return air;
}
/** What is left of a colour after the trip to the eye, plus the light picked up. */
vec3 throughAir(Air air, vec3 colour) {
  return (mix(air.haze, colour, air.behind) * air.bank.a + air.bank.rgb) * air.clear + air.haze * (1.0 - air.clear);
}
/** True where nothing can be seen any more, however bright it is: then a shader need not work out what it is. */
bool airHides(Air air) { return air.bank.a < ${HIDDEN}; }

/** Both in one go. ray = eye to point, metres. */
vec3 throughHaze(vec3 colour, vec3 ray) { return throughAir(airTo(ray), colour); }
#endif`;

/**
 * `towards` is the direction of the main light. `ring` has the colours of the sky just above the horizon without the glow around that light, in HAZE_DIRECTIONS
 * directions from east over south, west and north. In between, a shader follows a sum of waves around the compass, whose logarithms these are. At dusk one side
 * of the sky is ten times brighter than the other, and still such a sum stays within a few hundredths of it.
 */
export function setHaze(amount: Readonly<HazeAmount>, towards: THREE.Vector3, ring: ArrayLike<number>, glow: Rgb): void {
  values.set(AIR_SCATTER, 0);
  values[3] = 1 / amount.height;
  values.set([towards.x, towards.y, towards.z, amount.density], 4);
  for (let k = 0; k < 3; k++) {
    for (let i = 0; i < HAZE_DIRECTIONS; i++) logs[i] = Math.log(Math.max(ring[i * 3 + k]!, BLACK));
    for (let row = 0; row < SHAPES.length; row++) {
      let sum = 0;
      for (let i = 0; i < HAZE_DIRECTIONS; i++) sum += logs[i]! * SHAPES[row]![i]!;
      values[(2 + row) * 4 + k] = sum;
    }
    values[9 * 4 + k] = glow[k]!;
  }
}

/** What shaders have to know about the bank of fog. Colours are divided by pi already, and heights are metres above the sea. */
export interface BankLook {
  loss: number; highest: number; lowest: number; openTop: number; skims: number; pieces: number; wisps: number; drift: readonly [east: number, south: number];
  sun: Rgb; up: number; sky: Rgb;
}

export function setBank({ loss, highest, lowest, openTop, skims, pieces, wisps, drift: [east, south], sun, up, sky }: Readonly<BankLook>): void {
  values.set([loss, highest + (WISPS.top / 2) * wisps, lowest, pieces, ...sun, up, ...sky, openTop, east % PERIOD.wisps, south % PERIOD.wisps, wisps, skims], BANK_ROW * 4);
}

/** `loss` is the light that rain takes away per metre, and `foot` the height of the clouds from which it falls, metres. */
export function setRain(loss: number, foot: number): void {
  values.set([loss, foot], RAIN_ROW * 4);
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
  ${FINITE_GLSL}
#endif`;
// the first thing that a shader of three.js does, and the last one. What the fog hides is not looked at any further
chunks.clipping_planes_fragment += /* glsl */ `
#ifdef USE_FOG
  Air air = airTo(vHazeRay);
  if (airHides(air)) {
    gl_FragColor = vec4(throughAir(air, vec3(0.0)), diffuseColor.a);
    return;
  }
#endif`;
chunks.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  gl_FragColor.rgb = throughAir(air, finite(gl_FragColor.rgb));
#endif`;
Object.assign(THREE.UniformsLib.fog, hazeUniforms);
for (const shader of Object.values(THREE.ShaderLib)) {
  if ('fogColor' in shader.uniforms) Object.assign(shader.uniforms, hazeUniforms);
}
