// What the parts of the SUV are made of that are bolted to the bodywork or hang below it. All of these finishes share one material in the file, `fittings`, and so one draw call: the colour stands in the
// corners of the shapes, and how dull and how metallic a part is comes from a small picture.

/** [how dull it is, how much of a metal, no grain], in the order that Surfaces wants. Little metal, because on Low there is no sky for metal to reflect and it would turn black. */
export const FINISHES = { gloss: [0.12, 0, 0], dull: [0.82, 0, 0], satin: [0.48, 0.1, 0], steel: [0.42, 0.5, 0], chrome: [0.18, 0.8, 0] };

/** The colour that goes with a finish if none is given. */
export const COLOUR = { gloss: 0x0b0c0d, dull: 0x17191b, satin: 0x141617, steel: 0x8b8e91, chrome: 0xc8ccd0 };
/** Others. */
export const HEX = { frame: 0x1f2123, liner: 0x131415, hook: 0x9c2f1e, cast: 0x4b4e51, rubber: 0x171718, pipe: 0x77726a, spring: 0x26282b, damper: 0xb7862f, rack: 0x1b1d1f };

/** Shapes, what they are made of, and their colour if it is not the usual one: an entry for the lists of these scripts. */
export const made = (finish, hex, ...shapes) => [shapes.flat(Infinity), finish, hex ?? COLOUR[finish]];
