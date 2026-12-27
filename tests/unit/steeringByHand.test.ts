/** What the stick of a gamepad and a real steering wheel do to the vehicle, and whether somebody can stay in the lane with them. */
import { Euler, Group, Object3D } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { CANCELS } from '../../src/config/signals';
import type { DriveInput } from '../../src/input/Input';
import { Truck } from '../../src/vehicles/Truck';
import { KEYS, REAL, TestTrack } from '../../tools/car/TestTrack';
import { describeDrive, drive, plainModels, type Hands } from './pretendedDriver';
import { LONG_MS, MPH, report, Rig, SETUP_MS, TestSection } from './physicsRig';

const G = PHYSICS.world.gravity;
const STICK: Partial<DriveInput> = { steering: 'stick', pedals: 'real' };
type Track = TestTrack | Awaited<ReturnType<typeof TestTrack.truck>>;

/** Holds the steering at one place at a steady speed: the pull to the side at the end, g, and the degrees of the steering wheel after each second. */
function hold(t: Track, hands: Partial<DriveInput>, steer: number, mph: number, seconds = 4): { pull: number; wheel: number[] } {
  t.put(mph * MPH);
  Object.assign(t.input, KEYS, hands, { pedals: 'real' });
  const steady = () => { t.input.throttle = Math.max(0, Math.min(1, 0.15 + (mph - t.mph) * 0.4)); };
  t.run(0.5, steady);
  t.input.steer = steer;
  const wheel: number[] = [];
  for (let s = 0; s < seconds && !t.car.upset; s++) {
    t.run(1, steady);
    wheel.push(Math.abs(t.car.steering.angle) * (t.car.steeringLock / PHYSICS[t.car instanceof Truck ? 'truck' : 'sedan'].steering.maxAngle) * (180 / Math.PI));
  }
  return { pull: Math.abs(t.car.chassis.cornering) / G, wheel };
}

describe('the stick', () => {
  it('all the way means what a held key means, and part of the way is that part of the bend', async () => {
    const t = await TestTrack.create();
    for (const mph of [20, 45, 65]) {
      const key = hold(t, KEYS, 1, mph).pull;
      expect(hold(t, STICK, 1, mph).pull / key, `${mph} mph`).toBeCloseTo(1, 1);
      const half = hold(t, STICK, 0.5, mph).pull / key;
      expect(half).toBeGreaterThan(0.4);
      expect(half).toBeLessThan(0.65);
      expect(hold(t, STICK, 0.1, mph).pull / key).toBeCloseTo(0.1, 1);
    }
  });

  it('the hands follow it faster than a key, but not at once, and let go quickly', async () => {
    const t = await TestTrack.create();
    const time = (hands: Partial<DriveInput>, from: number, to: number) => {
      t.put(55 * MPH);
      Object.assign(t.input, KEYS, hands, { steer: from });
      t.run(1.5);
      t.input.steer = to;
      return t.until(() => Math.abs(t.car.steering.hands - to) < 0.02, 3);
    };
    const [key, stick, back] = [time(KEYS, 0, 1), time(STICK, 0, 1), time(STICK, 1, 0)];
    expect(stick).toBeLessThan(key * 0.65);
    expect(stick).toBeGreaterThan(0.3);
    expect(back).toBeLessThan(stick);
  });

  it('a stick that rests short of its end does not ask the truck for more and more, and at its end it does, like a key', async () => {
    const t = await TestTrack.truck('empty');
    const rests = hold(t, STICK, 0.8, 45).wheel;
    expect(rests[3]! / rests[1]!, 'three quarters of the way').toBeLessThan(1.15);
    const [end, key] = [hold(t, STICK, 1, 45), hold(t, KEYS, 1, 45)];
    expect(end.wheel[1]! / rests[1]!).toBeGreaterThan(1.4);
    expect(end.pull / key.pull).toBeCloseTo(1, 1);
  });

  it('thrown from one side to the other it neither spins the car nor tips over the full truck within its first part', async () => {
    const car = await TestTrack.create();
    for (const mph of [30, 50, 75]) {
      hold(car, STICK, 1, mph, 1);
      car.input.steer = -1;
      let slips = 0;
      car.run(3, () => { slips = Math.max(slips, Math.abs(Math.atan2(car.car.chassis.leftward, car.car.chassis.forward))); });
      expect(slips, `${mph} mph`).toBeLessThan(0.14);
      expect(car.car.upset).toBe(false);
    }
    const truck = await TestTrack.truck('full');
    hold(truck, STICK, 0.7, 40, 2);
    truck.input.steer = -0.7;
    truck.run(5);
    expect(truck.car.upset).toBe(false);
  });

  it('steering into a slide catches it, just as with the keys', async () => {
    /** The parking brake brings the tail round in a bend; then the driver steers to where the car goes. The furthest it slides, and at the end, degrees. */
    const slide = async (hands: Partial<DriveInput>) => {
      const t = await TestTrack.create();
      t.car.stability.off = true;
      t.put(40 * MPH);
      Object.assign(t.input, KEYS, hands, { steer: 0.7, throttle: 0.15 });
      t.run(0.6);
      Object.assign(t.input, { handbrake: true, throttle: 0 });
      t.run(0.4);
      t.input.handbrake = false;
      const drift = () => (Math.atan2(t.car.chassis.leftward, Math.max(t.car.chassis.forward, 1)) * 180) / Math.PI;
      let most = 0;
      t.run(3, () => {
        t.input.steer = Math.abs(drift()) < 3 ? 0 : -Math.sign(drift());
        most = Math.max(most, Math.abs(drift()));
      });
      return { most, end: Math.abs(drift()) };
    };
    const [keys, stick] = [await slide(KEYS), await slide(STICK)];
    expect(keys.most).toBeGreaterThan(30);
    expect(stick.most / keys.most).toBeCloseTo(1, 1);
    for (const { end } of [keys, stick]) expect(end).toBeLessThan(5);
  });
});

