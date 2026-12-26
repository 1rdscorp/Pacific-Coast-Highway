/** The two shaders that paint the picture of the whole sky, and the one line that reads it. What they do is told in SkyMap.ts. */
import { CLOUD_FIELD_GLSL, CLOUD_LIGHT_GLSL, DECK, MISTY } from './clouds.glsl';
import { HAZE_PHASE_GLSL } from './haze';
import { HILL_SHADE_GLSL } from './Hills';
import { INSIDE } from './layers';
import { CLOUD_HEIGHTS, SKY_BLOCK_COUNT, SKY_BLOCKS, SKY_COLUMNS, SKY_ROWS } from './skyModel';
import { SKY_DIRECTION_GLSL, SKY_PLACE_GLSL } from './skyPlace';

/**
 * How the light of the night sky itself and that over the towns up the coast grow towards the horizon: a sum of `high` and `low`, which falls to 37% where the sine of the height is
 * one part in `falls`. The towns fill the sky to so many radians on either side.
 */
export const AIRGLOW = { high: 1, low: 0.5, falls: 5 };
export const TOWNS = { high: 0.6, low: 9, falls: 7, wide: 0.5 };
/** Thin ice throws light forwards, and a little of it to all sides. */
const ICE = { forwards: 0.75, share: 0.6 };
/** High clouds hang above most of the air. So much of the sky's light comes from behind them, at most. */
const BEHIND = 0.4;

/**
 * `skyColour(direction)`: colour of the sky with its clouds, and with the fog that lies above the eye, without the discs of sun and moon. The direction is one unit long; below the horizon
 * the sky stays as it is at the horizon.
 */
export const SKY_GLSL = /* glsl */ `
#ifndef SKY_COLOUR
#define SKY_COLOUR
uniform sampler2D skyMap;
uniform vec3 skySun; // towards the sun, or towards the moon at night
uniform vec4 skyFog; // light of the fog above the eye, and how thick that is, as an optical depth
${SKY_PLACE_GLSL}
float skyFogOpen(vec3 dir) { return exp(-skyFog.a / (max(dir.y, 0.0) + 0.02)); }
vec3 skyColour(vec3 dir) {
  vec3 sky = textureLod(skyMap, skyPlace(dir), 0.0).rgb;
  return skyFog.a > 0.0 ? mix(skyFog.rgb * (${INSIDE.ahead.toFixed(2)} + ${INSIDE.up.toFixed(2)} * max(dir.y, 0.0)), sky, skyFogOpen(dir)) : sky;
}
#endif`;

const ROW_GLSL = /* glsl */ `
const float ROWS = ${SKY_ROWS}.0, BLOCKS = ${SKY_BLOCK_COUNT}.0, TURN = 6.2831853;`;

/** First step: the light of sun, moon and night all round the compass, in the blocks of rows of SkyTable. */
export const ringShader = /* glsl */ `
${HAZE_PHASE_GLSL}
${ROW_GLSL}
uniform highp sampler2D sunOlder, sunNewer, moonOlder, moonNewer;
uniform vec2 shares;            // how far each has come from the older table to the newer
uniform vec3 sunAt, moonAt;     // towards them
uniform vec3 sunPower, moonPower;
uniform float byMoon;           // 1 when the moon is the light that the glow and the clouds go by
uniform vec3 airglow;
uniform vec4 town;              // light over the towns up the coast (rgb), as it is 45 degrees high, and their direction, radians

/** Between two columns of a table, and between two tables. */
vec3 entry(highp sampler2D older, highp sampler2D newer, float share, float column, int row) {
  int i = int(min(column, ${(SKY_COLUMNS - 1.001).toFixed(3)}));
  vec3 a = mix(texelFetch(older, ivec2(i, row), 0).rgb, texelFetch(older, ivec2(i + 1, row), 0).rgb, column - float(i));
  vec3 b = mix(texelFetch(newer, ivec2(i, row), 0).rgb, texelFetch(newer, ivec2(i + 1, row), 0).rgb, column - float(i));
  return mix(a, b, share);
}
float columnFrom(float azimuth, vec3 body) {
  float away = abs(mod(azimuth - atan(body.z, body.x) + 0.5 * TURN, TURN) - 0.5 * TURN);
  return away / (0.5 * TURN) * ${(SKY_COLUMNS - 1).toFixed(1)};
}
void main() {
  int y = int(gl_FragCoord.y), block = y / ${SKY_ROWS}, row = y - block * ${SKY_ROWS};
  float azimuth = vUv.x * TURN;
  float height = float(row) / (ROWS - 1.0);
  height *= height * 0.25 * TURN;
  vec3 dir = vec3(cos(height) * cos(azimuth), sin(height), cos(height) * sin(azimuth));
  float fromSun = columnFrom(azimuth, sunAt), fromMoon = columnFrom(azimuth, moonAt);
  #define SUN(where) (sunPower * entry(sunOlder, sunNewer, shares.x, fromSun, where))
  #define MOON(where) (moonPower * entry(moonOlder, moonNewer, shares.y, fromMoon, where))
  vec3 light;
  if (block == ${SKY_BLOCKS.air}) {
    // the glow around the body that is not the main light is smooth enough for this small table
    int haze = row + ${SKY_BLOCKS.haze * SKY_ROWS};
    float aside = (mod(azimuth - town.w + 0.5 * TURN, TURN) - 0.5 * TURN) / ${TOWNS.wide.toFixed(2)};
    light = SUN(row) + MOON(row) + airglow * (${AIRGLOW.high.toFixed(2)} + ${AIRGLOW.low.toFixed(2)} * exp(-${AIRGLOW.falls.toFixed(1)} * dir.y))
      + town.rgb * exp(-aside * aside) * (${TOWNS.high.toFixed(2)} + ${TOWNS.low.toFixed(2)} * exp(-${TOWNS.falls.toFixed(1)} * dir.y))
      + mix(MOON(haze) * hazePhase(dot(dir, moonAt)), SUN(haze) * hazePhase(dot(dir, sunAt)), byMoon);
  } else light = mix(SUN(y), MOON(y), byMoon);
  gl_FragColor = vec4(light, 1.0);
}`;

