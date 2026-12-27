/** Auto-drive among real traffic over a part of the route, as in the game: nobody may touch anybody. */
import * as THREE from 'three';
import { expect } from 'vitest';
import { Conditions } from '../../src/conditions/Conditions';
import { WetRoad } from '../../src/conditions/Wetness';
import type { WeatherName } from '../../src/config/conditions';
import type { TrafficLevel } from '../../src/config/traffic';
import { Around } from '../../src/game/surroundings';
import { Traffic } from '../../src/traffic/Traffic';
import { createSedan } from '../../src/vehicles/Sedan';
import { Truck } from '../../src/vehicles/Truck';
import { idle, LANE, MPH, report, Rig, TestSection } from './physicsRig';
import { Meeting, type Movers } from './steadyTraffic';

/** Whoever has stood behind others for so long in all does not arrive any more, seconds. */
const PATIENCE = 400;

export interface Outing { vehicle: 'car' | 'empty' | 'full'; way: 1 | -1; from: number; to: number; level: TrafficLevel; weather?: WeatherName; hour?: number; seed?: number; watch?: Watching }
/** Called once before the drive, and then in every frame. */
export type Watching = (traffic: Traffic, rig: Rig, seconds: number) => void;

export interface Outcome {
  minutes: number;
  /** Where it ended up. */
  s: number;
  /** What the player has touched, and how many of the traffic have been thrown off their path. */
  blows: string[]; wrecks: string[];
  /** The smallest gap to the one ahead at more than 10 mph, as a time, seconds; and the smallest of all, metres. */
  tight: number; closest: number;
  /** Seconds behind somebody within 4 s, seconds of standing in a queue, and how many drivers were met in all. */
  behind: number; stood: number; met: number;
  /** The hardest braking, averaged over a tenth of a second, m/s^2. */
  braked: number;
  /** Everybody was somewhere all the time. */
  sane: boolean;
}

/** Real drivers around the player of a test, who are told of the world as in the game. */
export function drivers(rig: Rig, traffic: Traffic, conditions: Conditions): Movers {
  const [around, camera] = [new Around(), new THREE.Object3D()];
  return {
    vehicles: traffic.vehicles, things: traffic.things, aim: (...a) => traffic.aim(...a), lose: (v) => traffic.lose(v), resume: (...a) => traffic.resume(...a), remove: (v) => traffic.remove(v),
    unseen: (at) => traffic.unseen(at),
    tick: (dt) => traffic.tick(dt), present: (alpha) => traffic.present(alpha),
    look: (dt) => {
      camera.position.copy(rig.car.object.position).y += 2;
      traffic.look(dt, around.look(rig.road, rig.origin, conditions, rig.car, camera));
    },
  };
}

