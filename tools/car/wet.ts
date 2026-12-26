/** Puts the car through tests in standing water: where its tires float, and what a puddle does to it. The other tests take a wet road as an option. */
import { PHYSICS } from '../../src/config/physics';
import { REAL, TestTrack } from './TestTrack';

const MPH = 0.44704;
const G = PHYSICS.world.gravity;
const CAR = PHYSICS.sedan;

/** Speed at which the front tires have left the road altogether, in water that is as deep as this everywhere, millimeters. */
export async function floats(water: number): Promise<number> {
  const t = await TestTrack.create({ wet: 1, water });
  for (let mph = 30; mph < 130; mph++) {
    t.put(mph * MPH);
    t.run(0.3);
    if (t.car.chassis.wheels.slice(0, 2).every((w) => w.water.lifted >= 1)) return mph;
  }
  return Infinity;
}

/**
 * Drives through a puddle at a speed that it tries to keep, with the steering wheel held still: straight on, or in a bend with a pull of `bend` g. The puddle is
 * `long` meters long and lies in the way of all wheels, or only of the left ones.
 */
export async function puddle(mph: number, water: number, { left = false, bend = 0, long = 20 } = {}) {
  /** Where the puddle begins and the way it lies, once the car has got there. */
  let at: { x: number; z: number; way: number } | null = null;
  const t = await TestTrack.create({
    wet: 1,
    water: (x, z) => {
      if (!at) return 0;
      const [dx, dz] = [x - at.x, z - at.z];
      const ahead = dz * Math.cos(at.way) + dx * Math.sin(at.way);
      return ahead > 5 && ahead < 5 + long && (!left || dx * Math.cos(at.way) - dz * Math.sin(at.way) > 0) ? water : 0;
    },
  });
  const { chassis, steering, stability } = t.car;
  const v = mph * MPH;
  t.put(v);
  Object.assign(t.input, REAL);
  let angle = 0;
  while (steering.curvature(angle, v) * v * v < bend * G) angle += 0.0002;
  const hold = () => { t.input.throttle = Math.max(0, Math.min(1, (v - t.car.speed) * 0.5 + 0.12)); };
  t.run(3, () => {
    hold();
    t.input.steer = (-Math.min(1, t.time / 1.5) * angle) / CAR.steering.maxAngle;
  });
  at = { x: t.x, z: t.z, way: t.heading };
  const r = { lifted: 0, leastPull: Infinity, slows: 0, drift: 0, controlled: false, aside: 0, turned: 0 };
  t.run(3, () => {
    hold();
    r.lifted = Math.max(r.lifted, (chassis.wheels[0]!.water.lifted + chassis.wheels[1]!.water.lifted) / 2);
    r.leastPull = Math.min(r.leastPull, chassis.cornering / G);
    r.slows = Math.max(r.slows, -chassis.accelerating / G);
    r.drift = Math.max(r.drift, Math.abs(Math.atan2(chassis.leftward, chassis.forward)));
    r.controlled ||= stability.active;
  });
  r.aside = (t.x - at.x) * Math.cos(at.way) - (t.z - at.z) * Math.sin(at.way); // to the left, meters
  r.turned = t.heading - at.way;
  return r;
}
