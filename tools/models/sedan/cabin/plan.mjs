// Where everything in the cabin is, and what it is made of. Metres as in shape.mjs: x to the left, y above the road, z ahead of the middle between the axles.
import { evenly } from '../../shared/curves.mjs';
import { Surfaces } from '../../shared/surfaces.mjs';
import { HOUSING, housingReach } from '../chassis.mjs';
import { onSide, onTop } from '../fittings.mjs';
import { frontFoot } from '../lines.mjs';
import { AXLE } from '../shape.mjs';

/** The driver's eyes, as `views.driver` in src/config/physics.ts has them. */
export const EYE = [0.37, 1.18, -0.02];
/** From the middle of the car to the middle of a front seat. */
export const SEAT = 0.37;
/** Middle of the steering wheel, how far its axis is tilted from level (radians), its radius to the middle of the rim. 41 cm from the eyes, as in real cars. */
export const WHEEL = { at: [SEAT, 0.922, 0.385], tilt: 0.36, radius: 0.170 };
/** Middle of the panel with the dials, and how far it leans back (radians). */
export const DIALS = { at: [SEAT, 0.925, 0.640], lean: 0.35 };
/** The navigation screen: middle of its glass, its size, how far it leans back and turns to the driver. */
export const SCREEN = { at: [0, 0.962, 0.562], wide: 0.236, high: 0.133, lean: 0.17, turn: 0.13 };
/** Carpet. */
export const FLOOR = 0.27;
/** The ends of the dashboard, left and right of the middle. */
export const DASH_END = 0.728;
/** Half the width of the block in the middle that carries the climate controls and runs down into the console. */
export const CENTRE = 0.126;

/**
 * Colours as they are painted. The shade in there is deep, so nothing is as dark as it will look: see src/vehicles/cabinLight.ts. Dark greys have three equal
 * numbers, because the model keeps colours in 8 bits: a hint of blue would become violet.
 */
export const HEX = {
  dash: 0x3e3e3e, // top of the dashboard and of the doors
  rim: 0x343434, // of the steering wheel
  shade: 0x222222, // deep inside vents and gaps, where nothing should shine
  plastic: 0x3b3b3b,
  pocket: 0x504d48, // in the doors: a little lighter, or one would not see where they begin
  switch: 0x2e2e2e,
  leather: 0x6a6259, // seats, doors, lower half of the dashboard
  inlay: 0x5a4c40,
  metal: 0x8b8984,
  arms: 0x6b6a67, // of the steering wheel, and the edge of the screen
  gloss: 0x121212,
  rubber: 0x2a2a2a,
  lining: 0xb3ada3,
  visor: 0xa29b90,
  carpet: 0x3d3b38,
  belt: 0x3a3a3a,
  print: 0xc9cbc8, // letters and signs on switches
  pressed: 0x5c5c5c, // letters pressed into dark plastic
  chrome: 0xc6c8ca,
  red: 0xa8231c,
};

/** Kinds of seams: light thread everywhere. */
export const surfaces = new Surfaces({
  dash: { rows: 2, leather: HEX.dash, thread: 0xa39a8a },
  leather: { rows: 2, leather: HEX.leather, thread: 0xbdb3a2 },
  plain: { rows: 1, leather: HEX.leather, thread: 0xbdb3a2 },
  wheel: { rows: 1, leather: HEX.rim, thread: 0xa39a8a },
  mat: { rows: 1, leather: HEX.carpet, thread: 0x77726a },
  visor: { rows: 1, leather: HEX.visor, thread: 0x7f786c },
});

/** The foot of the windscreen at a distance from the middle: how far ahead, and how high its lower face is there. */
export function glassFoot(x) {
  const a = Math.min(Math.abs(x), 0.70);
  const z = frontFoot(a);
  return { z, y: onTop(a, z).p[1] - 0.004 };
}

/** How far from the middle the side windows and the inner face of the bodywork are, at a height y and a place z. Nothing in the cabin may reach further out. */
export const wallAt = (y, z) => onSide(y, z).p[0] - 0.0045;
/**
 * The housings of the wheels take room from the cabin: how far it may reach ahead at a height y, and how far back beside the rear seat. Further back than that it
 * has to stay within so many metres from the middle.
 */
export const aheadTo = (y) => AXLE.front - housingReach(y) - 0.010;
export const backTo = (y) => AXLE.rear + housingReach(y) + 0.012;
export const BETWEEN = HOUSING.inner.rear - 0.006;

/** x of every section that a part from `from` to `to` is made of, no further apart than `step`. */
export const across = (from, to, step = 0.045) => evenly(from, to, Math.max(1, Math.ceil(Math.abs(to - from) / step)));

/** The near edge of the dashboard, seen from above: it curves back a little towards the doors, as if it reached round the people in front. */
export const edgeOf = (x) => 0.595 - 0.050 * Math.min(1, Math.abs(x) / 0.73) ** 3;
/** Height of the padded top of the dashboard along its near edge. */
export const topOf = (x) => 0.986 - 0.012 * (x / 0.73) ** 2;

/** Wood: every row of points gets a tone of its own that changes slowly `along` the band, which runs along 'x' or 'z'. */
export function grained(g, along) {
  const { position, color } = g.attributes;
  for (let k = 0; k < position.count; k++) {
    const [s, y] = [along === 'x' ? position.getX(k) : position.getZ(k) + 2, position.getY(k)];
    const tone = 0.80 + 0.16 * Math.sin(y * 1310 + 1.7 * Math.sin(s * 7) + 0.8 * Math.sin(s * 23)) + 0.13 * Math.sin(y * 3170 + 2.6 * Math.sin(s * 4.1));
    color.setXYZ(k, color.getX(k) * tone, color.getY(k) * tone, color.getZ(k) * tone);
  }
  return g;
}
