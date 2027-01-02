/** "Stop, then hold the brake" backs a vehicle up, says the list of keys. In the low range a 4x4 creeps off between the two, and it means the same there; but not for somebody who only holds it on a hill, or who comes down one on the brakes. */
import RAPIER from '@dimforge/rapier3d-compat';
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import type { DriveInput } from '../../src/input/Input';
import type { CarKind } from '../../src/vehicles/Car';
import { OPEN_4X4 } from '../../src/vehicles/Open4x4';
import type { Chassis } from '../../src/vehicles/parts/Chassis';
import { Feet, type Selector } from '../../src/vehicles/parts/Feet';
import { SUV } from '../../src/vehicles/Suv';
import type { Drive } from '../../src/vehicles/Vehicle';
import { KEYS, REAL, TestTrack } from '../../tools/car/TestTrack';
import { Bench } from '../../tools/offroad/Bench';
import { fixed, net, range } from '../../tools/offroad/shapes';

const KINDS = [['SUV', SUV], ['open 4x4', OPEN_4X4]] as const;
/** What is under the foot or the finger that brakes, and how far down it goes. A key has only one way to be down. */
const UNDER = { keys: { ...KEYS, down: 1 }, gamepad: { steering: 'stick', pedals: 'real', down: 1 }, pedals: { ...REAL, down: 0.6 } } as const;

/** Has driven a little on a slope of dirt, and has braked until it stood. */
async function stopped(kind: CarKind, drive: Drive, grade: number, under: keyof typeof UNDER): Promise<TestTrack> {
  const t = await TestTrack.create({ kind, surface: 'dirt', grade });
  const { down, ...how } = UNDER[under];
  t.car.setUp(drive);
  Object.assign(t.input, how, { throttle: 0.4 });
  t.run(1);
  Object.assign(t.input, { throttle: 0, brake: down });
  t.until(() => Math.abs(t.car.speed) < 0.01, 5);
  t.run(0.5);
  return t;
}

/** Seconds from there on until reverse is in, with the brake held down; Infinity if it does not go in. */
function reversed(t: TestTrack, brake: number): number {
  t.input.brake = brake;
  return t.until(() => t.car.gearbox.selector === 'R', 3);
}

