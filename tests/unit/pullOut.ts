/** Auto-drive that begins beside its lane, among real traffic and with the real vehicle, as in Game.simulate(): how long it waits, and what the others have to do for it. */
import * as THREE from 'three';
import { Conditions } from '../../src/conditions/Conditions';
import { WetRoad } from '../../src/conditions/Wetness';
import type { WeatherName } from '../../src/config/conditions';
import type { TrafficLevel } from '../../src/config/traffic';
import { Standstill } from '../../src/game/Standstill';
import type { Driver } from '../../src/traffic/Driver';
import type { Highway } from '../../src/traffic/Highway';
import { Traffic } from '../../src/traffic/Traffic';
import { createSedan } from '../../src/vehicles/Sedan';
import { Truck } from '../../src/vehicles/Truck';
import { TurnSignals } from '../../src/vehicles/TurnSignals';
import { drivers } from './freeDrive';
import { idle, report, Rig, type TestSection } from './physicsRig';
import { Meeting } from './steadyTraffic';

export interface Start {
  vehicle: 'car' | 'empty' | 'full';
  /** Where it stands, metres along the route and to the right of the centreline, and which way it wants to go; `turn`: how far it is turned to the right of that, radians. */
  s: number; d: number; way: 1 | -1; turn?: number;
  level: TrafficLevel; seed: number; weather?: WeatherName;
  /** Seconds that it has stood there before auto-drive begins. */
  stood?: number;
}

export interface Joined {
  /** Seconds until it set off, and until it was in its lane. Infinity if it never did. */
  setsOff: number; inLane: number;
  /** What the player was told meanwhile, and which turn signal was on while it waited, on the way, and two seconds after that. */
  told: Set<string>; waiting: Set<string>; going: Set<string>; after: Set<string>;
  /** Auto-drive has given up, or the player heard that the road is blocked. */
  stops: boolean;
  blows: string[]; wrecks: number;
  /** The hardest braking of somebody who had to brake for it, m/s^2, and how many sounded the horn. */
  braked: number; horns: number;
}

/** Whoever this driver brakes for is the player, or lets him in, or brakes for somebody who does. */
function because(c: Driver, highway: Highway): boolean {
  for (let one: Driver | null = c, k = 0; one && k < 8; k++) {
    const { leader }: Driver = one;
    if (one.lets || highway.things.some(({ own, south, north }) => own && (leader === south || leader === north))) return true;
    one = leader && 'task' in leader ? (leader as Driver) : null;
  }
  return false;
}

/** Until it has been in its lane for 8 seconds, but no longer than `most` seconds. */
export async function pullOut(section: TestSection, { vehicle, s, d, way, turn = 0, level, seed, weather = 'clear', stood = 6 }: Start, most = 90): Promise<Joined> {
  const { road } = section;
  const place = road.at(s);
  section.stream(place.x, place.z);
  const conditions = new Conditions(weather, 12);
  const rig = await Rig.create(section, vehicle === 'car' ? createSedan : (physics, ctx) => new Truck(physics, ctx, vehicle, { tractor: new THREE.Group(), trailer: new THREE.Group() }), conditions);
  rig.put(s, d, (way > 0 ? 0 : Math.PI) + turn);
  const traffic = new Traffic(road, seed, rig.ctx.ground);
  traffic.level = level;
  const movers = drivers(rig, traffic, conditions);
  const meeting = new Meeting(rig, movers, new WetRoad(conditions, road));
  movers.look!(0);
  traffic.begin(s, way);
  rig.autopilot.others = traffic;
  const [signals, standstill] = [new TurnSignals(), new Standstill()];
  const { highway } = traffic as unknown as { highway: Highway };
  const r: Joined = { setsOff: Infinity, inLane: Infinity, told: new Set(), waiting: new Set(), going: new Set(), after: new Set(), stops: false, blows: [], wrecks: 0, braked: 0, horns: 0 };
  const input = idle();
  const horns = new Set<number>();
  for (let t = -stood, k = 0; t < most && t < r.inLane + 8; t += 1 / 60, k++) {
    if (k === Math.round(stood * 60)) rig.autopilot.begin(way);
    rig.plan(1 / 60, input);
    const { autopilot, car } = rig;
    if (t < 0) Object.assign(input, { throttle: 0, brake: 0, steer: 0, handbrake: true });
    else {
      const { waits, signal } = autopilot;
      if (waits) {
        standstill.begin();
        r.told.add(waits);
      } else standstill.update(1 / 60, car.speed, autopilot.ahead, true);
      r.stops ||= standstill.givesUp || standstill.blocked;
      if (r.setsOff === Infinity && car.speed > 0.5) r.setsOff = t;
      if (r.inLane === Infinity && r.setsOff < t && signal === 'off') r.inLane = t;
      signals.hold(signal);
    }
    signals.update(1 / 60, car);
    if (t >= 0) (t < r.setsOff ? r.waiting : t < r.inLane ? r.going : r.after).add(car.outside.signal);
    meeting.frame(input);
    if (t < 0) continue;
    for (const v of traffic.vehicles) {
      if (v.held === 'physics') r.wrecks++;
      if (v.pulledBy || !because(v as Driver, highway)) continue;
      r.braked = Math.max(r.braked, -(v as Driver).accel);
      if (v.horn) horns.add(v.id);
    }
  }
  r.horns = horns.size;
  r.blows = meeting.blows.map(({ what, closing }) => `${what}, ${closing.toFixed(1)} m/s`);
  report(`${vehicle} at s ${s}, ${d} m from the centerline, ${way > 0 ? 'south' : 'north'}, ${level}: set off after ${r.setsOff.toFixed(1)} s, in its lane after ${r.inLane.toFixed(1)} s; others braked ${r.braked.toFixed(1)} m/s^2; `
    + `${r.horns} horns; told ${[...r.told].join(' ') || 'nothing'}${r.blows.length ? `; HIT ${r.blows.join(', ')}` : ''}`);
  return r;
}
