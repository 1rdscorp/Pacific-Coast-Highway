/**
 * Shader code that knows where clouds are and what they look like. There are three kinds. Low ones stand over the hills on a fair day: heaps with a flat foot, which are followed
 * through step by step. High ones are thin veils of ice, flat for all purposes, and still in the sun when the land lies in the dark: they give a sunset its colours. And in rain a
 * closed deck hangs low over everything.
 *
 * All of them are fixed to the map and drift with the wind. Places are map positions in metres.
 */
import { NOISE_SIZE } from './cloudNoise';
import { CLOUD_HEIGHTS } from './skyModel';

/** Low clouds: how large their groups, the clouds, their ragged edges and the shreds on these are before the pattern repeats, metres. */
const SIZES = { groups: 17_000, clouds: 4300, edges: 900, shreds: 300 };
/**
 * A cloud is widest at its foot. There it gets so much more cover, 0 to 1, and from there to the top of the layer it loses so much. Otherwise small ones, where the cover comes to nothing within a few
 * hundred metres, have straight sides like marshmallows.
 */
const DOMED = { foot: 0.08, loses: 0.25 };
/** Out at sea there are so many times fewer than over hills; averaged over two miles, hills begin and end to count at these heights, metres. */
const HILLS = { atSea: 0.35, from: 60, to: 420, blur: 5 };
/**
 * How much the edges are eaten away at most, and how much of that the lumps of finer noise spare them, which is about half of it on average; and how quickly a cloud gets thick from its edge
 * inwards. With less difference between lumps and gaps small clouds have the smooth outline of the coarse noise and look like eggs.
 */
const EDGE = { eaten: 1.22, spared: 2, steep: 2.6 };
/** The picture of the clouds is evened out where it is read. So noise that eats the edges may be finer than elsewhere: this share of its usual grain. */
const FINER = 0.4;
/**
 * Where there are few clouds only the highest peaks of the noise stand out, each of them by itself: small white eggs in the sky. So the cover of clouds comes to
 * nothing sooner than the noise, from `lone` down, and where it is less than `thin` a cloud is only as thick as it would be there.
 */
const FEW = { lone: 0.5, thin: 0.4 };
/**
 * Close overhead, from so many metres to so many, the noise of the clouds is too coarse: it has a number every 67 m, and the straight lines between them would show. There finer noise pushes
 * the shape about, by half of so many metres at most, and eats the edges into shreds. With `middle` there is as much of the clouds as further away.
 */
const CLOSE = { all: 2500, none: 6000, pushed: 110, eaten: 1.75, middle: 0.617, steep: 2.4 };
/** Between clouds a step is so many times longer than inside them. */
const LONG = 2.5;
/** The deck: height of its foot above the sea, metres, and the distance over which the mist of the rain leaves 37% of it. */
export const DECK = 620;
export const MISTY = 9000;

