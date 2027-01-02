/** What the driver of a 4x4 can switch: what each key does, when it refuses and what it says, and what the display shows meanwhile. Then the steel underneath, and how a 4x4 is put down. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { smoothstep } from '../../src/core/math';
import { ScoreCard } from '../../src/modes/ScoreCard';
import type { Moment } from '../../src/modes/types';
import { Damage, RULES } from '../../src/modes/watchers';
import { Crashes } from '../../src/physics/Crashes';
import type { CarKind } from '../../src/vehicles/Car';
import { OffroadAdvice, type OffroadState } from '../../src/vehicles/offroad/Advice';
import { OPEN_4X4 } from '../../src/vehicles/Open4x4';
import { SEDAN } from '../../src/vehicles/Sedan';
import { SUV } from '../../src/vehicles/Suv';
import type { OffroadCommand } from '../../src/vehicles/Vehicle';
import { KEYS, REAL, TestTrack } from '../../tools/car/TestTrack';
import { Bench } from '../../tools/offroad/Bench';
import { heldBack, slope } from '../../tools/offroad/measure';
import { fixed, net, range, rocks, skin } from '../../tools/offroad/shapes';
import { COURSE } from './helpers';
import { MPH } from './physicsRig';

const G = PHYSICS.world.gravity;
const DEGREES = 180 / Math.PI;
const BOTH = [SUV, OPEN_4X4];
/** On a dirt road, with real pedals. */
async function drive(kind: CarKind, options = {}) {
  const t = await TestTrack.create({ kind, surface: 'dirt', ...options });
  Object.assign(t.input, REAL, { reverse: 'selector' });
  const { car } = t;
  const press = (what: OffroadCommand): string => car.command(what)!;
  const at = (mph: number, seconds = 1.5): void => {
    t.run(seconds, () => Object.assign(t.input, { throttle: t.mph < mph - 2 ? 1 : t.mph < mph ? 0.3 : 0, brake: t.mph > mph + 1 ? 0.15 : 0 }));
  };
  return { t, car, press, at, dash: car.dash.offroad! };
}

