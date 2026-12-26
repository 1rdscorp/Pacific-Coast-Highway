/**
 * What lamps do in fog. Droplets throw most light onwards, close to the way that it went, and a little of it straight back. So every lamp that one looks at
 * stands in a halo, and in front of one's own headlights hangs a wall of light: hardly any above the hood with low beams, much of it with high beams, and less
 * for a truck driver, who looks down on it from above. Around that wall is a wide, soft glow, from light that has been thrown about more than once.
 *
 * Both functions are for whoever paints fog. `loss` is the light that the fog takes away, per metre: 3 / how far one sees.
 *
 *   ownFog(at, dir, far, loss)   light of the player's own headlights that comes to the eye along a line of sight: from the place `at`, `dir` one unit long, up
 *                                to `far` metres. In the units of the game, to be added to the picture. The driver sees the wall of light, and whoever stands
 *                                beside the vehicle or in front of it two cones. It is smooth, so a small picture will do.
 *   fogHalo(far, across, along, reaches, loss)   light around another lamp that is `far` metres away: times its candela in the units of the game. The lamp is a line
 *                                that `reaches` so many radians to either side of its middle, and one looks past it: `along` radians from its middle, and `across`.
 *
 * Light that goes astray more than once is missing in the halos and in the cones. In the wall it follows a formula (`strayGlow`) that was fitted to a simulation
 * of single paths of light, 20,000 or more for each of 80 lines of sight: through the fog and by way of the road, to the seats of the car and of the truck.
 * Method of the halo: B. Sun and others (2005). Droplets: J. Jendersie and E. d'Eon (2023), 12 micrometres wide.
 *
 * To a lamp, a line of sight looks like a straight line across the picture of its beam (beam.ts), and the light that comes back is what this picture adds up
 * to along that line. That is where the few looks have to go: close together where the line passes the middle of the beam, and further apart with the distance
 * from there. Steps that go by the way from the eye miss most of a beam that is only two degrees high, and leave a ladder of bright bars in front of the car.
 * To spread the looks as the lamp sees the line is an idea of C. Kulla and M. Fajardo (2012).
 */
import { EDGE } from './beam';
import { LAMP_GLSL, ROWS } from './lampShader';

/** Share of the light that goes astray in a piece of fog which comes back to a lamp beside the eye, per steradian. */
const BACK = 0.0125;
/**
 * The glow of light that has gone astray more than once. It is `much` for each lumen of both lamps, grows with the loss per metre to the power of `thicker`,
 * and falls with the angle to the middle of the beam, which points down a little: by `middle`, radians, for low and high beams. Angles to the side count for
 * less, because the beam is wide, and beyond `ends` there is hardly any left. It builds up from `near` metres on, and later for whoever sits higher.
 */
const STRAY = { much: 4.05e-4, thicker: 1.6, middle: [-0.044, -0.009], soft: 0.014, aside: 0.35, ends: 0.47, near: 1, higher: 2 } as const;
/** Lumens of one lamp: its low beam, and what the high beam adds. */
export const LUMENS = { low: 571, more: 989 };
/** Looks at the beam of each lamp along a line of sight: with so many, 99 of 100 lines are within 2% of a sum of hundreds, and none is off by more than 5%. */
const LOOKS = 14;
/**
 * A beam is so many times wider than high. Within the second number, radians, of its middle nothing changes much, so the looks do not get any closer there than
 * that calls for.
 */
const FLAT = 6;
const MIDDLE = 0.044;
/** The light of a lamp begins so far in front of it, and what the eye sees of it so far from the eye, metres. */
const NEAR = { lamp: 0.4, eye: 0.05 };
/** Whoever looks along the beams sees the wall, by the cosine of the angle between the two, and whoever looks across them the cones. */
const ALONG = [0.25, 0.6] as const;

/** What a halo is made of: share that is thrown nearly straight ahead, how narrow that is, and what is spread out wider. */
const HALO = { ahead: 0.00992, power: -1.2, soft: 0.00087, wide: 0.1, falls: 2 };

