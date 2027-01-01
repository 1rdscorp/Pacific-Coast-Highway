/**
 * The sounds around the driver: tires, wind, sea, rain, horns, air, animals. How loud things are in real life stands in sound.ts; here is what they are made of, and when they are heard.
 * If nothing else is said, levels are dBA at the ear or dB, times are seconds, lengths meters, and pitches hertz. Where there is `inside` and `outside`, the first is for the driver's ears and the
 * second for somebody who stands in the open, 7.5 meters away.
 */
import type { NoiseOptions, Spectrum } from '../sound/noise';

/**
 * Noises that the browser makes itself: how strong each octave from 63 Hz to 8 kHz is, compared with the others. Tires and wind in the cabin follow measurements of 23 cars by the National Bureau of
 * Standards, and all others recordings whose spectra were measured. A file in public/sounds with one of these names is played instead.
 */
export const NOISES = {
  'tires-inside': { spectrum: [9, 6, 3, -3, -7, -13, -20, -28], channels: 2, seed: 11 },
  'tires-outside': { spectrum: [-9, -5, -1, -2, -0.5, -7, -18, -24], channels: 2, seconds: 2.7, seed: 12 },
  'tires-wet': { spectrum: [-16, -15, -14, -9, -3, -4, -8, -14], channels: 2, seconds: 2.7, seed: 13 },
  'wind-inside': { spectrum: [6, 3, 0, -3.5, -5.5, -8, -13, -20], channels: 2, seed: 14 },
  'wind-open': { spectrum: [10, 8, 6, 3, 0, -2.5, -8, -16], channels: 2, seed: 22 },
  'wind-outside': { spectrum: [-4, -4, -7, -11, -15, -20, -27, -35], channels: 2, seed: 15 },
  'sea-roar': { spectrum: [-4, -3, -4, -7, -9, -12, -18, -26], channels: 2, seed: 16 },
  'rain-outside': { spectrum: [-28, -24, -19, -13, -8, -6, -5, -8], channels: 2, seconds: 2.7, seed: 17 },
  'traffic-coming': { spectrum: [-19, -13, -5, -3.5, 0, -5, -19, -25], seconds: 2.7, seed: 18 },
  'traffic-going': { spectrum: [-9, -4, 0, -1, -1.5, -9, -20, -24], seconds: 2.7, seed: 19 },
  'traffic-wet': { spectrum: [-20, -17, -13, -8, -1, 0, -6, -16], seconds: 2.7, seed: 20 },
  'tire-hiss': { spectrum: [-45, -44, -42, -38, -31, -20, -8, 0], seconds: 2.7, seed: 23 },
  'traffic-gust': { spectrum: [0, -5, -11, -17, -24, -32, -42, -52], low: 25, seconds: 2.7, seed: 21 },
} as const satisfies Record<string, NoiseOptions & { spectrum: Spectrum }>;

