// Wheels: 22.5 inch forged aluminum discs with 295/75 tires. The origin is in the middle of the hub, for a pair half way between
// its tires, and +x is the outside; on the right the same wheels stand turned round.
//
// The same disc is used everywhere. In front its hollow side looks inwards, so that hub and nuts stand out beyond the tire; of a
// pair the outer disc is turned the other way and lies deep inside.
import { put, THREE } from '../lib.mjs';
import { paint } from '../parts/roadside.mjs';
import { evenly, lerp } from '../shared/curves.mjs';
import { outwards, sheet, towards, turned } from '../shared/solids.mjs';
import { WHEEL } from './plan.mjs';

const R = WHEEL.radius;
/** Segments round the tire and the outer edge of the rim. */
const ROUND = 40;
/** Colours, to be multiplied with those of the materials `metal` and `tyre`. */
const COLOUR = {
  face: 0xffffff, barrel: 0xb4b6b8, dark: 0x1d1f21, hub: 0x8e9295, iron: 0x3b3634, nut: 0xd8dadc, cap: 0xc9cdd0, rubber: 0xffffff, slot: 0x606060,
};
const outside = towards(1, 0, 0);

/** Half the tread from the middle outwards, [x, radius], with two grooves: broad ribs in front, narrower and deeper cut behind. */
const TREAD = {
  steer: [
    [0, R], [0.0205, R], [0.022, R - 0.013], [0.031, R - 0.013], [0.0325, R - 0.0005], [0.0695, R - 0.0016], [0.071, R - 0.014],
    [0.080, R - 0.014], [0.0815, R - 0.0026], [0.109, R - 0.0050], [0.121, R - 0.012],
  ],
  drive: [
    [0, R], [0.0275, R - 0.0003], [0.029, R - 0.018], [0.0385, R - 0.018], [0.040, R - 0.0006], [0.074, R - 0.0020], [0.0755, R - 0.019],
    [0.085, R - 0.019], [0.0865, R - 0.0032], [0.112, R - 0.0055], [0.123, R - 0.013],
  ],
};
/** The side from the shoulder down to the rim, and the same for the sides that hardly anyone sees. */
const WALL = [
  [0.1285, R - 0.030], [0.1295, R - 0.036], [0.1355, R - 0.062], [0.1392, R - 0.088], [0.1400, R - 0.112], [0.1385, R - 0.140],
  [0.1345, R - 0.166], [0.1290, R - 0.186], [0.1262, R - 0.1885], [0.1210, R - 0.202], [0.1140, R - 0.2150],
];
const PLAIN = [WALL[0], WALL[3], WALL[6], WALL.at(-1)];

/** A tire with its middle at `x`. Only `outer` tires show their outer wall. */
function tire(kind, x, outer) {
  const inside = [...TREAD[kind].slice(1), ...PLAIN].reverse().map(([a, r]) => [r, x - a]);
  return turned([...inside, ...[...TREAD[kind], ...(outer ? WALL : PLAIN)].map(([a, r]) => [r, x + a])], ROUND, { crease: 0.5 });
}

/**
 * Slots across the shoulders of a drive tire with its middle at `x`, which give it the bite that a front tire does not need. They are
 * dark strips just above the rubber: at a centimetre wide nobody sees how deep they are.
 */
function slots(x) {
  const [count, wide, slant] = [48, 0.0055, 0.012];
  const line = [[0.0868, R - 0.0032], [0.1120, R - 0.0055], [0.1230, R - 0.0130], [0.1285, R - 0.0300]]; // along the shoulder
  return Array.from({ length: count }, (_, k) => [-1, 1].map((s) => {
    const middle = ((k + (s > 0 ? 0.5 : 0)) * 2 * Math.PI) / count;
    return sheet(line.map(([a, r], i) => [-1, 1].map((t) => {
      const turn = middle + (t * wide + (s * slant * i) / 3) / R;
      return [x + s * a, (r + 0.0015) * Math.cos(turn), (r + 0.0015) * Math.sin(turn)];
    })), (p, n) => n[1] * p[1] + n[2] * p[2], 1);
  })).flat();
}

