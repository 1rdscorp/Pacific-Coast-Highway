// The frame behind the cab and what hangs on it: rails, cross members, deck plate, tanks, steps, fenders, mud flaps and the lamps
// at its end. All of it is seen from the chase camera as soon as the trailer is gone.
import { box, put, THREE } from '../lib.mjs';
import { paint } from '../parts/roadside.mjs';
import { beam, both, drum, plate, tube } from '../shared/bars.mjs';
import { evenly } from '../shared/curves.mjs';
import { cushion, sheet, towards } from '../shared/solids.mjs';
import { HEX } from './colours.mjs';
import { AXLES, FRAME, WHEEL } from './plan.mjs';
import { tape } from './reflectors.mjs';

const { out, low, top, flange, end } = FRAME;

/** One rail: a channel that is open towards the middle. Its upper edge falls away at the very end, so that a trailer slides up. */
function rail() {
  const t = 0.009;
  const [inner, web] = [out - flange, out - t];
  const section = (z, high) => [
    [out, low], [out, high], [inner, high], [inner, high - t], [web, high - t], [web, low + t], [inner, low + t], [inner, low], [out, low],
  ].map(([x, y]) => [x, y, z]);
  const last = top - 0.115;
  const rows = [[0.98, top], [-3.5, top], [-6.98, top], [end, last]].map(([z, high]) => section(z, high));
  const cap = plate([[web, low], [web, last], [out, last], [out, low]], 'z', end + 0.002, 0.004);
  return [sheet(rows, (p, n) => n[0] * (p[0] - (out - 0.02)) + n[1] * (p[1] - (low + top) / 2), 0.3), cap];
}

/** Cross members: pressed channels, narrower in the middle, that hold the rails apart. */
function crossMembers() {
  const wide = out - 0.012;
  const pressed = (z, y) => {
    const rows = evenly(-wide, wide, 8).map((x) => {
      const w = 0.075 + 0.045 * (Math.abs(x) / wide) ** 2.2;
      return [[-w, -0.045], [-w, -0.02], [-w + 0.02, 0], [w - 0.02, 0], [w, -0.02], [w, -0.045]].map(([dz, dy]) => [x, y + dy, z + dz]);
    });
    return sheet(rows, towards(0, 1, 0), 0.5);
  };
  return [
    pressed(-4.66, top - 0.012), pressed(-5.89, top - 0.03), pressed(-3.72, top - 0.02),
    ...beam([-wide, 0.86, -7.0], [wide, 0.86, -7.0], 0.09, 0.16),
    box(2 * out, 0.15, 0.012, 0, 0.82, end + 0.012), // closes the frame at the end
    ...beam([-out, 0.895, end + 0.03], [out, 0.895, end + 0.03], 0.075, 0.02, { caps: true }),
  ];
}

/** The plate to stand on while the lines are connected: aluminum with rows of raised slots. */
function deck() {
  const [z0, z1, half, y] = [-3.86, -4.50, 0.452, top + 0.011];
  const slot = (x, z) => {
    const [a, b] = [0.032, 0.013]; // half its length and width; its ends are cut to a point
    return sheet([1, -1].map((s) => [[-a, 0], [-a * 0.7, s * b], [a * 0.7, s * b], [a, 0]].map(([u, v]) => [x + u, y + 0.007, z + v])), towards(0, 1, 0));
  };
  const slots = [];
  for (let i = 0; i < 7; i++) {
    for (let k = 0; k < 9 - (i % 2); k++) slots.push(slot((k - 4 + (i % 2) / 2) * 0.095, z0 - 0.055 - i * 0.088));
  }
  return { metal: [box(2 * half, 0.012, z0 - z1, 0, y, (z0 + z1) / 2)], dark: slots };
}

/** A strap or band round a tank that lies along the truck: middle [x, y, z], radius, width. */
const band = ([x, y, z], r, wide, sides) => put(new THREE.CylinderGeometry(r, r, wide, sides, 1, true).rotateX(Math.PI / 2), x, y, z);