describe('the lever', () => {
  it('goes from 2H to 4H, 4L and back while it stands; 4L takes a second, in which it holds itself on a hill, and then the lamp is steady', async () => {
    for (const kind of BOTH) {
      const { t, car, press, dash } = await drive(kind, { grade: 0.2 });
      t.input.brake = 0.6;
      t.run(1);
      t.input.brake = 0;
      expect([dash.drive, dash.shifting]).toEqual(['2H', false]);
      expect(press('driveMode')).toMatch(/^4H: all four wheels pull/);
      t.run(0.1);
      expect([dash.drive, dash.shifting]).toEqual(['4H', true]);
      t.run(1);
      expect(dash.shifting).toBe(false);
      expect(car.driveline!.four).toBe(true);
      expect(press('driveMode')).toMatch(/^4L: low gears/);
      const { z } = t;
      t.run(0.5);
      expect([dash.drive, dash.shifting, car.driveline!.reduction]).toEqual(['4L', true, 0]);
      expect(Math.abs(t.z - z)).toBeLessThan(0.01);
      t.run(1);
      expect([dash.shifting, car.driveline!.reduction]).toEqual([false, kind.numbers.transfer!.low]);
      expect(press('driveMode')).toMatch(/^2H/);
      t.run(1.6);
      expect([dash.drive, dash.shifting, car.driveline!.four]).toEqual(['2H', false, false]);
    }
  });

  it('rolling slowly downhill it stops for the second in which the gears of the low range change places', async () => {
    const { t, car, press, dash } = await drive(SUV, { grade: -0.15 });
    car.setUp('4H');
    t.input.throttle = 0.1;
    t.until(() => t.car.speed > 0.9, 5);
    t.input.throttle = 0;
    expect(press('driveMode')).toMatch(/^4L/);
    t.run(0.8);
    expect(dash.shifting).toBe(true);
    expect(Math.abs(t.car.speed)).toBeLessThan(0.05);
  });

  it('while driving it only goes between 2H and 4H, not too fast, and 4L is left standing still', async () => {
    for (const [kind, limit] of [[SUV, 50], [OPEN_4X4, 45]] as const) {
      const { t, press, at, dash } = await drive(kind, { surface: 'packed' });
      t.put((limit + 5) * MPH);
      Object.assign(t.input, REAL);
      expect(press('driveMode')).toBe(`Too fast for 4H. Slow down below ${limit} mph.`);
      expect(dash.drive).toBe('2H');
      t.put(30 * MPH);
      Object.assign(t.input, REAL);
      press('driveMode');
      at(30);
      expect([dash.drive, dash.shifting]).toEqual(['4H', false]);
      expect(press('driveMode')).toMatch(/stop first/);
      expect(dash.drive).toBe('2H');
      t.car.setUp('4L');
      at(10, 4);
      expect(press('driveMode')).toBe('Stop first to leave 4L');
      expect(dash.drive).toBe('4L');
    }
  });

  it('a 4x4 creeps off in 4L as soon as the brake is let go, stands in 4H until somebody gives gas, and does not roll back on a steep hill', async () => {
    for (const [mode, grade, creeps] of [['4H', 0, false], ['4L', 0, true], ['4L', 0.45, false]] as const) {
      const { t, car } = await drive(SUV, { grade });
      car.setUp(mode);
      t.input.throttle = 0.1;
      t.run(0.3);
      Object.assign(t.input, { throttle: 0, brake: 0.7 });
      t.run(2);
      const { z } = t;
      t.input.brake = 0;
      t.run(3);
      if (creeps) expect(t.z - z, `${mode} ${grade}`).toBeGreaterThan(1);
      else expect(Math.abs(t.z - z), `${mode} ${grade}`).toBeLessThan(0.1);
    }
  });

  it('the throttle asks for a pace in 4L: half way down the engine gives what it takes to keep nearly the same one on any hill', async () => {
    for (const kind of BOTH) {
      const [down, level, up, steep] = await Promise.all([-0.2, 0, 0.2, 0.4].map(async (grade) => {
        const t = await slope(kind, grade, 'rock', { lockers: 1, tires: 'trail' });
        t.input.throttle = 0.5;
        t.run(6);
        return t.car.speed;
      }));
      expect(level, kind.id).toBeGreaterThan(1.3);
      expect(level, kind.id).toBeLessThan(2.3);
      expect(down! / level!, kind.id).toBeLessThan(1.25);
      expect(up! / level!, kind.id).toBeGreaterThan(0.75);
      expect(steep! / level!, kind.id).toBeGreaterThan(0.5);
    }
  });

  it('backs up a steep hill in 4L without rolling down first', async () => {
    for (const kind of BOTH) {
      const t = await slope(kind, -0.3, 'rock', { lockers: 1, tires: 'trail' });
      t.input.brake = 0.5;
      t.run(1);
      t.car.feet.select('R');
      Object.assign(t.input, { brake: 0, throttle: 0.5 });
      const { z } = t;
      t.run(6, () => { expect(t.z - z, kind.id).toBeLessThan(0.03); });
      expect(t.car.speed, kind.id).toBeLessThan(-1);
      expect(t.car.speed, kind.id).toBeGreaterThan(-2.3);
    }
  });

  it('W held down in 4L is a crawl that gets faster only bit by bit, at nearly the same pace up a steep hill, where it does not roll back before it pulls', async () => {
    for (const kind of BOTH) for (const grade of [0, 0.2, 0.4]) {
      const t = await slope(kind, grade, 'rock', { lockers: 1, tires: 'trail' });
      Object.assign(t.input, KEYS, { throttle: 1 });
      const [start, { z }] = [t.time, t];
      const what = `${kind.id} ${grade}`;
      let before = 0;
      t.run(4, () => {
        expect(t.z - z, what).toBeGreaterThan(-0.03);
        if (t.time - start < 1.5) return;
        expect(t.car.speed, what).toBeGreaterThan(before - 0.15); // no to and fro
        before = Math.max(before, t.car.speed);
      });
      expect(t.car.speed, what).toBeGreaterThan(0.8);
      expect(t.car.speed, what).toBeLessThan(2.6);
      t.run(4);
      expect(t.car.speed, what).toBeGreaterThan(2);
      t.input.throttle = 0;
      t.run(0.5);
      expect(t.car.feet.throttle, what).toBe(0);
    }
  });
});

