/**
 * Rock. Steep faces are looked at from the side, from the nearest of eight points of the compass, and flat ones from above, so nothing is stretched much. Scans of blocks between
 * joints, smooth slabs and crumbling rock take turns in patches; what lies bare on a trail is slabs. A larger copy gives the cliff its structure from afar, and a small one adds the finest cracks from close by.
 */
import { num, ramp, table, vec3 } from './glsl';
import { lattice, LOOK, PATTERN_PERIOD, SCANS } from './groundLook';
import { LAYER } from './groundRules';

const { rockClose, rockPatches, rockVariety, rockStreaks, rockFar, trail } = LOOK;
const { rock, blocks, crumble } = SCANS;
/** A face that leans back is longer than it is high: a slope of 60 degrees by this much. */
const LEANS = 1.15;
/**
 * A rib that stands out of a wall has flanks of its own. They are looked at more from their side than from that of the whole wall, by this share, or the pictures would be drawn out into bars there.
 * With all of it every small bump would show another part of the picture than its neighbours.
 */
const OWN_SIDE = 0.7;
/** Repeats per metre along the four directions in which steep faces can run, north to south first, turning by 45 degrees; and those up the face. */
const along = (name: string, tile: number): string => table('vec3', name, [90, 135, 180, 225].map((turn) => {
  const [a, b] = lattice(tile, turn);
  return `vec3(${num(a / PATTERN_PERIOD)}, ${num(b / PATTERN_PERIOD)}, ${num(LEANS / tile)})`;
}));

