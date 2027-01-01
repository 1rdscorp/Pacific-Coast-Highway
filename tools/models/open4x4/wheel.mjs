// The wheels of the open 4x4: knobby tires on pressed steel wheels with ten slots near the edge, and a small black cap. Origin in the middle of the hub, +x is the outside.
import { THREE } from '../lib.mjs';
import { evenly } from '../shared/curves.mjs';
import { circle, contour, flowing, net, placed, slab, spun, words } from '../shared/forms.mjs';
import { vec } from '../shared/skin.mjs';
import { HEX, TIRE } from './plan.mjs';

const { radius: R, half: W } = TIRE;
const ROUND = 44;
/** Radius of the rim where the tire ends on it, and how far its edge lies outside of the middle of the wheel. */
const RIM = { bead: 0.2285, out: 0.112 };
/** How deep the tread is, metres: new tires of this kind have half an inch. */
const DEEP = 0.0125;
/** Blocks on the way round. Those of two rows beside one another stand half a block apart. */
const BLOCKS = 32;

/** From the plane of a drawing, [radius, along the axle], to the wheel: spun() turns about z, and the axle is x. */
const onAxle = (...shapes) => shapes.flat(Infinity).map((g) => g.applyMatrix4(AXLE));
const AXLE = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0));

/** The tire without its blocks: from the edge of the rim inside over the ground of the tread to the edge outside. */
function carcass() {
  const wall = [[RIM.bead - 0.003, RIM.out - 0.002], [RIM.bead + 0.006, RIM.out + 0.008], [0.262, W - 0.012], [0.315, W - 0.001], [0.366, W - 0.008], [R - DEEP - 0.004, W - 0.030],
    [R - DEEP, W * 0.60]];
  return onAxle(spun(flowing([...wall, ...[...wall].reverse().map(([r, x]) => [r, -x])], { pieces: 1 }), ROUND));
}

/** A point of the tread: `turn` round the wheel, `x` along the axle, at a radius. */
const at = (turn, x, r) => [x, r * Math.cos(turn), r * Math.sin(turn)];
/**
 * A block of rubber over rows of points [turn, x, radius]: `rows` runs across the wheel, each row [first, last] round it. Its walls go down by the depth of the tread and lean out a
 * little. Flat on all sides, with sharp edges, as rubber is cut.
 */
function block(rows, down) {
  const face = (a, b, c, d) => {
    const n = vec.unit(vec.cross(vec.minus(c, a), vec.minus(d, b)));
    return net([[{ p: a, n }, { p: b, n }], [{ p: d, n }, { p: c, n }]]);
  };
  const top = rows.map((row) => row.map((q) => at(...q)));
  const foot = rows.map((row, i) => row.map(([turn, x, r], k) => at(turn + (k ? 1 : -1) * 0.006, x, r - down[i])));
  const shapes = [];
  for (let i = 0; i < rows.length - 1; i++) {
    shapes.push(face(top[i][0], top[i][1], top[i + 1][1], top[i + 1][0]), face(foot[i][0], top[i][0], top[i + 1][0], foot[i + 1][0]), face(top[i][1], foot[i][1], foot[i + 1][1], top[i + 1][1]));
  }
  const last = rows.length - 1;
  return [...shapes, face(foot[0][1], top[0][1], top[0][0], foot[0][0]), face(top[last][1], foot[last][1], foot[last][0], top[last][0])];
}
/** All faces of a list of blocks that look out of the wheel. */
function outwards(list, middle) {
  return list.map((g) => {
    const { position: p, normal: n } = g.attributes;
    const mid = [0, 1, 2].map((c) => (p.array[c] + p.array[c + 3] + p.array[c + 6] + p.array[c + 9]) / 4);
    if (vec.dot([n.getX(0), n.getY(0), n.getZ(0)], vec.minus(mid, middle)) >= 0) return g;
    for (let k = 0; k < n.array.length; k++) n.array[k] *= -1;
    const i = [...g.index.array];
    g.setIndex(i.map((_, k) => i[k - (k % 3) + [0, 2, 1][k % 3]]));
    return g;
  });
}

/** What stands on the side of the tire, in letters that stand out a little: words round a circle, above and below the hub, as one reads them from outside. */
function sidewall() {
  const [low, high] = [0.302, 0.021];
  return [['ALL TERRAIN', 0], ['LT285/70R17', Math.PI]].map(([text, middle]) => {
    const g = words(text, high, { gap: 0.12, smooth: 1 }).translate(0, high / 2, 0).toNonIndexed();
    const { position, normal } = g.attributes;
    for (let k = 0; k < position.count; k++) {
      const [r, turn] = [low + position.getY(k), middle + position.getX(k) / (low + high / 2)]; // whoever looks at the outside of a left wheel sees the front on his left
      position.setXYZ(k, W + 0.0002, r * Math.cos(turn), -r * Math.sin(turn));
      normal.setXYZ(k, 1, 0, 0);
    }
    return g;
  });
}

