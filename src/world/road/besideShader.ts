/**
 * The ground beside the asphalt (GLSL): gravel where people stop, and elsewhere a strip of dirt that is now wide and now narrow, and then the grass and earth of the
 * land. It uses the scans of the terrain, laid out as the terrain lays them, and the colour that the land has on the aerial photo: so one goes over into the other.
 */
import { ramp, repeats, vec3 } from '../terrain/glsl';
import { LOOK as GROUND, SCANS } from '../terrain/groundLook';
import { LAYER } from '../terrain/groundRules';
import { f, rgb } from './glsl';
import { LOOK } from './roadLook';

const { gravel, track, verge } = LOOK;
const { low, ownColour } = GROUND;

const scan = (name: 'gravel' | 'drygrass' | 'greengrass'): string => {
  const { tile, turn, mean, contrast, bumps, hues, paint } = SCANS[name];
  return `soil(${LAYER[name]}.0, ${repeats(tile, turn)}, ${vec3(mean)}, ${vec3(paint)}, vec3(${[contrast, bumps, hues].map(f).join(', ')}))`;
};

export const BESIDE_GLSL = /* glsl */ `
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
// Metres of bare ground beside the asphalt before plants begin.
float bareStrip() {
  float narrow = mix(${f(verge.strip[0])}, ${f(verge.strip[1])}, smoothstep(0.25, 0.75, 0.65 * mid.r + 0.35 * fine.b));
  return narrow + 60.0 * smoothstep(0.45, 0.9, vBare + 0.5 * (mid.g - 0.5));
}

#ifndef ROAD_SIMPLE
struct Soil { vec3 tint; vec3 paint; vec2 bump; float rough; float high; };

// One scan of the terrain, seen from above. 'look' is contrast, bumps and hues, as in groundLook.ts.
Soil soil(float layer, mat2 m, vec3 mean, vec3 paint, vec3 look) {
  vec2 gx = m * placeX, gy = m * placeY;
  vec3 tint = textureGrad(uScanColor, vec3(m * vPlace, layer), gx, gy).rgb / mean;
  tint = mix(vec3(dot(tint, vec3(1.0 / 3.0))), tint, look.z);
  tint = max(vec3(0.08), 1.0 + (tint - 1.0) * look.x);
  vec3 n = textureGrad(uScanNormal, vec3(m * vPlace, layer), gx, gy).rgb;
  vec2 push = (n.xy * 2.0 - 1.0) * look.y * m / length(m[0]); // along the axes of the map
  push = vec2(dot(push, vec2(-vAlong.y, vAlong.x)), dot(push, vAlong)); // and along those of the road
  return Soil(mix(vec3(1.0), tint, uDetail), paint, push * uDetail, n.b, clamp(0.5 * tint.g, 0.0, 1.0));
}
#endif

// 'past' is how many metres beyond the edge of the asphalt we are.
Layer besideLayer(float past) {
  Layer o;
  float strip = bareStrip();
  float width = vRoad.w - vRoad.z;
  // tyres press two smooth tracks into the wider pullouts; they follow its outline
  float fromTrack = side - vRoad.z - 0.32 * width + 0.7 * (broad.b - 0.5) + 0.3 * (mid.r - 0.5);
  float tracks = exp(-pow2((fromTrack + 0.8) / 0.28)) + exp(-pow2((fromTrack - 0.8) / 0.28));
  tracks *= smoothstep(1.8, 3.5, width) * (0.4 + 0.9 * mid.g);
  if (uByway > 1.5) tracks = exp(-pow2((side - ${f(track.wheels)} + 0.2 * (broad.b - 0.5) + 0.15 * (mid.r - 0.5)) / 0.34)) * (0.7 + 0.5 * mid.g);
  // light and dark patches, but none at the outer edge, where the terrain carries the gravel on
  float patchy = 0.45 * (broad.r - 0.5) + 0.5 * (mid.r - 0.5) + 0.3 * (fine.r - 0.5) + 0.12 * tracks;
  float tone = 1.0 + patchy * (1.0 - smoothstep(0.0, 1.8, vFlags.z));
  // off the shoulder it is dirt with a few stones, and darker
  tone *= mix(${f(verge.dirt)}, 1.0, smoothstep(0.3, 0.8, vBare));
  vec3 paint = mix(land.rgb, ${rgb(gravel.colour)}, 0.85) * tone;
  if (uByway > 1.5) {
    // packed earth, a little darker where tyres run, and with some dry grass between them
    paint = mix(land.rgb, ${rgb(track.colour)}, 0.8) * (1.0 + 0.8 * patchy) * (1.0 - 0.16 * tracks);
    paint = mix(paint, land.rgb * 0.9, 0.55 * (1.0 - smoothstep(0.12, 0.42, side + 0.25 * (fine.b - 0.5))) * smoothstep(0.4, 0.7, mid.r + 0.3 * (fine.g - 0.5)));
  }
  #ifdef ROAD_SIMPLE
    vec3 stones = TILE(uGravel, ${f(gravel.tile)}).rgb / ${rgb(gravel.mean)};
    o.high = clamp(0.5 * stones.g, 0.0, 1.0);
    float grown = smoothstep(-0.15, 0.15, past - strip + 0.8 * (o.high - 0.5));
    // grass wears the grain and the colour that it has on the land beside it (terrain/groundShaderLow.ts), or one would see where that begins
    const mat2 GRAIN = ${repeats(low.groundTile, low.groundTurn)};
    float blades = 2.0 * textureGrad(uGrain, GRAIN * vPlace, GRAIN * placeX, GRAIN * placeY).g;
    vec3 grass = mix(${vec3(SCANS.drygrass.paint)}, ${vec3(SCANS.greengrass.paint)}, smoothstep(0.15, 0.75, land.a));
    float own = ${f(ownColour.amount)} * uDetail * (1.0 - ${ramp(ownColour.gone, 'length(vHazeRay)')});
    grass = mix(land.rgb, grass * dot(land.rgb, LUMA) / dot(grass, LUMA), own) * mix(1.0, blades, ${f(low.contrast)} * uDetail);
    o.colour = mix(mix(stones, vec3(1.0), 0.55 * tracks) * paint, grass, grown);
    o.rough = ${f(gravel.roughness)};
    o.bump = vec2(0.0);
  #else
    Soil bare = ${scan('gravel')};
    o.high = bare.high;
    o.colour = mix(bare.tint, vec3(1.0), 0.55 * tracks) * paint;
    o.rough = ${f(gravel.roughness)} + 0.15 * (bare.rough - 0.5);
    o.bump = bare.bump * (1.0 - 0.7 * tracks);
    // the first blades stand between the stones
    float reach = past - strip + 0.5 * (0.5 - bare.high) + 0.5 * (fine.a - 0.5);
    if (reach > -0.2) {
      bool green = land.a + 0.7 * (mid.r - 0.5) + 0.3 * (fine.g - 0.5) > 0.5;
      Soil grass;
      if (green) grass = ${scan('greengrass')};
      else grass = ${scan('drygrass')};
      float grown = smoothstep(-0.2, 0.25, reach + 0.6 * (grass.high - 0.5));
      vec3 own = mix(land.rgb, grass.paint * dot(land.rgb, LUMA) / dot(grass.paint, LUMA), ${f(ownColour.amount)});
      o.colour = mix(o.colour, own * grass.tint * (0.8 + 0.4 * fine.r), grown);
      o.rough = mix(o.rough, 0.95, grown);
      o.bump = mix(o.bump, grass.bump, grown);
      o.high = mix(o.high, grass.high, grown);
    }
  #endif
  // the asphalt ends in a step as high as a thumb, and its shade lies on the ground
  o.colour *= 1.0 - 0.5 * (1.0 - smoothstep(0.0, 0.07, past)) * (1.0 - smoothstep(0.02, 0.06, pixel.x));
  o.grain = 1.0;
  o.shine = 1.0;
  o.broken = 0.0;
  o.porous = 1.0;
  return o;
}`;
