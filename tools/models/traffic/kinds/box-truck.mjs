// Stavelock Grebe, a truck of no real brand with its cab over the engine and a box of 19 feet. Stavelock has two lamps on top of one another on each side and a
// single bar between them.
import { box, put } from '../../lib.mjs';
import { beam } from '../../shared/bars.mjs';
import { curve, evenly } from '../../shared/curves.mjs';
import { sheet, towards } from '../../shared/solids.mjs';
import { axle, crate, dusty, face, flap, lampBack, lettering, marker, rails, tank, tape } from '../boxes.mjs';
import { cabInside, trucker } from '../cabs.mjs';
import { arches, dress, joint, patch, slats as bars } from '../dress.mjs';
import { COLOR, inColor, inSatin } from '../finish.mjs';
import { across, hull, oblong, PLAINER } from '../hull.mjs';
import { plate } from '../fittings.mjs';
import { softened } from '../simpler.mjs';
import { housings } from '../under.mjs';

const lines = {
  wide: [[1.2, 1.02], [2.2, 1.025], [2.8, 1.02], [3.1, 1.0]], lean: [[0.4, 0.012], [0.9, 0], [1.3, 0.005], [1.8, 0.045], [2.35, 0.115]],
  nose: [[0.25, 2.99], [0.45, 3.045], [0.7, 3.048], [0.95, 3.035], [1.2, 2.99], [1.45, 2.90], [1.8, 2.745], [2.1, 2.60], [2.3, 2.495], [2.5, 2.38]],
  tail: [[0.3, 1.24], [2.4, 1.24]], roof: [[1.0, 2.355], [1.8, 2.375], [2.2, 2.362], [2.7, 2.31]], hem: [[1.2, 0.52], [1.5, 0.47], [2.4, 0.36], [3.1, 0.30]],
  bow: { front: 0.085, roof: 0.03 }, round: { front: 0.20, rear: 0.05, roof: 0.075 }, belt: [[1.2, 1.36], [2.6, 1.24]],
  creases: [{ at: [[1.2, 1.17], [2.9, 1.14]], high: 0.012, up: 0.05, down: 0.14 }],
};
const SEATS = [[0.46, 1.24, 1.74], [-0.46, 1.24, 1.74]];
/** The box behind: half its width, floor and roof, rear and front end. */
const [WIDE, FLOOR, ROOF, REAR, FRONT] = [1.22, 0.98, 3.35, -4.62, 1.10];
const [WHITE, ALUMINUM, BLUE, NAVY] = [0xc9cac6, 0x9da1a4, 0x2f7f9c, 0x14304f];

const cab = (s) => dress(s, s.net({ across: 24, fan: 7, longest: 0.20 }), [
  arches(s, { clad: 0.045 }),
  patch(s, 'nose', [[0, 2.235], [0.80, 2.205, 0.07], [0.90, 1.32, 0.09], [0, 1.255]], { middle: true, material: 'glass', edge: { wide: 0.035, material: 'gloss' } }),
  patch(
    s, 'side', [[1.45, 2.10, 0.05], [2.30, 2.105, 0.05], [2.62, 1.285, 0.05], [2.30, 1.265], [2.05, 1.36, 0.08], [1.45, 1.36, 0.04]],
    { material: 'glass', edge: { wide: 0.022, material: 'gloss' } },
  ),
  // the face: two lamps on top of one another and the turn signal outside of them, a bar between, black air inlets, a gray bumper
  patch(s, 'nose', oblong([0.60, 0.965], [0.655, 0.955], 0.025), { depth: 0.016, inner: [
    { in: oblong([0.635, 0.870], [0.822, 0.930], 0.012), material: 'headlight', depth: 0.030, wall: 'chrome' },
    { in: oblong([0.635, 0.870], [0.680, 0.788], 0.012), material: 'headlight', depth: 0.030, wall: 'chrome' },
    { in: oblong([0.890, 0.95], [0.680, 0.930], 0.010), material: 'indicator', depth: 0.022 },
  ] }),
  patch(
    s, 'nose', across(0.555, [0.930, 0.680], 0.025),
    { middle: true, material: 'dull', depth: 0.028, inner: [{ in: bars([0.805], 0.062), material: 'silver', depth: 0.004 }] },
  ),
  patch(s, 'nose', [[0, 0.600], [1.35, 0.600], [1.35, 0.20], [0, 0.20]], { middle: true, material: 'dull', tint: [0.18, 0.185, 0.19], inner: [
    { in: [[-0.6, 0.50], [0.52, 0.50, 0.03], [0.46, 0.385, 0.03], [-0.6, 0.385]], material: 'dull', depth: 0.03 },
    { in: oblong([0.70, 0.86], [0.425, 0.500], 0.015), material: 'headlight', depth: 0.02 },
  ] }),
  // the step in front of the wheel
  patch(s, 'side', [[2.52, 0.64, 0.03], [2.80, 0.64, 0.03], [2.78, 0.44, 0.03], [2.50, 0.44, 0.03]], { material: 'dull', depth: 0.05 }),
  joint(s, 'side', [[2.30, 2.165], [2.42, 1.90], [2.665, 1.27, 0.08], [2.62, 1.0], [2.50, 0.955, 0.05], [1.37, 0.955, 0.05], [1.37, 2.165, 0.06], [2.30, 2.165]]),
  joint(s, 'nose', [[-0.1, 1.165], [0.7, 1.165], [1.03, 1.15]]),
], PLAINER);

