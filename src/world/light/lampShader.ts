/**
 * Light of lamps for shaders. Every lamp that lights something is a few numbers in one list that all materials share. So lamps can come on, go out and change
 * to high beams without a new shader program, and by day, when the list is empty, they cost one comparison.
 *
 * Everything made of three.js's standard material gets this light by itself: lampPatch.ts. The numbers are in the block that all shaders share
 * (render/sharedNumbers.ts). A hand-written shader that wants the light lists `lampUniforms`, the picture of the beam, among its uniforms, includes LAMP_GLSL,
 * and calls, once for every vertex or for every pixel:
 *
 *     vec3 from;
 *     vec3 light = lampLight(place, from);
 *
 * `place` is a place in the scene, in the axes of `cameraPosition`. The answer is the light of all lamps together on a small surface that faces them, in the
 * units of the game (Atmosphere.ts), and `from` the way to where most of it comes from, one unit long. What a surface or a puff of dust throws back is light
 * x its share of light thrown back / pi, times the cosine of the angle for a surface. A drop of rain or of fog throws most of it onwards instead: see
 * fogLight.ts. Close to a lamp there is a hundred times as much light as on the road, and it would burn out: `lampSoft(brightness, most)` is the share of it
 * that a picture can show. `Lamps.lightAt` is the same as `lampLight` for scripts. Neither knows the shadows of things that stand in the beam.
 */
import { SHARED_GLSL, sharedNumbers } from '../../render/sharedNumbers';
import { SHARED_PICTURES } from '../../render/sharedPictures';
import { beamPicture, EDGE, IN_PICTURE } from './beam';

/** Most vehicles whose headlights light the world, and most other lamps that do: brake lamps, reverse lamps, the flashing ones on a barricade. */
export const PAIRS = 8;
export const GLOWS = 8;
/**
 * Four numbers per row, in the axes of the scene, metres. A pair of headlights:
 *   0  middle between the two, light of one candela in the units of the game
 *   1  way to the right as its driver sees it, half the distance between the two; below 0 if the shadow picture belongs to this pair
 *   2  way ahead, share of the high beam from 0 to 1
 *   3  colour, and how far it reaches
 * Another lamp, or two of them side by side that count as one:
 *   0  one end, and how far it reaches
 *   1  the other end, and how narrow it shines: 0 all round, 1 like a lit sheet of paper, more for a lens
 *   2  which way it shines, and how far ahead of it its light begins: what is nearer is the bodywork around it, whose shade ends softly
 *   3  light of all its candela together, red, green, blue
 * And two rows for all: how many pairs, how many others, from which square of the distance on the two of a pair count as one, and the share of light that the
 * lines on the road throw back, which is less in the rain; and where the eyes of the player's driver are. What throws light back is as bright in every view
 * as it is for them: seen from high behind the car, no sign would shine. The fourth number there is the light that fog and rain take away, per metre.
 */
export const ROWS = 4;
/**
 * The light of a lamp that does not shine all round is at its full strength so much further ahead than where it begins, metres. So close to a lamp there is
 * far more light than a picture can show, and it has to begin very faintly, or one sees a line where it starts.
 */
const RIM = 1.6;
const COUNTS = ROWS * (PAIRS + GLOWS);
/** By so much more than it is painted what lamps light outshines the night: a careful share of what it is in truth, which is thirty times and more. */
const OUTSHINES = 6;
/** A point of light is painted in a square that reaches so many times as far as to where 61% of it are left. Less would show the square around the brightest ones, and their edge would get smoothed. */
export const SPOT_REACH = 4.2;

export const { lampValues } = sharedNumbers;
export const counts = lampValues.subarray(4 * COUNTS, 4 * COUNTS + 4);
export const eye = lampValues.subarray(4 * COUNTS + 4);

/** The texture is in an array, because three.js makes a copy of a bare one for each material. */
export const lampUniforms = { lampPattern: { value: [beamPicture()] } };

