// Colours of everything that is not paint, chrome or a lamp. All of it shares one dull material and is coloured point by point.
import { THREE } from '../lib.mjs';

const HEX = {
  black: 0x08090a, frame: 0x1a1c1e, rubber: 0x0f1011, composite: 0x26292b, plastic: 0x1c1e20, lining: 0x57544d, cloth: 0x34383b, seam: 0x4a4e50,
  dash: 0x202224, trim: 0x3b3c3c, floor: 0x151617, curtain: 0x6f675a, steel: 0x3a3d40,
};
/** As [r, g, b], for the points of a skin. */
export const COLOUR = Object.fromEntries(Object.entries(HEX).map(([name, hex]) => [name, new THREE.Color(hex).toArray()]));
/** As numbers, for paint(). */
export { HEX };
