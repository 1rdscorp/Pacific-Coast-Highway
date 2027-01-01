// Where everything in the cabin of the SUV is, and what it is made of. Metres as in ../shape.mjs: x to the left, y above the road, z ahead of the middle between the axles.
import { evenly, root } from '../../shared/curves.mjs';
import { Surfaces } from '../../shared/surfaces.mjs';
import { onto } from '../../shared/onto.mjs';
import { AXLE, EYE, outside, shape } from '../shape.mjs';

export { EYE };
/** From the middle of the car to the middle of a front seat. */
export const SEAT = EYE[0];
/** Middle of the steering wheel, how far its axis is tilted from level (radians), its radius to the middle of the rim. */
export const WHEEL = { at: [SEAT, 1.228, 0.405], tilt: 0.38, radius: 0.178 };
/** Middle of the panel with the dials, and how far it leans back (radians). */
export const DIALS = { at: [SEAT, 1.222, 0.650], lean: 0.35 };
/** The navigation screen: middle of its glass, its size, how far it leans back and turns to the driver. */
export const SCREEN = { at: [0, 1.230, 0.560], wide: 0.230, high: 0.130, lean: 0.16, turn: 0.13 };
/** Carpet, and the floor of the cargo area. */
export const [FLOOR, CARGO] = [0.560, 0.800];
/** The ends of the dashboard, left and right of the middle. */
export const DASH_END = 0.752;
/** Half the width of the console between the seats. */
export const CENTRE = 0.130;

/**
 * Colours as they are painted. Little light gets in there, so nothing is as dark as it will look: see src/vehicles/cabinLight.ts. Dark greys have three equal numbers, because the model keeps colours in
 * 8 bits.
 */
export const HEX = {
  dash: 0x3d3d3d, // top of the dashboard and of the doors
  shade: 0x222222, // deep inside vents and gaps, where nothing should shine
  plastic: 0x393939,
  switch: 0x2e2e2e,
  rim: 0x343434, // of the steering wheel
  panel: 0x59604a, // painted panels in the colour of the car, on the dashboard and the doors
  lower: 0x55524b, // lower half of dashboard and doors
  seat: 0x4f4c47, insert: 0x6b6659, // leather of the seats, and the cloth in their middle
  metal: 0x8b8984, arms: 0x626262, gloss: 0x121212, rubber: 0x2a2a2a,
  lining: 0xaaa69c, visor: 0x9a958b, carpet: 0x3a3936, belt: 0x3a3a3a, // the belts hang on the pillars
  print: 0xc9cbc8, pressed: 0x5c5c5c, // letters on switches, and those pressed into dark plastic
  chrome: 0xc6c8ca, red: 0xa8231c, rust: 0xa84a2c, strap: 0x70382a,
};

/** Kinds of seams: thread the colour of the tow hooks. */
export const surfaces = new Surfaces({
  dash: { rows: 2, leather: HEX.dash, thread: HEX.rust }, seat: { rows: 2, leather: HEX.seat, thread: HEX.rust }, plain: { rows: 1, leather: HEX.seat, thread: HEX.rust },
  wheel: { rows: 1, leather: HEX.rim, thread: HEX.rust }, visor: { rows: 1, leather: HEX.visor, thread: 0x77736a }, mat: { rows: 1, leather: HEX.rubber, thread: 0x555555 },
});
/** Shapes with a finish and a colour: the name of one of those above, or a number. */
export const made = (finish, hex, ...shapes) => surfaces.of(finish, hex === null ? null : HEX[hex] ?? hex, ...shapes);

/** How far from the middle the bodywork is on the inside, at a height and a place. Nothing in the cabin may reach further out. */
export const wallAt = (y, z) => shape.wide(y, z) - 0.006;
/** The underside of glass and roof above a place. */
export const under = (x, z) => root((y) => outside(Math.abs(x), y, z), 0.9, 2.2) - 0.006;
/** The roof or the glass above a place, { p, n }. */
export const onTop = (x, z) => onto(outside, [x, 2.2, z], [x, 1.0, z]);
/** z of the windshield's inner face at a distance from the middle and a height. */
export const glassAt = (x, y) => shape.wind(y) - shape.d.bow.front * (Math.abs(x) / 0.65) ** 2 - 0.008;

/** How far the cabin may reach ahead beside the housing of a front wheel, and back beside that of a rear wheel, at a height: both are round. */
const reach = (y) => Math.sqrt(Math.max(0, 0.515 ** 2 - Math.max(0, y - 0.46) ** 2));
export const aheadTo = (y) => AXLE.front - reach(y) - 0.012;
export const backTo = (y) => AXLE.rear + reach(y) + 0.012;

/** x of every section that a part from `from` to `to` is made of, no further apart than `step`. */
export const across = (from, to, step = 0.05) => evenly(from, to, Math.max(1, Math.ceil(Math.abs(to - from) / step)));

/** The near edge of the dashboard, seen from above, and the height of its top along that edge. */
export const edgeOf = (x) => 0.580 - 0.030 * Math.min(1, Math.abs(x) / 0.75) ** 3;
export const topOf = (x) => 1.196 - 0.010 * (x / 0.75) ** 2;
