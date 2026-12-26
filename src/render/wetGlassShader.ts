/**
 * What one sees through wet windows from inside (GLSL). A drop is a small lens: it shows the whole world outside, upside down, with the bright sky at its lower
 * edge and the dark road at the top. So it takes its colour from a small picture of what is outside, at a place far off its own. Between the drops there is a
 * film, which bends the view a little and blurs it.
 */
import { DICE_GLSL } from '../core/dice';
import { FINITE_GLSL } from '../core/finite';
import { SMOOTH_LOOK_GLSL } from '../world/atmosphere/smoothLook';
import { DROP_GLSL, SHEET } from './dropTexture';
import { HELD_BACK_GLSL } from './heldBack';

/**
 * How far off its own place a drop looks, as shares of the width and height of the page: half way to its edge, and at the edge so many times further. There it
 * is nearly a fisheye.
 */
const BENDS = [0.2, 0.3] as const;
const EDGEWARDS = 1.7;
/** The finer the picture that it takes its colours from, the more it flickers: a drop shows half a page on a few pixels. */
const LEVEL = { drop: 1.2, edge: 1.3, film: 0.4, thick: 2.6 };
/** Lamps and reflectors are held back in that picture: nothing in it is brighter than this, in light units of the game. Otherwise every drop would show some. */
const BRIGHTEST = 40;
/** Between these shares of coverage a drop has its edge. */
const EDGE = [0.36, 0.6] as const;

export const WET_GLASS_VERTEX = /* glsl */ `
attribute vec3 aPane; // place on its pane, metres to the left and up, and which it is: 0 for the windshield, 1 for the others
varying vec3 vPane;
void main() {
  vPane = aPane;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const WET_GLASS_FRAGMENT = /* glsl */ `
${FINITE_GLSL}
${DROP_GLSL}
${SMOOTH_LOOK_GLSL}
uniform sampler2D scenery;   // the picture so far
uniform highp sampler2D depths; // and how far away everything in it is
uniform sampler2D outside;   // a small one with only what is outside of the cabin, and smaller copies of it
uniform sampler2D water;     // on the windshield: WindshieldWater.ts
uniform sampler2D sheet;     // small drops: dropTexture.ts
uniform vec2 pixel;          // 1 / size of the page
uniform vec4 onto;           // from metres on the windshield to its picture
uniform vec2 wetness;        // how wet the windshield and the other windows are, 0 to 1
uniform vec2 runs;           // the way in which drops run on the other windows, to the back and up
uniform float ran;           // and how far they have come, metres
uniform vec3 light;          // of the sky
uniform vec2 cabin;          // depth of what is as far away as the far end of the cabin; 1 if larger depths are nearer, -1 if smaller ones are
varying vec3 vPane;

/** What is outside in a direction, however little of the page shows it. */
vec3 outdoors(vec2 at, float level) {
  vec4 found = textureLod(outside, clamp(at, 0.01, 0.99), level);
  if (found.a < 0.25) found += textureLod(outside, clamp(at, 0.05, 0.95), level + 2.5) * 0.5;
  return found.a > 0.02 ? found.rgb / found.a : light;
}

/** One of the smaller copies of it, without any edges between its pixels. Each of them covers many of the page, and around a lamp one would see them as boxes. */
vec4 smoothCopy(vec2 at, float level) {
  vec2 low;
  vec4 p = smoothPlaces(at, vec2(textureSize(outside, int(level))), low);
  return smoothMix(textureLod(outside, p.xy, level), textureLod(outside, p.zy, level), textureLod(outside, p.xw, level), textureLod(outside, p.zw, level), low);
}
/** The same as \`outdoors\` for a film of water, which blurs the view but does not bend it. */
vec3 blurred(vec2 at, float level) {
  vec4 found = mix(smoothCopy(at, floor(level)), smoothCopy(at, floor(level) + 1.0), fract(level));
  return found.a > 0.25 ? found.rgb / found.a : outdoors(at, level);
}

/**
 * Small drops that stand on the glass, so many of all there are: slope and cover. \`at\` is the place in metres, \`x\` and \`y\` are the ways to the next pixel, and \`repeats\` is how many
 * sheets there are in a metre.
 */
vec3 standing(vec2 at, vec2 x, vec2 y, float repeats, float many) {
  vec4 drop = textureGrad(sheet, at * repeats, x * repeats, y * repeats);
  return vec3(drop.rg * 2.0 - 1.0, drop.a * dropThere(drop.b, many));
}

${DICE_GLSL}