describe('a real steering wheel', () => {
  it.each([['car', 487], ['truck', 840]] as const)('the %s tells how far its own steering wheel turns, and the driver sees it turn that far: %i degrees', async (what, degrees) => {
    const cab = new Group();
    const column = new Object3D();
    column.name = 'steering_wheel';
    cab.add(column);
    const t: Track = what === 'car' ? await TestTrack.create({}, cab) : await TestTrack.truck('empty', {}, { tractor: cab, trailer: new Group() });
    expect((t.car.steeringLock * 180) / Math.PI).toBeCloseTo(degrees, -0.5);
    let [seen, last] = [0, 0];
    Object.assign(t.input, REAL, { steer: 1 });
    t.run(3, () => {
      t.car.present(1);
      const { z } = new Euler().setFromQuaternion(column.quaternion, 'XYZ');
      seen += Math.atan2(Math.sin(z - last), Math.cos(z - last)); // it goes round more than once
      last = z;
    });
    expect(Math.abs(seen) / t.car.steeringLock).toBeCloseTo(1, 2);
  });

  it('is followed at once, one to one, in both vehicles', async () => {
    for (const t of [await TestTrack.create(), await TestTrack.truck('empty')] as Track[]) {
      t.put(15);
      const share = (45 * Math.PI) / 180 / t.car.steeringLock;
      Object.assign(t.input, REAL, { steer: share, throttle: 0.2 });
      const { maxAngle } = PHYSICS[t.car instanceof Truck ? 'truck' : 'sedan'].steering;
      expect(t.until(() => Math.abs(t.car.steering.angle + share * maxAngle) < 1e-6, 1)).toBeLessThan(0.09);
      for (let k = 0; k < 120; k++) { // a hand that turns it back and forth
        t.input.steer = share * Math.cos(k / 12);
        t.tick();
        expect(Math.abs(t.car.steering.angle + t.input.steer * maxAngle)).toBeLessThan(0.002);
      }
    }
  });

  it('takes over from keys and from auto-drive within half a second, without a jerk', async () => {
    for (const before of [KEYS, { steering: 'auto', pedals: 'real' }, STICK] as Partial<DriveInput>[]) {
      const t = await TestTrack.create();
      t.put(50 * MPH);
      Object.assign(t.input, KEYS, before, { steer: before.steering === 'auto' ? 0.05 : 0.3 });
      t.run(2);
      let worst = 0;
      let last = t.car.chassis.cornering;
      Object.assign(t.input, REAL, { steer: -0.1 }); // it lies turned to the other side by 49 degrees
      const from = t.car.steering.angle;
      t.tick();
      expect(Math.abs(t.car.steering.angle - from)).toBeLessThan(0.004);
      t.run(0.6, () => { worst = Math.max(worst, Math.abs(t.car.chassis.cornering - last) / t.physics.dt / G); last = t.car.chassis.cornering; });
      expect(worst, `after ${before.steering}: g per second`).toBeLessThan(4);
      expect(t.car.steering.angle).toBeCloseTo(0.1 * PHYSICS.sedan.steering.maxAngle, 5);
    }
  });
});

