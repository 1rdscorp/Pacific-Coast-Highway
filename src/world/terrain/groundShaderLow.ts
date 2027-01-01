/**
 * Fragment shader for the ground on Low: two texture lookups in all, the photo and one shared grain
 * texture (see GrainTexture.ts), and a third one here and there on rock. Same rules for what is where as the full version, no bumps.
 */
import { num, ramp, repeats } from './glsl';
import { LOOK, PATTERN_PERIOD } from './groundLook';
import { GROUND_RULES } from './groundRules';

const { low, ownColour, shore } = LOOK;
/** Above this height, metres, no wave wets the ground, and the photo shows no surf. */
const DRY = shore.exposed * 1.4;
/** The way in which a triangle faces overrules that of the slope where it faces one of two axes so much more than the other: from the first share on, and altogether from the second one on. */
const EDGE_ON = [0.5, 0.75] as const;
/** Patches of rock that are looked at along another axis than their neighbours: how strongly they lean to it, how many there are in PATTERN_PERIOD, and how wide the seams between them are. */
const PATCHES = { swing: 0.15, count: [97, 113, 72], seam: 0.08 } as const;
/** Beyond this distance, metres, neither the grain nor the gravel beside the road can be told from the photo. */
const FAR = Math.max(low.rockGone[1], low.groundGone[1], LOOK.roadside.gone[1]);

/** A swing along one axis, metres, `count` times in PATTERN_PERIOD. */
const wave = (at: string, count: number): string => `sin((${at}) * ${num((2 * Math.PI * count) / PATTERN_PERIOD)})`;

