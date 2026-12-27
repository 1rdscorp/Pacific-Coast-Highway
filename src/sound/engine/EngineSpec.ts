/** What has to be known about an engine to make its sound. The numbers of the engines themselves are in config/engineSounds.ts. */

/** A resonance: hertz, how sharp it is (Q), and how loud. */
export type Tone = readonly [frequency: number, q: number, gain: number];
/** A sound that arrives once more: milliseconds later, and how loud, below 0 upside down. */
export type Echo = readonly [milliseconds: number, gain: number];

/**
 * Loudness is in pascals: 1 is 94 dB. From inside that is what the driver's ears hear, from outside what a microphone hears in the open,
 * 7.5 m (25 ft) away.
 */
export interface EngineSpec {
  /** Where in the 720 degrees of a full cycle the cylinders fire, in the order in which they do. */
  fires: readonly number[];
  /** How strong each of them is compared with the average, and how much longer its way to the exhaust is, milliseconds. Uneven cylinders make an engine sound like one. */
  strength: readonly number[];
  detour: readonly number[];
  idleRpm: number;
  topRpm: number;
  /** Fuel it burns to turn itself, as a share of the most that it can burn. */
  idling: number;
  /** How much one firing differs from the next, 0 to 1: with little fuel and with much. */
  rough: { light: number; heavy: number };
  /** How far its speed wanders by itself at idle, as a share. */
  hunt: number;
  /** The limiter at the top speed: how often in a second it gives the fuel back, and the share of the time that it burns. A diesel has a governor instead, which holds back smoothly. */
  limiter?: { beats: number; burns: number };

  /** What pushes out through the exhaust, and what the pipes and the muffler make of it. */
  exhaust: {
    /** Degrees after firing at which the valve opens; how long a pulse lasts: degrees, but no longer than so many milliseconds. */
    opens: number;
    degrees: number;
    longest: number;
    /** Strength of a pulse while the engine is only pushed along, compared with full power. Below 0 the exhaust is sucked back. */
    coasting: number;
    /** Rushing of the gas, as a share of the pulses. */
    rush: number;
    /** How much of the slow flow is heard besides its changes: close by more than far off. */
    near: number;
    /** The pipe: seconds there and back, share that comes back from its end, and how bright that is, 0 to 1. */
    pipe: readonly [seconds: number, echo: number, brightness: number];
    /** Above this frequency the muffler holds back, and tones that it lets through all the same. */
    muffler: readonly [frequency: number, q: number];
    tones: readonly Tone[];
  };
  /** What it draws in. `closed` is what is heard of it with the throttle shut, as a share: 1 for a diesel, which has none. */
  intake?: { degrees: number; closed: number; rush: number; tones: readonly Tone[] };
  /**
   * What goes from the engine into the body through its mounts: the push of every firing (each cylinder stands elsewhere and gets through
   * with another `strength`; `coasting` is what squeezed air does without fuel), and the shaking of the pistons at two beats per turn.
   */
  mounts: { degrees: number; coasting: number; shake: number; strength: readonly number[] };
  /** What the metal itself sends out: `knock` of the burning fuel (with light, half and full load), `ticks` of valves and injectors, so many per cycle, and `hum` of everything that turns. In real engines the hum hides most of the clatter. */
  block: {
    knock: readonly [light: number, half: number, full: number];
    knockTime: number;
    ticks: number;
    tick: number;
    tickTime: number;
    hum: number;
    tones: readonly Tone[];
  };
  /** Gears and belts: [turns for one turn of the engine, loudness while pulling hard at top speed]. */
  whine?: readonly (readonly [order: number, gain: number])[];
  turbo?: {
    /** Blades that pass in one turn, its highest speed in rpm, seconds that it takes to follow, loudness of whistle and rush at that speed. */
    blades: number;
    topRpm: number;
    lag: number;
    whistle: number;
    rush: number;
  };
  /**
   * The compression brake: which cylinders each step uses, and how strong their bangs are in that step at 2,000 rpm; degrees and most milliseconds of a bang; and how much its valves knock. In a real engine a
   * bang is always the same. Here they grow with the steps, so that one hears which step is on.
   */
  brake?: { steps: readonly (readonly number[])[]; strength: readonly number[]; degrees: number; longest: number; knock: number };

  /** Loudness of the parts for somebody outside, pascals. */
  outside: { exhaust: number; intake: number; block: number; whine: number; echoes: readonly Echo[] };
  /**
   * For the driver; without it the engine is only heard from outside. The cabin lets little through above `edge` (hertz and sharpness), only a share of it, the `leak`, which fades above its own frequency. And
   * it rings at some notes itself. `roar`: notes of the exhaust that get in all the same. An engine that only rolls has next to none of them, so they tell of the pedal and of the engine brake, and they are
   * high enough for the small loudspeakers of a laptop.
   */
  inside?: {
    exhaust: number; intake: number; mounts: number; block: number; whine: number; edge: readonly [number, number]; leak: readonly [share: number, frequency: number];
    tones: readonly Tone[]; roar: readonly Tone[]; echoes: readonly Echo[];
  };
}

/** What the engine is doing right now. */
export interface EngineState {
  rpm: number;
  /** Pull at the crankshaft as a share of the most that it can give at this speed, 0 to 1; or of what it takes to turn it without fuel, 0 to -1. */
  load: number;
  /** How hard the engine brake pulls, 0 to 1, or 0 for none. */
  brake: number;
  /** 1 for the driver's ears, 0 for somebody outside, and in between while the camera moves out. */
  inside: number;
  /** How hard the turbocharger blows, 0 to 1. Below 0 it is worked out from the load. */
  boost: number;
  /** 1 while the limiter holds it at its top speed, otherwise 0. */
  cut: number;
}
