// Round gauges for a dashboard: faces with marks and numbers that share one picture, the raised rings round them, and the needles.
//
//   const drawing = new Drawing(1024, 512, { density: 2800 });
//   const { needle_speed: scale } = await scales('truck');
//   const speed = dial(drawing, { scale, radius: 0.06, numbers: 10, marks: [10, 5, 1], figures: 0.0085, unit: { text: 'MPH' } });
//   m.mesh('needle_speed', [[needle(drawing, { long: 0.05 }), gauge]], speed.stand(place));
//
// Faces and rings are made as one looks at them: x to the right, y up and z towards the viewer, the middle of the face at 0. `place` is
// the matrix that puts them on the dashboard. A needle is an object of its own, because the game turns it, about its own z axis. That one
// points away from the driver, as the axis of a steering wheel does; stand() says how the needle has to stand on its dial for that.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';
import { THREE } from '../lib.mjs';
import { evenly } from './curves.mjs';
import { arc, disc, width } from './drawing.mjs';
import { sheet } from './solids.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const radians = THREE.MathUtils.degToRad;

/** Colours of faces, marks and zones, red, green, blue. */
export const INK = {
  face: [11, 12, 13], inner: [17, 18, 20], white: [238, 239, 235], soft: [176, 180, 180],
  green: [46, 150, 82], amber: [222, 152, 32], red: [206, 40, 30], blue: [66, 128, 190], needle: [232, 74, 26], cap: [46, 47, 48],
};

/** What the needles of 'car' or 'truck' show and how far they turn, from src/config/gauges.ts, so that the faces always fit the game. */
export async function scales(vehicle) {
  const { module } = await runnerImport(resolve(root, 'src/config/gauges.ts'), { configFile: false, logLevel: 'error' });
  return module.GAUGES[vehicle];
}

/** All multiples of `step` between two readings. */
const multiples = (step, from, to) => {
  const [first, last] = [Math.ceil(from / step - 1e-6), Math.floor(to / step + 1e-6)];
  return Array.from({ length: last - first + 1 }, (_, k) => (first + k) * step);
};

/** Length and width of long, middle and short marks, and how far they stay away from the edge, as shares of the radius. */
const MARKS = [[0.150, 0.030], [0.105, 0.020], [0.070, 0.013]];
const EDGE = 0.045;

/**
 * Draws a face and returns { face, room, begins, stand }: the flat disc with its picture, the place in the picture if you want to draw
 * something else on it, the angle at which the scale begins, and where the needle stands. Lengths in metres.
 *   scale     the entry of the needle in gauges.ts
 *   radius    of the face
 *   numbers   readings that get a number: a list, or the distance between them; `write` turns a reading into words
 *   marks     the same for long, middle and short marks: [long, middle, short]
 *   figures   height of the numbers; `narrow` below 1 squeezes them
 *   zones     coloured bands along the edge: [{ from, to, colour }]
 *   unit      small words on the lower half: { text, y, size, weight }, y as a share of the radius
 *   begins    where the scale begins, degrees clockwise from straight up. Without it the scale lies evenly on both sides of the top
 */
export function dial(drawing, {
  scale, radius, numbers, write = String, marks, figures, narrow = 1, weight = 700, zones = [], unit = null, begins = -scale.turns / 2, sides = 56,
}) {
  const room = drawing.room(2 * radius, 2 * radius);
  const angle = (v) => radians(begins + ((v - scale.from) / (scale.to - scale.from)) * scale.turns);
  const edge = radius * (1 - EDGE);
  const readings = (these) => (Array.isArray(these) ? these : multiples(these, scale.from, scale.to));
  room.fill([disc(radius)], INK.face);
  room.fill([disc(radius * 0.52)], INK.inner);
  for (const { from, to, colour, wide = 0.075 } of zones) room.fill([arc(edge - radius * wide, edge, angle(from), angle(to))], colour);

  const done = new Set();
  marks.forEach((step, kind) => {
    const [long, wide] = MARKS[kind].map((share) => share * radius);
    for (const v of readings(step)) {
      const [a, name] = [angle(v), v.toFixed(4)];
      if (done.has(name)) continue;
      done.add(name);
      const [s, c] = [Math.sin(a), Math.cos(a)];
      const corner = (r, side) => [r * s + side * (wide / 2) * c, r * c - side * (wide / 2) * s];
      room.fill([[corner(edge, -1), corner(edge, 1), corner(edge - long, 1), corner(edge - long, -1)]], kind === 2 ? INK.soft : INK.white);
    }
  });

  // every number touches the same circle inside the marks with one of its corners
  const inside = edge - radius * (MARKS[0][0] + 0.05);
  for (const v of readings(numbers)) {
    const [words, a] = [write(v), angle(v)];
    const [w, h] = [width(words, figures, { weight, narrow }) / 2, figures / 2];
    const lean = w * Math.abs(Math.sin(a)) + h * Math.abs(Math.cos(a));
    const out = Math.sqrt(Math.max(0, lean ** 2 - w ** 2 - h ** 2 + inside ** 2)) - lean;
    room.text(words, out * Math.sin(a), out * Math.cos(a), figures, INK.white, { weight, narrow });
  }
  if (unit) room.text(unit.text, 0, radius * (unit.y ?? -0.42), unit.size ?? figures * 0.55, INK.soft, { weight: unit.weight ?? 600, gap: 0.12 });

  return { face: room.onto(new THREE.CircleGeometry(radius, sides)), room, begins, stand: (place, clear) => stand(place, begins, clear) };
}

