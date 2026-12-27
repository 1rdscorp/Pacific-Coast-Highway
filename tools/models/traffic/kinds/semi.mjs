// The tractor of a semi truck, made from the finished model of the one that the player drives, vehicles/tractor.glb.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cabInside, trucker } from '../cabs.mjs';
import { box } from '../../lib.mjs';
import { sheet, towards } from '../../shared/solids.mjs';
import { axle, face, flap, lampBack, prism, rails, tape } from '../boxes.mjs';
import { COLOR, inColor, inSatin } from '../finish.mjs';
import { plate } from '../fittings.mjs';
import { leftHalf, thinned } from '../reuse.mjs';
import { softened } from '../simpler.mjs';

const MODELS = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../public/models');
/** The truck, if it is the one that came with the game: all places below are places in that one. */
function truck() {
  const { file, made } = JSON.parse(readFileSync(resolve(MODELS, 'models.json'), 'utf8')).models.tractor;
  const path = resolve(MODELS, file);
  const print = createHash('sha256').update(readFileSync(path)).digest('hex').slice(0, 16);
  if (print !== made) throw new Error('it is made out of the truck that came with the game, but yours is another one. The model that is there stays as it is');
  return path;
}
/** What its materials become. The picture with its license plate and its tape stays behind: they are made anew below. */
const FINISHES = {
  paint: 'paint', glass: 'glass', gloss: 'gloss', dull: 'dull', metal: 'satin', headlight: 'headlight', taillight: 'taillight', brakelight: 'brakelight',
  reverselight: 'reverselight', markerlight: 'markerlight',
  indicator_left: 'indicator', mirror_left: 'mirror', mirror_left_wide: 'mirror',
};
/** Its names on hood and nose are left out, because the other half would show them the wrong way round. */
const isName = (material, [x, y, z]) => (
  material === 'metal' && ((x > 0.6 && Math.abs(y - 1.535) < 0.06 && Math.abs(z - 3.30) < 0.4) || (x < 0.23 && y > 1.532 && z > 3.9)));
/** The frame behind the cab has hundreds of small parts, most of them out of sight below the trailer. It is made anew, too. */
const isFrame = (material, [, y, z]) => material !== 'paint' && z < -0.28 && y < 1.42;
/** Below cab and hood it has an axle, springs and an engine, which nobody sees from the road. */
const isHidden = (material, [x, y, z]) => ['dull', 'metal'].includes(material) && x < 0.80 && y < 1.15 && z > -0.3 && z < 3.75;
/** The sheets that reach back from the sleeper towards the trailer are seen from both sides. */
const isThin = (material, [x, y, z]) => (material === 'dull' && z < -0.28) || (material === 'paint' && z < -0.18 && (x > 1.1 || y > 3.6));
const finishOf = (material, at) => ([isName, isFrame, isHidden].some((test) => test(material, at)) ? null : FINISHES[material]);
/** Lamps and bright things keep more of their shape than dull ones. */
const isDull = ([, finish]) => finish === 'dull';

/** Frame, axles, the plate that carries the trailer, mud flaps under a bar with tape, and the lamps at the end. */
const frame = ({ axles: [, middle, rear], wheel: { radius }, hitch: { y, z } }) => [
  rails([-4.02, 0.2], 1.01, { x: 0.40, high: 0.265, beams: [-3.95, -2.62, -1.0] }), axle(middle, radius, 0.66), axle(rear, radius, 0.66),
  inSatin(0x1b1c1e, box(0.10, 0.12, 1.32, 0.60, 0.72, (middle + rear) / 2)),
  inSatin(0x2c2e30, ...prism([[0, y - 0.07], [0.42, y - 0.07], [0.46, y - 0.01], [0, y - 0.01]], z - 0.36, z + 0.42), box(0.12, 0.16, 0.50, 0.36, y - 0.13, z)),
  inSatin(COLOR.frame, box(0.60, 0.07, 0.05, 0.92, 1.03, rear - 0.60), box(0.57, 0.20, 0.06, 0.285, 0.90, -4.03), box(0.10, 0.02, 0.60, 0.52, 1.035, -0.62)),
  flap([0.64, 1.22], [0.28, 1.0], rear - 0.62), tape('back', rear - 0.632, [0.66, 1.20], [1.01, 1.05], { long: 0.27, gap: 0 }),
  ...lampBack(0.050, [0.51, 0.90, -4.061], 'taillight'), ...lampBack(0.050, [0.405, 0.90, -4.061], 'brakelight'),
  ...lampBack(0.045, [0.29, 0.90, -4.061], 'reverselight'),
];

