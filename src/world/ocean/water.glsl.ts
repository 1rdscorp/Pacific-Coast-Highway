/** Shader code for the look of the water: what it reflects, what shows through it, and foam. */
import { HAZE_GLSL } from '../atmosphere/haze';
import { SKY_GLSL } from '../atmosphere/SkyDome';
import type { Rgb } from '../atmosphere/skyModel';
import { DEEP_WATER, FOAM, KELP, MILKY_WATER, REEF, RIPPLE_ROUGHNESS, SAND, WATER_LOSS, WAVES_DISSOLVE, type WaveTileInfo } from './seaSettings';
import { placeOnTile, WAVES_GLSL } from './waves.glsl';

const rgb = (c: Rgb): string => `vec3(${c.map((v) => v.toFixed(5)).join(', ')})`;

const OPTICS_GLSL = /* glsl */ `
uniform vec3 sunlight; // on a surface facing the sun
uniform vec3 daylight; // light leaving a flat white card: sun and sky together
uniform float allRoughness; // of all wave tiles together

/** Share of light mirrored by water that is rough inside one pixel (Bruneton and others, 2010). */
float mirrored(float facing, float rough) {
  float s = sqrt(rough);
  return 0.02 + 0.98 * pow(1.0 - facing, 5.0 * exp(-2.69 * s)) / (1.0 + 22.7 * s * sqrt(s));
}

/** Sunlight thrown at the eye by the countless small facets that happen to face the right way. */
vec3 glitter(vec3 look, vec2 slope, float rough, float facing) {
  vec3 h = normalize(skySun - look);
  if (h.y < 0.05) return vec3(0.0);
  vec2 off = -h.xz / h.y - slope;
  float share = exp(-0.5 * dot(off, off) / rough) / (6.2831853 * rough);
  float f = 0.02 + 0.98 * pow(1.0 - max(dot(h, skySun), 0.0), 5.0);
  float y2 = h.y * h.y;
  return min(sunlight * (f * share / (4.0 * y2 * y2 * max(facing, 0.12))), vec3(60.0));
}

/** Foam covering the given share of the water: a lace of holes from nearby, an even tint from afar. */
float foamCover(float amount, float pattern, float blur) {
  float edge = mix(0.1, 1.0, blur);
  return smoothstep(1.0 - amount - edge, 1.0 - amount + edge, pattern) * min(1.0, 5.0 * amount);
}`;