/** Fuel tanks behind the fairings: only their rear ends and tops come into sight. */
function tanks() {
  const [x, y, r] = [0.795, 0.655, 0.298];
  return { metal: [drum([x, y, -3.985], [x, y, -2.2], r, { sides: 24, bulge: 0.05 })], dark: [band([x, y, -3.86], r + 0.005, 0.05, 24)] };
}

/** Air tanks on the right, one above the other, on brackets; on the left two treads up to the deck plate. */
function besides() {
  const air = (y) => drum([-0.60, y, -4.66], [-0.60, y, -4.12], 0.108, { sides: 16, bulge: 0.035 });
  const bands = [0.83, 0.585].flatMap((y) => [-4.25, -4.53].map((z) => band([-0.60, y, z], 0.111, 0.03, 16)));
  const brackets = [-4.25, -4.53].flatMap((z) => beam([-0.455, 0.98, z], [-0.455, 0.50, z], 0.03, 0.05, { up: [0, 0, 1] }));
  const treads = [0.42, 0.72].map((y) => box(0.20, 0.022, 0.36, 0.60, y, -4.33));
  const cheeks = [-4.14, -4.52].map((z) => plate([[0.44, 0.98], [0.52, 0.98], [0.715, 0.40], [0.44, 0.40]], 'z', z, 0.008));
  return { tank: [air(0.83), air(0.585)], dark: [...bands, ...brackets, ...cheeks], tread: treads };
}

/** A curved fender ahead of the first pair of drive tires, on a pipe. */
function quarterFender() {
  const [z0, r] = [AXLES.drive[0], WHEEL.radius + 0.085];
  const rows = evenly(0.16, 1.34, 9).map((a) => {
    const at = (x, d) => [x, WHEEL.radius + 0.03 + (r + d) * Math.sin(a), z0 + (r + d) * Math.cos(a)];
    return [at(0.615, -0.03), at(0.615, 0), at(0.70, 0.012), at(1.16, 0.012), at(1.245, 0), at(1.245, -0.03)];
  });
  const skin = (sign) => sheet(rows, (p, n) => sign * (n[1] * (p[1] - WHEEL.radius) + n[2] * (p[2] - z0)), 0.6);
  // the pipe lies against the fender and is closed at its end
  const [y, z] = [0.90, -4.722];
  return [skin(1), skin(-1), tube([[0.42, y, z], [1.20, y, z]], 0.02, { sides: 8, straight: true }), put(cushion(0.012, 0.042, 0.042, 2, [1, 2, 2]), 1.20, y, z)];
}

/** Mud flaps behind the last tires, on a bar that carries red and white reflecting tape. */
function mudFlaps() {
  const z = AXLES.drive[1] - WHEEL.radius - 0.15;
  const [from, to, high, bottom] = [0.625, 1.235, 0.79, 0.175];
  const flap = box(to - from, high - bottom, 0.010, (from + to) / 2, (high + bottom) / 2, z);
  const hanger = [
    ...beam([0.40, 0.87, z], [to, 0.845, z], 0.035, 0.05, { caps: true }), box(to - from, 0.052, 0.012, (from + to) / 2, high - 0.01, z),
  ];
  const strip = evenly(0, 3, 3).map((k) => tape(k % 2 ? 'white' : 'red', 0.15, 0.05, 0.004, from + 0.075 + k * 0.1525, 0.838, z - 0.0205));
  return { flap: [flap], hanger, strip };
}

/** Geometries by material, already in their colours; the lamps are in lamps.mjs. */
export function frame() {
  const plates = deck();
  const tank = tanks();
  const beside = besides();
  const flaps = mudFlaps();
  return {
    dull: [
      ...paint(HEX.frame, ...both(rail()), ...crossMembers(), ...both(tank.dark), ...beside.dark),
      ...paint(HEX.composite, ...both(quarterFender())),
      ...paint(HEX.steel, ...plates.dark, ...both(flaps.hanger)),
      ...paint(HEX.rubber, ...both(flaps.flap)),
      ...paint(0x4b5054, ...beside.tank),
    ],
    metal: [...paint(0xd0d3d6, ...plates.metal, ...beside.tread), ...paint(0x9ca0a4, ...both(tank.metal))],
    reflector: both(flaps.strip),
  };
}
