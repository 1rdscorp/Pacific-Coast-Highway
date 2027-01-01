/** The engines of the game, for their sound. What the numbers mean is said in EngineSpec.ts. */
import type { EngineSpec } from '../sound/engine/EngineSpec';

/** Firing angles of an engine whose cylinders follow each other evenly. */
const evenly = (cylinders: number): number[] => Array.from({ length: cylinders }, (_, i) => (720 / cylinders) * i);

/**
 * The sedan: 2.5 litres, four cylinders in line, without a turbocharger. At 45 mph it turns so slowly that its lowest notes, around 40 Hz, are lost on the loudspeakers of a laptop. What one hears of it there
 * lies between 200 and 800 Hz, so exhaust and cabin have more notes in that range than those of a quiet sedan.
 */
export const SEDAN: EngineSpec = {
  fires: evenly(4),
  strength: [1.22, 0.8, 0.93, 1.05],
  detour: [0, 0.9, 0.6, 0.2],
  idleRpm: 620, topRpm: 6800, idling: 0.2,
  rough: { light: 0.14, heavy: 0.05 }, hunt: 0.012,
  limiter: { beats: 13, burns: 0.6 },
  exhaust: {
    opens: 135, degrees: 230, longest: 13, coasting: 0.16, rush: 0.55, near: 0.15,
    pipe: [0.0165, 0.35, 0.35], muffler: [260, 0.8],
    tones: [[92, 3, 0.1], [190, 2.5, 0.2], [280, 2.5, 0.38], [480, 2.5, 0.38], [760, 2.5, 0.22]],
  },
  intake: { degrees: 140, closed: 0.14, rush: 0.5, tones: [[95, 2.2, 0.3], [175, 2, 0.35], [290, 2.4, 0.55], [430, 3, 0.55], [820, 2, 0.25]] },
  mounts: { degrees: 40, coasting: 0.12, shake: 0.08, strength: [1.9, 0.3, 1.1, 0.7] },
  block: { knock: [0.25, 0.35, 0.7], knockTime: 2.5, ticks: 12, tick: 0.12, tickTime: 1.2, hum: 1.2, tones: [[750, 2, 0.5], [1650, 2.5, 0.6], [3100, 2, 0.45], [5400, 1.5, 0.2]] },
  whine: [[2.6, 0.006], [18, 0.006], [31, 0.003]],
  outside: { exhaust: 0.7, intake: 0.4, block: 0.026, whine: 0.5, echoes: [[2.3, 0.35], [5.1, -0.2]] },
  inside: {
    exhaust: 0.12, intake: 0.6, mounts: 0.3, block: 0.06, whine: 0.1, edge: [140, 0.7], leak: [0.3, 900],
    tones: [[82, 3, 0.1], [165, 3, 0.9], [235, 3.5, 1], [380, 3.5, 1.25], [560, 3, 0.85], [820, 3, 0.3]],
    roar: [[260, 2.5, 0.2], [430, 2.5, 0.28], [680, 2.5, 0.2], [1050, 2, 0.06]],
    echoes: [[2.4, -0.23], [3.2, 0.22], [5.5, -0.2], [8.1, -0.18], [11.3, -0.16], [17.5, -0.12]],
  },
};

/**
 * The supercar: 6.1 litres, twelve cylinders in a V, close behind the driver's head, with an intake for every one of them on the roof. They fire so evenly and so often that one hears a tone instead of beats: an
 * octave and a half above that of a four-cylinder engine at the same speed.
 */
