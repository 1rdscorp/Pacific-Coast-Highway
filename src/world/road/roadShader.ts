/**
 * The road surface as a shader program (GLSL): asphalt, bridge concrete, gravel and paint.
 * RoadMaterial.ts plugs it into three.js's standard material; the numbers come from roadLook.ts.
 *
 * Everything is worked out from two coordinates: d, metres right of the centre line, and s, metres
 * along the road. Lines are drawn by measuring how much of each pixel they cover, so they stay crisp
 * up close and fade evenly, without flicker, far away.
 */
import { f, rgb } from './glsl';
import { LOOK } from './roadLook';
import { ROAD_WEAR } from './wearShader';

const { paint, asphalt, tar, gravel, concrete, verge } = LOOK;

export const ROAD_VERTEX_HEAD = /* glsl */ `
attribute vec4 aRoad;
attribute vec4 aFlags;
attribute vec3 aAlong;
varying vec4 vRoad;
varying vec4 vFlags;
varying vec2 vAlong;
flat varying float vStart;
uniform vec3 uFarLift;  // distance where it starts, 1 / the distance over which it grows, metres at full height`;

export const ROAD_VERTEX = /* glsl */ `
vRoad = aRoad;
vFlags = aFlags;
vAlong = aAlong.xy;
vStart = aAlong.z;
// the coarsest terrain knows nothing of the road and would bury it; at this distance the lift is about a pixel
float away = distance((modelMatrix * vec4(transformed, 1.0)).xyz, cameraPosition);
transformed.y += uFarLift.z * clamp((away - uFarLift.x) * uFarLift.y, 0.0, 1.0);`;

const SHARED = /* glsl */ `
uniform sampler2D uNoise, uAsphalt, uAsphaltN, uGravel, uGravelN, uConcrete, uConcreteN;
varying vec4 vRoad;           // d, s from the start of this piece, distance to asphalt edge, to gravel edge
varying vec4 vFlags;          // on a deck, paved pullout, metres past the gravel, metres onto a deck
varying vec2 vAlong;          // direction of travel, map x and z
flat varying float vStart;    // s at the start of this piece

struct Layer { vec3 colour; float rough; vec2 bump; float grain; };  // grain: brightness of the texture, 1 on average

// Worked out once per pixel by roadSetup() and used by everything below.
vec2 at;                      // d, s on this piece
vec2 stepX, stepY;            // how 'at' changes to the next pixel right and up
vec2 pixel;                   // size of this pixel on the road, across and along
float side;                   // distance from the centre line
float route;                  // metres from the start of the route
vec4 broad, mid, fine;        // noise in blotches of about 60 m, 8 m and 1 m
vec4 age;                     // four random numbers for this stretch of resurfacing
float newJoint;               // distance to where the next stretch begins

// Texture lookups that also work inside if-blocks. Each repeat is shifted across the road a little, so the
// eye finds no pattern running along it: over 128 m the shift adds up to whole tiles, which hides the joints.
// TURNED lays the texture the other way round.
vec2 slant(vec2 v, float shift) { return vec2(v.x + shift * v.y, v.y); }
#define SHIFT(size) (9.0 * (size) / 128.0)
#define TILE(map, size) textureGrad(map, slant(at, SHIFT(size)) / (size), slant(stepX, SHIFT(size)) / (size), slant(stepY, SHIFT(size)) / (size))
#define TURNED(map, size) textureGrad(map, slant(at, -SHIFT(size)).yx / (size), slant(stepX, -SHIFT(size)).yx / (size), slant(stepY, -SHIFT(size)).yx / (size))

// Four repeatable random numbers from 0 to 1 for a whole number n. Whole-number arithmetic gives the same
// result on every graphics card. The mixing steps are those that end the public-domain MurmurHash3.
vec4 random4(float n) {
  uvec4 h = uint(int(n) + 4096) * uvec4(0x9e3779b1u, 0x7ed55d17u, 0xb5297a4du, 0x1b56c4e9u) + uvec4(1u, 2u, 3u, 4u);
  h = (h ^ (h >> 16)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return vec4((h ^ (h >> 16)) >> 8) / 16777216.0;
}

// Share of the pixel covered by a stripe 'width' wide whose middle is 'x' away.
float stripe(float x, float width, float px) {
  return clamp(min(x + 0.5 * px, 0.5 * width) - max(x - 0.5 * px, -0.5 * width), 0.0, px) / px;
}

void roadSetup() {
  at = vRoad.xy;
  stepX = dFdx(at);
  stepY = dFdy(at);
  pixel = max(vec2(length(vec2(stepX.x, stepY.x)), length(vec2(stepX.y, stepY.y))), 1e-5);
  side = abs(at.x);
  route = vStart + at.y;
  broad = texture2D(uNoise, vec2(route, 3.0 * at.x) / 260.0);
  mid = texture2D(uNoise, vec2(route, 2.5 * at.x + 0.41 * route) / 37.0);
  fine = texture2D(uNoise, vec2(at.x + 0.37 * route, route) / 12.8);
  float stretch = floor(route / 512.0);
  newJoint = route - (stretch + 0.2 + 0.6 * random4(stretch).x) * 512.0;
  age = random4(stretch + step(0.0, newJoint) + 40.0);
}

// How strongly tyres have marked the surface here: x = wheel paths, y = the oily strip between them.
vec2 traffic() {
  float wander = 0.25 * (broad.g - 0.5);
  float wheel = exp(-pow2((abs(side - ${f(asphalt.lane)}) - ${f(asphalt.wheel)} + wander) / 0.3)) * (0.6 + 0.8 * mid.r);
  float oil = exp(-pow2((side - ${f(asphalt.lane)} + 0.5 * wander) / 0.22)) * mid.g;
  return vec2(wheel, oil);
}

// Metres the surface climbs per metre away from the road.
float rise() {
  vec3 n = (vec4(normalize(vNormal), 0.0) * viewMatrix).xyz; // back to map axes
  return -sign(at.x) * dot(n.xz, vec2(-vAlong.y, vAlong.x)) / max(n.y, 0.2);
}`;

