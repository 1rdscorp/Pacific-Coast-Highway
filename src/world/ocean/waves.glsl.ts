/** Shader code for the shape of the water: the waves of the open sea from WaveTiles, and those that the coast shapes from surf.glsl.ts. */
import { NET_GLSL } from './SeaNet';
import type { WaveTileInfo } from './seaSettings';
import { SURF_GLSL } from './surf.glsl';

export const WAVES_GLSL = /* glsl */ `
${SURF_GLSL}
uniform sampler2D waveTiles[TILES];
uniform vec4 waveFrames[TILES];
uniform vec2 wind; // metres per second to the east and to the south

vec2 onTile(vec4 frame, vec2 p) { return vec2(dot(p, frame.xy), dot(p, vec2(-frame.y, frame.x))) + frame.zw; }

/** A slow, smooth wandering between -0.5 and 0.5 in both directions. */
vec2 wander(vec2 p) { return textureLod(patterns, onPattern(p, vec2(2.0, 1.0)), 5.0).ga - 0.5; }

/** Where the wind blows the tops off the waves, 0 to 1. Heights of the middle and of the short waves, metres, and how strong the gust is, 1 on average. */
float whitecaps(float middle, float short_, float gust) {
  float least = 3.7 - 0.16 * length(wind); // the harder it blows, the lower the waves that lose their tops
  return smoothstep(least, least + 1.2, 2.2 * middle + 7.4 * short_ + 1.3 * (gust - 1.0));
}
`;

/** Pixels of a wave tile per metre, as a GLSL number. */
const perMetre = (t: WaveTileInfo): string => (t.pixels / t.size).toFixed(4);
/** Where on tile k to look for a place p, in GLSL. Both stages must use this, or light and shape of the waves part ways. */
export const placeOnTile = (tiles: WaveTileInfo[], k: number, p: string): string =>
  `onTile(waveFrames[${k}], ${p}${tiles[k]!.wander ? ` + ${tiles[k]!.wander.toFixed(1)} * drift` : ''})`;
/** How much of the waves on tile k there are, in GLSL. Long ones feel the bottom first. */
export const shareOfTile = (tiles: WaveTileInfo[], k: number): string => (tiles[k]!.longest > 100 ? 'min(shallow, 1.0 - coastal(s))' : 'shallow');

export const seaVertexShader = (tiles: WaveTileInfo[]): string => /* glsl */ `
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
    Shore s = shoreAt(p, clamp(log2(gap * 0.125), 0.0, 6.0));
    float shallow = clamp(0.2 * s.depth, 0.1, 1.0);
    vec2 drift = wander(p);
    // blurring each tile to the size of the gap drops waves the net is too coarse for
    ${tiles.map((t, k) => (t.longest > 10 ? `y += swell.w * ${shareOfTile(tiles, k)} * textureLod(waveTiles[${k}], ${placeOnTile(tiles, k, 'p')}, max(0.0, log2(gap * ${perMetre(t)}))).r;` : '')).join('\n    ')}
    if (gap < 30.0 && coastal(s) > 0.0) y += surfAt(p, s, min(0.02 * gap, 0.4)).height * (1.0 - smoothstep(15.0, 30.0, gap));
    y -= 3.0 * smoothstep(12.0, 45.0, -s.away); // under the land, keep well below the ground
  }
  vPoint = vec3(p.x, y, p.y);
  vFlat = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(vPoint, 1.0);
}`;