export const LAMP_GLSL = /* glsl */ `
#ifndef LAMPS
#define LAMPS
${SHARED_PICTURES}
${SHARED_GLSL}
#define lampCounts lampValues[${COUNTS}]
#define lampEye lampValues[${COUNTS + 1}].xyz
/** What is left of the light of a lamp after so many metres. */
#define lampAir(far) exp(-lampValues[${COUNTS + 1}].w * (far))

/** What to multiply light with so that it never gets above \`most\`. Far below that it stays as it is. */
float lampSoft(float light, float most) {
  return inversesqrt(1.0 + light * light / (most * most));
}

/**
 * What to multiply a dim light with that one sees in the midst of something in the light of lamps, such as the night sky in a puddle: whoever looks at a lit road sees black there. The picture shows
 * lamps weaker than they are and the night brighter, or one would see nothing beside the road (Lamps.ts). \`lit\` is what comes back from the things around.
 */
float lampOutshines(vec3 dim, vec3 lit) {
  float light = max(max(dim.r, dim.g), dim.b);
  return light / max(light + ${OUTSHINES.toFixed(1)} * max(lit.r, lit.g), 1e-9);
}

/** Candela of a headlight towards a place that lies so many metres to its right and up for each metre ahead. */
float headlight(vec2 slope, float high) {
  vec2 at = slope * vec2(${(1 / EDGE.aside).toFixed(6)}, ${(1 / EDGE.up).toFixed(6)});
  if (max(abs(at.x), abs(at.y)) >= 1.0) return 0.0;
  vec2 candela = textureLod(lampPattern[0], 0.5 + 0.5 * sign(at) * sqrt(abs(at)), 0.0).rg;
  return ${IN_PICTURE.toFixed(1)} * (candela.x + high * candela.y);
}

/** Light of lamp k that is no headlight, on a surface that faces it. to = the way there, one unit long. */
vec3 glowLight(int k, vec3 place, out vec3 to) {
  int row = ${ROWS} * (${PAIRS} + k);
  vec4 one = lampValues[row], other = lampValues[row + 1], way = lampValues[row + 2];
  vec3 along = other.xyz - one.xyz;
  to = one.xyz + along * clamp(dot(place - one.xyz, along) / max(dot(along, along), 1e-4), 0.0, 1.0) - place;
  float far2 = max(dot(to, to), 1e-4);
  float edge = 1.0 - far2 / (one.w * one.w);
  float ahead = -dot(to, way.xyz);
  to *= inversesqrt(far2);
  if (edge <= 0.0 || ahead < way.w) return vec3(0.0);
  float share = 1.0;
  if (other.w > 0.0) {
    float rim = smoothstep(way.w, way.w + ${RIM.toFixed(1)}, ahead);
    share = pow(max(ahead, 0.0) * inversesqrt(far2), other.w) * rim * rim;
  }
  return lampValues[row + 3].rgb * (share * edge * edge / max(far2, 0.02));
}

/** Light of all lamps on a small surface that faces them, and the way to where most of it comes from. See the top of lampShader.ts. */
vec3 lampLight(vec3 place, out vec3 from) {
  vec3 sum = vec3(0.0), light, to;
  from = vec3(0.0, 1e-9, 0.0);
  for (int k = 0; k < int(lampCounts.x); k++) {
    vec4 middle = lampValues[${ROWS} * k], aside = lampValues[${ROWS} * k + 1], ahead = lampValues[${ROWS} * k + 2], colour = lampValues[${ROWS} * k + 3];
    vec3 away = place - middle.xyz;
    float far2 = dot(away, away), forth = dot(away, ahead.xyz);
    if (forth < 0.1 || far2 > colour.w * colour.w) continue;
    vec2 slope = vec2(dot(away, aside.xyz), dot(away, cross(aside.xyz, ahead.xyz))) / forth;
    vec2 apart = vec2(abs(aside.w) / forth, 0.0);
    float candela = far2 > lampCounts.z ? 2.0 * headlight(slope, ahead.w) : headlight(slope + apart, ahead.w) + headlight(slope - apart, ahead.w);
    light = colour.rgb * (middle.w * candela * lampAir(sqrt(far2)) * (1.0 - far2 / (colour.w * colour.w)) / max(far2, 0.1));
    sum += light;
    from -= away * (light.g * inversesqrt(far2));
  }
  for (int k = 0; k < int(lampCounts.y); k++) {
    light = glowLight(k, place, to);
    sum += light;
    from += to * (light.r + light.g);
  }
  from = normalize(from);
  return sum;
}
#endif`;
