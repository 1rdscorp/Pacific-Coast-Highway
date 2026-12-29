// The inside of the supercar. The driver sits in the middle, a seat for a passenger stands further back on each side, and behind the wall one sees the engine through its window.
// `cabin` is what the driver sees; `cabin_far` is made out of it for whoever looks in from further away.
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { put, THREE } from '../lib.mjs';
import { paint } from '../parts/roadside.mjs';
import { coarser, surface } from '../shared/coarse.mjs';
import { ease, evenly, lerp } from '../shared/curves.mjs';
import { dial, INK, needle, ring, scales } from '../shared/dials.mjs';
import { Drawing } from '../shared/drawing.mjs';
import { block, circle, contour, facing, moulding, oblong, paper, pipe, placed, slab, spun } from '../shared/forms.mjs';
import { texture } from '../shared/pictures.mjs';
import { cushion, sheet, towards } from '../shared/solids.mjs';
import { mirrored } from '../shared/skin.mjs';
import { ribbon, weld } from '../shared/surfaces.mjs';
import { BACK, DIALS, FEET, FLOOR, HEX, made, SCREEN, surfaces, under, WHEEL, wide } from './plan.mjs';
import { shape } from './shape.mjs';

const both = (list) => list.flatMap((g) => [g, mirrored(g)]);

/** The engine stands in a bay between the housings of the rear wheels: how far it reaches back, and [half its width, height] of its floor from the middle to the side. */
const BAY = { end: -1.69, floor: [[0, 0.690], [0.570, 0.690], [0.572, 0.757]] };

/** A number for every place, the same one for places closer together than `near`. */
function meetings(near) {
  const cells = new Map();
  const places = [];
  return (q) => {
    const [i, j, k] = q.map((v) => Math.floor(v / near));
    for (let c = 0; c < 27; c++) {
      const there = cells.get(`${i + (c % 3) - 1},${j + (Math.floor(c / 3) % 3) - 1},${k + Math.floor(c / 9) - 1}`);
      if (there !== undefined && Math.hypot(...places[there].map((v, a) => v - q[a])) < near) return there;
    }
    cells.set(`${i},${j},${k}`, places.length);
    return places.push(q) - 1;
  };
}

/**
 * What covers the bodywork on the inside: the skin itself, seen from the other side, a hair further in. `skin` is the list that skin() in body.mjs gives. Corners that lie on each other move the same way, and
 * those at the edge of a window not at all, so there is no gap anywhere.
 */
function lining(skin) {
  const IN = 0.0006;
  const spot = meetings(1e-4);
  const [ways, rims] = [new Map(), new Set()];
  const each = (g, use) => {
    const { position: p } = g.attributes;
    const [index, at] = [g.index.array, (k) => [p.getX(k), p.getY(k), p.getZ(k)]];
    for (let k = 0; k < index.length; k += 3) use([index[k], index[k + 1], index[k + 2]].map(at));
  };
  for (const [g, finish] of skin) each(g, (three) => {
    if (finish === 'glass') return three.forEach((q) => rims.add(spot(q)));
    const [a, b, c] = three.map((q) => new THREE.Vector3(...q));
    const n = b.sub(a).cross(c.sub(a));
    for (const q of three) {
      const way = ways.get(spot(q)) ?? ways.set(spot(q), new THREE.Vector3()).get(spot(q));
      way.add(n);
      if (q[0] < 1e-4) way.x = 0;
    }
  });
  for (const way of ways.values()) way.normalize();
  const bins = { roof: [], door: [], ahead: [], bay: [] };
  for (const [g, finish] of skin) if (finish !== 'glass') each(g, (three) => {
    const [, y, z] = three.reduce((sum, q) => sum.map((v, i) => v + q[i] / 3), [0, 0, 0]);
    const [first, last, top] = [Math.min(...three.map((q) => q[2])), Math.max(...three.map((q) => q[2])), Math.max(...three.map((q) => q[1]))]; // whole triangles, or the edge would be ragged
    if (last < BACK ? last < BAY.end || top < 0.757 : first > 0.935 ? first > 1.13 || top < 0.655 : top < FLOOR) return;
    const bin = last < BACK ? 'bay' : y > shape.belt(z) + 0.045 ? 'roof' : z > 0.66 && y > 0.66 ? 'ahead' : 'door';
    for (const q of [three[0], three[2], three[1]]) {
      const n = ways.get(spot(q));
      const at = rims.has(spot(q)) ? q : q.map((v, c) => v - n.getComponent(c) * IN);
      if (last >= BACK && at[1] < FLOOR - 0.004) at.splice(0, 2, shape.wide(FLOOR - 0.004, at[2]) - IN, FLOOR - 0.004); // it ends at the floor
      if (bin === 'door' && top < 0.655 && at[2] > 0.94) at.splice(0, 3, shape.wide(at[1], 0.94) - IN, at[1], 0.94); // and at the wall ahead of the feet
      bins[bin].push([at, n.clone().negate().toArray()]);
    }
  });
  const solid = (list) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(([q]) => q), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(list.flatMap(([, q]) => q), 3));
    return mergeVertices(g, 1e-5);
  };
  return both([...made('cloth', 'lining', solid(bins.roof)), ...made('leather', 'leather', solid(bins.door)), ...made('soft', 'dash', solid(bins.ahead)), ...made('hard', 'bay', solid(bins.bay))]);
}

