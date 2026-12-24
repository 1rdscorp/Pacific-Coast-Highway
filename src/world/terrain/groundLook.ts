/**
 * How the ground looks. Every number you might want to tune is in this file. Distances are metres.
 *
 * The aerial photo knows the true colour of the land but has only two pixels per metre, so it is a blur
 * from the driver's seat. Near the camera, scans of real rock, soil, sand and grass add the fine
 * structure the photo cannot show.
 */

export type ScanName = 'rock' | 'sand' | 'earth' | 'drygrass' | 'greengrass' | 'gravel';

export interface Scan {
  /** Size of one repeat of the image. */
  tile: number;
  /** Size of one repeat of a second, larger copy that takes over further away and hides the repeats. Rock uses rockPatches instead. */
  farTile: number;
  /** Height of the hummocks and hollows under it. */
  lumps: number;
  /** Turns the pattern (degrees) so repeats of different scans never line up. */
  turn: number;
  /** Average colour of the image (linear light), measured. The photo is multiplied by image / average. */
  mean: [r: number, g: number, b: number];
  /** The colour this ground should have in Big Sur (linear light). Mixed in close up, where the photo is a blur. */
  paint: [r: number, g: number, b: number];
  /** Strength of light and dark in the image, and of its bumps. 1 = as scanned. */
  contrast: number;
  bumps: number;
  /** How much of the image's own variation in hue is kept, 0..1. Low values mute stray leaves. */
  hues: number;
}

/** Order matters: it is the layer order in the texture arrays. Files are public/textures/<name>_c and _n.webp. */
export const SCANS: Record<ScanName, Scan> = {
  rock: { tile: 20, farTile: 20, turn: 0, lumps: 0, mean: [0.301, 0.272, 0.236], paint: [0.25, 0.228, 0.195], contrast: 1, bumps: 1.5, hues: 0.8 },
  sand: { tile: 3.5, farTile: 19, turn: 17, lumps: 0.08, mean: [0.333, 0.259, 0.156], paint: [0.33, 0.275, 0.19], contrast: 1, bumps: 0.7, hues: 1 },
  earth: { tile: 3.15, farTile: 13, turn: 40, lumps: 0.15, mean: [0.153, 0.109, 0.064], paint: [0.21, 0.145, 0.085], contrast: 0.9, bumps: 1.2, hues: 0.4 },
  drygrass: { tile: 2.0, farTile: 9.5, turn: 14, lumps: 0.16, mean: [0.428, 0.306, 0.203], paint: [0.29, 0.235, 0.125], contrast: 1, bumps: 1.5, hues: 1 },
  greengrass: { tile: 2.51, farTile: 11.7, turn: -21, lumps: 0.32, mean: [0.159, 0.12, 0.05], paint: [0.115, 0.135, 0.052], contrast: 1.9, bumps: 2.4, hues: 1 },
  gravel: { tile: 1.6, farTile: 12.5, turn: -36, lumps: 0.12, mean: [0.464, 0.319, 0.173], paint: [0.285, 0.247, 0.19], contrast: 0.95, bumps: 1.2, hues: 1 },
};
export const SCAN_NAMES = Object.keys(SCANS) as ScanName[];

