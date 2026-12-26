/**
 * What it looks like when a wave hits a rock (GLSL). The graphics card works out everything by itself: when the last crest came by (surf.glsl.ts), how big it
 * was, and where the water that it threw up has got to since. First jets that rise, hang and fall back, like a fan; then a veil of mist that drifts off with
 * the wind.
 */
import { DICE_GLSL } from '../../core/dice';
import { HAZE_GLSL } from '../atmosphere/haze';
import { SHADE_GLSL } from '../atmosphere/ShadeMap';
import { PERIOD } from './seaSettings';
import { SURF_GLSL } from './surf.glsl';

/** Pieces of water that every place throws up, and how many of them are mist. */
export const PIECES = 48;
const MIST = 12;
/** Height that the highest drops reach, metres: in a small wave and in the largest. The white of a jet ends well below that. */
const HIGH = { least: 1.8, most: 10.5 };
/** Waves smaller than this, 0 to 1, throw up nothing. */
const SMALL = 0.22;
/** Pieces fade between these distances from the camera, metres. Close up they would cover the whole picture, which is slow. */
const NEAR = [1.5, 6] as const;
/** The rock is hit along so many metres. */
const WIDE = 13;

export const sprayVertexShader = /* glsl */ `
${HAZE_GLSL}
${SHADE_GLSL}
${SURF_GLSL}
${DICE_GLSL}
attribute vec4 aPlace; // map position east and south, way out from the rock
attribute vec2 aHit;   // how hard waves hit here, 0 to 1; a number of its own
uniform vec3 sunlight, skylight, sunAt;
uniform vec2 wind;     // metres per second to the east and to the south
uniform float reach;   // spray is drawn up to this distance, metres
varying vec2 vPlace;   // in the picture of this piece, -1 to 1
varying vec4 vPiece;   // opacity, share worn away (below 0 for mist), and where to read the pattern
varying float vDrawn;  // how much longer than wide the piece is
varying vec3 vLight;

void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0); // out of sight, unless we get to the end of this
  vec3 foot = (modelMatrix * vec4(aPlace.x, 0.0, aPlace.y, 1.0)).xyz;
  vec2 way = foot.xz - cameraPosition.xz;
  float far = length(way);
  if (far > reach) return;
  vec2 outwards = aPlace.zw;
  vec2 water = foot.xz + outwards * 4.0;
  Shore s = shoreAt(water, 0.0);
  Surf w = surfAt(water, s, 0.02);
  float number = floor(w.beat);
  float size = crestSize(water, number) * (0.55 + 0.45 * aHit.x) * swell.w;
  if (size < ${SMALL.toFixed(2)}) return;
  float force = min((size - ${SMALL.toFixed(2)}) / ${(1 - SMALL).toFixed(2)}, 1.2);
  float high = mix(${HIGH.least.toFixed(2)}, ${HIGH.most.toFixed(2)}, force * sqrt(force));
  float rises = sqrt(2.0 * high / 9.81); // seconds up to the top

  int piece = gl_InstanceID % ${PIECES};
  ivec3 name = ivec3(piece, floatBitsToInt(aHit.y), int(number)); // at every place and with every wave it flies another way
  vec4 one = dice(name), two = dice(name + ivec3(${PIECES}, 0, 0));
  vec2 along = vec2(-outwards.y, outwards.x);
  float aside = 0.75 * (one.x + one.y - 1.0) + 0.5 * (two.w - 0.5); // -1 to 1, mostly in the middle
  float age = w.phase * ${PERIOD.toFixed(3)} - 0.55 * one.z - 0.25 * abs(aside); // seconds
  vec3 at = foot + vec3(along.x, 0.0, along.y) * aside * ${(WIDE / 2).toFixed(1)} + vec3(outwards.x, 0.0, outwards.y) * 0.6;
  vec3 speed;
  float lasts, width, stretch, opacity, worn;
  if (piece < ${PIECES - MIST}) {
    float up = 9.81 * rises * (0.45 + 0.55 * two.x) * (1.0 - 0.45 * aside * aside);
    vec2 flat_ = along * aside * (1.0 + 1.6 * force) + outwards * (two.y * 2.6 - 0.9) * (0.6 + force);
    lasts = 2.0 * up / 9.81 + 0.35;
    if (age < 0.0 || age > lasts) return;
    speed = vec3(flat_.x + 0.25 * wind.x, up - 9.81 * age, flat_.y + 0.25 * wind.y);
    at += vec3(speed.x, up - 4.905 * age, speed.z) * age;
    float share = age / lasts;
    width = (0.8 + 2.0 * share) * (0.6 + 0.09 * high) * (0.6 + 0.8 * two.z);
    stretch = 1.1 + 0.26 * length(speed);
    opacity = smoothstep(0.0, 0.1, age) * (1.0 - smoothstep(0.65, 1.0, share)) * 0.95;
    worn = 0.3 + 0.6 * share;
  } else {
    age -= 0.55 * rises;
    lasts = 2.6 + 2.2 * two.x + 1.5 * force;
    if (age < 0.0 || age > lasts || force < 0.06) return;
    float share = age / lasts;
    at += vec3(wind.x, 0.0, wind.y) * 0.75 * age + vec3(0.0, high * (0.2 + 0.6 * two.y) + (0.5 - 0.22 * age) * age, 0.0);
    at.xz -= outwards * 0.8 * age;
    speed = vec3(0.0);
    width = mix(2.2, 9.0, sqrt(share)) * (0.5 + 0.09 * high + 0.5 * two.z);
    stretch = 1.0;
    opacity = 0.3 * smoothstep(0.0, 0.5, age) * (1.0 - share) * min(1.0, 2.5 * force);
    worn = -0.1 - 0.5 * share; // below 0 for mist
  }
  opacity *= (1.0 - smoothstep(0.8 * reach, reach, far)) * smoothstep(${NEAR[0].toFixed(1)}, ${NEAR[1].toFixed(1)}, distance(at, cameraPosition));
  if (opacity < 0.004) return;

  // a flat picture that faces the camera, drawn out along its way
  vec3 toEye = normalize(cameraPosition - at);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 axis = stretch > 1.001 ? normalize(speed - toEye * dot(speed, toEye) + 0.02 * up) : up;
  vec3 corner = (axis * position.y * stretch + cross(axis, toEye) * position.x) * width;
  at.y = max(at.y, 0.25 * width);
  gl_Position = projectionMatrix * viewMatrix * vec4(at + corner, 1.0);
  vPlace = position.xy * 2.0;
  vDrawn = stretch;
  vPiece = vec4(opacity, worn, two.w * 7.0, one.w * 5.0 + float(piece));

  // drops throw light in all directions, and most of it forwards
  vec3 ray = at - cameraPosition;
  float towards = max(dot(-toEye, sunAt), 0.0);
  float bright = 0.8 + 0.4 * towards * towards + 1.1 * pow(towards, 12.0);
  float higher = clamp(0.75 + 0.25 * position.y * 2.0, 0.0, 1.0); // lit from above
  vec3 light = (sunlight * sunReaches(at) * bright * 0.72 + skylight * 0.95) * 0.31830989 * higher;
  vLight = throughHaze(light, ray);
}`;

export const sprayFragmentShader = /* glsl */ `
uniform sampler2D foamScan;
varying vec2 vPlace;
varying vec4 vPiece;
varying float vDrawn;
varying vec3 vLight;
void main() {
  float middle = max(0.0, 1.0 - dot(vPlace, vPlace));
  // threads and drops along the way that the water flies
  vec2 at = vPlace * vec2(0.17, 0.17 / sqrt(vDrawn)) + vPiece.zw;
  float torn = 0.5 * texture2D(foamScan, at).g + 0.5 * texture2D(foamScan, at * 3.1 + 0.4).g;
  float cover = vPiece.y > 0.0 ? smoothstep(vPiece.y, vPiece.y + 0.3, (0.35 + torn) * sqrt(middle)) : middle * middle * smoothstep(-vPiece.y - 0.1, 1.3, torn + 0.6 * middle);
  gl_FragColor = vec4(vLight * (0.8 + 0.35 * torn), cover * vPiece.x);
}`;