/** Floor, the box for the feet between the front wheels, and the wall behind the seats with its window. */
function tub() {
  const zs = evenly(BACK, FEET.from, 30);
  const floor = sheet(zs.map((z) => [-1, 1].map((s) => [s * (wide(FLOOR, z) + 0.0114), FLOOR, z])), towards(0, 1, 0));
  const { z: end, half, from } = FEET;
  const top = 0.66;
  const feet = [
    sheet([[-half, FLOOR], [half, FLOOR]].map(([x, y]) => [[x, y, from], [x, y, end]]), towards(0, 1, 0)), sheet([FLOOR, top].map((y) => [[-half, y, end], [half, y, end]]), towards(0, 0, -1)),
    ...[1, -1].map((s) => sheet([FLOOR, top].map((y) => [[s * half, y, from], [s * half, y, end]]), towards(-s, 0, 0))),
    ...[1, -1].map((s) => sheet([FLOOR, 0.20, 0.25, 0.32, 0.45, 0.56, top].map((y) => [[s * half, y, from], [s * (wide(y, from) + 0.0114), y, from]]), towards(0, 0, -1))),
  ];
  // above the feet, up to the hood
  const scuttle = sheet(evenly(-0.78, 0.78, 40).map((x) => [top - 0.03, under(x, 1.10) + 0.0114].map((y) => [x, y, 1.10])), towards(0, 0, -1));
  // the wall, with a window in it: rows from its lower to its upper edge, columns from the side to the window
  const [low, high, across] = [0.845, 1.046, 0.47];
  const wall = [FLOOR, 0.20, 0.25, 0.32, 0.45, 0.58, 0.70, low].map((y) => evenly(-1, 1, 6).map((t) => [t * wide(y, BACK), y, BACK + 0.004]));
  const beside = (s, way = 1) => sheet([low, 0.92, 1.0, high, 1.062].map((y) => [across, wide(y, BACK)].map((x) => [s * Math.max(across, x), y, BACK + 0.004])), towards(0, 0, way));
  const over = sheet(evenly(-across, across, 6).map((x) => [[x, high, BACK + 0.004], [x, under(x, BACK) + 0.006, BACK + 0.004]]), towards(0, 0, 1));
  const frame = [[-across, low], [across, low], [across, high], [-across, high]].map(([x, y]) => [x, y, 0.05]);
  return [
    ...made('carpet', 'carpet', floor, feet, scuttle), ...made('cloth', 'carpet', sheet(wall, towards(0, 0, 1)), beside(1), beside(-1), over),
    // and from the other side, for whoever looks in over the engine
    ...made('hard', 'bay', ...[sheet(wall, towards(0, 0, -1)), beside(1, -1), beside(-1, -1)].map((g) => g.translate(0, 0, -0.008))),
    ...made('rubber', 'shade', facing(moulding(contour(frame, { closed: true, steps: 3 }), contour([[-0.006, 0], [-0.004, 0.010, 0.004], [0.012, 0.010, 0.004], [0.014, 0]], { steps: 2 })), [0, 0, BACK + 0.002])),
    ...made('satin', 'metal', ...[-0.085, 0.015, 0.105].map((x, k) => placed(block([0.075, 0.055, 0.085][k], [0.075, 0.075, 0.13][k], 0.012, 0.004), [-x, 0.300 - (k === 2 ? 0.02 : 0), 1.105], [0.45, 0, 0]))),
    ...made('hard', 'plastic', ...[-0.085, 0.015, 0.105].map((x) => pipe([[-x, 0.33, 1.112], [-x, 0.45, 1.150], [-x, 0.56, 1.155]], 0.007))),
  ];
}