describe.each(KINDS)('the brake of the %s', (_, kind) => {
  it('backs it up in 4L as in 2H when it is pressed again after a stop, on the level and on hills, however long that takes within two seconds', async () => {
    for (const under of ['keys', 'gamepad', 'pedals'] as const) for (const [drive, grade, gap] of [
      ['2H', 0, 0.6], ['2H', 0.2, 2], ['2H', -0.14, 1], ['4L', 0, 0.1], ['4L', 0, 0.6], ['4L', 0, 2], ['4L', 0.2, 0.3], ['4L', 0.2, 2], ['4L', -0.06, 1], ['4L', -0.06, 2],
    ] as const) {
      const which = `${under}, ${drive}, grade ${grade}, let go for ${gap} s`;
      const t = await stopped(kind, drive, grade, under);
      t.input.brake = 0;
      t.run(gap);
      expect(reversed(t, UNDER[under].down), which).toBeLessThan(1.5);
      t.run(1.5);
      expect(t.car.speed, which).toBeLessThan(-0.15);
    }
  });

  it('only holds it in 4L when it has rolled down a steep hill between the two, or with hill descent control on, so that one comes down bit by bit', async () => {
    for (const under of ['keys', 'gamepad', 'pedals'] as const) for (const [grade, descent] of [[-0.14, false], [-0.35, false], [-0.35, true], [0, true]] as const) for (const gap of [0.6, 2]) {
      const which = `${under}, grade ${grade}, hill descent control ${descent ? 'on' : 'off'}, let go for ${gap} s`;
      const t = await stopped(kind, '4L', grade, under);
      if (descent) expect(t.car.command('hillDescent')).toMatch(/control on/);
      for (const _ of [1, 2]) {
        const { z } = t;
        t.input.brake = 0;
        t.run(gap);
        expect(reversed(t, UNDER[under].down), which).toBe(Infinity);
        expect(t.z - z, which).toBeGreaterThan(0.03);
        expect(Math.abs(t.car.speed), which).toBeLessThan(0.02);
      }
    }
  });

  it('backs it up there too when it is pressed twice and has not rolled in between, or when it stood in P', async () => {
    for (const grade of [-0.14, -0.35]) for (const descent of [false, true]) {
      const which = `grade ${grade}, hill descent control ${descent ? 'on' : 'off'}`;
      const twice = await stopped(kind, '4L', grade, 'keys');
      if (descent) twice.car.command('hillDescent');
      twice.input.brake = 0;
      twice.run(0.1);
      expect(reversed(twice, 1), which).toBeLessThan(1.5);
      const parked = await stopped(kind, '4L', grade, 'keys');
      if (descent) parked.car.command('hillDescent');
      parked.input.handbrake = true;
      parked.run(0.2);
      Object.assign(parked.input, { handbrake: false, brake: 0 });
      parked.run(1);
      expect(reversed(parked, 1), which).toBeLessThan(1.5);
      parked.run(1.5);
      expect(parked.car.speed, which).toBeLessThan(-0.15);
    }
  });

  it('backs it up there with reverse by hand, as the help says: shift down with the brake still down, then gas, and it does not roll first', async () => {
    for (const under of ['keys', 'gamepad', 'pedals'] as const) for (const [grade, descent] of [[-0.14, false], [-0.35, false], [-0.35, true], [0, true]] as const) {
      const which = `${under}, grade ${grade}, hill descent control ${descent ? 'on' : 'off'}`;
      const t = await stopped(kind, '4L', grade, under);
      if (under === 'pedals') t.input.reverse = 'selector'; // as a steering wheel has it until somebody switches on "Reverse with the brake"
      if (descent) t.car.command('hillDescent');
      expect(t.car.command('shiftDown'), which).toMatch(/^Reverse: \{throttle\} backs up/);
      const { z } = t;
      const rolls = (): void => expect(t.z - z, which).toBeLessThan(0.05);
      t.input.brake = 0;
      t.run(1, rolls);
      t.input.throttle = under === 'keys' ? 1 : 0.5;
      t.run(4, rolls);
      expect(t.car.speed, which).toBeLessThan(-0.8);
    }
  });

  it('only holds it in 4L as long as nobody has let it go', async () => {
    for (const grade of [-0.3, 0.3]) for (const under of ['keys', 'pedals'] as const) {
      const t = await stopped(kind, '4L', grade, under);
      const { z } = t;
      expect(reversed(t, t.input.brake)).toBe(Infinity);
      expect(Math.abs(t.z - z)).toBeLessThan(0.05);
      // a foot on a real pedal holds it harder now and softer then
      if (under === 'pedals') for (const brake of [0.28, 0.6, 0.2, 0.9]) expect(reversed(t, brake), `${brake} on ${grade}`).toBe(Infinity);
    }
  });

  it('only stops it in 4L when it has crept along for longer, or when the throttle has moved it', async () => {
    for (const under of ['keys', 'pedals'] as const) {
      const t = await stopped(kind, '4L', 0, under);
      t.input.brake = 0;
      t.run(3);
      expect(t.car.speed).toBeGreaterThan(0.3);
      expect(reversed(t, UNDER[under].down)).toBe(Infinity);
      expect(Math.abs(t.car.speed)).toBeLessThan(0.01);
      Object.assign(t.input, { brake: 0, throttle: 0.3 });
      t.run(0.5);
      t.input.throttle = 0;
      t.run(0.5);
      expect(reversed(t, UNDER[under].down)).toBe(Infinity);
    }
  });

  it('backs it up in 4L at the first press when it hangs with its belly on a rock and its wheels still spin', async () => {
    const b = await Bench.create(kind, { build: (p) => { net(p, range(-4, 4), range(-8, 8), () => 0); fixed(p, RAPIER.ColliderDesc.cuboid(0.4, 0.3, 0.8).setTranslation(0, 0.3, 0)); } });
    b.physics.step();
    const { chassis, gearbox } = b.car;
    for (const under of ['keys', 'gamepad', 'pedals'] as const) for (const gap of [0.05, 0.3, 1]) {
      const which = `${under}, let go for ${gap} s`;
      const { down, ...how } = UNDER[under];
      b.put(0, 0);
      Object.assign(b.input, how, { reverse: 'brake', throttle: 1 });
      b.run(3);
      expect(Math.abs(b.car.speed), which).toBeLessThan(0.1);
      b.input.throttle = 0;
      b.run(gap);
      expect(Math.max(...chassis.wheels.map((w) => Math.abs(w.spin))), `${which}: a wheel still turns`).toBeGreaterThan(0.4);
      b.input.brake = down;
      expect(b.run(2, () => gearbox.selector === 'R'), which).toBe(true); // all four have to come to rest in the air first
    }
  });
});