/** Drops that run over a window beside or behind the driver, each in a lane of its own with a trail behind it. */
vec3 running(vec2 at) {
  vec2 along = runs, aside = vec2(-along.y, along.x);
  vec2 p = vec2(dot(at, aside), dot(at, along));
  vec3 sum = vec3(0.0);
  for (int k = 0; k < 2; k++) {
    float wide = k == 0 ? 0.034 : 0.019;
    float lane = floor(p.x / wide) + 40.0 * float(k);
    float own = dice(int(lane)).x;
    float x = fract(p.x / wide) - 0.5 + 0.22 * sin(p.y * 31.0 + own * 60.0) + 0.1 * sin(p.y * 83.0 + own * 17.0);
    float far = 0.5 + 0.7 * own; // metres from one drop to the next in this lane
    float y = fract((p.y - ran * (0.6 + 0.9 * own)) / far + own * 7.0) * far; // metres behind the drop that comes next
    y = far - y;
    if (own > 0.8) continue;
    vec2 d = vec2(x * wide, y - 0.006) / vec2(0.0034, 0.0052);
    float head = clamp((1.0 - length(d)) * 2.4 + 0.5, 0.0, 1.0);
    float trail = (1.0 - smoothstep(0.0, 0.5, abs(x) * wide / 0.0021)) * smoothstep(0.0, 0.01, y) * (1.0 - smoothstep(0.02, 0.17, y)) * 0.6;
    vec2 slope = head > 0.0 ? clamp(d, -1.0, 1.0) : vec2(clamp(x * wide / 0.0021, -1.0, 1.0) * 0.6, 0.0);
    float cover = max(head, trail);
    if (cover > sum.z) sum = vec3(aside * slope.x + along * slope.y, cover);
  }
  return sum;
}

void main() {
  vec2 page = gl_FragCoord.xy * pixel;
  vec2 x = dFdx(vPane.xy), y = dFdy(vPane.xy); // to the next pixel: in the branches below no card would know
  vec3 drop;   // slope to the left and up, and cover
  float film;
  if (vPane.z < 0.5) {
    vec4 found = textureLod(water, vPane.xy * onto.xy + onto.zw, 0.0);
    drop = vec3(found.a > 0.02 ? found.rg / found.a : vec2(0.0), found.a);
    film = min(found.b, 1.0);
    if (drop.z < ${EDGE[1].toFixed(2)}) {
      vec3 small = standing(vPane.xy, x, y, ${(1 / SHEET).toFixed(4)}, film * 0.75 * wetness.x);
      if (small.z > drop.z) drop = small;
    }
  } else {
    drop = standing(vPane.xy, x, y, ${(0.75 / SHEET).toFixed(4)}, 0.55 * wetness.y);
    vec3 other = standing(vPane.yx + 0.21, x.yx, y.yx, ${(0.42 / SHEET).toFixed(4)}, 0.4 * wetness.y); // the same sheet turned, larger and somewhere else
    if (other.z > drop.z) drop = other;
    vec3 run = running(vPane.xy);
    run.z *= wetness.y;
    if (run.z > drop.z) drop = run;
    film = 0.22 * wetness.y;
  }
  float is = smoothstep(${EDGE[0].toFixed(2)}, ${EDGE[1].toFixed(2)}, drop.z);
  vec2 way = vec2(-drop.x, drop.y); // on the page, which has the left at 0

  float wiper = step(0.0, (textureLod(depths, page, 0.0).r - cabin.x) * cabin.y); // it lies on the glass, and no water is in front of it
  film *= 1.0 - wiper;
  is *= 1.0 - wiper;
  // where the glass is dry the page stays as it is: painted once more, it would lose the smooth edges that the card has given it
  if (film <= 0.004 && is <= 0.0) discard;
  vec3 seen = finite(textureLod(scenery, page, 0.0).rgb);
  if (film > 0.004) seen = mix(seen, blurred(page, ${LEVEL.film.toFixed(1)} + ${LEVEL.thick.toFixed(1)} * film), min(0.92, 1.7 * film));
  if (is > 0.0) {
    float steep = dot(drop.xy, drop.xy);
    vec2 bend = way * vec2(${BENDS[0].toFixed(2)}, ${BENDS[1].toFixed(2)}) * (1.0 + ${EDGEWARDS.toFixed(1)} * steep);
    vec3 lens = outdoors(page - bend, ${LEVEL.drop.toFixed(1)} + ${LEVEL.edge.toFixed(1)} * steep);
    lens *= mix(1.04, 0.52, smoothstep(0.45, 1.0, steep)); // the rim throws the light aside
    vec2 shine = drop.xy - vec2(0.30, 0.50);
    lens += light * 0.55 * (1.0 - smoothstep(0.0, 0.075, dot(shine, shine)));
    seen = mix(seen, lens, is);
  }
  gl_FragColor = vec4(seen, 1.0);
}`;

/** The picture made small, with only what is further away than the cabin. */
export const OUTSIDE_FRAGMENT = /* glsl */ `
${HELD_BACK_GLSL}
uniform sampler2D scenery;
uniform highp sampler2D depths;
uniform vec2 pixel;
uniform vec2 cabin;     // depth of what is as far away as the far end of the cabin; 1 if larger depths are nearer, -1 if smaller ones are
void main() {
  vec4 sum = vec4(0.0);
  for (int k = 0; k < 4; k++) {
    vec2 at = vUv + (vec2(k & 1, k >> 1) * 2.0 - 1.0) * pixel;
    float there = step((textureLod(depths, at, 0.0).r - cabin.x) * cabin.y, 0.0);
    sum += vec4(heldBack(textureLod(scenery, at, 0.0).rgb, ${BRIGHTEST.toFixed(1)}), 1.0) * there;
  }
  gl_FragColor = sum * 0.25;
}`;
