// Mirrors: on each door a big flat glass over a smaller convex one, and a third one on the hood for what is right beside the wheels.
//
// The game draws live pictures on all of them. Each glass on the doors is a flat rectangle with texture coordinates from 0 to 1: u to
// the right and v upwards, as the driver sees it. They are aimed so that he sees along the trailer.
import { put, THREE } from '../lib.mjs';
import { paint } from '../parts/roadside.mjs';
import { tube } from '../shared/bars.mjs';
import { evenly, rounded } from '../shared/curves.mjs';
import { onto } from '../shared/onto.mjs';
import { mirrored, vec } from '../shared/skin.mjs';
import { cushion, sheet } from '../shared/solids.mjs';
import { EYE } from './cabin/plan.mjs';
import { HEX } from './colours.mjs';
import { onFlank } from './fittings.mjs';
import { hood } from './hoodShape.mjs';

const { unit } = vec;

/** Size of the housing on a door. */
const HOUSING = { wide: 0.218, high: 0.535, deep: 0.160 };
/**
 * Middle of the housing on each door, as if both were on the left, and how far it is turned towards the driver, radians. The right one is
 * further back, or the pillar would hide it from him; the left one stays in front, where he sees it without turning his head far.
 */
const SIDES = { left: { at: [1.478, 2.145, -0.560], turn: 0.42 }, right: { at: [1.478, 2.145, -0.730], turn: 0.63 } };
/** The two glasses: width, height, and height of their middle above that of the housing. */
const GLASS = { flat: [0.170, 0.300, 0.086], wide: [0.170, 0.146, -0.154] };

/** For one of the SIDES: turns a place on its housing, u across (away from the truck), v up and w forwards, into one beside the truck. */
const inHousing = ({ at: [x, y, z], turn }) => ([u, v, w]) => {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return [x + u * c + w * s, y + v, z - u * s + w * c];
};

/** The shell: a rounded box, open at the back, that gets smaller towards the front like the nose of a boat, and the rim round the glasses. */
function housing(side) {
  const placed = inHousing(side);
  const [w, h] = [HOUSING.wide / 2, HOUSING.high / 2];
  const loop = rounded([[-w, -h, 0.055], [w, -h, 0.055], [w, h, 0.055], [-w, h, 0.055]], { step: 0.32 });
  loop.push(loop[0]);
  const at = (share, forward) => loop.map(([u, v]) => placed([u * share, v * (0.4 + 0.6 * share), forward]));
  const middle = placed([0, 0, HOUSING.deep * 0.3]);
  const away = (p, n) => n[0] * (p[0] - middle[0]) + 0.2 * n[1] * (p[1] - middle[1]) + n[2] * (p[2] - middle[2]);
  const shell = sheet([0, 0.15, 0.32, 0.5, 0.68, 0.83, 0.94, 1].map((t) => {
    const a = (t * Math.PI) / 2;
    return at(Math.cos(a) ** 0.42, HOUSING.deep * Math.sin(a));
  }), away, 1.2);
  const rim = sheet([[1, 0], [0.955, -0.006], [0.92, 0.004], [0.90, 0.036], [0, 0.036]].map(([share, forward]) => at(share, forward)), (_, n) => -n[2], 0.5);
  return { shell, rim };
}

/** One glass: it looks half way between the driver's eye and a place far behind the truck, just beside the trailer. */
function glass([wide, high, up], name, down) {
  const side = name === 'left' ? 1 : -1;
  const middle = inHousing(SIDES[name])([0, up, 0.010]);
  middle[0] *= side;
  const eye = unit(EYE.map((v, k) => v - middle[k]));
  const back = unit([side * 0.045, down, -1]);
  const n = new THREE.Vector3(...unit(eye.map((v, k) => v + back[k])));
  // the driver looks forward at it, so his right hand is towards -x
  const right = new THREE.Vector3(0, 1, 0).cross(n).normalize();
  const top = new THREE.Vector3().crossVectors(n, right);
  const g = new THREE.PlaneGeometry(wide, high); // faces +z with u to the right and v up for whoever looks at it
  return g.applyMatrix4(new THREE.Matrix4().makeBasis(right, top, n).setPosition(...middle));
}

/** Two arms from the front corner of the door to the housing, on a black foot. */
function arms(side) {
  const placed = inHousing(side);
  const parts = [];
  for (const [y, end] of [[2.075, 2.095], [1.955, 1.985]]) {
    const foot = onFlank(y, -0.70).p;
    const to = placed([-0.095, end - side.at[1], 0.055]);
    const mid = [0.45, 0.8].map((t) => foot.map((v, k) => v + (to[k] - v) * t));
    parts.push(tube([foot, ...mid, to], 0.0185, { sides: 8, steps: 5 }));
  }
  const { p } = onFlank(2.015, -0.70);
  parts.push(put(cushion(0.05, 0.225, 0.085, 6, [2, 4, 2]), p[0] + 0.006, 2.015, -0.70, 0.45));
  return parts;
}

/** The mirror on the hood: a small head on a bent arm, leaning over the fender. */
function hoodMirror() {
  const foot = onto(hood, [1.5, 1.515, 0.72], [0.3, 1.515, 0.72]).p;
  const head = [1.005, 1.795, 0.905];
  // it goes into the housing from below, ahead of the glass
  const arm = tube([foot, [foot[0] + 0.055, 1.53, 0.735], [0.93, 1.565, 0.83], [0.99, 1.61, 0.915], [1.005, 1.66, 0.93], [1.008, 1.76, 0.934]], 0.0135, { sides: 8, steps: 12 });
  const base = put(cushion(0.05, 0.085, 0.12, 5, [2, 2, 2]), foot[0], foot[1], foot[2]);
  const turn = 0.42;
  const shell = put(cushion(0.205, 0.165, 0.105, 4.5, [5, 4, 3]), head[0], head[1], head[2] + 0.02, 0, turn, 0);
  const rows = [1, 0].map((s) => evenly(0, 2 * Math.PI, 18).map((a) => {
    const [c, d] = [Math.cos(a), Math.sin(a)];
    const r = (Math.abs(c) ** 4 + Math.abs(d) ** 4) ** (-1 / 4) * s;
    return [c * r * 0.080, d * r * 0.062, -0.0535 - 0.006 * (1 - s)];
  }));
  const pane = put(sheet(rows, (_, n) => -n[2]), head[0], head[1], head[2] + 0.02, 0, turn, 0);
  return { dull: [arm, base, shell], pane };
}

/** By material: `both` for the left, with a mirror image on the right, and in `one` the housings on the doors and the glasses that the game draws on. */
export function mirrors() {
  const small = hoodMirror();
  const glasses = (name) => ({
    [`mirror_${name}`]: [glass(GLASS.flat, name, -0.030)],
    [`mirror_${name}_wide`]: [glass(GLASS.wide, name, -0.12)],
  });
  const [left, right] = Object.values(SIDES).map((side) => {
    const { shell, rim } = housing(side);
    return { paint: paint(0xffffff, shell), dull: [...paint(HEX.rubber, rim), ...paint(HEX.plastic, ...arms(side))] };
  });
  return {
    both: { dull: paint(HEX.plastic, ...small.dull) },
    one: {
      paint: [...left.paint, ...right.paint.map(mirrored)], dull: [...left.dull, ...right.dull.map(mirrored)],
      ...glasses('left'), ...glasses('right'), mirror_left_hood: [small.pane], mirror_right_hood: [mirrored(small.pane)],
    },
  };
}
