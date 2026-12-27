// Stavelock Bufflehead, a dump truck with three axles of no real brand, loaded with gravel. The face is that of all Stavelocks: two lamps on top of one another on each
// side, one bar between.
import { box, put } from '../../lib.mjs';
import { beam, tube } from '../../shared/bars.mjs';
import { evenly } from '../../shared/curves.mjs';
import { sheet, towards, turned } from '../../shared/solids.mjs';
import { boxFaces, paint } from '../../parts/roadside.mjs';
import { axle, dusty, face, flap, lampBack, lettering, marker, rails, tank, tape } from '../boxes.mjs';
import { cabInside, trucker } from '../cabs.mjs';
import { arches, dress, joint, patch, slats } from '../dress.mjs';
import { COLOR, inColor, inSatin } from '../finish.mjs';
import { plate } from '../fittings.mjs';
import { across, hull, line, oblong, PLAINER } from '../hull.mjs';
import { softened } from '../simpler.mjs';
import { housings } from '../under.mjs';

/** Three shells: the fenders with the lamps, as wide as the truck; the hood on top of them, narrower; and the cab. */
const FENDERS = {
  eye: 0.95, wide: [[2.1, 1.215], [2.9, 1.225], [3.5, 1.20], [3.9, 1.13]], lean: [[0.5, 0.02], [0.9, 0], [1.3, 0.02]],
  nose: [[0.5, 3.83], [0.8, 3.865], [1.1, 3.855], [1.3, 3.80]], tail: [[0.5, 2.18], [1.3, 2.18]],
  roof: [[2.1, 1.275], [2.9, 1.32], [3.5, 1.27], [3.9, 1.19]], hem: [[2.1, 0.60], [3.0, 0.60], [3.9, 0.62]], bow: { front: 0.17, roof: 0.02 },
  round: { front: 0.16, rear: 0.05, roof: 0.09 },
};
const HOOD = {
  eye: 1.35, wide: [[2.0, 0.90], [2.6, 0.86], [3.3, 0.78], [3.9, 0.72]], lean: [[1.0, 0], [1.4, 0.005], [1.9, 0.05]],
  nose: [[0.9, 3.900], [1.3, 3.895], [1.5, 3.865], [1.7, 3.78]], tail: [[1.0, 2.06], [1.9, 2.06]],
  roof: [[2.0, 1.875], [2.6, 1.845], [3.2, 1.775], [3.6, 1.70], [3.9, 1.62]], hem: [[2.0, 1.0], [4.0, 1.0]], bow: { front: 0.10, roof: 0.05 },
  round: { front: 0.12, rear: 0.04, roof: 0.10 },
};
const CAB = {
  eye: 1.5, wide: [[0.7, 1.10], [1.4, 1.125], [2.4, 1.09]], lean: [[0.9, 0.02], [1.2, 0], [1.7, 0], [2.3, 0.045], [2.8, 0.11]],
  nose: [[0.9, 2.42], [1.7, 2.405], [1.85, 2.36], [2.3, 2.17], [2.7, 1.99], [2.9, 1.90]],
  tail: [[0.9, 0.79], [2.8, 0.79]], roof: [[0.8, 2.77], [1.4, 2.80], [2.1, 2.76]], hem: [[0.7, 0.98], [2.4, 0.98]], bow: { front: 0.075, roof: 0.03 },
  round: { front: 0.13, rear: 0.06, roof: 0.075 }, belt: [[0.8, 1.76], [2.3, 1.76]],
};
const SEATS = [[0.50, 1.58, 1.28], [-0.50, 1.58, 1.28]];
const DRIVER = { shirt: 0x6f7a3a, trousers: 0x2a3140, skin: 0x9a6a50, hair: 0x2a1d14, cap: 0xb9a02c };