export const SUPERCAR: EngineSpec = {
  fires: evenly(12),
  strength: [1.07, 0.95, 1.03, 0.97, 1.05, 0.93, 1.02, 0.98, 1.06, 0.94, 1.01, 0.99],
  detour: [0, 0.5, 0.2, 0.7, 0.1, 0.6, 0.3, 0.8, 0.15, 0.55, 0.25, 0.65],
  idleRpm: 850, topRpm: 7700, idling: 0.16,
  rough: { light: 0.09, heavy: 0.04 }, hunt: 0.01,
  limiter: { beats: 16, burns: 0.6 },
  exhaust: {
    opens: 125, degrees: 245, longest: 9, coasting: 0.18, rush: 0.6, near: 0.3,
    pipe: [0.013, 0.42, 0.4], muffler: [520, 0.85],
    tones: [[150, 2.5, 0.15], [320, 2.5, 0.3], [560, 2.5, 0.4], [980, 2.2, 0.32], [1900, 1.6, 0.14]],
  },
  intake: { degrees: 150, closed: 0.1, rush: 0.7, tones: [[180, 2.2, 0.3], [330, 2.2, 0.5], [610, 2.4, 0.65], [1050, 2.4, 0.45], [2100, 1.8, 0.2]] },
  mounts: { degrees: 60, coasting: 0.12, shake: 0.03, strength: [1.1, 0.9, 1, 1, 1.05, 0.95, 1.1, 0.9, 1, 1, 1.05, 0.95] },
  block: { knock: [0.25, 0.4, 0.7], knockTime: 1.8, ticks: 24, tick: 0.16, tickTime: 1, hum: 1.1, tones: [[900, 2, 0.5], [2000, 2.4, 0.6], [3700, 2, 0.45], [6100, 1.5, 0.2]] },
  whine: [[2.76, 0.01], [21, 0.012], [37, 0.006]],
  outside: { exhaust: 1.6, intake: 0.7, block: 0.04, whine: 0.5, echoes: [[2.0, 0.35], [4.7, -0.2]] },
  inside: {
    exhaust: 0.4, intake: 1.1, mounts: 0.35, block: 0.16, whine: 0.3, edge: [240, 0.7], leak: [0.4, 1500],
    tones: [[105, 3, 0.15], [210, 3, 0.7], [340, 3, 1], [560, 3, 1.1], [860, 3, 0.7], [1300, 2.5, 0.3]],
    roar: [[320, 2.5, 0.3], [560, 2.5, 0.4], [900, 2.5, 0.3], [1500, 2, 0.12]],
    echoes: [[1.9, -0.23], [2.7, 0.22], [4.4, -0.2], [6.5, -0.18], [9.2, -0.16], [13.5, -0.12]],
  },
};

/**
 * The SUV: 4 liters, six cylinders in a V, made for pull at low speed. Three pulses for every turn of the crank. The two banks blow through pipes of different length into one muffler, so every second pulse comes a
 * little late and weaker: that puts a growl an octave below the main note, which tells a V6 from a straight one. It sits behind a long hood and thick mats. Its fan is turned by the engine, and roars with it.
 */
export const SUV_V6: EngineSpec = {
  fires: evenly(6),
  strength: [1.13, 0.88, 1.08, 0.91, 1.1, 0.9],
  detour: [0, 0.7, 0.15, 0.85, 0.1, 0.65],
  idleRpm: 680, topRpm: 6100, idling: 0.19,
  rough: { light: 0.11, heavy: 0.045 }, hunt: 0.009,
  limiter: { beats: 11, burns: 0.6 },
  exhaust: {
    opens: 130, degrees: 240, longest: 13, coasting: 0.17, rush: 0.5, near: 0.2,
    pipe: [0.022, 0.38, 0.32], muffler: [215, 0.8],
    tones: [[74, 3, 0.16], [148, 2.6, 0.3], [235, 2.5, 0.42], [390, 2.5, 0.36], [640, 2.4, 0.16]],
  },
  intake: { degrees: 145, closed: 0.13, rush: 0.5, tones: [[88, 2.2, 0.3], [160, 2, 0.4], [265, 2.3, 0.55], [400, 2.6, 0.45], [740, 2, 0.2]] },
  mounts: { degrees: 50, coasting: 0.13, shake: 0.03, strength: [1.5, 0.7, 1.15, 0.6, 1.3, 0.75] },
  block: { knock: [0.25, 0.35, 0.7], knockTime: 2.8, ticks: 18, tick: 0.1, tickTime: 1.3, hum: 1.3, tones: [[620, 2, 0.5], [1350, 2.4, 0.55], [2700, 2, 0.38], [4800, 1.5, 0.16]] },
  whine: [[9.6, 0.012], [19.2, 0.005], [27, 0.004]],
  outside: { exhaust: 0.85, intake: 0.45, block: 0.03, whine: 1.4, echoes: [[2.6, 0.35], [5.8, -0.2]] },
  inside: {
    exhaust: 0.16, intake: 0.6, mounts: 0.34, block: 0.055, whine: 0.14, edge: [135, 0.75], leak: [0.28, 800],
    tones: [[72, 3, 0.15], [140, 3, 0.8], [215, 3.3, 1.1], [330, 3.4, 1.15], [500, 3, 0.8], [740, 3, 0.3]],
    roar: [[215, 2.5, 0.28], [360, 2.5, 0.34], [570, 2.5, 0.22], [900, 2, 0.06]],
    echoes: [[2.9, -0.23], [3.9, 0.22], [6.4, -0.2], [9.3, -0.18], [12.8, -0.16], [19.4, -0.12]],
  },
};

