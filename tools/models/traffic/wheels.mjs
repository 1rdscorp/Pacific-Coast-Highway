// Wheels of cars and trucks with few triangles: the middle on the origin, +x is the outside, as on the left of a vehicle. levels.mjs puts them in their places.
import { paint } from '../parts/roadside.mjs';
import { evenly, lerp } from '../shared/curves.mjs';
import { sheet, towards, turned } from '../shared/solids.mjs';
import { put, THREE } from '../lib.mjs';
import { COLOR, inColor } from './finish.mjs';

const OUT = towards(1, 0, 0);
/** Between the middles of two tires side by side, in widths of a tire. */
const PAIR = 1.16;

/**
 * A tire of `radius` and `width` on a rim. `rim` is the radius of that, `style`:
 *   { spokes, wide: [at the hub, at the rim], twin, face }   an alloy wheel. With `twin` each spoke is a pair, so many radians apart. `face` is its color
 *   { holes, face }                                          a pressed steel wheel with round holes, as on vans and trucks
 * `dual` is for two tires side by side; one looks into the hollow of the outer rim then. From further away (level 1 and 2) there is only a tire and a disc.
 * Gives the lists for one wheel: what is round is `rim`, and the spokes, which melt away at speed in the game, are `spoke`.
 */
export function wheel({ radius, width }, { rim = radius * 0.66, style, dual = false }, level = 0) {
  const segments = [24, 14, 8][level];
  const half = width / 2;
  const out = half * 0.93;
  const tread = [[radius * 0.955, -half], [radius, -half * 0.8], [radius, half * 0.8], [radius * 0.955, half], [lerp(rim, radius, 0.45), half * 1.04], [rim, half * 0.93]];
  const tire = level ? turned(tread.slice(1), segments, { crease: 0.9 }) : turned([[rim, -half * 0.95], ...tread], segments, { crease: 0.7 });
  const face = level ? flat(rim, out, style, segments, dual) : style.holes ? steel(rim, out, style, segments, dual) : alloy(rim, out, style, segments);
  if (!dual) return [inColor(COLOR.tire, tire), ...face];
  const aside = (width * PAIR) / 2;
  const inner = level ? [] : [turned([tread[0], [radius, -half * 0.8], [radius, half * 0.8]], 16, { crease: 0.9 })]; // nobody sees the sides of the inner one
  return [inColor(COLOR.tire, tire.translate(aside, 0, 0), ...inner.map((g) => g.translate(-aside, 0, 0))), ...face.map(([list, finish]) => [list.map((g) => g.translate(aside, 0, 0)), finish])];
}

/** From further away: a disc that is as bright as rim and gaps together. */
function flat(rim, out, { face = COLOR.face }, segments, dual) {
  const mean = new THREE.Color(face).lerp(new THREE.Color(COLOR.dish), dual ? 0.78 : 0.7);
  return [[paint(mean, turned([[rim, out], [0, out - (dual ? 0.05 : 0.02)]], segments, { facing: OUT })), 'rim']];
}

function alloy(rim, out, { spokes = 5, wide = [0.05, 0.056], twin = 0, face = COLOR.face, deep = 0.045 }, segments) {
  const lip = turned([[rim, out], [rim * 0.955, out + 0.004], [rim * 0.90, out - 0.028]], segments, { facing: OUT, crease: 0.9 });
  const dish = turned([[rim * 0.90, out - 0.028], [rim * 0.86, out - 0.085], [0, out - 0.095]], segments, { facing: OUT, crease: 0.6 });
  const disc = turned([[rim * 0.68, out - 0.078], [rim * 0.36, out - 0.078]], segments, { facing: OUT }); // the brake disc
  /** One spoke: a bright face and dark flanks. The rows are [distance from the hub, width, how far out]. */
  const spoke = (turn, lean) => {
    const rows = [[0.03, wide[0], -0.016], [rim * 0.52, lerp(...wide, 0.45) * 0.88, -0.024], [rim * 0.93, wide[1], -0.010]];
    const strip = (facing, points) => sheet(rows.map(([q, w, x]) => points(w).map(([aside, back]) => [out + x - back, q, aside + lean * q])), facing, 0.4).rotateX(turn);
    return [...paint(face, strip(OUT, (w) => [[-w / 2, 0], [w / 2, 0]])), ...paint(COLOR.dish, ...[1, -1].map((s) => strip(towards(0, 0, s), (w) => [[(s * w) / 2, 0], [s * (w / 2 + 0.004), deep]])))];
  };
  const hub = turned([[wide[0] * 0.95, out - 0.022], [wide[0] * 0.8, out - 0.008], [0, out - 0.006]], 10, { facing: OUT, crease: 0.5 });
  const turns = evenly(0, 2 * Math.PI, spokes).slice(1);
  return [
    [[...paint(face, lip, hub), ...paint(COLOR.dish, dish), ...paint(COLOR.steel, disc)], 'rim'],
    [turns.flatMap((a) => (twin ? [spoke(a, twin / 2), spoke(a, -twin / 2)].flat() : spoke(a, 0))), 'spoke'],
  ];
}

function steel(rim, out, { holes = 8, face = 0x8d9195 }, segments, dual) {
  // the disc of a single wheel bulges out to the hub, that of a pair is a deep dish
  const profile = dual
    ? [[rim, out], [rim * 0.95, out + 0.003], [rim * 0.90, out - 0.05], [rim * 0.80, out - 0.125], [rim * 0.42, out - 0.135], [rim * 0.38, out - 0.04], [rim * 0.30, out - 0.02], [0, out - 0.02]]
    : [[rim, out], [rim * 0.95, out + 0.003], [rim * 0.88, out - 0.045], [rim * 0.62, out - 0.03], [rim * 0.42, out - 0.012], [rim * 0.36, out + 0.012], [0, out + 0.016]];
  const [at, x] = dual ? [rim * 0.64, out - 0.128] : [rim * 0.72, out - 0.034];
  const hole = (a) => put(new THREE.CircleGeometry(rim * 0.085, 6).rotateY(Math.PI / 2), x + 0.004, at * Math.cos(a), at * Math.sin(a));
  return [[[...paint(face, turned(profile, segments, { facing: OUT, crease: 0.5 })), ...paint(COLOR.dish, ...evenly(0, 2 * Math.PI, holes).slice(1).map(hole))], 'rim']];
}
