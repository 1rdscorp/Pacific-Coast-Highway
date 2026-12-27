// The head of somebody in full view, modelled like clay (clay.mjs): a face with a nose, lips and ears, sunglasses, and hair, short or long and taken along by the wind.
import { evenly } from '../shared/curves.mjs';
import { sheet, towards } from '../shared/solids.mjs';
import { box, THREE } from '../lib.mjs';
import { bone, carve, clay, egg, figure, fuse, shared, side, within } from './clay.mjs';

/** Outline of the lips, seen from the front. All places here are measured from the middle of the head, which looks along +z. */
const LIPS = [[-0.022, -0.054], [0, -0.049], [0.022, -0.054], [0, -0.063]];
const RED = 0x8e2f2c;
/** Where the strands of long hair begin at the back of the head: [aside, up, how thick]. */
const STRANDS = [[0.055, -0.03, 0.045], [0.022, -0.06, 0.050], [-0.022, -0.05, 0.050], [-0.055, -0.03, 0.045], [0, 0.01, 0.050]];
const QUIFF = egg([0.008, 0.112, 0.036], [0.058, 0.030, 0.048]);

/**
 * `at` is the middle of the head and `neck` a place in the chest where the neck begins, both [x, y, z]. `turn` is how far it is turned to the left and `nod` how far it looks down, radians.
 * `slim` makes it narrower, `locks` is long hair. Gives [[shapes, finish], ...].
 */
export function head({ at, neck, turn = 0, nod = 0, skin, hair, slim = false, locks = false }) {
  const wide = slim ? 0.94 : 1;
  const place = new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(nod, turn, 0, 'YXZ')), new THREE.Vector3(1, 1, 1));
  const throat = new THREE.Vector3(...neck).applyMatrix4(place.clone().invert()).toArray();
  const parts = [...face(throat, { wide, slim, skin }), ...mop({ wide, locks, hair }), shades(wide)];
  return parts.map(([shapes, finish]) => [[shapes].flat().map((g) => g.clone().applyMatrix4(place)), finish]);
}

function face(throat, { wide, slim, skin }) {
  const skull = fuse(0.035,
    egg([0, 0.028, -0.012], [0.076 * wide, 0.093, 0.096]), egg([0, -0.045, 0.022], [0.056 * wide, 0.066, 0.064]), egg([0, -0.090, 0.056], [0.024 * wide, 0.020, 0.020])); // jaw and chin
  const nose = bone([0, 0.020, 0.080], [0, -0.022, slim ? 0.100 : 0.106], 0.008, slim ? 0.0115 : 0.0135);
  const [brows, lips] = [bone([-0.030, 0.038, 0.074], [0.030, 0.038, 0.074], 0.012), egg([0, -0.055, 0.080], [0.024, 0.0105, 0.010])];
  const ears = [1, -1].map((s) => egg([s * 0.076 * wide, -0.002, -0.012], [0.010, 0.030, 0.019]));
  const neck = bone(throat, [0, -0.050, -0.020], slim ? 0.054 : 0.063, slim ? 0.046 : 0.054);
  const whole = fuse(0.03, fuse(0.012, skull, nose, lips, brows, ...ears), neck);
  return figure(clay(whole, { from: [-0.115, throat[1] - 0.02, Math.min(-0.13, throat[2] - 0.075)], to: [0.115, 0.14, 0.14], cell: 0.0095 }), {
    color: skin, bend: 0.42, off: 0.003,
    zones: [{ in: within(([u, v], n) => (n[2] > 0.3 ? [u, v] : null), LIPS), color: new THREE.Color(skin).lerp(new THREE.Color(RED), slim ? 0.65 : 0.30).getHex() }],
  });
}

/** Hair is a larger skull from which the face is cut out. Short hair stands up a little over the forehead, long hair flies behind in a few strands. */
function mop({ wide, locks, hair }) {
  const strands = STRANDS.map(([u, v, r], k) => {
    const bend = [u * 1.35, v - 0.075, -0.135 - 0.012 * (k % 2)];
    const tip = [u * 1.9 + 0.02 * Math.sin(k * 2.1), v - 0.105 + 0.055 * Math.sin(k * 1.7), -0.245 - 0.03 * (k % 3)];
    return fuse(0.03, bone([u, v, -0.060], bend, r, r * 0.80), bone(bend, tip, r * 0.80, 0.010));
  });
  const nape = side([0, locks ? -0.30 : -0.062, 0], [0, -1, 0.35]); // where short hair ends at the back
  const all = shared(0.014, fuse(0.030, egg([0, 0.034, -0.018], [0.089 * wide, 0.102, 0.106]), ...(locks ? strands : [QUIFF])), nape);
  const [forehead, cheeks] = [egg([0, -0.045, 0.085], [0.072, 0.118, 0.080]), side([0, -0.030, 0.020], [0, 0.55, -0.84])];
  const from = [-0.17, ...(locks ? [-0.28, -0.36] : [-0.12, -0.15])];
  return figure(clay(carve(0.012, all, forehead, cheeks), { from, to: [0.17, 0.16, 0.12], cell: 0.0125 }), { color: hair, bend: 0.55, off: 0.006 });
}

/** Sunglasses: two round panes that follow the face, a bridge between them and the temples. */
function shades(wide) {
  const pane = (s) => sheet([0, 1].map((ring) => evenly(0, 2 * Math.PI, 9).map((a) => {
    const across = 0.034 + Math.cos(a) * 0.029 * ring;
    return [s * across, 0.016 + Math.sin(a) * 0.0215 * ring, 0.103 - 5.5 * across ** 2];
  })), towards(0, 0, 1), 1);
  const temple = (s) => sheet([[0.062, 0.082], [0.074 * wide + 0.004, 0.055], [0.076 * wide + 0.004, -0.020]].map(([u, w]) => [[s * u, 0.030, w], [s * u, 0.019, w]]), towards(s, 0, 0.2), 1);
  return [[pane(1), pane(-1), temple(1), temple(-1), box(0.022, 0.006, 0.006, 0, 0.026, 0.100)], 'gloss'];
}
