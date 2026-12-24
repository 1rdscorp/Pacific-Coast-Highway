/** Shader code for the shape of the water: open-sea waves from WaveTiles, and surf rolling in along the shore map. */
import { NET_GLSL } from './SeaNet';
import { SURF, type WaveTileInfo } from './seaSettings';

export const WAVES_GLSL = /* glsl */ `
uniform sampler2D waveTiles[TILES];
uniform vec4 waveFrames[TILES];
uniform sampler2D shoreMap;
uniform vec4 shoreFrame;
uniform sampler2D patterns; // see foamTexture.ts
uniform float time;

vec2 onTile(vec4 frame, vec2 p) { return vec2(dot(p, frame.xy), dot(p, vec2(-frame.y, frame.x))) + frame.zw; }
vec2 onShore(vec2 p) { return (p + shoreFrame.xy) * shoreFrame.zw; }
/**
 * Where to read the patterns: turned, and repeating every 1024 / length(turn) metres. Both numbers of a turn must be
 * whole: the origin of local positions jumps by 1024 m at a time, which then moves the pattern by whole repeats only.
 */
vec2 onPattern(vec2 p, vec2 turn) { return vec2(dot(p, turn), dot(p, vec2(-turn.y, turn.x))) / 1024.0; }

/** A slow, smooth wandering between -0.5 and 0.5 in both directions. */
vec2 wander(vec2 p) { return textureLod(patterns, onPattern(p, vec2(2.0, 1.0)), 5.0).ga - 0.5; }

/** Depth of the sea at a distance from the shore: the formula the map tool shapes the sea floor with. */
float floorDepth(float shore) {
  return shore > 0.0 ? 0.35 + shore * (0.055 + 0.00012 * shore) : 0.35 + 0.06 * shore;
}

struct Surf {
  float height; // of the water, metres
  float slope;  // rise per metre going out to sea
  float roller; // tumbling white water at the front of a breaking wave, 0..1
  float wash;   // foam left behind it, 0..1
};

/** Waves that slow down, line up with the shore and break. shore = distance and openness from the shore map. */
Surf surfAt(vec2 p, vec2 shore) {
  const float period = ${SURF.period.toFixed(2)};
  float depth = max(floorDepth(shore.x), 0.05);
  // further out, crests follow the broad line of the coast and not every rock
  float line = shore.x > 12.0 ? textureLod(shoreMap, onShore(p), min(log2(shore.x / 12.0), 4.0)).r : shore.x;
  // seconds until a wave at this point reaches the beach: distance over speed, added up. Its speed is sqrt(9.81 x depth),
  // which for a floor falling by 0.055 per metre adds up to 2 / (0.055 x sqrt(9.81)) = 11.6 times the growth of sqrt(depth)
  float arrival = line > 0.0 ? 11.6 * (sqrt(0.35 + 0.055 * line) - sqrt(0.35)) : 0.54 * line;
  float ragged = textureLod(patterns, onPattern(p, vec2(15.0, 6.0)), 2.0).a - 0.5;
  float beat = (time + arrival) / period + 1.6 * (textureLod(patterns, onPattern(p, vec2(2.0, 1.0)), 4.5).g - 0.5) + 0.07 * ragged;
  float number = floor(beat);
  float since = beat - number; // share of a period since the last crest went by
  // no two waves are alike, nor is one along its whole length
  vec2 stretch = onPattern(p, vec2(4.0, -1.0));
  const vec2 hop = vec2(0.317, 0.713);
  float last = textureLod(patterns, stretch + hop * number, 4.0).a;
  float next = textureLod(patterns, stretch + hop * (number + 1.0), 4.0).a;
  vec2 tall = ${SURF.height.toFixed(2)} * (0.25 + 1.3 * vec2(last, next)) * (0.3 + 0.7 * shore.y) * (1.0 + 0.8 * ragged);
  vec2 strain = tall / (0.78 * depth); // a wave breaks when it is taller than about 0.78 x the depth
  vec2 breaking = smoothstep(0.8, 1.15, strain);
  vec2 steep = smoothstep(0.35, 1.0, strain);
  tall = min(tall, vec2(0.62 * depth));

  // long and round out at sea, steep in front and drawn out behind once it feels the bottom
  float decay = mix(3.2, 7.0, steep.x);
  float back = exp(-decay * since);
  float width = mix(0.36, 0.085, steep.y);
  float rise = clamp((since - 1.0 + width) / width, 0.0, 1.0);
  float front = rise * rise * (3.0 - 2.0 * rise);
  float fade = smoothstep(${SURF.reach.toFixed(1)}, ${(SURF.reach * 0.45).toFixed(1)}, shore.x);
  float perMetre = 1.0 / (period * sqrt(9.81 * depth));

  Surf s;
  bool ahead = tall.y * front > tall.x * back;
  s.height = fade * (max(tall.x * back, tall.y * front) - 0.2 * tall.x);
  s.slope = fade * perMetre * (ahead ? tall.y * 6.0 * rise * (1.0 - rise) / width : -decay * tall.x * back);
  s.roller = fade * max(breaking.x * exp(-12.0 * since), breaking.y * smoothstep(1.0 - 0.6 * width, 1.0 - 0.25 * width, since));
  s.wash = fade * breaking.x * exp(-2.4 * since);
  return s;
}`;

/** Pixels of a wave tile per metre, as a GLSL number. */
const perMetre = (t: WaveTileInfo): string => (t.pixels / t.size).toFixed(4);
/** Where on tile k to look for a place p, in GLSL. Both stages must use this, or light and shape of the waves part ways. */
export const placeOnTile = (tiles: WaveTileInfo[], k: number, p: string): string =>
  `onTile(waveFrames[${k}], ${p}${tiles[k]!.wander ? ` + ${tiles[k]!.wander.toFixed(1)} * drift` : ''})`;

export const seaVertexShader = (tiles: WaveTileInfo[], simple: boolean): string => /* glsl */ `
${NET_GLSL}
${WAVES_GLSL}
varying vec3 vPoint; // on the moving surface, local metres
varying vec2 vFlat;  // the same point on calm water
void main() {
  float r = netRadius(position.y);
  vec2 p = cameraPosition.xz + position.xz * r;
  float gap = max(netSpacing(r), 0.2);
  float y = 0.0;
  if (gap < 60.0) {
    vec2 shore = textureLod(shoreMap, onShore(p), clamp(log2(gap * 0.125), 0.0, 6.0)).rg;
    float shallow = clamp(0.2 * floorDepth(shore.x), 0.1, 1.0);
    vec2 drift = wander(p);
    // blurring each tile to the size of the gap drops waves the net is too coarse for
    ${tiles.map((t, k) => (t.longest > 10 ? `y += shallow * textureLod(waveTiles[${k}], ${placeOnTile(tiles, k, 'p')}, max(0.0, log2(gap * ${perMetre(t)}))).r;` : '')).join('\n    ')}
    ${simple ? '' : 'if (abs(shore.x) < 200.0 && gap < 12.0) y += surfAt(p, shore).height * smoothstep(12.0, 6.0, gap);'}
    y -= 3.0 * smoothstep(12.0, 45.0, -shore.x); // under the land, keep well below the ground
  }
  vPoint = vec3(p.x, y, p.y);
  vFlat = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(vPoint, 1.0);
}`;
