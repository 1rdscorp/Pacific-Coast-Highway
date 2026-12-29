/** Drives the real vehicles through jobs and lessons in Node, by what a driver sees: along a line beside the centreline, forward into a bay, and backward with a trailer. */
import * as THREE from 'three';
import type { Conditions } from '../../src/conditions/Conditions';
import { PHYSICS } from '../../src/config/physics';
import { clamp } from '../../src/core/math';
import type { DriveInput } from '../../src/input/Input';
import { Bay } from '../../src/modes/Bay';
import { outlinesOf } from '../../src/modes/outline';
import type { BaySpec, Moment, Session, Spot } from '../../src/modes/types';
import { Crashes } from '../../src/physics/Crashes';
import type { VehicleId } from '../../src/vehicles/catalog';
import { createSedan } from '../../src/vehicles/Sedan';
import { Truck } from '../../src/vehicles/Truck';
import { idle, LANE, Rig, TestSection } from './physicsRig';

const FRAME = 1 / 60;
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/** So close to a cone the bodywork touches it, metres. */
const CONE = 0.1;

export class Chauffeur {
  readonly input: DriveInput = idle();
  readonly crashes: Crashes;
  seconds = 0;
  private fallen = new Set<Spot>();
  private drift = 0;
  /** Everything that the session has told. */
  readonly told: string[] = [];

  private constructor(readonly rig: Rig, readonly session: Session | null) {
    this.crashes = new Crashes(rig.physics);
    rig.onTick = null;
  }

  static async in(vehicle: VehicleId, session: (rig: Rig) => Session | null, conditions?: Conditions): Promise<Chauffeur> {
    const rig = await Rig.create(await TestSection.read(), vehicle === 'car' ? createSedan
      : (physics, ctx) => new Truck(physics, ctx, vehicle === 'truck-full' ? 'full' : 'empty', { tractor: new THREE.Group(), trailer: new THREE.Group() }), conditions);
    const c = new Chauffeur(rig, session(rig));
    const { car, physics } = rig;
    const [tick, after] = [car.tick.bind(car), car.afterStep.bind(car)];
    car.tick = (dt, input) => { tick(dt, input); c.crashes.beforeStep(car); };
    car.afterStep = () => { after(); c.crashes.afterStep(car, physics.dt); };
    if (c.session) c.put(c.session.start);
    for (let t = 0; t < 1; t += FRAME) c.frame(); // nobody has his foot on a pedal before he looks around
    return c;
  }

  put({ s, direction, d }: { s: number; direction: 1 | -1; d?: number }): void {
    const at = this.rig.road.at(s);
    map(this.rig, at.x, at.z);
    this.rig.put(s, d ?? LANE * direction, direction > 0 ? 0 : Math.PI);
    this.crashes.jump();
  }

  get outlines(): Spot[][] {
    return outlinesOf(this.rig.car.bodies, this.rig.origin);
  }

  get facing(): Spot {
    const { heading } = this.rig;
    return { x: Math.sin(heading), z: -Math.cos(heading) };
  }

  where(): { s: number; d: number; direction: 1 | -1 } {
    const { rig } = this;
    const at = rig.road.nearest(rig.x, rig.z);
    return { s: at.s, d: at.d, direction: Math.cos(rig.heading - rig.road.at(at.s).heading) >= 0 ? 1 : -1 };
  }

  /** One frame, with the pedals and the wheel as they are. */
  frame(): void {
    const { rig, input, session, crashes } = this;
    if (Math.round(this.seconds / FRAME) % 30 === 0) map(rig, rig.x, rig.z);
    rig.frame(FRAME, input);
    this.seconds += FRAME;
    const outlines = this.outlines;
    let cones = 0;
    for (const cone of session?.cones ?? []) {
      if (this.fallen.has(cone) || !outlines.some((o) => covers(o, cone))) continue;
      this.fallen.add(cone);
      cones++;
    }
    const w = this.where();
    const moment: Moment = {
      dt: FRAME, ...w, speed: rig.car.speed, limitMph: rig.road.nearestValue('limit', w.s), vehicle: rig.car, outlines, facing: this.facing, crashes, cones, signs: 0,
    };
    session?.update(moment);
    if (session) this.told.push(...session.news.splice(0));
    crashes.clear();
  }

