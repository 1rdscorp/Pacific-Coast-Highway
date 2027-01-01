/**
 * How loud everything is, for whoever tunes the sound. Levels are what one would really hear, in dBA at the ear; `EAR` turns them into what comes out of the loudspeakers.
 * All loops are stored equally loud (`STORED`), so a number here means the same for each of them. They are measured in LUFS and not in dBA: engines and tires seen from the inside are mostly bass, and with
 * equal dBA they would come out 5 to 15 dB too loud and drive the limiter all the time.
 */
import type { EngineName } from './engineSounds';
import type { TrafficModelId } from './trafficModels';

/** Loudness of every loop in the files, LUFS (ITU-R BS.1770, what `ffmpeg -af ebur128` shows for the mono file). */
export const STORED = -23;

/**
 * From real life to loudspeakers at home. From an idling car to a truck that passes close by lie 50 dB: too much for a room with a refrigerator in it. The sum of all that is heard
 * at the moment decides how loud the game is: `at` dBA become `gives` LUFS, and for each dB more the game gets `share` dB louder, between `least` and `most`. The sources keep their distances from each other.
 * A loaded truck works hard for miles, and nobody wants to sit in that as loud as it is: `truck` dB are taken away before in its cab, and `behind` dB for whoever follows it. The same with `open` in a car
 * without a roof.
 */
export const EAR = { at: 65, gives: -21, share: 0.5, least: -33, most: -15, truck: 5, behind: 2.5, /** seconds in which it follows a louder and a quieter world */ louder: 0.15, quieter: 1.6,
  /** dB that are taken away for whoever sits in the open 4x4, where the wind is 15 dB louder than in a closed car */ open: 10,
  /** seconds until two thirds of what a crash has done to it are over */ recovers: 1.2 };

/** Outside the same drive is 15 to 20 dB louder than in the cabin. So many dB of that are taken away before EAR looks at it, or the limiter would have to do it. */
export const VIEWS = { seat: 0, hood: 10, chase: 14, orbit: 14, fly: 4 };
/** How much of a cabin there is around the ears in each view: over the hood one hears half of the inside and half of the outside. */
export const ENCLOSED = { seat: 1, hood: 0.5, chase: 0, orbit: 0, fly: 0 };
/** The same in a car without a roof. Its windshield, doors and floor still keep a little out. What the car itself does is as loud there as INSIDE says, whatever is around the ears. */
export const OPEN_TOP = { seat: 0.15, hood: 0.05, chase: 0, orbit: 0, fly: 0 };
/** With the head out of the window, and seconds until one is half there. */
export const LEANING = { enclosed: 0.15, seconds: 0.1 };

/** What a closed cabin takes off the sounds of the world, dB by octave (63 Hz to 8 kHz). From 23 cars measured by the National Bureau of Standards, and 3 dB more for the seals and glass of today. */
export const SHELL = { octaves: [63, 125, 250, 500, 1000, 2000, 4000, 8000], loss: [17, 20, 23, 27, 31, 34, 38, 41],
  /** what that makes for traffic and surf as a whole, dBA */ whole: 28,
  /** the same as filters, within 1.3 dB: a gain and two high shelves [Hz, dB] */ gain: -18.2, shelves: [[280, -11], [2000, -10.5]] as const };

/** Seconds: time constants of setTargetAtTime. Never shorter than `gain`, or steps are heard at 15 pictures a second. */
export const SMOOTH = { gain: 0.05, rate: 0.05, pan: 0.05, filter: 0.05, shell: 0.06, fade: 0.08 };

/** The built-in compressor as a limiter. It adds 0.6 * (threshold / ratio - threshold) dB by itself, which has to be taken off again. */
export const LIMITER = { threshold: -3, knee: 0, ratio: 20, attack: 0.002, release: 0.15 };

/** The slider in the menu, 0 to 1: at `even` the game is as loud as EAR says, all the way up `range` * (1 - even) dB louder. The ear hears dB, so the slider counts in dB as well. */
export const VOLUME = { start: 0.8, even: 0.8, range: 30 };

export type TyreKind = 'car' | 'rv' | 'motorcycle' | 'semi';
/**
 * The tires of vehicles that pass, dBA at 15 m (50 ft) in the open: a * log10(mph) + b. FHWA Traffic Noise Model 3.0, table 10, average pavement. For motorcycles the table counts their engines in; two narrow
 * tires alone were taken to be 3 dB below four of a car.
 */
export const PASSING: Record<TyreKind, { a: number; b: number }> = {
  car: { a: 41.740807, b: 1.148546 }, rv: { a: 33.918713, b: 20.591046 }, semi: { a: 35.87985, b: 21.019665 }, motorcycle: { a: 41.740807, b: -1.85 },
};