/** z of the near edge of the dashboard, and the height of its padded top. */
const lipAt = (x) => 0.800 - 0.075 * ease(0.30, 0.75, Math.abs(x));
const topAt = (x) => 0.742 - 0.018 * ease(0.2, 0.75, Math.abs(x));
/** Half the width of the opening for the dials. */
const OPENING = 0.286;

/** The dashboard: from the foot of the windshield to an edge in front of the driver, and from there down and away from him, from door to door. In the middle it leaves room for the dials. */
function dashboard() {
  const facingUs = (p, n) => n[1] * (p[1] > 0.65 ? 1 : -0.4) - n[2];
  const side = (s) => evenly(OPENING, 0.80, 14).map((q) => {
    const x = s * q;
    const [z, y] = [lipAt(x), topAt(x)];
    let far = 1.12; // it stays below the glass
    while (under(x, far) < y - 0.012 && far > z + 0.05) far -= 0.004;
    const out = q > 0.70 ? [y - 0.06, y - 0.12] : [0.60, 0.555];
    return contour([[y - 0.004, far + 0.012], [y, lerp(z, far, 0.6), 0.2], [y, z + 0.012, 0.022], [y - 0.030, z - 0.004, 0.022], [out[0], z + 0.030, 0.04], [out[1], z + 0.075, 0.02], [out[1] + 0.002, 0.97]], { steps: 3 })
      .map(({ q: [v, w] }) => [s * Math.min(q, wide(v, w) + 0.004), v, w]);
  });
  /** What closes its end beside the dials. */
  const cheek = (s) => {
    const x = s * OPENING;
    return sheet([0.590, 0.700, topAt(x) - 0.004].map((y) => [lipAt(x) + 0.004 + (y < 0.66 ? 0.022 : 0), 0.99].map((z) => [x, y, z])), towards(-s, 0, 0));
  };
  const low = contour([[0.598, 0.99], [0.598, 0.826, 0.014], [0.578, 0.812, 0.012], [0.555, 0.868, 0.02], [0.557, 0.97]], { steps: 3 }).map(({ q }) => q);
  const middle = sheet(evenly(-OPENING - 0.004, OPENING + 0.004, 6).map((x) => low.map(([y, z]) => [x, y, z])), (p, n) => n[1] * (p[1] > 0.61 ? 1 : -0.4) - n[2], 0.9);
  const seam = (s) => {
    const line = evenly(OPENING + 0.01, 0.70, 12).map((q) => [s * q, topAt(q) + 0.0012, lipAt(q) + 0.050]);
    return surfaces.seam('dash', ribbon(line, line.map(() => [0, 1, 0]), surfaces.width('dash')));
  };
  return [...made('soft', 'dash', sheet(side(1), facingUs, 0.9), sheet(side(-1), facingUs, 0.9), middle, cheek(1), cheek(-1)), seam(1), seam(-1)];
}

