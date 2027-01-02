// What is bolted onto the bodywork: mirrors, handles, rails, spoilers, wipers, aerials, license plates. Each gives [[shapes, finish], ...] for the lists of levels.mjs. What stands
// on one side is made for the left half; what lies in the middle belongs to the list `whole`.
import { box, put, THREE } from '../lib.mjs';
import { evenly, root } from '../shared/curves.mjs';
import { onto } from '../shared/onto.mjs';
import { PLATE } from '../shared/plate.mjs';
import { vec } from '../shared/skin.mjs';
import { cushion, sheet, towards } from '../shared/solids.mjs';
import { COLOR, inColor } from './finish.mjs';

const onSide = (s, y, z) => onto(s.outside, [1.6, y, z], [0, y, z]);
const above = (s, x, z) => root((y) => s.outside(x, y, z), s.belt(z), s.d.height + 0.4);

/**
 * The mirror on the left door. `at` [height, z] is where its foot stands, `size` [across, high, deep] its housing, which stands `out` metres away from the door and is turned
 * outwards by `turn`, radians. `finish` is that of the housing, 'paint' or 'gloss'. In the U.S. the indicators in it are common, but at this size nobody sees them.
 */
export function mirror(s, { at: [y, z], size: [w, h, d] = [0.23, 0.155, 0.13], out = 0.06, up = 0.05, turn = 0.12, finish = 'paint' }) {
  const x = s.wide(y, z) + out + w / 2;
  const place = (g, back = 0) => put(g.translate(0, 0, back).rotateY(turn), x, y + up, z);
  const flat = d * 0.40; // so far behind its middle the housing is cut off, and there is the glass
  const housing = cushion(w, h, d, 4, [2, 2, 2]);
  const { position } = housing.attributes;
  for (let k = 0; k < position.count; k++) position.setZ(k, Math.max(position.getZ(k), -flat));
  return [
    [[place(housing)], finish],
    [[place(new THREE.PlaneGeometry(w * 0.80, h * 0.78).rotateY(Math.PI), -flat - 0.001)], 'mirror'],
    inColor(COLOR.trim, put(box(out + 0.1, 0.045, 0.07), x - w / 2 - out / 2 + 0.01, y + up * 0.2, z + 0.01, 0, 0, 0.25)),
  ];
}

/** A handle on a door, at [height, z]. */
export function handle(s, [y, z], finish = 'paint') {
  const { p } = onSide(s, y, z);
  return [[put(cushion(0.032, 0.030, 0.20, 5, [1, 1, 2]), p[0] + 0.016, y, z)], finish];
}

/** A rail along the roof from `from` to `to`, `x` metres from the middle. */
export function roofRail(s, { from, to, x, high = 0.035, finish = 'dull' }) {
  const middle = (from + to) / 2;
  const rows = evenly(from, to, 6).map((z, k, { length }) => {
    const u = x - 0.03 * ((z - middle) / (to - middle)) ** 2;
    const y = above(s, u, z) + (k === 0 || k === length - 1 ? 0.002 : high);
    return [[-0.014, -0.03], [-0.014, 0], [0, 0.007], [0.014, 0], [0.014, -0.03]].map(([a, b]) => [u + a, y + b, z]);
  });
  const bar = sheet(rows, (_, n) => n[1], 0.9);
  return finish === 'dull' ? inColor(COLOR.trim, bar) : [[bar], finish];
}

/**
 * The lip over a back window: its left half. It begins at `z` on the roof, reaches `long` metres back and is `thick`; at the side, `wide` from the middle, it stands `bow` further ahead. Its lower side
 * goes into the bodywork so far below the roof, and after such a share of its length: `foot`.
 */
export function spoiler(s, { z: from, long, wide, bow = 0.045, thick = 0.022, rise = 0, foot = [thick + 0.035, 0.45] }) {
  const rows = evenly(0, wide, 5).map((x) => {
    const z = from + bow * (x / wide) ** 2;
    const y = above(s, x, z);
    return [[x, y + 0.003, z], [x, y - 0.004 + rise, z - long], [x, y - 0.004 + rise - thick, z - long - 0.003], [x, y - foot[0], z - long * foot[1]]];
  });
  const end = sheet([rows.at(-1).slice(0, 2), [rows.at(-1)[3], rows.at(-1)[2]]], towards(1, 0, 0));
  return [[sheet(rows, (p, n) => n[1] - n[2], 0.5), end], 'paint'];
}

/** The aerial on the roof, a fin. */
export function fin(s, z, finish = 'gloss') {
  const y = above(s, 0, z);
  const side = (x) => sheet([[[x, y - 0.01, z + 0.10], [0, y - 0.004, z + 0.11]], [[x, y - 0.01, z - 0.04], [0, y + 0.062, z - 0.035]], [[x, y - 0.01, z - 0.07], [0, y + 0.058, z - 0.065]]], towards(x, 0.2, 0), 0.7);
  return [[side(0.022), side(-0.022)], finish];
}

/** A wiper on a window, a thin bar between two places [x, y] seen from the front (way 1) or the back (-1). */
export function wiper(s, way, from, to) {
  const [a, b] = [from, to].map(([x, y]) => {
    const { p, n } = onto(s.cabin, [x, y, way * 4], [x, y, 0]);
    return p.map((v, k) => v + n[k] * 0.012);
  });
  const along = vec.minus(b, a);
  const g = box(0.016, 0.012, vec.length(along)).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...vec.unit(along))));
  return inColor(COLOR.trim, g.translate(...a.map((v, k) => v + along[k] / 2)));
}

/**
 * The high brake lamp below the lip of the roof, `wide` metres, at a height on the back of the cabin. It ends just outside of the skin, which is thinned out later and moves a little, and has no face to
 * the front: or one would see it light up through the windshield.
 */
export function highLamp(s, { y, wide, high = 0.022 }) {
  const skin = (x, up) => onto(s.cabin, [x, up, -6], [x, up, 0]).p[2];
  const back = skin(0, y) - 0.015;
  const rows = [[-1, 1], [-1, -1], [1, -1], [1, 1], [-1, 1]].map(([side, up]) => [(side * wide) / 2, y + (up * high) / 2]);
  const rim = sheet(rows.map(([x, up]) => [[x, up, back], [x, up, Math.max(back, skin(x, up) - 0.008)]]), (p, n) => n[0] * p[0] + n[1] * (p[1] - y), 0.3);
  return [[rim, sheet([high / 2, -high / 2].map((up) => [-1, 1].map((side) => [(side * wide) / 2, y + up, back])), towards(0, 0, -1))], 'brakelight'];
}

/**
 * A license plate in the middle: its height, and z where it stands, on a black holder. `way` is 1 in front and -1 at the back, `lean` how far its upper edge leans to the
 * front, radians. The game writes a number on it, from edge to edge.
 */
export function plate(y, z, way, { lean = 0, size = [PLATE.width, PLATE.height] } = {}) {
  const turned = (g) => put(g.rotateY(way > 0 ? 0 : Math.PI), 0, y, z, lean);
  return [[[turned(new THREE.PlaneGeometry(...size).translate(0, 0, 0.008))], 'plate'], inColor(COLOR.trim, turned(box(size[0] + 0.02, size[1] + 0.018, 0.012)))];
}
/** Where the bodywork is in the middle at a height, in front (1) or behind (-1): the z for plate(). */
export const face = (s, y, way, x = 0) => onto(s.outside, [x, y, way * 6], [x, y, 0]).p[2];