/** Dark boxes and a sheet behind the joints between hood, cab and fairings, and below, so that one looks through none of them. */
const filling = () => [inColor(COLOR.frame,
  box(0.92, 0.66, 0.80, 0.46, 1.50, 2.75), box(0.92, 0.10, 0.36, 0.46, 1.83, 2.52), box(0.78, 0.78, 3.9, 0.39, 0.78, 1.75), box(0.95, 0.42, 0.66, 0.475, 0.55, 4.02),
  box(0.80, 0.70, 0.60, 0.40, 1.00, 3.95), face('back', -0.24, [1.02, 1.24], [1.15, 3.80]))];

/**
 * From far away: one sheet over hood, windshield, roof and sleeper. Its cross-sections are [z, half the width, height, lower edge], and the edge rises over the
 * wheel. Windows, grille, lamps and flaps are flat.
 */
function plain() {
  const stations = [
    [-0.82, 1.20, 3.95, 0.38], [0.30, 1.22, 3.88, 0.38], [1.10, 1.21, 3.62, 0.38], [1.75, 1.16, 3.18, 0.38], [2.08, 1.08, 2.78, 0.38], [2.62, 1.12, 1.90, 0.38],
    [2.90, 1.18, 1.84, 0.95], [3.275, 1.21, 1.76, 1.13],
    [3.65, 1.20, 1.66, 0.95], [3.92, 1.17, 1.60, 0.30], [4.20, 1.08, 1.50, 0.24], [4.42, 0.92, 1.40, 0.24],
  ];
  const skin = sheet(
    stations.map(([z, x, top, low]) => [[0, top, z], [x * 0.72, top - 0.04, z], [x, top - 0.30, z], [x, low, z]]), (p, n) => n[0] * p[0] + n[1] * 0.4, 0.7,
  );
  const quad = (corners, way) => sheet([[corners[0], corners[1]], [corners[3], corners[2]]], towards(...way));
  return [
    [[skin, face('ahead', 4.42, [0, 0.92], [0.24, 1.36]), face('back', -0.82, [0, 1.20], [1.10, 3.80])], 'paint'],
    [
      [
        quad([[0, 1.95, 2.64], [0.80, 1.93, 2.62], [0.78, 2.66, 2.18], [0, 2.70, 2.16]], [0, 0.3, 1]),
        quad([[1.13, 1.95, 2.45], [1.17, 1.95, 1.65], [1.13, 2.55, 1.70], [1.10, 2.50, 2.15]], [1, 0, 0]),
      ],
      'window',
    ],
    inColor(
      0x101112, face('ahead', 4.45, [0, 0.55], [0.82, 1.34]), face('back', -3.90, [0.64, 1.22], [0.30, 1.0]), box(0.95, 0.60, 1.6, 0.475, 0.80, 3.2),
      box(0.44, 0.22, 3.9, 0.22, 0.92, -2.2),
    ),
    [[face('ahead', 4.44, [0.66, 0.90], [0.90, 1.02])], 'headlight'], [[box(0.05, 0.40, 0.22, 1.42, 2.15, 2.35)], 'paint'],
  ];
}

/** Where the driver sits. */
const SEATS = [[0.60, 1.66, 2.05], [-0.60, 1.66, 2.05]];

export const semi = async (size) => {
  const fine = await leftHalf(truck(), { finishOf, isThin, leave: /^(cabin|wheel_|lines_|wiper_)/, ahead: size.hitch.z });
  const inside = (far) => softened(cabInside({ x: 0.92, z: [0.70, 2.62], y: [1.19, 1.80, 2.95], seats: SEATS, dash: { deep: 0.36, high: 1.86 }, far }));
  const near = [
    ...thinned(fine.filter(isDull), { off: 0.016 }), ...thinned(fine.filter((part) => !isDull(part)), { off: 0.006, paint: { off: 0.014, bend: 0.34 } }),
  ];
  return {
    fine: { half: [...near, ...frame(size), ...filling()] },
    whole: [...plate(0.90, -4.07, -1), ...plate(0.715, 4.535, 1)],
    only: [false, true].map((far) => ({
      inside: inside(far), people: trucker(SEATS[0], far, { shirt: 0x7a2c28, trousers: 0x2b3038, skin: 0xa57355, hair: 0x5a4632, cap: 0x26282a }),
    })).concat({ half: plain() }),
    wheels: { rim: 0.30, style: { holes: 10, face: 0xb4b7b9 } }, off: [0.024, 0.05],
  };
};