describe('the lockers', () => {
  it('work in 4L only, one after the other, and say so; leaving 4L opens them', async () => {
    for (const kind of BOTH) {
      const two = kind === OPEN_4X4;
      const { t, car, press, dash } = await drive(kind);
      expect(press('lockers')).toBe('Lockers work only in 4L: {driveMode}');
      expect([dash.rearLocked, dash.frontLocked]).toEqual([false, two ? false : null]);
      car.setUp('4L');
      expect(press('lockers')).toMatch(/^Rear locker on/);
      t.run(0.1);
      expect([dash.rearLocked, dash.locking]).toEqual([false, true]);
      t.run(1);
      expect([dash.rearLocked, dash.locking]).toEqual([true, false]);
      if (two) {
        expect(press('lockers')).toMatch(/^Front locker on too/);
        t.run(1);
        expect([dash.rearLocked, dash.frontLocked]).toEqual([true, true]);
      }
      expect(press('lockers')).toMatch(/off$/);
      t.run(0.1);
      expect([dash.rearLocked, dash.frontLocked, dash.locking]).toEqual([false, two ? false : null, false]);
      press('lockers');
      t.run(1);
      press('driveMode');
      t.run(0.1);
      expect([dash.drive, dash.rearLocked]).toEqual(['2H', false]);
      expect(car.noises.filter(({ what }) => what === 'meshes').length).toBeGreaterThan(two ? 4 : 2);
    }
  });

  it('do not go in too fast, let go when it gets faster, and come back by themselves', async () => {
    const { car, press, at, dash } = await drive(SUV);
    car.setUp('4L');
    at(9, 4);
    expect(press('lockers')).toBe('Too fast for the lockers. Slow down below 5 mph.');
    at(2, 4);
    press('lockers');
    at(2);
    expect(dash.rearLocked).toBe(true);
    at(18, 5);
    expect([dash.rearLocked, dash.locking]).toEqual([false, true]);
    at(2, 5);
    expect(dash.rearLocked).toBe(true);
  });

  it('a locked axle turns as one while one of its wheels is on ice', async () => {
    const { t, car, press } = await drive(OPEN_4X4, { surface: (x: number) => (x > 0 ? 'water' : 'rock'), grade: 0.05 });
    car.setUp('4L');
    press('lockers');
    t.run(1);
    Object.assign(t.input, { throttle: 0.4 });
    const [, , left, right] = car.chassis.wheels;
    t.run(2, () => { if (t.time > 1.2) expect(Math.abs(left!.spin - right!.spin)).toBeLessThan(1e-6); });
  });
});

describe('hill descent control', () => {
  it('keeps the speed at which the pedals are let go, between 1 and 8 mph; the throttle makes it faster and the brake slower', async () => {
    for (const kind of BOTH) {
      const { t, car, press, dash } = await drive(kind, { grade: -0.35 });
      expect(press('hillDescent')).toBe('Hill descent control works only in 4L: {driveMode}');
      car.setUp('4L');
      expect(press('hillDescent')).toMatch(/^Hill descent control on/);
      t.input.throttle = 0.05;
      t.run(0.2);
      t.input.throttle = 0;
      t.run(4);
      expect(t.mph, kind.id).toBeGreaterThan(0.7);
      expect(t.mph, kind.id).toBeLessThan(2);
      expect(dash.descent).toMatchObject({ on: true, holds: true });
      t.input.throttle = 0.5;
      t.run(0.1);
      expect(dash.descent, kind.id).toMatchObject({ on: true, holds: false }); // it does not work against the foot
      t.until(() => t.mph > 5, 20);
      t.input.throttle = 0;
      t.run(3);
      expect(t.mph, kind.id).toBeGreaterThan(4.2);
      expect(t.mph, kind.id).toBeLessThan(6.5);
      expect(dash.descent.mph, kind.id).toBeCloseTo(t.mph, 0);
      t.until(() => t.mph < 2.5, 20, () => { t.input.brake = 0.45; });
      t.input.brake = 0;
      t.run(3);
      expect(t.mph, kind.id).toBeLessThan(3.3);
      car.present(1);
      if (kind === SUV) expect(car.bodies[0]!.lamps!.brake).toBe(true); // those behind see that it is held back
      expect(press('hillDescent')).toBe('Hill descent control off');
      expect(dash.descent).toEqual({ on: false, holds: false, mph: 0 });
    }
  });

  it('waits while it goes too fast, and goes off with 4L', async () => {
    const { t, car, press, dash } = await drive(SUV, { grade: -0.1 });
    car.setUp('4L');
    press('hillDescent');
    t.until(() => t.mph > 17, 30, () => { t.input.throttle = 1; });
    t.input.throttle = 0;
    t.run(0.3);
    expect(dash.descent).toMatchObject({ on: true, holds: false });
    t.until(() => t.car.speed < 0.3, 20, () => { t.input.brake = 0.5; });
    press('driveMode');
    t.run(0.2);
    expect(dash.descent.on).toBe(false);
  });
});

