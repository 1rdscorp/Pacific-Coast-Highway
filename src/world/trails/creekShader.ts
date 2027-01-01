/**
 * The water of a small creek (GLSL), in three.js's standard material: so sun, shadows, lamps, haze and night are those of everything else. It mirrors the picture of the sky, lets one see the bottom where
 * it is shallow, and carries two layers of ripples downstream, and foam where it breaks over stones.
 */
import { SKY_GLSL } from '../atmosphere/SkyMap';
import { num } from '../terrain/glsl';

/** Repeats of the two layers of ripples for every second downstream and every metre across. */
const WIDE = [0.13, 0.24] as const, FINE = [0.46, 0.71] as const;
/** The same for the threads of white water on a steep slope, and for the ledges in the rock that break them up, which stand still. */
const THREADS = [0.28, 2.3] as const, LEDGES = [0.47, 0.25] as const;
/** So thick the film of water is there at the most, metres (creekStrip.ts). */
export const FILM = 0.06;
/** After so many seconds both layers have gone round a whole number of times along the water, and its clock can begin anew. */
export const CREEK_CLOCK = 100;

/** Seconds downstream, metres across, depth, foam from 0 to 1; and which way it runs on the map. */
export const CREEK_VERTEX_HEAD = /* glsl */ `
attribute vec4 aCreek;
attribute vec2 aFlow;
varying vec4 vCreek; varying vec2 vFlow;`;
export const CREEK_VERTEX = 'vCreek = aCreek; vFlow = aFlow;';

export const CREEK_HEAD = /* glsl */ `
varying vec4 vCreek; varying vec2 vFlow;
uniform sampler2D uRipples;
uniform float uTime;
${SKY_GLSL}
float creekFoam, creekSteep;
vec3 creekLook(vec3 dir, vec3 light) {
  dir = normalize(vec3(dir.x, max(dir.y, 0.0) + 0.04, dir.z));
  // it lies between banks and bushes: only high up there is sky
  return mix(vec3(0.045, 0.05, 0.03) * light, skyColour(dir), smoothstep(0.12, 0.6, dir.y));
}`;

/** In place of the picture on the material: how much one sees of the water itself. */
export const CREEK_COLOUR = /* glsl */ `
vec2 creekAt = vec2(vCreek.x - uTime, vCreek.y);
vec4 wide = texture2D(uRipples, creekAt * vec2(${num(WIDE[0])}, ${num(WIDE[1])}));
vec4 fine = texture2D(uRipples, creekAt * vec2(${num(FINE[0])}, ${num(FINE[1])}) + 0.31);
float deep = max(vCreek.z, 0.0);
creekFoam = smoothstep(0.42, 0.8, clamp(vCreek.w, 0.0, 1.0) * (0.55 + 0.9 * fine.r) + 0.35 * (wide.a - 0.5)) * smoothstep(0.0, 0.03, deep);
// down a steep slope it runs over dark wet rock in white threads, which ledges break up
creekSteep = 1.0 - smoothstep(0.82, 0.96, dot(normalize(vNormal), (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
float ledge = texture2D(uRipples, vCreek.xy * vec2(${num(LEDGES[0])}, ${num(LEDGES[1])})).b;
float thread = texture2D(uRipples, creekAt * vec2(${num(THREADS[0])}, ${num(THREADS[1])}) + 0.13).r;
float middle = smoothstep(0.0, 1.0, deep * ${num(1 / FILM)} + 0.5 * (ledge - 0.5));
creekFoam = mix(creekFoam, smoothstep(0.5, 0.76, 0.55 * thread + 0.3 * ledge + 0.2 * middle) * middle, creekSteep);
diffuseColor.rgb = mix(vec3(0.05, 0.05, 0.028), vec3(0.62, 0.64, 0.62), creekFoam);
diffuseColor.a = mix(mix(1.0 - exp(-4.5 * deep), 0.6 * middle, creekSteep), 0.85, creekFoam);`;

export const CREEK_NORMAL = /* glsl */ `
{
  vec2 lean = ((wide.gb - 0.5) * 0.9 + (fine.gb - 0.5) * 0.75) * (0.35 + 0.65 * smoothstep(0.02, 0.2, vCreek.z)); // downstream and across
  vec3 push = vec3(vFlow.x * lean.x - vFlow.y * lean.y, 0.0, vFlow.y * lean.x + vFlow.x * lean.y);
  normal = normalize(normal + (viewMatrix * vec4(push, 0.0)).xyz * 0.55);
}`;

export const CREEK_MIRROR = /* glsl */ `#include <lights_fragment_maps>
radiance = creekLook((vec4(reflect(-geometryViewDir, geometryNormal), 0.0) * viewMatrix).xyz, irradiance * RECIPROCAL_PI);`;

/** What is mirrored lies on top, however clear the water is. */
export const CREEK_OUT = /* glsl */ `
float facing = clamp(dot(normal, geometryViewDir), 0.0, 1.0);
float mirrors = (0.02 + 0.98 * pow(1.0 - facing, 5.0)) * (1.0 - creekFoam) * smoothstep(0.0, 0.02, vCreek.z) * (1.0 - 0.92 * creekSteep);
vec3 body = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) * diffuseColor.a * (1.0 - mirrors);
gl_FragColor = vec4(body + reflectedLight.directSpecular * (1.0 - creekFoam) * (1.0 - 0.7 * creekSteep) + radiance * mirrors, 1.0 - (1.0 - diffuseColor.a) * (1.0 - mirrors));`;