const LAND_GLSL = /* glsl */ `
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
${WAVES_GLSL}
${OPTICS_GLSL}
${simple ? '' : LAND_GLSL}
varying vec3 vPoint;
varying vec2 vFlat;

void main() {
  vec3 ray = vPoint - cameraPosition;
  float far = length(ray);
  vec3 look = ray / far;
  vec2 shore = texture2D(shoreMap, onShore(vFlat)).rg;
  if (shore.x < -45.0) discard; // well inland
  float depth = max(floorDepth(shore.x), 0.0);

  // ------------------------------------------------ patches: gusts, kelp
  vec4 broad = texture2D(patterns, onPattern(vFlat, vec2(1.0, 1.0)));
  vec4 middle = texture2D(patterns, onPattern(vFlat, vec2(6.0, 2.0)));
  float gust = mix(0.55, 1.35, 0.6 * broad.g + 0.4 * middle.g);
  // drawn out along the coast by the current (whole numbers again, see onPattern)
  float strands = texture2D(patterns, vec2(dot(vFlat, vec2(26.0, 9.0)), dot(vFlat, vec2(-4.0, 13.0))) / 1024.0).a;
  float kelp = smoothstep(0.52, 0.8, 0.5 * middle.a + 0.4 * broad.a + 0.1 * strands) * smoothstep(0.25, 0.75, strands)
    * smoothstep(45.0, 95.0, shore.x) * smoothstep(430.0, 250.0, shore.x);

  // ------------------------------------------------ surface: slope, and roughness finer than a pixel
  float shallow = clamp(0.2 * depth, 0.12, 1.0);
  vec2 drift = wander(vFlat);
  ${tiles.map((_, k) => `vec4 w${k} = texture2D(waveTiles[${k}], ${placeOnTile(tiles, k, 'vFlat')});`).join('\n  ')}
  float choppy = gust * (1.0 - 0.6 * kelp) * mix(0.6, 1.0, shallow);
  vec2 slope = shallow * w0.yz;
  float lost = shallow * shallow * (w0.a - dot(w0.yz, w0.yz));
  #if TILES > 2
    slope += shallow * w1.yz + choppy * (w2.yz + w3.yz);
    lost += shallow * shallow * (w1.a - dot(w1.yz, w1.yz)) + choppy * choppy * (w2.a - dot(w2.yz, w2.yz) + w3.a - dot(w3.yz, w3.yz));
    // close by, the same ripples once more: turned and four times smaller
    vec2 close = mat2(0.82, 0.57, -0.57, 0.82) * onTile(waveFrames[3], vFlat) * 4.0;
    slope += choppy * 0.3 * smoothstep(80.0, 10.0, far) * texture2D(waveTiles[3], close).yz;
    float crest = 2.2 * w1.r + 7.4 * w2.r; // 1 = usual height of the waves
  #else
    slope += choppy * w1.yz;
    lost += choppy * choppy * (w1.a - dot(w1.yz, w1.yz));
    float crest = 1.4 * w0.r + 6.0 * w1.r;
  #endif
  float single = 1.0 / (1.0 + pow(far / ${WAVES_DISSOLVE.toFixed(1)}, 2.0)); // share still seen as separate waves
  slope *= single;
  lost = mix(allRoughness * gust, lost, single * single);
  float rough = ${RIPPLE_ROUGHNESS.toFixed(4)} * gust + 0.5 * max(lost, 0.0);

  // ------------------------------------------------ surf
  Surf surf = Surf(0.0, 0.0, 0.0, 0.0);
  if (shore.x < 200.0) {
    surf = surfAt(vFlat, shore);
    vec2 cell = vec2(9.0, 0.0);
    vec2 outward = vec2(textureLod(shoreMap, onShore(vFlat + cell.xy), 0.0).r - textureLod(shoreMap, onShore(vFlat - cell.xy), 0.0).r,
                        textureLod(shoreMap, onShore(vFlat + cell.yx), 0.0).r - textureLod(shoreMap, onShore(vFlat - cell.yx), 0.0).r);
    slope += surf.slope * outward / max(length(outward), 4.0);
    rough += 0.03 * surf.wash;
  }

  vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
  float facing = dot(normal, -look);
  normal = normalize(normal - look * max(0.0, 0.03 - facing)); // a wave cannot show its far side
  facing = max(dot(normal, -look), 0.02);

  // ------------------------------------------------ light coming up out of the water
  vec3 deep = mix(${rgb(DEEP_WATER)}, ${rgb(KELP)}, 0.85 * kelp) * daylight;
  float milk = clamp(0.8 * surf.wash + 0.5 * surf.roller + 0.35 * smoothstep(30.0, 4.0, shore.x) * shore.y, 0.0, 1.0);
  deep = mix(deep, ${rgb(MILKY_WATER)} * daylight, 0.55 * milk);
  // sunlight shines through the thin tops of waves between the eye and the sun
  float through = max(0.0, dot(look.xz, skySun.xz)) * clamp(0.35 * vPoint.y + 0.6 * surf.height, 0.0, 1.0);
  deep += ${rgb(MILKY_WATER)} * daylight * 0.35 * through;

  float bent = sqrt(1.0 - 0.565 * (1.0 - look.y * look.y)); // how steeply the line of sight goes on under water
  float under = depth;
  float reef = smoothstep(0.75, 0.35, 0.6 * texture2D(patterns, onPattern(vFlat, vec2(16.0, 6.0))).g + 0.4 * middle.g - 0.05 * depth);
  vec3 floorLight = mix(${rgb(SAND)}, ${rgb(REEF)}, reef) * daylight;
  float contact = 0.0;
  ${simple ? '' : /* glsl */ `
  if (landKnown > 0.5 && shore.x < 260.0) { // further out the bottom is out of sight anyway
    vec2 at = gl_FragCoord.xy * landPixel;
    float here = ahead(gl_FragCoord.z); // not 1 / gl_FragCoord.w, which some drivers round and which then disagrees with the land
    float beyond = landAhead(at);
    if (beyond > here - 1.0 - 0.01 * here) { // otherwise something stands in front at the edge of this pixel
      beyond = max(beyond, here);
      // ripples bend the view of the bottom
      vec2 shift = slope * vec2(0.5, 0.25) * min(1.0, beyond - here) / max(here, 2.0);
      float shifted = landAhead(at + shift);
      if (shifted > here) { at += shift; beyond = shifted; }
      float real = smoothstep(260.0, 180.0, shore.x);
      float seen = max(0.0, -look.y * far * (beyond / here - 1.0));
      under = mix(depth, seen, real);
      // the ground photo is good only at the edge of the water; further down it is just smeared outwards
      floorLight = mix(textureLod(landColour, at, 0.0).rgb, floorLight, smoothstep(0.2, 1.6, seen));
      contact = real * smoothstep(1.4, 0.0, far * (beyond / here - 1.0) * max(0.35, -look.y));
    }
  }`}
  vec3 kept = exp(-${rgb(WATER_LOSS)} * under * (1.0 + 1.0 / bent)); // down with the daylight and back up to the eye
  vec3 water = deep * (1.0 - kept) + floorLight * kept;

  // ------------------------------------------------ light mirrored by the surface
  vec3 bounce = reflect(look, normal);
  bounce.y = abs(bounce.y) + 1.6 * sqrt(rough) * (1.0 - facing); // the facets we see lean towards us
  float mirror = mirrored(facing, rough);
  vec3 colour = mix(water, skyColour(normalize(bounce)), mirror) + glitter(look, slope, rough, facing);

  // ------------------------------------------------ foam
  vec2 laceAt = onPattern(vFlat, vec2(70.0, 19.0));
  float blur = clamp(0.35 * log2(max(length(fwidth(laceAt)) * 40.0, 1.0)), 0.0, 1.0); // holes in the lace are 1/20 of a tile
  vec4 lace = texture2D(patterns, laceAt + 0.02 * slope + vec2(0.004, 0.003) * time);
  vec4 fine = texture2D(patterns, onPattern(vFlat, vec2(190.0, -77.0)) - vec2(0.011, 0.006) * time);
  float pattern = mix(0.62 * lace.r + 0.38 * fine.r, 0.5, 0.6 * blur);
  float edge = smoothstep(10.0, -2.0, shore.x) * (0.35 + 0.65 * shore.y); // water worrying at the rocks
  float amount = max(0.92 * surf.wash, max(edge * (0.45 + 0.5 * surf.wash), contact * (0.55 + 0.45 * middle.g)));
  float caps = smoothstep(2.2, 3.6, crest + 1.3 * (gust - 1.0)) * smoothstep(20.0, 120.0, shore.x) * (1.0 - kelp);
  float foam = max(foamCover(max(amount, 0.62 * caps), pattern, blur), foamCover(0.95 * surf.roller, 0.5 * pattern + 0.5 * fine.g, blur));
  float lit = 0.35 + 0.65 * clamp(dot(normal, skySun) / max(skySun.y, 0.05), 0.0, 1.6);
  colour = mix(colour, ${rgb(FOAM)} * daylight * lit * (0.82 + 0.18 * fine.b), clamp(foam, 0.0, 1.0));

  gl_FragColor = vec4(throughHaze(colour, ray), 1.0);
}`;
