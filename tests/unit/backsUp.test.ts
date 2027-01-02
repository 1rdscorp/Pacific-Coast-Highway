/** "Stop, then hold the brake" backs a vehicle up, says the list of keys. In the low range a 4x4 creeps off between the two, and it means the same there; but not for somebody who only holds it on a hill, or who comes down one on the brakes. */
import { describe, expect, it } from 'vitest';
import type { CarKind } from '../../src/vehicles/Car';
import { OPEN_4X4 } from '../../src/vehicles/Open4x4';
import { SUV } from '../../src/vehicles/Suv';
import type { Drive } from '../../src/vehicles/Vehicle';
import { KEYS, REAL, TestTrack } from '../../tools/car/TestTrack';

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
});
