/**
 * Asphalt, and what decades of traffic and landslides do to it (GLSL): pale stones that come out of the dark binder, wheel tracks, cracks filled with tar, open
 * cracks, lanes that were laid anew, and rectangles dug up and refilled. Every spot is picked by a repeatable random number for its stretch of road, so the same
 * crack is in the same place on every visit.
 */
import { f, rgb } from './glsl';
import { LOOK } from './roadLook';

const { asphalt, tar, cracks } = LOOK;

/** The scan as it is, or turned and a little larger. Where one takes over from the other nobody can tell. */
export const STONES_GLSL = /* glsl */ `
bool stonesTurned() { return fine.r + 0.3 * (fine.g - 0.5) > 0.5; }
// Bumps of the stones along and across the road, and their height.
vec3 stoneBumps(bool turned) {
  return turned ? TURNED(uAsphaltN, ${f(asphalt.turnedTile)}).grb : TILE(uAsphaltN, ${f(asphalt.tile)}).rgb;
}`;

export const ASPHALT_GLSL = /* glsl */ `
${STONES_GLSL}
#ifndef ROAD_SIMPLE
// Number of the 'length' metre block we are in, counted from the start of the route.
float blockOf(float length) {
  return floor(at.y / length) + floor(vStart / length + 0.5);
}

// Red: tar in cracks, green: open cracks, as shares of the pixel. 'worn' is the age of this stretch, 0 to 1, and 'high' the height of the stones, which fray the edges.
vec2 crackLook(float worn, float high) {
  vec4 h = random4(2.0 * blockOf(${f(cracks.long)}) + step(0.0, at.x) + 900.0);
  if (h.y > 0.25 + 0.75 * worn) return vec2(0.0);
  float panel = floor(clamp(${f(cracks.panels)} * (0.75 * worn + 0.6 * h.x - 0.25), 0.0, ${f(cracks.panels - 0.01)}));
  float turned = step(0.5, h.z);
  float along = mod(at.y, ${f(cracks.long)}) / ${f(cracks.long)};
  vec2 size = vec2(${f(cracks.wide * cracks.panels)}, ${f(cracks.long)});
  vec2 place = vec2((panel + min(side / ${f(cracks.wide)}, 0.999)) / ${f(cracks.panels)}, mix(along, 1.0 - along, turned));
  vec2 found = textureGrad(uCracks, place, vec2(abs(stepX.x), stepX.y) / size, vec2(abs(stepY.x), stepY.y) / size).rg;
  // from close by the blurred picture has sharp edges, which go round stones; from afar it is what a pixel holds on average
  float texels = max(pixel.x * ${f(256 / cracks.wide)}, pixel.y * ${f(1024 / cracks.long)});
  float soft = clamp(0.5 * texels, 0.12, 0.5);
  found += vec2(0.5, 0.35) * (high - 0.6) * (1.0 - smoothstep(0.3, 1.0, texels)) * step(0.02, found);
  return clamp((found - 0.5) / (2.0 * soft) + 0.5, 0.0, 1.0);
}

// How much of the pixel lies inside a rectangle (x), and on the line of tar round it (y). 'beyond' is how far outside its sides we are.
vec2 patchCover(vec2 beyond, float seam) {
  vec2 inside = clamp(0.5 - beyond / pixel, 0.0, 1.0);
  vec2 rim = clamp(0.5 - (beyond - seam) / pixel, 0.0, 1.0);
  return vec2(inside.x * inside.y, rim.x * rim.y - inside.x * inside.y);
}

// Holes dug up and refilled.
vec2 repairs(float amount) {
  vec4 h = random4(blockOf(16.0) + 3000.0);
  if (h.x > amount) return vec2(0.0);
  vec2 halfSize = vec2(mix(0.5, 1.6, h.z), mix(0.7, 4.0, h.w * h.w));
  vec2 centre = vec2(sign(h.y - 0.5) * mix(2.4, 1.8, h.z), mix(4.5, 11.5, fract(h.y * 7.0)));
  return patchCover(abs(vec2(at.x, mod(at.y, 16.0)) - centre) - halfSize + 0.05 * (fine.a - 0.5), 0.035);
}

// A lane that was laid anew for some way.
vec2 overlays(float amount) {
  vec4 h = random4(2.0 * blockOf(64.0) + step(0.0, at.x) + 5000.0);
  if (h.x > amount) return vec2(0.0);
  float from = mix(3.0, 22.0, h.y), to = from + mix(9.0, 36.0, h.z);
  float y = mod(at.y, 64.0) + 0.02 * (fine.a - 0.5);
  float inner = h.w < 0.6 ? 0.13 : 1.7; // the whole lane, or its outer half
  vec2 cover = patchCover(vec2(inner - side + 0.05 * (fine.g - 0.5), max(from - y, y - to)), 0.022);
  // along the road the joint is a fine line that has closed in places
  return vec2(cover.x, cover.y * mix(1.0, 0.5 * smoothstep(0.35, 0.6, fine.a), step(from, y) * step(y, to)));
}
#endif

Layer asphaltLayer() {
  Layer o;
  bool turned = stonesTurned();
  vec3 grain = (turned ? TURNED(uAsphalt, ${f(asphalt.turnedTile)}) : TILE(uAsphalt, ${f(asphalt.tile)})).rgb / ${rgb(asphalt.mean)};
  #ifndef ROAD_SIMPLE
    vec3 map = stoneBumps(turned);
  #else
    vec3 map = vec3(0.5, 0.5, 0.64 + 0.2 * (grain.g - 1.0));
  #endif
  o.high = map.b;
  vec2 worn = traffic();
  // a paved pullout is older asphalt that never gets resurfaced with the road
  float park = step(0.5, vFlags.y) * smoothstep(-0.02, 0.02, side - vRoad.z - 0.05 * (fine.b - 0.5));
  float old = mix(age.x, 1.0, park);
  float tone = mix(mix(${f(asphalt.newest)}, ${f(asphalt.oldest)}, age.x), ${f(asphalt.pullout)}, park);
  tone *= 1.0 + 0.36 * (broad.r - 0.5) + 0.34 * (mid.g - 0.5) + 0.16 * (fine.r - 0.5) + (0.12 + 0.2 * worn.x) * streaks();
  tone *= (1.0 - ${f(asphalt.pressed)} * worn.x) * (1.0 - 0.3 * worn.y);
  tone *= 1.0 - 0.3 * park * smoothstep(0.7, 0.95, fine.b) * smoothstep(0.4, 0.7, mid.g); // oil from parked cars
  float bared = clamp(0.35 + 0.5 * old + 0.9 * (mid.a - 0.5) + 0.7 * (fine.g - 0.5) - 0.55 * worn.x - 0.4 * worn.y, 0.0, 1.0);
  o.rough = ${f(asphalt.roughness)} - ${f(asphalt.polish)} * worn.x - 0.1 * worn.y;
  o.shine = ${f(LOOK.shine)};
  #ifndef ROAD_SIMPLE
    vec2 fill = repairs(0.28 * age.z), lane = overlays(0.12 + 0.3 * old) * (1.0 - park);
    float fresh = max(fill.x, lane.x);
    tone *= mix(1.0, mix(0.62, 0.86, age.y), fresh);
    bared *= 1.0 - 0.6 * fresh;
    vec2 broken = crackLook(old, map.b) * (1.0 - fresh);
    float sealed = max(broken.r, fill.y * step(0.4, age.y));
    sealed = max(sealed, max(0.65 * lane.y, stripe(newJoint, 0.06, pixel.y)));
    // the seam where the two lanes were laid side by side
    sealed = max(sealed, 0.7 * stripe(at.x - 0.17 - 0.05 * (fine.g - 0.5), 0.018, pixel.x) * smoothstep(0.35, 0.6, mid.b));
    if (vFlags.y > 0.5) sealed = max(sealed, 0.8 * stripe(side - vRoad.z - 0.05 * (fine.b - 0.5), 0.03, pixel.x));
  #endif
  grain = max(1.0 + (grain - 1.0) * mix(${f(asphalt.contrast[0]!)}, ${f(asphalt.contrast[1]!)}, bared), 0.08);
  o.grain = grain.g;
  o.colour = grain * tone * ${rgb(asphalt.tint)};
  o.bump = (map.rg * 2.0 - 1.0) * ${f(asphalt.bump)} * mix(0.6, 1.0, bared);
  o.broken = 0.0;
  o.porous = 1.0;
  #ifndef ROAD_SIMPLE
    o.colour *= 1.0 - ${f(cracks.dark)} * broken.g;
    o.colour = mix(o.colour, ${rgb(tar.colour)} * (0.8 + 0.4 * fine.a), sealed);
    o.rough = mix(o.rough, ${f(tar.roughness)} + 0.25 * (fine.a - 0.5), sealed);
    o.shine = mix(o.shine, ${f(tar.shine)}, sealed);
    o.bump *= 1.0 - 0.75 * sealed;
    o.broken = max(sealed, broken.g);
    o.porous = 1.0 - 0.8 * sealed;
  #endif
  return o;
}`;
