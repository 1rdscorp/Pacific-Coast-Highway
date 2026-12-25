// The plain inside of the cab that one sees through the windows from some way off: the game shows it while the camera is too far away for
// the fine one. Simple shapes in the same places and colours, without pictures, all in one draw call.
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { box, put, THREE } from '../../lib.mjs';
import { paint } from '../../parts/roadside.mjs';
import { both } from '../../shared/bars.mjs';
import { ease, evenly, lerp, root } from '../../shared/curves.mjs';
import { onto } from '../../shared/onto.mjs';
import { mirrored } from '../../shared/skin.mjs';
import { cushion, sheet, towards } from '../../shared/solids.mjs';
import { cabLining } from '../cabPanels.mjs';
import { cab, door, flank, within } from '../cabShape.mjs';
import { HEX } from './looks.mjs';
import { BACK, CENTRE, FLOOR, SEAT, STEERING } from './plan.mjs';

/** The game lights this one as if it stood in the open. So its colours are as much darker as the light in the cab is weaker. */
const SHADE = 0.3;

const inside = (y, z) => door(y, z) - 0.06;

/** A seat with its headrest. */
function seat(x, z) {
  const back = (g, up, out = 0) => put(put(g, 0, up, out), x, FLOOR + 0.50, z - 0.20, -0.20);
  return [
    ...paint(HEX.black, box(0.42, 0.30, 0.46, x, FLOOR + 0.15, z)),
    ...paint(HEX.sand, put(cushion(0.52, 0.16, 0.53, 5, [4, 2, 4]), x, FLOOR + 0.41, z)),
    ...paint(HEX.sand, back(cushion(0.51, 0.70, 0.15, 5, [4, 6, 2]), 0.36), back(cushion(0.31, 0.21, 0.12, 4, [3, 3, 2]), 0.785, 0.02)),
  ];
}

/** Dashboard: one sheet from door to door, higher in front of the driver, with the middle turned towards him. */
function dashboard() {
  const rows = evenly(-0.93, 0.93, 26).map((x) => {
    const a = Math.abs(x);
    const screen = onto(cab, [Math.min(a, 0.9), 2.062, 0.6], [Math.min(a, 0.9), 2.062, -1.8]).p[2] - 0.03;
    const hump = ease(0.34, 0.24, Math.abs(x - SEAT)); // over the gauges
    const centre = ease(0.325, 0.26, x) * ease(-0.20, -0.08, x); // the panel in the middle
    const near = -0.715 + 0.03 * hump - centre * lerp(0.115, 0.0, ease(-0.09, 0.30, x));
    const top = 2.07 + 0.12 * hump;
    return [
      [2.05, screen], [lerp(2.06, top, 0.6), lerp(screen, near, 0.6)], [top, near + 0.05], [top - 0.02, near], [top - 0.05, near + 0.05],
      [1.92, near + 0.05 + 0.03 * hump], [1.62, near + 0.07], [1.45, -0.46], [FLOOR, -0.48],
    ].map(([y, z]) => within([x, y, z], 0.01));
  });
  return sheet(rows, towards(0, 1, -1), 0.55);
}

/** The large dials and the screen, as patches. */
function patches() {
  const dial = (x, r) => put(new THREE.CircleGeometry(r, 14), x, 2.04, -0.63, -0.36, Math.PI, 0);
  const screen = put(new THREE.PlaneGeometry(0.2, 0.13), 0, 0.15, 0.07).applyMatrix4(CENTRE);
  return paint(HEX.piano, dial(0.72, 0.06), dial(0.48, 0.06), screen);
}

/** A steering wheel that does not turn. */
function wheel() {
  const { at, tilt, radius } = STEERING;
  const arms = [box(2 * radius, 0.045, 0.012), box(0.045, radius, 0.012, 0, -radius / 2, 0)];
  const parts = [new THREE.TorusGeometry(radius, 0.016, 5, 26), cushion(0.17, 0.14, 0.05, 3.4, [3, 3, 1]), ...arms];
  return paint(HEX.charcoal, ...parts.map((g) => put(g, ...at, tilt)));
}

/** Trim of one door, with its armrest. */
function doorTrim() {
  // [height, how far it stands out]
  const section = [[2.02, 0.0], [1.99, 0.04], [1.90, 0.035], [1.78, 0.015], [1.765, 0.075], [1.71, 0.075], [1.69, 0.015], [FLOOR, 0.005]];
  const rows = evenly(-0.52, BACK, 7).map((z) => section.map(([y, d]) => [inside(y, z) - d, y, z]));
  return sheet(rows, towards(-1, 0, 0), 0.5);
}

/** The shelf over the windshield. */
function overhead() {
  const rows = evenly(-0.90, 0.90, 10).map((x) => {
    const front = -0.78 - 0.16 * (Math.abs(x) / 0.9) ** 2;
    return [[2.70, 0.0], [2.69, -0.08], [2.73, -0.23], [2.88, -0.37], [2.90, -0.34]].map(([y, d]) => [x, y, front + d]);
  });
  return sheet(rows, (_, n) => -n[1] - n[2], 0.5);
}

/** The curtain in front of the bunk, in folds. */
function curtain() {
  const rows = evenly(-1.02, 1.02, 44).map((x) => {
    const fold = 0.022 * Math.sin(x * 38);
    const roof = root((y) => cab(x, y, BACK), 2, 3.8) - 0.07;
    return [FLOOR, roof].map((y) => [x, y, BACK - 0.02 + fold]);
  });
  return sheet(rows, towards(0, 0, 1), 1);
}

/** Drawn curtains behind the small windows of the bunk. */
function bunkCurtains() {
  const rows = evenly(-2.56, -3.26, 20).map((z, k) => [2.03, 2.54].map((y) => [flank(y, z) - 0.045 - 0.012 * (k % 2), y, z]));
  return sheet(rows, towards(1, 0, 0), 0.2);
}

/** Geometries for the one material of the far cabin. */
export function farCabin() {
  const lining = cabLining().map(([g]) => g);
  const floor = sheet([-0.46, BACK - 0.03].map((z) => [-1, 1].map((s) => [s * inside(FLOOR, z), FLOOR + 0.01, z])), towards(0, 1, 0));
  const parts = [
    ...paint(HEX.charcoal, dashboard()), ...patches(), ...wheel(), ...seat(SEAT, -1.25), ...seat(-SEAT, -1.33), ...paint(HEX.slate, ...both([doorTrim()])),
    ...paint(HEX.linen, overhead(), ...lining, ...lining.map(mirrored), ...both([bunkCurtains()])), ...paint(HEX.carpet, floor), ...paint(HEX.curtain, curtain()),
  ];
  return parts.map((g) => {
    const { array } = g.attributes.color;
    for (let k = 0; k < array.length; k++) array[k] *= SHADE;
    if (g.attributes.uv) g.deleteAttribute('uv');
    return mergeVertices(g, 1e-5);
  });
}