export const LOW_GROUND = /* glsl */ `
${GROUND_RULES}
uniform sampler2D uGrain;

/** One look at the grain of rock along an axis of the map: 0 from the side along x, 1 from above, 2 along z. */
vec4 grainAlong(int axis, vec3 at, vec3 ax, vec3 ay) {
  const mat2 m = ${repeats(low.rockTile, 0)};
  if (axis == 0) return textureGrad(uGrain, m * at.zy, m * ax.zy, m * ay.zy);
  if (axis == 1) return textureGrad(uGrain, m * at.xz, m * ax.xz, m * ay.xz);
  return textureGrad(uGrain, m * at.xy, m * ax.xy, m * ay.xy);
}
/** Above 0 where rock is better looked at along the first of two axes, by how much the slope faces both, and the triangle: on this coarse mesh the two differ enough to smear the picture. */
float better(vec2 slope, vec2 triangle) {
  float own = (triangle.x - triangle.y) / max(triangle.x + triangle.y, 1e-20);
  return (slope.x - slope.y) / max(slope.x + slope.y, 1e-5) + sign(own) * smoothstep(${num(EDGE_ON[0])}, ${num(EDGE_ON[1])}, abs(own));
}
/**
 * The grain of rock, looked at along the axis that it faces most. Where another one is as good, one patch goes with the one and the next with the other, and where they meet the higher of the two shows:
 * so cracks and slabs end where they end, and not at the edge of a triangle.
 */
vec4 rockGrain(vec3 up, vec3 ax, vec3 ay) {
  vec3 at = vGroundAt, slope = abs(up), triangle = abs(cross(ax, ay));
  float aside = better(slope.xz, triangle.xz) + ${num(PATCHES.swing)} * (${wave('at.x + 0.6 * at.y', PATCHES.count[0])} + ${wave('at.z - 0.8 * at.y', PATCHES.count[1])});
  float over = better(vec2(length(slope.xz), slope.y), vec2(length(triangle.xz), triangle.y)) + ${num(PATCHES.swing)} * (${wave('at.x + 0.5 * at.z', PATCHES.count[2])} + ${wave('at.y', PATCHES.count[0])});
  int side = aside > 0.0 ? 0 : 2;
  int first = over > 0.0 ? side : 1, next = over > 0.0 ? (over < abs(aside) ? 1 : 2 - side) : side;
  float lead = over > 0.0 ? min(over, abs(aside)) : -over;
  vec4 grain = grainAlong(first, at, ax, ay);
  if (lead > ${num(PATCHES.seam)}) return grain;
  vec4 other = grainAlong(next, at, ax, ay);
  return mix(other, grain, smoothstep(-0.08, 0.08, grain.r - other.r + lead * ${num(0.7 / PATCHES.seam)}));
}

void shadeGround() {
  readInputs();
  vec3 up = normalize(vGroundUp);
  float away = distance(vGroundAt, landEye);
  vec3 ax = dFdx(vGroundAt), ay = dFdy(vGroundAt);
  vec2 photoAt = uPhotoArea.xy + vTile * uPhotoArea.z;
  vec2 photoX = dFdx(photoAt), photoY = dFdy(photoAt);
  float photoMetre = uPhotoArea.z / uSize;
  bool low = vGroundAt.y < ${num(DRY)};
  groundNormal = up;
  groundRough = 0.95;
  groundOpen = vOpen.x;
  groundSun = overRidges(vOpen.z, away);

  // most of a wide view lies far away, where the photo is all there is
  if (away > ${num(FAR)} && !low) {
    float bare = raggedRock(mappedRock(up), 0.5, 0.5);
    groundColor = photoColor(photoAt + uphill(bare) * photoMetre, photoX, photoY);
    if (bare > 0.01) {
      float bright = dot(groundColor, LUMA);
      vec3 paint = paintOfRock();
      groundColor = mix(groundColor, paint * (bright / dot(paint, LUMA)), bare * unlikeRock(groundColor, bright).x);
      groundColor = perches(groundColor * weathering(bare) * mix(1.0, ROCK_BRIGHT, bare), 0.5);
    }
    groundShine = shineOf(bare);
    if (wetNow.x > 0.0) wetGround(0.0, 1.0, 0.5, groundColor, groundRough);
    groundRough = max(groundRough, ${num(low.gloss)});
    return;
  }

  // look at the grain from above, or on steep rock from the side
  mat2 m = ${repeats(low.groundTile, low.groundTurn)};
  float rock = mappedRock(up);
  vec4 grain = rock > 0.5 ? rockGrain(up, ax, ay) : textureGrad(uGrain, m * vGroundAt.xz, m * ax.xz, m * ay.xz);
  // from afar one would see how often the small pattern repeats, so edges between one kind of ground and the next are smooth there
  float ragged = mix(grain.a, 0.5, ${ramp(low.groundGone)});
  float strip = gravelStrip(slopeOf(up), away, ragged);
  Cover cover = coverHere(raggedRock(rock, grain.r, ragged), strip, up, ragged, ragged, vec2(0.5));

  float fade = uDetail * (1.0 - mix(${ramp(low.groundGone)}, ${ramp(low.rockGone)}, cover.rock));
  float light = 2.0 * mix(mix(grain.b, grain.g, cover.dry + cover.green), grain.r, cover.rock);
  #ifdef LOOSE
    const float CONTRAST = ${num(low.looseContrast)};
  #else
    const float CONTRAST = ${num(low.contrast)};
  #endif
  float tint = mix(1.0, light, fade * CONTRAST) * mix(1.0, ROCK_BRIGHT, cover.rock);

  // what only rock or only the shore needs is left out elsewhere
  bool rocky = cover.rock > 0.01;
  vec2 push = (grain.rg - 0.5) * fade * ${num(low.shuffle)};
  if (rocky) push += uphill(cover.rock);
  vec3 land = photoColor(photoAt + push * photoMetre, photoX, photoY);
  vec3 paint = paintOf(cover);
  float own = fade * ${num(ownColour.amount)} * (1.0 - ${ramp(ownColour.gone)});
  float bright = dot(land, LUMA);
  vec2 strange = rocky ? unlikeRock(land, bright) : vec2(0.0);
  land = mix(land, paint * (bright / dot(paint, LUMA)), max(own, cover.rock * strange.x));
  // from afar the edge of what waves wet would be a ruled line without a swing of its own
  float splash = (ragged - 0.5) * 1.6 + 0.35 * (${wave('vGroundAt.x + 0.6 * vGroundAt.y', 37)} + ${wave('vGroundAt.z', 61)});
  land = mix(land, paint, low ? unlikePhoto(max(strip, trodden), splash, cover.rock, strange) : 0.85 * max(strip, trodden));
  groundColor = land * tint;
  groundShine = shineOf(cover.rock);
  if (rocky || trodden > 0.0) groundColor = perches(groundColor * weathering(cover.rock), ragged);
  if (low || soaked > 0.0 || wetNow.x > 0.0) wetGround(low ? wavesWet(cover.rock, up, splash) : soaked, 1.0, 1.0 - grain.r, groundColor, groundRough);
  groundRough = max(groundRough, ${num(low.gloss)}); // there is no sky here to mirror, only two colours of light
}`;
