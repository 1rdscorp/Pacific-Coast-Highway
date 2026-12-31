/**
 * The road surface as a shader program (GLSL): asphalt, bridge concrete, paint, and the ground beside them.
 * RoadMaterial.ts plugs it into three.js's standard material; the numbers come from roadLook.ts.
 *
 * Everything is worked out from two coordinates: d, metres right of the centre line, and s, metres
 * along the road. Lines are drawn by measuring how much of each pixel they cover, so they stay crisp
 * up close and fade evenly, without flicker, far away.
 */
import { DICE_GLSL } from '../../core/dice';
import { SKY_GLSL } from '../atmosphere/SkyMap';
import { LAND_TONE_GLSL } from '../terrain/landTone';
import { ASPHALT_GLSL } from './asphaltShader';
import { BESIDE_GLSL } from './besideShader';
import { f, rgb } from './glsl';
import { LOOK } from './roadLook';
import { WATER_GLSL } from './waterShader';

const { paint, asphalt, tar, gravel, track, concrete, verge, rain, rumble } = LOOK;

/** Metres that the picture of noise covers where it is laid on most broadly, and metres between two stretches that were resurfaced at different times. */
const [BROAD, STRETCH] = [260, 512];

const RANDOM_GLSL = /* glsl */ `
${DICE_GLSL}
// Four repeatable random numbers from 0 to 1 for a whole number n.
vec4 random4(float n) { return dice(int(n) + 4096); }
// Distance from the place where a new stretch of resurfacing begins, by metres from the start of the route, and the number of the stretch.
vec2 stretchAt(float route) {
  float n = floor(route / ${f(STRETCH)}), from = route - (n + 0.2 + 0.6 * random4(n).x) * ${f(STRETCH)};
  return vec2(from, n + step(0.0, from) + 40.0);
}`;

export const ROAD_VERTEX_HEAD = /* glsl */ `
attribute vec4 aRoad;
attribute vec4 aFlags;
attribute vec3 aAlong;
attribute vec4 aHard;
attribute vec3 aSoft;
attribute vec4 aLand;
varying vec4 vRoad;
varying vec4 vFlags;
varying vec2 vAlong;
varying vec4 vHard;
varying vec2 vSoft;
varying float vBare;
varying vec4 vLand;
varying vec2 vPlace;
flat varying float vStart;
uniform vec3 uFarLift;  // distance where it starts, 1 / the distance over which it grows, metres at full height
${LAND_TONE_GLSL}
#ifdef ROAD_SIMPLE
// What only changes over many metres is looked up at the corners, and not at every pixel.
${RANDOM_GLSL}
uniform sampler2D uNoise;
varying vec4 vBroad, vAge;
#endif`;

export const ROAD_VERTEX = /* glsl */ `
vRoad = aRoad;
vFlags = aFlags;
vAlong = aAlong.xy;
vStart = aAlong.z;
vHard = aHard;
vSoft = aSoft.xy;
vBare = aSoft.z;
vLand = vec4(landTone(pow(aLand.rgb, vec3(2.2))), aLand.a);
#ifdef ROAD_SIMPLE
  float route = aAlong.z + aRoad.y;
  vBroad = textureLod(uNoise, vec2(route, 3.0 * aRoad.x) / ${f(BROAD)}, 2.0);
  vAge = random4(stretchAt(route).y);
#endif
vec3 inScene = (modelMatrix * vec4(transformed, 1.0)).xyz;
vPlace = inScene.xz;
// the coarsest terrain knows nothing of the road and would bury it; at this distance the lift is about a pixel
transformed.y += uFarLift.z * clamp((distance(inScene, cameraPosition) - uFarLift.x) * uFarLift.y, 0.0, 1.0);`;

const MIRRORS = /* glsl */ `
uniform float uMirrored; // 1 where the pass that mirrors the world in the wet road comes after this one, 0 in the pictures of the mirrors
#ifdef ROAD_SIMPLE
${SKY_GLSL}
// The sky, and low above the horizon the land, in the light that falls on the road.
vec3 skyInRoad(vec3 normal, vec3 toEye, vec3 light) {
  vec3 dir = (vec4(reflect(-toEye, normal), 0.0) * viewMatrix).xyz;
  dir = normalize(vec3(dir.x, max(dir.y, 0.0) + 0.05, dir.z)); // the facets that one sees lean towards the eye
  return mix(land.rgb * light * RECIPROCAL_PI, skyColour(dir), smoothstep(0.03, 0.14, dir.y));
}
#endif`;