/** Hand holes in the cone of the disc, and the nuts further in: how many, how far out, and how big. */
const HOLES = { count: 10, at: 0.2215, wide: 0.0285, high: 0.0235, deep: 0.016 };
const NUTS = { count: 10, at: 0.1429 };

/**
 * The cone of the disc between two radii, seen from outside and pierced by the hand holes; `x(r)` is its shape. One tenth is drawn as
 * three rings of points, the hole, one round it, and the edge of the tenth, and then turned round the hub ten times.
 */
function cone([r0, r1], x) {
  const { count, at, wide, high, deep } = HOLES;
  const step = (2 * Math.PI) / count;
  const between = (p, q, t) => p.map((v, k) => lerp(v, q[k], t));
  const corners = [[r0, -step / 2], [r0, step / 2], [r1, step / 2], [r1, -step / 2]]; // [radius, angle]
  const edge = corners.flatMap((p, k) => [0, 0.25, 0.5, 0.75].map((t) => between(p, corners[(k + 1) % 4], t)));
  const round = edge.length;
  const hole = edge.map((_, k) => 2 * Math.PI * (k / round - 0.375)).map((t) => [at + high * Math.sin(t), (wide * Math.cos(t)) / at]);
  const points = [...hole, ...hole.map((p, k) => between(p, edge[k], 0.45)), ...edge];
  const triangles = [0, round].flatMap((ring) => hole.flatMap((_, k) => {
    const [a, b] = [ring + k, ring + ((k + 1) % round)];
    return [a, b, a + round, b, b + round, a + round];
  }));
  const slant = (r) => (x(r + 0.002) - x(r - 0.002)) / 0.004;
  const [position, normal, index, walls] = [[], [], [], []];
  for (let k = 0; k < count; k++) {
    const place = ([r, a], back = 0) => [x(r) - back, r * Math.cos(a + k * step), r * Math.sin(a + k * step)];
    const first = position.length / 3;
    for (const q of points) {
      const l = Math.hypot(1, slant(q[0]));
      position.push(...place(q));
      normal.push(1 / l, (-slant(q[0]) * Math.cos(q[1] + k * step)) / l, (-slant(q[0]) * Math.sin(q[1] + k * step)) / l);
    }
    index.push(...triangles.map((i) => first + i));
    const [, cy, cz] = place([at, 0]);
    walls.push(sheet([...hole, hole[0]].map((q) => [place(q), place(q, deep)]), (p, n) => -(n[1] * (p[1] - cy) + n[2] * (p[2] - cz)), 0.9));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normal), 3));
  g.setIndex(index);
  return { face: g, walls };
}

/** Bolts or nuts in a circle on a face at `x`: their number, radius of the circle, size at the foot and at the top, and height. */
const ring = (count, x, at, [foot, top], high, turn = 0) => Array.from({ length: count }, (_, k) => {
  const a = ((k + turn) * 2 * Math.PI) / count;
  const set = (g, off) => put(g.rotateZ(-Math.PI / 2), x + off, at * Math.cos(a), at * Math.sin(a));
  return [set(new THREE.CylinderGeometry(top, foot, high, 6, 1, true), high / 2), set(new THREE.CircleGeometry(top, 6).rotateX(-Math.PI / 2), high)];
}).flat();

/** The outer edge of a rim whose middle is at `x`, and the way in to where the disc begins. */
const flange = (x) => turned([
  [0.300, 0.101], [0.2985, 0.1145], [0.2935, 0.1180], [0.2885, 0.1165], [0.2835, 0.108], [0.276, 0.096],
].map(([r, d]) => [r, x + d]), ROUND, { facing: outside, crease: 0.6 });
/** The ten nuts of a wheel, on a face at `x`. */
const nuts = (x) => ring(NUTS.count, x, NUTS.at, [0.0185, 0.0150], 0.026, 0.5);