/**
 * Around a point the narrow part falls with the power 2.2 of the angle. Around a line of points it is the sum of that over all of them: so many times the arc
 * tangent of `pace` x along / across, within 4%. So the pieces of a long lamp flow into one band, however it has been cut.
 */
const LINE = { much: 0.8833, pace: 1.1321 };
/** Who looks into the lamps sees a halo around each: between these angles, radians, that takes over from the cones. */
const HALO_ENDS = [0.18, 0.3] as const;
/** Light that turns by more than this, radians, comes straight back. */
const TURNS_BACK = [2.4, 3.1] as const;

export const FOG_LIGHT_GLSL = /* glsl */ `
${LAMP_GLSL}
#ifndef FOG_LIGHT
#define FOG_LIGHT
const int LOOKS = ${LOOKS};
/** Eye and direction in the axes of the lamps; \`reach\` metres of the line of sight lie in front of them. Candela per square metre. */
float strayGlow(vec3 eye, vec3 way, float reach, float loss, float high) {
  vec2 off = vec2(atan(way.x, way.z), asin(clamp(way.y, -1.0, 1.0)) - mix(${STRAY.middle[0].toFixed(4)}, ${STRAY.middle[1].toFixed(4)}, high));
  float grows = log(1.0 + min(reach, 1.0 / loss) / (${STRAY.near.toFixed(1)} + ${STRAY.higher.toFixed(1)} * length(eye.xy)));
  float angle = length(vec3(${STRAY.aside.toFixed(2)} * off.x, off.y, ${STRAY.soft.toFixed(4)}));
  return ${STRAY.much.toExponential(3)} * 2.0 * (${LUMENS.low.toFixed(1)} + high * ${LUMENS.more.toFixed(1)}) * pow(loss, ${STRAY.thicker.toFixed(2)}) * grows / angle
    * exp(-dot(off, off) / ${(STRAY.ends ** 2).toFixed(4)});
}
/** What a droplet throws towards the eye of light that has to turn by so many radians for that. Whoever looks into the lamps sees the halos instead. */
float droplet(float turn) {
  return smoothstep(${HALO_ENDS[0].toFixed(2)}, ${HALO_ENDS[1].toFixed(2)}, turn) * (${(-HALO.ahead * HALO.power).toFixed(5)} * pow(turn + ${HALO.soft.toFixed(5)}, ${(HALO.power - 1).toFixed(1)})
    + ${(HALO.wide * HALO.falls).toFixed(2)} * exp(-${HALO.falls.toFixed(1)} * turn) + ${BACK.toFixed(4)} * smoothstep(${TURNS_BACK[0].toFixed(1)}, ${TURNS_BACK[1].toFixed(1)}, turn));
}
/** The other way round than sinh: even steps of this are small steps of x near 0, and grow with the distance from there. */
float evenly(float x) { return sign(x) * log(abs(x) + sqrt(x * x + 1.0)); }
/** Light of one lamp that gets to the eye along a line of sight, for a lamp of one candela. Eye and direction in its axes: right, up, ahead. \`along\` 1 sees the wall, 0 the cones. */
float throughBeam(vec3 eye, vec3 way, float far, float loss, float high, float along) {
  // the part of the line that lies in front of the lamp
  way.z = abs(way.z) < 1e-4 ? 1e-4 : way.z;
  float near = ${NEAR.eye.toFixed(2)}, plane = (${NEAR.lamp.toFixed(1)} - eye.z) / way.z;
  if (way.z > 0.0) near = max(near, plane);
  else far = min(far, plane);
  if (far <= near) return 0.0;
  // to the lamp that is a straight line across the picture of its beam: it begins at \`start\`, and x of \`across\` further on it is \`ahead\` metres in front of the lamp
  float z = eye.z + way.z * near;
  vec2 start = (eye.xy + way.xy * near) / z, across = way.xy * eye.z - eye.xy * way.z;
  across += step(abs(across), vec2(1e-4)) * 2e-4;
  vec2 edges = vec2(${EDGE.aside.toFixed(6)}, ${EDGE.up.toFixed(6)}), one = (-edges - start) / across, other = (edges - start) / across;
  vec2 enters = min(one, other), leaves = max(one, other);
  float first = max(0.0, max(enters.x, enters.y)), last = min((far - near) / (z * (eye.z + way.z * far)), min(leaves.x, leaves.y));
  if (last <= first) return 0.0;
  vec2 squeeze = vec2(1.0, ${FLAT.toFixed(1)}), from = start * squeeze, to = across * squeeze;
  float middle = -dot(from, to) / dot(to, to), wide = length(vec3(from + to * middle, ${MIDDLE.toFixed(3)})) / length(to);
  float begin = evenly((first - middle) / wide), pace = (evenly((last - middle) / wide) - begin) / float(LOOKS);
  float grows = exp(begin + 0.5 * pace), more = exp(pace), sum = 0.0;
  for (int k = 0; k < LOOKS; k++) {
    float x = middle + 0.5 * wide * (grows - 1.0 / grows), ahead = z / (1.0 - way.z * x * z);
    vec2 slope = start + across * x;
    float square = 1.0 + dot(slope, slope), r = ahead * sqrt(square);
    float light = headlight(slope, high) / square * exp(-loss * (near + x * z * ahead + r)) * (grows + 1.0 / grows);
    if (along < 1.0) light *= mix(droplet(acos(clamp(-(dot(slope, way.xy) + way.z) * ahead / r, -1.0, 1.0))), ${BACK.toFixed(4)}, along);
    else light *= ${BACK.toFixed(4)};
    sum += light;
    grows *= more;
  }
  return 0.5 * wide * pace * loss * sum;
}
vec3 ownFog(vec3 at, vec3 dir, float far, float loss) {
  if (lampCounts.x < 1.0) return vec3(0.0);
  vec4 middle = lampValues[0], aside = lampValues[1], ahead = lampValues[2], colour = lampValues[${ROWS - 1}];
  vec3 up = cross(aside.xyz, ahead.xyz), from = at - middle.xyz, apart = vec3(abs(aside.w), 0.0, 0.0);
  vec3 eye = vec3(dot(from, aside.xyz), dot(from, up), dot(from, ahead.xyz)); // in the axes of the lamps: right, up, ahead
  vec3 way = vec3(dot(dir, aside.xyz), dot(dir, up), dot(dir, ahead.xyz));
  float along = smoothstep(${ALONG[0].toFixed(2)}, ${ALONG[1].toFixed(2)}, way.z);
  float light = throughBeam(eye - apart, way, far, loss, ahead.w, along) + throughBeam(eye + apart, way, far, loss, ahead.w, along);
  if (along > 0.0) light += along * strayGlow(eye, way, max(0.0, far - max(${NEAR.lamp.toFixed(1)}, (${NEAR.lamp.toFixed(1)} - eye.z) / way.z)), loss, ahead.w);
  return colour.rgb * (middle.w * light);
}
float fogHalo(float far, float across, float along, float reaches, float loss) {
  float d = max(across, 1e-4) + ${HALO.soft.toFixed(5)}, h = max(reaches, 1e-4), a = length(vec3(d, along, 0.577 * h));
  float line = ${LINE.much.toFixed(4)} * (atan(${LINE.pace.toFixed(4)} * (along + h) / d) - atan(${LINE.pace.toFixed(4)} * (along - h) / d)) / (2.0 * h);
  return loss * exp(-loss * far) / far * (${HALO.ahead.toFixed(5)} * pow(d, ${HALO.power.toFixed(1)}) * line + ${HALO.wide.toFixed(2)} * exp(-${HALO.falls.toFixed(1)} * a) / sin(a));
}
#endif`;
