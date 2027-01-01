// The open tub: what one sees of the inside of the bodywork from above. All of it belongs to the outside of the car. Its floor has two levels, because the rear axle needs room to go up.
import { box } from '../lib.mjs';
import { boxFaces } from '../parts/roadside.mjs';
import { both } from '../shared/bars.mjs';
import { ease, evenly, root, rounded } from '../shared/curves.mjs';
import { block, contour, loft, net, placed } from '../shared/forms.mjs';
import { sheet, towards } from '../shared/solids.mjs';
import { TUB } from './body.mjs';
import { fitted, HEX } from './plan.mjs';
import { outside, shape } from './shape.mjs';

/** Heights of the floor in front and behind, and where the step between them is. The seats and the pedals stand on it. */
export const FLOOR = { front: 0.505, rear: 0.745, step: [-0.790, -0.870], ahead: 0.725 };
/** The boxes over the rear wheels: their inner wall, and the arc over the wheel that they follow. */
export const BOX = { x: 0.505, radius: 0.533 };

/** Places along the edge of the tub, from the middle in front round the left side to the middle behind: [x, z], the way into the tub there, and the height of the sheet metal. */
const LINE = (() => {
  const points = rounded(TUB, { closed: false, step: 0.3 });
  const dense = points.slice(1).reduce((all, q) => {
    const [x, z] = all.at(-1);
    const count = Math.ceil(Math.hypot(q[0] - x, q[1] - z) / 0.075);
    return [...all, ...evenly(0, 1, count).slice(1).map((t) => [x + (q[0] - x) * t, z + (q[1] - z) * t])];
  }, [points[0]]);
  return dense.map(([x, z], k) => {
    const [a, b] = [dense[Math.max(0, k - 1)], dense[Math.min(dense.length - 1, k + 1)]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { x, z, inwards: k === 0 ? [0, -1] : k === dense.length - 1 ? [0, 1] : [(b[1] - a[1]) / l, -(b[0] - a[0]) / l], high: root((y) => outside(x, y, z), 0.5, 1.6) };
  });
})();
/** How high the boxes over the rear wheels are at a place z, or the floor where there is none. */
const boxAt = (z) => {
  const { y, z: middle } = shape.arches[1];
  const off = Math.abs(z - middle);
  return Math.max(z > FLOOR.step[0] ? FLOOR.front : FLOOR.rear, off < BOX.radius ? y + Math.sqrt(BOX.radius ** 2 - off ** 2) : 0);
};

/** What hangs over the edge of the bodywork: a bead of rubber, and the wall that goes down from there to the floor. */
function edge() {
  const BEAD = contour([[-0.013, -0.002], [-0.013, 0.010, 0.006], [0.014, 0.010, 0.006], [0.014, -0.018]], { steps: 2 });
  const bead = loft(LINE.map(() => BEAD), (k, far, up) => [LINE[k].x + LINE[k].inwards[0] * far, LINE[k].high + up, LINE[k].z + LINE[k].inwards[1] * far]);
  const wall = sheet(LINE.map(({ x, z, inwards: [u, w], high }) => [[0.012, high - 0.008], [0.030, high - 0.028], [0.044, high - 0.070],
    [0.048, boxAt(z) - 0.004]].map(([far, y]) => [Math.max(0, x + u * far), y, z + w * far])), (p, n) => -n[0] * p[0] - n[2] * (p[2] + 0.5), 0.7);
  return [...fitted('rubber', HEX.rubber, both([bead])), ...fitted('liner', HEX.liner, both([wall]))];
}

function floor() {
  const { front, rear, step, ahead } = FLOOR;
  const wide = 0.712;
  const line = contour([[ahead, 1.10], [ahead, 0.72, 0.10], [0.60, front, 0.10], [step[0], front, 0.03], [step[1], rear, 0.03], [-1.86, rear]], { steps: 3, flip: true });
  /** A piece of it between two places along the car, so wide to each side: between the boxes over the wheels there is less room. */
  const piece = (from, to, half) => {
    const part = [...line.filter(({ q: [z] }) => z < from && z > to)];
    const end = (z) => {
      const k = line.findIndex(({ q }) => q[0] <= z);
      const [a, b] = [line[k - 1], line[k]];
      const t = (a.q[0] - z) / (a.q[0] - b.q[0] || 1);
      return { q: [z, a.q[1] + (b.q[1] - a.q[1]) * t], n: a.n };
    };
    const whole = [...(from < ahead ? [end(from)] : line.filter(({ q: [z] }) => z >= from)), ...part, end(to)];
    return loft([-half, half].map(() => whole), (k, z, y) => [k ? half : -half, y, z]);
  };
  const [first, last] = [shape.arches[1].z + BOX.radius, shape.arches[1].z - BOX.radius];
  /** Raised ribs along the floor, so that what lies on it does not slide about in water. */
  const rib = (x, y, z, long) => boxFaces(box(0.030, 0.009, long, x, y + 0.003, z), '+x', '-x', '+y', '+z', '-z');
  return fitted('liner', HEX.liner, piece(ahead, first, wide), piece(first, last, BOX.x), piece(last, -1.855, wide), evenly(-0.36, 0.36, 6).flatMap((x) => rib(x, rear, -1.520, 0.60)),
    [0.22, 0.30, 0.38, 0.46, 0.54].flatMap((x) => [rib(x, front, 0.24, 0.56), rib(-x, front, 0.24, 0.56)]));
}

/** The box over a rear wheel. */
function boxes() {
  const { x, radius } = BOX;
  const middle = shape.arches[1];
  const turns = evenly(Math.asin((FLOOR.front - middle.y) / radius), Math.PI - Math.asin((FLOOR.rear - middle.y) / radius), 20); // in front it comes down to the lower floor
  const low = (z) => (z > FLOOR.step[1] - 0.01 ? FLOOR.front : FLOOR.rear); // down to the foot of the step between them
  const r = 0.022;
  const section = contour([[0.72, radius], [x, radius, r], [x, radius - 0.09]], { steps: 3, flip: true });
  const over = net(turns.map((a) => section.map(({ q: [u, v], n: [nu, nv] }) => ({ p: [u, middle.y + v * Math.sin(a), middle.z + v * Math.cos(a)], n: [nu, nv * Math.sin(a), nv * Math.cos(a)] }))));
  const wall = sheet(turns.map((a) => {
    const [y, z] = [middle.y + (radius - 0.09) * Math.sin(a), middle.z + (radius - 0.09) * Math.cos(a)];
    return [[x, Math.min(y, low(z)), z], [x, y, z]];
  }), towards(-1, 0, 0), 1);
  return fitted('liner', HEX.liner, both([over, wall]));
}

/** The inside of a door: a panel that stands out from the wall, with a strap to pull it shut by. */
function doors() {
  const [from, to] = [-0.405, 0.560];
  const inner = (y, z) => shape.wide(Math.min(y, 0.96), z) - 0.135;
  const rows = evenly(from, to, 8).map((z) => {
    const k = ease(from, from + 0.05, z) * ease(to, to - 0.05, z);
    const top = shape.deck(z) - 0.085;
    return contour([[top, 0.0], [top - 0.020, 0.018, 0.012], [0.80, 0.020, 0.2], [0.600, 0.018, 0.012], [0.580, 0.0]], { steps: 2 }).map(({ q: [y, out] }) => [inner(0.80, z) - out * k, y, z]);
  });
  const panel = sheet(rows, towards(-1, 0, 0), 0.9);
  const strap = placed(block(0.010, 0.030, 0.230, 0.004, { steps: 1 }), [inner(0.8, 0.10) - 0.040, 0.905, 0.060]);
  const ends = [-0.050, 0.170].flatMap((z) => placed(block(0.034, 0.040, 0.030, 0.006), [inner(0.8, z) - 0.028, 0.905, z]));
  return [...fitted('dull', 0x2a2e2e, both([panel])), ...fitted('dull', 0x5d4130, both(strap)), ...fitted('satin', HEX.trim, both(ends))];
}

export const tubInside = () => [...edge(), ...floor(), ...boxes(), ...doors()];