describe('the air in the tires', () => {
  it('goes from road to trail, sand and road, slowly, and only standing still; less of it makes them softer and stand lower', async () => {
    for (const kind of BOTH) {
      const { psi, softens } = kind.numbers.offroad!.pressure;
      const { t, car, press, at, dash } = await drive(kind, { surface: 'asphalt' });
      t.run(1);
      const high = t.y;
      at(8, 3);
      expect(press('tirePressure')).toBe('Stop to change the tire pressure');
      at(0, 4);
      expect(press('tirePressure')).toBe(`Letting air out: ${psi.trail} psi for dirt and rocks`);
      t.run(1);
      expect(dash.tires).toMatchObject({ set: 'trail', changing: true });
      expect(dash.tires.psi).toBeLessThan(psi.road - 1);
      t.run(12);
      expect(dash.tires).toEqual({ set: 'trail', psi: psi.trail, changing: false });
      expect(press('tirePressure')).toBe(`Letting air out: ${psi.sand} psi for sand`);
      t.run(8);
      const [w] = car.chassis.wheels;
      expect(w!.stiff).toBeCloseTo(kind.numbers.wheels.spring - softens * (psi.road - psi.sand), 3);
      expect(w!.stiff / w!.spec.tyreSpring).toBeGreaterThan(0.44);
      expect(w!.stiff / w!.spec.tyreSpring).toBeLessThan(0.56);
      expect(high - t.y).toBeGreaterThan(0.015);
      expect(high - t.y).toBeLessThan(0.03);
      expect(press('tirePressure')).toBe(`Pumping up the tires: ${psi.road} psi for the road`);
      t.run(24);
      expect(dash.tires).toEqual({ set: 'road', psi: psi.road, changing: false });
      expect(t.y).toBeCloseTo(high, 2);
    }
  });

  it('matters in sand, where soft tires do not sink, and hardly anywhere else', async () => {
    for (const kind of BOTH) {
      expect(await heldBack(kind, 'sand', 'sand')).toBeLessThan(0.65 * await heldBack(kind, 'sand', 'road'));
      const [hard, soft] = [await heldBack(kind, 'asphalt', 'road'), await heldBack(kind, 'asphalt', 'sand')];
      expect(soft / hard).toBeGreaterThan(1.15);
      expect(soft / hard).toBeLessThan(1.6);
    }
  });
});

it('the sway bar of the open 4x4 lets go by itself in 4L while it is slow, and the SUV has none to let go', async () => {
  const suv = await drive(SUV);
  expect(suv.dash.swayBar).toBeNull();
  const { t, car, at, dash } = await drive(OPEN_4X4);
  const [w] = car.chassis.wheels;
  const connected = w!.bar;
  expect(dash.swayBar).toBe(true);
  car.setUp('4L');
  t.run(1);
  expect(dash.swayBar).toBe(false);
  expect(w!.bar).toBeCloseTo(connected - OPEN_4X4.numbers.suspension.front.antiRollBar, 3);
  at(20, 9);
  expect(dash.swayBar).toBe(true);
  expect(w!.bar).toBeCloseTo(connected, 3);
});

it('stability control rests in 4L, and its lamp says so', async () => {
  const { t, car } = await drive(SUV);
  car.setUp('4L');
  t.run(0.1);
  expect(car.dash.lamps.stabilityOff).toBe(true);
  expect(car.command('stability')).toMatch(/always off in 4L/);
  car.setUp('4H');
  t.run(0.1);
  expect(car.dash.lamps.stabilityOff).toBe(false);
});

