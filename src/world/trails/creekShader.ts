/**
 * The water of a small creek (GLSL), in three.js's standard material: so sun, shadows, lamps, haze and night are those of everything else. It is clear, so that one sees the stones in its bed, mirrors the sky
 * where no land is in the way, and carries two layers of ripples downstream, and foam where it breaks over stones. Down a slope it runs in thin threads over dark wet rock.
 */
import { SKY_GLSL } from '../atmosphere/SkyMap';
import { num, vec3 } from '../terrain/glsl';

/** Repeats of the two layers of ripples for every second downstream and every metre across. */
const WIDE = [0.13, 0.24] as const, FINE = [0.46, 0.71] as const;
/** The same for the threads of white water on a steep slope. And repeats per metre along and across of what stands still: stones in the bed, and ledges in the rock that turn the threads aside. */
const THREADS = [0.48, 2.1] as const, STILL = [0.37, 0.23] as const;
/** So thick the film of water is there at the most, metres (creekStrip.ts). */
export const FILM = 0.06;
/** After so many seconds both layers have gone round a whole number of times along the water, and its clock can begin anew. */
export const CREEK_CLOCK = 100;

/**
 * aCreek: seconds downstream, metres across, depth, foam from 0 to 1. aFlow: which way it runs on the map, metres downstream, and the sine of the height of the skyline on average all round. aBanks: how that
 * differs from one direction to the next, as the four numbers of its first two waves.
 */
export const CREEK_VERTEX_HEAD = /* glsl */ `
attribute vec4 aCreek, aFlow, aBanks;
varying vec4 vCreek, vFlow, vBanks;`;
export const CREEK_VERTEX = 'vCreek = aCreek; vFlow = aFlow; vBanks = aBanks;';

export const CREEK_HEAD = /* glsl */ `
varying vec4 vCreek, vFlow, vBanks;
uniform sampler2D uRipples;
uniform float uTime;
${SKY_GLSL}
float creekFoam, creekSteep, creekLines;
vec3 creekLook(vec3 dir, vec3 light) {
  dir = normalize(vec3(dir.x, max(dir.y, 0.0) + 0.04, dir.z));
  // below the skyline there are slopes and bushes
  vec2 way = dir.xz / max(length(dir.xz), 0.001);
  float land = max(vFlow.w + dot(vBanks, vec4(way, way.x * way.x - way.y * way.y, 2.0 * way.x * way.y)), 0.0);
  return mix(vec3(0.1, 0.095, 0.06) * light, skyColour(dir), smoothstep(-0.02, 0.14, dir.y - 0.85 * land));
}`;

/** In place of the picture on the material: how much one sees of the water itself. */
export const CREEK_COLOUR = /* glsl */ `
vec2 creekAt = vec2(vCreek.x - uTime, vCreek.y);
vec4 wide = texture2D(uRipples, creekAt * vec2(${num(WIDE[0])}, ${num(WIDE[1])}));
vec4 fine = texture2D(uRipples, creekAt * vec2(${num(FINE[0])}, ${num(FINE[1])}) + 0.31);
vec4 still = texture2D(uRipples, vec2(vFlow.z, vCreek.y) * vec2(${num(STILL[0])}, ${num(STILL[1])}));
float deep = max(vCreek.z, 0.0);
creekFoam = smoothstep(0.44, 1.05, max(clamp(vCreek.w, 0.0, 1.0), 0.5 - 6.0 * deep) * (0.55 + 0.9 * fine.r) + 0.35 * (wide.a - 0.5)) * smoothstep(0.0, 0.03, deep);
// down a steep slope it runs over dark wet rock in white threads, which ledges turn aside and break up
creekSteep = 1.0 - smoothstep(0.82, 0.96, dot(normalize(vNormal), (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
float thread = texture2D(uRipples, vec2(creekAt.x * ${num(THREADS[0])}, creekAt.y * ${num(THREADS[1])} + 0.45 * still.a)).r;
float film = smoothstep(0.15, 0.9, deep * ${num(1 / FILM)} + 1.1 * (still.r - 0.5));
creekFoam = mix(creekFoam, smoothstep(0.5, 0.95, 1.05 * thread + 1.1 * (0.5 - still.g)) * film, creekSteep);
diffuseColor.rgb = mix(vec3(0.06, 0.056, 0.032) * (1.0 - 0.5 * creekSteep), vec3(0.58, 0.6, 0.58), creekFoam);
diffuseColor.a = mix(mix(1.0 - exp(-deep * (1.4 + 6.0 * deep)), 0.6 * film, creekSteep), 0.8, creekFoam);
// ripples gather the light of the sun into bright lines that wander over the bed
creekLines = (1.0 - smoothstep(0.0, 0.16, abs(fine.r - wide.r))) * smoothstep(0.02, 0.1, deep) * exp(-3.0 * deep) * (1.0 - creekSteep) * (1.0 - creekFoam);`;

export const CREEK_NORMAL = /* glsl */ `
{
  vec2 lean = ((wide.gb - 0.5) * 1.1 + (fine.gb - 0.5) * 1.0) * (0.35 + 0.65 * smoothstep(0.02, 0.12, vCreek.z)); // downstream and across
  vec3 push = vec3(vFlow.x * lean.x - vFlow.y * lean.y, 0.0, vFlow.y * lean.x + vFlow.x * lean.y);
  normal = normalize(normal + (viewMatrix * vec4(push, 0.0)).xyz * 0.55);
}`;

/** The slopes around lie in the sun where the water does, but not all of them. */
export const CREEK_MIRROR = /* glsl */ `#include <lights_fragment_maps>
radiance = creekLook((vec4(reflect(-geometryViewDir, geometryNormal), 0.0) * viewMatrix).xyz, irradiance * RECIPROCAL_PI + 0.6 * reflectedLight.directDiffuse / material.diffuseContribution);`;

/** What is mirrored lies on top, however clear the water is. */
export const CREEK_OUT = /* glsl */ `
float facing = clamp(dot(normal, geometryViewDir), 0.0, 1.0);
float mirrors = (0.02 + 0.98 * pow(1.0 - facing, 5.0)) * (1.0 - creekFoam) * smoothstep(0.0, 0.02, vCreek.z) * (1.0 - 0.8 * creekSteep);
vec3 body = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) * diffuseColor.a * (1.0 - mirrors);
body += creekLines * (1.0 - mirrors) * ${vec3([0.1, 0.09, 0.066])} * reflectedLight.directDiffuse / material.diffuseContribution;
gl_FragColor = vec4(body + reflectedLight.directSpecular * (1.0 - creekFoam) * (1.0 - 0.7 * creekSteep) + radiance * mirrors, 1.0 - (1.0 - diffuseColor.a) * (1.0 - mirrors));`;