const LAYERS = /* glsl */ `
Layer asphaltLayer() {
  Layer o;
  vec3 grain = TILE(uAsphalt, ${f(asphalt.tile)}).rgb;
  vec3 map = vec3(0.5, 0.5, ${f(asphalt.mapRough)});
  #ifndef ROAD_SIMPLE
    grain = mix(grain, TURNED(uAsphalt, ${f(128 / 37)}).rgb, smoothstep(0.3, 0.7, fine.r));
    map = TILE(uAsphaltN, ${f(asphalt.tile)}).rgb;
  #endif
  grain /= ${rgb(asphalt.mean)};
  o.grain = grain.g;
  vec2 worn = traffic();
  // a paved pullout is older asphalt that never gets resurfaced with the road
  float park = step(0.5, vFlags.y) * smoothstep(-0.02, 0.02, side - vRoad.z - 0.05 * (fine.b - 0.5));
  float tone = mix(mix(${f(asphalt.newest)}, ${f(asphalt.oldest)}, age.x), ${f(asphalt.pullout)}, park);
  tone *= 1.0 + 0.5 * (broad.r - 0.5) + 0.35 * (mid.g - 0.5) + 0.2 * (fine.r - 0.5);
  tone *= (1.0 - 0.2 * worn.x) * (1.0 - 0.3 * worn.y);
  tone *= 1.0 - 0.25 * park * smoothstep(0.72, 1.0, fine.b) * smoothstep(0.4, 0.7, mid.g); // oil from parked cars
  o.rough = ${f(asphalt.roughness)} + (map.b - ${f(asphalt.mapRough)}) - ${f(asphalt.polish)} * worn.x - 0.1 * worn.y;
  o.bump = (map.rg * 2.0 - 1.0) * ${f(asphalt.bump)} * (1.0 - 0.5 * worn.x);
  #ifndef ROAD_SIMPLE
    vec2 repair = repairs(0.28 * age.z);
    tone *= mix(1.0, mix(0.68, 0.9, age.y), repair.x);
    float sealed = max(tarLines(0.5 * age.x), repair.y * step(0.4, age.y));
    sealed = max(sealed, stripe(newJoint, 0.06, pixel.y));
    // the seam where the two lanes were laid side by side
    sealed = max(sealed, 0.7 * stripe(at.x - 0.17 - 0.05 * (fine.g - 0.5), 0.018, pixel.x) * smoothstep(0.35, 0.6, mid.b));
    if (vFlags.y > 0.5) {
      sealed = max(sealed, 0.8 * stripe(side - vRoad.z - 0.05 * (fine.b - 0.5), 0.03, pixel.x));
      sealed = max(sealed, park * crazing());
    }
    o.colour = mix(grain * tone * ${rgb(asphalt.tint)}, ${rgb(tar.colour)}, sealed);
    o.rough = mix(o.rough, ${f(tar.roughness)}, sealed);
    o.bump *= 1.0 - 0.8 * sealed;
  #else
    o.colour = grain * tone * ${rgb(asphalt.tint)};
  #endif
  return o;
}

Layer concreteLayer() {
  Layer o;
  vec3 map = vec3(0.5, 0.5, ${f(concrete.mapRough)});
  // turned, so the marks in the texture run along the deck like the tracks of the screed
  vec3 grain = TURNED(uConcrete, ${f(concrete.tile)}).rgb / ${rgb(concrete.mean)};
  #ifndef ROAD_SIMPLE
    map = TURNED(uConcreteN, ${f(concrete.tile)}).grb;
  #endif
  o.grain = grain.g;
  vec2 worn = traffic();
  float tone = 1.0 + 0.35 * (broad.r - 0.5) + 0.5 * (mid.g - 0.5) + 0.3 * (fine.r - 0.5);
  tone *= (1.0 - 0.14 * worn.x) * (1.0 - 0.28 * worn.y);
  float dirt = smoothstep(0.8, 0.0, vRoad.z - side) * (0.35 + 0.5 * mid.b); // collects against the kerbs
  o.colour = mix(mix(vec3(1.0), grain, 0.8) * tone * ${rgb(concrete.colour)}, ${rgb(gravel.colour)} * 0.7, dirt);
  float gap = stripe(mod(at.y + ${f(concrete.jointEvery / 2)}, ${f(concrete.jointEvery)}) - ${f(concrete.jointEvery / 2)}, 0.025, pixel.y);
  gap = max(gap, stripe(vFlags.w - 0.05, 0.1, pixel.y)); // expansion joint at the abutment
  o.colour = mix(o.colour, ${rgb(tar.colour)}, 0.85 * gap * smoothstep(3.0, 1.0, pixel.y));
  o.rough = ${f(concrete.roughness)} + (map.b - ${f(concrete.mapRough)}) - 0.08 * worn.x;
  o.bump = (map.rg * 2.0 - 1.0) * ${f(concrete.bump)};
  return o;
}

Layer gravelLayer(vec3 stones) {
  Layer o;
  vec3 map = vec3(0.5, 0.5, ${f(gravel.mapRough)});
  #ifndef ROAD_SIMPLE
    map = TILE(uGravelN, ${f(gravel.tile)}).rgb;
  #endif
  o.grain = stones.g;
  // tyres press two smooth tracks into the wider pullouts; they follow its outline
  float width = vRoad.w - vRoad.z;
  float fromTrack = side - vRoad.z - 0.32 * width + 0.7 * (broad.b - 0.5) + 0.3 * (mid.r - 0.5);
  float tracks = exp(-pow2((fromTrack + 0.8) / 0.28)) + exp(-pow2((fromTrack - 0.8) / 0.28));
  tracks *= smoothstep(1.8, 3.5, width) * (0.4 + 0.9 * mid.g);
  // light and dark patches, but none at the outer edge, where the terrain carries the gravel on
  float patchy = 0.45 * (broad.r - 0.5) + 0.5 * (mid.r - 0.5) + 0.3 * (fine.r - 0.5) + 0.12 * tracks;
  float tone = 1.0 + patchy * smoothstep(1.8, 0.0, vFlags.z);
  o.colour = mix(stones, vec3(1.0), 0.55 * tracks) * tone * ${rgb(gravel.colour)};
  o.rough = ${f(gravel.roughness)} + 0.3 * (map.b - ${f(gravel.mapRough)});
  o.bump = (map.rg * 2.0 - 1.0) * ${f(gravel.bump)} * (1.0 - 0.7 * tracks);
  return o;
}

// The double yellow line and the white edge lines, worn away in blotches and where the surface is rough.
void addPaint(inout Layer o) {
  float rub = 0.45 * fine.b + 0.3 * mid.b + 0.25 * fine.a;
  float worn = mix(${f(paint.wearLeast)}, ${f(paint.wearMost)}, age.w);
  float keep = 1.0 - worn * smoothstep(0.4, 0.6, rub);
  keep *= 1.0 - (0.35 + worn) * smoothstep(0.12, 0.45, abs(o.grain - 1.0));
  float across = abs(at.x + 0.02 * (mid.r - 0.5)); // the painting machine did not steer perfectly straight
  float yellow = stripe(across - ${f((paint.yellowGap + paint.yellowWidth) / 2)}, ${f(paint.yellowWidth)}, pixel.x);
  float white = stripe(across - ${f(paint.whiteAt)}, ${f(paint.whiteWidth)}, pixel.x);
  // a line thinner than a pixel would fade away faster than the eye expects
  float boost = pow(max(1.0, pixel.x / ${f(paint.yellowWidth)}), ${f(1 - paint.farStrength)});
  yellow = min(1.0, yellow * boost) * keep;
  white = min(1.0, white * boost) * keep;
  float black = stripe(at.x, ${f(paint.yellowGap)}, pixel.x) * keep;
  o.colour = mix(o.colour, ${rgb(paint.black)}, 0.8 * black);
  o.colour = mix(mix(o.colour, ${rgb(paint.white)}, white), ${rgb(paint.yellow)}, yellow);
  o.rough = mix(o.rough, ${f(paint.roughness)}, max(white, yellow));
  o.bump *= 1.0 - 0.4 * max(white, yellow);
}`;