const cab = (s) => dress(s, s.net({ across: 18, fan: 6, longest: 0.22 }), [
  patch(
    s, 'nose', [[0, 2.665], [0.84, 2.635, 0.07], [0.95, 1.93, 0.07], [0, 1.90]],
    { step: 0.03, middle: true, material: 'glass', edge: { wide: 0.032, material: 'gloss' }, inner: [{ in: (w) => Math.abs(w) - 0.014, material: 'gloss' }] },
  ),
  patch(
    s, 'side', [[1.00, 2.60, 0.05], [1.80, 2.60, 0.04], [2.07, 1.86, 0.05], [1.98, 1.80], [1.00, 1.80, 0.05]],
    { step: 0.03, material: 'glass', edge: { wide: 0.024, material: 'gloss' } },
  ),
  joint(s, 'side', [[0.92, 0.9], [0.92, 2.66, 0.06], [1.85, 2.66, 0.05], [2.17, 1.80], [2.17, 0.9]]),
], PLAINER);
const hood = (s) => dress(s, s.net({ across: 16, fan: 6, longest: 0.22 }), [
  patch(s, 'nose', across(0.60, [1.545, 0.92], 0.05), { middle: true, material: 'dull', depth: 0.035, edge: { wide: 0.028, material: 'silver' }, inner: [
    { in: slats([1.27], 0.075), material: 'silver', depth: 0.004 },
    { in: slats([1.04, 1.14, 1.39, 1.47], 0.022), material: 'dull', tint: [0.05, 0.05, 0.053], depth: 0.012 },
  ] }),
  patch(
    s, 'side', [[2.42, 1.62, 0.03], [2.86, 1.60, 0.03], [2.86, 1.47, 0.03], [2.42, 1.47, 0.03]],
    { material: 'dull', depth: 0.02, inner: [{ in: slats([1.515, 1.565], 0.018), material: 'dull', tint: [0.05, 0.05, 0.053], depth: 0.004 }] },
  ),
], PLAINER);
const fenders = (s) => dress(s, s.net({ across: 18, fan: 6, longest: 0.22 }), [
  arches(s, { clad: 0.035 }),
  patch(s, 'nose', oblong([0.745, 1.075], [0.885, 1.165], 0.03), { material: 'gloss', depth: 0.014, inner: [
    { in: oblong([0.775, 0.985], [1.038, 1.140], 0.014), material: 'headlight', depth: 0.028, wall: 'chrome' },
    { in: oblong([0.775, 0.985], [0.908, 1.012], 0.014), material: 'headlight', depth: 0.028, wall: 'chrome' },
    { in: oblong([1.003, 1.060], [0.908, 1.140], 0.012), material: 'indicator', depth: 0.020 },
  ] }),
], PLAINER);

// ---------------------------------------------------------------- the body
/** Half its width inside the ribs and over them, floor, upper edge, rear and front end. */
const [WALL, WIDE, FLOOR, TOP, REAR, FRONT] = [1.175, 1.25, 1.24, 2.62, -4.32, 0.56];
const STEEL = 0x7d8285;

