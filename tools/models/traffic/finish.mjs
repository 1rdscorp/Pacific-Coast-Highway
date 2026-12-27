// What the vehicles of traffic are made of. The game puts the color and the finish of every material into the corners of the triangles, so that all vehicles can be drawn at
// once. So a material costs nothing there, but each one makes a file longer. The names with a meaning for the game are told in docs/MODELS.md, under "Traffic".
import { THREE } from '../lib.mjs';
import { paint } from '../parts/roadside.mjs';

const colored = { vertexColors: 'small', compact: true };
/**
 * [color, how dull it is, and so on]. The shapes of a material with `vertexColors` bring their colors along, see inColor(). Little metal in them, because on Low there is no
 * sky for metal to reflect and it would turn black.
 */
export const LOOKS = {
  // every vehicle gets a paint of its own; what the shapes bring along is only how bright it is there
  paint: [0x9aa6ab, { metallic: 0.3, roughness: 0.5, lacquer: { strength: 0.7, roughness: 0.06 }, ...colored }],
  stripe: [0xffffff, { metallic: 0.2, roughness: 0.5, lacquer: { strength: 0.6, roughness: 0.1 }, ...colored }], // bands of another color, which the game changes from one vehicle to the next
  glass: [0x0c1012, { roughness: 0.05, opacity: 0.62, ...colored }],
  tinted: [0x0c1012, { roughness: 0.05, opacity: 0.88, compact: true }], // the dark glass of a bus, and of the rooms in a motorhome
  window: [0x0d1113, { roughness: 0.08, compact: true }], // the same from far away, where nobody can see in
  dull: [0xffffff, { roughness: 0.85, ...colored }], // plastic, rubber, cloth, the frame, everything inside, people
  satin: [0xffffff, { roughness: 0.5, ...colored }], // leather, lacquered steel
  words: [0xffffff, { roughness: 0.5, ...colored }], // on the sides of trucks and buses. In the game only every third one has them
  gloss: [0x0b0c0d, { roughness: 0.12, compact: true }], // black panels and frames
  chrome: [0xc8ccd0, { metallic: 0.8, roughness: 0.2, compact: true }],
  silver: [0x9b9fa3, { metallic: 0.4, roughness: 0.45, compact: true }], // aluminum and silver plastic
  mirror: [0x6f7f8b, { roughness: 0.06, compact: true }], // the glass of a mirror, which shows the sky low down
  rim: [0xffffff, { metallic: 0.5, roughness: 0.35, ...colored }],
  spoke: [0xffffff, { metallic: 0.5, roughness: 0.35, ...colored }],
  headlight: [0xb6bec2, { roughness: 0.1, compact: true }],
  indicator: [0x7a3a10, { roughness: 0.15, compact: true }],
  taillight: [0x7d0c0b, { roughness: 0.1, compact: true }],
  brakelight: [0x5e0909, { roughness: 0.12, compact: true }],
  reverselight: [0x9fa3a1, { roughness: 0.12, compact: true }],
  markerlight: [0x8a4a12, { roughness: 0.15, compact: true }],
  reflector: [0x7a0f0d, { roughness: 0.3, compact: true }],
  tape: [0xffffff, { roughness: 0.32, ...colored }], // reflecting tape in red and white, as on trucks: see inTape()
  plate: [0xe6e3d6, { roughness: 0.45, compact: true }],
};
/** What a material is called in the file, if not like the finish. A model can have either `tape` or `reflector`. */
export const NAMES = { tape: 'reflector' };
export const isColored = (finish) => LOOKS[finish][1].vertexColors !== undefined;

export const COLOR = {
  tire: 0x171718, trim: 0x1b1d1f, frame: 0x101112, face: 0xb4b8bc, dish: 0x1a1b1d, steel: 0x6e7174, // outside
  lining: 0x232425, dash: 0x1c1d1e, seat: 0x2a2928, // inside
};
/** A color as shares of red, green and blue light, for the zones of a skin. */
export const rgb = (hex) => new THREE.Color(hex).toArray();
/** Shapes of one color as an entry for the lists of levels.mjs: inColor(COLOR.trim, shape, shape). For lamps, chrome, paint and so on that is [shapes, 'chrome']. */
export const inColor = (hex, ...shapes) => [paint(hex, ...shapes), 'dull'];
/** The same with a soft shine: lacquered steel, leather. */
export const inSatin = (hex, ...shapes) => [paint(hex, ...shapes), 'satin'];
