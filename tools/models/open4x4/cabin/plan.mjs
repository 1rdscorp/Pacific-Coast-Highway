// Where things are in front of the seats of the open 4x4, and what they are made of. Metres: x to the left, y above the road, z ahead of the middle between the axles.
import { ease } from '../../shared/curves.mjs';
import { paper } from '../../shared/forms.mjs';
import { Surfaces } from '../../shared/surfaces.mjs';

/** The driver's eyes, as `views.driver` under `open4x4` in src/config/physics.ts has them. */
export const EYE = [0.36, 1.53, -0.11];
/** From the middle of the car to the middle of a front seat, and where one sits down on it. */
export const SEAT = { x: 0.36, y: 0.800, z: -0.080 };
/** Middle of the steering wheel, how far its axis is tilted from level (radians), and its radius to the middle of the rim. */
export const WHEEL = { at: [SEAT.x, 1.245, 0.278], tilt: 0.42, radius: 0.180 };
/** Middle of the panel with the dials, and how far it leans back. */
export const DIALS = { at: [SEAT.x, 1.250, 0.520], lean: 0.34 };
/** The map, a tablet that stands on the dashboard and is turned towards the driver. */
export const SCREEN = { at: [-0.030, 1.252, 0.505], wide: 0.205, high: 0.118, lean: 0.20, turn: 0.24 };
/** The ends of the dashboard, left and right of the middle. */
export const DASH_END = 0.690;

/** Colors as they are painted. It is light in an open car, so they are those of the real things. Dark grays have three equal numbers, because the model keeps them in 8 bits. */
export const HEX = {
  dash: 0x2b2b2b, lower: 0x333333, shade: 0x141414, plastic: 0x262626, switch: 0x1f1f1f, band: 0xd8d2c2, seat: 0x6d4a33, piping: 0xcfc4ab, shell: 0x2a2a2a, rim: 0x232323, metal: 0x8b8b8b,
    gloss: 0x0d0d0d,
  chrome: 0xc8ccd0, belt: 0x2c2c2c, print: 0xd6d4cb, red: 0x9c3322, mat: 0x202020,
};
/** Kinds of seams: pale thread everywhere. */
export const surfaces = new Surfaces({
  dash: { rows: 2, leather: HEX.dash, thread: 0x9d9482 }, seat: { rows: 2, leather: HEX.seat, thread: 0xcfc4ab }, wheel: { rows: 1, leather: HEX.rim, thread: 0xcfc4ab },
});
/** made('soft', 'dash', shape, shape): shapes with a finish and a color, by its name above or as a number. */
export const made = (finish, color, ...shapes) => surfaces.of(finish, color === null ? null : HEX[color] ?? color, ...shapes);

/** Height of the padded top of the dashboard: it comes down towards its ends, where the edge of the door is low. */
export const topOf = (x) => 1.180 - 0.030 * ease(0.44, DASH_END, Math.abs(x));
/** The pale band that runs across the dashboard as the line of light runs across the nose: its upper and lower edge, and z of its face. */
export const BAND = { high: 1.146, low: 1.066, z: 0.452 };

/** Shapes that were drawn on paper, put in front of the driver: see paper() in ../../shared/forms.mjs. */
export const on = (place, how) => {
  const m = paper(place, how);
  return (...shapes) => shapes.flat(Infinity).map((g) => g.applyMatrix4(m));
};