function tipper() {
  const long = (y0, y1) => box(0.10, y1 - y0, FRONT - REAR, WIDE - 0.05, (y0 + y1) / 2, (FRONT + REAR) / 2);
  const rib = (z) => boxFaces(box(WIDE - WALL, TOP - FLOOR - 0.16, 0.10, (WIDE + WALL) / 2 - 0.012, (TOP + FLOOR) / 2, z), '+x', '+z', '-z');
  const ribs = evenly(REAR + 0.45, FRONT - 0.35, 6);
  const wall = sheet([REAR, FRONT].map((z) => [FLOOR, FLOOR + 0.45, TOP].map((y) => [WALL, y, z])), towards(1, 0, 0));
  return {
    half: [
      dusty(
        inSatin(STEEL, wall, long(FLOOR - 0.04, FLOOR + 0.09), long(TOP - 0.09, TOP + 0.06), face('ahead', FRONT, [0, WIDE], [FLOOR, TOP + 0.32])),
        [FLOOR - 0.05, FLOOR + 0.6],
      ),
      // the inside above the load, the headboard and the roof that it carries over the cab
      inSatin(
        0x5c5f60, face('side', 0, [REAR, FRONT], [2.2, TOP + 0.06]).rotateY(Math.PI).translate(WALL - 0.03, 0, REAR + FRONT),
        face('back', FRONT - 0.03, [0, WIDE], [2.2, TOP + 0.32]), face('ahead', REAR + 0.05, [0, WIDE], [2.2, TOP + 0.06]),
      ),
      gravel(),
      // the tailgate between its posts
      dusty(
        inSatin(
          STEEL, face('back', REAR + 0.02, [0, WALL], [FLOOR - 0.04, TOP]), face('down', FLOOR - 0.02, [0, WALL], [REAR, FRONT]),
          box(0.11, TOP - FLOOR + 0.16, 0.10, WIDE - 0.055, (TOP + FLOOR) / 2, REAR + 0.01), box(1.14, 0.10, 0.07, 0.57, TOP - 0.02, REAR),
          box(1.14, 0.10, 0.07, 0.57, FLOOR + 0.08, REAR),
        ),
        [FLOOR, FLOOR + 0.8], 0.6,
      ),
    ],
    fine: [
      inSatin(
        STEEL, box(1.18, 0.05, 1.22, 0.59, 3.075, FRONT + 0.58), box(0.05, 0.13, 1.22, 1.165, 3.10, FRONT + 0.58), box(1.18, 0.13, 0.05, 0.59, 3.10, FRONT + 1.17),
        box(0.06, 0.46, 0.10, 1.10, 2.86, FRONT + 0.05),
      ),
      dusty([ribs.flatMap((z) => inSatin(STEEL, rib(z))[0]), 'satin'], [FLOOR, FLOOR + 0.6]),
      dusty(
        inSatin(STEEL, box(0.075, TOP - FLOOR - 0.2, 0.06, 0.62, (TOP + FLOOR) / 2, REAR - 0.004), box(1.14, 0.07, 0.055, 0.57, 1.86, REAR - 0.004)),
        [FLOOR, FLOOR + 0.8], 0.6,
      ),
      inSatin(0x3b3e40, box(0.07, 0.16, 0.10, 1.06, TOP + 0.03, REAR - 0.03), box(0.06, 0.20, 0.08, 1.02, FLOOR + 0.02, REAR - 0.04)),
      tape('back', REAR - 0.042, [0.04, 1.12], [FLOOR + 0.06, FLOOR + 0.11], { long: 0.30, gap: 0.06 }),
      tape('side', WIDE + 0.004, [REAR + 0.1, FRONT - 0.1], [FLOOR + 0.0, FLOOR + 0.05], { long: 0.30, gap: 0.5 }),
      [[box(0.022, 0.045, 0.10, WIDE + 0.008, TOP - 0.02, REAR + 0.12), box(0.10, 0.032, 0.03, 1.12, TOP + 0.02, REAR - 0.045)], 'taillight'],
      [[box(0.022, 0.045, 0.10, WIDE + 0.008, TOP - 0.02, FRONT - 0.12)], 'markerlight'],
    ],
  };
}
/** The load, heaped up in the middle: stones of three grays. */
function gravel() {
  const [half, z0, z1] = [WALL - 0.02, REAR + 0.05, FRONT - 0.03];
  const bump = (x, z) => 0.06 * Math.sin(x * 9.1 + z * 4.7) * Math.sin(z * 7.3 - x * 3.1) + 0.03 * Math.sin(x * 23 + z * 19);
  const rows = evenly(z0, z1, 11).map((z) => evenly(0, half, 4).map((x) => {
    const t = (z - z0) / (z1 - z0);
    return [x, 2.36 + 0.42 * (1 - (x / half) ** 2) * Math.sin(Math.PI * Math.min(1, 0.08 + t * 0.92)) ** 0.7 + bump(x, z), z];
  }));
  const [heap] = paint(0x66635b, sheet(rows, towards(0, 1, 0), 0.25));
  const { position, color } = heap.attributes;
  for (let k = 0; k < position.count; k++) {
    const gray = 0.72 + 0.50 * Math.abs(Math.sin(position.getX(k) * 41 + position.getZ(k) * 57));
    for (let c = 0; c < 3; c++) color.array[k * color.itemSize + c] *= gray;
  }
  return [[heap], 'dull'];
}