/** The hood over the dials. */
const PANEL = { wide: 0.560, high: 0.150 };
function cowl() {
  const { at: [, y], lean } = DIALS;
  const half = PANEL.wide / 2;
  const [low, top] = [y - PANEL.high / 2, y + PANEL.high / 2 + 0.034]; // it stands clear of the dials, or it would hide them
  const arch = contour([[-half, low - 0.02], [-half, top, 0.055], [half, top, 0.055], [half, low - 0.02]], { steps: 5, flip: true });
  const back = (h) => DIALS.at[2] + (h - y) * Math.tan(lean);
  const lip = (h) => 0.846 + 0.018 * ease(low, top, h);
  return made('soft', 'dash', sheet(arch.map(({ q: [x, h], n: [a, b] }) => [[-0.001, back(h) + 0.006], [0.001, lip(h) + 0.006], [0.006, lip(h)], [0.013, lip(h) + 0.005], [0.016, lip(h) + 0.05], [0.004, 1.02]]
    .map(([out, z]) => [x + a * out, Math.min(h + b * out, under(x, z) - 0.004), z])), (p, n) => (p[2] < 0.85 ? -n[2] : 0.3 * (n[0] * p[0] + n[1] * (p[1] - y)) * (p[2] > 0.95 ? 1 : 0)), 0.8));
}

const LARGE = { needle: { long: 0.046, tail: 0.008, wide: 0.0032, cap: 0.0085 }, sides: 48 };
const SMALL = { needle: { long: 0.0185, tail: 0.003, wide: 0.0023, cap: 0.0038 }, sides: 26 };
const small = (at, letters, readings, sign, zones) => ({
  at, radius: 0.0235, figures: 0.0082, narrow: 0.85, size: SMALL, look: { numbers: readings, write: (v) => letters[readings.indexOf(v)], marks: [readings, []], unit: { text: sign, size: 0.0052, y: -0.55 }, zones },
});
const red = (from, to) => ({ from, to, colour: INK.red });
/** Place on the panel, to the driver's right and up, and face of every dial. The scales come from src/config/gauges.ts. */
const DIAL = {
  needle_revs: { at: [0, 0], radius: 0.0640, figures: 0.0118, size: { ...LARGE, needle: { ...LARGE.needle, long: 0.051 } }, look: { numbers: 1000, write: (v) => String(v / 1000), marks: [1000, 500, 250], unit: { text: 'x1000', size: 0.0058, y: -0.42 }, zones: [red(7500, 9000)] } },
  needle_speed: { at: [-0.1290, -0.004], radius: 0.0560, figures: 0.0090, size: LARGE, look: { numbers: 40, marks: [20, 10], unit: { text: 'mph', size: 0.0066, y: -0.42 } } },
  needle_fuel: small([-0.2150, 0.0370], ['E', 'F'], [0, 1], 'FUEL', [red(0, 0.12)]),
  needle_coolant: small([-0.2250, -0.0140], ['C', 'H'], [120, 270], 'WATER', [red(245, 270)]),
  needle_oil: small([0.2170, -0.0140], ['0', '9'], [0, 120], 'OIL', [red(0, 18)]),
};
const DISPLAY = { at: [0.1195, 0.004], wide: 0.094, high: 0.064 };

async function dials() {
  const scale = await scales('supercar');
  const drawing = new Drawing(1024, 512, { density: 2700 });
  const { at, lean } = DIALS;
  const base = paper(at, { lean });
  const on = (u, v, off = 0) => base.clone().multiply(new THREE.Matrix4().makeTranslation(u, v, off));
  const lay = (m, ...shapes) => shapes.flat(Infinity).map((g) => g.applyMatrix4(m));
  const [gauge, needles] = [[], []];
  const interior = made('hard', 'carbon', lay(on(0, 0), slab(oblong(PANEL.wide + 0.004, PANEL.high + 0.006, 0.05, 4), { high: 0.003, round: 0.001 })));
  for (const [name, { at: [u, v], radius, figures, narrow = 1, size, look }] of Object.entries(DIAL)) {
    const place = on(u, v, 0.0055);
    const { face, stand } = dial(drawing, { ...look, scale: scale[name], radius, figures, narrow, sides: size.sides });
    gauge.push(...lay(place, face));
    interior.push(...made('satin', 'metal', lay(place, ring(radius, { wide: 0.0036, high: 0.0050, deep: 0.004, sides: size.sides }))));
    needles.push([name, needle(drawing, size.needle), stand(place, 0.0026)]);
  }
  const frame = moulding(oblong(DISPLAY.wide + 0.004, DISPLAY.high + 0.004, 0.004, 3), contour([[-0.0022, 0], [-0.001, 0.0024, 0.001], [0.002, 0.0024, 0.001], [0.003, -0.002]], { steps: 2 }));
  interior.push(...made('gloss', 'gloss', lay(on(...DISPLAY.at, 0.0035), frame)));
  const display = lay(on(...DISPLAY.at, 0.0045), new THREE.PlaneGeometry(DISPLAY.wide, DISPLAY.high));
  return { interior, gauge, needles, display, drawing };
}