/** What the road and the picture of what is mirrored in it have in common. */
export const ROAD_SHARED = /* glsl */ `
uniform sampler2D uNoise, uAsphalt, uAsphaltN, uGravel, uConcrete, uConcreteN, uCracks;
uniform highp sampler2DArray uScanColor, uScanNormal;  // scans of the land, see terrain/ScanTextures.ts
uniform sampler2D uGrain;     // what the land has in their place on Low, see terrain/GrainTexture.ts
uniform float uDetail;        // 0 until they have arrived, then 1
uniform float uByway;         // 0 on the highway, 1 on a small paved road, 2 on a dirt road
uniform float uRush;          // metres that the eye moves over the road while a shutter would be open
varying vec4 vRoad;           // d, s from the start of this piece, distance to asphalt edge, to gravel edge
varying vec4 vFlags;          // on a deck, paved pullout, metres past the gravel, metres onto a deck
varying vec2 vAlong;          // direction of travel, map x and z
varying vec4 vHard;           // how much water gathers here, see map/puddles.ts
varying vec2 vSoft;
varying float vBare;          // 1 where the ground beside the asphalt is bare, see map/roadEdge.ts
varying vec4 vLand;           // colour of the land beside the road, and how green it is
varying vec2 vPlace;          // x and z in the scene
flat varying float vStart;    // s at the start of this piece
#ifdef ROAD_SIMPLE
  varying vec4 vBroad, vAge;
#endif

// high: height of the grains, 0 to 1; grain: brightness of the texture, 1 on average; shine: share of the mirror-like reflection that is left; broken: cracks and tar;
// porous: how much of it soaks up water
struct Layer { vec3 colour; float rough; vec2 bump; float high; float grain; float shine; float broken; float porous; };

// Worked out once per pixel by roadSetup() and used by everything below.
vec2 at;                      // d, s on this piece
vec2 stepX, stepY;            // how 'at' changes to the next pixel right and up
vec2 placeX, placeY;          // the same of 'vPlace'
vec2 pixel;                   // size of this pixel on the road, across and along
float side;                   // distance from the centre line
float route;                  // metres from the start of the route
vec4 broad, mid, fine;        // noise in blotches of about 60 m, 8 m and 1 m
vec4 age;                     // four random numbers for this stretch of resurfacing
vec4 land;                    // colour of the land beside the road, and how green it is
float newJoint;               // distance to where the next stretch begins

// Texture lookups that also work inside if-blocks. Each repeat is shifted across the road a little, so the
// eye finds no pattern running along it: over 128 m the shift adds up to whole tiles, which hides the joints.
// TURNED lays the texture the other way round.
vec2 slant(vec2 v, float shift) { return vec2(v.x + shift * v.y, v.y); }
#define SHIFT(size) (9.0 * (size) / 128.0)
#define TILE(map, size) textureGrad(map, slant(at, SHIFT(size)) / (size), slant(stepX, SHIFT(size)) / (size), slant(stepY, SHIFT(size)) / (size))
#define TURNED(map, size) textureGrad(map, slant(at, -SHIFT(size)).yx / (size), slant(stepX, -SHIFT(size)).yx / (size), slant(stepY, -SHIFT(size)).yx / (size))

${RANDOM_GLSL}

// Share of the pixel covered by a stripe 'width' wide whose middle is 'x' away.
float stripe(float x, float width, float px) {
  return clamp(min(x + 0.5 * px, 0.5 * width) - max(x - 0.5 * px, -0.5 * width), 0.0, px) / px;
}

// Where edges are smoothed, a triangle may cover some of a pixel but not its middle. What is worked out at its corners is taken from the middle all the same, and far away, where one looks
// along the road, that can be thousands of times as much: a white flash. So numbers from 0 to 1 are held there.
vec4 within(vec4 share) { return clamp(share, 0.0, 1.0); }

void roadSetup() {
  at = vRoad.xy;
  stepX = dFdx(at);
  stepY = dFdy(at);
  placeX = dFdx(vPlace);
  placeY = dFdy(vPlace);
  // on the move a pixel sees a longer piece of the road: stones close by run into streaks, as on a photo, and do not flicker
  vec2 rush = uRush * vec2(stepX.y, stepY.y) / (abs(stepX.y) + abs(stepY.y) + 1e-6);
  stepX.y += rush.x;
  stepY.y += rush.y;
  placeX += rush.x * vAlong;
  placeY += rush.y * vAlong;
  pixel = max(vec2(length(vec2(stepX.x, stepY.x)), length(vec2(stepX.y, stepY.y))), 1e-5);
  side = abs(at.x);
  route = vStart + at.y;
  land = within(vLand);
  #ifdef ROAD_SIMPLE
    broad = within(vBroad);
    age = within(vAge);
  #else
    broad = texture2D(uNoise, vec2(route, 3.0 * at.x) / ${f(BROAD)});
    vec2 stretch = stretchAt(route);
    newJoint = stretch.x;
    age = random4(stretch.y);
  #endif
  mid = texture2D(uNoise, vec2(route, 2.5 * at.x + 0.41 * route) / 37.0);
  fine = texture2D(uNoise, vec2(at.x + 0.37 * route, route) / 12.8);
}

// Long streaks that tyres draw, -0.5 to 0.5.
float streaks() {
  #ifdef ROAD_SIMPLE
    return 0.0;
  #else
    const vec2 LONG = 1.0 / vec2(128.0, 2.1);
    return textureGrad(uNoise, vec2(route, at.x) * LONG, stepX.yx * LONG, stepY.yx * LONG).r - 0.5;
  #endif
}
// How strongly tyres have marked the surface here: x = wheel paths, y = the oily strip between them.
vec2 traffic() {
  float wander = 0.25 * (broad.g - 0.5);
  if (uByway > 0.5) return vec2(exp(-pow2((side - ${f(track.wheels)} + 0.6 * wander) / 0.3)) * (0.6 + 0.8 * mid.r), 0.0); // everybody drives in the middle
  float wheel = exp(-pow2((abs(side - ${f(asphalt.lane)}) - ${f(asphalt.wheel)} + wander) / 0.3)) * (0.6 + 0.8 * mid.r);
  float oil = exp(-pow2((side - ${f(asphalt.lane)} + 0.5 * wander) / 0.22)) * mid.g;
  return vec2(wheel, oil);
}

// The asphalt breaks off along a ragged line: how far within that line we are, metres, below 0 beyond it. A paved pullout goes on to the edge of the gravel.
float insideEdge() {
  if (uByway > 1.5) return -1.0 - side; // no asphalt at all
  float ragged = ${f(asphalt.ragged)} * ((mid.b - 0.5) + 1.2 * (fine.b - 0.5) + 0.5 * (fine.a - 0.5));
  return mix(vRoad.z, vRoad.w, step(0.5, vFlags.y)) + ragged - side;
}
// 1 on a bridge. The verge is never deck.
float onDeck() { return clamp(vFlags.w / pixel.y + 0.5, 0.0, 1.0) * step(vFlags.z, 0.001); }

// Metres the surface climbs per metre away from the road.
float rise() {
  vec3 n = (vec4(normalize(vNormal), 0.0) * viewMatrix).xyz; // back to map axes
  return -sign(at.x) * dot(n.xz, vec2(-vAlong.y, vAlong.x)) / max(n.y, 0.2);
}`;