/** The wheel of the front axle, with an oil-filled hub under a cap. */
function steerWheel() {
  const disc = cone([0.178, 0.262], (r) => lerp(0.166, 0.086, Math.max(0, (r - 0.178) / 0.084) ** 1.12));
  const edge = turned([[0.276, 0.096], [0.262, 0.086]], ROUND, { facing: outside });
  const plateau = turned([[0.178, 0.166], [0.172, 0.1705], [0.112, 0.1715]], ROUND, { facing: outside, crease: 0.4 });
  const hub = turned([
    [0.112, 0.1715], [0.111, 0.190], [0.1035, 0.200], [0.081, 0.201], [0.079, 0.206], [0.078, 0.236], [0.071, 0.2475], [0.040, 0.2520],
  ], 24, { crease: 0.45 });
  const glass = turned([[0.040, 0.2520], [0.038, 0.2500], [0.014, 0.2500]], 16, { facing: outside });
  const plug = turned([[0.014, 0.2500], [0.013, 0.2555], [0, 0.2560]], 10, { facing: outside, crease: 0.5 });
  const inside = turned([[0.262, 0.07], [0.262, -0.105], [0.285, -0.118]], 24, { facing: outwards(-1) });
  const drum = turned([[0.262, 0.045], [0.205, 0.045], [0.205, -0.10], [0.09, -0.10]], 20, {
    facing: (p, n) => n[0] * 0.2 + n[1] * p[1] + n[2] * p[2], crease: 0.5,
  });
  const screws = ring(6, 0.200, 0.0925, [0.0065, 0.0060], 0.008); // of the hub's cap
  return [
    ...paint(COLOUR.face, disc.face, flange(0), edge, plateau), ...paint(COLOUR.dark, ...disc.walls, glass, inside),
    ...paint(COLOUR.iron, drum), ...paint(COLOUR.nut, ...nuts(0.1712), ...screws), ...paint(COLOUR.cap, hub, plug),
  ];
}

/** The two wheels at one end of a drive axle, with the flange of the axle in their middle. */
function driveWheels() {
  const middle = WHEEL.dual / 2;
  const disc = cone([0.186, 0.262], (r) => lerp(0.014, 0.090, Math.max(0, (r - 0.186) / 0.076) ** 1.1));
  const barrel = turned([
    [0.276, middle + 0.096], [0.268, middle + 0.07], [0.264, middle + 0.02], [0.262, 0.090],
  ], ROUND, { facing: outwards(-1), crease: 0.6 });
  const plateau = turned([[0.186, 0.014], [0.180, 0.011], [0.108, 0.011]], ROUND, { facing: outside, crease: 0.4 });
  const hub = turned([
    [0.108, 0.011], [0.106, 0.135], [0.098, 0.146], [0.094, 0.158], [0.060, 0.160], [0.055, 0.172], [0.035, 0.176], [0, 0.176],
  ], 22, { crease: 0.45 });
  // the inner wheel, seen from behind the axle: its rim, and the brake drum that fills it
  const inwards = (sign) => (p, n) => -n[0] * 0.3 + sign * (n[1] * p[1] + n[2] * p[2]);
  const inner = turned([
    [0.300, -middle - 0.101], [0.2935, -middle - 0.118], [0.283, -middle - 0.108], [0.264, -middle - 0.02], [0.262, -0.09], [0.212, -0.05],
  ], 24, { facing: inwards(-1), crease: 0.6 });
  const drum = turned([[0.212, -0.05], [0.212, -0.275], [0.200, -0.292], [0.075, -0.292]], 20, { facing: inwards(1), crease: 0.5 });
  const screws = ring(8, 0.158, 0.077, [0.0095, 0.0085], 0.016); // of the flange that drives the wheels
  return [
    ...paint(COLOUR.face, disc.face, flange(middle), plateau), ...paint(COLOUR.barrel, barrel, inner), ...paint(COLOUR.dark, ...disc.walls),
    ...paint(COLOUR.iron, drum), ...paint(COLOUR.nut, ...nuts(0.0112), ...screws), ...paint(COLOUR.hub, hub),
  ];
}

/** Geometries by material: a single wheel of the front axle ('steer'), or a pair of a rear one ('drive'). */
export function wheel(kind) {
  if (kind === 'steer') return { tyre: paint(COLOUR.rubber, tire('steer', 0, true)), metal: steerWheel() };
  const [outer, inner] = [WHEEL.dual / 2, -WHEEL.dual / 2];
  return {
    tyre: [...paint(COLOUR.rubber, tire('drive', outer, true), tire('drive', inner, false)), ...paint(COLOUR.slot, ...slots(outer), ...slots(inner))],
    metal: driveWheels(),
  };
}