/** The map stands on the dashboard in a frame of its own. */
function navigation() {
  const { at, wide: w, high: h, ...how } = SCREEN;
  const m = paper(at, how);
  const lay = (...shapes) => shapes.flat(Infinity).map((g) => g.applyMatrix4(m));
  return { interior: made('gloss', 'gloss', lay(slab(oblong(w + 0.014, h + 0.014, 0.008, 3), { high: 0.012, round: 0.002 }).map((g) => g.translate(0, 0, -0.0135)))), screen: lay(new THREE.PlaneGeometry(w, h)) };
}

/** The steering wheel stands upright round 0, its z axis away from the driver: the game leans it and turns it. Three arms, thin leather, and the badge on the button of the horn. */
export function steeringWheel() {
  const R = WHEEL.radius;
  const turn = circle(R, 72).map(({ q: [x, y] }) => [x, y, 0]);
  const rim = pipe(turn, 0.0148, { sides: 12, steps: 72, closed: true, up: [0, 0, 1], flat: 1.08 });
  const seam = turn.map(([x, y]) => [x * (1 - 0.0135 / R), y * (1 - 0.0135 / R), -0.0058]);
  const arm = (a) => sheet(evenly(0.030, R - 0.004, 6).map((r) => {
    const [half, out] = [lerp(0.021, 0.012, ease(0.03, R, r)), lerp(-0.030, 0, ease(0.04, R, r))];
    return [[-half, out + 0.003], [-half, out], [half, out], [half, out + 0.003]].map(([v, z]) => [r * Math.cos(a) - v * Math.sin(a), r * Math.sin(a) + v * Math.cos(a), z]);
  }), towards(0, 0, -1), 0.4);
  const button = placed(spun(contour([[0.036, 0.020], [0.036, 0.034, 0.003], [0.030, 0.038, 0.006], [0, 0.0395]], { steps: 2, flip: true }), 28), [0, 0, 0], [0, Math.PI, 0]);
  return [
    ...made('leather', 'rim', rim), surfaces.seam('wheel', ribbon(seam, seam.map(([x, y]) => [-x / R, -y / R, -0.5]), surfaces.width('wheel'), { closed: true })),
    ...made('satin', 'metal', arm(-0.10), arm(Math.PI + 0.10), arm(-Math.PI / 2)), ...made('hard', 'plastic', button, placed(spun(contour([[0.034, -0.020], [0.040, 0.030]], { flip: true }), 24), [0, 0, 0.012])),
    ...made('chrome', 'metal', placed(leaves(0.032), [0, -0.006, -0.0402], [0, Math.PI, 0])),
  ];
}
/** The badge of Lindenmoor, `size` metres wide: a bud between two leaves. Flat, facing +z. */
export function leaves(size) {
  const flat = (points) => new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x * size, y * size))));
  const side = (s) => flat([[0.07, -0.20], [0.40, -0.04], [0.50, 0.30], [0.22, 0.16]].map(([x, y]) => [s * x, y]).sort((a, b) => s * 0 + 0 * (a[0] - b[0])));
  return [flat([[0, -0.20], [0.08, 0], [0, 0.44], [-0.08, 0]]), side(1), side(-1), flat([[-0.5, -0.36], [0.5, -0.36], [0.5, -0.28], [-0.5, -0.28]])].map((g) => {
    const { normal, position } = g.attributes;
    for (let k = 0; k < normal.count; k++) normal.setXYZ(k, 0, 0, 1);
    const i = g.index.array;
    for (let k = 0; k < i.length; k += 3) {
      const [a, b, c] = [i[k], i[k + 1], i[k + 2]].map((q) => [position.getX(q), position.getY(q)]);
      if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0) [i[k + 1], i[k + 2]] = [i[k + 2], i[k + 1]];
    }
    return g;
  });
}
const column = () => made('hard', 'plastic', placed(block(0.068, 0.062, 0.24, 0.016, { steps: 2 }), [0, 0.622, 0.842], [WHEEL.tilt, 0, 0]),
  pipe([[0.03, 0.655, 0.765], [0.10, 0.672, 0.770], [0.150, 0.690, 0.775]], 0.0055, { caps: true }), pipe([[-0.03, 0.655, 0.765], [-0.10, 0.672, 0.770], [-0.150, 0.690, 0.775]], 0.0055, { caps: true }));