const SURFACE = /* glsl */ `
Layer blend(Layer a, Layer b, float t) {
  return Layer(mix(a.colour, b.colour, t), mix(a.rough, b.rough, t), mix(a.bump, b.bump, t), mix(a.grain, b.grain, t));
}

// Returns the finished surface. 'cover' is how much of the pixel it fills: the outer verge breaks up.
// Most pixels are plain asphalt or plain gravel, so each part is only worked out where it shows.
Layer roadSurface(out float cover) {
  roadSetup();
  float outPixel = max(length(vec2(dFdx(vFlags.z), dFdy(vFlags.z))), 0.02);
  float deck = clamp(vFlags.w / pixel.y + 0.5, 0.0, 1.0) * step(vFlags.z, 0.001); // the verge is never deck
  // the asphalt breaks off along a ragged line; 'inside' is how far within that line we are
  float ragged = ${f(asphalt.ragged)} * ((mid.b - 0.5) + 1.2 * (fine.b - 0.5) + 0.35 * (fine.a - 0.5));
  float inside = mix(vRoad.z, vRoad.w, step(0.5, vFlags.y)) + ragged - side;
  float paved = 1.0;
  float dust = 0.0;
  cover = 1.0;
  Layer o = Layer(vec3(0.0), 1.0, vec2(0.0), 1.0);
  if (inside < 1.1 && deck < 1.0) {
    vec3 stones = TILE(uGravel, ${f(gravel.tile)}).rgb;
    #ifndef ROAD_SIMPLE
      stones = mix(stones, TURNED(uGravel, ${f(128 / 29)}).rgb, smoothstep(0.35, 0.65, fine.g));
    #endif
    stones /= ${rgb(gravel.mean)};
    float height = stones.g - 1.0; // bright stones stand proud, dark gaps lie low
    o = gravelLayer(stones);
    // stones and dust spill over the edge of the asphalt
    float spill = smoothstep(0.75, 0.0, inside) * (0.5 + 0.9 * mid.r);
    paved = clamp(0.5 + (inside - 0.05 * height) / max(pixel.x, 0.03), 0.0, 1.0);
    paved = max(deck, paved * (1.0 - smoothstep(0.0, 0.35, height - 1.5 + 1.9 * spill) * step(0.02, spill)));
    dust = 0.45 * smoothstep(1.1, 0.0, inside) * (0.3 + mid.g);
    // the verge thins out into the landscape along an irregular edge, but loose stone does not climb a bank
    float rim = ${f(verge.edge)} + ${f(verge.wander)} * ((mid.g - 0.5) + 0.9 * (fine.r - 0.5) + 0.5 * (fine.b - 0.5)) + 0.2 * height;
    float foot = ${f(verge.atBank)} + 0.25 * (fine.b - 0.5) + 0.08 * height;
    rim = mix(max(rim, ${f(verge.least)}), foot, smoothstep(${f(verge.bank[0])}, ${f(verge.bank[1])}, rise())); // the bank itself hides the trench
    cover = clamp(0.5 + (rim - vFlags.z) / outPixel, 0.0, 1.0);
  }
  if (paved > 0.0) {
    Layer hard = o;
    if (deck < 1.0) hard = asphaltLayer();
    if (deck > 0.0) hard = blend(hard, concreteLayer(), deck);
    hard.colour = mix(hard.colour, ${rgb(gravel.colour)} * 0.8, dust);
    addPaint(hard);
    o = blend(o, hard, paved);
  }
  return o;
}`;

