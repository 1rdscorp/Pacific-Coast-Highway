/**
 * How the ground looks. Every number you might want to tune is in this file. Distances are metres.
 *
 * The aerial photo knows the true colour of the land but has only two pixels per metre, so it is a blur
 * from the driver's seat. Near the camera, scans of real rock, soil, sand and grass add the fine
 * structure the photo cannot show. How bright the photo is taken to be is in landTone.ts.
 */

export type ScanName = 'rock' | 'blocks' | 'crumble' | 'sand' | 'earth' | 'drygrass' | 'greengrass' | 'gravel' | 'cobbles';

export interface Scan {
  /** Size of one repeat of the image. */
  tile: number;
  /** Size of one repeat of a second, larger copy that takes over further away and hides the repeats, or on rock gives a whole wall its structure. */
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

/**
 * Order matters: it is the layer order in the texture arrays. Files are public/textures/<name>_c and _n.webp. Rock comes in three kinds: smooth slabs, blocks between joints,
 * and crumbling rock; where each is common is told in rockKinds.ts.
 */
export const SCANS: Record<ScanName, Scan> = {
  rock: { tile: 20, farTile: 52, turn: 0, lumps: 0, mean: [0.301, 0.272, 0.236], paint: [0.2, 0.172, 0.135], contrast: 1.2, bumps: 1.5, hues: 0.8 },
  blocks: { tile: 8.14, farTile: 8.14, turn: 0, lumps: 0, mean: [0.33, 0.227, 0.141], paint: [0.2, 0.172, 0.135], contrast: 0.9, bumps: 1.25, hues: 0.55 },
  crumble: { tile: 6.8, farTile: 29, turn: 0, lumps: 0, mean: [0.346, 0.194, 0.126], paint: [0.215, 0.158, 0.1], contrast: 1.1, bumps: 1.3, hues: 0.5 },
  sand: { tile: 3.5, farTile: 19, turn: 17, lumps: 0.08, mean: [0.333, 0.259, 0.156], paint: [0.48, 0.43, 0.335], contrast: 1, bumps: 0.7, hues: 1 },
  earth: { tile: 3.15, farTile: 13, turn: 40, lumps: 0.15, mean: [0.153, 0.109, 0.064], paint: [0.165, 0.112, 0.066], contrast: 1, bumps: 1.3, hues: 0.4 },
  drygrass: { tile: 2.0, farTile: 9.5, turn: 14, lumps: 0.16, mean: [0.428, 0.306, 0.203], paint: [0.175, 0.14, 0.072], contrast: 1.15, bumps: 1.5, hues: 1 },
  greengrass: { tile: 2.51, farTile: 11.7, turn: -21, lumps: 0.32, mean: [0.159, 0.12, 0.05], paint: [0.056, 0.066, 0.027], contrast: 1.9, bumps: 2.4, hues: 1 },
  gravel: { tile: 1.6, farTile: 12.5, turn: -36, lumps: 0.12, mean: [0.464, 0.319, 0.173], paint: [0.285, 0.247, 0.19], contrast: 0.95, bumps: 1.2, hues: 1 },
  cobbles: { tile: 2.16, farTile: 9.1, turn: 33, lumps: 0.2, mean: [0.243, 0.204, 0.162], paint: [0.15, 0.137, 0.118], contrast: 1.1, bumps: 1.6, hues: 0.7 },
};
export const SCAN_NAMES = Object.keys(SCANS) as ScanName[];

export const LOOK = {
  photo: {
    /** The scans push photo pixels sideways by up to about this much, which turns blur into crisp, ragged edges. */
    shuffleFlat: 1.6,
    /** The same on cliffs, where a photo taken from above stretches into vertical streaks. */
    shuffleSteep: 3,
    /** Rock takes its colour from so far up the slope: at its very foot the photo already shows the road or the surf. */
    uphill: 2.5,
  },
  /**
   * Relief read from the photo itself: on overgrown ground dark spots are bushes and stand up, on bare
   * ground dark spots are cracks and lie low. Heights in metres per unit of brightness.
   */
  photoRelief: { bushes: 14, cracks: 7, from: [50, 200], gone: [2500, 6000] },
  /** Where the scans fade back to the plain photo: [starts, gone]. */
  fade: { ground: [140, 420], rock: [900, 2600] },
  /**
   * Ground marked "bare" on the map is often dry pasture. Below the first steepness (rise per metre) it is
   * drawn as dry grass, above the second as soil and gravel.
   */
  bareSoilSlope: [0.12, 0.5],
  /** Rubble gathers where so much of the sky is open, from none to all of the ground, on slopes that are not steeper than this (rise per metre), again from none to all. */
  fans: { open: [0.93, 0.8], slope: [1.05, 0.75] },
  /** Steep ground that is green on the map stays overgrown up to these angles (degrees), then turns to rock. */
  overgrownUpTo: [48, 60],
  /** "Rock" flatter than these angles (degrees), by the sea and in river mouths, is drawn as cobbles, up to the first height above the sea; above the second it is gravel. */
  cobblesBelow: [4, 11],
  cobblesUpTo: [5, 9],
  /** Ledges are bare: ground that stands out so much from the land around it (-1 to 1), from none of them to all. */
  ledges: [0.08, 0.22],
  /** Hummocks: size of one repeat, how much darker hollows are than tops, and where they fade out. */
  lumps: { tile: 12.6, shade: 1.6, gone: [250, 700] },
  /** Tufts, a finer copy of the hummocks on grassy ground: height in metres, light and dark, where they fade out. */
  tufts: { tile: 4.7, height: 0.18, shade: 0.8, gone: [80, 320] },
  /**
   * Bushes on the land, as a pattern in two sizes: metres of one repeat, how high the largest stand out, and where each fades in and out. `brightness` is that of the photo where
   * scrub is thick and where there is none; `gap` how dark it is between bushes that stand close, `open` how light the grass and soil between groups of them; `crown` the light on
   * a low bush and how much more a high one gets, `tones` how much one tuft of leaves differs from the next. `clearings`: how far groups end where the photo does not tell.
   */
  scrub: {
    near: { tile: 24, turn: 11, height: 0.7, comes: [25, 90], gone: [500, 1500] }, far: { tile: 62, turn: -38, height: 1.5, comes: [250, 900], gone: [3000, 7000] },
    brightness: [0.075, 0.16], gap: 0.55, open: 1.1, crown: [0.78, 0.62], tones: 1.1, clearings: 0.6,
  },
  /**
   * How much is left of the sheen of a smooth surface, on dry soil, grass and leaves and on dry rock. They are full of gaps that swallow light: otherwise a hill between the
   * eye and a low sun would be white with it. Wet ground shines as water does: fully below the first roughness, as if it were dry above the second.
   */
  shine: { loose: 0.2, rock: 0.6, wet: [0.4, 0.75] },
  /** Dry ground never shines: the roughness of the scans (0..1) is squeezed into this range. */
  roughness: [0.75, 1],
  /** Rock takes a random part of its image in every patch, and often another kind of rock, so no repeat can be spotted on a long cliff. */
  rockPatches: { tile: 102.4, count: 9 },
  /** Large-scale variety: size of one repeat. It decides where grass is greener and soil stonier. */
  patchTile: 97,
  /**
   * Rock: brightness compared with the photo, and that of loose rocks, which have broken off and are not yet as dark with age; how much the large patches vary it; the tint of rusty ones, and
   * that of crumbling rock. `cracks` is how much light the depth of a crack swallows, and `darkest` what is left at least, compared with the average of the rock; `bulge` how much paler knobs
   * are than hollows.
   */
  rockVariety: { brightness: 0.8, loose: 1.05, light: 0.5, rust: [1.09, 0.98, 0.86], ochre: [1.07, 0.98, 0.86], cracks: 0.3, darkest: 0.22, bulge: 0.42 },
  /** Dark streaks where water runs down steep rock after rain: metres between them and along them, share of the light they swallow. */
  rockStreaks: { wide: 5.5, long: 70, dark: 0.4 },
  /** Close-up copy of the rock image, seen from a few metres away. */
  rockClose: { tile: 4.6, turn: 0, gone: [35, 90] },
  /** The larger copy of the crumbling rock, which gives a cliff its structure from afar: where it comes in. */
  rockFar: [22, 130],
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
   * Trails: the colour of their soil (linear light), of the dust in the wheel tracks, of fallen leaves, and of the stones in the bed of a creek. `wet`: brightness of what water has soaked. `cracks`:
   * what is left at least of the light in a crack of its rock, because dust fills it. `gravel`: what the map calls so stony is the gravel of the road that a trail leaves. `bulge`: how much paler
   * knobs are than hollows. And how deep a hollow lies, from -1 on a knob to 1, before rain stands in it, and fills it.
   */
  trail: { soil: [0.158, 0.118, 0.078], dust: [0.208, 0.163, 0.112], leaves: [0.11, 0.08, 0.05], bed: [0.29, 0.25, 0.19], wet: 0.5, cracks: 0.5, gravel: [0.86, 0.98], bulge: 0.3, puddle: [0.2, 0.42] },
  /**
   * The simple version used on Low: repeat sizes of the grain on loose ground, how that is turned (degrees), and on rock, how strongly its
   * light and dark show, and on loose rocks, which have no cracks as deep as those of a cliff; how far it pushes photo pixels about, and where it fades out. `gloss` is how smooth wet
   * ground gets at most.
   */
  low: { groundTile: 3.2, groundTurn: 25, rockTile: 9, contrast: 0.9, looseContrast: 0.45, shuffle: 2.5, groundGone: [60, 160], rockGone: [100, 320], gloss: 0.78 },
  /**
   * After rain: how wet the open faces of stones and rock are where water neither stays nor runs, 1 being a film of water. And where it stands on level bare ground:
   * from which height of the hummocks (0 to 1) down to where it is a puddle.
   */
  rain: { film: 0.6, puddle: [0.4, 0.3] },
  shore: {
    /**
     * Rock and sand are dark and shiny below this height above the sea. The swell comes from the north-west: rock that faces it is wet up to `exposed`. Whoever paints
     * the sea goes by the same numbers.
     */
    wetRock: 3, exposed: 6, wetSand: 1.6,
    /** Which way the swell comes from, as a unit vector to the east and to the south. */
    swellFrom: [-0.87, -0.5],
    /**
     * Brightness of wet ground, and its roughness: where a film of water covers it, in cracks, in hollows and below the height, metres, up to which every wave comes; and on the open faces of
     * rock above that, which are wet but not under water.
     */
    darken: 0.36, gloss: 0.3, faces: 0.58, film: [1.8, 0.5],
    /** Below this height the photo shows surf, so the scans' own colours are used instead. */
    photoFrom: 3.2,
    /** Level rock is a perch of birds from the first height on, fully from the second. And what they leave there. */
    perches: [4, 8], white: [0.62, 0.6, 0.54],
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