/**
 * The open 4x4: 3.6 liters, six cylinders in a V as well, but with a short stroke, four valves for each and a light flywheel. It breathes at high speed, and through a short, simple exhaust that rasps. There are
 * no windows around the driver: `inside` is what comes through the firewall and over the dashboard, and he hears mostly what somebody beside the car does (ENCLOSED in sound.ts).
 */
export const OPEN_V6: EngineSpec = {
  fires: evenly(6),
  strength: [1.08, 0.94, 1.03, 0.92, 1.09, 0.94],
  detour: [0, 0.48, 0.12, 0.6, 0.1, 0.4],
  idleRpm: 700, topRpm: 6600, idling: 0.17,
  rough: { light: 0.13, heavy: 0.05 }, hunt: 0.011,
  limiter: { beats: 14, burns: 0.6 },
  exhaust: {
    opens: 128, degrees: 225, longest: 10, coasting: 0.2, rush: 0.75, near: 0.25,
    pipe: [0.0155, 0.42, 0.45], muffler: [360, 0.85],
    tones: [[100, 3, 0.12], [205, 2.6, 0.26], [350, 2.4, 0.42], [590, 2.3, 0.44], [980, 2.1, 0.28], [1650, 1.7, 0.1]],
  },
  intake: { degrees: 150, closed: 0.12, rush: 0.65, tones: [[120, 2.2, 0.25], [230, 2.1, 0.4], [420, 2.4, 0.55], [700, 2.4, 0.45], [1350, 1.9, 0.2]] },
  mounts: { degrees: 50, coasting: 0.12, shake: 0.03, strength: [1.3, 0.8, 1.1, 0.75, 1.2, 0.85] },
  block: { knock: [0.25, 0.4, 0.7], knockTime: 2.2, ticks: 24, tick: 0.17, tickTime: 1.1, hum: 1.15, tones: [[820, 2, 0.5], [1900, 2.4, 0.6], [3500, 2, 0.5], [5900, 1.5, 0.24]] },
  whine: [[3.1, 0.005], [22, 0.009], [34, 0.005]],
  outside: { exhaust: 0.55, intake: 0.3, block: 0.055, whine: 0.5, echoes: [[2.1, 0.35], [4.6, -0.2]] },
  inside: {
    exhaust: 0.2, intake: 0.8, mounts: 0.3, block: 0.2, whine: 0.2, edge: [190, 0.7], leak: [0.45, 1600],
    tones: [[95, 3, 0.1], [185, 3, 0.7], [290, 3.2, 1], [460, 3.2, 1.1], [700, 3, 0.8], [1100, 2.6, 0.35]],
    roar: [[300, 2.5, 0.25], [520, 2.5, 0.32], [840, 2.5, 0.25], [1400, 2, 0.1]],
    echoes: [[1.8, -0.2], [3.1, 0.18], [5.6, -0.14], [8.9, -0.1]],
  },
};

