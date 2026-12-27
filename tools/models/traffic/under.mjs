// What is dark below a vehicle: the housings of the wheels and a floor, on the left half.
import { evenly, root } from '../shared/curves.mjs';
import { outwards, sheet, towards } from '../shared/solids.mjs';
import { box } from '../lib.mjs';
import { COLOR, inColor } from './finish.mjs';

const wideAt = (s) => (y, z) => root((x) => s.outside(x, y, z), 0, 1.5);
/** So far below the skin a housing begins, metres: the edge of the arch reaches 30 mm in (arches in dress.mjs), and where the two do not overlap one looks between them right through the vehicle. */
const BELOW = 0.018;
/**
 * Dark housings above the wheels. `inner` is how far they reach towards the middle, metres from it. `low` is how far round the wheels they reach below their middle,
 * radians: below 0 they end above it, for a body that ends there.
 */
export function housings(s, { inner, low = 0.35, segments = 9 }) {
  const wide = wideAt(s);
  const round = 1 / Math.cos((Math.PI / 2 + low) / segments); // made of flat pieces, whose middles lie on the edge of the arch and not inside of it
  return s.arches.map(({ z: axle, y, r }) => sheet(evenly(-low, Math.PI + low, segments).map((a) => {
    const [at, up] = [axle + r * round * Math.cos(a), y + r * round * Math.sin(a)];
    return [[wide(Math.max(s.hem(at) + 0.01, up), at) - BELOW, up, at], [inner, up + 0.02 * Math.sin(a), at + 0.02 * Math.cos(a)], [inner, y, axle]];
  }), (p, n) => outwards(-1)([0, p[1] - y, p[2] - axle], n) + n[0] * 0.3, 0.7));
}

/** Those and a floor from bumper to bumper, or between `ends` [z, z], behind and in front, if it does not reach that far. */
export function underside(s, { inner, ends, low, segments }) {
  const wide = wideAt(s);
  const [back, front] = ends ?? [-1, 1].map((way) => root((v) => s.outside(0, s.hem(v * way) + 0.015, v * way), 0.5, 8) * way);
  const zs = [...evenly(back + 0.02, front - 0.02, 12), ...s.arches.flatMap(({ z, r }) => [z - r, z + r])].sort((a, b) => a - b);
  const floor = sheet(zs.map((z) => {
    const y = s.hem(z) + 0.015;
    return [[0, y, z], [s.arches.some((a) => Math.abs(z - a.z) <= a.r + 1e-6) ? inner : Math.max(0.05, wide(y, z) - 0.005), y, z]];
  }), towards(0, -1, 0));
  return inColor(COLOR.frame, ...housings(s, { inner, low, segments }), floor);
}

/** From how far behind the wheels to how far ahead of them, and from where to where in height, one could look through the arches. */
function round(s) {
  const [last, first] = [s.arches.at(-1), s.arches[0]];
  return {
    ends: [last.z - last.r - 0.05, first.z + first.r + 0.05], heights: [Math.max(...s.arches.map(({ z }) => s.hem(z))) + 0.01, Math.max(...s.arches.map(({ y, r }) => y + r)) + 0.04],
  };
}
/**
 * What stands for the housings in the middle level: a dark wall on each side, `inner` metres from the middle, from arch to arch. Without it daylight from the other side shines over the wheels.
 */
export function wells(s, inner) {
  const { ends, heights } = round(s);
  return inColor(COLOR.frame, ...[1, -1].map((side) => sheet(heights.map((y) => ends.map((z) => [side * inner, y, z])), towards(side, 0, 0))));
}

/** And between them a dark box, for both halves. */
export const block = (s, inner) => inColor(COLOR.frame, box(inner * 2, 0.36, s.arches[0].z - s.arches.at(-1).z + 1.4, 0, s.hem(0) + 0.2, 0));
/** From far away, where nobody looks into the windows, that box is as high as the walls, and longer by so many metres at each end, because the arches are cruder there. */
const LONGER = 0.15;
export function tallBlock(s, inner) {
  const { ends: [back, front], heights: [low, high] } = round(s);
  return inColor(COLOR.frame, box(inner * 2, high - low, front - back + 2 * LONGER, 0, (high + low) / 2, (front + back) / 2));
}
