// What is bolted onto the shells: grille, cowl and wipers, handles, steps, fuel caps, the rubber skirt, badges and the plate.
import { box, put } from '../lib.mjs';
import { paint } from '../parts/roadside.mjs';
import { tube } from '../shared/bars.mjs';
import { ease, evenly, lerp } from '../shared/curves.mjs';
import { letters } from '../shared/letters.mjs';
import { onto } from '../shared/onto.mjs';
import { vec } from '../shared/skin.mjs';
import { cushion, sheet, towards, turned } from '../shared/solids.mjs';
import { bumper } from './bumperShape.mjs';
import { cab } from './cabShape.mjs';
import { HEX } from './colours.mjs';
import { FUEL, RISER, stepWell } from './fairingPanels.mjs';
import { fairing, LOW, STEPS, TOP } from './fairingShape.mjs';
import { rearEdge } from './hoodPanels.mjs';
import { deck, hood } from './hoodShape.mjs';
import { SLEEPER } from './plan.mjs';
import { licensePlate } from './reflectors.mjs';

const { cross, minus, unit } = vec;

/** Invented names. Change them here and run `npm run models -- tractor`. The plate has room for 7 characters. */
export const NAMES = { brand: 'HARRAVEN', model: 'Homeward', plate: 'PCH1932', slogan: 'THE COAST ROAD' };

const onHood = (x, y) => onto(hood, [x, y, 1.6], [x, y, 0.4]);
const beside = (formula) => (y, z) => onto(formula, [1.6, y, z], [0.2, y, z]);
export const onFlank = beside(cab);
const onHoodSide = beside(hood);
const onFairing = beside(fairing);
/** The windshield and the roof from the front, at a place [x, y]. */
const onScreen = (x, y) => onto(cab, [x, y, 0.6], [x, y, -1.8]);

/** Six blades across the opening of the grille. Each rises towards its ends, like wings, and follows the bend of the nose. */
function grille() {
  const half = (y) => lerp(0.556, 0.462, (y - 0.862) / (1.480 - 0.862)); // of the opening at a height
  const section = [[-0.062, -0.012], [-0.004, -0.0135], [0.004, 0], [-0.002, 0.0125], [-0.062, 0.006]]; // [forward, up]
  return evenly(0.918, 1.408, 5).map((y) => {
    const rows = evenly(-1, 1, 12).map((t) => {
      const lift = 0.052 * (Math.abs(t) - 0.5);
      const x = t * (half(y + 0.015) - 0.004);
      const { p } = onHood(Math.abs(x), y + lift);
      return section.map(([d, u]) => [x, y + lift + u, p[2] - 0.020 + d]);
    });
    return sheet(rows, (p, n) => n[2] + 0.4 * n[1] * Math.sign(p[1] - y), 0.4);
  });
}

/** The black trough between hood and windshield. */
function cowl() {
  const rows = evenly(-0.90, 0.90, 14).map((x) => {
    const a = Math.abs(x);
    const z = rearEdge(a);
    const y = deck(z) - 0.07 * a ** 2.4;
    const screen = onScreen(a, 2.045).p[2];
    return [[x, deck(z + 0.07) - 0.07 * a ** 2.4 - 0.012, z + 0.07], [x, y - 0.030, z + 0.01], [x, y - 0.036, z - 0.02], [x, 2.012, screen + 0.012], [x, 2.052, screen + 0.004]];
  });
  return sheet(rows, towards(0, 1, 0.3), 0.7);
}

