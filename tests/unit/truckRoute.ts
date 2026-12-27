/** Auto-drive with the truck over a part of the route, and what its trailer does on the way. */
import * as THREE from 'three';
import { expect } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { CANCELS } from '../../src/config/signals';
import { Truck } from '../../src/vehicles/Truck';
import type { LoadName } from '../../src/vehicles/truckSpec';
import { idle, LANE, MPH, report, Rig, TestSection } from './physicsRig';
import type { Outing } from './physicsRoute';

const VAN = PHYSICS.trailer;
/** The middle between the axles of the trailer, seen from its centre of mass, and half the width there. */
const AXLES = (load: LoadName) => -VAN.wheelbase * (1 - VAN.loads[load].onKingpin);
const HALF = VAN.size.width / 2;

export interface Haul {
  minutes: number; slowestMph: number;
  /** Where it ended up, and whether it stands. */
  s: number; stopped: boolean; upset: boolean;
  /** How far the tractor was from the middle of the lane at most, metres, and where. */
  lateral: number; lateralAt: number;
  /** How far the trailer hung over the centreline and over the edge of the asphalt, metres, and where. */
  across: number; acrossAt: number; beyond: number; beyondAt: number;
  /** Most sideways pull on the trailer, g. */
  pull: number; pullAt: number;
  /** Hottest drum, degrees F, and lowest air pressure, psi. */
  hottest: number; least: number;
  shifts: number;
  /** Furthest that the steering wheel was turned, degrees. */
  turned: number;
  /** Seconds with a wheel of the tractor in more than 1 mm of water, and the most that lifted a drive tyre, 0 to 1. */
  splashes: number; afloat: number;
}

/** Drives from `from` until `to`, or until it stops at the end of the road. */
export async function haul(load: LoadName, way: 1 | -1, from: number, to: number, { conditions, each }: Outing = {}): Promise<Haul> {
  const section = await TestSection.read();
  const { road } = section;
  const start = road.at(from);
  section.stream(start.x, start.z);
  const rig = await Rig.create(section, (physics, ctx) => new Truck(physics, ctx, load, { tractor: new THREE.Group(), trailer: new THREE.Group() }), conditions);
  const truck = rig.car as Truck;
  rig.put(from, LANE * way, way > 0 ? 0 : Math.PI);
  rig.autopilot.direction = way;
  const r: Haul = {
    minutes: 0, slowestMph: Infinity, s: from, stopped: false, upset: false, lateral: 0, lateralAt: 0, across: 0, acrossAt: 0, beyond: 0, beyondAt: 0,
    pull: 0, pullAt: 0, hottest: 0, least: Infinity, shifts: 0, turned: 0, splashes: 0, afloat: 0,
  };
  const input = idle();
  const axles = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  let gear = 0;
  let seconds = 0;
  for (let k = 0; seconds < 3000 && (r.s - to) * way < 0; k++, seconds += 1 / 60) {
    if (conditions && each && k % 60 === 0) each(seconds, conditions);
    rig.autodrive(1 / 60, input);
    if (k % 20 === 0) section.stream(rig.x, rig.z);
    const at = road.locate(rig.x, rig.z, 100);
    if (!at) throw new Error(`Lost the road after ${r.s.toFixed(0)} m`);
    r.s = at.s;
    const lateral = Math.abs(at.d - LANE * way);
    if (lateral > r.lateral) [r.lateral, r.lateralAt] = [lateral, r.s];
    const { rigid } = truck.trailer;
    axles.set(0, 0, AXLES(load)).applyQuaternion(turn.copy(rigid.rotation())).add(rigid.translation());
    const rear = road.locate(rig.physics.toMapX(axles.x), rig.physics.toMapZ(axles.z), 100);
    if (rear) {
      const d = rear.d * way;
      if (HALF - d > r.across) [r.across, r.acrossAt] = [HALF - d, rear.s];
      const beyond = d + HALF - road.value(way > 0 ? 'paved_r' : 'paved_l', rear.s);
      if (beyond > r.beyond) [r.beyond, r.beyondAt] = [beyond, rear.s];
    }
    // at walking pace there is no bend that pulls, only the jerk with which it comes to a stand
    const pull = Math.abs(truck.speed) > 2 ? Math.abs(truck.trailer.chassis.cornering) / PHYSICS.world.gravity : 0;
    if (pull > r.pull) [r.pull, r.pullAt] = [pull, r.s];
    r.hottest = Math.max(r.hottest, truck.dash.truck.drum);
    r.least = Math.min(r.least, truck.brakes.least);
    if (truck.chassis.wheels.some((w) => w.depth > 1)) r.splashes += 1 / 60;
    for (const w of truck.chassis.wheels) if (w.spec.driven) r.afloat = Math.max(r.afloat, w.water.lifted);
    if (seconds > 10) r.turned = Math.max(r.turned, Math.abs(truck.steeringWheel) * (180 / Math.PI));
    if (truck.dash.gear !== gear) { gear = truck.dash.gear; r.shifts++; }
    if (seconds > 60 && r.s > 300 && r.s < road.length - 300) r.slowestMph = Math.min(r.slowestMph, truck.speed / MPH);
    r.upset ||= truck.upset;
    if (r.upset) break;
    if (seconds > 20 && Math.abs(truck.speed) < 0.05) { r.stopped = true; break; }
  }
  r.minutes = seconds / 60;
  report(`${load} truck, ${way > 0 ? 'south' : 'north'} from ${from} to ${r.s.toFixed(0)}: ${r.minutes.toFixed(1)} min, slowest ${r.slowestMph.toFixed(0)} mph, ${r.shifts} gear changes, steering wheel turned by up to ${r.turned.toFixed(0)}°\n`
    + `  tractor off the middle of its lane by ${r.lateral.toFixed(2)} m at s ${r.lateralAt.toFixed(0)}; trailer over the centreline by ${r.across.toFixed(2)} m at s ${r.acrossAt.toFixed(0)}, over the asphalt's edge by ${r.beyond.toFixed(2)} m at s ${r.beyondAt.toFixed(0)}\n`
    + `  most ${r.pull.toFixed(2)} g at s ${r.pullAt.toFixed(0)}, hottest drum ${r.hottest.toFixed(0)} F, least air ${r.least.toFixed(0)} psi`
    + `${r.splashes ? `; in water for ${r.splashes.toFixed(0)} s, a drive tire lifted by up to ${(100 * r.afloat).toFixed(0)}%` : ''}`);
  return r;
}

/** What every part of the route has to be like. */
export function expectGood(r: Haul): void {
  expect(r.upset).toBe(false);
  expect(r.lateral).toBeLessThan(1.2); // it swings out in bends, for its trailer
  expect(r.across, `at s ${r.acrossAt.toFixed(0)}`).toBeLessThan(0.5);
  expect(r.beyond, `at s ${r.beyondAt.toFixed(0)}`).toBeLessThan(0.3);
  expect(r.pull, `at s ${r.pullAt.toFixed(0)}`).toBeLessThan(0.26);
  expect(r.slowestMph).toBeGreaterThan(14);
  expect(r.hottest).toBeLessThan(300);
  expect(r.least).toBeGreaterThan(80);
  expect(r.turned, 'no bend switches a turn signal off').toBeLessThan(CANCELS.truck.arms);
}
