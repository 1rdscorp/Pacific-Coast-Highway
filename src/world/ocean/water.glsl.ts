/** Shader code for the look of the water: what it reflects, what shows through it, and foam. */
import { DICE_GLSL } from '../../core/dice';
import { FINITE_GLSL } from '../../core/finite';
import { HAZE_GLSL } from '../atmosphere/haze';
import { SHADE_GLSL } from '../atmosphere/ShadeMap';
import { SKY_GLSL } from '../atmosphere/SkyDome';
import type { Rgb } from '../atmosphere/skyModel';
import { WET_GLSL } from '../atmosphere/wet';
import { FOAM_GLSL } from './foam.glsl';
import {
  DEEP_WATER, FOAM, KELP, MILKY_WATER, MIRRORED, PERIOD, RAIN, REEF, RIPPLE_ROUGHNESS, SAND, SWELL_SHOWS, WATER_LOSS, WAVES_DISSOLVE, WHITE, type WaveTileInfo,
} from './seaSettings';
import { placeOnTile, shareOfTile, WAVES_GLSL } from './waves.glsl';

const rgb = (c: Rgb): string => `vec3(${c.map((v) => v.toFixed(5)).join(', ')})`;

const OPTICS_GLSL = /* glsl */ `
uniform vec3 sunlight; // on a surface facing the sun
uniform vec3 skylight; // on level ground
uniform float allRoughness; // of all wave tiles together

/** Share of light mirrored by water that is rough inside one pixel (Bruneton and others, 2010). */
float mirrored(float facing, float rough) {
  float s = sqrt(rough);
  // facing comes from two vectors one unit long, and rounding makes it a hair more than 1 now and then. For less than 0 pow() has no answer
  return 0.02 + 0.98 * pow(max(1.0 - facing, 0.0), 5.0 * exp(-2.69 * s)) / (1.0 + 22.7 * s * sqrt(s));
}

/** Sunlight thrown at the eye by the countless small facets that happen to face the right way. */
vec3 glitter(vec3 sun, vec3 look, vec2 slope, float rough, float facing) {
  vec3 h = skySun - look;
  if (h.y <= 0.05 * length(h)) return vec3(0.0); // too low, or nothing at all, where one looks straight at the sun
  h = normalize(h);
  vec2 off = -h.xz / h.y - slope;
  float share = exp(-0.5 * dot(off, off) / rough) / (6.2831853 * rough);
  float f = 0.02 + 0.98 * pow(max(1.0 - dot(h, skySun), 0.0), 5.0);
  float y2 = h.y * h.y;
  return min(sun * (f * share / (4.0 * y2 * y2 * max(facing, 0.12))), vec3(60.0));
}`;

/**
 * Cliffs and rocks stand between the water near them and the sky. How high they are is only guessed from the map, but the darker water at their feet is what
 * one notices.
 */
const mirroredGlsl = (reach: number, looks: readonly number[], rocks: boolean): string => /* glsl */ `
/** Share of the sky that land hides in the direction of a mirrored ray. */
float behindLand(vec2 p, vec3 bounce, Shore s) {
  float level = length(bounce.xz);
  if (s.away > ${reach.toFixed(1)} || level < 0.05) return 0.0;
  vec2 way = bounce.xz / level;
  float steep = bounce.y / level;
  float hidden = 0.0;
  ${looks.map((far) => `{
    float inland = -coastAt(p + way * ${far.toFixed(1)}, ${Math.max(0, Math.log2(far / 40)).toFixed(1)}).x;
    float high = smoothstep(-8.0, 8.0, inland) * (${MIRRORED.cliff.toFixed(1)} + ${MIRRORED.rises.toFixed(2)} * max(inland, 0.0));
    hidden = max(hidden, smoothstep(0.75, 1.15, high / (${far.toFixed(1)} * steep + 0.5)));
  }`).join('\n  ')}
  ${rocks ? `vec2 there = p + way * 14.0;
  float rock = surfMapAt(there, 0.0, onMap(there, surfEnds)).x;
  hidden = max(hidden, (1.0 - smoothstep(-3.0, 3.0, rock)) * (1.0 - smoothstep(0.5, 1.1, steep)));` : ''}
  return hidden;
}`;

/** One drop at a time falls into each square of water, somewhere in it, and sends out a ring. */
const RINGS_GLSL = /* glsl */ `
${DICE_GLSL}
vec2 ringSlope(vec2 p, float seconds) { // p in squares: 1024 m must be a whole number of them
  vec4 chance = dice(ivec2(mod(floor(p), 1024.0)));
  float age = fract(1.6 * seconds + chance.z);
  vec2 off = fract(p) - 0.25 - 0.5 * chance.xy;
  float away = max(length(off), 0.001);
  float wave = 40.0 * (away - 0.42 * age);
  return abs(wave) < 6.2831853 ? off / away * sin(wave) * (1.0 - age) * (1.0 - age) : vec2(0.0);
}`;

