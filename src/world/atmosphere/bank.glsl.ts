/**
 * The bank of fog in the shaders of everything one sees. Its shape comes from two pictures of it from above (FogMap.ts): a fine one for the surroundings and a
 * coarse one for miles around. A line of sight is cut into a few pieces, short ones near the eye. Along each of them the top counts as a straight slope, and
 * what lies below it is added up exactly. So the result changes smoothly with every step of the eye, also when it goes through the top.
 *
 * The light in it: droplets throw sunlight on, mostly forwards. So fog is brighter towards the sun, brightest just under its top, and what comes from further
 * down has been thrown about so often that it comes from all sides alike.
 */
import { PIECES, PROFILE_GLSL, SOFT } from './FogBank';
import { LAYERS, OVERHEAD_GLSL, PERIOD } from './overhead';
import { SMOOTH_LOOK_GLSL } from './smoothLook';

/** The first of the rows of `hazeValues` that belong to the bank: see haze.ts. */
export const BANK_ROW = 10;
/** Between these distances the fine picture is read more smoothly than graphics cards do it by themselves, and nearer than that only so, metres. */
const CLOSE = [150, 300] as const;
/** The fine picture ends between these distances from the camera, metres, and the coarse one between the others. Behind that the bank is even. */
const FINE_ENDS = [2900, 3800] as const;
const COARSE_ENDS = [13_000, 15_500] as const;

/**
 * Small wisps, which are too fine for that picture: they end between these distances, metres, and pieces of a line of sight as long as this have as much of
 * thick ones as of thin ones in them. For a noise of 1 the top is so many metres higher than for 0, the fog so many times its thickness thicker, and its light
 * so many times its strength brighter.
 */
export const WISPS = { ends: [300, 800], even: [25, 110], top: 22, thick: 1.6, light: 1.1 } as const;

/** How the light is thrown about: shares for the sun that shines on the top, for the glow towards it, for the narrow glow around it; and for the sky. */
const SUN = { spread: 0.36, top: 0.22, ahead: 0.14, near: 0.012 };
const SKY = { spread: 0.55, top: 0.2 };
/**
 * With the sun behind, a white bow stands on the fog, 40 degrees from the shadow of one's own head, with a trace of red outside; and close around that shadow
 * the fog is brighter: the glory. The cosines of their angles to the sun for red, green and blue, how wide they are, and how bright.
 */
const BOW = { at: [-0.766, -0.777, -0.788], wide: 0.042, much: 0.09 };
const GLORY = { wide: 0.0014, much: 0.25 };