/** A thin shell with bolsters, `wide` metres. Its back leans by `lean`. `at` is where one sits. */
function seat([x, y, z], w, lean, high) {
  const soft = (a, b, c, plump, cells) => cushion(a, b, c, plump, cells);
  const back = (list) => placed(list, [x, y + 0.03, z - 0.17], [-lean, 0, 0]);
  return [
    ...made('leather', 'seat', put(soft(w - 0.10, 0.10, 0.46, 5, [4, 2, 5]), x, y - 0.045, z + 0.06, -0.10), ...[1, -1].map((s) => put(soft(0.085, 0.135, 0.44, 4, [2, 3, 5]), x + s * (w / 2 - 0.045), y - 0.020, z + 0.05, -0.08)),
      ...back([put(soft(w - 0.11, high, 0.085, 5, [4, 6, 2]), 0, high / 2, 0), ...[1, -1].map((s) => put(soft(0.08, high * 0.80, 0.135, 4, [2, 6, 3]), s * (w / 2 - 0.045), high * 0.44, 0.022)),
        put(soft(0.172, 0.125, 0.075, 4, [4, 3, 2]), 0, high + 0.046, 0.004)])),
    ...made('hard', 'carbon', ...back([put(soft(w + 0.01, high + 0.10, 0.075, 6, [4, 5, 1]), 0, high / 2 + 0.03, -0.040)]), put(soft(w + 0.01, 0.08, 0.54, 6, [3, 1, 3]), x, y - 0.105, z + 0.02)),
  ];
}
/** The driver's seat, and those of the passengers further back on both sides. */
const seats = () => [...seat([0, 0.350, 0.130], 0.50, 0.44, 0.50), ...[1, -1].flatMap((s) => seat([s * 0.515, 0.310, -0.170], 0.36, 0.34, 0.45))];

/** The duct that carries the air from the opening in the roof to the engine. */
const duct = () => made('cloth', 'lining', put(cushion(0.215, 0.058, 0.62, 6, [6, 3, 8]), 0, 1.038, -0.255, -0.06));

/** Between the driver and the seat on his right: the gear lever in its gate of steel, and on the other side the hand brake. */
function levers() {
  const sill = (s) => put(cushion(0.115, 0.30, 0.86, 7, [3, 3, 6]), s * 0.315, 0.300, 0.335);
  const gate = placed(slab(oblong(0.070, 0.105, 0.008, 3), { high: 0.004, round: 0.001, holes: [-0.018, 0, 0.018].map((x) => contour([[x - 0.004, -0.036], [x + 0.004, -0.036], [x + 0.004, 0.036], [x - 0.004, 0.036]], { closed: true })) }), [-0.315, 0.4495, 0.440], [-Math.PI / 2, 0, 0]);
  return [
    ...made('leather', 'leather', sill(1), sill(-1)), ...made('satin', 'metal', gate, pipe([[-0.315, 0.440, 0.440], [-0.312, 0.520, 0.450], [-0.308, 0.585, 0.440]], 0.0052)),
    ...made('smooth', 'metal', put(cushion(0.042, 0.048, 0.042, 2.3, [5, 5, 5]), -0.308, 0.600, 0.438)),
    ...made('leather', 'rim', pipe([[0.315, 0.455, 0.20], [0.315, 0.478, 0.33], [0.315, 0.490, 0.42]], (t) => lerp(0.012, 0.016, t), { caps: true })), ...made('smooth', 'red', put(cushion(0.018, 0.018, 0.020, 3, [2, 2, 2]), 0.315, 0.4915, 0.432)),
  ];
}