/** Second step: the round picture, with clouds. */
export const mapShader = /* glsl */ `
${HAZE_PHASE_GLSL}
${ROW_GLSL}
${SKY_DIRECTION_GLSL}
${HILL_SHADE_GLSL}
${CLOUD_FIELD_GLSL}
${CLOUD_LIGHT_GLSL}
uniform sampler2D ring, cloudsOlder, cloudsNewer;
uniform sampler2D milkyMap;  // see milkyWay.ts
uniform float milkyWay;     // how bright it is, 0 by day
uniform mat3 toGalaxy;
uniform float cloudsShare;  // how far the clouds have come from the older picture to the newer
uniform vec3 eye;          // map position
uniform vec3 mainAt;       // to the sun or the moon
uniform vec3 airDepth;     // light that is lost on the way up to the high clouds, straight overhead
uniform vec3 shade;        // light of the sky on clouds, from all sides
uniform vec3 deck;         // brightness of the closed deck overhead
uniform vec3 mist;         // and of the mist under it, straight ahead
uniform float glow;        // how bright the sky can get at most, where a white wall in the sun is 1

/** Averaged over neighbouring pixels: small clouds have edges finer than those. */
vec4 lowClouds(sampler2D clouds) {
  vec2 away = 0.5 / vec2(textureSize(clouds, 0));
  return 0.25 * (texture2D(clouds, vUv + away) + texture2D(clouds, vUv - away) + texture2D(clouds, vUv + away * vec2(1.0, -1.0)) + texture2D(clouds, vUv + away * vec2(-1.0, 1.0)));
}
vec3 block(int which, vec2 at) { return texture2D(ring, vec2(at.x, (float(which) * ROWS + 0.5 + at.y) / (ROWS * BLOCKS))).rgb; }
void main() {
  vec3 dir = skyDirection(vUv);
  vec2 at = vec2(atan(dir.z, dir.x) / TURN, sqrt(asin(min(dir.y, 1.0)) * 0.63661977) * (ROWS - 1.0));
  float c = dot(dir, mainAt);
  float pixel = length(fwidth(dir)); // radians
  vec3 sky = block(${SKY_BLOCKS.air}, at) + block(${SKY_BLOCKS.haze}, at) * hazePhase(c);
  vec3 kept = exp(-airDepth / (dir.y + 0.04)); // low above the horizon light comes through far more air
  if (milkyWay > 0.0) {
    vec3 galactic = toGalaxy * dir;
    vec2 milky = texture2D(milkyMap, vec2(atan(galactic.y, galactic.x) / TURN + 0.5, asin(clamp(galactic.z, -1.0, 1.0)) / 3.1415927 + 0.5)).rg;
    sky += milkyWay * milky.r * kept * mix(vec3(0.94, 1.0, 1.1), vec3(1.12, 1.0, 0.8), milky.g); // the middle is a little yellow
  }
  float open = 1.0;
  if (cloudKinds.x > 0.0) {
    float way = wayUp(dir, ${CLOUD_HEIGHTS.high.toFixed(1)}, eye.y);
    float veil = 1.0 - exp(-highCloud(eye.xz + dir.xz * way, way * pixel / (dir.y + 0.03)) / (dir.y + 0.25));
    open = 1.0 - veil;
    vec3 ice = block(${SKY_BLOCKS.highClouds}, at) * (${ICE.share.toFixed(2)} * lobe(c, ${ICE.forwards.toFixed(2)}) + ${(1 - ICE.share).toFixed(2)} * 0.0796 * 1.6) + 0.8 * shade;
    sky = sky * (1.0 - ${BEHIND.toFixed(2)} * veil * kept.g) + ice * veil * kept;
  }
  vec4 low = mix(lowClouds(cloudsOlder), lowClouds(cloudsNewer), cloudsShare);
  sky = sky * low.a + block(${SKY_BLOCKS.lowClouds}, at) * low.r + shade * low.g;
  if (cloudKinds.y > 0.0) { // far away the deck disappears in the mist
    float clear = exp(-wayUp(dir, max(${DECK.toFixed(1)}, eye.y + 60.0), eye.y) / ${MISTY.toFixed(1)});
    sky += mix(mist * (1.0 - low.a) * cloudKinds.y, deck * (low.b * (1.0 + 2.0 * dir.y) / 3.0), clear);
  }
  open *= low.a;
  // at dusk the glow is a hundred times brighter than the land. An eye that looks at both sees colours in it, and not plain white
  sky /= 1.0 + dot(sky, vec3(0.2126, 0.7152, 0.0722)) / glow;
  gl_FragColor = vec4(sky, open);
}`;