it('the stability key says what it does: in 2H and in a car nothing holds a wheel that spins any more, in 4H slow ones are still held', async () => {
  for (const [kind, mode, says, held] of [
    [SUV, '4H', 'Stability control off. In 4H, wheels that spin below 18 mph are still held back.', true],
    [OPEN_4X4, '2H', 'Stability and traction control off', false], [SEDAN, '2H', 'Stability and traction control off', false],
  ] as const) {
    const t = await TestTrack.create({ kind, surface: 'sand', grade: 0.1 });
    Object.assign(t.input, REAL);
    t.car.setUp(mode);
    expect(t.car.command('stability')).toBe(says);
    t.input.throttle = 1;
    let brakes = 0;
    t.run(2, () => { brakes = Math.max(brakes, ...t.car.stability.help.add); });
    expect(brakes > 0, kind.id).toBe(held);
    expect(t.car.command('stability')).toBe('Stability and traction control on');
  }
});

it('in a slide stability control brakes single wheels in 4H, and leaves the driver alone in 4L', async () => {
  const brakes = async (mode: '4H' | '4L'): Promise<number> => {
    const { t, car, at } = await drive(SUV, { surface: 'gravel' });
    car.setUp(mode);
    at(21, 9);
    let most = 0;
    t.run(1.5, () => {
      Object.assign(t.input, { steer: 1, throttle: 0.2 });
      most = Math.max(most, ...car.stability.help.add);
    });
    return most;
  };
  expect(await brakes('4H')).toBeGreaterThan(100);
  expect(await brakes('4L')).toBe(0);
});

it('the display tells how it stands: nose up, and leaning to the right', async () => {
  for (const [grade, bank] of [[0.3, 0], [-0.2, 0], [0, 0.25]] as const) {
    const t = await slope(SUV, grade, 'rock', {}, bank);
    const { pitch, roll } = t.car.dash.offroad!;
    expect(pitch).toBeCloseTo(Math.atan(grade), 1);
    if (bank) expect(roll).toBeGreaterThan(Math.atan(bank)); // the ground rises to the left: it leans to the right, and a little further on its springs
    else expect(Math.abs(roll)).toBeLessThan(0.01);
  }
});

it('and how far it has rolled: a quarter of a turn on its side and half a turn on its roof, also up a hill, and from there the short way on to its other side', async () => {
  const { t, dash } = await drive(OPEN_4X4);
  const { Quaternion, Vector3 } = THREE;
  for (const nose of [0, 23, -35]) {
    const stands = (degrees: number, seconds: number, each?: () => void): void => t.run(seconds, () => { // held in the air
      const rolled = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), degrees / DEGREES);
      t.body.setRotation(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -nose / DEGREES).multiply(rolled), true);
      t.body.setTranslation({ x: 0, y: 9, z: 0 }, true);
      each?.();
    });
    for (let degrees = 0; degrees <= 350; degrees += 10) {
      stands(degrees, 0.7);
      expect(dash.roll * DEGREES, `${degrees} degrees, nose ${nose}`).toBeCloseTo(degrees <= 180 ? degrees : degrees - 360, 0);
      expect(dash.pitch * DEGREES).toBeCloseTo(nose, 0);
    }
    stands(170, 0.7);
    stands(190, 0.7, () => expect(Math.abs(dash.roll) * DEGREES, 'not by way of its wheels').toBeGreaterThan(169));
    stands(0, 0.7);
  }
});

it('a car and the keys of a truck: nobody understands what is not meant for him', async () => {
  const sedan = await TestTrack.create({ kind: SEDAN });
  for (const what of ['driveMode', 'lockers', 'hillDescent', 'tirePressure', 'winch'] as const) expect(sedan.car.command(what)).toBe('Only the 4x4s have that');
  const { car } = await drive(SUV);
  for (const what of ['engineBrake', 'trailer', 'antiLock'] as const) expect(car.command(what)).toBe('Only the truck has that');
});

