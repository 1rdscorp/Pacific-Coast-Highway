/** Numbers that shape the sea. Lengths in metres, times in seconds, colours as light amounts (red, green, blue). */
import type { Rgb } from '../atmosphere/skyModel';
import { LOOK } from '../terrain/groundLook';

/**
 * Compass directions the waves travel towards, degrees clockwise from north. Swell here comes from the west-north-west. Heights are those of an ordinary day;
 * `sea` of the weather makes them higher or lower.
 */
export const SWELL = { towards: 112, spread: 11, height: 1.7, length: 189 };
export const WIND_WAVES = { towards: 140, spread: 34, length: 42, steepness: 0.0046 };
/** Seconds between two crests of the swell. Over deep water this belongs to its length. */
export const PERIOD = Math.sqrt((2 * Math.PI * SWELL.length) / 9.81);
/** Every so many crests come a few higher ones. And after so many everything begins again, which keeps the numbers small: both must fit together. */
export const SETS = 6.1;
export const ROUND = SETS * 30;

/**
 * The surface is the sum of a few square, endlessly repeating tiles of waves, each for its own range of wave lengths. Odd sizes and different turns keep the
 * repeats from ever lining up.
 */
export interface WaveTileInfo {
  size: number;
  /** Degrees the tile is turned on the map. */
  turn: number;
  /** Small tiles meander by up to half this many metres. Laid out straight, their many rows would show as stripes. */
  wander: number;
  longest: number;
  shortest: number;
  waves: number;
  pixels: number;
}
export const FULL_TILES: WaveTileInfo[] = [
  { size: 1987, turn: 28, wander: 0, longest: 330, shortest: 85, waves: 28, pixels: 256 },
  { size: 271, turn: 14, wander: 0, longest: 85, shortest: 15, waves: 48, pixels: 256 },
  { size: 67, turn: 42, wander: 26, longest: 15, shortest: 2.8, waves: 48, pixels: 256 },
  { size: 12.7, turn: 62, wander: 15, longest: 2.8, shortest: 0.4, waves: 48, pixels: 256 },
];
export const SIMPLE_TILES: WaveTileInfo[] = [
  { size: 271, turn: 14, wander: 0, longest: 200, shortest: 16, waves: 40, pixels: 128 },
  { size: 41, turn: 42, wander: 26, longest: 16, shortest: 1.2, waves: 40, pixels: 256 },
];
/** Beyond these distances single waves dissolve into an even roughness, or the repeats of the tiles would show: the swell, and all shorter ones. */
export const WAVES_DISSOLVE = { swell: 12000, others: 5000 };
/**
 * From a height one sees the long lines of the swell for miles, much better than its slopes alone would show. So far away they are steeper by this share:
 * metres from and to.
 */
export const SWELL_SHOWS = { more: 1.6, from: 400, to: 3000 };
/** Roughness from ripples too small for any tile (variance of the slope). */
export const RIPPLE_ROUGHNESS = 0.0035;

/** Share of light lost per metre of water. Red goes first, which is what makes shallows turquoise. */
export const WATER_LOSS: Rgb = [0.45, 0.1, 0.105];
/** Share of daylight that deep water throws back up: the colour of the open sea. */
export const DEEP_WATER: Rgb = [0.0042, 0.027, 0.036];
/** The same for water stirred up by breaking waves, full of tiny bubbles. */
export const MILKY_WATER: Rgb = [0.066, 0.168, 0.176];
/** Sea floor: pale sand, and dark rock grown over with weed that takes over with depth. */
export const SAND: Rgb = [0.3, 0.26, 0.19];
export const REEF: Rgb = [0.05, 0.052, 0.035];
/** Kelp beds, the brown patches off this coast. */
export const KELP: Rgb = [0.02, 0.022, 0.009];
/** Fresh foam throws back half of the light (K. Whitlock and others, 1982: 0.55 at most). */
export const FOAM: Rgb = [0.55, 0.565, 0.565];

/**
 * Waves on their way to the shore, metres: their height out where they begin to feel the bottom, and the distances from the mainland between which they take
 * the place of the waves of the open sea. `near` is the same on Low, where every place that is reckoned with costs time.
 */
export const SURF = { height: 1.75, from: [560, 220], near: [330, 150] } as const;
/**
 * How high the largest waves run up a beach, metres (H. Stockdon and others, 2006: 1.4 on a flat one, 2 on a steep one). So far up the ground is drawn wet
 * (terrain/groundLook.ts).
 */
export const RUN_UP = LOOK.shore.wetSand;
/**
 * White water: seconds that it tumbles behind the front of a wave, and until a third is left of the foam that it leaves, of the bubbles in the water, and of a
 * whitecap out at sea (A. Callaghan and others, 2012: 1.4 to 4.8). `thrown` is how fast a wave throws it forwards, metres per second.
 */
export const WHITE = { tumbles: 3, lace: 9, milk: 24, caps: 3, thrown: 2.4 } as const;

/**
 * Land that the water mirrors: how far from the mainland that counts (`near` on Low), at which distances the ray looks for it, how high a cliff is taken to be
 * and how much the land rises behind it for each metre inland, the colour of it, and how much of the sky it takes away at most: waves mix the two.
 */
export const MIRRORED = { reach: 420, near: 200, looks: [35, 110, 300], cliff: 9, rises: 0.42, colour: [0.07, 0.066, 0.045] as Rgb, most: 0.85 };
/**
 * What a downpour does to the surface: roughness that it adds, light that its drops throw up, and rings around them, seen from nearby: metres where they fade
 * and are gone.
 */
export const RAIN = { rough: 0.02, crowns: [0.02, 0.022, 0.023] as Rgb, rings: [12, 35] };