export const CLOUD_FIELD_GLSL = /* glsl */ `
uniform highp sampler3D cloudNoise;
uniform vec4 cloudLayer; // low clouds: foot and top (metres above the sea), share of the sky, light lost per metre where they are thickest
uniform vec4 cloudDrift; // how far the wind has carried the low clouds (xy) and the high ones (zw), metres
uniform vec2 cloudKinds; // share of the sky that has high clouds, and share that has a closed deck

/** Noise that repeats after so many metres. What is finer than \`grain\`, metres, is left out: it would only flicker. */
vec4 cloudShape(vec3 at, float size, float grain) { return textureLod(cloudNoise, at, log2(max(grain * ${NOISE_SIZE.toFixed(1)} / size, 1.0))); }

/** How much there is of a low cloud above a place, 0 to 1. */
float cloudCover(vec2 place) {
  vec4 groups = cloudShape(vec3((place - cloudDrift.xy) / ${SIZES.groups.toFixed(1)}, 0.37), ${SIZES.groups.toFixed(1)}, 0.0);
  float here = cloudLayer.z * mix(${HILLS.atSea.toFixed(2)}, 1.0, smoothstep(${HILLS.from.toFixed(1)}, ${HILLS.to.toFixed(1)}, hillHeight(place, ${HILLS.blur.toFixed(1)})));
  float cover = clamp((0.75 * groups.r + 0.35 * groups.b - 1.0 + here) * 2.4 - 0.08, 0.0, 1.0);
  return cover * smoothstep(0.0, ${FEW.lone.toFixed(2)}, cover);
}
/** Cover at a height, \`up\` as below. */
float cloudRoom(float up, float cover) { return cover + ${DOMED.foot.toFixed(2)} - ${DOMED.loses.toFixed(2)} * up; }
/** Flat at the foot, round at the top. \`up\` is the place between foot and top of the layer, 0 to 1. */
float cloudProfile(float up, float cover) { return smoothstep(0.0, 0.08, up) * (1.0 - smoothstep(0.3 + 0.45 * cover, 1.0, up)); }
/** Thickness at a point, 0 to 1. */
float cloudThick(vec3 at, float up, float grain, bool ragged) {
  float cover = cloudCover(at.xz);
  if (cover <= 0.0) return 0.0;
  float profile = cloudProfile(up, cover);
  vec3 place = at - vec3(cloudDrift.x, 0.0, cloudDrift.y);
  float thick = clamp((cloudShape(place / ${SIZES.clouds.toFixed(1)}, ${SIZES.clouds.toFixed(1)}, grain).r * profile - 1.0 + cloudRoom(up, cover)) / max(cover, ${FEW.thin.toFixed(2)}), 0.0, 1.0);
  if (ragged && thick > 0.0) {
    vec4 edges = cloudShape(place / ${SIZES.edges.toFixed(1)}, ${SIZES.edges.toFixed(1)}, ${FINER.toFixed(2)} * grain);
    thick -= max(${EDGE.eaten.toFixed(2)} - ${EDGE.spared.toFixed(2)} * mix(edges.b, edges.g, 0.6), 0.0) * (1.0 - thick);
  }
  return clamp(thick * ${EDGE.steep.toFixed(2)}, 0.0, 1.0);
}

/** Depth of the high clouds above a place: how much of the light they stop is 1 - exp(-depth). */
float highCloud(vec2 place, float grain) {
  vec2 at = mat2(0.82, -0.57, 0.57, 0.82) * (place - cloudDrift.zw); // the first number runs along the threads
  float bend = cloudShape(vec3(at / vec2(52000.0, 38000.0), 0.13), 45000.0, grain).a - 0.5;
  at.y += 9000.0 * bend;
  float where = cloudShape(vec3(at / 61000.0, 0.71), 61000.0, grain).a;
  float threads = cloudShape(vec3(at.x / 41000.0, at.y / 9000.0, 0.37), 12000.0, grain).a;
  float fine = cloudShape(vec3(at.x / 15000.0, at.y / 2600.0, 0.61), 3600.0, grain).a;
  float veil = smoothstep(0.62 - 0.3 * cloudKinds.x, 0.95 - 0.3 * cloudKinds.x, where);
  return cloudKinds.x * veil * (0.1 + 1.5 * smoothstep(0.42, 0.85, 0.62 * threads + 0.38 * fine));
}

/** Share of the light of the sun or the moon that clouds let through to a place at this height, for a picture with pixels of \`grain\` metres. */
float cloudShade(vec2 place, float height, vec3 towards, float grain) {
  vec2 way = towards.xz / max(towards.y, 0.03); // metres to the side for each metre up
  float middle = mix(cloudLayer.x, cloudLayer.y, 0.35);
  float low = cloudThick(vec3(place + way * (middle - height), middle).xzy, 0.35, grain, false) * (cloudLayer.y - cloudLayer.x) * cloudLayer.w;
  float high = highCloud(place + way * (${CLOUD_HEIGHTS.high.toFixed(1)} - height), grain);
  return exp(-low - 0.5 * high);
}`;