/** For Model.mesh(): where a needle stands on a dial, `clear` metres off its face, and points to the beginning of its scale (degrees). */
function stand(place, begins, clear = 0.0035) {
  const m = place.clone()
    .multiply(new THREE.Matrix4().makeTranslation(0, 0, clear))
    .multiply(new THREE.Matrix4().makeRotationY(Math.PI)) // from here on z points away from the driver, and x to his left
    .multiply(new THREE.Matrix4().makeRotationZ(radians(begins)));
  const euler = new THREE.Euler().setFromRotationMatrix(m);
  return { position: new THREE.Vector3().setFromMatrixPosition(m).toArray(), rotation: [euler.x, euler.y, euler.z] };
}

/** Turns a profile of [radius, height] points round the axis of a dial. `height` is towards the viewer. */
export function round(profile, sides = 48, crease = 0.5) {
  const [r, h] = [0, 1].map((k) => (Math.min(...profile.map((p) => p[k])) + Math.max(...profile.map((p) => p[k]))) / 2);
  return sheet(evenly(0, 2 * Math.PI, sides).map((a) => profile.map(([q, z]) => [q * Math.sin(a), q * Math.cos(a), z])), (p, n) => {
    const far = Math.hypot(p[0], p[1]) || 1; // away from the middle of the profile
    return (far - (profile[0][0] === 0 || profile.at(-1)[0] === 0 ? 0 : r)) * ((n[0] * p[0] + n[1] * p[1]) / far) + (p[2] - h + 1e-4) * n[2];
  }, crease);
}

/** The raised ring round a face: it rises from the edge of the face to `high`, rounds over and goes down `deep` below the face outside. */
export function ring(radius, { wide = 0.0045, high = 0.0045, deep = 0.001, sides = 56 } = {}) {
  const w = wide;
  const profile = [[-0.0002, 0], [w * 0.22, high * 0.85], [w * 0.52, high], [w * 0.90, high * 0.82], [w, high * 0.40], [w, -deep]];
  return round(profile.map(([out, up]) => [radius + out, up]), sides, 1);
}

/**
 * A needle that points straight up, seen from -z: `long` metres from the axle to its tip and `tail` beyond the axle, `wide` at the axle,
 * with a ridge along its middle and a round cap over the axle. Its colours are places in the picture.
 */
export function needle(drawing, { long, tail = long * 0.24, wide = long * 0.075, cap = long * 0.15, high = 0.0012, colour = INK.needle }) {
  // [along, share of the width, share of the height]
  const stations = [[-tail, 0.55, 0.5], [-tail * 0.96, 0.85, 1], [0, 1, 1], [long * 0.96, 0.42, 0.8], [long, 0.16, 0.4]];
  const blade = sheet(stations.map(([y, w, h]) => [[-wide / 2 * w, y, 0], [0, y, -high * h], [wide / 2 * w, y, 0]]), (_, n) => -n[2], 0.3);
  const lid = round([[cap, -0.0008], [cap, 0.0024], [cap * 0.72, 0.0037], [0, 0.004]], 16, 0.8).rotateY(Math.PI);
  return [drawing.colour(colour)(blade), drawing.colour(INK.cap)(lid)];
}