const LAND_GLSL = /* glsl */ `
${FINITE_GLSL}
uniform sampler2D landColour;
uniform sampler2D landDepth;
uniform vec2 landPixel;
uniform float landKnown; // 0 when there is no picture of the land to look at
uniform mat4 projectionMatrix;

/** Turns a depth buffer value into metres along the view axis. */
float ahead(float depth) {
  #ifdef USE_REVERSED_DEPTH_BUFFER
    return projectionMatrix[3][2] / max(depth + projectionMatrix[2][2], 1e-7);
  #else
    return projectionMatrix[3][2] / min(depth * 2.0 - 1.0 + projectionMatrix[2][2], -1e-7);
  #endif
}
float landAhead(vec2 at) { return ahead(textureLod(landDepth, at, 0.0).r); }`;

export const seaFragmentShader = (tiles: WaveTileInfo[], simple: boolean): string => /* glsl */ `
${SKY_GLSL}
${HAZE_GLSL}
${SHADE_GLSL}
${WAVES_GLSL}
${FOAM_GLSL}
${OPTICS_GLSL}
${WET_GLSL}
${simple ? mirroredGlsl(MIRRORED.near, [MIRRORED.looks[1]!], false) : mirroredGlsl(MIRRORED.reach, MIRRORED.looks, true)}
${simple ? '' : RINGS_GLSL + LAND_GLSL}
varying vec3 vPoint;
varying vec2 vFlat;

void main() {
  vec3 ray = vPoint - cameraPosition;
  float far = length(ray);
  vec3 look = ray / far;
  vec2 acrossX = dFdx(vFlat), acrossY = dFdy(vFlat);
  float grain = sqrt(abs(acrossX.x * acrossY.y - acrossX.y * acrossY.x)); // size of the pixel on the water, metres
  float longest = max(length(acrossX), length(acrossY));
  Shore s = shoreAt(vFlat, clamp(log2(max(grain, 0.01) * 0.2), 0.0, 6.0));

  // ------------------------------------------------ patches: gusts, kelp
  vec4 broad = texture2D(patterns, onPattern(vFlat, vec2(1.0, 1.0)));
  vec4 middle = texture2D(patterns, onPattern(vFlat, vec2(6.0, 2.0)));
  float gust = mix(0.55, 1.35, 0.6 * broad.g + 0.4 * middle.g);
  // drawn out along the coast by the current (whole numbers again, see onPattern)
  float strands = ${simple ? 'middle.g' : 'texture2D(patterns, vec2(dot(vFlat, vec2(26.0, 9.0)), dot(vFlat, vec2(-4.0, 13.0))) / 1024.0).a'};
  float kelp = smoothstep(0.5, 0.85, 0.45 * middle.a + 0.4 * broad.a + 0.15 * strands) * smoothstep(0.2, 0.8, strands)
    * smoothstep(45.0, 95.0, s.away) * (1.0 - smoothstep(250.0, 430.0, s.away)) * (1.0 - s.breaks);

  // ------------------------------------------------ surface: slope, and roughness finer than a pixel
  float shallow = clamp(0.2 * s.depth, 0.12, 1.0);
  vec2 drift = wander(vFlat);
  ${tiles.map((_, k) => `vec4 w${k} = texture2D(waveTiles[${k}], ${placeOnTile(tiles, k, 'vFlat')});`).join('\n  ')}
  float choppy = gust * (1.0 - 0.6 * kelp) * mix(0.6, 1.0, shallow) * swell.w;
  float long0 = swell.w * ${shareOfTile(tiles, 0)};
  choppy *= clamp(1.0 + 0.4 * long0 * w0.r, 0.6, 1.5); // short waves crowd together on the crests of long ones, which is what makes swell visible from afar
  float shows = 1.0 + ${SWELL_SHOWS.more.toFixed(2)} * smoothstep(${SWELL_SHOWS.from.toFixed(1)}, ${SWELL_SHOWS.to.toFixed(1)}, far);
  vec2 rolling = long0 * shows / (1.0 + pow(far / ${WAVES_DISSOLVE.swell.toFixed(1)}, 2.0)) * w0.yz; // slope of the swell
  vec2 slope = vec2(0.0);
  float lost = long0 * long0 * (w0.a - dot(w0.yz, w0.yz));
  #if TILES > 2
    float long1 = swell.w * shallow;
    slope += long1 * w1.yz + choppy * (w2.yz + w3.yz);
    lost += long1 * long1 * (w1.a - dot(w1.yz, w1.yz)) + choppy * choppy * (w2.a - dot(w2.yz, w2.yz) + w3.a - dot(w3.yz, w3.yz));
    // close by, the same ripples once more: turned and four times smaller
    vec2 close = mat2(0.82, 0.57, -0.57, 0.82) * onTile(waveFrames[3], vFlat) * 4.0;
    slope += choppy * 0.3 * (1.0 - smoothstep(10.0, 80.0, far)) * texture2D(waveTiles[3], close).yz;
    float caps = whitecaps(w1.r, w2.r, gust);
  #else
    slope += choppy * w1.yz;
    lost += choppy * choppy * (w1.a - dot(w1.yz, w1.yz));
    float caps = whitecaps(0.6 * w0.r, 0.8 * w1.r, gust);
  #endif
  float single = 1.0 / (1.0 + pow(far / ${WAVES_DISSOLVE.others.toFixed(1)}, 2.0)); // share still seen as separate waves
  slope = slope * single + rolling;
  lost = mix(allRoughness * gust, lost, single * single);

  // ------------------------------------------------ From here on no texture may ask how far away the next pixel is
  if (s.away < -45.0) discard; // well inland
  Air air = airTo(ray);
  if (airHides(air)) { // in fog there is no need to know what it looks like
    gl_FragColor = vec4(throughAir(air, vec3(0.0)), 1.0);
    return;
  }

  // ------------------------------------------------ surf
  Surf w = Surf(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  vec4 foam = vec4(0.0); // share of the water under foam, bubbles in it, and how far the lace has moved
  vec2 way = vec2(0.0);  // that the waves run, one unit long
  if (coastal(s) > 0.0 || s.breaks > 0.01) {
    vec2 rise = beatSlope(vFlat, s);
    w = surfAt(vFlat, s, clamp(longest * length(rise), 0.004, 0.45));
    slope += w.change * rise;
    way = -rise / max(length(rise), 1e-6);
    foam = vec4(max(w.lace, 0.25 * s.breaks), s.milk, way * -w.sway);
  }
  foam = remembered(vFlat, foam, grain);
  float raining = wetNow.z;
  ${simple ? '' : `if (raining > 0.0 && far < ${RAIN.rings[1]!.toFixed(1)}) {
    slope += 0.3 * raining * (1.0 - smoothstep(${RAIN.rings[0]!.toFixed(1)}, ${RAIN.rings[1]!.toFixed(1)}, far)) * (ringSlope(vFlat * 4.0, wetNow.w) + ringSlope(vFlat * 3.0 + 0.5, wetNow.w));
  }`}
  float rough = ${RIPPLE_ROUGHNESS.toFixed(4)} * gust + 0.5 * max(lost, 0.0) + 0.03 * max(foam.r, w.white) + ${RAIN.rough.toFixed(3)} * raining;

  vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
  float facing = dot(normal, -look);
  normal = normalize(normal - look * max(0.0, 0.03 - facing)); // a wave cannot show its far side
  facing = max(dot(normal, -look), 0.02);

  // ------------------------------------------------ light coming up out of the water
  vec3 sun = sunlight * sunReaches(vPoint);
  vec3 daylight = (sun * max(skySun.y, 0.0) + skylight) * 0.31830989; // leaving a flat white card
  vec3 deep = mix(${rgb(DEEP_WATER)}, ${rgb(KELP)}, 0.75 * kelp) * daylight;
  float milk = clamp(max(0.6 * s.milk, foam.g * (0.35 + 0.4 * s.milk)), 0.0, 1.0);
  deep = mix(deep, ${rgb(MILKY_WATER)} * daylight, milk);
  // sunlight shines through the thin tops of waves between the eye and the sun, most of all where they are about to break
  float through = max(0.0, dot(look.xz, skySun.xz)) * clamp(0.3 * vPoint.y + 0.3 * w.height + 1.5 * max(0.0, dot(look.xz, slope)), 0.0, 1.0);
  deep += ${rgb(MILKY_WATER)} * daylight * 0.36 * through;

  float bent = sqrt(1.0 - 0.565 * (1.0 - look.y * look.y)); // how steeply the line of sight goes on under water
  float under = s.depth;
  vec3 floorLight = vec3(0.0);
  if (s.depth < 25.0) { // deeper down it cannot be seen
    float weeds = 0.6 * textureLod(patterns, onPattern(vFlat, vec2(16.0, 6.0)), log2(max(8.5 * grain, 1.0))).g + 0.4 * middle.g;
    float reef = 1.0 - smoothstep(0.3, 0.8, weeds - 0.05 * s.depth);
    floorLight = mix(${rgb(SAND)}, ${rgb(REEF)}, reef) * daylight;
  }
  float contact = 0.0;
  ${simple ? '' : /* glsl */ `
  if (landKnown > 0.5 && s.away < 260.0) { // further out the bottom is out of sight anyway
    vec2 at = gl_FragCoord.xy * landPixel;
    float here = ahead(gl_FragCoord.z); // not 1 / gl_FragCoord.w, which some drivers round and which then disagrees with the land
    float beyond = landAhead(at);
    if (beyond > here - 1.0 - 0.01 * here) { // otherwise something stands in front at the edge of this pixel
      beyond = max(beyond, here);
      // ripples bend the view of the bottom
      vec2 shift = slope * vec2(0.5, 0.25) * min(1.0, beyond - here) / max(here, 2.0);
      float shifted = landAhead(at + shift);
      if (shifted > here) { at += shift; beyond = shifted; }
      float real = 1.0 - smoothstep(180.0, 260.0, s.away);
      float seen = max(0.0, -look.y * far * (beyond / here - 1.0));
      under = mix(s.depth, seen, real);
      // the ground photo is good only at the edge of the water; further down it is just smeared outwards
      floorLight = mix(finite(textureLod(landColour, at, 0.0).rgb), floorLight, smoothstep(0.2, 1.6, seen));
      contact = real * (1.0 - smoothstep(0.0, 1.1, far * (beyond / here - 1.0) * max(0.35, -look.y)));
    }
  }`}
  // down with the daylight and back up to the eye. Bubbles and sand in the water hide the bottom
  vec3 kept = exp(-(${rgb(WATER_LOSS)} + 0.55 * milk) * under * (1.0 + 1.0 / bent));
  vec3 water = deep * (1.0 - kept) + floorLight * kept;

  // ------------------------------------------------ light mirrored by the surface
  vec3 bounce = reflect(look, normal);
  bounce.y = abs(bounce.y) + 1.6 * sqrt(rough) * (1.0 - facing); // the facets we see lean towards us
  float mirror = mirrored(facing, rough);
  bounce = normalize(bounce);
  vec3 cliffs = ${rgb(MIRRORED.colour)} * daylight;
  vec3 colour = mix(water, mix(skyColour(bounce), cliffs, ${MIRRORED.most.toFixed(2)} * behindLand(vFlat, bounce, s)), mirror) + glitter(sun, look, slope, rough, facing);
  colour += ${rgb(RAIN.crowns)} * daylight * raining; // countless little crowns of drops, too small to be seen one by one

  // ------------------------------------------------ foam
  float edge = (1.0 - smoothstep(-1.0, 6.0, s.line)) * (0.3 + 0.7 * s.open); // water worrying at the rocks
  float hit = exp(-3.0 * w.phase);
  float amount = max(foam.r, max(edge * (0.35 + 0.5 * hit), contact * (0.6 + 0.4 * hit)));
  amount = max(amount, 0.6 * caps * smoothstep(20.0, 120.0, s.away) * (1.0 - kelp));
  if (max(amount, w.white) > 0.01) {
    vec2 stretched = vFlat + foam.ba + 9.0 * (middle.ga - 0.5); // drawn out here and pushed together there
    float pattern = lacePattern(stretched, acrossX, acrossY, grain);
    float cover = laced(amount, pattern, grain);
    float tilt = 0.0, open = 1.0; // of its lumps towards the sun, and how much of the sky they see
    if (w.white > 0.0) { // white water boils: lumps that catch the light on the side of the sun
      float since = (w.phase - step(0.5, w.phase)) * ${PERIOD.toFixed(3)}; // seconds since the front came by, or below 0 until it does
      vec2 boil = vFlat - way * ${WHITE.thrown.toFixed(1)} * since;
      float lumps = lumpy(boil, acrossX, acrossY, grain);
      float torn = mix(0.2, 0.7, smoothstep(0.2, 2.0, grain));
      cover = max(cover, smoothstep(1.0 - 1.25 * w.white - torn, 1.0 - 1.25 * w.white + torn, lumps) * min(1.0, 4.0 * w.white));
      ${simple ? '' : 'tilt = 0.45 * w.white * (lumps - lumpy(boil + 0.5 * skySun.xz, acrossX, acrossY, grain)) * length(skySun.xz) * (1.0 - smoothstep(0.4, 3.0, grain));'}
      // the lace under it gives it broad blotches, or one would see the small lumps repeat
      open = mix(1.0, 0.6 + 0.3 * lumps + 0.4 * pattern, w.white);
      pattern = mix(pattern, 0.5 * (pattern + lumps), w.white);
    }
    // light goes to and fro in foam, so the side away from the sun is bright too
    float direct = max(0.6 * max(skySun.y, 0.0) + 0.4 * max(dot(normal, skySun), 0.0) + tilt, 0.0);
    vec3 white = ${rgb(FOAM)} * (sun * direct * mix(1.0, open, 0.6) + skylight * open) * 0.31830989 * (0.86 + 0.2 * pattern);
    colour = mix(colour, white, clamp(cover, 0.0, 1.0));
  }

  gl_FragColor = vec4(throughAir(air, colour), 1.0);
}`;
