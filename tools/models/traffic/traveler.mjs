// Somebody in an open car, in full view from a few yards away: arms that grow out of the shoulders, a shirt with sleeves and a neckline, a real head (heads.mjs). Modelled like clay
// (clay.mjs), about 1,300 triangles. Behind glass person() in people.mjs is good enough.
//
//   traveler({ seat, reach, ...TRAVELERS.driver })      gives [[shapes, finish], ...], as person() does
//
// `seat` is where the hips rest on the cushion, `reach` where the left and the right hand are, `knees` where the knees are, all [x, y, z]. `lean` is how far the back leans back,
// `turn` how far the head is turned to the left and `nod` how far it looks down, radians.
import { bone, clay, egg, figure, fuse, shared, side } from './clay.mjs';
import { head } from './heads.mjs';
import { joint } from './people.mjs';

/** Two people on a day off. `slim` makes waist, shoulders and arms narrower, `sleeve` is how far down the arm the shirt reaches, metres, `locks` is hair that flies behind. */
export const TRAVELERS = {
  driver: { shirt: 0xd8d5cb, trousers: 0x55606e, skin: 0xa47c68, hair: 0x2b211a, sleeve: 0.17 },
  passenger: { shirt: 0xb04a3a, trousers: 0xc9bfa6, skin: 0xbc9684, hair: 0x6a4c33, sleeve: 0.05, slim: true, locks: true },
};
/** Halves of hips, waist and chest [across, up, along]; how far out the shoulders are, and how thick; the arms at shoulder, elbow and wrist. Metres. */
const FIGURE = {
  broad: { hips: [0.170, 0.13, 0.125], waist: [0.155, 0.17, 0.105], chest: [0.172, 0.135, 0.115], shoulder: [0.182, 0.072], arm: [0.060, 0.048, 0.034] },
  slim: { hips: [0.165, 0.13, 0.125], waist: [0.128, 0.17, 0.105], chest: [0.148, 0.135, 0.118], shoulder: [0.155, 0.062], arm: [0.050, 0.039, 0.028] },
};
/** Skin lies a little deeper than the cloth beside it. */
const CLOTH = 0.005;

const mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
const minus = (a, b) => a.map((v, k) => v - b[k]);
/** The corners of a box that holds these places and `by` metres more on all sides. */
const round = (places, by) => ({ from: [0, 1, 2].map((k) => Math.min(...places.map((p) => p[k])) - by), to: [0, 1, 2].map((k) => Math.max(...places.map((p) => p[k])) + by) });

export function traveler({ seat: [x, y, z], reach, knees, turn, nod, lean = 0.26, shirt, trousers, skin, hair, sleeve, slim = false, locks = false }) {
  const { hips, waist, chest, shoulder: [out, thick], arm: [r0, r1, r2] } = FIGURE[slim ? 'slim' : 'broad'];
  const sides = [1, -1];
  /** A place in the body: aside, up along the back and ahead of it. */
  const at = (u, up, ahead) => [x + u, y + up * Math.cos(lean) + ahead * Math.sin(lean), z - up * Math.sin(lean) + ahead * Math.cos(lean)];
  const shoulders = sides.map((s) => at(s * out, 0.52, 0));
  const elbows = sides.map((s, k) => joint(shoulders[k], reach[k], 0.29, 0.26, [s * 0.9, -1, -0.2]));

  const trunk = fuse(0.09, egg(at(0, 0.10, 0.01), hips), egg(at(0, 0.26, 0), waist), egg(at(0, 0.41, 0.015), chest), bone(at(-out * 0.62, 0.515, -0.012), at(out * 0.62, 0.515, -0.012), thick));
  const arms = sides.map((s, k) => {
    const [hand, below] = [reach[k], (t) => mix(elbows[k], reach[k], t)];
    const thumb = bone(below(0.90), [hand[0] - s * 0.045, hand[1] + 0.022, hand[2] + 0.012], 0.019, 0.015);
    return fuse(0.025, bone(shoulders[k], elbows[k], r0, r1), bone(elbows[k], below(0.80), r1, r2), fuse(0.02, egg(below(0.98), [0.042, 0.032, 0.052]), thumb));
  });
  const top = side(at(0, 0.60, 0), [0, 1, 0]);
  const upper = clay(shared(0.010, fuse(0.030, trunk, ...arms), top), { ...round([at(-0.24, 0.02, -0.17), at(0.24, 0.62, 0.17), ...shoulders, ...elbows, ...reach], 0.075), cell: 0.0145 });

  // where the shirt ends: below 0 on the skin
  const neckline = side(at(0, 0.578, 0.03), [0, -0.86, slim ? -0.62 : -0.42]); // lower in front
  const sleeves = sides.map((_, k) => {
    const way = minus(elbows[k], shoulders[k]);
    const long = Math.hypot(...way);
    return (p) => Math.max(sleeve - minus(p, shoulders[k]).reduce((sum, v, i) => sum + v * way[i], 0) / long, arms[k](...p) - trunk(...p) + 0.004);
  });

  const thighs = sides.map((s, k) => bone([x + s * 0.092, y + 0.050, z + 0.05], knees[k], 0.085, 0.064));
  const legs = clay(fuse(0.03, egg(at(0, 0.055, 0.02), [0.180, 0.105, 0.135]), ...thighs), { ...round([at(0, 0.05, 0), ...knees], 0.20), cell: 0.022 });
  const neck = at(0, 0.585, 0.005);
  return [
    ...figure(upper, { color: shirt, bend: 0.55, off: 0.006, zones: [(p) => neckline(...p), ...sleeves].map((f) => ({ in: f, color: skin, depth: CLOTH })) }),
    ...figure(legs, { color: trousers, bend: 0.8, off: 0.010 }),
    ...head({ at: [neck[0], neck[1] + 0.138, neck[2] + 0.030], neck: at(0, 0.50, -0.01), turn, nod, skin, hair, slim, locks }),
  ];
}