const DECK_AND_PAINT = /* glsl */ `
Layer concreteLayer() {
  Layer o;
  vec3 map = vec3(0.5, 0.5, ${f(concrete.mapRough)});
  // turned, so the marks in the texture run along the deck like the tracks of the screed
  vec3 grain = TURNED(uConcrete, ${f(concrete.tile)}).rgb / ${rgb(concrete.mean)};
  #ifndef ROAD_SIMPLE
    map = TURNED(uConcreteN, ${f(concrete.tile)}).grb;
  #endif
  o.grain = grain.g;
  o.high = 0.6;
  o.shine = 0.8;
  vec2 worn = traffic();
  float tone = 1.0 + 0.35 * (broad.r - 0.5) + 0.5 * (mid.g - 0.5) + 0.3 * (fine.r - 0.5);
  tone *= (1.0 - 0.14 * worn.x) * (1.0 - 0.28 * worn.y);
  float dirt = (1.0 - smoothstep(0.0, 0.8, vRoad.z - side)) * (0.35 + 0.5 * mid.b); // collects against the kerbs
  o.colour = mix(mix(vec3(1.0), grain, 0.8) * tone * ${rgb(concrete.colour)}, ${rgb(gravel.colour)} * 0.7, dirt);
  float gap = stripe(mod(at.y + ${f(concrete.jointEvery / 2)}, ${f(concrete.jointEvery)}) - ${f(concrete.jointEvery / 2)}, 0.025, pixel.y);
  gap = max(gap, stripe(vFlags.w - 0.05, 0.1, pixel.y)); // expansion joint at the abutment
  gap *= 1.0 - smoothstep(1.0, 3.0, pixel.y);
  o.colour = mix(o.colour, ${rgb(tar.colour)}, 0.85 * gap);
  o.rough = mix(${f(concrete.roughness)} + (map.b - ${f(concrete.mapRough)}) - 0.08 * worn.x, ${f(tar.roughness)}, gap);
  o.bump = (map.rg * 2.0 - 1.0) * ${f(concrete.bump)};
  o.broken = gap;
  o.porous = 0.85;
  return o;
}

// The double yellow line and the white edge lines, worn away in blotches, where the surface is rough, and where it has cracked.
void addPaint(inout Layer o) {
  float across = abs(at.x + 0.02 * (mid.r - 0.5)); // the painting machine did not steer perfectly straight
  if (across > ${f(paint.yellowGap / 2 + paint.yellowWidth)} + pixel.x && abs(across - ${f(paint.whiteAt)}) > ${f(paint.whiteWidth / 2)} + pixel.x) return; // most of the road
  float rub = 0.45 * fine.b + 0.3 * mid.b + 0.25 * fine.a;
  float worn = mix(${f(paint.wearLeast)}, ${f(paint.wearMost)}, age.w);
  float keep = 1.0 - worn * smoothstep(0.4, 0.6, rub);
  keep *= 1.0 - (0.35 + worn) * smoothstep(0.25, 0.9, 1.0 - o.grain);
  keep *= 1.0 - 0.6 * o.broken;
  float yellow = stripe(across - ${f((paint.yellowGap + paint.yellowWidth) / 2)}, ${f(paint.yellowWidth)}, pixel.x);
  float white = stripe(across - ${f(paint.whiteAt)}, ${f(paint.whiteWidth)}, pixel.x);
  // a line thinner than a pixel would fade away faster than the eye expects
  float boost = pow(max(1.0, pixel.x / ${f(paint.yellowWidth)}), ${f(1 - paint.farStrength)});
  yellow = min(1.0, yellow * boost) * keep;
  white = min(1.0, white * boost) * keep;
  float black = stripe(at.x, ${f(paint.yellowGap)}, pixel.x) * keep;
  float covered = max(white, yellow);
  o.colour = mix(o.colour, ${rgb(paint.black)}, 0.8 * black);
  o.colour = mix(mix(o.colour, ${rgb(paint.white)}, white), ${rgb(paint.yellow)}, yellow);
  o.rough = mix(o.rough, ${f(paint.roughness)}, covered);
  o.shine = mix(o.shine, 1.0, covered);
  o.porous *= 1.0 - 0.9 * covered;
  lampBeads = ${f(paint.beads)} * covered;
  o.bump *= 1.0 - 0.4 * covered;
}`;