function tread() {
  const step = (2 * Math.PI) / BLOCKS;
  const made = [];
  const add = (turn, x, rows, down) => made.push(...outwards(block(rows, down), at(turn, x, R - 0.03)));
  for (let k = 0; k < BLOCKS; k++) {
    for (const side of [1, -1]) {
      // the lugs on the shoulder run down the side of the tire, a long one and a short one in turn
      const turn = (k + (side > 0 ? 0 : 0.5)) * step;
      const long = k % 2 === 0;
      const wide = step * 0.335;
      const line = [[0.56, R - 0.0005], [0.865, R - 0.004], [0.985, R - 0.022], [0.990, R - (long ? 0.056 : 0.040)]];
      add(turn, side * W * 0.8, line.map(([x, r], i) => [[turn - wide * (i ? 1 : 0.86), side * W * x, r], [turn + wide * (i ? 1 : 0.86), side * W * x, r]]), [DEEP, DEEP + 0.004, 0.012, 0.004]);
      // two rows in the middle, whose edges run askew
      const inner = (k + (side > 0 ? 0.42 : 0.92)) * step;
      const skew = side * 0.12 * step;
      const row = (x, half, lean) => [[inner + lean - half * step, side * W * x, R], [inner + lean + half * step, side * W * x, R]];
      add(inner, side * W * 0.26, [row(0.045, 0.30, -skew), row(0.28, 0.37, 0), row(0.47, 0.30, skew)], [DEEP, DEEP, DEEP]);
    }
  }
  return made;
}

// ---------------------------------------------------------------- the rim
const SLOTS = { count: 10, at: 0.1665, half: [0.0285, 0.0125] };
/** The disc of the wheel bulges out towards the hub: metres along the axle at a radius. Its slots lie in a flat ring. */
const DISC = { ring: [0.136, 0.198], x: 0.066 };

function steel() {
  const { bead, out } = RIM;
  const turns = evenly(0, 2 * Math.PI, SLOTS.count).slice(1);
  const ring = slab(circle(DISC.ring[1], ROUND), { high: 0.004, round: 0.0005, steps: 1, holes: [circle(DISC.ring[0], ROUND / 2), ...turns.map(slot)], deep: 0.012 });
  const lip = spun(contour([[bead - 0.003, out - 0.010], [bead + 0.0045, out - 0.002, 0.004], [bead - 0.002, out + 0.003, 0.004], [bead - 0.010, out - 0.004, 0.006], [0.213, out - 0.018, 0.01],
    [0.206, 0.082, 0.012], [DISC.ring[1] - 0.001, DISC.x + 0.004]], { steps: 1, flip: true }), ROUND);
  const dome = spun(contour([[DISC.ring[0] + 0.001, DISC.x + 0.004], [0.118, 0.073, 0.02], [0.098, 0.092, 0.014], [0.050, 0.094, 0.006], [0.046, 0.086]], { steps: 2, flip: true }), ROUND / 2 * 1.5);
  return { ring: ring.map((g) => g.translate(0, 0, DISC.x)), lip, dome };
}
/** A slot with round ends, lying along the circle. */
const slot = (turn) => {
  const [a, b] = SLOTS.half;
  const c = [Math.cos(turn), Math.sin(turn)];
  return Array.from({ length: 12 }, (_, k) => {
    const t = (k / 12) * 2 * Math.PI;
    const s = Math.sign(Math.sin(t) || 1);
    const [u, v, nu, nv] = [b * Math.cos(t), (a - b) * s + b * Math.sin(t), Math.cos(t), Math.sin(t)]; // u away from the hub, v along the circle
    return { q: [c[0] * (SLOTS.at + u) - c[1] * v, c[1] * (SLOTS.at + u) + c[0] * v], n: [c[0] * nu - c[1] * nv, c[1] * nu + c[0] * nv] };
  });
};

function hub() {
  const cap = spun(contour([[0.041, 0.078], [0.041, 0.108, 0.004], [0.034, 0.113, 0.006], [0, 0.1145]], { steps: 2, flip: true }), 20);
  const nuts = evenly(0, 2 * Math.PI, 5).slice(1).flatMap((a) => placed(spun(contour([[0.0115, 0], [0.0115, 0.016, 0.004], [0, 0.0185]], { steps: 1, flip: true }), 6),
    [0.0715 * Math.cos(a), 0.0715 * Math.sin(a), 0.091]));
  return { cap, nuts };
}

/** The disc of the brake behind the slots, and its hat. */
const brake = () => ({ disc: spun(contour([[0.060, 0.004], [0.165, 0.004], [0.165, 0.030, 0.002], [0.095, 0.030]], { steps: 1, flip: true }), 32),
  hat: spun(contour([[0.095, 0.030], [0.090, 0.046, 0.004], [0.04, 0.050]], { steps: 1, flip: true }), 20) });
/** What one sees of the rim from behind, where the axle is: its barrel and the back of its disc. Through the slots one looks past it. */
const barrel = () => [
  spun(contour([[DISC.ring[1], DISC.x + 0.002], [0.203, 0.050, 0.01], [0.196, 0.0, 0.01], [0.214, -0.095, 0.02], [RIM.bead - 0.002, -0.108]], { steps: 1, flip: true }), ROUND / 2 * 1.5),
  spun(contour([[0.203, DISC.x - 0.003], [0.136, DISC.x - 0.003], [0.118, 0.069], [0.098, 0.088], [0, 0.088]], { steps: 1 }), ROUND / 2),
];

/** { tire, tread, words, face, dark, inner, disc, hat, nuts }: the shapes of a wheel on the left of the car. */
export function wheel() {
  const { ring, lip, dome } = steel();
  const { cap, nuts } = hub();
  const { disc, hat } = brake();
  return { tire: [carcass()].flat(), tread: tread(), words: sidewall(), face: onAxle(ring, lip, dome), dark: onAxle(cap), inner: onAxle(barrel()), disc: onAxle(disc), hat: onAxle(hat),
    nuts: onAxle(nuts) };
}
/** The colors of these shapes, for paint(). */
export const LOOK = { tire: HEX.groove, tread: HEX.tire, words: 0x383838, face: HEX.foam, dark: 0x141516, inner: 0x6c6a63, disc: HEX.disc, hat: HEX.hat, nuts: HEX.alloy };