export const ROAD_FRAGMENT_HEAD = [SHARED, ROAD_WEAR, LAYERS, SURFACE].join('\n');

/** Replaces three.js's colour lookup. Runs first, so the later parts can use `road`. */
export const ROAD_COLOUR = /* glsl */ `
float roadCover;
Layer road = roadSurface(roadCover);
diffuseColor = vec4(road.colour, roadCover);
#ifdef ALPHA_TO_COVERAGE
  if (roadCover < 0.02) discard;
#else
  if (roadCover < 0.5) discard;
#endif`;

export const ROAD_ROUGHNESS = /* glsl */ `
float roughnessFactor = clamp(road.rough, 0.3, 1.0);`;

/** Dry asphalt is porous: light gets lost between the stones instead of glancing off. */
export const ROAD_SHINE = /* glsl */ `#include <lights_physical_fragment>
material.specularColor *= ${f(LOOK.shine)};
material.specularColorBlended *= ${f(LOOK.shine)};
material.specularF90 *= ${f(LOOK.shine)};`;

/** Tilts the surface by the texture's bumps. The tangent frame follows the road. */
export const ROAD_NORMAL = /* glsl */ `
{
  vec3 right = normalize((viewMatrix * vec4(-vAlong.y, 0.0, vAlong.x, 0.0)).xyz);
  right = normalize(right - normal * dot(normal, right));
  vec3 ahead = cross(normal, right);
  normal = normalize(normal + right * road.bump.x + ahead * road.bump.y);
}`;