/** Two wipers at rest along the foot of the windshield, their arms coming up out of the cowl. */
function wipers() {
  /** A place on the glass, `off` metres clear of it. */
  const over = (x, y, off) => {
    const { p, n } = onScreen(Math.abs(x), y);
    const s = Math.sign(x) || 1;
    return { p: [s * (p[0] + n[0] * off), p[1] + n[1] * off, p[2] + n[2] * off], up: [s * n[0], n[1], n[2]] };
  };
  const rod = (points, wide, tall) => {
    const rows = points.map(({ p, up }, k) => {
      const [a, b] = [points[Math.max(0, k - 1)].p, points[Math.min(points.length - 1, k + 1)].p];
      const side = unit(cross(up, minus(b, a)));
      return [[-1, 0], [-0.7, 1], [0.7, 1], [1, 0]].map(([s, h]) => p.map((v, i) => v + side[i] * s * (wide / 2) + up[i] * h * tall));
    });
    return sheet(rows, towards(...points[Math.floor(points.length / 2)].up), 0.4);
  };
  return [[0.80, 0.10], [-0.06, -0.76]].flatMap(([outer, inner]) => {
    const [pivot, end] = [outer, lerp(outer, inner, 0.52)];
    const y = (x) => 2.118 + 0.02 * ((outer - x) / 0.7);
    return [
      rod(evenly(outer - 0.02, inner, 6).map((x) => over(x, y(x), 0.003)), 0.016, 0.018),
      rod(evenly(0, 1, 5).map((t) => over(lerp(pivot, end, t), lerp(2.045, y(end), ease(0, 1, t)), 0.012 + 0.016 * Math.sin(Math.PI * t))), 0.022, 0.012),
    ];
  });
}

/** A bow handle over the side at a height: two feet and a grip that stands clear. `at` finds the place on the shell. */
function pull(at, y, z0, z1, clear, high) {
  const rows = evenly(-1, 1, 10).map((t) => {
    const { p, n } = at(y, lerp(z0, z1, (t + 1) / 2));
    const lift = clear * (1 - t ** 6) - 0.004;
    return evenly(0, 2 * Math.PI, 8).map((a) => [p[0] + n[0] * lift + 0.010 * Math.cos(a), p[1] + high * (1 - 0.3 * t ** 4) * Math.sin(a), p[2]]);
  });
  const c = rows[5].reduce((s, q) => [s[0] + q[0] / 9, s[1] + q[1] / 9], [0, 0]);
  return sheet(rows, (p, n) => n[0] * (p[0] - c[0] + 0.005) + n[1] * (p[1] - c[1]), 1.2);
}

/** A dark cup let into the sheet behind a handle. It lies on the sheet: from any distance that looks the same. */
function cup(at, y, z, long, high) {
  const rows = [1, 0.55, 0].map((s) => evenly(0, 2 * Math.PI, 20).map((a) => {
    const [c, d] = [Math.cos(a), Math.sin(a)];
    const r = (Math.abs(c) ** 3 + Math.abs(d) ** 3) ** (-1 / 3) * s;
    const { p, n } = at(y + d * r * (high / 2), z + c * r * (long / 2));
    return p.map((v, k) => v + n[k] * 0.0012);
  }));
  return sheet(rows, towards(1, 0, 0), 1);
}

/** The rubber strap that holds the hood down, on a foot on the cab. */
function latch() {
  const { p, n } = onHoodSide(1.60, -0.40);
  const strap = put(cushion(0.026, 0.135, 0.040, 6, [2, 4, 2]), p[0] + n[0] * 0.006, 1.60, -0.405);
  const foot = put(cushion(0.030, 0.034, 0.060, 5, [2, 2, 2]), p[0] + n[0] * 0.010, 1.545, -0.405);
  return [strap, foot];
}

/** The rail to hold on to while climbing in, on the swell behind the door. */
function rail() {
  const place = ([y, off]) => {
    const { p, n } = onFlank(y, -1.865);
    return p.map((v, k) => v + n[k] * off);
  };
  const line = [[1.36, 0], [1.375, 0.05], [1.42, 0.062], [1.75, 0.062], [2.06, 0.062], [2.105, 0.05], [2.12, 0]]; // [height, how far out]
  return tube(line.map(place), 0.0185, { sides: 8, steps: 16 });
}

/** Treads of the two steps: four bright bars on each. */
function treads() {
  const strip = (z0, z1, x0, x1, y) => evenly(0.125, 0.875, 3).map((t) => (
    box((x1 - x0) / 4 - 0.012, 0.010, z0 - z1, lerp(x0, x1, t), y, (z0 + z1) / 2)));
  const out = onFairing(STEPS.low - 0.02, -1.4).p[0];
  return [
    ...strip(STEPS.from - 0.045, STEPS.to + 0.075, RISER + 0.012, out - 0.012, STEPS.low + 0.006),
    ...strip(-0.74, -1.98, 1.045, 1.165, TOP + 0.005),
  ];
}

