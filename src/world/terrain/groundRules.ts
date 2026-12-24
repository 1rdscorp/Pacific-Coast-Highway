/**
 * Shader code shared by the full and the low ground shader: the photo, which kind of ground is where,
 * and the wet band along the sea. Sharing it means every quality level agrees on what is rock and what
 * is grass.
 */
import { LOOK, SCAN_NAMES, SCANS } from './groundLook';
import { leaning, num, ramp, table, vec3 } from './glsl';

const { photo, shore } = LOOK;
const scans = SCAN_NAMES.map((n) => SCANS[n]);
/** Position of each scan in the texture arrays and in the tables below. */
export const LAYER = Object.fromEntries(SCAN_NAMES.map((n, k) => [n, k])) as Record<(typeof SCAN_NAMES)[number], number>;

export const GROUND_RULES = /* glsl */ `
uniform sampler2D uPhoto;
uniform vec3 uPhotoArea;   // part of the photo this tile shows: offset x, offset z, scale
uniform float uSize;       // metres along one side of the tile
uniform vec3 uEye;
uniform float uDetail;     // 0 until the close-up textures have arrived, then 1
varying vec3 vGroundAt;
varying vec3 vGroundUp;
varying vec4 vGround;      // from the map: rock, sand, bare earth, green cover
varying vec2 vTile;
varying float vRoadside;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
${table('vec3', 'PAINT', scans.map((s) => vec3(s.paint)))}

// Copies of vGround and vRoadside kept within 0..1. Along the edge of a thin triangle the graphics card
// guesses values from outside the triangle, which can be far off and would show as white specks.
vec4 mapped;
float roadside;
void readInputs() {
  mapped = clamp(vGround, 0.0, 1.0);
  roadside = clamp(vRoadside, 0.0, 1.0);
}

/** Shares of each kind of ground. They add up to 1. */
struct Cover { float rock; float sand; float earth; float gravel; float dry; float green; };

/** The aerial photo as a plausible ground colour: glaring soil is pulled down, shadows are filled in. */
vec3 photoColor(vec2 at, vec2 dx, vec2 dy) {
  vec3 c = textureGrad(uPhoto, at, dx, dy).rgb;
  c.b = min(c.b, 0.9 * max(c.r, c.g)); // on land, blue only means shadow
  float light = dot(c, LUMA);
  float dark = max(0.0, 1.0 - light / ${num(photo.shadowLimit)});
  return c / (1.0 + ${num(photo.compress)} * light) + ${vec3(photo.shadowFill)} * dark * dark;
}

/** Rise per metre. */
float slopeOf(vec3 up) { return length(up.xz) / max(up.y, 0.05); }

/** Gravel beside the road, 0..1, with a ragged edge. On steep cuts only a thin line at the foot is left. */
float gravelStrip(float slope, float away, float ragged) {
  float ends = mix(0.4, 0.95, smoothstep(0.3, 0.9, slope));
  float strip = roadside + (ragged - 0.5) * 0.9 * (1.0 - roadside);
  return smoothstep(ends, ends + 0.06, strip) * (1.0 - ${ramp(LOOK.roadside.gone)});
}

/** Level "rock" is a field of cobbles, 0..1. */
float cobbles(vec3 up) { return smoothstep(${leaning(LOOK.cobblesBelow[1])}, ${leaning(LOOK.cobblesBelow[0])}, up.y); }

/** Rock according to the map, except where steep ground is overgrown or level ground is cobbles. */
float mappedRock(vec3 up) {
  float overgrown = smoothstep(0.3, 0.7, mapped.w) * smoothstep(${leaning(LOOK.overgrownUpTo[1])}, ${leaning(LOOK.overgrownUpTo[0])}, up.y);
  return mapped.x * (1.0 - max(overgrown, cobbles(up)));
}

/** Ragged border: bright knobs of rock stick out of the soil first, dark cracks fill up first. */
float raggedRock(float rock, float brightness, float ragged) {
  float edge = (brightness - 1.0) * 0.35 + (ragged - 0.5) * 0.7;
  return smoothstep(0.32, 0.68, rock + edge * 4.0 * rock * (1.0 - rock));
}

/** Splits up whatever is not rock. raggedA, raggedB and patches are random patterns, 0..1. */
Cover coverHere(float rock, float strip, vec3 up, float raggedA, float raggedB, vec2 patches) {
  Cover c;
  float slope = slopeOf(up);
  strip = max(strip, mapped.x * cobbles(up));
  c.rock = rock * (1.0 - strip);
  float loose = 1.0 - c.rock;
  c.sand = (1.0 - strip) * smoothstep(0.35, 0.65, mapped.y + (raggedA - 0.5) * 0.5);
  // the map marks dry pasture as bare too: on gentle ground most of it is grass
  float bare = ${ramp(LOOK.bareSoilSlope, 'slope + (patches.x - 0.5) * 0.7')};
  float soil = max(strip, (1.0 - c.sand) * smoothstep(0.3, 0.7, mapped.z + (raggedB - 0.5) * 0.6) * bare);
  float stony = max(strip, smoothstep(0.45, 0.65, patches.y + slope * 0.3));
  float grass = 1.0 - c.sand - soil;
  float green = smoothstep(0.15, 0.75, mapped.w + (patches.x - 0.5) * 0.4);
  c.sand *= loose;
  c.earth = loose * soil * (1.0 - stony);
  c.gravel = loose * soil * stony;
  c.dry = loose * grass * (1.0 - green);
  c.green = loose * grass * green;
  return c;
}

vec3 paintOf(Cover c) {
  return c.rock * PAINT[${LAYER.rock}] + c.sand * PAINT[${LAYER.sand}] + c.earth * PAINT[${LAYER.earth}]
    + c.gravel * PAINT[${LAYER.gravel}] + c.dry * PAINT[${LAYER.drygrass}] + c.green * PAINT[${LAYER.greengrass}];
}

/** How far to swap the photo for paint: beside the road, and by the sea where the photo shows surf. */
float unlikePhoto(float strip, float splash) {
  return max(strip * 0.85, 1.0 - smoothstep(0.6, ${num(shore.photoFrom)}, vGroundAt.y + splash));
}

/** Rock and sand the waves reach are dark and shiny. */
void wetBand(float rock, float splash, inout vec3 color, inout float rough) {
  float top = mix(${num(shore.wetSand)}, ${num(shore.wetRock)}, rock);
  float wet = 1.0 - smoothstep(top * 0.45, top, vGroundAt.y + splash * top * 0.4);
  color *= mix(1.0, ${num(shore.darken)}, wet);
  rough = mix(rough, ${num(shore.gloss)}, wet * smoothstep(-0.5, 0.1, vGroundAt.y));
}

// results of shadeGround()
vec3 groundColor;
vec3 groundNormal; // world space
float groundRough;
`;

/** Replaces <map_fragment>. */
export const GROUND_COLOR = 'shadeGround();\ndiffuseColor.rgb = groundColor;';
/** Follows <roughnessmap_fragment>. */
export const GROUND_ROUGHNESS = 'roughnessFactor = groundRough;';
/** Follows <normal_fragment_begin>. */
export const GROUND_NORMAL = 'normal = normalize((viewMatrix * vec4(groundNormal, 0.0)).xyz);';
