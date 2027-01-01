/**
 * What is heard on a trail, and of the gear of the two 4x4s: stones and water under the tires, creeks, the winch, the compressor, gears, springs, and steel on rock. How loud engines, tires and wind are stands in
 * sound.ts. Levels are dBA at the ear or dB, times are seconds, lengths meters, speeds m/s and pitches hertz, if nothing else is said.
 * Where a level has three numbers, the first is for the driver of a car with a closed cabin, the second for one who sits without a roof, and the third for somebody outside, 7.5 meters away.
 * Few of these sounds have ever been measured by anybody who wrote it down. Where no source is named the numbers were chosen, by what else is heard at such a moment.
 */
import type { Surface } from '../map/types';

export type Three = readonly [closed: number, open: number, outside: number];

/** Tires that roll slowly over stones: one hears every single one of them. */
export const CRUNCH = {
  /** At 5 mph on gravel, and dB more for ten times the speed. */
  at5: [53, 63, 64] as Three, perTen: 9,
  /** Between these speeds, mph, the single stones run together, and only the noise of gravel in voices.ts is left. */
  fades: [10, 24],
  /** dB more on other ground. Where there is no number there are no stones. Under water one hears little of them. */
  ground: { gravel: 0, rock: -3, packed: -6, dirt: -4 } as Partial<Record<Surface, number>>, flooded: -12,
} as const;

/**
 * A wheel of a 4x4 that comes down on rough ground, or runs up against something: its load rises by more than `least` newtons over what it has been in the last `lately` seconds. `level` is for 3,000 newtons, with
 * `perTen` dB more for ten times as much and `most` at the most. The same wheel is heard again after `again` seconds.
 */
export const LANDS = { least: 1500, newtons: 3000, lately: 0.2, level: [60, 63, 62] as Three, perTen: 22, most: 9, again: 0.18 } as const;

/** Wheels that spin or slide on a trail. Loose rock rolls away under them, and on bare rock the blocks of the tread grab, chirp, and let go again. */
export const SPIN = {
  /** With a slide of 2 m/s under all wheels, and dB more for ten times that. It begins at the first of these slides, m/s, and is all there at the second. */
  stones: [60, 68, 74] as Three, rubber: [60, 69, 75] as Three, perTen: 16, from: 0.35, all: 1.4,
  /** dB more on other ground for the stones, and where rubber grabs. */
  ground: { rock: 0, gravel: -3, packed: -7, dirt: -8 } as Partial<Record<Surface, number>>, grabs: { rock: 0 } as Partial<Record<Surface, number>>,
  /** Seconds from one chirp to the next, seconds that one stays as it is, and in which it then fades; how high they are, compared with tires that skid on asphalt; and dB by which they differ. */
  chirps: { every: [0.055, 0.19], hold: [0.02, 0.09], fades: 0.022, pitch: [0.52, 0.8], differ: 8 },
  /** Single stones that fly against the floor: so many a second for each m/s of slide, and at most; dB louder than what rolls away, and dB by which they differ. */
  flies: { perSlide: 0.8, most: 5, louder: 2, differ: 9 },
} as const;

/** Water deeper than `from` meters under a wheel. */
export const WADING = {
  /** All wheels at 5 mph in water 0.2 m deep, dB more for ten times the speed, and for ten times the depth. */
  from: 0.03, at5: [57, 67, 68] as Three, perTen: 24, deeper: 9, depth: 0.2,
  /**
   * The splash when an axle drives in: at 5 mph, dB more for ten times the speed, and as in SHOTS of sound.ts at least and at most dB above everything else. Slower than `slow` nothing splashes, and above
   * `hard` it is the large one. A wheel has to be out of the water for `dry` seconds before it can splash again, and its neighbor on the same axle, which drives in within `apart` seconds, makes the same splash.
   */
  splash: { at5: [64, 73, 76] as Three, perTen: 26, least: -2, most: 9, slow: 0.7, hard: 3.2, dry: 0.5, apart: 0.3 },
  /** Wet tread slaps on the ground behind the ford: dB compared with wading at that speed. */
  slaps: -13,
} as const;