/** Mirrors on arms, one above the other, and a wiper. */
const onCab = (s) => [
  inColor(
    COLOR.trim, box(0.19, 0.34, 0.09, 1.245, 1.88, 2.62), box(0.17, 0.15, 0.08, 1.235, 1.615, 2.62), ...beam([0.97, 2.07, 2.50], [1.22, 2.07, 2.62], 0.025, 0.025),
    ...beam([1.0, 1.53, 2.62], [1.20, 1.53, 2.63], 0.025, 0.025),
  ),
  [[face('back', 2.573, [1.165, 1.325], [1.735, 2.025]), face('back', 2.578, [1.165, 1.305], [1.553, 1.677])], 'mirror'],
  [[box(0.030, 0.032, 0.17, s.wideAt(1.10, 1.52) + 0.014, 1.095, 1.52)], 'gloss'],
  inColor(COLOR.trim, ...beam([0.70, 1.24, s.end(1.24, 1, 0.70) + 0.012], [0.16, 1.36, s.end(1.36, 1, 0.16) + 0.012], 0.022, 0.016)),
];

/** A band along the lower part of the box that rises and falls like a wave. */
function wave() {
  const line = curve([[REAR, 1.62], [-3.4, 1.38], [-2.0, 1.60], [-0.6, 1.40], [FRONT, 1.66]]);
  return sheet(
    evenly(REAR + 0.01, FRONT - 0.09, 16).map((z) => [[WIDE + 0.005, line(z), z], [WIDE + 0.005, line(z) + 0.14 + 0.05 * Math.sin(z * 1.3), z]]), towards(1, 0, 0),
  );
}

/** The box: smooth white walls between rails of aluminum, dusty near the road, and a door that rolls up. */
function cargo() {
  const [post, slat, slats] = [0.085, 0.259, [...Array(8).keys()]];
  const door = REAR + 0.055;
  const lamp = (x, y, z) => box(0.10, 0.032, 0.03, x, y, z);
  const walls = (end) => dusty(
    inSatin(WHITE, ...crate(WIDE, [FLOOR, ROOF], [end, FRONT], { cut: 0.03, rows: [FLOOR + 0.55], ends: [end === REAR, true] })), [FLOOR, FLOOR + 0.55],
  );
  return {
    half: [
      [[face('side', WIDE + 0.006, [REAR, FRONT], [ROOF - 0.115, ROOF - 0.03]), face('side', WIDE + 0.006, [REAR, FRONT], [FLOOR, FLOOR + 0.10])], 'silver'],
      inSatin(BLUE, wave()), [[lamp(1.10, ROOF - 0.10, REAR - 0.006)], 'taillight'], [[lamp(1.10, ROOF - 0.075, FRONT + 0.012)], 'markerlight'],
    ],
    fine: [
      walls(REAR + 0.06),
      [[
        face('side', WIDE + 0.007, [FRONT - post, FRONT], [FLOOR, ROOF - 0.03]), face('ahead', FRONT + 0.005, [WIDE - post, WIDE], [FLOOR, ROOF - 0.03]),
        face('ahead', FRONT + 0.005, [0, WIDE], [ROOF - 0.12, ROOF - 0.03]),
      ], 'silver'],
      // the frame round the door: a post, a header with the lamps, a sill
      inSatin(
        ALUMINUM, box(0.10, ROOF - FLOOR - 0.01, 0.12, WIDE - 0.05, (ROOF + FLOOR) / 2, REAR + 0.06),
        box(WIDE - 0.1, 0.20, 0.12, (WIDE - 0.1) / 2, ROOF - 0.105, REAR + 0.06), box(WIDE - 0.1, 0.10, 0.12, (WIDE - 0.1) / 2, FLOOR + 0.05, REAR + 0.06),
      ),
      dusty(
        inSatin(WHITE, ...slats.map((k) => face('back', door, [0, WIDE - 0.1], [FLOOR + 0.1 + slat * k, FLOOR + 0.1 + slat * (k + 1)]))), [FLOOR, FLOOR + 1.0], 0.66,
      ),
      inColor(0x4c4f51, ...slats.slice(1).map((k) => face('back', door - 0.004, [0, WIDE - 0.1], [FLOOR + 0.093 + slat * k, FLOOR + 0.107 + slat * k]))),
      [[lamp(0.20, ROOF - 0.10, REAR - 0.006), box(0.022, 0.045, 0.10, WIDE + 0.010, FLOOR + 0.05, REAR + 0.20)], 'taillight'],
      [[lamp(0.20, ROOF - 0.075, FRONT + 0.012), box(0.022, 0.045, 0.10, WIDE + 0.010, FLOOR + 0.05, FRONT - 0.20)], 'markerlight'],
      tape('side', WIDE + 0.010, [REAR + 0.35, FRONT - 0.3], [FLOOR + 0.028, FLOOR + 0.072], { long: 0.30, gap: 0.42 }),
      tape('back', REAR - 0.004, [0.08, WIDE - 0.1], [FLOOR + 0.028, FLOOR + 0.072], { long: 0.30, gap: 0.06 }),
      inColor(
        0xc9c9c2, face('back', REAR - 0.004, [WIDE - 0.30, WIDE - 0.02], [ROOF - 0.045, ROOF - 0.01]),
        face('back', REAR - 0.004, [WIDE - 0.045, WIDE - 0.01], [ROOF - 0.30, ROOF - 0.045]),
      ),
    ],
    far: [
      walls(REAR), inColor(ALUMINUM, face('back', REAR - 0.02, [WIDE - 0.1, WIDE], [FLOOR, ROOF]), face('back', REAR - 0.02, [0, WIDE - 0.1], [ROOF - 0.2, ROOF])),
    ],
  };
}