/** How the vehicles of the traffic sound: their tires and their engine (engineSounds.ts), and `louder`: dB more or less than that engine has. A trailer has no engine. */
export const TRAFFIC_SOUNDS: Record<TrafficModelId, { tires: TyreKind; engine: EngineName | null; louder?: number }> = {
  hatch: { tires: 'car', engine: 'trafficCar' }, sedan2: { tires: 'car', engine: 'trafficCar' }, suv: { tires: 'car', engine: 'trafficCar' }, van: { tires: 'car', engine: 'trafficCar' },
  convertible: { tires: 'car', engine: 'v8' }, 'suv-large': { tires: 'car', engine: 'v8', louder: -3 }, pickup: { tires: 'car', engine: 'v8' }, camper: { tires: 'car', engine: 'mediumDiesel', louder: -6 },
  'rv-c': { tires: 'rv', engine: 'v8', louder: 2 }, 'rv-a': { tires: 'rv', engine: 'v8', louder: 3 }, 'box-truck': { tires: 'rv', engine: 'mediumDiesel' },
  // a cruiser. Whoever puts a sporty motorcycle in its place takes 'inlineFour'
  motorcycle: { tires: 'motorcycle', engine: 'vTwin', louder: 6 },
  'dump-truck': { tires: 'semi', engine: 'truck' }, bus: { tires: 'semi', engine: 'truck', louder: -3 }, semi: { tires: 'semi', engine: 'truck' },
  'trailer-travel': { tires: 'car', engine: null }, 'trailer-semi': { tires: 'semi', engine: null },
};
/**
 * Their tires, after recordings of single cars on empty roads. A car that comes sounds bright, because the road and the tread form a horn that opens to the front; one that goes away sounds dull. These two noises,
 * and the hiss of a wet road, are in NOISES of voices.ts (traffic-coming, traffic-going, traffic-wet). Heavy vehicles sound deeper (`pitch`), and only `bright` as much of the bright sound is in them.
 */
export const TRAFFIC_TIRES = { pitch: { car: 1, rv: 0.8, motorcycle: 0.95, semi: 0.7 }, bright: { car: 1, rv: 0.6, motorcycle: 1, semi: 0.35 } } as const;
export const TRAFFIC = {
  /** Vehicles that are heard at the same time: no more than 16, because each takes about 2.5 percent of a processor core. */ voices: 6,
  /** The same in a browser without an audio thread of our own, where each of them costs several times as much. */ voicesOfLoops: 3,
  /** Not worth a voice when it is so many dB below everything else together. */ below: 15,
  /** dB that a vehicle which is being heard may be weaker than another one, or than `below` says, before it loses its voice. */ keeps: 4,
  /** Nobody is closer than this, m. */ nearest: 2.5,
  /** dB lost for every meter beyond `open` meters: grass, bushes and the edge of the road stand in the way. */ ground: 0.03, open: 40,
  /** dB that the tires are louder in front of a vehicle, and behind it, than beside it; and dB by which the hiss of water is louder than the tires on a wet road. */ horn: [3.5, -2.5] as const, wet: 2,
  /**
   * The wall of air that a tall vehicle pushes along and tears behind it: dBA at 55 mph from `meters` away for each of these kinds, dB less for twice the distance, and dB more for ten times the speed.
   * Chosen, not measured. It is nothing but low notes (traffic-gust in voices.ts), of which a cabin keeps out only `wall` dB.
   */
  gust: { at: { car: 0, motorcycle: 0, rv: 68, semi: 74 }, wall: 18, meters: 3.5, fades: 11, perTen: 55 },
  /**
   * dB of the wall that traffic is spared, so that one notices it in the cabin: more in the cab of the truck, which is louder. Chosen, not measured. Engines are mostly low notes, which get through a wall more
   * easily: they get `boom` dB less.
   */
  inside: { car: 5, truck: 14 }, boom: 7,
};
/** What lies between a source and the ear. */
export const AIR = {
  /** Speed of sound, m/s; and the pitch never leaves these limits. */ sound: 340, pitch: [0.7, 1.45] as const,
  /** It swallows high notes: what is left above `clear` Hz falls by a factor e within so many meters. It never gets duller than `dull` Hz. */ clear: 18000, fades: 120, dull: 1500,
  /** How far to one side a sound may go: 1 would be one ear alone. In the open and in a cabin, which mixes everything. */ side: 0.8, sideInside: 0.6,
};

/**
 * What the driver hears of the own vehicle with the windows shut, dBA at the ear.
 * The engine of the car is a few dB louder at low speeds than in a quiet sedan of today, or one would only hear the road. That of the truck is up to 5 dB softer than in a real cab when it pulls or brakes, and its
 * tires and the wind are a little louder at the 25 to 45 mph of this road, or one would only hear the engine.
 * engine: `idle` at `idleRpm`, `perTen` dB more for ten times the engine speed, and with the pedal on the floor `pull` dB more, plus `pullTop` at the red line. On the move OVER_ROAD counts as well.
 * tires, wind: level at 55 mph, and dB more for ten times the speed.
 * In the open 4x4 that is at the ears of somebody who sits without a roof. Five convertibles had 90 dB there on average at 75 mph (Saint Louis University). The wind is 6 dB softer than that, or one would hear
 * nothing else on the highway, and next to nothing on a trail.
 */
