// Where things are in the cabin of the supercar, and what they are made of. Metres as in shape.mjs: x to the left, y above the road, z ahead of the middle between the axles.
import { root } from '../shared/curves.mjs';
import { Surfaces } from '../shared/surfaces.mjs';
import { shape } from './shape.mjs';

/** Middle of the steering wheel, how far its axis is tilted from level (radians), and its radius to the middle of the rim. */
export const WHEEL = { at: [0, 0.672, 0.700], tilt: 0.33, radius: 0.165 };
/** Middle of the panel with the dials, and how far it leans back. */
export const DIALS = { at: [0, 0.678, 0.930], lean: 0.36 };
/** The map, to the right of the dials and turned towards the driver. */
export const SCREEN = { at: [-0.400, 0.788, 0.775], wide: 0.180, high: 0.100, lean: 0.20, turn: 0.46 };
export const FLOOR = 0.165;
/** The wall behind the seats, and how far the space for the feet reaches ahead between the wheels. */
export const BACK = -0.56;
export const FEET = { z: 1.17, half: 0.50, from: 0.93 };

/** Colours as they are painted: little light gets in there, so nothing is as dark as it will look. */
export const HEX = {
  dash: 0x3c3c3c, shade: 0x222222, plastic: 0x3b3b3b, leather: 0x7a5a40, seat: 0x7d5c41, rim: 0x343434, carpet: 0x45413c, lining: 0x8a847a, metal: 0x9a9893, gloss: 0x141414,
  carbon: 0x303030, red: 0xa8231c, print: 0xc9cbc8, cover: 0x8d2f1f, pipe: 0x9c9a94, bay: 0x2a2a2a,
};
export const surfaces = new Surfaces({
  dash: { rows: 2, leather: HEX.dash, thread: 0xb08a63 }, leather: { rows: 2, leather: HEX.leather, thread: 0xcbb79a }, wheel: { rows: 1, leather: HEX.rim, thread: 0xb08a63 },
});
export const made = (finish, colour, ...shapes) => surfaces.of(finish, HEX[colour] ?? colour, ...shapes);

/** How far the inside reaches at a height and a place: half its width, and the height of the glass or the roof above a place. */
export const wide = (y, z) => shape.wide(y, z) - 0.012;
export const under = (x, z) => root((y) => shape.outside(x, y, z), 0.6, 1.4) - 0.012;