/** The semi truck: 15 litres, six cylinders in line, a turbocharger, injection that knocks, and an engine brake in three steps. */
export const TRUCK: EngineSpec = {
  fires: evenly(6),
  strength: [1.12, 0.9, 1.03, 0.94, 1.08, 0.93],
  detour: [0, 1.4, 0.5, 1.9, 0.3, 1.1],
  idleRpm: 650, topRpm: 2100, idling: 0.18,
  rough: { light: 0.1, heavy: 0.06 }, hunt: 0.004,
  exhaust: {
    opens: 125, degrees: 210, longest: 12, coasting: 0.12, rush: 0.5, near: 0.2,
    pipe: [0.021, 0.4, 0.3], muffler: [220, 0.8],
    tones: [[68, 2.5, 0.3], [190, 3, 0.25], [330, 3, 0.3], [560, 2.5, 0.25], [900, 1.5, 0.1]],
  },
  intake: { degrees: 220, closed: 1, rush: 0.8, tones: [[160, 2, 0.15], [420, 1.5, 0.1]] },
  mounts: { degrees: 100, coasting: 0.28, shake: 0, strength: [1.31, 0.92, 1.15, 0.61, 1.05, 0.96] },
  block: { knock: [0.75, 0.7, 1.1], knockTime: 4, ticks: 18, tick: 0.2, tickTime: 1.5, hum: 0.75, tones: [[230, 1.5, 0.3], [480, 2, 0.45], [950, 2.5, 0.7], [1650, 2.5, 0.8], [2900, 2, 0.22], [4300, 2, 0.07]] },
  whine: [[8.5, 0.008], [25, 0.01], [47, 0.004]],
  turbo: { blades: 7, topRpm: 98000, lag: 0.9, whistle: 0.03, rush: 0.015 },
  brake: { steps: [[0, 4], [0, 4, 2, 5], [0, 1, 2, 3, 4, 5]], strength: [0.26, 0.38, 0.54], degrees: 100, longest: 9, knock: 0.9 },
  outside: { exhaust: 4.5, intake: 1, block: 0.07, whine: 0.5, echoes: [[3.1, 0.35], [7.3, -0.2]] },
  inside: {
    exhaust: 3.8, intake: 1.5, mounts: 2.8, block: 1, whine: 0.1, edge: [105, 0.8], leak: [0.14, 380],
    tones: [[38, 3, 0.2], [62, 3, 0.25], [105, 4, 0.2], [170, 4, 0.15], [300, 3, 0.07]],
    roar: [[250, 2, 2.7], [420, 2.5, 3], [680, 2.5, 2.4], [1100, 2, 0.9]],
    echoes: [[2.9, -0.23], [4.4, -0.22], [6.3, 0.2], [7.9, -0.18], [10.6, -0.16], [17.5, -0.12]],
  },
};

/** A car in traffic, heard only from outside: the same kind of engine as the sedan, with less detail. */
export const TRAFFIC_CAR: EngineSpec = {
  fires: evenly(4), strength: [1.1, 0.9, 0.95, 1.05], detour: [0, 1, 0.7, 0.2],
  idleRpm: 700, topRpm: 6400, idling: 0.14, rough: { light: 0.12, heavy: 0.04 }, hunt: 0.01,
  exhaust: { opens: 135, degrees: 230, longest: 22, coasting: -0.1, rush: 0.5, near: 1, pipe: [0.0185, 0.35, 0.35], muffler: [210, 0.8], tones: [[105, 3, 0.25], [310, 3, 0.12], [900, 1, 0.04]] },
  mounts: { degrees: 150, coasting: 0.07, shake: 0, strength: [1, 1, 1, 1] },
  block: { knock: [0.25, 0.35, 0.7], knockTime: 2.5, ticks: 12, tick: 0.3, tickTime: 1.2, hum: 0.6, tones: [[900, 1.5, 0.6], [2700, 1.2, 0.8]] },
  outside: { exhaust: 1.4, intake: 0, block: 0.1, whine: 0, echoes: [[2.6, 0.35]] },
};

/** A motor home or a big pickup: a gasoline V8 of 7 litres. Its left and right cylinders do not take turns evenly, which makes it burble. */
export const V8: EngineSpec = {
  fires: evenly(8), strength: [1.08, 0.86, 1.1, 0.88, 0.84, 1.12, 0.9, 1.12], detour: [0, 2.6, 0.4, 2.9, 2.4, 0.3, 3, 0.1],
  idleRpm: 620, topRpm: 5000, idling: 0.12, rough: { light: 0.13, heavy: 0.04 }, hunt: 0.008,
  exhaust: { opens: 130, degrees: 235, longest: 24, coasting: -0.08, rush: 0.45, near: 0.6, pipe: [0.026, 0.4, 0.35], muffler: [230, 0.9], tones: [[75, 3, 0.25], [210, 3, 0.22], [480, 2, 0.14], [900, 1.5, 0.05]] },
  mounts: { degrees: 140, coasting: 0.08, shake: 0, strength: [1, 1, 1, 1, 1, 1, 1, 1] },
  block: { knock: [0.25, 0.35, 0.7], knockTime: 2.5, ticks: 16, tick: 0.25, tickTime: 1.2, hum: 0.6, tones: [[650, 1.5, 0.6], [2100, 1.2, 0.8]] },
  outside: { exhaust: 3, intake: 0, block: 0.25, whine: 0, echoes: [[2.9, 0.35]] },
};

