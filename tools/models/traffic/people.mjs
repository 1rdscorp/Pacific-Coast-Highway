// People in and on the vehicles of traffic, with few triangles. What tells a person from a doll at 10 yards: shoulders that slope, a neck, hair that is not a cap, sunglasses.
//
//   person({ seat: [x, y, z], reach: [[x, y, z], [x, y, z]], ...WEARS.driver })      gives [[shapes, finish], ...]
//
// `seat` is where the hips rest on the cushion; the person looks along +z. `reach` is where the left and the right hand are, or null for hands in the lap.
import { put, THREE } from '../lib.mjs';
import { paint } from '../parts/roadside.mjs';
import { cushion } from '../shared/solids.mjs';

const at = (v) => new THREE.Vector3(...v);
/** A leg or an arm: a round bar from one place to another that gets thinner. */
export function limb(from, to, r0, r1, sides = 5) {
  const way = at(to).sub(at(from));
  const g = new THREE.CylinderGeometry(r1, r0, way.length(), sides, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize()));
  return g.translate(...at(from).lerp(at(to), 0.5).toArray());
}
/** Where an elbow or a knee is: the two bones are `a` and `b` long, and it points along `out`. */
export function joint(from, to, a, b, out) {
  const [p, way] = [at(from), at(to).sub(at(from))];
  const far = Math.min(way.length(), (a + b) * 0.995);
  const along = (far * far + a * a - b * b) / (2 * far);
  way.normalize();
  const aside = at(out).addScaledVector(way, -at(out).dot(way)).normalize();
  return p.addScaledVector(way, along).addScaledVector(aside, Math.sqrt(Math.max(0, a * a - along * along))).toArray();
}

/** Colors of clothes, skin and hair. */
export const WEARS = {
  driver: { shirt: 0x5a6f80, trousers: 0x2b3038, skin: 0x9a6a50, hair: 0x2a1d14, shades: true },
  passenger: { shirt: 0xa8a294, trousers: 0x39414d, skin: 0xb07d62, hair: 0x6d4a2c, long: true },
  worker: { shirt: 0xb0541a, trousers: 0x2a3140, skin: 0x8a5d45, hair: 0x1c1612, cap: 0x1d2a3a },
};

/**
 * `lean` is how far the back leans back, radians, `turn` how far the head is turned to the left. `legs` ([[x, y, z], [x, y, z]]: the feet) are only made where one can see them.
 * `far` is for the view from further away.
 */
export function person({ seat: [x, y, z], reach = null, legs = null, lean = 0.22, turn = 0, far = false, shirt, trousers, skin, hair, long = false, shades = false, cap = null }) {
  /** A place in the body: aside, up along the back and ahead of it. */
  const body = (u, up, ahead) => [x + u, y + up * Math.cos(lean) + ahead * Math.sin(lean), z - up * Math.sin(lean) + ahead * Math.cos(lean)];
  const round = (w, h, d, plump, cells) => (far ? new THREE.BoxGeometry(w * 0.86, h * 0.92, d * 0.86).deleteAttribute('uv') : cushion(w, h, d, plump, cells));
  const inBody = (g, u, up, ahead) => put(g, ...body(u, up, ahead), -lean);
  const chest = [inBody(round(0.36, 0.40, 0.22, 3.4, [2, 2, 2]), 0, 0.35, 0.02), inBody(round(0.40, 0.17, 0.17, 2.6, [3, 2, 1]), 0, 0.51, 0)];
  const hips = inBody(round(0.35, 0.22, 0.25, 3, [2, 1, 1]), 0, 0.10, 0.03);
  // the head stands upright, however far the back leans
  const neck = body(0, 0.60, 0.015);
  const head = [neck[0], neck[1] + 0.145, neck[2] + 0.03];
  const onHead = (g, u, up, ahead) => put(g, u, up, ahead).rotateY(turn).translate(...head);
  const face = [onHead(round(0.150, 0.215, 0.185, 2.5, [2, 3, 2]), 0, 0, 0), limb(body(0, 0.55, 0), [head[0], head[1] - 0.05, head[2] - 0.02], 0.058, 0.05, far ? 3 : 5)];
  const hat = [onHead(round(0.168, 0.15, 0.195, 2.5, [2, 2, 2]), 0, 0.055, -0.024), ...(long ? [onHead(round(0.18, 0.24, 0.10, 2.6, [2, 2, 1]), 0, -0.035, -0.07)] : [])];
  const dark = shades && !far ? [
    ...[1, -1].map((side) => onHead(new THREE.BoxGeometry(0.052, 0.034, 0.012).rotateY(side * 0.32), side * 0.034, 0.024, 0.084)), onHead(new THREE.BoxGeometry(0.138, 0.010, 0.09), 0, 0.034, 0.035),
  ] : [];
  const peak = cap !== null && !far ? [onHead(new THREE.BoxGeometry(0.13, 0.012, 0.09), 0, 0.065, 0.11)] : [];
  const arms = [1, -1].map((side, k) => {
    const shoulder = body(side * 0.185, 0.525, 0.01);
    const hand = reach ? reach[k] : [x + side * 0.09, y + 0.13, z + 0.26];
    const elbow = joint(shoulder, hand, 0.29, 0.27, [side * 0.8, -1, -0.15]);
    return far ? { sleeves: [limb(shoulder, hand, 0.05, 0.035, 3)], hands: [] } : {
      sleeves: [limb(shoulder, elbow, 0.052, 0.042)],
      hands: [limb(elbow, hand, 0.038, 0.027), put(cushion(0.07, 0.07, 0.09, 2.6, [1, 1, 1]), ...hand)],
    };
  });
  const thighs = legs ? legs.flatMap((foot, k) => {
    const hip = [x + (k ? -0.09 : 0.09), y + 0.06, z + 0.06];
    const knee = joint(hip, foot, 0.43, 0.42, [0, 1, 0.4]);
    return [limb(hip, knee, 0.082, 0.06), limb(knee, foot, 0.058, 0.042)];
  }) : [];
  return [[[
    ...paint(shirt, ...chest, ...arms.flatMap((a) => a.sleeves)), ...paint(skin, ...face, ...arms.flatMap((a) => a.hands)), ...paint(trousers, hips, ...thighs),
    ...paint(cap ?? hair, ...hat, ...peak), ...paint(0x0a0a0b, ...dark),
  ], 'dull']];
}

/** The hands of a driver at ten and two on a steering wheel: its middle, its radius, and how far it leans, radians. */
export const onWheel = ([x, y, z], radius, lean) => [1, -1].map((side) => {
  const a = 0.45; // above level, radians
  return [x + side * radius * Math.cos(a), y + radius * Math.sin(a) * Math.cos(lean), z + radius * Math.sin(a) * Math.sin(lean) - 0.02];
});
