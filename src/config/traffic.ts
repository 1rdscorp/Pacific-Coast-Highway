/**
 * Traffic: how much of it there is, what it is made of, and how people drive. Weights, engines and brakes of the vehicles stand in physics.ts with all other physics numbers, their sizes in
 * trafficModels.ts. The numbers come from traffic counts of the State of California on this road and from studies of how people drive; docs/notes/traffic.md says which.
 *
 * Meters, seconds, meters per second and so on, unless something else is said.
 */
import type { TrafficModelId } from './trafficModels';

export type TrafficLevel = 'none' | 'light' | 'normal' | 'busy' | 'full';

/**
 * Vehicles per hour in each direction at noon, and the most that drive around the player at the same time, trailers and those who stand in pullouts too: no more than 100, for which the picture has room, and
 * each of them takes computing time. `parked`: the share of the pullouts in which somebody stands, and `guests` how many at most.
 */
export const LEVELS: Record<TrafficLevel, { perHour: number; most: number; parked: number; guests: number }> = {
  none: { perHour: 0, most: 0, parked: 0, guests: 0 },
  light: { perHour: 70, most: 8, parked: 0.05, guests: 1 },
  // an average day on this road, and its busiest hour in the busiest month. More than that was never counted
  normal: { perHour: 200, most: 22, parked: 0.15, guests: 1 },
  busy: { perHour: 380, most: 36, parked: 0.3, guests: 3 },
  full: { perHour: 600, most: 44, parked: 0.5, guests: 5 },
};

/**
 * What comes along: so many of 1,000 vehicles by day. If they do not add up to 1,000, each gets its share of the sum. What is not named, or has a 0, does not come. Trucks and motorhomes are a little more
 * than in reality, or one would hardly meet them. Only what is shorter than 7 m uses the side roads: with nothing like that in the list nobody comes out of them.
 */
export const MIX: Partial<Record<TrafficModelId, number>> = {
  hatch: 110, sedan2: 120, convertible: 40, suv: 240, 'suv-large': 105, pickup: 112, van: 60, camper: 58, 'rv-c': 34, 'rv-a': 9, motorcycle: 58, 'box-truck': 28, 'dump-truck': 9, bus: 10, semi: 7,
};
/** So many of them at night (9 pm to 5 am) and in the rain, compared with that. What is not named stays as it is. */
export const MIX_AT_NIGHT: Partial<Record<TrafficModelId, number>> = { motorcycle: 0.2, convertible: 0.3, 'rv-c': 0.2, 'rv-a': 0.2, bus: 0.2, 'dump-truck': 0 };
export const MIX_IN_RAIN: Partial<Record<TrafficModelId, number>> = { motorcycle: 0.1, convertible: 0 };
/** The share of the pickups that pull a trailer. */
export const PULLS_TRAILER = 0.12;

export type Driving = 'car' | 'suv' | 'pickup' | 'van' | 'camper' | 'rvC' | 'rvA' | 'motorcycle' | 'boxTruck' | 'dumpTruck' | 'bus' | 'semi';

/** A number and how far people are spread around it. */
export type Spread = readonly [mean: number, spread: number];

/** How somebody drives such a vehicle. */
export interface Manner {
  /** What the driver likes when speeding up and when slowing down. */
  accel: number;
  brake: number;
  /** Time gap to the one in front, and the gap when both stand. */
  gap: number;
  stands: number;
  /** Speed on a straight as a share of the limit; and in bends as a share of what the average driver of a car does there. */
  straight: Spread;
  bends: Spread;
  /** How far the body leans to the outside of a bend, and dips when braking: degrees for every g. A motorcycle leans to the inside by itself. */
  leans: number;
  dips: number;
}

