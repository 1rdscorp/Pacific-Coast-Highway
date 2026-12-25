// A pair of tyres on white steel wheels with the hub and the brake drum. Origin in the middle of the hub, half way between the
// two tyres; +x is the outside. The wheel on the outside is mounted with its hollow side out, so one looks a good hand deep into
// it; the inner one faces the other way. The right-hand pairs are the same thing turned round.
import { THREE } from '../lib.mjs';
import { blend, rgb, round } from './kit.mjs';
import { paint } from '../parts/roadside.mjs';
import { lerp } from '../shared/curves.mjs';
import { sheet, towards } from '../shared/solids.mjs';
import { TREAD } from './pictures.mjs';
import { TYRE } from './plan.mjs';

const ROUND = 44; // segments round the tyre
const T = TYRE.apart / 2;
const { radius: R, width } = TYRE;
const WHITE = 0xc9cbc7;

/** A 295/75 R 22.5 trailer tyre from the middle of its tread over the shoulder to the rim: [from the middle, radius]. */
const FULL = [
  [0, R], [0.052, R - 0.0006], [0.097, R - 0.003], [0.106, R - 0.008], [0.1135, R - 0.024], [0.12, R - 0.046], [0.1305, R - 0.072],
  [width / 2 - 0.0008, R - 0.106], [width / 2, R - 0.138], [0.1355, R - 0.172], [0.127, R - 0.197], [0.113, R - 0.2125],
];
/** The sides that face each other or the frame are drawn with fewer corners. */
const PLAIN = [FULL[0], FULL[2], FULL[4], FULL[6], FULL[8], FULL[10], FULL[11]];

/** One tyre with its middle at x, with the places in the picture of the rubber. */
function tyre(x, outer, inner) {
  const profile = [...inner.slice(1).reverse().map(([a, r]) => [-a, r]), ...outer];
  const middle = inner.length - 1;
  // metres along the rubber from the middle of the tread
  const way = [0];
  for (let k = 1; k < profile.length; k++) way.push(way[k - 1] + Math.hypot(profile[k][0] - profile[k - 1][0], profile[k][1] - profile[k - 1][1]));
  const faces = profile.slice(1).map(([a, r], k) => [profile[k][1] - r, a - profile[k][0]]).map(([a, b]) => [a, b].map((v) => v / Math.hypot(a, b)));
  const normals = profile.map((_, k) => {
    const [p, q] = [faces[Math.max(0, k - 1)], faces[Math.min(faces.length - 1, k)]];
    const n = [p[0] + q[0], p[1] + q[1]];
    return n.map((v) => v / Math.hypot(...n));
  });
  const [position, normal, uv, index] = [[], [], [], []];
  for (let i = 0; i <= ROUND; i++) {
    const [c, s] = [Math.cos((i / ROUND) * 2 * Math.PI), Math.sin((i / ROUND) * 2 * Math.PI)];
    profile.forEach(([a, r], k) => {
      position.push(x + a, r * c, r * s);
      normal.push(normals[k][0], normals[k][1] * c, normals[k][1] * s);
      uv.push((i / ROUND) * TREAD.repeats, 0.5 + (way[k] - way[middle]) / (2 * TREAD.reach));
    });
  }
  const n = profile.length;
  for (let i = 0; i < ROUND; i++) {
    for (let k = 0; k < n - 1; k++) {
      const a = i * n + k;
      index.push(a, a + n + 1, a + 1, a, a + n, a + n + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [name, list, size] of [['position', position, 3], ['normal', normal, 3], ['uv', uv, 2]]) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), size));
  g.setIndex(index);
  return g;
}

/** Colours a round part by [radius, along]: dirt collects deep inside a wheel. */
function graded(list, look) {
  for (const g of list) {
    const { position: p, color } = g.attributes;
    for (let k = 0; k < p.count; k++) color.setXYZ(k, ...look(Math.hypot(p.getY(k), p.getZ(k)), p.getX(k)));
  }
  return list;
}
const DIRT = rgb(0x3a3128);
/** White at the rim, darker the deeper it lies: brake dust, and less daylight than a computer without shadows would let in. */
const white = (r, x) => blend(rgb(WHITE), DIRT, 0.08 + 0.72 * Math.min(1, Math.max(0, (T + 0.112 - x) / 0.2)) ** 0.8 * (r > 0.25 ? 1 : 0.72));

/** The dish of the outer wheel: [radius, along], from the rim down to the face that is bolted to the hub. */
const DISH = [[0.2565, 0.094], [0.243, 0.08], [0.217, 0.047], [0.192, 0.02], [0.175, 0.0115], [0.112, 0.0115]];
const HANDS = 5;
const NUTS = 10;

/** Angles at which the dish has corners. Its rings all share them, or fine cracks would open between one and the next. */
const STEPS = 32; // round each hole
const RING = Array.from({ length: STEPS + 1 }, (_, k) => (k / STEPS) * 2 * Math.PI).map((t) => {
  const [c, s] = [Math.cos(t), Math.sin(t)];
  return { c, s, edge: 1 / Math.max(Math.abs(c), Math.abs(s)) }; // `edge` reaches out to a square round the hole
});
const SHARE = (2 * Math.PI) / HANDS;
const ANGLES = Array.from({ length: HANDS }, (_, h) => RING.filter(({ c, s }) => s >= Math.abs(c) - 1e-9).map(({ c, edge }) => (h - (c * edge) / 2) * SHARE))
  .flatMap((list) => list.slice(0, -1)).concat((HANDS - 0.5) * SHARE);