export const ROCK_GLSL = /* glsl */ `
${along('SIDE_BLOCKS', blocks.tile)}
${along('SIDE_SLABS', rock.tile)}
${along('SIDE_CRUMBLE', crumble.tile)}
${along('SIDE_FAR', crumble.farTile)}
${along('SIDE_FAR_SLABS', rock.farTile)}
${along('SIDE_CLOSE', rockClose.tile)}
${along('SIDE_PATCHES', rockPatches.tile)}
${along('SIDE_STREAKS', rockStreaks.wide * 4)}

/** Where water runs down the rock at the place that was looked at last, 0 to 1. */
float waterRuns = 0.0;

/** One plane of rock, seen from side 0 to 3, or from above if side is 4: colour, push on the normal, and height. */
struct Plane { vec3 tint; vec3 bump; float high; };

/** The place on that plane in repeats, for vectors that give those per metre. From above it is the one of side 0 whose length counts, a whole number of repeats. */
vec2 onPlane(int side, vec3 scale, vec3 p) { return side < 4 ? vec2(dot(scale.xy, p.xz), p.y * scale.z) : p.xz * length(scale.xy); }

/** One look at a scan of rock, with the push along the axes of the world. */
void readRock(int k, int side, vec3 scale, vec2 shift, vec3 ax, vec3 ay, out vec3 tint, out vec3 bump, out float high) {
  vec2 push;
  readScan(k, onPlane(side, scale, vRockAt) + shift, onPlane(side, scale, ax), onPlane(side, scale, ay), tint, push, high);
  bump = side < 4 ? vec3(normalize(scale.xy) * push.x, push.y).xzy : vec3(push.x, 0.0, push.y);
}

/** Each patch of the cliff shows its own random part of an image; where two patches meet, the higher blocks of either show. */
Plane rockPlane(int side, float close, float far, vec3 ax, vec3 ay) {
  int s = side < 4 ? side : 0;
  float patches = textureLod(uNoise, onPlane(side, SIDE_PATCHES[s], vRockAt), 0.0).a * ${num(rockPatches.count)} + float(side) * 3.0;
  float turn = smoothstep(0.35, 0.65, fract(patches));
  Plane sum = Plane(vec3(0.0), vec3(0.0), 0.0);
  float weights = 0.0;
  vec3 tint, bump; float high;
  for (float other = 0.0; other < 2.0; other += 1.0) {
    float part = other > 0.5 ? turn : 1.0 - turn;
    if (part < 0.01) continue;
    vec2 dice = sin(vec2(37.0, 71.0) * (floor(patches) + other) + vec2(1.0, 4.0));
    float kind = fract(dice.x * 43.7);
    bool slab = kind < vRocks.x + trodden, loose = !slab && kind < vRocks.x + vRocks.y;
    vec3 scale = slab ? SIDE_SLABS[s] : loose ? SIDE_CRUMBLE[s] : SIDE_BLOCKS[s];
    readRock(slab ? ${LAYER.rock} : loose ? ${LAYER.crumble} : ${LAYER.blocks}, side, scale, dice * 2.3, ax, ay, tint, bump, high);
    if (loose) tint *= ${vec3(rockVariety.ochre)};
    float weight = part * part * (0.03 + high * high * high);
    sum.tint += tint * weight; sum.bump += bump * weight; sum.high += high * weight; weights += weight;
  }
  sum.tint /= weights; sum.bump /= weights; sum.high /= weights;
  if (far > 0.01) {
    // joints that are clear from close by melt into the shape of the whole wall: fine cracks here, long ones there
    float slabs = max(trodden, smoothstep(0.42, 0.58, textureLod(uNoise, onPlane(side, SIDE_PATCHES[s], vRockAt) + 0.37, 0.0).r));
    for (float other = 0.0; other < 2.0; other += 1.0) {
      float part = far * (other > 0.5 ? slabs : 1.0 - slabs);
      if (part < 0.02) continue;
      if (other > 0.5) readRock(${LAYER.rock}, side, SIDE_FAR_SLABS[s], vec2(0.0), ax, ay, tint, bump, high);
      else readRock(${LAYER.crumble}, side, SIDE_FAR[s], vec2(0.31, 0.17), ax, ay, tint, bump, high);
      sum.tint *= mix(vec3(1.0), tint * (0.75 + 0.5 * high), part);
      sum.bump = mix(sum.bump, sum.bump * 0.6 + bump * 1.2, part);
      sum.high = mix(sum.high, 0.5 * sum.high + 0.5 * high, part);
    }
  }
  if (close > 0.01) {
    readRock(${LAYER.rock}, side, SIDE_CLOSE[s], vec2(0.0), ax, ay, tint, bump, high);
    sum.tint *= mix(vec3(1.0), tint, close);
    sum.bump += bump * 0.8 * close;
    sum.high = mix(sum.high, sum.high * 0.8 + high * 0.2, close);
  }
  return sum;
}

/** Which of the four sides something faces, 0 to 4; in between, it faces two of them. Level ground faces no way at all, and atan(0, 0) has no answer. */
float pointOfCompass(vec3 way) { return mod(atan(way.z, way.x == 0.0 ? 1e-6 : way.x) * ${num(4 / Math.PI)} + 8.0, 4.0); }
/** From which side the pictures of rock are looked at that faces \`up\`, in a wall that faces \`face\`. */
float lookedAtFrom(vec3 up, vec3 face) { return pointOfCompass(mix(face, up, ${num(OWN_SIDE)})); }
/** Shares of the side that \`from\` names, of the next one, and of the look from above. */
vec3 sharesOf(float from, vec3 up) {
  float next = smoothstep(0.38, 0.62, fract(from)), top = smoothstep(0.76, 0.9, up.y);
  return vec3((1.0 - next) * (1.0 - top), next * (1.0 - top), top);
}

/**
 * \`up\` is the way in which the rock itself faces, \`face\` that of the whole wall around it. \`ax\` and \`ay\` are how the place on the scans changes to the next pixel to the right and up,
 * and \`groundX\` and \`groundY\` the same for the place in the world: whoever asks from inside a branch has found that out before it.
 */
Look rockLook(vec3 up, vec3 face, float away, vec3 ax, vec3 ay, vec3 groundX, vec3 groundY) {
  float close = 1.0 - ${ramp(rockClose.gone)};
  float far = ${ramp(rockFar)};
  float from = lookedAtFrom(up, face);
  vec3 shares = sharesOf(from, up);
  Look sum = Look(vec3(0.0), vec3(0.0), 0.92, 0.0);
  float weights = 0.0;
  for (int k = 0; k < 3; k++) {
    if (shares[k] < 0.02) continue;
    Plane p = rockPlane(k == 2 ? 4 : int(mod(floor(from) + float(k), 4.0)), close, far, ax, ay);
    float weight = shares[k] * shares[k] * (0.03 + p.high * p.high);
    sum.tint += p.tint * weight; sum.bump += p.bump * weight; sum.high += p.high * weight; weights += weight;
  }
  sum.tint /= weights; sum.bump /= weights; sum.high /= weights;
  // light does not find its way out of a crack, but there is no black in the stone itself, and where the scans have some, it is shade
  sum.tint *= 1.0 - ${num(rockVariety.cracks)} * (1.0 - smoothstep(0.0, 0.5, sum.high));
  sum.tint = max(sum.tint, vec3(mix(${num(rockVariety.darkest)}, ${num(trail.cracks)}, trodden)));
  sum.rough = mix(0.85, 1.0, sum.high);
  // water runs down steep faces and leaves dark streaks
  float steep = 1.0 - smoothstep(0.4, 0.7, face.y);
  if (steep > 0.01) {
    vec3 streaks = SIDE_STREAKS[int(mod(floor(pointOfCompass(face) + 0.5), 4.0))];
    #define ON_STREAKS(p) vec2(dot(streaks.xy, (p).xz), (p).y / ${num(rockStreaks.long * 4)})
    float streak = textureGrad(uNoise, ON_STREAKS(vGroundAt), ON_STREAKS(groundX), ON_STREAKS(groundY)).a;
    waterRuns = steep * smoothstep(0.52, 0.7, streak);
    sum.tint *= 1.0 - ${num(rockStreaks.dark)} * waterRuns;
  }
  return sum;
}
`;