const SURFACE = /* glsl */ `
#ifndef ROAD_SIMPLE
// The dents under the yellow lines. Each is a piece of a drum's shape: its near wall leans away from the eye, and its far wall towards it.
void addRumble(inout Layer o) {
  float seen = (1.0 - smoothstep(0.04, 0.12, pixel.y)) * clamp((${f(rumble.wide / 2)} - side) / pixel.x + 0.5, 0.0, 1.0);
  float along = (fract(at.y / ${f(rumble.every)}) - 0.5) * ${f(rumble.every / (rumble.long / 2))}; // -1 to 1 from one end of a dent to the other
  if (seen <= 0.0 || abs(along) >= 1.0) return;
  o.bump.y -= seen * ${f((4 * rumble.deep) / rumble.long)} * along;
  o.colour *= 1.0 - ${f(rumble.dark)} * seen * (1.0 - along * along);
}
#endif
Layer blend(Layer a, Layer b, float t) {
  return Layer(mix(a.colour, b.colour, t), mix(a.rough, b.rough, t), mix(a.bump, b.bump, t), mix(a.high, b.high, t), mix(a.grain, b.grain, t), mix(a.shine, b.shine, t),
    mix(a.broken, b.broken, t), mix(a.porous, b.porous, t));
}

// What rain does to the surface.
float wetFilm = 0.0;  // share of it that is water, and mirrors like water
void rainOn(inout Layer o, float paved, float inside, float deck) {
  vec2 worn = traffic();
  Water w = waterHere(worn, o.high, inside, deck);
  wetFilm = waterShare(w, paved);
  o.colour *= mix(1.0, ${f(rain.soaked)}, w.damp * o.porous);
  o.colour = mix(o.colour, mix(o.colour, ${rgb(rain.mud)}, clamp(w.depth / ${f(rain.murky)}, 0.0, 0.8)), w.pool * (1.0 - paved));
  o.rough = mix(mix(o.rough, 0.68 * o.rough, w.damp), waterRough(w, worn, streaks()), wetFilm);
  o.bump *= (1.0 - 0.6 * w.film) * (1.0 - w.pool);
  lampWater = w.pool;
}

// Returns the finished surface. 'cover' is how much of the pixel it fills: the outer verge breaks up.
// Most pixels are plain asphalt or plain ground, so each part is only worked out where it shows.
Layer roadSurface(out float cover) {
  roadSetup();
  float outPixel = max(length(vec2(dFdx(vFlags.z), dFdy(vFlags.z))), 0.02);
  float deck = onDeck();
  float inside = insideEdge();
  float paved = 1.0;
  float dust = 0.0;
  cover = 1.0;
  Layer o = Layer(vec3(0.0), 1.0, vec2(0.0), 0.5, 1.0, 1.0, 0.0, 1.0);
  if (inside < 0.9 && deck < 1.0) {
    o = besideLayer(-inside);
    float height = 2.0 * o.high - 1.0; // bright stones stand proud, dark gaps lie low
    // stones and dust spill over the edge of the asphalt, most where there is much of both
    float loose = mix(0.45, 1.0, smoothstep(0.2, 0.8, vBare));
    float spill = (1.0 - smoothstep(0.0, 0.75 * loose, inside)) * (0.35 + 0.9 * mid.r) * loose;
    paved = clamp(0.5 + (inside - 0.05 * height) / max(pixel.x, 0.012), 0.0, 1.0);
    paved = max(deck, paved * (1.0 - smoothstep(0.0, 0.35, height - 1.45 + 1.9 * spill) * step(0.02, spill)));
    dust = 0.5 * loose * (1.0 - smoothstep(0.0, 0.8 * loose, inside)) * (0.2 + mid.g);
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
    hard.colour = mix(hard.colour, ${rgb(gravel.colour)} * 0.7, dust);
    if (uByway < 0.5) {
      addPaint(hard);
      #ifndef ROAD_SIMPLE
        if (deck <= 0.0) addRumble(hard);
      #endif
    }
    if (paved < 1.0) o = blend(o, hard, paved);
    else o = hard;
  }
  if (wetNow.x + wetNow.y > 0.0) rainOn(o, paved, inside, deck);
  return o;
}`;