/** `cloudClose(place, up, grain)`: the same for a low cloud close overhead. */
export const CLOUD_CLOSE_GLSL = /* glsl */ `
float cloudClose(vec3 at, float up, float grain) {
  float cover = cloudCover(at.xz), profile = cloudProfile(up, cover);
  if (cover <= 0.0 || profile <= 0.02) return 0.0;
  grain *= ${FINER.toFixed(2)};
  vec3 place = at - vec3(cloudDrift.x, 0.0, cloudDrift.y);
  vec4 edges = cloudShape(place / ${SIZES.edges.toFixed(1)}, ${SIZES.edges.toFixed(1)}, grain);
  vec3 pushed = place + ${CLOSE.pushed.toFixed(1)} * (edges.gab - 0.5) * vec3(1.0, 0.6, 1.0);
  float thick = (cloudShape(pushed / ${SIZES.clouds.toFixed(1)}, ${SIZES.clouds.toFixed(1)}, grain).r * profile - 1.0 + cloudRoom(up, cover)) / max(cover, ${FEW.thin.toFixed(2)});
  if (thick < -0.35) return 0.0;
  vec4 shreds = cloudShape(place / ${SIZES.shreds.toFixed(1)}, ${SIZES.shreds.toFixed(1)}, grain);
  float lumps = 0.45 * mix(edges.b, edges.g, 0.6) + 0.275 * (shreds.r + shreds.g);
  return clamp(${CLOSE.steep.toFixed(1)} * (thick + ${CLOSE.eaten.toFixed(2)} * (lumps - ${CLOSE.middle.toFixed(3)})), 0.0, 1.0);
}`;

export const CLOUD_LIGHT_GLSL = /* glsl */ `
/** Share of light that is sent to the eye, c = cosine of the angle to the sun; g says how much of it goes straight on. */
float lobe(float c, float g) { float q = 1.0 + g * g - 2.0 * g * c; return 0.0795775 * (1.0 - g * g) / (q * sqrt(q)); }
const float EARTH = 6360000.0;
/** Metres along a direction to a height above the sea, round the earth. 0 for whoever is higher up already. */
float wayUp(vec3 dir, float height, float eye) {
  float up = max(height - eye, 0.0), b = EARTH * dir.y;
  return sqrt(b * b + 2.0 * EARTH * up + up * up) - b;
}`;

/**
 * Low clouds and the deck in one direction: sunlight that they send to the eye, as a share of that on a surface facing it; light of the sky, likewise; brightness of the deck
 * against its average; and the share of light that gets through. `fine` is for clouds close overhead.
 */