export const BANK_GLSL = /* glsl */ `
${OVERHEAD_GLSL}
#ifndef FOG_BANK
#define FOG_BANK
${PROFILE_GLSL}
${SMOOTH_LOOK_GLSL}
vec4 bankFine(vec2 at) { return textureLod(overhead[0], vec3(at, ${LAYERS.nearFog.toFixed(1)}), 0.0); }
/** Without edges between its pixels, which one would see from near by. */
vec4 bankSmooth(vec2 at) {
  vec2 low;
  vec4 p = smoothPlaces(at, vec2(textureSize(overhead[0], 0).xy), low);
  return smoothMix(bankFine(p.xy), bankFine(p.zy), bankFine(p.xw), bankFine(p.zw), low);
}

/**
 * The bank at a local position so many metres away, for a piece of a line of sight that is \`piece\` metres long: height of its top, how thick it is compared
 * with the usual, sunlight that its top catches there as a share of that on a surface facing the sun, and the same without the relief of the top.
 */
vec4 bankAt(vec2 place, float away, float piece) {
  vec2 at = place + overheadFrame.xy;
  float coarse = smoothstep(${FINE_ENDS[0].toFixed(1)}, ${FINE_ENDS[1].toFixed(1)}, away);
  vec4 here = vec4(0.0);
  float rough = smoothstep(${CLOSE[0].toFixed(1)}, ${CLOSE[1].toFixed(1)}, away);
  if (coarse < 1.0 && rough > 0.0) here = bankFine(at / ${PERIOD.near.toFixed(1)});
  if (rough < 1.0) {
    here = mix(bankSmooth(at / ${PERIOD.near.toFixed(1)}), here, rough);
    vec4 wisps = hazeValues[${BANK_ROW + 3}];
    wisps.z *= (1.0 - smoothstep(${WISPS.ends[0].toFixed(1)}, ${WISPS.ends[1].toFixed(1)}, away)) * (1.0 - smoothstep(${WISPS.even[0].toFixed(1)}, ${WISPS.even[1].toFixed(1)}, piece));
    if (wisps.z > 0.0) {
      vec2 off = (textureLod(overhead[0], vec3((at - wisps.xy) / ${PERIOD.wisps.toFixed(1)}, ${LAYERS.wisps.toFixed(1)}), 0.0).rg - 0.5) * wisps.z;
      here *= vec4(1.0, max(0.1, 1.0 + ${WISPS.thick.toFixed(2)} * off.g), 1.0 + ${WISPS.light.toFixed(2)} * off.r, 1.0);
      here.r += ${WISPS.top.toFixed(1)} * off.r;
    }
    return here;
  }
  if (coarse > 0.0) {
    vec4 far = textureLod(overhead[0], vec3(at / ${PERIOD.far.toFixed(1)}, ${LAYERS.farFog.toFixed(1)}), 0.0);
    vec4 even = vec4(hazeValues[${BANK_ROW + 2}].w, 1.0, hazeValues[${BANK_ROW + 1}].ww);
    here = mix(here, mix(far, even, smoothstep(${COARSE_ENDS[0].toFixed(1)}, ${COARSE_ENDS[1].toFixed(1)}, away)), coarse);
  }
  return here;
}

/** Share of the light straight from the sun or the moon that the bank lets through to a local position. */
float bankLets(vec3 place) {
  vec4 now = hazeValues[${BANK_ROW}];
  if (now.x <= 0.0 || place.y > now.y) return 1.0;
  vec4 here = bankAt(place.xz, distance(place.xz, cameraPosition.xz), 0.0);
  float left = exp(-now.x * here.g * ${SOFT.toFixed(1)} * bankSum((here.r - place.y) / ${SOFT.toFixed(1)} + 0.5) / max(hazeValues[${BANK_ROW + 1}].w, 0.06));
  return left * smoothstep(0.01, 0.06, left); // the last of it would only cost shadow pictures
}

/** Share of light thrown towards the eye, c = cosine of the angle to the sun; g says how much of it goes straight on. 1 on average. */
float bankLobe(float c, float g) { float q = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) / (q * sqrt(q)); }

/** Light that a piece of fog sends to the eye: \`here\` from bankAt, \`deep\` is the fog above it as an optical depth. */
vec3 bankLight(vec4 here, float deep, float c) {
  vec4 sun = hazeValues[${BANK_ROW + 1}];
  float fresh = exp(-0.7 * deep);
  float caught = mix(sun.w * here.a, here.b, fresh);
  float slanting = exp(-deep / max(sun.w, 0.15));
  float beams = caught * (${SUN.spread.toFixed(3)} + ${SUN.top.toFixed(3)} * fresh)
    + here.a * (${SUN.ahead.toFixed(3)} * bankLobe(c, 0.5) * mix(sun.w, 1.0, 0.3) * exp(-0.35 * deep) + ${SUN.near.toFixed(3)} * bankLobe(c, 0.9) * slanting);
  if (c < -0.6) {
    vec3 off = (c - vec3(${BOW.at.map((v) => v.toFixed(3)).join(', ')})) / ${BOW.wide.toFixed(3)};
    vec3 bow = ${BOW.much.toFixed(3)} * exp(-off * off) + ${GLORY.much.toFixed(3)} * exp(-(1.0 + c) / ${GLORY.wide.toFixed(4)});
    sun.rgb *= 1.0 + here.a * slanting * bow / max(beams, 0.05);
  }
  return sun.rgb * beams + hazeValues[${BANK_ROW + 2}].rgb * (${SKY.spread.toFixed(3)} + ${SKY.top.toFixed(3)} * fresh);
}

/**
 * The bank along a line of sight that leaves \`eye\` in the direction \`look\` (one unit long) and is \`far\` metres long: light of the fog on it, and the
 * share of what lies behind that gets through. \`front\` is how far away the fog is that one sees.
 */
vec4 fogBank(vec3 eye, vec3 look, float far, out float front) {
  vec4 now = hazeValues[${BANK_ROW}];
  front = 0.0;
  if (now.x <= 0.0) return vec4(0.0, 0.0, 0.0, 1.0);
  // the part of the way below the highest place of the top
  float from = 0.0, to = far;
  if (eye.y > now.y) {
    if (look.y >= 0.0) return vec4(0.0, 0.0, 0.0, 1.0);
    from = (now.y - eye.y) / look.y;
  } else if (look.y > 0.0) to = min(to, (now.y - eye.y) / look.y);
  if (to <= from) return vec4(0.0, 0.0, 0.0, 1.0);
  // on the way down to the lowest place of the top, or up to the highest one, one skims through it
  float skims = min((look.y < 0.0 ? eye.y + look.y * from - now.z : now.y - eye.y) / max(abs(look.y), 1e-4), hazeValues[${BANK_ROW + 3}].w);
  float each = (${PIECES.deep.toFixed(1)} / now.x + max(skims, 0.0)) * ${(PIECES.longer - 1).toFixed(3)} / (pow(${PIECES.longer.toFixed(3)}, now.w) - 1.0);
  float c = dot(look, hazeValues[1].xyz);
  vec3 light = vec3(0.0);
  float open = 1.0, a = from, level = length(look.xz);
  int pieces = int(now.w);
  vec4 start = bankAt(eye.xz + look.xz * from, from * level, each);
  for (int k = 0; k <= pieces; k++) {
    float b = k < pieces ? min(a + each, to) : to;
    if (b - a < 0.01) break;
    float end = k < pieces ? b : min(b, a + ${PIECES.last.toFixed(1)}), middle = 0.5 * (a + end);
    vec4 stop = bankAt(eye.xz + look.xz * end, end * level, b - a), here = 0.5 * (start + stop);
    float ua = (start.r - eye.y - look.y * a) / ${SOFT.toFixed(1)} + 0.5, ub = (stop.r - eye.y - look.y * b) / ${SOFT.toFixed(1)} + 0.5;
    float um = 0.5 * (ua + ub);
    float thick = abs(ub - ua) > 0.05 ? (bankSum(ub) - bankSum(ua)) / (ub - ua) : bankProfile(um);
    float pass = exp(-now.x * here.g * thick * (b - a));
    float share = open * (1.0 - pass);
    light += share * bankLight(here, now.x * here.g * ${SOFT.toFixed(1)} * bankSum(um), c);
    front += share * middle;
    open *= pass;
    if (open < 0.0005) break;
    a = b;
    start = stop;
    each *= ${PIECES.longer.toFixed(3)};
  }
  front /= max(1.0 - open, 1e-4);
  return vec4(light, open);
}
#endif`;