export const CREEK = {
  /** It is looked for so many meters around the ears, whenever they have moved so many meters or after so many seconds. */
  reach: 130, again: { meters: 1.5, seconds: 0.4 },
  /**
   * One meter of a creek that is `wide` meters wide and `deep` meters deep and runs as fast as `calm`, one meter away: a quiet one comes to 46 dBA beside it, five meters off. Twice as much water is twice as much
   * power, and dB more for ten times its speed.
   */
  meter: 48, wide: 3, deep: 0.3, calm: 0.35, perTen: 15,
  /** Speeds of the water at which one begins to hear the steep kind, and at which one hears nothing else. */
  steep: [0.55, 1.5],
} as const;

/**
 * The winch. Its motor slows down under load: `speeds` is the share of its highest speed that is left at 0, 0.2, 0.4, 0.6, 0.8 and all of its pull (Warn, 10,000 lb: 27.1 feet a minute without load, 5.2 with all of
 * it). Real ones sink further than a recording can be slowed down, so the pitch goes with the power `bends` of that, from `pitch` without load.
 */
export const WINCH = {
  speeds: [1, 0.51, 0.36, 0.3, 0.24, 0.19], bends: 0.55, pitch: 1.3,
  /** Without load, and dB more with all of it. Cable that runs out is quieter. */
  level: [55, 65, 64] as Three, pulls: 8, out: -5,
  /** Seconds in which the motor gets going, and in which it runs down. */
  starts: 0.12, stops: 0.2,
  /** The relay that switches it. */
  relay: [50, 57, 50] as Three,
} as const;

/** Air for the tires: the compressor under the hood, at a little higher pitch than the one in a garage that was recorded, and all four valves that let it out. */
export const TIRE_AIR = { compressor: [50, 58, 60] as Three, pitch: 1.15, hiss: [44, 55, 56] as Three, comes: 0.15 } as const;

/**
 * The gears of the low range whine, louder when they pull. `perMeter`: teeth that meet for every meter on the road, so one meter a second gives so many hertz. At 5 mph, dB more for ten times the speed, and with the
 * pedal on the floor.
 */
export const LOW_RANGE = {
  perMeter: { suv: 88, open4x4: 165 }, at5: [41, 51, 46] as Three, perTen: 20, pulls: 6,
  /** What it is made of: the pitch at which it is stored, its note and the overtones, and how often and how much it swells. */
  made: 400, tones: [1, 0.42, 0.22, 0.08], beats: 13, depth: 0.18,
} as const;

/** Hill descent control lets its valves tick while it holds the vehicle back: so many times a second. What a tick is made of: [hertz, strength, seconds until a third is left]. The pump hums with them. */
export const DESCENT = {
  level: [49, 55, 51] as Three, ticks: 15, seconds: 2, tones: [[172, 0.7, 0.011], [610, 0.8, 0.0045], [1850, 1, 0.0016], [3300, 0.5, 0.0009]], hum: [118, 0.05], comes: 0.06,
} as const;

/** Springs, rubber and the body creak when the wheels move far at walking pace: after so many radians of leaning and pitching, if they come faster than `least` radians a second. dB less for a slow one. */
export const CREAKS = {
  every: [0.1, 0.28], least: 0.06, hard: 0.5, level: [55, 59, 51] as Three, softer: 9,
  /** Between these speeds, mph, that ends: on a road nothing creaks. */
  below: [9, 15],
  /** The cable of the winch creaks too, above this share of its pull, every so many seconds. */
  cable: { from: 0.45, every: [0.8, 2.6] },
} as const;

/** Teeth of the transfer case or of a locker that find each other, and the hook of the winch. */
export const CLUNKS = { meshes: [65, 69, 60] as Three, hook: [47, 58, 54] as Three, softer: 9 } as const;

/**
 * Steel on rock: a rim through the tire, and a skid plate or an axle that comes down. `level` is for the hardest one, `range` dB less for the weakest. At least and at most so many dB above everything else, the first
 * number for the weakest. A blow that the physics has only measured as energy (physics/Crashes.ts) is the hardest at `joules`. Above `wrecks` joules it is a crash.
 */
export const ROCK = {
  rim: { level: [73, 77, 80] as Three, range: 14, pitch: 1.25 }, belly: { level: [79, 82, 86] as Three, range: 18, pitch: 0.82 }, least: [-3, 4], most: [2, 10], joules: 20000, wrecks: 60000,
  /** Blows within so many seconds are one. */
  again: 0.22,
  /** Skid plates that slide over rock: as `scrape` under CRASHES in voices.ts, but softer, because nothing is broken by it. */
  scrape: { at: 66, perForce: 7, perSpeed: 12, outside: 6, least: 0, most: [1.5, 6], weak: [56, 84], comes: 0.15 },
} as const;