export const cloudShader = (steps: number, sunSteps: number, fine: boolean): string => /* glsl */ `
${CLOUD_FIELD_GLSL}
${fine ? CLOUD_CLOSE_GLSL : ''}
${CLOUD_LIGHT_GLSL}
uniform vec3 eye;     // map position
uniform vec3 towards; // to the sun or the moon

vec4 lowClouds(vec3 dir) {
  float pixel = 2.0 * length(fwidth(dir)); // radians, a little more than one
  float from = wayUp(dir, cloudLayer.x, eye.y), to = min(wayUp(dir, cloudLayer.y, eye.y), from + 9000.0);
  if (from > 70000.0 || cloudLayer.z <= 0.0) return vec4(0.0, 0.0, 0.0, 1.0);
  float deep = cloudLayer.y - cloudLayer.x;
  float each = clamp((to - from) / float(${Math.round(steps * 1.7)}), 25.0, 160.0); // steps inside clouds are short, and long between them
  float c = dot(dir, towards);
  float forward = lobe(c, 0.8), wide = lobe(c, -0.2);
  float direct = 0.0, shaded = 0.0, open = 1.0, way = 0.0, weight = 0.0;
  float t = from + each * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  bool between = true;
  for (int k = 0; k < ${steps} && t < to && open > 0.01; k++) {
    vec3 at = eye + dir * t;
    at.y += t * t / (2.0 * EARTH);
    float up = (at.y - cloudLayer.x) / deep;
    ${fine ? `float close = 1.0 - smoothstep(${CLOSE.all.toFixed(1)}, ${CLOSE.none.toFixed(1)}, t);
    float thick = close < 1.0 ? cloudThick(at, up, t * pixel, true) : 0.0;
    if (close > 0.0) thick = mix(thick, cloudClose(at, up, t * pixel), close);` : 'float thick = cloudThick(at, up, t * pixel, true);'}
    if (thick <= 0.001) {
      t += ${LONG.toFixed(1)} * each;
      between = true;
      continue;
    }
    if (between) { // back to where the cloud begins
      t -= ${(LONG - 1).toFixed(1)} * each;
      between = false;
      continue;
    }
    float loss = thick * cloudLayer.w, before = 0.0, far = 60.0, higher = up;
    vec3 there = at;
    for (int j = 0; j < ${sunSteps}; j++) {
      there += towards * far;
      higher += towards.y * far / deep;
      if (higher > 1.0 || higher < 0.0) break;
      before += cloudThick(there, higher, max(t * pixel, 0.3 * far), false) * cloudLayer.w * far;
      far *= 2.0;
    }
    // light that has bounced often, the cheap way (M. Wrenninge, 2013): the same twice more, through thinner cloud and from more sides
    float beam = exp(-before) * mix(wide, forward, 0.55) + 0.5 * exp(-0.35 * before) * mix(wide, 0.0796, 0.6) + 0.25 * exp(-0.1 * before) * 0.0796;
    float pass = exp(-loss * each), share = open * (1.0 - pass);
    direct += share * beam * (1.0 - 0.6 * exp(-120.0 * loss));
    shaded += share * (0.55 + 0.75 * up);
    way += share * t;
    weight += share;
    open *= pass;
    t += each;
  }
  float clear = weight > 0.0 ? exp(-way / weight / 45000.0) : 0.0; // far clouds melt into the sky behind them
  return vec4(direct * clear, shaded * clear, 0.0, mix(1.0, open, clear));
}

/** The deck is lit from above: thinner places are brighter. Shreds of cloud hang under it. */
vec2 deckAbove(vec3 dir) {
  float t = wayUp(dir, max(${DECK.toFixed(1)}, eye.y + 60.0), eye.y);
  float near = exp(-t / ${MISTY.toFixed(1)});
  float grain = t * length(fwidth(dir)) / max(dir.y, 0.05);
  vec2 place = eye.xz + dir.xz * t - cloudDrift.xy;
  float bend = cloudShape(vec3(place / 11000.0, 0.21), 11000.0, grain).a - 0.5;
  float broad = cloudShape(vec3((place + 1700.0 * bend) / 9000.0, 0.43), 9000.0, grain).a;
  float middle = cloudShape(vec3((place + 900.0 * bend) / vec2(3400.0, 2500.0), 0.67), 2800.0, grain).r;
  float small = cloudShape(vec3(place / 1300.0, 0.87), 1300.0, grain).b;
  float light = 1.0 + near * (2.2 * (broad - 0.5) + 1.3 * (middle - 0.55) + 0.5 * (small - 0.5));
  vec2 lower = eye.xz + dir.xz * t * 0.6 - 1.35 * cloudDrift.xy;
  float shreds = smoothstep(0.56, 0.8, cloudShape(vec3(lower / vec2(2900.0, 2100.0), 0.29), 2400.0, grain).r)
    * smoothstep(0.35, 0.6, cloudShape(vec3(lower / 7000.0, 0.53), 7000.0, grain).a);
  light *= 1.0 - 0.4 * near * shreds;
  float edge = mix(1.3, -0.35, cloudKinds.y); // a deck that comes grows from patches
  return vec2(max(light, 0.2), smoothstep(edge, edge + 0.3, 0.6 * broad + 0.4 * middle));
}

void main() {
  vec3 dir = skyDirection(vUv);
  vec4 clouds = lowClouds(dir);
  if (cloudKinds.y > 0.0) {
    vec2 deck = deckAbove(dir);
    clouds = vec4(clouds.rg, deck.x * deck.y * clouds.a, clouds.a * (1.0 - deck.y));
  }
  gl_FragColor = clouds;
}`;