/** Tires. How they get louder with the speed is said by INSIDE and PASSING in sound.ts. */
export const TIRES = {
  /**
   * The blocks of the tread hum: so many of them for each meter, dB by which that stands out, and how narrow it is. Those of a truck are large, and sing. All-terrain tires have fewer and larger ones than those of
   * a car, and the knobs of the open 4x4 howl. `louder`: dB more on asphalt than the tires of a car, for somebody outside.
   */
  tread: {
    car: { perMeter: 33, stands: 5, narrow: 2.5, louder: 0 }, supercar: { perMeter: 33, stands: 5, narrow: 2.5, louder: 0 }, suv: { perMeter: 24, stands: 7, narrow: 2.6, louder: 1 },
    open4x4: { perMeter: 19, stands: 10, narrow: 2.8, louder: 3 }, truck: { perMeter: 15, stands: 8, narrow: 3, louder: 0 },
  },
  /** Truck tires sound deeper: their noise is played at this rate. */
  truckRate: 0.8,
  /** No road is the same everywhere: meters from one patch to the next, and dB by which they differ at most. */
  patches: { meters: 45, change: 1.8 },
  /** Shares of the recording from inside a car and of the noise, dB of the whole. */
  recorded: -4,
  made: -2.2,
  /** dB more than on asphalt at 55 mph. On loose ground little is left above `top` hertz. */
  ground: {
    asphalt: { loose: false, inside: 0, outside: 0 },
    concrete: { loose: false, inside: 2, outside: 1.5 },
    packed: { loose: true, inside: 4, outside: 3, top: 5000 },
    gravel: { loose: true, inside: 9, outside: 8, top: 9000 },
    dirt: { loose: true, inside: 6, outside: 4, top: 3000 },
    grass: { loose: true, inside: 5, outside: 1, top: 1400 },
    sand: { loose: true, inside: 3, outside: 0, top: 1800 },
    rock: { loose: true, inside: 9, outside: 7, top: 6000 },
    water: { loose: true, inside: 10, outside: 10, top: 2500 },
  },
  /** On loose ground they get louder more slowly than on a road: dB for ten times the speed. */
  loosePerTen: 22,
  /** A wet road adds a hiss: dB compared with the dry tires. Water that stands on it makes that louder: `perTen` dB for ten times as much as `water` millimeters. */
  wet: { inside: 0, outside: 1.8, water: 0.5, perTen: 9 },
  /**
   * On a dry road rubber that slides squeals: from a slide of `from` m/s on, and with all its voice at `all` m/s. `inside`, `open` for a driver without a roof, and `outside` are for all tires at `at` m/s, with
   * `perTen` dB more for ten times that. When the slide reaches these shares of the speed (`locked`) the squeal turns into a skid. `pitch`: at little slide and at much; `truck`: that of a truck compared with it.
   */
  squeal: { from: 0.7, all: 2.2, at: 3, perTen: 8, inside: 71, open: 80, outside: 89, locked: [0.45, 0.8], pitch: [0.86, 1.1], truck: 0.7 },
  /**
   * Dents under the yellow lines wake up whoever drifts across: dB more than the tires, in the car, in the cab of the truck, whose long trailer often runs over them in bends, and outside. A tire hums where one
   * sees the dents: `rumble.wide` in src/world/road/roadLook.ts is for both.
   */
  rumble: { inside: { car: 11, truck: 5.5 }, outside: 9 },
} as const;

/**
 * Joints of a bridge, at its `ends` and between two `slabs` of concrete: one axle of a car at 55 mph. `perTen`: dB more for ten times the speed. Those of a truck carry more on harder springs: so many dB more,
 * and their thumps are deeper (`rate`).
 * `knock`: the recordings are nearly nothing but bass, of which the loudspeakers of a laptop play little. So there is a knock with it, so many dB compared with the bass: what the air in a tire and the body
 * of the vehicle give when they are struck, `tones`: [hertz, strength, seconds until a third is left].
 */
export const JOINTS = {
  every: 6.4, ends: { inside: 69, outside: 78 }, slabs: { inside: 59, outside: 70 }, perTen: 20, truck: { inside: 8, outside: 6, rate: 0.78 },
  knock: -6, seconds: 0.2, tones: [[228, 1, 0.036], [317, 0.8, 0.03], [452, 0.7, 0.022], [655, 0.45, 0.016], [940, 0.22, 0.01]],
} as const;
/** Off the road something thumps every so many meters. `inside` is for 30 mph; `outside`: dB more there; `perTen`: dB more for ten times the speed. */
export const ROUGH = { meters: [2, 7], inside: { grass: 63, dirt: 62, rock: 67, gravel: 54, sand: 50, water: 0, asphalt: 0, concrete: 0, packed: 50 }, outside: 4, perTen: 24 } as const;

