// What one sees through the windows: seats, dashboard, steering wheel, the lining below the windows and a floor. Dark, because the game lights it as if it stood in the open.
// It is made whole, not in halves, for the driver sits on one side.
import { box, put, THREE } from '../lib.mjs';
import { evenly } from '../shared/curves.mjs';
import { cushion, sheet, towards } from '../shared/solids.mjs';
import { COLOR, inColor, inSatin } from './finish.mjs';

/** How far a steering wheel leans, radians: its upper edge is further ahead. */
const LEAN = 0.42;

/**
 * A seat for one or a bench. `at` is [x, y, z]: where one sits down, on top of the cushion; `wide` its width; `rests` are the places of the headrests across it, from its
 * middle. `far` makes boxes of it, and `leather` gives it a soft shine. Used by every vehicle that has seats.
 */
export function seat([x, y, z], { wide = 0.50, rests = [0], back = 0.60, far = false, color = COLOR.seat, leather = false } = {}) {
  const soft = (w, h, d, plump, cells) => (far ? box(w * 0.94, h * 0.94, d * 0.9) : cushion(w, h, d, plump, cells));
  const wing = Math.max(1, Math.round(wide / 0.3));
  return (leather ? inSatin : inColor)(color,
    put(soft(wide, 0.16, 0.52, 5, [wing, 1, 2]), x, y - 0.08, z + 0.04),
    put(soft(wide * 0.96, back, 0.13, 5, [wing, 2, 1]), x, y + back * 0.44, z - 0.27, -0.24),
    ...rests.map((u) => put(soft(0.25, 0.17, 0.085, 4, [2, 1, 1]), x + u, y + back * 0.86 + 0.10, z - 0.36, -0.16)));
}

/** The place of the steering wheel for whoever sits at [x, y, z]: its middle, how large it is and how it leans, for `onWheel` in people.mjs. */
export const steering = ([x, y, z], radius = 0.185) => [[x, y + 0.33, z + 0.47], radius, LEAN];
/** A steering wheel in such a place. */
export const wheelAt = ([middle, radius, lean]) => put(new THREE.TorusGeometry(radius, 0.014, 5, 16), ...middle, lean);

/**
 * The inside of a car: `rows` [{ z, y, seats: [x, ...] or bench: width, rests }, ...] from the front to the back; the first one is where the driver sits, on the left.
 * `ends` [z, z] are where the lining ends behind and in front, `floor` its height, and `dash` { deep, drop } the dashboard: how far it reaches back from there, and how far
 * its upper side lies below the foot of the windows.
 */
export function inside(s, { rows, ends = [s.d.house[0] + 0.12, s.d.house[1] - 0.06], floor = s.hem(0) + 0.12, dash = {}, far = false }) {
  const [back, front] = ends;
  const { deep = 0.46, drop = 0.02 } = dash;
  const zs = evenly(back, front, far ? 3 : 8);
  const wall = (y, z) => s.wide(y, z) - 0.05;
  const tub = [1, -1].map((side) => sheet(
    zs.map((z) => [[0, floor, z], [side * (wall(floor + 0.25, z) - 0.03), floor + 0.02, z], [side * wall(s.belt(z) - 0.05, z), s.belt(z) + 0.004, z]]), (p, n) => n[1] - side * n[0], 0.4));
  const bulkhead = [[back, 1], [front, -1]].map(([z, way]) => sheet([floor, s.belt(z)].map((y) => [-1, 1].map((side) => [side * wall(s.belt(z) - 0.06, z), y, z])), towards(0, 0, way)));
  const top = s.belt(front) - drop;
  const wide = 2 * wall(s.belt(front - deep / 2) - 0.05, front - deep / 2) - 0.02;
  const board = put(cushion(wide, 0.28, deep, 7, [4, 2, 2]), 0, top - 0.14, front - deep / 2 + 0.02, 0.08);
  const driver = [rows[0].seats[0], rows[0].y, rows[0].z];
  const seats = rows.flatMap(({ z, y, seats: places = [0], bench, rests = [-0.42, 0.42] }) => (
    bench ? [seat([0, y, z], { wide: bench, rests, far })] : places.map((x) => seat([x, y, z], { far }))));
  return [...seats, inColor(COLOR.lining, ...tub, ...bulkhead), inColor(COLOR.dash, board, ...(far ? [] : [wheelAt(steering(driver))]))];
}
