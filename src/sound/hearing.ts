/** Decibels: how loud things are at the ear, and how loud they come out of the loudspeakers. No Web Audio here, so tests can use it. */
import type { CameraMode } from '../cameras/CameraRig';
import { AIR, EAR, ENGINE_BRAKE, INSIDE, OWN, PASSING, STORED, SURF, TRAFFIC, VIEWS, type TyreKind } from '../config/sound';
import { clamp } from '../core/math';
import type { Heard } from './types';

export const gainOf = (dB: number): number => 10 ** (dB / 20);
/** Several sounds together, dB. */
export const together = (levels: Iterable<number>): number => {
  let sum = 0;
  for (const l of levels) sum += 10 ** (l / 10);
  return 10 * Math.log10(Math.max(sum, 1e-3));
};

/**
 * So many dB nobody has to get used to in this view of such a vehicle: they are taken away before the loudness is worked out. Over the hood of a car without a roof it is no louder than in its seat, so what is
 * taken away over any hood is enough there.
 */
export function used(view: keyof typeof VIEWS, vehicle: 'car' | 'open' | 'truck'): number {
  if (view === 'fly' || vehicle === 'car') return VIEWS[view];
  if (vehicle === 'open') return VIEWS[view] + (view === 'seat' ? EAR.open : 0);
  return VIEWS[view] + (view === 'seat' || view === 'hood' ? EAR.truck : EAR.behind);
}
/** What the loudspeakers give, LUFS, when all sounds together are so loud, dBA, of which some are `used`. */
export const heard = (dBA: number, used = 0): number => Math.min(EAR.most, Math.max(EAR.least, EAR.gives + EAR.share * (dBA - used - EAR.at)));

/** The ear gets used to loud and quiet. Everything is raised or lowered by `gain` dB. */
export class Ear {
  /** dB from a level in dBA to one at the loudspeakers, for whoever has got used to it. */
  private usual = heard(EAR.at) - EAR.at;
  /** dB that everything is softer for the moment, because of a crash. */
  private dulled = 0;
  /** The two together: what holds for everything that lasts. */
  get gain(): number {
    return this.usual - this.dulled;
  }
  follow(dBA: number, used: number, dt: number): number {
    const wish = heard(dBA, used) - dBA;
    const seconds = wish < this.usual ? EAR.louder : EAR.quieter;
    this.usual += (wish - this.usual) * (1 - Math.exp(-dt / seconds));
    this.dulled *= Math.exp(-dt / EAR.recovers);
    return this.gain;
  }
  /** Another view, or another place: nobody has to get used to that, or two seconds of it would be far too loud or too quiet. */
  jump(dBA: number, used: number): void {
    this.usual = heard(dBA, used) - dBA;
    this.dulled = 0;
  }
  /** After a heavy blow one hears everything else so many dB softer for a while. That makes the blow louder than loudspeakers can. */
  dull(dB: number): void {
    this.dulled = Math.max(this.dulled, dB);
  }
  /** Gain for a loop that should be heard with so many dBA. */
  loop(dBA: number): number {
    return gainOf(dBA + this.gain - STORED);
  }
  /** The same for something short, which is as loud after a crash as at any time. */
  once(dBA: number): number {
    return gainOf(dBA + this.usual - STORED);
  }
  /** The other way round: how many dBA it has to have to come out of the loudspeakers with so many LUFS. */
  from(lufs: number): number {
    return lufs - this.usual;
  }
}

/** Where something is for the ears: how far, metres; on which side, from -1 on the left to 1 on the right; and how much higher or lower its pitch is because it comes or goes. */
export interface Place { metres: number; side: number; pitch: number }
interface Point { readonly x: number; readonly y: number; readonly z: number }
/**
 * Works that out for something that is `at` this place and `moves` like that (MAP coordinates, m/s), and writes it into `out`. It gets points and not single numbers, because this happens for everybody in every
 * frame, and the browser may make an object of every number.
 */
export function locate(ear: Heard['ear'], at: Point, moves: Point, out: Place): Place {
  const dx = at.x - ear.x;
  const dy = at.y - ear.y;
  const dz = at.z - ear.z;
  const metres = Math.max(Math.sqrt(dx * dx + dy * dy + dz * dz), 0.1);
  const away = (moves.x * dx + moves.y * dy + moves.z * dz) / metres;
  const follows = (ear.vx * dx + ear.vy * dy + ear.vz * dz) / metres;
  out.metres = metres;
  out.side = (dx * ear.rightX + dz * ear.rightZ) / metres;
  out.pitch = clamp((AIR.sound + follows) / (AIR.sound + away), AIR.pitch[0], AIR.pitch[1]);
  return out;
}
/** Whether there are numbers for where somebody is and how he moves. Web Audio takes nothing else, and a voice that hands it something else fails for everybody. */
export const audible = ({ position, velocity }: { position: Point; velocity: Point }): boolean =>
  Number.isFinite(position.x + position.y + position.z + velocity.x + velocity.y + velocity.z);
/** Above this frequency, hertz, hardly anything arrives from so far away, metres. */
export const airLets = (metres: number): number => Math.max(AIR.dull, AIR.clear * Math.exp(-metres / AIR.fades));
/** How far to a side a sound goes that comes from there. */
export const pan = (side: number, enclosed: number): number => side * (AIR.side + (AIR.sideInside - AIR.side) * enclosed);