/** A delivery truck, a bus or a diesel motor home: six cylinders, 7 litres, a small turbocharger and a hard knock. */
export const MEDIUM_DIESEL: EngineSpec = {
  fires: evenly(6), strength: [1.1, 0.9, 1.04, 0.95, 1.07, 0.94], detour: [0, 1.1, 0.4, 1.5, 0.2, 0.9],
  idleRpm: 700, topRpm: 2800, idling: 0.13, rough: { light: 0.09, heavy: 0.05 }, hunt: 0.004,
  exhaust: { opens: 125, degrees: 210, longest: 26, coasting: 0.1, rush: 0.5, near: 0.4, pipe: [0.019, 0.4, 0.3], muffler: [160, 0.8], tones: [[85, 2.5, 0.3], [240, 3, 0.15], [600, 1.5, 0.07]] },
  mounts: { degrees: 100, coasting: 0.2, shake: 0, strength: [1, 1, 1, 1, 1, 1] },
  block: { knock: [0.95, 0.8, 1.1], knockTime: 3, ticks: 18, tick: 0.2, tickTime: 1.4, hum: 0.7, tones: [[620, 1.5, 0.5], [1300, 2, 0.8], [2600, 1.5, 0.5]] },
  turbo: { blades: 7, topRpm: 130000, lag: 0.6, whistle: 0.02, rush: 0.02 },
  outside: { exhaust: 5.5, intake: 0, block: 0.5, whine: 0.8, echoes: [[2.9, 0.35]] },
};

/** A big cruiser motorcycle: two cylinders in a V of 45 degrees on one crank pin, so it fires after 315 and after 405 degrees. */
export const V_TWIN: EngineSpec = {
  fires: [0, 315], strength: [1.04, 0.96], detour: [0, 0.8],
  idleRpm: 850, topRpm: 5500, idling: 0.16, rough: { light: 0.22, heavy: 0.07 }, hunt: 0.02,
  exhaust: { opens: 130, degrees: 200, longest: 20, coasting: 0.18, rush: 0.8, near: 0.8, pipe: [0.0095, 0.5, 0.45], muffler: [480, 0.8], tones: [[110, 2.5, 0.2], [330, 2.2, 0.4], [720, 1.6, 0.35], [1500, 1, 0.12]] },
  mounts: { degrees: 130, coasting: 0.1, shake: 0, strength: [1, 1] },
  block: { knock: [0.7, 0.8, 1.2], knockTime: 4, ticks: 6, tick: 0.6, tickTime: 2, hum: 0.7, tones: [[950, 1.5, 0.6], [2600, 1.2, 0.8]] },
  outside: { exhaust: 2.4, intake: 0, block: 0.35, whine: 0, echoes: [[1.6, 0.35]] },
};

/** A sporty motorcycle: four small cylinders in line that turn twice as fast as those of a car. */
export const INLINE_FOUR: EngineSpec = {
  fires: evenly(4), strength: [1.05, 0.93, 0.98, 1.04], detour: [0, 0.35, 0.3, 0.1],
  idleRpm: 1200, topRpm: 11500, idling: 0.15, rough: { light: 0.12, heavy: 0.04 }, hunt: 0.02,
  exhaust: { opens: 125, degrees: 240, longest: 14, coasting: 0.12, rush: 0.7, near: 0.7, pipe: [0.0078, 0.5, 0.5], muffler: [420, 0.9], tones: [[190, 2.5, 0.3], [560, 2.5, 0.25], [1250, 1.5, 0.12], [2600, 1, 0.05]] },
  mounts: { degrees: 150, coasting: 0.08, shake: 0, strength: [1, 1, 1, 1] },
  block: { knock: [0.25, 0.35, 0.6], knockTime: 1.5, ticks: 16, tick: 0.3, tickTime: 1, hum: 0.8, tones: [[1500, 1.5, 0.6], [3600, 1.2, 0.8]] },
  whine: [[19, 0.02]],
  outside: { exhaust: 0.75, intake: 0, block: 0.25, whine: 0.5, echoes: [[1.4, 0.35]] },
};

export const ENGINES = { sedan: SEDAN, supercar: SUPERCAR, suv: SUV_V6, open4x4: OPEN_V6, truck: TRUCK, trafficCar: TRAFFIC_CAR, v8: V8, mediumDiesel: MEDIUM_DIESEL, vTwin: V_TWIN, inlineFour: INLINE_FOUR } as const;
export type EngineName = keyof typeof ENGINES;