export const ROAD_FRAGMENT_HEAD = [ROAD_SHARED, WATER_GLSL, ASPHALT_GLSL, BESIDE_GLSL, DECK_AND_PAINT, SURFACE, MIRRORS].join('\n');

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
float roughnessFactor = clamp(road.rough, 0.04, 1.0);`;

/** Dry asphalt is porous: light gets lost between the stones instead of glancing off. Water throws back half as much as paint, and all of it at a flat angle. */
export const ROAD_SHINE = /* glsl */ `#include <lights_physical_fragment>
material.specularColor *= mix(road.shine, 0.5, wetFilm);
material.specularColorBlended *= mix(road.shine, 0.5, wetFilm);
material.specularF90 *= mix(road.shine, 1.0, wetFilm);`;

/** The light that comes from all around, mirrored: on Medium and High a pass of its own does that for wet asphalt (WetMirror.ts), on Low the sky shines in it. */
export const ROAD_MIRROR = /* glsl */ `#include <lights_fragment_maps>
#ifdef ROAD_SIMPLE
  if (wetFilm > 0.0) radiance = skyInRoad(geometryNormal, geometryViewDir, irradiance);
  radiance *= lampOutshines(radiance, lampLost);
#else
  radiance *= 1.0 - wetFilm * uMirrored * mirrorReach(length(vHazeRay));
#endif
// a lens is painted much less bright than it is (Lamps.ts), and what a wet road mirrors of it must not outshine it
if (lampCounts.x + lampCounts.y > 0.0) {
  float most = mix(${f(rain.lamps[0]!)}, ${f(rain.lamps[1]!)}, wetFilm);
  reflectedLight.directSpecular *= lampSoft(max(reflectedLight.directSpecular.r, reflectedLight.directSpecular.g), most);
}`;

/** Tilts the surface by the texture's bumps. The tangent frame follows the road. */
export const ROAD_NORMAL = /* glsl */ `
{
  vec3 right = normalize((viewMatrix * vec4(-vAlong.y, 0.0, vAlong.x, 0.0)).xyz);
  right = normalize(right - normal * dot(normal, right));
  vec3 ahead = cross(normal, right);
  normal = normalize(normal + right * road.bump.x + ahead * road.bump.y);
}`;
