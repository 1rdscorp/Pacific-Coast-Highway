// The landing gear: two square legs that slide out of sleeves, cranked down before the tractor drives away. The sleeves with their
// plates and braces belong to the body; the legs and feet are an object of their own that the game moves down.
import { rounded } from '../shared/curves.mjs';
import { bar, beam, pipe, plate } from './kit.mjs';
import { METAL } from './frame.mjs';
import { FLOOR, HEM, LEGS } from './plan.mjs';

const { x: X, z: Z } = LEGS;
const SLEEVE = { half: 0.0625, low: 0.515 };
const LEG = 0.051;
const TOP = HEM.rear + 0.004;

const square = (x, z, half, r) => rounded([[x - half, z - half, r], [x + half, z - half, r], [x + half, z + half, r], [x - half, z + half, r]], { step: 0.8 });

/** Sleeves, wing plates, braces, the shaft between the legs and the crank on the driver's side. */
export function sleeves() {
  const hex = METAL.zinc;
  // seen from the side, from the middle of the leg: forward and up
  const wing = [[0.42, TOP], [0.4, TOP - 0.05], [0.105, 0.545], [0.07, 0.525], [-0.07, 0.525], [-0.105, 0.55], [-0.88, TOP - 0.05], [-0.9, TOP]];
  const windows = [
    rounded([[0.285, 1.075, 0.02], [0.1, 1.075, 0.02], [0.1, 0.7, 0.02]], { step: 0.7 }), rounded([[-0.105, 1.075, 0.02], [-0.42, 1.075, 0.02], [-0.105, 0.73, 0.02]], { step: 0.7 }),
    rounded([[-0.52, 1.075, 0.02], [-0.72, 1.075, 0.02], [-0.42, 0.89, 0.02], [-0.33, 0.87, 0.02]], { step: 0.7 }),
  ];
  const shaft = [Z + 0.03, 1.02];
  return {
    both: {
      metal: [
        ...beam(hex, square(X, Z, SLEEVE.half, 0.01), 'y', SLEEVE.low, TOP + 0.11),
        ...bar(METAL.edge, [X - 0.069, X + 0.069], [SLEEVE.low - 0.004, SLEEVE.low + 0.03], [Z - 0.069, Z + 0.069]),
        ...plate(hex, wing.map(([a, y]) => [Z + a, y]), 0.006, 'zy', X + SLEEVE.half + 0.004, windows.map((w) => w.map(([a, y]) => [Z + a, y]))),
        ...pipe(hex, [[X - 0.02, 0.6, Z - 0.06], [X - 0.16, TOP + 0.02, Z - 0.82]], 0.021, 4, { turn: Math.PI / 4 }),
      ],
    },
    one: {
      metal: [
        ...pipe(hex, [[X - 0.06, 1.05, Z - 0.03], [0.06 - X, 0.6, Z - 0.03]], 0.024, 4, { turn: Math.PI / 4 }),
        ...pipe(hex, [[X - 0.06, 0.6, Z - 0.065], [0.06 - X, 1.05, Z - 0.065]], 0.024, 4, { turn: Math.PI / 4 }),
        ...pipe(METAL.edge, [[0.06 - X, shaft[1], shaft[0]], [X - 0.06, shaft[1], shaft[0]]], 0.015, 6),
        ...bar(METAL.edge, [X - 0.115, X - 0.06], [0.93, 1.1], [Z - 0.05, Z + 0.085]),
        ...pipe(METAL.edge, [[X + 0.06, shaft[1], shaft[0]], [X + 0.15, shaft[1], shaft[0]], [X + 0.165, shaft[1] - 0.33, shaft[0] - 0.07], [X + 0.165, shaft[1] - 0.36, shaft[0] - 0.33]], 0.0115, 6),
      ],
    },
  };
}

/**
 * The part that slides, from its own origin at the floor in the middle between the legs. When it is all the way down its upper end
 * still has to be inside the sleeve, so that end reaches up into the van, where nobody sees it.
 */
export function legs() {
  const sole = -LEGS.raised;
  const top = SLEEVE.low + 0.05 - FLOOR + (LEGS.longest - LEGS.raised);
  return [1, -1].flatMap((s) => {
    const x = s * X;
    return [
      ...beam(0x9a9fa2, square(x, 0, LEG, 0.007), 'y', sole + 0.075, top, { caps: false }),
      ...beam(METAL.zinc, square(x, 0, 0.132, 0.03), 'y', sole, sole + 0.014),
      ...beam(0x191a1b, square(x, 0, 0.098, 0.02), 'y', sole + 0.014, sole + 0.05),
      ...bar(METAL.zinc, [x - 0.075, x + 0.075], [sole + 0.05, sole + 0.082], [-0.075, 0.075]),
    ];
  });
}
export const LEGS_ORIGIN = [0, FLOOR, Z];
