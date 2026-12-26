/**
 * What falling rain looks like (GLSL). A drop falls seven metres in a second, so an eye or a camera sees a streak: the way that it goes while the shutter is
 * open. Seen from a car that drives at 60 mph the drops come from ahead, and all streaks point away from one place in the distance.
 *
 * There is no list of drops. Each one works out from its number where it is. It is fixed in the world, falls, and when it leaves the space around the eye on
 * one side it comes in again on the other, where it is too faint to be noticed. Further away than the single drops are bundles: one flat piece with a dozen
 * thin streaks on it. Still further away rain is a grey haze (atmosphere/haze.ts).
 *
 * A drop is a small lens that shows nearly half of all that is around it, upside down. So its light is that of the sky, whatever is behind it. That is why rain
 * is seen in front of a dark hill and hardly at all in front of the sky.
 */
import { DICE_GLSL } from '../../core/dice';
import { LAMP_GLSL } from '../light/lampShader';
import { WALLS } from '../../vehicles/CabGlass';

/** Drops come in so many sizes, and the larger ones fall faster, metres per second. */
export const FALLS = [6.4, 7.3, 8.1, 8.8] as const;
/** Seconds for which the shutter is open. */
const SHUTTER = 1 / 34;
/** Half the width of a drop, metres. */
const HALF = 0.0014;
/** Drops close to the eye are out of focus: so much wider they get, metres, for all that they are nearer than the second number. */
const BLUR = [0.0016, 6] as const;
/** Never narrower than this on the picture, pixels from the middle to the edge, and fainter instead. */
const LEAST = 0.6;
/** How much of what is behind it a drop hides, and how that goes down for a long streak: at so many metres it is half of it. */
const DENSE = 0.72;
const LONG = 0.25;
/** Between these distances from the eye they come into the picture, metres. */
const NEAR = [1.4, 4.2] as const;
/**
 * A bundle: half its width, its length, how many streaks are on it, how much they hide, and between which distances from the eye bundles come into the picture,
 * metres.
 */
const BUNDLE = { half: 0.8, long: 2.6, many: 15, dense: 0.55, near: [6, 13] } as const;
/** Sheets of rain that drift with the wind: how much denser and thinner it is, and how far apart they are, metres (parts of 1,024: see core/origin.ts). */
const SHEETS = { deep: 0.4, apart: [32, 42.6666667] } as const;
export const SHEETS_REPEAT = 1024;
/** Share of the light of a lamp that a drop throws in all directions, and mostly onwards; and the most light that it gets, units. */
const LAMPS = { evenly: 0.22, onwards: 1.2, most: 3 };

