/** What the game modes know about the drive, and what the game shows of them. Nothing here touches the page or the picture, so all of it can be tested without a browser. */
import type { RoadPath } from '../map/RoadPath';
import type { Difficulty } from '../map/types';
import type { Crashes } from '../physics/Crashes';
import type { VehicleId } from '../vehicles/catalog';
import type { Vehicle } from '../vehicles/Vehicle';

export type ModeId = 'free' | 'offroad' | 'delivery' | 'school';
/** Those in which there is something to do. */
export type TaskMode = Exclude<ModeId, 'free'>;

/** A place for one vehicle, marked with cones. `s` and `d` are the middle of it: metres along the route, and to the right of the centreline as seen along the route. */
export interface BaySpec {
  s: number; d: number;
  /** Length and width, metres, and how far its long side is turned to the right from the direction of the route, radians. */
  length: number; width: number; turn?: number;
  /** Sides on which cones stand in a row, so many metres apart. At all four corners there is one in any case. */
  rows?: readonly ('left' | 'right' | 'front' | 'back')[];
  gap?: number;
}

/** Where a drive begins. `d` as above; without it in the lane. With the id of a smaller road in `byway` all of it counts along that one. The vehicle faces along the road, or the middle of it at `toward`, metres along it. */
export interface StartSpec { s: number; direction: 1 | -1; d?: number; byway?: string; toward?: number }

export interface JobSpec {
  id: string;
  title: string;
  /** From where to where, in a few words. */
  route: string;
  vehicle: VehicleId;
  start: StartSpec;
  /** The name of the place, as on the sign, and where to stop there. */
  to: string;
  bay: BaySpec;
}

/** One thing to do in a lesson. */
export type StepSpec =
  /** Drive on to the place `to`, metres along the route: within these speeds, mph, or as fast as every bend allows, or slowly enough for the brakes. */
  | { do: 'drive'; to: number; says: string; pace?: readonly [least: number, most: number]; bends?: boolean; cool?: boolean }
  /** Come to a stop in a bay. `shunts`: so many changes between forward and reverse are free. `par`: seconds that it may take. */
  | { do: 'park'; bay: BaySpec; says: string; shunts?: number; par?: number };

export interface LessonSpec {
  id: string;
  title: string;
  blurb: string;
  vehicle: VehicleId;
  start: StartSpec;
  steps: readonly StepSpec[];
  /** What to do, and what counts, for the plate beside the list. They may name {actions}. */
  brief: readonly string[];
  counts: readonly string[];
  /** What to try next time, for whoever has not got all the points. */
  tip: string;
}

/** A trail with a clock. Its id is that of the smaller road, which has its name, its length and how difficult it is; all places are metres along that road. */
export interface TrailSpec {
  id: string;
  /** What it is like, in a few words, and what gets one through. That may name {actions}. */
  blurb: string;
  advice: string;
  /** Where the vehicle is put down: beside the trail, with room to let air out of the tires. `d` is metres to its right. */
  stop: { s: number; d: number };
  /** Where the clock starts, the checkpoints with their names, and where it stops. */
  from: number;
  checkpoints: readonly { s: number; name: string }[];
  to: number;
}

/** What a map offers besides driving around: its course.json. docs/MODES.md explains it. */
export interface Course { jobs: readonly JobSpec[]; lessons: readonly LessonSpec[]; trails?: readonly TrailSpec[] }

/** A corner or a side of the vehicle, on the map. */
export interface Spot { x: number; z: number }

/** One frame of the drive. */
export interface Moment {
  dt: number;
  /** Where the vehicle is on the road of the session, and which way it faces. */
  s: number; d: number; direction: 1 | -1;
  /** m/s, negative in reverse. */
  speed: number;
  limitMph: number;
  vehicle: Pick<Vehicle, 'upset' | 'dash' | 'steel'>;
  /** The outlines of all its bodies, a trailer too. */
  outlines: readonly (readonly Spot[])[];
  /** The way it faces on the map, one metre long. */
  facing: Spot;
  crashes: Pick<Crashes, 'blows' | 'scraping'> | null;
  /** How many cones and signs it has knocked over since the last frame. */
  cones: number;
  signs: number;
}

/** What the display shows while a job or a lesson goes on. */
export interface Live {
  /** On the green sign: what comes next, and how far away it is, metres. */
  next: string;
  metres: number | null;
  /** Seconds that are left, below 0 when it is late. Null without a clock. */
  left: number | null;
  score: number;
  /** What to do now. It may name {actions}. */
  hint: string | null;
  /** The speed that counts here instead of the one on the signs, mph. */
  mph?: number | undefined;
  /** On a trail only the time counts, and no points. */
  trail?: TrailLive;
}

/** On a trail: how difficult it is, whether the clock runs, which checkpoint comes next and how many there are, the time so far, and the best one with this vehicle, seconds. */
export interface TrailLive { difficulty: Difficulty; runs: boolean; at: number; of: number; seconds: number; best: number | null }

export interface Line { what: string; says: string; lost: number }

export interface Result {
  mode: TaskMode;
  id: string;
  title: string;
  /** The word at the top. */
  headline: string;
  passed: boolean;
  score: number;
  /** 0 to 3. Null on a trail. */
  stars: number | null;
  lines: Line[];
  seconds: number;
  /** The best of the earlier times, or null, and whether this one is better. */
  before: number | null;
  best: boolean;
  tip: string | null;
  /** The one that comes after it in the list. */
  next: { id: string; title: string } | null;
  /** He was on his way somewhere, and wants to drive on. */
  joined?: boolean;
}

/** What a session needs to know about the world. */
export interface Setting { road: RoadPath }

/** A job or a lesson that goes on. */
export interface Session {
  readonly mode: TaskMode;
  readonly id: string;
  readonly title: string;
  readonly vehicle: VehicleId;
  readonly start: StartSpec;
  /** The road on which everything counts. */
  readonly road: RoadPath;
  /** All cones of it, on the map. */
  readonly cones: readonly Spot[];
  /** Where to go now, metres along that road, for the map. */
  readonly goal: number;
  /** The player has come to it by himself in Free Drive, and has not chosen it in the menu. It never stands in his way then, and when `left` is set he has gone somewhere else. */
  readonly joined?: boolean;
  readonly left?: boolean;
  /** Once per frame. */
  update(moment: Moment): void;
  /** The player has asked to be put back on the road. Tells where to, or null for the nearest place in the lane. */
  putBack(): StartSpec | null;
  /** Something to tell the player, once. */
  readonly news: string[];
  readonly live: Live;
  /** Set when it is over. */
  readonly over: { passed: boolean; headline: string; score: number; lines: Line[]; seconds: number; tip: string | null } | null;
}
