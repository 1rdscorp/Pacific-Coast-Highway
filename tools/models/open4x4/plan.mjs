// Where the axles of the open 4x4 are, how far its wheels move, what its parts are made of, and what color they have. Metres: x to the left, y above the road, z ahead of the
// middle between the axles.
import { Surfaces } from '../shared/surfaces.mjs';

export const AXLE = { front: 1.23, rear: -1.23 };
/** From the middle of the car to the middle of a tire, and the tires. As `track` and `wheels` under `open4x4` in src/config/physics.ts. */
export const TRACK = 0.799;
export const TIRE = { radius: 0.416, half: 0.1425 };
/** How far a wheel goes up and down from where it stands at rest, until its stop is squeezed flat: `suspension` in src/config/physics.ts. */
export const TRAVEL = { up: 0.175, down: 0.24 };

/** Ordinary sRGB colors. `sea` is the body, `foam` what stands out of it: hoop, windshield frame and wheels. */
export const HEX = {
  sea: 0x6b958b, foam: 0xe4dfd0, trim: 0x1b1d1f, liner: 0x3a4140, frame: 0x17191a, beam: 0x26282a, steel: 0x77797b, hook: 0x9c3322, rope: 0xb9b19c, rubber: 0x18191a, chrome: 0xc8ccd0,
    alloy: 0x8d9296, badge: 0xd9dcdd,
  tire: 0x1c1c1d, groove: 0x111112, disc: 0x8b8d90, hat: 0x515457,
};
/**
 * Everything outside that is neither painted nor glass shares one material, and so one draw call: [how dull it is, how much of a metal]. `dull`, `gloss` and `chrome` are names of
 * ../traffic/dress.mjs.
 */
const FINISHES = { dull: [0.82, 0], gloss: [0.12, 0], chrome: [0.18, 0.8], satin: [0.45, 0.25], steel: [0.42, 0.55], rubber: [0.9, 0], liner: [0.95, 0], lacquer: [0.38, 0] };
const COLORS = { gloss: 0x0b0c0d, chrome: HEX.chrome };
export const outer = new Surfaces({}, Object.fromEntries(Object.entries(FINISHES).map(([name, finish]) => [name, [...finish, 0]])));
export const isFitting = (name) => name in FINISHES;
/** Shapes for that material: fitted('steel', HEX.steel, shape, shape). Without a color (null) they keep the one that they have, or get the usual one of the finish. */
export const fitted = (finish, color, ...shapes) => shapes.flat(Infinity).flatMap((g) => outer.of(finish, color ?? (g.attributes.color ? null : COLORS[finish]), g));