// ---------------------------------------------------------------- below, and on the cab
const below = [
  inColor(COLOR.frame, box(0.70, 0.55, 1.45, 0.35, 0.86, 2.95), box(0.62, 0.14, 4.7, 0.31, 1.15, -1.85)),
  ...tank([0.93, 0.72], 0.27, [0.55, 1.95]), inSatin(COLOR.frame, box(1.14, 0.17, 0.08, 0.57, 1.05, -4.29)),
  ...lampBack(0.056, [1.00, 1.05, -4.335], 'taillight'), ...lampBack(0.056, [0.85, 1.05, -4.335], 'brakelight'),
];
/** Thin things that would fall to pieces in the far level: frame and axles, a bumper of steel with a tow hook, mud flaps. */
const thin = ({ axles: [front, middle, rear], wheel: { radius } }) => [
  rails([-4.25, 3.5], 1.10, { x: 0.42, high: 0.28, beams: [-4.1, -0.4, 0.6] }), axle(front, radius - 0.02, 0.86, { hub: 0 }), axle(middle, radius, 0.66),
  axle(rear, radius, 0.66),
  inSatin(0x222426, box(0.15, 0.16, 1.70, 0.62, 0.60, -2.30)), // the beam between the rear axles
  [[box(0.98, 0.30, 0.10, 0.49, 0.62, 3.95), ...beam([0.97, 0.62, 3.95], [1.23, 0.62, 3.80], 0.10, 0.30, { caps: true })], 'silver'],
  inSatin(COLOR.frame, box(0.10, 0.20, 0.40, 0.44, 0.66, 3.75), box(0.05, 0.09, 0.08, 0.52, 0.62, 3.985), box(0.09, 0.40, 0.07, 0.42, 0.85, -4.27)),
  flap([0.62, 1.22], [0.26, 1.02], rear - 0.66), flap([0.80, 1.20], [0.34, 0.70], front - 0.755), ...lampBack(0.042, [0.71, 1.05, -4.335], 'reverselight'),
];
/** What stands for them there, as flat sheets, and for the roof over the cab. */
const plain = () => [
  inColor(0x9b9fa3, face('ahead', 4.0, [0, 1.20], [0.47, 0.77])),
  inColor(0x131313, face('back', -3.64, [0.62, 1.22], [0.26, 1.02]), face('back', -3.0, [0, 0.62], [0.40, 1.1])),
  inColor(
    STEEL, face('up', 3.10, [0, 1.19], [FRONT, 1.76]), face('down', 3.06, [0, 1.19], [FRONT, 1.76]), face('ahead', 1.76, [0, 1.19], [3.04, 3.16]),
    face('side', 1.19, [FRONT, 1.76], [3.04, 3.16]), face('back', FRONT, [0, 1.19], [3.04, 3.16]),
  ),
];
const onCab = (s) => [
  inColor(
    COLOR.trim, box(0.19, 0.40, 0.09, 1.32, 2.16, 2.06), ...beam([1.02, 2.34, 2.02], [1.32, 2.34, 2.06], 0.028, 0.028),
    ...beam([1.09, 1.98, 2.03], [1.32, 1.98, 2.06], 0.028, 0.028),
  ),
  [[box(0.09, 0.028, 0.10, 0.13, s.roof(1.86) + 0.012, 1.86), box(0.09, 0.028, 0.10, 0.92, s.roof(1.80) - 0.045, 1.80)], 'markerlight'],
];
const onCabFine = (s, h) => [
  [[face('back', 2.012, [1.24, 1.40], [1.985, 2.335])], 'mirror'], [[box(0.030, 0.034, 0.18, s.wideAt(1.62, 1.08) + 0.014, 1.62, 1.08)], 'gloss'],
  [[tube([[1.17, 1.30, 0.86], [1.20, 1.36, 0.86], [1.18, 2.36, 0.86], [1.10, 2.42, 0.86]], 0.014, { sides: 5, straight: true })], 'chrome'],
  inColor(COLOR.trim, ...beam([0.76, 1.925, s.end(1.925, 1, 0.76) + 0.014], [0.18, 2.03, s.end(2.03, 1, 0.18) + 0.014], 0.024, 0.016)),
  line(h, 'side', [[2.30, 1.40], [3.62, 1.40]]),
  ...[0.40, 0.78].map((y) => inSatin(0x5a5d5f, box(0.24, 0.035, 0.46, 1.10, y, 2.10))),
];