/** Lamps, bumper and all that hangs below. */
const below = ({ axles: [front, rear], wheel: { radius } }) => [
  rails([-4.55, 2.7], 0.92, { x: 0.40, high: 0.22, beams: [-4.4, -3.0, -0.4, 1.2] }), axle(rear, radius, 0.62, { hub: 0.21 }),
  axle(front, radius - 0.03, 0.66, { hub: 0 }),
  inColor(COLOR.frame, box(0.62, 0.50, 1.55, 0.31, 0.68, 2.10), box(0.10, 0.10, 5.5, 0.62, 0.92, -1.8)),
  // nothing bright below the box: its floor, and the back of the cab behind the wheels
  inColor(COLOR.frame, face('down', FLOOR - 0.004, [0, WIDE], [REAR, FRONT]), face('back', 1.215, [0, 1.0], [0.46, FLOOR])),
  ...tank([0.86, 0.62], 0.25, [-0.55, 0.45]), inSatin(0x2a2c2e, box(0.36, 0.38, 0.50, 0.92, 0.70, -1.02)),
  flap([0.52, 1.10], [0.24, 0.90], rear - 0.52), flap([0.72, 0.98], [0.26, 0.60], front - 0.60),
  // the bar with the lamps under the sill, and the bumper bar that keeps cars from running under
  inSatin(0x3a3d40, box(1.18, 0.17, 0.07, 0.59, 0.80, REAR + 0.045)), ...lampBack(0.056, [1.02, 0.80, REAR + 0.005], 'taillight'),
  ...lampBack(0.056, [0.86, 0.80, REAR + 0.005], 'brakelight'),
  inSatin(0x3a3d40, box(1.08, 0.11, 0.09, 0.54, 0.51, REAR - 0.06), put(box(0.09, 0.42, 0.07), 0.62, 0.74, REAR - 0.01, 0.12)),
];

export const boxTruck = (size) => {
  const s = hull({ ...lines, arches: [{ z: size.axles[0], y: size.wheel.radius, r: 0.50 }] });
  const { half, fine, far: plain } = cargo();
  const text = [
    ...['left', 'right'].map((side) => lettering(
      'FRESH FISH', 0.52, side, WIDE + 0.005, [-1.76, 2.42], NAVY, 'words',
    )), lettering('FRESH FISH', 0.21, 'back', REAR + 0.049, [0, 2.54], NAVY, 'words')];
  const cabin = (far) => cabInside({ x: 0.90, z: [1.30, 2.86], y: [1.0, 1.24, 2.28], seats: SEATS, dash: { deep: 0.42, high: 1.27 }, far });
  return {
    half: [...cab(s), ...onCab(s), ...half, ...below(size), inColor(COLOR.frame, ...housings(s, { inner: 0.62 }))],
    whole: [
      marker([0, ROOF - 0.075, FRONT], 1), [[box(0.10, 0.032, 0.03, 0, ROOF - 0.10, REAR - 0.006)], 'taillight'], ...plate(0.66, REAR - 0.03, -1),
      ...plate(0.545, s.end(0.545, 1) + 0.008, 1),
    ],
    fine: {
      half: [
        ...fine, tape('back', REAR - 0.109, [0.02, 1.08], [0.485, 0.535], { long: 0.33, gap: 0.03 }), ...lampBack(0.042, [0.72, 0.80, REAR + 0.005], 'reverselight'),
      ],
      whole: [...text, inSatin(COLOR.steel, box(0.10, 0.05, 0.03, 0, FLOOR + 0.17, REAR + 0.035))],
    },
    only: [
      { inside: softened(cabin(false)), people: trucker(SEATS[0], false) }, { inside: softened(cabin(true)), people: trucker(SEATS[0], true) }, { half: plain },
    ],
    wheels: { rim: 0.245, style: { holes: 8, face: 0xb9bcbc } }, off: [0.024, 0.055], edges: [true, false],
  };
};