  /** The pedals for this speed, m/s. Below 0 is backward. */
  private pedals(speed: number, firm = this.rig.car.dash.truck ? 0.14 : 0.25): void {
    const { input, rig: { car } } = this;
    const v = car.speed;
    Object.assign(input, { throttle: 0, brake: 0, handbrake: false, pedals: speed > 5 ? 'real' : 'keys', reverse: 'brake', retarder: undefined });
    const back = speed < 0;
    if (back !== (car.dash.selector === 'R') && Math.abs(v) < 0.4) { // stop first, then the other pedal: as keys do it
      if (back) input.brake = 0.6;
      else input.throttle = 0.3;
      return;
    }
    const [now, want] = back ? [-v, -speed] : [v, speed];
    const push = clamp((want - now) * (car.dash.truck ? 0.45 : 0.3) + (want > 0 ? 0.08 : 0), 0, back ? 0.5 : 1);
    const hold = clamp((now - want) * firm - 0.02, 0, 1);
    if (back) [input.brake, input.throttle] = [push, hold];
    else [input.throttle, input.brake] = [push, hold];
  }

  /** The steering wheel for a path of this curvature, 1 / metres, positive to the right. */
  private turn(curvature: number): void {
    const { rig, input } = this;
    const { handling, speed } = rig.car;
    const { s, direction } = this.where();
    const banking = PHYSICS.world.gravity * rig.road.value(direction > 0 ? 'slope_r' : 'slope_l', s);
    input.steering = 'auto';
    input.steer = clamp(handling.steerFor(curvature, curvature * speed * speed + (speed > 5 ? banking : 0)), -1, 1);
  }

  /** Forward along a line: `d` metres beside the centreline at every place, at this speed, m/s, until `until` says so. */
  along(d: (s: number) => number, speed: (s: number) => number, until: (s: number) => boolean, most = 1800): void {
    const { rig } = this;
    for (const end = this.seconds + most; this.seconds < end && !this.session?.over;) {
      const { s, direction } = this.where();
      if (until(s)) return;
      const { d: at } = this.where();
      const v = Math.abs(rig.car.speed);
      const reach = Math.max(rig.car.dash.truck ? 11 : 7, v * 0.8);
      // the bend that comes, and back to the line: as far beside it as he is, and turned away from it
      const coming = rig.road.at(clamp(s + direction * v * 0.35, 0, rig.road.length)).curvature * direction;
      const drifts = Math.atan((d(s + direction * 2) - d(s)) / 2);
      const off = (at - d(s)) * direction;
      const turned = wrap(rig.heading - rig.road.at(s).heading - (direction < 0 ? Math.PI : 0)) - drifts;
      this.drift = clamp(this.drift + off * FRAME * 0.0012, -0.006, 0.006); // what a loaded truck runs wide
      this.turn(clamp(coming - off / reach ** 2 - (2 * turned) / reach - this.drift, -0.16, 0.16));
      this.pedals(speed(s));
      this.frame();
    }
  }

  /** Steers for a place on the map, forward. */
  private aim({ x, z }: Spot): void {
    const { rig } = this;
    const back = rig.car.handling.rearAxle;
    const [rx, rz] = [rig.x - Math.sin(rig.heading) * back, rig.z + Math.cos(rig.heading) * back];
    const [dx, dz] = [x - rx, z - rz];
    this.turn((2 * Math.sin(wrap(Math.atan2(dx, -dz) - rig.heading))) / Math.max(2, Math.hypot(dx, dz)));
  }

  /** Forward through these places, slowly. */
  through(places: readonly Spot[], speed = 1.5, near = 1.2): void {
    for (const place of places) {
      for (const end = this.seconds + 90; this.seconds < end && !this.session?.over;) {
        const { rig } = this;
        const [dx, dz] = [place.x - rig.x, place.z - rig.z];
        if (dx * Math.sin(rig.heading) - dz * Math.cos(rig.heading) < near) break;
        this.aim(place);
        this.pedals(speed);
        this.frame();
      }
    }
  }