export const RAIN_VERTEX = /* glsl */ `
${LAMP_GLSL}
${DICE_GLSL}
uniform int single;     // so many of the instances are single drops, and the others bundles
uniform vec3 box[2];    // the space around the eye for single drops, and for bundles, metres
uniform vec3 middle[2]; // its middle, in the scene
uniform vec3 gone[${2 * FALLS.length}];   // how far the drops of each size have come, less whole boxes: single ones, then bundles
uniform vec3 falls[${FALLS.length}];  // their speed over the ground
uniform vec3 eyeMoves;  // that of the eye, metres per second
uniform float pixel;    // size of a pixel at one metre
uniform vec2 sheets;    // how far the sheets have drifted
uniform vec3 light;     // of a drop in the light of the sky
uniform vec4 walls[${WALLS}];  // of the cabin, in the scene
uniform int wallCount;
varying vec2 vAt;       // across the streak and along it, -1 to 1
varying vec4 vLight;    // colour and share of what is hidden
flat varying vec3 vMany; // for a bundle: half the width of a streak and its length, as shares of the piece, and a random number

bool indoors(vec3 p) {
  for (int k = 0; k < ${WALLS}; k++) {
    if (k >= wallCount) break;
    if (dot(walls[k].xyz, p) > walls[k].w) return false;
  }
  return wallCount > 0;
}
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0); // out of sight, unless we get to the end of this
  vec4 own = dice(gl_InstanceID);
  int size = gl_InstanceID & ${FALLS.length - 1};
  int kind = gl_InstanceID < single ? 0 : 1;
  vec3 space = box[kind];
  vec3 off = mod(own.xyz * space + gone[size + kind * ${FALLS.length}] - middle[kind] + 0.5 * space, space) - 0.5 * space;
  vec3 head = middle[kind] + off;
  vec3 way = (falls[size] - eyeMoves) * ${SHUTTER.toFixed(5)} * (0.7 + 0.6 * own.w);
  float reach = length(way);
  vec3 tail = kind == 0 ? head - way : head - way / max(reach, 1e-5) * ${BUNDLE.long.toFixed(2)};
  vec4 a = viewMatrix * vec4(head, 1.0), b = viewMatrix * vec4(tail, 1.0);
  float far = -max(a.z, b.z);
  if (far < 0.12 || indoors(head) || indoors(tail)) return;

  vec3 edge = abs(off) / space * 2.0;
  float share = 1.0 - smoothstep(0.72, 1.0, max(edge.x, max(edge.y, edge.z)));
  share *= kind == 0 ? smoothstep(${NEAR[0].toFixed(2)}, ${NEAR[1].toFixed(2)}, far) : smoothstep(${BUNDLE.near[0].toFixed(1)}, ${BUNDLE.near[1].toFixed(1)}, far);
  vec2 wave = 6.2831853 * (head.xz - sheets); // the origin of the scene moves by 1,024 m
  float dense = sin(wave.x / ${SHEETS.apart[0].toFixed(5)} + 1.7 * sin(wave.y / ${SHEETS.apart[1].toFixed(5)}));
  share *= 1.0 + ${SHEETS.deep.toFixed(2)} * (dense + 0.6 * sin(wave.y / ${SHEETS.apart[0].toFixed(5)} - wave.x / 64.0));
  if (share <= 0.004) return;

  vec4 at = mix(b, a, position.y);
  vec2 along = a.xy / a.z - b.xy / b.z; // on the picture
  float seen = length(along);
  vec2 aside = seen > 1e-5 ? vec2(along.y, -along.x) / seen : vec2(1.0, 0.0);
  float drop = ${HALF.toFixed(4)} * (0.7 + 0.2 * float(size));
  float least = ${LEAST.toFixed(2)} * pixel * -at.z;
  float wide = max(kind == 0 ? drop + ${BLUR[0].toFixed(4)} * max(1.0 - far / ${BLUR[1].toFixed(1)}, 0.0) : drop, least);
  float thin = sqrt(min(1.0, drop / wide)) * ${LONG.toFixed(3)} / (${LONG.toFixed(3)} + reach);
  float hides = share * (kind == 0 ? ${DENSE.toFixed(2)} : ${BUNDLE.dense.toFixed(2)}) * thin;
  vMany = kind == 0 ? vec3(0.0) : vec3(wide / ${BUNDLE.half.toFixed(2)}, reach / ${BUNDLE.long.toFixed(2)}, own.w);
  at.xy += aside * position.x * (kind == 0 ? wide : ${BUNDLE.half.toFixed(2)});
  gl_Position = projectionMatrix * at;
  vAt = vec2(position.x, position.y * 2.0 - 1.0);

  vec3 from;
  vec3 lamps = lampLight(head, from);
  vec3 ray = normalize(head - cameraPosition);
  float onwards = max(dot(ray, from), 0.0);
  onwards *= onwards;
  lamps *= lampSoft(max(lamps.r, lamps.g), ${LAMPS.most.toFixed(1)}) * (${LAMPS.evenly.toFixed(2)} + ${LAMPS.onwards.toFixed(2)} * onwards * onwards);
  vLight = vec4(light * (0.8 + 0.4 * own.w) + lamps, hides);
}`;

export const RAIN_FRAGMENT = /* glsl */ `
varying vec2 vAt;
varying vec4 vLight;
flat varying vec3 vMany;
${DICE_GLSL}
void main() {
  float share;
  if (vMany.x <= 0.0) {
    vec2 soft = max(1.0 - vAt * vAt, 0.0); // with several samples per pixel its middle may lie beside the streak
    share = soft.x * min(1.0, 1.5 * soft.y);
  } else { // each streak has a strip of the piece for itself, and is somewhere along it
    float x = (vAt.x * 0.5 + 0.5) * ${BUNDLE.many.toFixed(1)};
    float strip = floor(x);
    vec4 own = dice(ivec2(floatBitsToInt(vMany.z), int(strip)));
    float across = (x - strip - 0.5 - 0.6 * (own.x - 0.5)) * ${(2 / BUNDLE.many).toFixed(5)} / vMany.x;
    float along = (vAt.y * 0.5 + 0.5 - vMany.y - (1.0 - 2.0 * vMany.y) * own.y) / vMany.y;
    share = max(0.0, 1.0 - across * across) * max(0.0, 1.0 - along * along) * (0.5 + own.z);
  }
  gl_FragColor = vec4(vLight.rgb, vLight.a * share);
}`;