/** What stands on one side alone or in the middle: the exhaust behind the cab, a beacon, a sign on the tailgate. */
const pipe = () => [
  [[tube([[-0.98, 1.0, 0.665], [-0.98, 2.70, 0.665], [-0.98, 2.82, 0.72]], 0.055, { sides: 9, straight: true })], 'chrome'],
  [[turned([[0.085, 0], [0.085, 0.95], [0.06, 0.98]], 10, { crease: 0.6 }).rotateZ(Math.PI / 2).translate(-0.98, 1.32, 0.665)], 'silver'],
];
const board = () => inSatin(0xcfd0cc, box(1.16, 0.46, 0.012, 0, 2.22, REAR - 0.012));
const sign = () => [
  board(), lettering('KEEP BACK', 0.125, 'back', REAR - 0.024, [0, 2.325], 0x8c1512), lettering('200 FEET', 0.125, 'back', REAR - 0.024, [0, 2.115], 0x17181a),
];
/** The same from where nobody can read it: a bar for each word. */
const unread = () => [
  board(), inColor(0xad7470, face('back', REAR - 0.03, [0.10, 0.50], [2.27, 2.38]), face('back', REAR - 0.03, [-0.51, 0], [2.27, 2.38])),
  inColor(0x7c7d7b, face('back', REAR - 0.03, [0.13, 0.46], [2.06, 2.17]), face('back', REAR - 0.03, [-0.46, 0.02], [2.06, 2.17])),
];

export const dumpTruck = (size) => {
  const [low, high, house] = [hull({ ...FENDERS, arches: [{ z: size.axles[0], y: size.wheel.radius, r: 0.64 }] }), hull(HOOD), hull(CAB)];
  const inside = (far) => softened(cabInside({ x: 0.98, z: [0.84, 2.26], y: [1.05, 1.76, 2.72], seats: SEATS, dash: { deep: 0.34, high: 1.86 }, far }));
  const body = tipper();
  return {
    half: [...cab(house), ...hood(high), ...fenders(low), ...onCab(house), ...body.half, ...below, inColor(COLOR.frame, ...housings(low, { inner: 0.70 }))],
    whole: [
      marker([0, house.roof(1.86) + 0.012, 1.84], 1, [0.09, 0.028]), ...pipe(), ...plate(0.86, -4.33, -1), ...plate(0.62, 4.005, 1),
      [[put(turned([[0.055, 0], [0.050, 0.075], [0, 0.085]], 10, { crease: 0.8 }).rotateZ(Math.PI / 2), 0, 3.12, FRONT + 0.55)], 'markerlight'],
    ],
    fine: { half: [...body.fine, ...onCabFine(house, high), ...thin(size)] },
    only: [...[false, true].map((far) => ({ whole: far ? unread() : sign(), inside: inside(far), people: trucker(SEATS[0], far, DRIVER) })), { half: plain() }],
    wheels: { rim: 0.30, style: { holes: 10, face: 0xa9adae } }, off: [0.028, 0.080], edges: [true, false],
  };
};