/** The black rubber skirt under the fairings, down to a hand's breadth above the road. */
function skirt() {
  const rows = evenly(-0.70, SLEEPER.fairings + 0.06, 12).map((z) => {
    const x = onFairing(LOW + 0.012, z).p[0] - 0.012;
    const tuck = 0.05 * ease(-0.95, -0.70, z);
    return [[x, LOW + 0.03, z], [x - 0.012 - tuck * 0.5, 0.25, z], [x - 0.016 - tuck, 0.175 + 0.05 * ease(-0.95, -0.70, z), z]];
  });
  return [sheet(rows, towards(1, 0, 0)), sheet(rows, towards(-1, 0, 0))];
}

/** Lays letters on a side of the truck: `u` runs towards the front on the right side, and towards the back on the left one. */
function onSide(text, height, at, y, z, left) {
  const g = letters(text, height, 0.06);
  const p = g.attributes.position;
  const n = g.attributes.normal;
  for (let k = 0; k < p.count; k++) {
    const spot = at(y + p.getY(k), z + (left ? -1 : 1) * p.getX(k));
    p.setXYZ(k, ...spot.p.map((v, i) => (i === 0 && !left ? -1 : 1) * (v + spot.n[i] * 0.004)));
    n.setXYZ(k, (left ? 1 : -1) * spot.n[0], spot.n[1], spot.n[2]);
  }
  return g;
}

/** Brand over the grille, name of the model on both sides of the hood. */
function lettering() {
  const brand = letters(NAMES.brand, 0.040, 0.42);
  const p = brand.attributes.position;
  for (let k = 0; k < p.count; k++) {
    const { p: at, n } = onHood(Math.abs(p.getX(k)), 1.538 + p.getY(k));
    p.setXYZ(k, p.getX(k), at[1] + n[1] * 0.004, at[2] + n[2] * 0.004);
  }
  return [brand, onSide(NAMES.model, 0.052, onHoodSide, 1.535, 0.03, true), onSide(NAMES.model, 0.052, onHoodSide, 1.535, 0.03, false)];
}

/** The plate hangs in the opening of the bumper on a dark bracket. */
function numberPlate() {
  const at = onto(bumper, [0, 0.72, 1.6], [0, 0.72, 0.4]).p[2] + 0.006;
  return { plate: put(licensePlate(), 0, 0.617, at + 0.012), bracket: box(0.32, 0.165, 0.018, 0, 0.617, at) };
}

/** By material: `both` for the left, with a mirror image on the right, and `one` for the rest. */
export function fittings() {
  const { plate, bracket } = numberPlate();
  const fuel = onFairing(FUEL.at[1], FUEL.at[0]);
  const deep = fuel.p[0] - FUEL.deep;
  const cap = turned([[0.052, 0], [0.052, 0.020], [0.046, 0.027], [0, 0.027]], 18, { crease: 0.5 }).translate(deep, FUEL.at[1], FUEL.at[0]);
  const grip = box(0.012, 0.018, 0.080, deep + 0.030, FUEL.at[1], FUEL.at[0]);
  const door = { handle: pull(onFlank, 1.462, -1.36, -1.61, 0.030, 0.0135), cup: cup(onFlank, 1.452, -1.485, 0.255, 0.098) };
  const luggage = { handle: pull(onFlank, 1.505, -3.188, -3.222, 0.010, 0.05), cup: cup(onFlank, 1.505, -3.205, 0.05, 0.13) };
  return {
    both: {
      paint: paint(0xffffff, door.handle),
      gloss: [door.cup],
      dull: [
        ...paint(HEX.plastic, ...stepWell()), ...paint(HEX.rubber, ...skirt(), ...latch(), luggage.cup), ...paint(HEX.plastic, luggage.handle),
      ],
      metal: [...paint(0xa9adb1, rail()), ...paint(0x8f9396, cap, grip), ...paint(0xb9bdc0, ...treads())],
    },
    one: {
      metal: [...paint(0x54595c, ...grille()), ...paint(0xffffff, ...lettering())],
      dull: [...paint(HEX.plastic, cowl(), bracket), ...paint(HEX.rubber, ...wipers())],
      reflector: [plate],
    },
  };
}