export const WIND = {
  /** The wind of the weather is measured high above the ground. So much of it arrives down at the road, and gusts change that by up to this share of it, about once in so many seconds. */
  share: 0.5,
  gusts: 0.6,
  seconds: 2.2,
  /** At the windows: dB more than INSIDE in sound.ts says, so that one can tell it from the tires, and dB by which it swells and falls. */
  louder: { car: 5, supercar: 5, suv: 5, open4x4: 0, truck: 1 },
  flutter: { closed: 2.5, open: 4 },
  /** Behind the vehicle: dB compared with its tires. In real life the wind in one's ears would drown everything there. */
  behind: 0,
  /** In grass and brush, with a wind of 5 m/s, and dB more for ten times that. */
  open: { at5: 43, perTen: 45 },
  /** Around a camera that flies at 20 m/s, dB more for ten times that, and at most. */
  flying: { at20: 58, perTen: 40, most: 66 },
  /**
   * It howls at edges and mirrors, above all at the cab of the truck: dB compared with the wind at the windows at 55 mph, and in the `open` with that in the brush. `perTen`: dB more for ten times the
   * speed. A gust makes it louder by `gusts` dB, and higher by up to the share `pitch`.
   */
  howl: { truck: -11, car: -20, supercar: -20, suv: -17, open4x4: -24, open: -9, perTen: 35, gusts: 7, pitch: 0.2 },
} as const;

/** The sea. How loud waves are is said by SURF in sound.ts. */
export const SEA = {
  /** The shore is looked for in so many directions (at most 180), so many meters far (at most 5,000), whenever the ears have moved so many meters or after so many seconds. */
  rays: 24,
  reach: 1300,
  again: { meters: 5, seconds: 0.5 },
  /** A shore that turns its back on the swell has this share of the power. */
  sheltered: 0.2,
  /** Roar, long swell and waves on rocks, dB compared with the whole. Those on rocks come in at `from` meters from the water, and are all there at `all` meters. */
  roar: -5,
  swell: -4,
  rocks: { level: -2, from: 160, all: 40 },
  /** Single waves that hit hard, within so many meters, every so many seconds, dB louder than the rest. */
  hits: { within: 90, every: [7, 16], louder: 5 },
  /**
   * On the move the vehicle would drown the sea, in life as in the game. Because it is what people come for it gets louder from `from` mph on until `to`, which is less for the truck, because it climbs these
   * hills at 25 to 30: by so many dB in the driver's seat of the `car`, in that of the `truck`, whose cab is louder, and `outside`. The free camera hears it as it is.
   */
  lifted: { from: 10, to: { car: 45, truck: 30 }, car: 6, truck: 15, outside: 13 },
  /** The edge of the land hides the breakers from the road, and high notes with them: share that is left of the highest pitch. */
  edge: 0.75,
} as const;

/**
 * In a real car with its windows shut there is next to nothing of the sea, the birds and the wind in the brush, and people come to this road for them. So one window is open a crack: what comes in there
 * is so many dB quieter than outside, and duller, by so many dB above that pitch.
 */
export const CRACK = { loss: -10, shelf: [1200, -7] } as const;

/** Rain. At 55 mph a vehicle runs into so many times as many drops as fall on it. `drops`: single drops on the road, dB compared with the whole. Under a bridge it stops within `under` seconds. */
export const RAINING = { faster: { car: 2, truck: 5 }, drops: -7, under: 0.15 } as const;

/** Wipers: the knock with which they turn round, the rubber on its way, dB more on dry glass, and dB that are different outside. */
export const WIPING = { turns: 55, sweeps: 47, dry: 6, outside: -6 } as const;

/** The rumble strip at `speed` m/s: a dent for every so many meters, how many of them until it begins again, and what each makes: [hertz, strength, seconds until a third is left]. */
export const STRIP = { every: 128 / 420, speed: 10, dents: 24, tones: [[62, 1, 0.03], [118, 0.7, 0.018], [240, 0.35, 0.01], [520, 0.14, 0.006]] } as const;