/** How far out the dish is at a radius, metres. */
function dish(r) {
  const k = Math.min(DISH.length - 1, Math.max(1, DISH.findIndex(([q]) => q <= r + 1e-9)));
  const [a, b] = [DISH[k - 1], DISH[k]];
  return lerp(a[1], b[1], (a[0] - r) / (a[0] - b[0]));
}

/** Lets light run over the dish as over one pressed sheet, whatever pieces it is made of. */
function pressed(g) {
  const { position: p, normal: n } = g.attributes;
  const REACH = 0.011;
  for (let k = 0; k < p.count; k++) {
    const [y, z] = [p.getY(k), p.getZ(k)];
    const r = Math.hypot(y, z);
    const steep = (dish(Math.min(r + REACH, DISH[0][0])) - dish(Math.max(r - REACH, DISH.at(-1)[0]))) / (2 * REACH);
    const l = Math.hypot(1, steep);
    n.setXYZ(k, 1 / l, (-steep * y) / r / l, (-steep * z) / r / l);
  }
  return g;
}

/** A ring of the dish between two or more points of its profile. */
const ringOf = (profile) => pressed(sheet(ANGLES.map((a) => profile.map(([r, x]) => [x, r * Math.cos(a), r * Math.sin(a)])), towards(1, 0, 0)));

/** The part of the dish with the hand holes: every hole has its own share of the ring, a frame of flat pieces round an oval. */
function handHoles() {
  const [r0, r1] = [DISH[1][0], DISH[3][0]];
  const place = ([r, a], deep = 0) => [dish(r) - deep, r * Math.cos(a), r * Math.sin(a)];
  const middle = (r0 + r1) / 2;
  return paint(WHITE, Array.from({ length: HANDS }, (_, h) => h * SHARE).flatMap((a0) => {
    const ring = RING.map(({ c, s, edge }) => ({
      oval: [middle + s * 0.0165, a0 - (c * 0.031) / middle], border: [middle + (s * edge * (r0 - r1)) / 2, a0 - (c * edge * SHARE) / 2],
    }));
    const [y, z] = [middle * Math.cos(a0), middle * Math.sin(a0)];
    return [
      pressed(sheet(ring.map(({ oval, border }) => [place(border), place([lerp(border[0], oval[0], 0.7), lerp(border[1], oval[1], 0.7)]), place(oval)]), towards(1, 0, 0))),
      sheet(ring.map(({ oval }) => [place(oval), place(oval, 0.012)]), (p, n) => -(n[1] * (p[1] - y) + n[2] * (p[2] - z)), 0.9),
    ];
  }));
}

function rim() {
  const at = [0, 0, 0];
  const turn = (profile, segments, options) => round(WHITE, profile, segments, 'x', at, options);
  const flange = [[0.301, 0.1125], [0.3005, 0.1185], [0.2955, 0.1215], [0.29, 0.1195], [0.2855, 0.1125]];
  const barrel = [[0.2855, 0.1125], [0.2815, 0.1], [0.272, 0.055], [0.263, -0.02], [0.2565, -0.076]];
  const outside = [
    ...turn(flange.map(([r, x]) => [r, T + x]), ROUND, { crease: 1 }), ...turn(barrel.map(([r, x]) => [r, T + x]), ROUND, { inside: true, crease: 0.8 }),
    ...paint(WHITE, ringOf(DISH.slice(0, 2)), ringOf(DISH.slice(3))), ...handHoles(),
  ];
  const nut = Array.from({ length: NUTS }, (_, k) => (k * 2 * Math.PI) / NUTS + 0.2).flatMap((a) => (
    round(0x5b5a57, [[0.0165, 0.011], [0.016, 0.031], [0.0105, 0.033], [0.0105, 0.046], [0, 0.046]], 6, 'x', [0, 0.14288 * Math.cos(a), 0.14288 * Math.sin(a)], { crease: 0.7 })));
  const hub = [
    ...round(0x3c3e40, [[0.113, 0.0115], [0.113, 0.026], [0.1, 0.034], [0.085, 0.046], [0.0825, 0.06], [0.0825, 0.094]], 24, 'x', at, { crease: 0.7 }),
    ...round(0x8b8f92, [[0.086, 0.094], [0.086, 0.103], [0.077, 0.108], [0.074, 0.122], [0.064, 0.128], [0.03, 0.1285]], 24, 'x', at, { crease: 0.7 }),
    ...round(0x2a1512, [[0.03, 0.1285], [0.028, 0.133], [0, 0.133]], 12, 'x', at, { crease: 0.7 }),
  ];
  // what shows through the hand holes, and the inner wheel seen from under the trailer
  const inside = [
    ...round(0x070707, [[0.258, -0.03], [0.12, -0.03]], 20, 'x', at, { look: 1 }),
    ...round(0x77746c, flange.map(([r, x]) => [r, -T - x]), 32, 'x', at, { crease: 1 }),
    ...round(0x56534c, [[0.2855, -T - 0.1125], [0.2815, -T - 0.1], [0.268, -T + 0.02]], 32, 'x', at, { inside: true, crease: 0.8 }),
    ...round(0x2c2420, [[0.07, -0.335], [0.2, -0.33], [0.226, -0.318], [0.228, -0.12]], 28, 'x', at, { crease: 0.7 }),
  ];
  return [...graded(outside, white), ...nut, ...hub, ...inside];
}

/** [geometries, material name] of the pair on the left. */
export const wheels = () => [[[tyre(T, FULL, PLAIN), tyre(-T, PLAIN, PLAIN)], 'tyre'], [rim(), 'rim']];
