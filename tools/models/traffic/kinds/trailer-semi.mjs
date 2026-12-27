// The trailer behind the semi trucks of traffic: a 53 ft van of the size of the one that the player pulls, in other colors.
import { box, put } from '../../lib.mjs';
import { beam } from '../../shared/bars.mjs';
import { curve, evenly } from '../../shared/curves.mjs';
import { sheet, towards } from '../../shared/solids.mjs';
import { paint } from '../../parts/roadside.mjs';
import { axle, crate, dusty, face, flap, lampBack, marker, tape } from '../boxes.mjs';
import { COLOR, inColor, inSatin } from '../finish.mjs';
import { plate } from '../fittings.mjs';

/** Half its width, its floor and roof, its rear and front end. */
const [WIDE, FLOOR, ROOF, REAR, FRONT] = [1.30, 1.14, 4.11, -3.64, 12.484];
const [WHITE, ALUMINUM, RED, ORANGE] = [0xc6c7c3, 0x9ca0a3, 0x7c1f1a, 0xc06a22];
const DOOR = REAR + 0.05;

/** Two bands that rise along the side towards the rear, [z, height] of their lower edges. */
function bands() {
  const low = curve([[REAR, 2.86], [-1.5, 2.42], [2.0, 1.86], [6.0, 1.50], [9.0, 1.38], [FRONT, 1.36]]);
  const between = (from, to, hex) => inSatin(
    hex,
    sheet(
      evenly(REAR + 0.01, FRONT - 0.11, 18).map((z) => [from, to].map((up) => [
        WIDE + 0.006, low(z) + up * (0.35 + 0.65 * Math.min(1, Math.max(0, (9 - z) / 10))), z,
      ])),
      towards(1, 0, 0),
    ),
  );
  return [between(0, 0.52, RED), between(0.60, 0.78, ORANGE)];
}

const small = (x, y, z) => box(0.10, 0.032, 0.03, x, y, z);
const walls = (end) => dusty(
  [paint(0xffffff, ...crate(WIDE, [FLOOR, ROOF], [end, FRONT], { cut: 0.03, rows: [FLOOR + 0.7], ends: [end === REAR, true] })), 'paint'], [FLOOR, FLOOR + 0.7],
  0.78,
);

/** Seen from near by and in the middle: rails and posts of aluminum, the two doors with their hinges and rods, tape, small lamps. */
function details() {
  const rod = (x) => box(0.032, ROOF - FLOOR - 0.30, 0.032, x, (ROOF + FLOOR) / 2, DOOR - 0.030);
  const heights = evenly(FLOOR + 0.42, ROOF - 0.42, 3);
  return [
    walls(REAR + 0.06),
    [[face('side', WIDE + 0.007, [FRONT - 0.10, FRONT], [FLOOR, ROOF - 0.03]), face('ahead', FRONT + 0.005, [WIDE - 0.10, WIDE], [FLOOR, ROOF - 0.03])], 'silver'],
    // the frame round the doors
    inSatin(
      ALUMINUM, box(0.09, ROOF - FLOOR - 0.01, 0.12, WIDE - 0.045, (ROOF + FLOOR) / 2, REAR + 0.06),
      box(WIDE - 0.09, 0.14, 0.12, (WIDE - 0.09) / 2, ROOF - 0.075, REAR + 0.06), box(WIDE - 0.09, 0.12, 0.12, (WIDE - 0.09) / 2, FLOOR + 0.06, REAR + 0.06),
    ),
    dusty(
      inSatin(WHITE, ...[FLOOR + 0.12, FLOOR + 1.0].map((y, k) => face('back', DOOR, [0, WIDE - 0.09], [y, k ? ROOF - 0.145 : FLOOR + 1.0]))), [FLOOR, FLOOR + 1.0],
      0.62,
    ),
    inColor(
      COLOR.frame, face('back', DOOR - 0.004, [0, 0.012], [FLOOR + 0.12, ROOF - 0.145]),
      face('back', DOOR - 0.004, [WIDE - 0.102, WIDE - 0.09], [FLOOR + 0.12, ROOF - 0.145]),
    ),
    // two rods on each door with their keepers and handles, and hinges at its edge
    inSatin(0xb4b7b9, rod(0.17), rod(0.70), ...heights.flatMap((y) => [
      box(0.09, 0.05, 0.05, 0.17, y, DOOR - 0.024), box(0.09, 0.05, 0.05, 0.70, y, DOOR - 0.024),
    ]), ...heights.map((y) => box(0.26, 0.055, 0.03, WIDE - 0.13, y + 0.06, DOOR - 0.012)),
      box(0.36, 0.030, 0.022, 0.36, FLOOR + 0.62, DOOR - 0.052), box(0.36, 0.030, 0.022, 0.88, FLOOR + 0.62, DOOR - 0.052)),
    [[small(0.20, ROOF - 0.075, REAR - 0.006), box(0.022, 0.045, 0.10, WIDE + 0.010, FLOOR + 0.05, REAR + 0.20)], 'taillight'],
    [
      [
        small(0.20, ROOF - 0.075, FRONT + 0.012), box(0.022, 0.045, 0.10, WIDE + 0.010, FLOOR + 0.05, FRONT - 0.20),
        box(0.022, 0.045, 0.10, WIDE + 0.010, FLOOR + 0.05, 4.6),
      ],
      'markerlight',
    ],
    tape('side', WIDE + 0.010, [REAR + 0.35, FRONT - 0.3], [FLOOR + 0.028, FLOOR + 0.078], { long: 0.40, gap: 0.95 }),
    tape('back', REAR - 0.004, [0.04, WIDE - 0.05], [FLOOR + 0.035, FLOOR + 0.085], { long: 0.30, gap: 0.04 }),
    inColor(
      0xc9c9c2, face('back', REAR - 0.004, [WIDE - 0.30, WIDE - 0.02], [ROOF - 0.045, ROOF - 0.01]),
      face('back', REAR - 0.004, [WIDE - 0.045, WIDE - 0.01], [ROOF - 0.30, ROOF - 0.045]),
    ),
    // the couplings for air and power on the front wall
    inSatin(0x3a3d40, box(0.24, 0.16, 0.05, 0.12, FLOOR + 0.42, FRONT + 0.012)),
  ];
}