/** The buzzer that warns of low air: strokes per second, and how its case rings, likewise. */
export const BUZZER = { strokes: 208, seconds: 1, cases: [[1150, 1, 0.0022], [2350, 0.7, 0.0015], [420, 0.5, 0.004]] } as const;

/** A guardrail that has been hit: its notes, likewise, and the seconds in which they come up. There is no free recording of one, and nobody has published the numbers: these are a guess. */
export const RAIL = {
  seconds: 2.2, rises: 0.004,
  tones: [[168, 0.8, 0.55], [262, 1, 0.5], [391, 0.8, 0.42], [547, 0.6, 0.34], [764, 0.45, 0.26], [1130, 0.25, 0.16], [1690, 0.12, 0.09]],
} as const;

/** A field cricket, measured on a recording: its pitch and what the octave above has of it, its pulses [after so many seconds, seconds long, strength], and the seconds from one chirp to the next. */
export const CRICKET = { hertz: 3940, overtone: 0.06, pulses: [[0, 0.01, 0.35], [0.034, 0.029, 0.8], [0.097, 0.031, 1], [0.164, 0.034, 0.95]], chirps: 9, apart: [0.42, 0.78] } as const;

/** The ear needs a moment to get used to something loud. Until then no horn, no blow and no burst of air comes out of the loudspeakers louder than this, LUFS. */
export const LOUDEST = -9;

/** Horns, each with one or two notes, hertz. For cars UN Regulation 28 names pairs such as 420 with 350, 400 with 500 or 335 with 400. */
export const HORNS = {
  /** Of the player's vehicles. */
  own: { car: [405, 508], supercar: [405, 508], suv: [335, 400], open4x4: [350, 420], truck: [245, 298] },
  /** Of the traffic: each vehicle has one of these. */
  car: [[420, 350], [400, 500], [335, 400], [440, 370], [410, 520], [350, 440]],
  large: [[300, 350], [370, 415], [320, 390]],
  truck: [[245, 298], [220, 277], [262, 330], [233, 294]],
  motorcycle: [[430], [465], [495]],
  /** 7.5 meters away. */
  loud: { car: 98, large: 101, truck: 107, motorcycle: 95 },
  /**
   * The two kinds: `partials` is how loud the note and its overtones are, dB, after recordings. `come` and `go`: seconds until two thirds of it are there or gone. `bends`: share by which the note is
   * too low as long as the air is still coming, and when it goes.
   */
  electric: { partials: [-4, -8, -9, -8, -9, -13, -15, -17, -20, -20, -26, -28], come: 0.007, go: 0.016, bends: 0.02 },
  air: { partials: [-4, -1, -3, -4, -5, -9, -13, -13, -11, -15, -15, -17, -20, -20, -16, -18], come: 0.022, go: 0.04, bends: 0.07 },
  /** In the cabin the own horn has little above this pitch. */
  cabin: 1200,
  /**
   * So many others are heard at once. The walls of a cabin take `walls` dB off a horn (SHELL in sound.ts, at its notes). It is a warning, so it is spared `spared` dB of that; and at the ear it never stands
   * more than `over` dB above everything else.
   */
  voices: 3,
  walls: 30,
  spared: 6,
  over: 10,
  /** The hills throw the sound back: after so many seconds, so many dB less, with little left above so many hertz. */
  echoes: [[0.31, -15, 1300], [0.74, -21, 800]],
} as const;

/** What hands and gears do: [inside, outside]. */
export const LEVERS = { car: [56, 38], truck: [67, 52], handbrake: [54, 36], gear: [75, 64], jaws: [76, 86], knob: [63, 40], switches: [50, 30] } as const;
/**
 * From outside one would not hear the clicks of the turn signals, but a player who follows the vehicle wants to know that they are on: dB less than inside. The free camera hears them up to so many meters from
 * the vehicle.
 */
export const SIGNALS = { outside: -5, near: 25 } as const;