/** Tyres of a vehicle that passes, dBA in the open. */
export const passingTyres = (kind: TyreKind, mph: number, metres: number): number =>
  PASSING[kind].a * Math.log10(Math.max(mph, 1)) + PASSING[kind].b + 20 * Math.log10(15 / Math.max(metres, TRAFFIC.nearest));
/** dB that are lost on the way over the ground. */
export const overGround = (metres: number): number => TRAFFIC.ground * Math.max(0, metres - TRAFFIC.open);

/**
 * Of many vehicles those that get one of `most` voices: the loudest at the ear. One that has a voice keeps it until another one is clearly louder, or until it is clearly drowned by everything else: or those
 * on the edge would come and go all the time. Fills `out`.
 */
export function choose<T extends { level: number; voice: unknown }>(all: readonly T[], background: number, most: number, out: T[]): T[] {
  const rank = (v: T): number => v.level + (v.voice ? TRAFFIC.keeps : 0);
  out.length = 0;
  for (const v of all) {
    if (rank(v) < background - TRAFFIC.below) continue;
    let at = Math.min(out.length, most);
    while (at > 0 && rank(v) > rank(out[at - 1]!)) at--;
    if (at >= most) continue;
    for (let k = Math.min(out.length, most - 1); k > at; k--) out[k] = out[k - 1]!;
    out[at] = v;
  }
  return out;
}

/** Two sounds together, dB. */
const both = (a: number, b: number): number => 10 * Math.log10(10 ** (a / 10) + 10 ** (b / 10));
/** Two levels, dB, of which `share` of the one and the rest of the other are heard together: half of each is half of its pressure, or a quarter of its power. */
export function blend(inside: number, outside: number, share: number): number {
  if (share >= 1) return inside;
  if (share <= 0) return outside;
  return 10 * Math.log10(share ** 2 * 10 ** (inside / 10) + (1 - share) ** 2 * 10 ** (outside / 10));
}
/** dB that a sound of the own vehicle loses on its way over so many metres, compared with the distance for which engines are measured. */
export function lost(metres: number, view: CameraMode): number {
  const far = Math.max(metres, OWN.nearest) / OWN.near;
  return 20 * Math.log10(far) * (far > 1 && view !== 'fly' ? OWN.follows : 1);
}

/** The own engine at the driver's ears, dBA. `load` and `brake` as in EngineNote of Vehicle.ts. */
export function insideEngine(vehicle: keyof typeof INSIDE, rpm: number, load: number, brake: number): number {
  const { idle, perTen, idleRpm, pull, pullTop, redline } = INSIDE[vehicle].engine;
  const pulls = Math.max(0, load) * (pull + (pullTop * rpm) / redline);
  const step = clamp(brake * ENGINE_BRAKE.length, 0, ENGINE_BRAKE.length);
  const k = Math.min(Math.floor(step), ENGINE_BRAKE.length - 1);
  const below = k ? ENGINE_BRAKE[k - 1]! : 0;
  const brakes = below + (ENGINE_BRAKE[k]! - below) * (step - k);
  return idle + perTen * Math.log10(Math.max(rpm, 100) / idleRpm) + Math.max(pulls, brakes); // while a gear is changed there may be both for a moment
}
/** The own tyres and the wind there, dBA. */
export const insideTyres = (vehicle: keyof typeof INSIDE, mph: number): number => INSIDE[vehicle].tires.at55 + INSIDE[vehicle].tires.perTen * Math.log10(Math.max(mph, 1) / 55);
export const insideWind = (vehicle: keyof typeof INSIDE, mph: number): number => INSIDE[vehicle].wind.at55 + INSIDE[vehicle].wind.perTen * Math.log10(Math.max(mph, 1) / 55);
/** Both of them. */
export const insideRoad = (vehicle: keyof typeof INSIDE, mph: number): number => both(insideTyres(vehicle, mph), insideWind(vehicle, mph));
/** The own tyres on dry asphalt from 7.5 metres, dBA: those of the traffic model. */
export const outsideTyres = (vehicle: keyof typeof INSIDE, mph: number): number => passingTyres(vehicle === 'truck' ? 'semi' : 'car', mph, 7.5);

/** The own engine, which would have this `level`, as loud as it has to be to be noticed over the `road`, dBA. `work` is how hard it pulls or brakes, 0 to 1; less is nothing. */
export const overRoad = (level: number, road: number, { rolls, works }: { rolls: number; works: number }, work: number): number =>
  both(level, road + rolls + (works - rolls) * Math.max(0, work));

/** Surf at a place in the open, dBA: it comes from a line and not from a point, so it falls by 3 dB and not by 6 for twice the way. `sea` is the height of the waves compared with an ordinary day. */
export const surf = (metres: number, sea: number): number =>
  SURF.at + SURF.perTen * Math.log10(SURF.swell * sea) - 10 * Math.log10(Math.max(metres, SURF.near) / SURF.near) - SURF.air * metres;

/** How loud a short sound is, dBA, when everything else together is `total`. */
export const shot = ({ level, least, most }: { level: number; least: number; most: number }, total: number): number => Math.min(total + most, Math.max(total + least, level));
