/** The engine of a vehicle, only for its sound: how fast it turns and how hard it works. The gears follow the speed; nothing of this moves the vehicle. */
import { PHYSICS } from '../config/physics';
import { GEARS } from '../config/traffic';
import { clamp } from '../core/math';
import type { Driver } from './Driver';
import { ROLLS } from './think';

/** An engine that pulls away turns so much faster than when idling: the clutch or the torque converter slips. */
const SLIPS = 700;
/** Drivers who press the pedal harder let it turn faster before the next gear: by this share of the usual speed at full load. */
const REVS = 0.6;
/** It gives its full power at so many times the speed at which one usually changes gears. */
const PEAK = 1.7;
/** Half-life in which the engine follows the wheels after a change of gears, and the load the foot, seconds. */
const QUICK = 0.07;
/** Rolling without pulling: slowing down by this much, m/s^2, it is dragged along with all it has. */
const DRAGS = 0.8;
const IDLES = 0.05;

export function revs(c: Driver, dt: number): void {
  const { idle, down, up, ratios, pause } = GEARS[c.kind.drives!];
  if (!c.occupied || (c.task === 'stand' && !c.starts)) {
    c.rpm = c.load = 0;
    return;
  }
  const slope = PHYSICS.world.gravity * c.lane.grade(c.x);
  const force = c.mass * (c.accel + slope) + c.drag * c.speed * c.speed + ROLLS * c.mass * PHYSICS.world.gravity;
  c.changes = Math.max(0, c.changes - dt);
  const turns = c.speed * ratios[c.gear]!;
  if (c.changes === 0) {
    const late = 1 + REVS * Math.max(0, c.load);
    const step = turns > up * late && c.gear < ratios.length - 1 ? 1 : turns < down && c.gear > 0 ? -1 : 0;
    c.gear += step;
    if (step) c.changes = pause;
  }
  const pulls = force > 0 ? clamp((force * c.speed) / (c.power * clamp(c.rpm / Math.max(PEAK * up, 1), 0.2, 1)), IDLES, 1) : Math.max(-1, force / (DRAGS * c.mass));
  const wanted = c.speed < 0.2 ? IDLES : c.changes > 0 ? 0 : pulls;
  const soft = 1 - 0.5 ** (dt / QUICK);
  c.load += (wanted - c.load) * soft;
  const slips = c.speed < 0.2 ? idle : idle + SLIPS * clamp(c.load, 0, 1);
  c.rpm += (Math.max(c.speed * ratios[c.gear]!, slips) - c.rpm) * (c.rpm === 0 ? 1 : soft);
}

/** It has been driving for long at this speed: the right gear is in. */
export function run(c: Driver): void {
  const { down, ratios } = GEARS[c.kind.drives!];
  c.gear = 0;
  while (c.gear < ratios.length - 1 && c.speed * ratios[c.gear + 1]! > down) c.gear++;
  c.changes = c.rpm = 0;
  revs(c, 0);
}