describe('a wheel that goes on turning', () => {
  type Move = readonly [seconds: number, speed: number, pedals: Partial<DriveInput>];
  /** A 4x4 in 4L that moves like that for so many seconds each, with one wheel in the air that turns all the time until the brake holds it. Tells whether the last press of the brake has put it into reverse. */
  const after = (...moves: readonly Move[]): boolean => {
    const box = { selector: 'D' as Selector, select(s: Selector) { box.selector = s; } };
    const chassis = { forward: 0, leftward: 0, slope: 0, passing: () => chassis.forward, wheels: [0, 1, 2, 3].map(() => ({ spin: 0, spec: { radius: 0.4 } })) };
    const feet = new Feet(PHYSICS.suv, box, chassis as unknown as Chassis);
    feet.creeps = true;
    const dt = 1 / PHYSICS.world.ticksPerSecond;
    for (const [seconds, speed, pedals] of moves) for (let t = 0; t < seconds; t += dt) {
      chassis.forward = speed;
      chassis.wheels.forEach((w, k) => { w.spin = (speed + (k === 0 && !pedals.brake ? 2 : 0)) / 0.4; });
      feet.move(dt, { ...KEYS, throttle: 0, brake: 0, steer: 0, handbrake: false, ...pedals });
    }
    return box.selector === 'R';
  };
  const gas = { throttle: 1 }, brake = { brake: 1 };

  it('does not keep anybody from backing up who has got nowhere for two seconds, also if it rocks a little', () => {
    expect(after([3, 1, gas], [2.5, 0.02, gas], [0.2, 0.02, {}], [1, 0, brake])).toBe(true);
    expect(after([3, 1, gas], ...Array.from({ length: 8 }, (_, k): Move => [0.3, k % 2 ? 0.3 : -0.3, gas]), [0.2, 0.2, {}], [0.2, 0.2, brake], [1, 0, brake])).toBe(true);
    // with open axles, half a metre to and fro is usual
    expect(after([3, 1, gas], ...Array.from({ length: 6 }, (_, k): Move => [0.9, k % 2 ? 0.45 : -0.45, gas]), [0.2, 0.2, {}], [0.2, 0.2, brake], [1, 0, brake])).toBe(true);
  });

  it('is caught by whoever brakes against the throttle with the other foot, and then the brake holds the vehicle until it is pressed again', () => {
    const foot = { ...REAL, brake: 0.6 }, both = { ...foot, throttle: 1 };
    const hangs = [[3, 1, gas], [2.5, 0.02, gas]] as const;
    expect(after(...hangs, [0.5, 0, both], [2, 0, foot])).toBe(false);
    expect(after(...hangs, [0.5, 0, both], [2, 0, foot], [0.3, 0.02, {}], [1, 0, foot])).toBe(true);
    expect(after(...hangs, [0.1, 0, both], [1, 0, foot]), 'one foot is a little earlier than the other').toBe(true);
  });

  it('is no stop on the way over a rock, where it stands for a moment, and the brake that stops it after that only holds it', () => {
    expect(after([3, 1, gas], [1, 0.02, gas], [0.1, 0.02, {}], [2, 0, brake])).toBe(false);
    expect(after([3, 1, gas], [2.5, 0.02, gas], [1, 0.6, gas], [0.2, 0.4, {}], [2, 0, brake])).toBe(false);
  });
});