export const MANNERS: Record<Driving, Manner> = {
  car: { accel: 1.5, brake: 1.8, gap: 1.4, stands: 2.2, straight: [0.97, 0.08], bends: [1, 0.08], leans: 4.5, dips: 3 },
  suv: { accel: 1.4, brake: 1.8, gap: 1.5, stands: 2.3, straight: [0.96, 0.08], bends: [0.98, 0.08], leans: 6, dips: 3.5 },
  pickup: { accel: 1.4, brake: 1.8, gap: 1.5, stands: 2.5, straight: [0.98, 0.08], bends: [0.98, 0.09], leans: 5.5, dips: 3.5 },
  van: { accel: 1.3, brake: 1.7, gap: 1.6, stands: 2.4, straight: [0.93, 0.07], bends: [0.95, 0.07], leans: 6, dips: 3.5 },
  camper: { accel: 1.1, brake: 1.5, gap: 1.8, stands: 2.8, straight: [0.88, 0.07], bends: [0.9, 0.06], leans: 7, dips: 3.5 },
  rvC: { accel: 0.95, brake: 1.4, gap: 2.1, stands: 3.2, straight: [0.83, 0.06], bends: [0.86, 0.05], leans: 8, dips: 3.5 },
  rvA: { accel: 0.8, brake: 1.3, gap: 2.3, stands: 3.5, straight: [0.8, 0.05], bends: [0.82, 0.05], leans: 7, dips: 3 },
  motorcycle: { accel: 2.2, brake: 2.2, gap: 1.5, stands: 2.5, straight: [1.02, 0.09], bends: [1.1, 0.1], leans: 0, dips: 5 },
  boxTruck: { accel: 0.9, brake: 1.5, gap: 2, stands: 3, straight: [0.9, 0.05], bends: [0.92, 0.05], leans: 7, dips: 3 },
  dumpTruck: { accel: 0.7, brake: 1.3, gap: 2.4, stands: 3.5, straight: [0.88, 0.05], bends: [0.88, 0.04], leans: 6, dips: 2 },
  bus: { accel: 0.8, brake: 1.3, gap: 2.2, stands: 3.5, straight: [0.86, 0.05], bends: [0.86, 0.04], leans: 6, dips: 2 },
  semi: { accel: 0.6, brake: 1.2, gap: 2.6, stands: 4, straight: [0.85, 0.05], bends: [0.8, 0.04], leans: 5, dips: 2 },
};

/**
 * For the sound of the engine: its speed when idling, between which speeds one changes gears when driving calmly, and revolutions a minute for every m/s in each gear. `pause`: seconds without pull while
 * the gear changes.
 */
export interface Gears { idle: number; down: number; up: number; ratios: readonly number[]; pause: number }
const CAR_GEARS: Gears = { idle: 700, down: 1250, up: 2100, ratios: [420, 245, 165, 124, 98, 80, 66], pause: 0.2 };
const DIESEL_GEARS: Gears = { idle: 700, down: 1200, up: 2000, ratios: [330, 200, 132, 92, 68, 54], pause: 0.35 };
export const GEARS: Record<Driving, Gears> = {
  car: CAR_GEARS,
  suv: CAR_GEARS,
  pickup: { idle: 620, down: 1150, up: 1900, ratios: [380, 225, 150, 112, 88, 72, 60], pause: 0.25 },
  van: CAR_GEARS,
  camper: DIESEL_GEARS,
  rvC: { idle: 620, down: 1300, up: 2400, ratios: [400, 240, 160, 115, 86, 70], pause: 0.3 },
  rvA: { idle: 620, down: 1300, up: 2400, ratios: [400, 240, 160, 115, 86, 70], pause: 0.35 },
  motorcycle: { idle: 850, down: 2000, up: 3200, ratios: [330, 235, 180, 146, 122, 106], pause: 0.15 },
  boxTruck: DIESEL_GEARS,
  dumpTruck: { idle: 650, down: 1150, up: 1750, ratios: [560, 400, 290, 210, 152, 110, 80, 60], pause: 0.9 },
  bus: { idle: 650, down: 1100, up: 1800, ratios: [320, 195, 130, 92, 68, 54], pause: 0.5 },
  semi: { idle: 650, down: 1150, up: 1650, ratios: [715, 530, 392, 290, 215, 159, 118, 87, 65, 48], pause: 0.9 },
};