  /** Backward through these places: the rear axle goes there. */
  backThrough(places: readonly Spot[], speed = -1.2, near = 0.6): void {
    const { rig } = this;
    for (const place of places) {
      for (const end = this.seconds + 90; this.seconds < end && !this.session?.over;) {
        const back = rig.car.handling.rearAxle;
        const f = this.facing;
        const [dx, dz] = [place.x - rig.x + f.x * back, place.z - rig.z + f.z * back];
        if (-(dx * f.x + dz * f.z) < near) break;
        this.turn((-2 * Math.sin(wrap(Math.atan2(dx, -dz) - rig.heading - Math.PI))) / Math.max(2, Math.hypot(dx, dz)));
        this.pedals(speed);
        this.frame();
      }
    }
  }

  /** Stands on the brake until it stands, and so many seconds longer. */
  stop(seconds = 2.5): void {
    const { input, rig: { car } } = this;
    for (let t = 0; t < seconds && !this.session?.over;) {
      const back = car.speed < -0.05;
      input.throttle = back ? 0.35 : 0;
      input.brake = back ? 0 : car.dash.truck ? 0.45 : 0.4;
      if (Math.abs(car.speed) < 0.12) {
        [input.throttle, input.brake] = [0, 0];
        input.handbrake = true;
        t += FRAME;
      }
      this.frame();
    }
    input.handbrake = false;
  }

  /** Backward with the trailer along the middle line of a bay, until `short` metres before its tail is at the end. */
  backInto(spec: BaySpec, short = 2, speed = -1.5): void {
    const { rig } = this;
    const bay = new Bay(spec, rig.road);
    const { car } = rig;
    for (const end = this.seconds + 240; this.seconds < end && !this.session?.over;) {
      const towed = car.handling.towed()!;
      const f = this.facing;
      const pin = { x: rig.x - f.x * towed.pin, z: rig.z - f.z * towed.pin };
      const heading = rig.heading + towed.turned; // of the trailer
      const g = { x: Math.sin(heading), z: -Math.cos(heading) };
      const axle = { x: pin.x - g.x * towed.base, z: pin.z - g.z * towed.base };
      const [along, right] = local(bay, axle);
      const way = f.x * bay.along.x + f.z * bay.along.z > 0 ? 1 : -1;
      const tail = along * way - (towed.behind - towed.base);
      if (tail < -spec.length / 2 + short) return;
      // A trailer that is turned to the left goes to the right on its way back. So the place says how it should be turned, that says how far the tractor has to be turned against it, and that how to steer.
      const [off, turned] = [right * way, wrap(heading - Math.atan2(bay.along.x * way, -bay.along.z * way))];
      const wants = clamp(-towed.base * 0.16 * (Math.atan(off / 8) - turned), -0.42, 0.42);
      const bend = -towed.turned;
      this.turn(clamp(Math.sin(bend) / towed.base - 0.4 * (wants - bend), -0.15, 0.15));
      this.pedals(speed, 0.4);
      this.frame();
    }
  }
}

/** Metres along a bay and to its right, from its middle. */
export function local(bay: Bay, { x, z }: Spot): [along: number, right: number] {
  const [dx, dz] = [x - bay.x, z - bay.z];
  return [dx * bay.along.x + dz * bay.along.z, -dx * bay.along.z + dz * bay.along.x];
}
/** And the other way round. */
export const placeIn = (bay: Bay, along: number, right: number): Spot => ({ x: bay.x + along * bay.along.x - right * bay.along.z, z: bay.z + along * bay.along.z + right * bay.along.x });

function covers(o: readonly Spot[], { x, z }: Spot): boolean {
  const [fl, fr, , , bl] = o as [Spot, Spot, Spot, Spot, Spot];
  const [ax, az, bx, bz] = [bl.x - fl.x, bl.z - fl.z, fr.x - fl.x, fr.z - fl.z];
  const [u, v] = [((x - fl.x) * ax + (z - fl.z) * az) / Math.hypot(ax, az), ((x - fl.x) * bx + (z - fl.z) * bz) / Math.hypot(bx, bz)];
  return u > -CONE && v > -CONE && u < Math.hypot(ax, az) + CONE && v < Math.hypot(bx, bz) + CONE;
}

function map(rig: Rig, x: number, z: number): void {
  rig.section.stream(x, z);
}
