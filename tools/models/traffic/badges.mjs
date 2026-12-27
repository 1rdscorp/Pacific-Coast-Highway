// The signs of the invented makers, drawn from a few plain shapes so that they look like nobody's. (z, y, way, size): in the middle of the bodywork at z and at the height y,
// in front (way 1) or behind (-1); `size` 1 is about 9 cm wide. Names are left out: at the distance of traffic nobody could read them.
import { box, put, THREE } from '../lib.mjs';

/** A flat shape in front of the bodywork: `points` [[x, y], ...] in metres, with a hole in it or without. */
function flat(points, z, y, way, size, hole) {
  const line = (list) => list.map(([u, v]) => new THREE.Vector2(u * size, v * size));
  const shape = new THREE.Shape(line(points));
  if (hole) shape.holes.push(new THREE.Path(line(hole)));
  return put(new THREE.ShapeGeometry(shape), 0, y, z + way * 0.006, 0, way > 0 ? 0 : Math.PI);
}
const arc = (radius, from, to, [u, v], count = 7) => Array.from({ length: count + 1 }, (_, k) => {
  const a = from + ((to - from) * k) / count;
  return [u + radius * Math.cos(a), v + radius * Math.sin(a)];
});

/** Merrowby: three bars on top of one another, like ripples on a beach. */
export const merrowby = (z, y, way, size = 1) => [[1, 0.78, 0.5].map((long, k) => box(0.092 * long * size, 0.011 * size, 0.008, 0, y + (1 - k) * 0.019 * size, z + way * 0.003)), 'chrome'];

/** Tarnwick: a hill, and below it its image in the lake. */
export const tarnwick = (z, y, way, size = 1) => [[
  flat([[-0.046, 0.005], [0.046, 0.005], [0.012, 0.040]], z, y, way, size),
  flat([[0.046, -0.005], [-0.046, -0.005], [0.012, -0.024]], z, y, way, size),
], 'chrome'];

/** Stavelock: a keyhole in a plate that is wider than high; in black where it lies on something bright. */
export const stavelock = (z, y, way, size = 1, finish = 'chrome') => [[flat(
  [[-0.055, -0.027], [0.055, -0.027], [0.055, 0.022], [0.048, 0.030], [-0.048, 0.030], [-0.055, 0.022]], z, y, way, size,
  [...arc(0.012, -0.9, Math.PI + 0.9, [0, 0.009]), [-0.012, -0.018], [0.012, -0.018]],
)], finish];

/** Dovemont, the maker of the car that the player drives: a road, a hill standing on it and a bay below it. */
export const dovemont = (z, y, way, size = 1) => [[
  flat([[-0.046, -0.004], [0.046, -0.004], [0.046, 0.004], [-0.046, 0.004]], z, y, way, size),
  flat(arc(0.020, 0, Math.PI, [-0.024, 0.008]), z, y, way, size), flat(arc(0.020, Math.PI, 2 * Math.PI, [0.024, -0.008]), z, y, way, size),
], 'chrome'];

/** Lindenmoor: a bud between two leaves that stand apart like the pages of a book, on a flat land. */
export const lindenmoor = (z, y, way, size = 1) => [[
  flat([[0, -0.020], [0.008, 0], [0, 0.044], [-0.008, 0]], z, y, way, size), flat([[-0.050, -0.036], [0.050, -0.036], [0.050, -0.028], [-0.050, -0.028]], z, y, way, size),
  ...[1, -1].map((side) => flat([[0.007, -0.020], [0.040, -0.004], [0.050, 0.030], [0.022, 0.016]].map(([u, v]) => [side * u, v]), z, y, way, size)),
], 'chrome'];
