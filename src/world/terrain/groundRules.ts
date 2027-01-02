/**
 * Shader code shared by the full and the low ground shader: the photo, which kind of ground is where,
 * and the wet band along the sea. Sharing it means every quality level agrees on what is rock and what
 * is grass.
 */
import { WET_GLSL } from '../atmosphere/wet';
import { leaning, num, ramp, table, vec3 } from './glsl';
import { LOOK, SCAN_NAMES, SCANS } from './groundLook';
import { LAND_TONE_GLSL } from './landTone';
import { LAND_GLSL } from './landNumbers';
import { OPEN_HEAD } from './openShader';

const { shore, scrub, shine, rockVariety, trail } = LOOK;
const scans = SCAN_NAMES.map((n) => SCANS[n]);
/** Position of each scan in the texture arrays and in the tables below. */
export const LAYER = Object.fromEntries(SCAN_NAMES.map((n, k) => [n, k])) as Record<(typeof SCAN_NAMES)[number], number>;

export const GROUND_RULES = /* glsl */ `
${LAND_GLSL}
uniform sampler2D uPhoto;
uniform vec3 uPhotoArea;   // part of the photo this tile shows: offset x, offset z, scale
uniform float uSize;       // metres along one side of the tile
uniform float uDetail;     // 0 until the close-up textures have arrived, then 1
varying vec3 vGroundAt;
varying vec3 vGroundUp;
varying vec3 vGroundFace;  // the same without the ledges and joints of rock faces near the camera
varying vec4 vGround;      // from the map: rock, sand, bare earth, green cover
varying vec2 vTile;
varying float vRoadside;
varying vec2 vRocks;       // shares of slabs and of crumbling rock, the rest are blocks
#ifdef LOOSE
  varying vec3 vOwnColour; // of a loose stone, as on the photo, in place of that
  varying vec3 vRockAt;    // where on the scans of rock it is looked up
  const float ROCK_BRIGHT = ${num(rockVariety.loose)};
#else
  #define vRockAt vGroundAt
  const float ROCK_BRIGHT = ${num(rockVariety.brightness)};
#endif
${OPEN_HEAD}
${LAND_TONE_GLSL}
${WET_GLSL}

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
${table('vec3', 'PAINT', scans.map((s) => vec3(s.paint)))}

// Copies of vGround and vRoadside kept within 0..1. Along the edge of a thin triangle the graphics card
// guesses values from outside the triangle, which can be far off and would show as white specks.
vec4 mapped;
float roadside;
// On a trail (world/trails) vRoadside is less than 0: at -1 nothing grows there, and at -2 it is soaked besides. Green then tells how much wheels have polished the ground, sand how stony it is, and what is missing of the earth how many leaves lie on it.
float trodden, soaked, worn, pebbles, leaves;
void readInputs() {
  mapped = clamp(vGround, 0.0, 1.0);
  roadside = clamp(vRoadside, 0.0, 1.0);
  trodden = clamp(-vRoadside, 0.0, 1.0);
  soaked = clamp(-vRoadside - 1.0, 0.0, 1.0);
  worn = mapped.w * trodden;
  mapped.w *= 1.0 - trodden;
  float trail = step(0.001, trodden);
  pebbles = mapped.y * trail;
  mapped.y *= 1.0 - trail;
  leaves = clamp(trodden - mapped.z, 0.0, 1.0);
}

/** Shares of each kind of ground. They add up to 1. */
struct Cover { float rock; float sand; float earth; float gravel; float cobbles; float dry; float green; };

vec3 photoColor(vec2 at, vec2 dx, vec2 dy) {
  #ifdef LOOSE
    return landTone(vOwnColour);
  #else
    return landTone(textureGrad(uPhoto, at, dx, dy).rgb);
  #endif
}

/** Way to the place on the photo that has the colour of the rock here, in metres to the east and to the south. */
vec2 uphill(float rock) {
  vec2 down = normalize(vGroundFace).xz;
  float lean = length(down);
  return down * (-${num(LOOK.photo.uphill)} * rock * smoothstep(0.06, 0.25, lean) / max(lean, 0.06));
}

/** Rise per metre. */
float slopeOf(vec3 up) { return length(up.xz) / max(up.y, 0.05); }

/** Gravel beside the road, 0..1, with a ragged edge. On steep cuts only a thin line at the foot is left. */
float gravelStrip(float slope, float away, float ragged) {
  float ends = mix(0.4, 0.95, smoothstep(0.3, 0.9, slope));
  float strip = roadside + (ragged - 0.5) * 0.9 * (1.0 - roadside);
  return smoothstep(ends, ends + 0.06, strip) * (1.0 - ${ramp(LOOK.roadside.gone)});
}

/** Level "rock" is a field of loose stones, 0..1, but not where it stands out like a ledge. */
float stones(vec3 up) {
  #ifdef SOLID
    return 0.0;
  #endif
  return smoothstep(${leaning(LOOK.cobblesBelow[1])}, ${leaning(LOOK.cobblesBelow[0])}, up.y) * (1.0 - ${ramp(LOOK.ledges, 'vOpen.y')}) * (1.0 - trodden);
}

/** Rock according to the map, except where steep ground is overgrown or level ground is loose stones. */
float mappedRock(vec3 up) {
  float overgrown = smoothstep(0.3, 0.7, mapped.w) * smoothstep(${leaning(LOOK.overgrownUpTo[1])}, ${leaning(LOOK.overgrownUpTo[0])}, up.y);
  return mapped.x * (1.0 - max(overgrown, stones(up)));
}

/** Ragged border: high knobs of rock stick out of the soil first, deep cracks fill up first. \`high\` is 0..1. */
float raggedRock(float rock, float high, float ragged) {
  float edge = (high - 0.5) * 0.5 + (ragged - 0.5) * 0.7;
  return smoothstep(0.32, 0.68, rock + edge * 4.0 * rock * (1.0 - rock));
}

/** What is left of that on a trail: soil with stones in it, fine and dusty in the wheel tracks, fallen leaves under trees, gravel where it leaves a road, and round stones in a ford and in the bed of a rill. */
Cover trampled(Cover c, float ragged) {
  float bare = smoothstep(0.25, 0.75, trodden + (ragged - 0.5) * 0.6) * step(0.001, trodden);
  float loose = 1.0 - c.rock;
  float gravel = ${ramp(trail.gravel, 'pebbles')};
  float round = smoothstep(0.45, 0.85, soaked + (ragged - 0.5) * 0.7) * smoothstep(0.35, 0.65, pebbles) * (1.0 - gravel);
  float fine = max(gravel, smoothstep(0.2, 0.8, worn * (0.5 + ragged)));
  float fallen = smoothstep(0.2, 0.7, leaves + (ragged - 0.5) * 0.9 * step(0.02, leaves)) * (1.0 - round);
  float soil = loose * (1.0 - round) * (1.0 - fallen);
  c.sand = mix(c.sand, 0.0, bare);
  c.cobbles = mix(c.cobbles, loose * round, bare);
  c.earth = mix(c.earth, soil * (1.0 - fine), bare);
  c.gravel = mix(c.gravel, soil * fine, bare);
  c.dry = mix(c.dry, loose * fallen, bare);
  c.green = mix(c.green, 0.0, bare);
  return c;
}

/** Splits up whatever is not rock. raggedA, raggedB and patches are random patterns, 0..1. */
Cover coverHere(float rock, float strip, vec3 up, float raggedA, float raggedB, vec2 patches) {
  Cover c;
  float slope = slopeOf(up);
  float loose = 1.0 - rock * (1.0 - strip);
  c.rock = 1.0 - loose;
  c.sand = (1.0 - strip) * smoothstep(0.35, 0.65, mapped.y + (raggedA - 0.5) * 0.5);
  // stones that the sea has rounded lie low, and among sand at the foot of cliffs
  float low = 1.0 - ${ramp(LOOK.cobblesUpTo, 'vGroundAt.y + (raggedB - 0.5) * 3.0')};
  float round = (1.0 - strip) * low * max(mapped.x * stones(up), c.sand * smoothstep(0.2, 0.45, mapped.x + (raggedB - 0.5) * 0.5));
  c.sand *= 1.0 - round;
  strip = max(strip, mapped.x * stones(up) * (1.0 - low));
  // the map marks dry pasture as bare too: on gentle ground most of it is grass
  float bare = ${ramp(LOOK.bareSoilSlope, 'slope + (patches.x - 0.5) * 0.7')};
  float soil = max(strip, (1.0 - c.sand - round) * smoothstep(0.3, 0.7, mapped.z + (raggedB - 0.5) * 0.6) * bare);
  // fans of rubble lie at the foot of a wall, where much of the sky is hidden and little grows
  float fan = ${ramp(LOOK.fans.open, 'vOpen.x')} * ${ramp(LOOK.fans.slope, 'slope')} * (1.0 - smoothstep(0.25, 0.6, mapped.w)) * smoothstep(0.25, 0.55, raggedA + 0.2);
  soil = max(soil, (1.0 - c.sand - round) * fan);
  float stony = max(max(strip, fan), smoothstep(0.45, 0.65, patches.y + slope * 0.3));
  float grass = max(0.0, 1.0 - c.sand - soil - round);
  float green = smoothstep(0.15, 0.75, mapped.w + (patches.x - 0.5) * 0.4);
  c.sand *= loose;
  c.cobbles = loose * round;
  c.earth = loose * soil * (1.0 - stony);
  c.gravel = loose * soil * stony;
  c.dry = loose * grass * (1.0 - green);
  c.green = loose * grass * green;
  return trampled(c, raggedB);
}

vec3 paintOfRock() { return mix(PAINT[${LAYER.rock}], PAINT[${LAYER.crumble}], vRocks.y); }
vec3 paintOf(Cover c) {
  vec3 earth = mix(PAINT[${LAYER.earth}], ${vec3(trail.soil)}, trodden), gravel = mix(PAINT[${LAYER.gravel}], ${vec3(trail.dust)}, trodden * (1.0 - ${ramp(trail.gravel, 'pebbles')}));
  return c.rock * paintOfRock() + c.sand * PAINT[${LAYER.sand}] + c.earth * earth + c.gravel * gravel
    + c.cobbles * mix(PAINT[${LAYER.cobbles}], ${vec3(trail.bed)}, trodden) + c.dry * mix(PAINT[${LAYER.drygrass}], ${vec3(trail.leaves)}, min(1.0, 5.0 * leaves)) + c.green * PAINT[${LAYER.greengrass}];
}

/** Share of the ground that is under bushes and not grass: scrub is green on the map and dark on the photo. */
float scrubby(float bright, Cover c) { return (1.0 - ${ramp(scrub.brightness, 'bright')}) * smoothstep(0.1, 0.5, mapped.w) * (c.dry + c.green); }

/** Knobs and ridges of rock are bleached, hollows are dark with soil and moss. On a trail dust lies on what stands out, and ruts are dark at the bottom. */
float weathering(float rock) { return 1.0 + (${num(rockVariety.bulge)} * rock + ${num(trail.bulge)} * trodden * (1.0 - rock)) * clamp(vOpen.y, -1.0, 1.0); }

/** Birds rest on the tops of rocks in the sea, and paint them white. Nearly level rock well above the waves is found nowhere else on the map, but for the rims of rock faces. */
vec3 perches(vec3 color, float ragged) {
  #ifdef SOLID
    return color;
  #endif
  float bare = smoothstep(0.8, 1.0, mapped.x) * (1.0 - smoothstep(0.1, 0.4, mapped.w + mapped.z));
  float top = bare * smoothstep(0.88, 0.95, normalize(vGroundFace).y) * ${ramp(shore.perches, 'vGroundAt.y')};
  return mix(color, ${vec3(shore.white)} * (0.5 + 1.6 * dot(color, LUMA)), top * smoothstep(0.35, 0.65, ragged));
}

/** What on the photo of rock cannot be rock, 0..1: x is shade and water, which are blue, y anything else that is too green, too dark or as white as foam. */
vec2 unlikeRock(vec3 land, float bright) {
  float cold = clamp((0.935 * land.g - land.r) / max(0.2 * land.r, 1e-5) + 0.5, 0.0, 1.0);
  float blue = cold * smoothstep(0.6, 0.78, land.b / max(land.g, 1e-5));
  return vec2(blue, max(cold, max(1.0 - smoothstep(0.018, 0.035, bright), smoothstep(0.17, 0.24, bright))));
}

/** How far to swap the photo for paint: beside the road, and by the sea where the photo shows surf. \`strange\` is what unlikeRock() says. */
float unlikePhoto(float strip, float splash, float rock, vec2 strange) {
  float surf = 1.0 - smoothstep(0.6, ${num(shore.photoFrom)}, vGroundAt.y + splash);
  return max(strip * 0.85, surf * mix(1.0, strange.y, rock));
}

/** How wet the ground is that waves reach: rock higher up than sand, and higher still where it faces the swell. The upper edge is sharp on rock. */
float wavesWet(float rock, vec3 up, float splash) {
  float faces = smoothstep(-0.1, 0.65, dot(up.xz, vec2(${num(shore.swellFrom[0])}, ${num(shore.swellFrom[1])})));
  float top = mix(${num(shore.wetSand)}, mix(${num(shore.wetRock)}, ${num(shore.exposed)}, faces), rock);
  return max(soaked, 1.0 - smoothstep(top * mix(0.4, 0.8, rock), top, vGroundAt.y + splash * top * 0.4));
}

/** Dark and shiny where waves, creeks and rain have wetted the ground. Damp earth is dark, but shines only when it is soaked. \`runs\` is 1 where water stays or runs: at the bottom of a crack, or down a streak on a wall. */
void wetGround(float waves, float porous, float runs, inout vec3 color, inout float rough) {
  color *= mix(1.0, mix(${num(shore.darken)}, ${num(trail.wet)}, trodden), waves);
  waves *= mix(1.0, waves, trodden);
  float film = max(runs, ${ramp(shore.film, 'vGroundAt.y')});
  rough = mix(rough, mix(${num(shore.faces)}, ${num(shore.gloss)}, film), waves * smoothstep(-0.5, 0.1, vGroundAt.y));
  if (wetNow.x > 0.0) wetten(color, rough, porous * (1.0 - waves), wetNow.x * mix(${num(LOOK.rain.film)}, 1.0, runs));
}

// results of shadeGround()
vec3 groundColor;
vec3 groundNormal; // world space
float groundRough;
float groundOpen;  // share of the sky that is open here
float groundSun;   // share of the sunlight that ridges nearby let through
float groundShine; // how much of the sheen of a smooth surface such ground has when it is dry
float shineOf(float rock) { return mix(${num(shine.loose)}, ${num(shine.rock)}, rock); }
`;

/** Replaces <map_fragment>. */
export const GROUND_COLOR = 'shadeGround();\ndiffuseColor.rgb = groundColor;';
/** Follows <roughnessmap_fragment>. */
export const GROUND_ROUGHNESS = 'roughnessFactor = groundRough;';
/** Follows <lights_physical_fragment>. Water makes ground smooth, and then it shines whatever it is made of. */
export const GROUND_SHINE = `float shiny = mix(1.0, groundShine, smoothstep(${num(shine.wet[0])}, ${num(shine.wet[1])}, roughnessFactor));
${['specularColor', 'specularColorBlended', 'specularF90'].map((name) => `material.${name} *= shiny;`).join('\n')}`;
/** Follows <normal_fragment_begin>. */
export const GROUND_NORMAL = 'normal = normalize((viewMatrix * vec4(groundNormal, 0.0)).xyz);';