it('whoever does what the start screen says about a trail has what it takes: he begins in 4H, and every key does what the sentence says', async () => {
  const ready = { 'fog-meadow': ['4H', 'road', false], 'steelhead-crossing': ['4L', 'trail', false], 'condor-ladder': ['4L', 'road', true] } as Record<string, unknown[]>;
  for (const kind of BOTH) {
    for (const { id, advice } of COURSE.trails!) {
      const { t, car, press, dash } = await drive(kind);
      car.setUp('4H');
      for (const [, key] of advice.matchAll(/\{(\w+)\}/g)) {
        press(key as OffroadCommand);
        t.run(1.5);
      }
      expect([dash.drive, dash.tires.set, dash.rearLocked], advice).toEqual(ready[id]);
    }
  }
});

describe('the steel underneath', () => {
  /** A rock with a flat top under the middle of it. Its faces lean back enough for the differential to get over them. */
  const block = (high: number) => skin(new Float32Array([-0.9, 0.9].flatMap((z) => [-0.45, 0.45].flatMap((x) => [x, 0, z, x * 0.8, high, z * 0.33]))));

  it('comes to rest on a rock, holds still there, and its springs push and not the engine: that is no crash', async () => {
    for (const kind of BOTH) {
      const b = await Bench.create(kind, { build: (p) => { net(p, range(-6, 6), range(-6, 6), () => 0); fixed(p, block(0.36)); } });
      b.physics.step();
      b.put(0, 0);
      b.input.handbrake = true;
      b.run(5);
      const { force } = b.car.steel!;
      expect(force, kind.id).toBeGreaterThan(1500);
      const loads = b.car.chassis.wheels.reduce((sum, w) => sum + w.load, 0);
      expect(loads + force, kind.id).toBeCloseTo(kind.numbers.mass * G, -3);
      const at = [b.x, b.y, b.z] as const;
      b.run(2);
      expect(Math.hypot(b.x - at[0], b.y - at[1], b.z - at[2]), kind.id).toBeLessThan(0.001);
    }
  });

  it('holds on to the rock that it rests on, so that even with its wheels free it does not roll off', async () => {
    const rolls = async (high: number): Promise<number> => {
      const b = await Bench.create(SUV, { build: (p) => { net(p, range(-6, 6), range(-6, 12), () => 0); fixed(p, block(high)); } });
      b.physics.step();
      b.put(0, 0);
      b.car.gearbox.select('N');
      b.run(2);
      const { z } = b;
      b.run(2, () => b.body.applyImpulse({ x: 0, y: 0, z: 1500 * b.physics.dt }, true)); // a winch that hardly pulls
      return b.z - z;
    };
    expect(await rolls(0.36)).toBeLessThan(0.02);
    expect(await rolls(0.1)).toBeGreaterThan(0.2);
  });

  it('digs itself into the crest between two deep ruts of dirt, and lies on top of one of rock', async () => {
    const crest = (x: number): number => (Math.abs(x) > 0.45 ? 0 : Math.min(0.4, (0.45 - Math.abs(x)) * 2.7));
    const sits = async (kind: CarKind, surface: 'dirt' | 'rock'): Promise<number> => {
      const b = await Bench.create(kind, { surface, build: (p) => net(p, range(-3, 3, 0.15), range(-6, 6), crest) });
      b.physics.step();
      b.put(0, 0);
      b.run(3);
      return b.y;
    };
    for (const kind of BOTH) {
      const deeper = await sits(kind, 'rock') - await sits(kind, 'dirt');
      expect(deeper, kind.id).toBeGreaterThan(0.02);
      expect(deeper, kind.id).toBeLessThan(0.08);
    }
  });

  it('swallows most of a blow, is heard once, and then scrapes', async () => {
    const b = await Bench.create(SUV, { build: (p) => { net(p, range(-6, 6), range(-6, 12), () => 0); fixed(p, block(0.3)); } });
    b.physics.step();
    b.put(0, 0);
    const from = b.body.translation();
    b.body.setTranslation({ x: from.x, y: from.y + 0.12, z: from.z }, true); // 12 cm higher, and it falls
    const last = b.body.linvel();
    let hardest = 0;
    b.run(1.5, () => {
      const v = b.body.linvel();
      hardest = Math.max(hardest, Math.hypot(v.x - last.x, v.y - last.y, v.z - last.z) / b.physics.dt / G);
      Object.assign(last, { x: v.x, y: v.y, z: v.z });
    });
    expect(hardest).toBeLessThan(9); // the engine alone would stop it within one tick: more than 16 g
    expect(b.car.noises.filter(({ what }) => what === 'bellyHit').length).toBeGreaterThan(0);
    expect(b.car.noises.filter(({ what }) => what === 'bellyHit').length).toBeLessThan(4);
    b.lock(2).car.gearbox.select('D');
    let slides = 0;
    b.run(9, () => { b.creep(0.7); if (b.car.steel!.force > 500) slides = Math.max(slides, b.car.steel!.speed); });
    expect(slides).toBeGreaterThan(0.3);
    expect(b.z).toBeGreaterThan(1.5);
  });

  it('may come down hard and scrape as much as it likes: that is what it is made for, no crash and no damage', async () => {
    for (const kind of BOTH) {
      const b = await Bench.create(kind, { build: (p) => { net(p, range(-6, 6), range(-6, 12), () => 0); fixed(p, block(0.3)); } });
      const { physics, car } = b;
      physics.step();
      const [crashes, damage, card] = [new Crashes(physics), new Damage(), new ScoreCard({ Damage: RULES.Damage })];
      const step = physics.step.bind(physics);
      physics.step = () => { crashes.beforeStep(car); step(); };
      b.put(0, 0, { lockers: 2 });
      const from = b.body.translation();
      b.body.setTranslation({ x: from.x, y: from.y + 0.15, z: from.z }, true);
      car.gearbox.select('D');
      b.tick();
      crashes.jump(); // as in the game: it has been put there, and has not flown
      let scraped = 0;
      b.run(9, () => {
        b.creep(0.7);
        crashes.afterStep(car, physics.dt);
        scraped += crashes.scraping.force * crashes.scraping.speed * physics.dt;
        expect(crashes.blows).toEqual([]);
        damage.update({ dt: physics.dt, crashes, signs: 0, vehicle: car } as unknown as Moment, card, () => {});
        crashes.clear();
      });
      expect(scraped, 'joules: it is heard').toBeGreaterThan(2000);
      expect(card.lost('Damage'), kind.id).toBe(0);
    }
  });
});

