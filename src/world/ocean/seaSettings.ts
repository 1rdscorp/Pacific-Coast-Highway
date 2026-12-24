/** Numbers that shape the sea. Lengths in metres, times in seconds, colours as light amounts (red, green, blue). */
import type { Rgb } from '../atmosphere/skyModel';

/** Compass directions the waves travel towards, degrees clockwise from north. Swell here comes from the west-north-west. */
export const SWELL = { towards: 112, spread: 13, height: 1.7, length: 190 };
export const WIND_WAVES = { towards: 140, spread: 34, length: 42, steepness: 0.0046 };

/**
 * The surface is the sum of a few square, endlessly repeating tiles of waves, each for its own range of wave
 * lengths. Odd sizes and different turns keep the repeats from ever lining up.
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
  { size: 997, turn: 28, wander: 0, longest: 330, shortest: 85, waves: 18, pixels: 128 },
  { size: 271, turn: 14, wander: 0, longest: 85, shortest: 15, waves: 48, pixels: 256 },
  { size: 67, turn: 42, wander: 26, longest: 15, shortest: 2.8, waves: 48, pixels: 256 },
  { size: 12.7, turn: 62, wander: 15, longest: 2.8, shortest: 0.4, waves: 48, pixels: 256 },
];
export const SIMPLE_TILES: WaveTileInfo[] = [
  { size: 271, turn: 14, wander: 0, longest: 200, shortest: 16, waves: 40, pixels: 128 },
  { size: 41, turn: 42, wander: 26, longest: 16, shortest: 1.2, waves: 40, pixels: 256 },
];
/** Beyond this distance single waves dissolve into an even roughness, or the repeats of the tiles would show. */
export const WAVES_DISSOLVE = 5500;
/** Roughness from ripples too small for any tile (variance of the slope). */
export const RIPPLE_ROUGHNESS = 0.0035;

/** Share of light lost per metre of water. Red goes first, which is what makes shallows turquoise. */
export const WATER_LOSS: Rgb = [0.45, 0.1, 0.105];
/** Share of daylight that deep water throws back up: the colour of the open sea. */
export const DEEP_WATER: Rgb = [0.0042, 0.027, 0.036];
/** The same for water stirred up by breaking waves, full of tiny bubbles. */
export const MILKY_WATER: Rgb = [0.13, 0.27, 0.26];
/** Sea floor: pale sand, and dark rock grown over with weed that takes over with depth. */
export const SAND: Rgb = [0.3, 0.26, 0.19];
export const REEF: Rgb = [0.05, 0.052, 0.035];
/** Kelp beds, the brown patches off this coast. */
export const KELP: Rgb = [0.02, 0.022, 0.009];
export const FOAM: Rgb = [0.8, 0.82, 0.82];

/** Waves breaking on the shore: time between them, their height, and how far out they can be seen at all. */
export const SURF = { period: 11.5, height: 1.5, reach: 170 };

/** Rings and spokes of the net of triangles that carries the waves. */
export const NET = { full: { rings: 150, spokes: 448 }, simple: { rings: 44, spokes: 160 } };
