// What is dark below the supercar: a closed housing round each wheel, down to the floor, and the floor. Nobody can look into the hollow body from the road.
import { evenly, root } from '../shared/curves.mjs';
import { sheet, towards } from '../shared/solids.mjs';
import { COLOR, inColor } from '../traffic/finish.mjs';
import { shape } from './shape.mjs';

/** So far below the skin a housing begins, metres: the edge of the arch reaches further in. */
const BELOW = 0.018;
const floorAt = (z) => shape.hem(z) + 0.015;

/** The housing of a wheel on the left: over the wheel and straight down to the floor at both ends, and the wall beside the wheel. `inner`: metres from the middle of the car to that wall. */
function housing({ z: axle, y, r }, inner) {
  const R = r / Math.cos(Math.PI / 28); // flat pieces, whose middles lie on the edge of the arch and not inside of it
  const over = evenly(0, Math.PI, 14).map((a) => [axle + R * Math.cos(a), y + R * Math.sin(a)]);
  const [first, last] = [over[0][0], over.at(-1)[0]];
  const line = [[first, floorAt(first)], ...over, [last, floorAt(last)]];
  const out = ([z, h]) => shape.wide(Math.max(shape.hem(z) + 0.01, h), z) - 0.002 - BELOW * Math.min(1, Math.max(0, h - y) / 0.1);
  return [
    sheet(line.map((q) => [out(q), inner].map((x) => [x, q[1], q[0]])), (p, n) => n[1] * (y - p[1]) * (p[1] > y ? 1 : 0) + n[2] * (axle - p[2]), 0.7),
    sheet(line.map(([z, h]) => [[inner, floorAt(z), z], [inner, h, z]]), towards(1, 0, 0)),
  ];
}

/** Everything on the left half. */
export function chassis(inner) {
  const beside = (z) => shape.arches.some((a) => Math.abs(z - a.z) <= a.r / Math.cos(Math.PI / 28) + 1e-6);
  const edges = shape.arches.flatMap(({ z, r }) => [r, r + 0.001].flatMap((q) => [z - q / Math.cos(Math.PI / 28), z + q / Math.cos(Math.PI / 28)]));
  const [back, front] = [-1, 1].map((way) => root((v) => shape.outside(0, floorAt(v * way), v * way), 0.5, 3) * way);
  const zs = [...evenly(back + 0.02, front - 0.02, 24), ...edges].sort((a, b) => a - b);
  const floor = sheet(zs.map((z) => [[0, floorAt(z), z], [beside(z) ? inner : shape.wide(floorAt(z), z) - 0.0003, floorAt(z), z]]), towards(0, -1, 0));
  /** A wall across the car behind each bumper, for whoever looks up between it and the floor. */
  const across = (z, high, way) => sheet(evenly(0, 1, 6).map((t) => [floorAt(z), (floorAt(z) + high) / 2, high].map((y) => [t * (shape.wide(y, z) - 0.004), y, z])), towards(0, 0, way));
  return inColor(COLOR.frame, ...shape.arches.flatMap((a) => housing(a, inner)), floor, across(1.77, 0.45, 1), across(-1.79, 0.60, -1));
}