describe('quicker and slower hands for the keys', () => {
  it('do what the slider says, and the truck goes along with half of what is asked beyond the usual', async () => {
    const time = (t: Track, hands: number) => {
      t.put(40 * MPH);
      Object.assign(t.input, KEYS, { quick: { hands, feet: 1 }, steer: 1 });
      return t.until(() => t.car.steering.hands > 0.98, 6);
    };
    const [car, truck] = [await TestTrack.create(), await TestTrack.truck('empty')];
    expect(time(car, 0.5) / time(car, 1)).toBeCloseTo(2, 1);
    expect(time(car, 2) / time(car, 1)).toBeCloseTo(0.5, 1);
    expect(time(truck, 0.5) / time(truck, 1)).toBeCloseTo(2, 1);
    expect(time(truck, 2) / time(truck, 1)).toBeCloseTo(1 / 1.5, 1);
  });

  it('and feet likewise', async () => {
    const t = await TestTrack.create();
    const floor = (feet: number) => {
      t.put(25);
      Object.assign(t.input, KEYS, { quick: { hands: 1, feet }, brake: 1 });
      return t.until(() => t.car.feet.brake === 1, 5);
    };
    const usual = floor(1);
    expect(usual).toBeCloseTo(0.8, 1);
    expect(floor(0.5) / usual).toBeCloseTo(2, 1);
    expect(floor(2) / usual).toBeCloseTo(0.5, 1);
  });
});

describe('a pretended driver on the real road', () => {
  let section: TestSection;
  beforeAll(async () => { section = await TestSection.read(); }, SETUP_MS);

  it.each([
    { what: 'car', from: 12500, to: 16500, top: 55, pull: 4.4 },
    { what: 'full', from: 14000, to: 15800, top: 40, pull: 1.7 },
  ] as const)('stays in the lane better with the stick than with keys, and with a wheel at least as well: $what', async ({ what, from, to, top, pull }) => {
    const start = section.road.at(from);
    section.stream(start.x, start.z);
    const rig = what === 'car' ? await Rig.create(section) : await Rig.create(section, (physics, ctx) => new Truck(physics, ctx, what, plainModels()));
    const width = (what === 'car' ? PHYSICS.sedan : PHYSICS.trailer).size.width;
    const go = (hands: Hands) => {
      const r = drive(rig, section, hands, { from, to, top: top * MPH, pull, width });
      report(describeDrive(`${what}, ${hands}`, r));
      return r;
    };
    const [keys, stick, wheel] = [go('keys'), go('stick'), go('wheel')];
    for (const r of [keys, stick, wheel]) {
      expect(r.upset).toBe(false);
      expect(r.turned, 'no bend switches a turn signal off').toBeLessThan(0.95 * CANCELS[what === 'car' ? 'car' : 'truck'].arms);
    }
    expect(stick.rms).toBeLessThan(keys.rms * 0.75);
    expect(stick.worst).toBeLessThan(keys.worst * 0.85);
    expect(stick.rough).toBeLessThan(keys.rough * 0.75);
    expect(stick.over).toBeLessThanOrEqual(keys.over);
    expect(wheel.rms).toBeLessThan(stick.rms * 1.1);
    expect(stick.busy, 'ways of the stick in a minute, against key presses').toBeLessThan(keys.busy * 0.5);
  }, LONG_MS);
});