/** On the doors: a long pad to rest the arm on, and the handle in it. */
const doors = () => both([
  ...made('leather', 'dash', sheet(evenly(-0.40, 0.62, 14).map((z) => {
    const out = wide(0.56, z) + 0.004;
    const deep = 0.075 * ease(-0.42, -0.25, z) * ease(0.64, 0.40, z);
    return [[out, 0.610, z], [out - deep * 0.7, 0.606, z], [out - deep, 0.588, z], [out - deep, 0.552, z], [out - deep * 0.6, 0.530, z], [out, 0.520, z]];
  }), towards(-1, 0.2, 0), 0.9)),
  ...made('satin', 'metal', pipe([[wide(0.66, 0.30) - 0.004, 0.655, 0.22], [wide(0.66, 0.30) - 0.032, 0.655, 0.245], [wide(0.66, 0.36) - 0.032, 0.655, 0.335], [wide(0.66, 0.38) - 0.004, 0.655, 0.36]], 0.0055)),
]);

/** The mirror hangs at the upper edge of the windshield, to the right of what the driver looks at. */
const MIRROR = { at: [-0.215, 0.958, 0.535], wide: 0.170, high: 0.046, lean: 0.10, turn: 0.33 };
function insideMirror() {
  const { at, wide: w, high: h, ...how } = MIRROR;
  const m = paper(at, how);
  const lay = (...shapes) => shapes.flat(Infinity).map((g) => g.applyMatrix4(m));
  const shapeOf = oblong(w + 0.010, h + 0.010, 0.020, 4);
  return {
    interior: [...made('hard', 'plastic', lay(slab(shapeOf, { high: 0.016, round: 0.004, steps: 2 }).map((g) => g.translate(0, 0, -0.0165)))), ...made('hard', 'plastic', pipe([[at[0], at[1] + 0.005, at[2] + 0.010], [at[0], under(at[0], at[2] - 0.02) - 0.002, at[2] - 0.02]], 0.006))],
    glass: lay(slab(oblong(w, h, 0.016, 4), { high: 0.0006, round: 0.0002, steps: 1 }).slice(1)),
  };
}

/** Under the window at the back: two rows of six intakes on a red cover, pipes to both sides, and a floor below them that nobody sees through. */
function engine() {
  const zs = evenly(-0.80, -1.42, 5);
  const trumpet = (x, z) => put(spun(contour([[0.030, 0.012], [0.024, 0.006, 0.004], [0.0185, -0.014, 0.02], [0.017, -0.055]], { steps: 2, flip: true }), 16), x, 0.812, z, -Math.PI / 2, 0, 0);
  return [
    ...both(made('hard', 'bay', sheet(evenly(BACK, BAY.end, 16).map((z) => [...BAY.floor, [wide(0.757, z) + 0.009, 0.757]].map(([x, y]) => [x, y, z])), (p, n) => n[1] - n[0], 0.7),
      sheet([...evenly(0, 0.5705, 8), 0.5715, ...evenly(0.62, 0.86, 5)].map((x) => [x > 0.571 ? 0.757 : 0.690, Math.max(0.757, under(x, BAY.end) + 0.0114)].map((y) => [x, y, BAY.end])), towards(0, 0, 1)))),
    ...made('lacquer', 'cover', put(cushion(0.150, 0.075, 0.80, 7, [3, 2, 6]), 0.215, 0.735, -1.11, 0, 0, -0.5), put(cushion(0.150, 0.075, 0.80, 7, [3, 2, 6]), -0.215, 0.735, -1.11, 0, 0, 0.5)),
    ...made('satin', 'metal', put(cushion(0.235, 0.050, 0.76, 8, [3, 1, 5]), 0, 0.755, -1.11), ...zs.flatMap((z) => [trumpet(0.058, z), trumpet(-0.058, z)])),
    ...both(made('satin', 'pipe', ...zs.map((z) => pipe([[0.27, 0.710, z], [0.36, 0.728, z - 0.01], [0.42, 0.700, z - 0.03]], 0.019, { sides: 7 })))),
  ];
}