export const LOOK = {
  photo: {
    /** The photo is over-exposed on bare ground. Bigger values pull bright ground down harder. */
    compress: 1.8,
    /** The photo has shadows of its own. Anything darker than the limit is lifted towards this colour, because our sun makes the shadows. */
    shadowLimit: 0.09, shadowFill: [0.036, 0.031, 0.02],
    /** The scans push photo pixels sideways by up to about this much, which turns blur into crisp, ragged edges. */
    shuffleFlat: 1.6,
    /** The same on cliffs, where a photo taken from above stretches into vertical streaks. */
    shuffleSteep: 3,
  },
  /**
   * Relief read from the photo itself: on overgrown ground dark spots are bushes and stand up, on bare
   * ground dark spots are cracks and lie low. Heights in metres per unit of brightness.
   */
  photoRelief: { bushes: 7, cracks: 4, from: [50, 200], gone: [2500, 6000] },
  /** Where the scans fade back to the plain photo: [starts, gone]. */
  fade: { ground: [140, 420], rock: [500, 1600] },
  /**
   * Ground marked "bare" on the map is often dry pasture. Below the first steepness (rise per metre) it is
   * drawn as dry grass, above the second as soil and gravel.
   */
  bareSoilSlope: [0.12, 0.5],
  /** Steep ground that is green on the map stays overgrown up to these angles (degrees), then turns to rock. */
  overgrownUpTo: [50, 62],
  /** "Rock" flatter than these angles (degrees), by the sea and in river mouths, is drawn as cobbles. */
  cobblesBelow: [4, 11],
  /** Hummocks: size of one repeat, how much darker hollows are than tops, and where they fade out. */
  lumps: { tile: 12.6, shade: 1.6, gone: [250, 700] },
  /** Tufts, a finer copy of the hummocks on grassy ground: height in metres, light and dark, where they fade out. */
  tufts: { tile: 4.7, height: 0.18, shade: 0.8, gone: [80, 320] },
  /** Dry ground never shines: the roughness of the scans (0..1) is squeezed into this range. */
  roughness: [0.75, 1],
  /** Rock takes a random part of its image in every patch, so no repeat can be spotted on a long cliff. */
  rockPatches: { tile: 102.4, count: 9 },
  /** Large-scale variety: size of one repeat. It decides where grass is greener and soil stonier. */
  patchTile: 97,
  /**
   * Rock: brightness compared with the photo, which shows it sun-bleached; how much the large patches vary
   * it; and the tint of rusty ones.
   */
  rockVariety: { brightness: 0.78, light: 0.4, rust: [1.08, 0.99, 0.88] },
  /** Close-up copy of the rock image, seen from a few metres away. */
  rockClose: { tile: 4.6, turn: 0, gone: [35, 90] },
  /** Distance over which each ground scan hands over to its larger copy. */
  toFarTile: [14, 55],
  /** How far close ground shifts from the photo's colour to the paint colour (0..1), and where that ends. */
  ownColour: { amount: 0.45, gone: [30, 140] },
  /**
   * Gravel strip next to the road: metres of solid gravel past the road's own edge, then the width of the
   * zone in which it ends in a ragged line. On steep cuts it shrinks to the very foot of the rock.
   */
  roadside: { solid: 0.25, fadesOver: 3.2, gone: [140, 320] },
  /**
   * The simple version used on Low: repeat sizes of the grain on loose ground and on rock, how strongly its
   * light and dark show, how far it pushes photo pixels about, and where it fades out.
   */
  low: { groundTile: 3.2, rockTile: 9, contrast: 0.9, shuffle: 2.5, groundGone: [60, 160], rockGone: [120, 400] },
  shore: {
    /** Rock and sand are dark and shiny below this height above the sea. */
    wetRock: 2.6, wetSand: 1.1,
    /** Brightness and roughness of wet ground. */
    darken: 0.45, gloss: 0.32,
    /** Below this height the photo shows surf, so the scans' own colours are used instead. */
    photoFrom: 3.2,
  },
} as const;

/** Patterns repeat a whole number of times in this distance, so they do not jump when the floating origin moves. */
export const PATTERN_PERIOD = 1024;

/**
 * Turns "one repeat every `tile` metres, turned by `turn` degrees" into two whole numbers (a, b) with
 * u = (a x - b z) / 1024 and v = (b x + a z) / 1024. Whole numbers are what keeps the pattern still
 * when x or z change by 1024.
 */
export function lattice(tile: number, turn: number): [a: number, b: number] {
  const n = PATTERN_PERIOD / tile;
  const t = (turn * Math.PI) / 180;
  return [Math.round(n * Math.cos(t)), Math.round(n * Math.sin(t))];
}