/**
 * The foot brake blows out for `hold` seconds and then `fades`: a weak puff, a strong one. The weak one is up to `range` dB quieter, and below the share `gentle` of a full stop it only hisses. The dryer cracks and
 * then hisses: seconds in which that fades, and dB compared with the crack.
 */
export const AIR_BRAKES = { hold: [0.03, 0.12], fades: [0.04, 0.2], range: 10, gentle: 0.35, dryer: { fades: 0.55, hiss: -9 } } as const;

export const CRASHES = {
  /** The energy that bends the metal, joules, decides which recordings are heard: up to the first number light ones, up to the second harder ones, then those of a crash. */
  steps: [3000, 45000],
  /** Softer ones are not heard at all, joules: whatever lies on its side beside the road rocks a little for a while. */
  faint: 100,
  /** In real life, for the driver with 1,000 joules, dB more for ten times as much, at least and at most; and dB more outside. */
  at1000: 74, perTen: 11, least: 56, most: 104, outside: 8,
  /**
   * What comes out of the loudspeakers for whoever sits in the vehicle that is hit, or follows it, LUFS: with 1,000 joules, which is a car that runs into something at 2.5 mph, and dB more for ten times as
   * much. Between the noise of a drive and the loudest that ears can take (LOUDEST) lie only about 13 dB, so a bump at 5 mph has to stay soft, or a crash at 40 would be no louder. `over`: at least so many
   * dB above everything else, with 1,000 joules and with `heavy` ones, which are a crash at 40 mph.
   */
  played: { at1000: -21, perTen: 5, over: [-1, 8], heavy: 250000 },
  /** After a heavy one everything else is softer for a moment, dB: so it seems louder than loudspeakers can be. */
  dulls: 9,
  /** Blows that follow each other within so many seconds are one crash: the next ones are so many dB softer, unless one has so many times the energy. */
  again: { seconds: 0.35, softer: 8, harder: 4 },
  /** A steel rail rings on: dB compared with the blow. */
  rail: -7,
  /** Blows of others at their distance: never further than this above everything else at the ear, dB, and not heard when they are this far below it. */
  others: { most: 11, least: -12 },
  /** A sign that breaks off and a plastic post that lies down, hit at 45 mph and more; dB less at walking pace; dB more outside; and the seconds until the sign comes down on the ground. */
  roadside: { sign: 72, post: 66, range: 14, outside: 12, falls: [0.5, 0.9] },
  /**
   * Bodywork that slides along something. `at`: in real life, dBA, pressed against it with 2,000 newtons, at 5 m/s; dB more for ten times the force and the speed; and dB more outside. Even a light touch of a
   * guardrail is very loud then. So whoever sits in the vehicle or follows it hears it by what else is heard: at least `least` dB above all of that, and at most as far as `most` says, the first number for
   * scraping that would have `weak[0]` dBA in real life, the second one for `weak[1]`. The blow comes first: it takes `comes` seconds until all of the scraping is there, and as long until it could begin anew.
   */
  scrape: { at: 68, perForce: 9, perSpeed: 14, outside: 8, least: 2, most: [2.5, 7], weak: [62, 92], comes: 0.4 },
} as const;

/** Animals, all of them rare. `level`: in the open where they are near; `every`: seconds from one call to the next. In the rain they keep quiet. */
export const ANIMALS = {
  /** By day, up to so many meters from the shore. */
  gulls: { level: 55, every: [14, 50], shore: 450 },
  /** By day, from so many meters inland on. */
  sparrows: { level: 47, every: [25, 80], inland: 25 },
  seaLions: { level: 47, every: [90, 240], shore: 320 },
  /** Several at once, each [how high it sings, on which side it sits]. They begin at so many lux of light on the ground, and at the second number all are there; likewise for the meters inland. */
  crickets: { level: 55, voices: [[0.985, -0.7], [1.035, 0.5], [0.94, 0.1]], dark: [40, 3], inland: [5, 40] },
} as const;