it('is put down in a field of rocks with all four wheels on them and none inside one, and hardly moves then', async () => {
  for (const kind of BOTH) for (const seed of [3, 6, 11]) {
    const ground = (x: number, z: number): number => 0.25 * x * ((seed % 3) - 1) + 0.15 * Math.sin(z * 0.9 + seed) * Math.cos(x * 0.7);
    const b = await Bench.create(kind, { height: ground, build: (p) => rocks(p, { many: 50, length: 24, sizes: [0.15, 0.45], seed, ground }) });
    b.physics.step();
    b.put(((seed * 0.37) % 1) - 0.5, 8 + (seed % 5) * 2, { turn: seed });
    b.input.handbrake = true;
    const at = [b.x, b.y, b.z] as const;
    b.tick();
    for (const w of b.car.chassis.wheels) expect(w.squash, `${kind.id} ${seed}`).toBeLessThan(0.06);
    b.run(2);
    expect(b.car.wheelsDown, `${kind.id} ${seed}`).toBe(4);
    expect(Math.hypot(b.x - at[0], b.y - at[1], b.z - at[2]), `${kind.id} ${seed}`).toBeLessThan(0.06);
  }
});

describe('advice', () => {
  const calm: OffroadState = { byHand: true, drive: '2H', lockers: 0, descent: false, tires: 'road', speed: 3, slope: 0, throttle: 0.3, brake: 0, paved: false, slides: 0, reined: false, held: false, hooked: false, righting: false };
  const hears = (now: Partial<OffroadState>, seconds: number): string[] => {
    const said: string[] = [];
    const advice = new OffroadAdvice((text) => said.push(text));
    for (let t = 0; t < seconds; t += 1 / 120) advice.tick(1 / 120, { ...calm, ...now });
    return said;
  };
  it('comes once, when something has gone on for a while, and names the key that helps', () => {
    expect(hears({}, 60)).toEqual([]);
    for (const [now, names] of [
      [{ slides: 3 }, /\{driveMode\} switches to 4H/], [{ slides: 0.6, speed: 0.1 }, /\{driveMode\} switches to 4H/], [{ drive: '4H', throttle: 0.8, speed: 0.5, slope: 0.3 }, /\{driveMode\} switches to 4L/],
      [{ drive: '4L', speed: 0, slides: 2, throttle: 0.5 }, /\{lockers\}/], [{ drive: '4L', speed: 0, reined: true, throttle: 0.5 }, /\{lockers\}/], [{ drive: '4L', speed: -0.8, reined: true, throttle: 1 }, /\{lockers\}/],
      [{ drive: '4L', brake: 0.3, slope: -0.3, throttle: 0 }, /\{hillDescent\}/], [{ drive: '4L', speed: 13 }, /Too fast for 4L/], [{ drive: '4H', paved: true, speed: 20 }, /not for pavement/], [{ tires: 'sand', paved: true, speed: 25 }, /\{tirePressure\}/],
    ] as const) {
      expect(hears(now, 60), String(names)).toHaveLength(1);
      expect(hears(now, 60)[0]).toMatch(names);
      expect(hears(now, 0.5)).toEqual([]);
      expect(hears({ ...now, byHand: false }, 60)).toEqual([]);
    }
  });

  it('in 2H tells whoever stands in ruts with his wheels turned, though traction control hardly lets them spin; and nobody who pulls away', async () => {
    for (const kind of BOTH) {
      const middle = kind.numbers.track.front / 2;
      const ruts = (x: number, z: number): number => 0.1 * z - 0.25 * (1 - smoothstep(0.2, 0.32, Math.abs(Math.abs(x) - middle)));
      const b = await Bench.create(kind, { surface: 'grass', build: (p) => net(p, range(-6, 6, 0.1), range(-12, 12), ruts), height: ruts });
      b.physics.step();
      b.put(0, 0, { drive: '2H' });
      Object.assign(b.input, KEYS, { throttle: 1, steer: 1 });
      b.run(2);
      const { x, z } = b;
      let fastest = 0;
      b.run(8, () => { fastest = Math.max(fastest, ...b.car.chassis.wheels.map((w) => w.slide)); });
      expect(Math.hypot(b.x - x, b.z - z), kind.id).toBeLessThan(0.3);
      expect(fastest, kind.id).toBeLessThan(1);
      expect(b.said, kind.id).toEqual(['The wheels are spinning. {driveMode} switches to 4H.']);

      const { t, car } = await drive(kind);
      car.setUp('2H');
      Object.assign(t.input, KEYS, { throttle: 1, brake: 0 });
      t.run(8);
      expect(t.said, kind.id).toEqual([]);
    }
  });

  it('does not tell anybody what he has done already', () => {
    expect(hears({ drive: '4L', speed: 0, slides: 2, throttle: 0.5, lockers: 1 }, 60)).toEqual([]);
    expect(hears({ drive: '4L', brake: 0.3, slope: -0.3, throttle: 0, descent: true }, 60)).toEqual([]);
    expect(hears({ drive: '4H', slides: 3, speed: 5 }, 60)).toEqual([]);
    expect(hears({ drive: '4L', reined: true, speed: 1.5, throttle: 0.5 }, 60)).toEqual([]); // it gets ahead
  });

  it('comes again for whoever is stuck anew after he has been put back or has used the winch, and is silent while that puts the vehicle back onto its wheels', () => {
    const said: string[] = [];
    const advice = new OffroadAdvice((text) => said.push(text));
    const sticks = (seconds: number, more: Partial<OffroadState> = {}): number => {
      for (let t = 0; t < seconds; t += 1 / 120) advice.tick(1 / 120, { ...calm, drive: '4H', throttle: 0.8, speed: 0.2, reined: true, ...more });
      return said.length;
    };
    expect(sticks(60), 'once').toBe(1);
    advice.placed();
    expect(sticks(60), 'and again after R').toBe(2);
    expect(sticks(5, { hooked: true, throttle: 0 })).toBe(2);
    expect(sticks(60), 'and after the winch').toBe(3);
    expect(new Set(said).size).toBe(1);
    advice.placed();
    expect(sticks(60, { hooked: true, righting: true, held: true }), 'on its side no gear helps, and nobody shall let go of the cable').toBe(3);
  });
});