/** Lamps and what hangs below. */
const lamps = [
  inSatin(0x3a3d40, box(WIDE - 0.02, 0.15, 0.08, (WIDE - 0.02) / 2, FLOOR - 0.07, REAR + 0.055)), ...lampBack(0.055, [1.17, FLOOR - 0.07, REAR + 0.01], 'taillight'),
  ...lampBack(0.055, [1.03, FLOOR - 0.07, REAR + 0.01], 'brakelight'),
  [[small(1.18, ROOF - 0.075, REAR - 0.006)], 'taillight'], [[small(1.18, ROOF - 0.075, FRONT + 0.012)], 'markerlight'],
];
const below = ({ axles: [front, rear], wheel: { radius } }) => [
  axle(front, radius, 0.70, { hub: 0 }), axle(rear, radius, 0.70, { hub: 0 }),
  inSatin(0x2c2e30, box(0.10, 0.22, 3.4, 0.55, 0.96, 0), box(0.10, 0.16, 1.7, 0.60, 0.72, 0), ...[1.5, -1.5].map((z) => box(0.55, 0.14, 0.08, 0.275, 0.96, z))),
  flap([0.62, 1.26], [0.34, 1.0], rear - 0.66),
  // skirts between the wheels, legs with their feet, the bumper bar on two struts
  dusty(inSatin(WHITE, box(0.03, 0.66, 6.9, WIDE - 0.05, FLOOR - 0.34, 4.75)), [0.4, 1.2], 0.7),
  inSatin(
    0x4a4d50, box(0.12, 0.62, 0.12, 0.92, 0.84, 9.35), box(0.24, 0.03, 0.26, 0.92, 0.535, 9.35),
    ...beam([0.92, 1.05, 9.35], [0.92, 0.72, 9.35 - 0.001], 0.15, 0.15, { up: [0, 0, 1] }), box(0.92, 0.05, 0.05, 0.46, 0.92, 9.35),
  ),
  inSatin(0x5a5e61, box(1.12, 0.10, 0.10, 0.56, 0.52, REAR + 0.02), put(box(0.10, 0.60, 0.07), 0.62, 0.82, REAR + 0.08, 0.10)),
  tape('back', REAR - 0.034, [0.02, 1.12], [0.495, 0.545], { long: 0.34, gap: 0.03 }),
];

export const trailerSemi = (size) => ({
  half: [
    [[face('side', WIDE + 0.006, [REAR, FRONT], [ROOF - 0.12, ROOF - 0.03]), face('side', WIDE + 0.007, [REAR, FRONT], [FLOOR, FLOOR + 0.11])], 'silver'],
    ...bands(), ...lamps,
    inColor(COLOR.frame, face('down', FLOOR - 0.004, [0, WIDE], [REAR, FRONT])),
  ],
  fine: { half: [...details(), ...below(size), ...lampBack(0.045, [0.90, FLOOR - 0.07, REAR + 0.01], 'reverselight')] },
  whole: [marker([0, ROOF - 0.075, FRONT], 1), [[small(0, ROOF - 0.075, REAR - 0.006)], 'taillight'], ...plate(0.80, REAR - 0.004, -1)],
  only: [{}, {}, { half: [
    walls(REAR), inColor(ALUMINUM, face('back', REAR - 0.02, [WIDE - 0.09, WIDE], [FLOOR, ROOF]), face('back', REAR - 0.02, [0, WIDE - 0.09], [ROOF - 0.15, ROOF])),
    inColor(0x9a9b98, face('side', WIDE - 0.04, [1.3, 8.2], [0.46, FLOOR])),
    inColor(
      0x1c1d1e, box(0.70, 0.50, 3.0, 0.35, 0.85, 0), face('back', size.axles[1] - 0.66, [0.62, 1.26], [0.34, 1.0]),
      face('back', REAR - 0.03, [0, 1.12], [0.47, 0.57]), box(0.12, 0.62, 0.12, 0.92, 0.84, 9.35),
    ),
  ] }],
  wheels: { rim: 0.30, style: { holes: 10, face: 0xb4b7b9 } }, off: [0.022, 0.05], edges: [true, false],
});