/** Which shapes one can make out from some way off, and what stays of them. */
const LEAST = 0.012;
function plain(shapes) {
  return shapes.filter((g) => surface(g) > LEAST && g.attributes.color.getX(0) + g.attributes.color.getY(0) + g.attributes.color.getZ(0) < 2.99)
    .flatMap((g) => paint(new THREE.Color().fromBufferAttribute(g.attributes.color, 0), coarser(g, 0.0035, 1)));
}

/** Keeps a corner at least `least` metres below the skin. A plain shape cuts its corners, and would come out of the bodywork otherwise. */
function within(g, least = 0.028) {
  const { position: p } = g.attributes;
  const E = 1e-3;
  for (let k = 0; k < p.count; k++) for (let turn = 0; turn < 3; turn++) {
    const q = [p.getX(k), p.getY(k), p.getZ(k)];
    const far = shape.outside(...q);
    if (far < -least) break;
    const up = [0, 1, 2].map((c) => (shape.outside(...q.map((v, i) => v + (i === c ? E : 0))) - far) / E);
    const steep = up.reduce((sum, v) => sum + v * v, 0);
    p.setXYZ(k, ...q.map((v, c) => v - (up[c] * (far + least + 0.0005)) / steep));
  }
  return g;
}

/** Adds both cabins to a model. */
export async function addCabin(m, skin) {
  const [front, map, mirror] = [await dials(), navigation(), insideMirror()];
  const inside = [...lining(skin), ...tub(), ...dashboard(), ...cowl(), ...front.interior, ...map.interior, ...column(), ...duct(), ...seats(), ...levers(), ...doors(), ...mirror.interior, ...engine()];
  const look = surfaces.material(m, 'interior', { vertexColors: 'small' });
  const gauge = m.material('gauge', 0xffffff, { roughness: 0.55 }).setBaseColorTexture(texture(m, 'dials', front.drawing.png()));
  const flat = (colour, shapes) => paint(colour, shapes.map((g) => g.clone()));
  const far = plain([...inside, ...placed(steeringWheel(), WHEEL.at, [WHEEL.tilt, 0, 0])]).map((g) => within(g));
  far.push(...flat(HEX.gloss, front.gauge).map((g) => g.index ? g.toNonIndexed() : g), ...flat(0x566054, map.screen).map((g) => g.toNonIndexed()));
  const cabin = m.node('cabin');
  m.mesh('cabin_still', [
    [weld(inside), look], [weld(front.gauge), gauge], [front.display, m.material('display', 0x050607, { roughness: 0.3 })], [map.screen, m.material('screen', 0x050607, { roughness: 0.2 })],
    [mirror.glass, m.material('mirror_inside', 0x9fa6aa, { roughness: 0.04 })],
  ], { parent: cabin, packed: true });
  m.mesh('steering_wheel', [[weld(steeringWheel()), look]], { parent: cabin, position: WHEEL.at, rotation: [WHEEL.tilt, 0, 0] });
  for (const [name, shapes, place] of front.needles) m.mesh(name, [[weld(shapes), gauge]], { parent: cabin, ...place });
  m.mesh('cabin_far', [[weld(far), m.material('interior_far', 0xffffff, { roughness: 0.85, vertexColors: 'small', compact: true })]], { packed: true });
}