export const TRAFFIC = {
  /** Share of the noon traffic at every full hour of the day, from midnight on. The game uses max(least, share ^ soften), or the nights would be empty. */
  hours: [0.14, 0.1, 0.07, 0.04, 0.04, 0.09, 0.2, 0.38, 0.58, 0.79, 0.92, 0.99, 1, 0.97, 0.95, 0.94, 0.9, 0.84, 0.75, 0.64, 0.53, 0.42, 0.3, 0.19],
  least: 0.2,
  soften: 0.7,
  /** The share that goes south at these hours of the day, and in between something in between. */
  south: [[0, 0.5], [5, 0.5], [8, 0.6], [13, 0.6], [15, 0.4], [20, 0.4], [23, 0.5], [24, 0.5]] as const,
  /**
   * It is only there around the player: on so many meters of road each way it `lives`, and up to `seen` from the camera it is shown, at night up to `atNight`, because lamps are seen from afar. Where the view
   * is open, nobody appears or vanishes nearer than `open`, and `never` nearer than that, also behind a hill.
   */
  reach: { lives: 2600, seen: 1200, atNight: 1500, open: 900, never: 250 },
  /**
   * How they come along, one behind the other. A vehicle has another one close behind it with a chance of `least` and more on a busy road (one more for every `perHour` vehicles an hour), up to `most`; no more than
   * `longest` in a row. Motorcycles have so many friends with them, with these shares, who ride `beside` meters left and right of the middle of the lane and `close` seconds behind each other.
   * Between two such groups there are at least `apart` seconds.
   */
  platoons: { least: 0.12, perHour: 1100, most: 0.55, longest: 6, friends: [[0, 50], [1, 32], [2, 18]] as const, beside: 0.5, close: [0.9, 1.3] as const, apart: 4.5 },
  /** With a trailer behind a pickup, compared with driving it alone. */
  pulling: { accel: 0.7, brake: 0.85, speed: 0.9, gap: 1.3 },
  /** How people differ: brisk or calm in everything they do, by this share; the time gap that they like, and the closest that anybody drives compared with others in such a vehicle; the gap when both stand. */
  people: {
    spread: 0.12, gap: 0.15, closest: 0.8, stands: [0.85, 1.25] as const,
    /** In fog people drive as if they saw farther than they do: so many times. */
    sees: [1, 1.4] as const,
    /** The share of vehicles with daytime running lamps, that of drivers who use high beams on an empty road, and the most seconds until somebody notices that it is getting dark. */
    dayLamps: 0.5, highBeams: 0.3, lampsAfter: 25,
    /** The share of those who flash their high beams at somebody who comes toward them with high beams on, how far away he is then, meters, and how many times, with the shares of those numbers. */
    complains: { share: 0.6, at: [60, 140] as const, flashes: [[1, 45], [2, 40], [3, 15]] as const },
  },
  /** Drivers think ten times a second. */
  think: 0.1,
  /** How strongly the car-following rule trusts that the one in front will not suddenly stop, 0 to 1. */
  cool: 0.99,
  /** They look so many seconds ahead for bends, and slow down for them with so much. */
  bends: { ahead: 1.2, braking: 1.1 },
  /** Seconds until somebody reacts; never more than `ofGap` of the time gap that they keep. */
  reaction: { mean: 0.75, spread: 0.15, least: 0.4, ofGap: 0.6 },
  /** How fast the braking and the pull change: m/s^3 when speeding up, slowing down, braking in earnest and in a fright. */
  jerk: { up: 1.6, down: 2.2, firm: 6, fright: 14 },
  /** When the one in front brakes harder than `from`, one reckons that it will stop, and brakes for that place `more` times as hard as it takes. */
  brakeLamps: { from: 1.2, more: 1.2 },
  /** Whoever could not stop in time in spite of everything stops better than tires can, up to this much: so that nobody hits the player without a mistake of the player. */
  guardian: 12,
  /** On a wet road everybody drives at this share of the speed, and brakes with no more than this share of what the tires can hold there (`surfaces.asphalt.wet` in physics.ts). */
  wet: { speed: 0.88, brakes: 0.8 },
  /** At night everybody is slower by so many m/s: 0.9 is 2 mph. */
  night: 0.9,
  /** Nobody drives like a machine. Speed and gap wander by these shares within so many seconds, and the place in the lane by `side` meters; everybody has a favorite place, and cuts bends a little. */
  sway: { speed: 0.025, speedSeconds: 25, gap: 0.05, gapSeconds: 20, side: 0.16, sideSeconds: 6, habit: 0.13, cut: [0.15, 0.5] as const, hand: 0.9 },
  /** Turn signals: flashes a minute, and how early they begin, in seconds and at least in meters. */
  signal: { perMinute: [78, 96] as const, before: 4.5, atLeast: 45 },
  /** The gap in seconds that somebody waits for before pulling out onto the road, with the turn signal on for at least `signals` seconds. Long vehicles need a gap that is `long` seconds longer. */
  merge: { gap: 6.5, spread: 1, least: 4.5, long: 2, signals: 2 },
  /**
   * The player waits beside the road with the turn signal on: `after` so many seconds those let him in who can stop for it with no more than `brakes`, m/s^2. They stand so far `behind` his vehicle. Those who come
   * from the front, if he has to get across their lane, leave him so many meters `ahead` of it, and so many of its `lengths` on top. When he has not set off after `patience` seconds they drive on, and nobody does
   * that again for as long as it `rests`.
   */
  letsIn: { after: 15, brakes: 1.8, behind: 6, ahead: 16, lengths: 1.6, patience: 20, rests: 60 },
  /**
   * Slow drivers with a queue behind them pull over at the next pullout and let it pass, as the law wants from five vehicles on: this share of them, with so many behind. The player counts like `player` others:
   * nobody else wants to pass so much.
   */
  yields: { share: 0.45, behind: [3, 5] as const, player: 3 },
  /** So many of 1 stop at a pullout that they come to, to look at the view, by day and compared with that at night; for so many seconds, and this share of them gets out. */
  visits: { share: 0.015, atNight: 0.3, seconds: [50, 300] as const, getsOut: 0.7 },
  /**
   * After a bump that is more than a brush, but no crash: they switch the hazard lights on, drive no faster than `speed`, and stop at the next pullout with room for them, for so many `seconds`. Whoever has
   * found none after `looks` seconds drives on as before.
   */
  bumped: { speed: 12, looks: 75, seconds: [40, 120] as const },
  /**
   * Side roads: `turnsOff` of 1 turn off at each one that they come to, and when the player comes near one, somebody comes out with a chance of `comesOut`, after waiting at the line for at least `waits`
   * seconds. Speeds round the `corner` and `along` such a road. Whoever `crosses` the other lane needs so many free seconds there, while rolling and from a standstill,
   * and so many more when it is the `player` who comes: he shall not have to brake for it, not even with the truck.
   */
  sideRoads: { turnsOff: 0.03, comesOut: 0.35, waits: 1.5, corner: 4.2, along: 6, crosses: { rolling: 4.5, standing: 6, player: 3 } },
  /**
   * Something stands in the lane: they switch the hazard lights on when they are nearer than `sees`, stop so far behind it, wait so many seconds, sound the horn after the share `hoots` of that, and drive around
   * it at `speed` when the other lane is free. The next ones follow after `next` seconds. When `queue` wait, nobody new comes from behind.
   * Whoever has waited for the first number of seconds under `desperate` does with a view of so many meters, and goes when those who come have at least `lets` seconds left to brake for him; and so on.
   */
  blocked: { swing: { car: 5.5, long: 10, motorcycle: 2 }, patience: [6, 20] as const, hoots: 0.6, next: 2.5, desperate: [[30, 60], [75, 40]] as const, lets: 5.5, speed: 6, queue: 6, sees: 90 },
  /**
   * The horn: `long` seconds, with `flashes` seconds of high beams, for somebody who comes `towards` them faster than that in their lane and will be there within `near` seconds; also for somebody slower, like the player who
   * rolls back without seeing them, when they stand and he will be there within the seconds under `creeps`; `short` for whoever makes them brake harder than `fright`, m/s^2, while they are `moving`; and the same for something that stands in the way, not more often than every `again` seconds. Between two times it `rests`.
   */
  horns: { long: 1.6, flashes: 2, towards: 3, near: 5, creeps: 3, short: [0.25, 0.7] as const, fright: 5, moving: 4, again: 14, rests: 1.5 },
};