export async function freeDrive({ vehicle, way, from, to, level, weather = 'clear', hour = 12, seed = 1, watch }: Outing): Promise<Outcome> {
  const section = await TestSection.read();
  const { road } = section;
  const start = road.at(from);
  section.stream(start.x, start.z);
  const conditions = new Conditions(weather, hour);
  const rig = await Rig.create(section, vehicle === 'car' ? createSedan : (physics, ctx) => new Truck(physics, ctx, vehicle, { tractor: new THREE.Group(), trailer: new THREE.Group() }), conditions);
  rig.put(from, LANE * way, way > 0 ? 0 : Math.PI);
  const traffic = new Traffic(road, seed, rig.ctx.ground);
  traffic.level = level;
  const movers = drivers(rig, traffic, conditions);
  const meeting = new Meeting(rig, movers, new WetRoad(conditions, road));
  movers.look!(0);
  traffic.begin(from, way);
  rig.autopilot.begin(way);
  rig.autopilot.others = traffic;
  watch?.(traffic, rig, 0);

  const r: Outcome = { minutes: 0, s: from, blows: [], wrecks: [], tight: Infinity, closest: Infinity, behind: 0, stood: 0, met: 0, braked: 0, sane: true };
  const input = idle();
  const met = new Set<number>();
  const speeds: number[] = [];
  let seconds = 0;
  for (let k = 0; seconds < 3600 && (r.s - to) * way < 0; k++, seconds += 1 / 60) {
    rig.plan(1 / 60, input);
    meeting.frame(input);
    if (k % 20 === 0) section.stream(rig.x, rig.z);
    r.s = road.nearest(rig.x, rig.z).s;
    watch?.(traffic, rig, seconds);
    const { ahead } = rig.autopilot;
    const { speed } = rig.car;
    if (ahead) {
      r.closest = Math.min(r.closest, ahead.gap);
      if (speed > 10 * MPH && ahead.speed > 0) r.tight = Math.min(r.tight, ahead.gap / speed);
      if (ahead.gap < speed * 4) r.behind += 1 / 60;
      if (speed < 0.1) r.stood += 1 / 60;
    }
    speeds.push(speed);
    if (speeds.length > 6) r.braked = Math.max(r.braked, (speeds.shift()! - speed) * 10);
    for (const v of traffic.vehicles) {
      met.add(v.id);
      if (v.held === 'physics') {
        const at = road.nearest(v.position.x, v.position.z);
        const { task, y, claims, accel } = v as unknown as Record<string, number>;
        const mine = rig.car.bodies.map(({ rigid }) => { const p = rigid.translation(); return road.nearest(rig.origin.toMapX(p.x), rig.origin.toMapZ(p.z)); });
        r.wrecks.push(`${v.model} at s ${at.s.toFixed(1)}, ${at.d.toFixed(1)} m from the centerline, ${(v.speed / MPH).toFixed(0)} mph, way ${v.way}, busy with ${task}, at ${y?.toFixed(1)}, going to ${claims?.toFixed(1)}, ${accel?.toFixed(1)} m/s^2;`
          + ` the player at ${mine.map(({ s, d }) => `s ${s.toFixed(1)} d ${d.toFixed(2)}`).join(' and ')}, ${(speed / MPH).toFixed(0)} mph`);
      }
      r.sane &&= Number.isFinite(v.position.x + v.position.y + v.position.z + v.quaternion.w + v.speed);
    }
    if (meeting.blows.length || r.wrecks.length || r.stood > PATIENCE) break;
  }
  r.met = met.size;
  r.minutes = seconds / 60;
  r.blows = meeting.blows.map((b) => `${b.what} at s ${r.s.toFixed(0)}, ${(b.closing / MPH).toFixed(0)} mph`);
  report(`${vehicle}, ${level} traffic${weather === 'clear' ? '' : ` in ${weather}`}, ${way > 0 ? 'south' : 'north'} from ${from} to ${r.s.toFixed(0)}: ${r.minutes.toFixed(1)} min, met ${r.met}; ${r.behind.toFixed(0)} s behind somebody, `
    + `${r.stood.toFixed(0)} s in a queue, closest ${r.closest.toFixed(1)} m, ${r.tight.toFixed(1)} s, braked ${r.braked.toFixed(1)} m/s^2${r.blows.length || r.wrecks.length ? `; HIT ${r.blows.join(', ')}; WRECKS ${r.wrecks.join(', ')}` : ''}`);
  return r;
}

/** Nobody was touched, and the drive was calm. */
export function expectNoTouch(r: Outcome, { to, vehicle }: Outing): void {
  expect(r.blows).toEqual([]);
  expect(r.wrecks).toEqual([]);
  expect(r.sane).toBe(true);
  expect(Math.abs(r.s - to)).toBeLessThan(60);
  expect(r.met).toBeGreaterThan(20);
  expect(r.closest).toBeGreaterThan(1);
  expect(r.tight).toBeGreaterThan(vehicle === 'car' ? 0.9 : 1.2);
  expect(r.braked).toBeLessThan(6.5);
}