export const INSIDE = {
  car: { engine: { idle: 46, idleRpm: 620, redline: 6800, perTen: 19, pull: 8, pullTop: 4 }, tires: { at55: 61.5, perTen: 34 }, wind: { at55: 56.5, perTen: 58 } },
  /** Twelve cylinders right behind the driver's head, and little to keep them out. */
  supercar: { engine: { idle: 57, idleRpm: 850, redline: 7700, perTen: 24, pull: 7, pullTop: 4 }, tires: { at55: 61.5, perTen: 34 }, wind: { at55: 56.5, perTen: 58 } },
  suv: { engine: { idle: 47, idleRpm: 680, redline: 5900, perTen: 19, pull: 7, pullTop: 3 }, tires: { at55: 63, perTen: 34 }, wind: { at55: 57.5, perTen: 58 } },
  open4x4: { engine: { idle: 52, idleRpm: 700, redline: 6500, perTen: 20, pull: 8, pullTop: 4 }, tires: { at55: 69, perTen: 34 }, wind: { at55: 78, perTen: 40 } },
  truck: { engine: { idle: 60.5, idleRpm: 650, redline: 2100, perTen: 17, pull: 4, pullTop: 2 }, tires: { at55: 69, perTen: 26 }, wind: { at55: 67, perTen: 48 } },
};
/**
 * On a real highway tires and wind drown the engine of a car, and nobody wants to play that. So it is never weaker than so many dB below (or above) the two of them: `rolls` while it only turns along or
 * cruises, `works` with the pedal on the floor or the engine brake on. In the driver's `seat`, and `behind` the vehicle.
 */
export const OVER_ROAD = {
  seat: { car: { rolls: -5, works: 3 }, supercar: { rolls: -1, works: 8 }, suv: { rolls: -4, works: 4 }, open4x4: { rolls: -6, works: 2 }, truck: { rolls: -3, works: 2 } },
  behind: { car: { rolls: -3, works: 2 }, supercar: { rolls: 0, works: 6 }, suv: { rolls: -2, works: 3 }, open4x4: { rolls: 0, works: 4 }, truck: { rolls: -1, works: 4 } },
};
/** Engine brake: dB more than the engine without fuel at the same speed, at the driver's ears, for steps 1, 2 and 3. Outside it is as loud as engineSounds.ts makes it: step 3 like full throttle. */
export const ENGINE_BRAKE = [3, 6, 9] as const;
/**
 * The own engine from outside. Where the engine and the end of the exhaust are, meters in front of the center of mass. A camera that follows the vehicle hears it as somebody would who walks along: beyond
 * `near` meters its distance counts only with this exponent, or a truck with a trailer behind it would have next to no engine. The free camera hears it as far away as it is. Nobody hears it from closer than
 * `nearest`: over the hood it would be all that there is. `louder`: dB that whoever follows the vehicle gets as a present. In reality the tires drown the engine of a modern car from behind, even with the pedal
 * on the floor, and nobody wants to play that. `back`: so many dB the whole vehicle, with its tires, steps back for them at 45 mph and more, none up to 10 mph, or they would never hear the ocean, the wind and the
 * others behind it.
 */
export const OWN = {
  car: { engine: 1.5, exhaust: -2.2, louder: 9, back: 5 }, supercar: { engine: -1.1, exhaust: -2.3, louder: 6, back: 5 }, suv: { engine: 1.5, exhaust: -2.3, louder: 7, back: 5 }, open4x4: { engine: 1.2, exhaust: -2, louder: 6, back: 5 }, truck: { engine: 2.2, exhaust: -0.4, louder: 4, back: 8 }, near: 7.5, follows: 0.2, nearest: 5, /** mph */ moves: [10, 45] as const,
};

/** Surf. `at` 25 m from the breaking waves with 1 m of swell, dBA; `perTen`: for ten times the height; `swell`: height of the waves on an ordinary day, m (times `sea` of conditions.ts). */
export const SURF = { at: 62.4, perTen: 18, swell: 2, near: 25, /** lost in the air, dB per meter */ air: 0.004 };
/** Rain of 6 mm per hour on the roof and the windshield, dBA inside; the same outside, on road and bushes; and dB more for ten times the rain. */
export const RAIN = { inside: 54, truck: 57, outside: 57, perTen: 14 };

/**
 * Short sounds. `level`: the loudest moment at the driver's ear, dBA; `least`: never weaker than so many dB below everything else together, because one has to hear it; `most`: never louder than so many dB
 * above it. `out`: dBA at 7.5 m outside, for the other views (null: not to be heard there).
 */
export const SHOTS = {
  signalOn: { level: 50, least: -3, most: 6, out: null }, signalOff: { level: 47, least: -6, most: 3, out: null },
  carHorn: { level: 82, least: 6, most: 9, out: 100 }, airHorn: { level: 90, least: 6, most: 8, out: 109 },
  lowAir: { level: 68, least: 1, most: 6, out: null }, airBrakes: { level: 71, least: 2, most: 8, out: 80 }, parkingBrake: { level: 72, least: 2, most: 8, out: 84 }, dryer: { level: 64, least: -3, most: 6, out: 82 },
};
