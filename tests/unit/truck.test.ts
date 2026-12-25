/** The truck on an endless flat track: does it do what real tractors with 53 ft trailers do? */
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import type { Truck } from '../../src/vehicles/Truck';
import { fill } from '../../tools/car/report';
import { KEYS, REAL, TestTrack } from '../../tools/car/TestTrack';
import { brakeInBend, leaveTrailer } from '../../tools/truck/measure';
import { SHEETS } from '../../tools/truck/report';
import { MPH, report } from './physicsRig';

const { truck: TRUCK, trailer: VAN } = PHYSICS;
const G = PHYSICS.world.gravity;
const LB = 4.448;
type Track = TestTrack<Truck>;
const wheels = (t: Track) => [...t.car.chassis.wheels, ...t.car.trailer.chassis.wheels];
const pounds = (t: Track): number => wheels(t).reduce((sum, w) => sum + w.load, 0) / LB;

describe('the test sheet', () => {
  for (const sheet of SHEETS) {
    it(`${sheet.title}: like real trucks`, async () => {
      for (const { what, unit, value, real: [low, high] } of await fill(sheet)) {
        expect(value, `${what}, ${unit}`).toBeGreaterThanOrEqual(low);
        expect(value, `${what}, ${unit}`).toBeLessThanOrEqual(high);
      }
    });
  }
});

describe('standing still', () => {
  it('weighs what was ordered, empty and full, and falls asleep where it was put', async () => {
    for (const [load, ordered] of [['empty', 35000], ['full', 80000]] as const) {
      const t = await TestTrack.truck(load);
      t.run(6);
      expect(Math.abs(pounds(t) / ordered - 1), load).toBeLessThan(0.005);
      expect(Math.hypot(t.x, t.z)).toBeLessThan(0.01);
      expect(t.car.bodies.every((b) => b.rigid.isSleeping()), `${load}: asleep`).toBe(true);
      const heights = t.car.bodies.map((b) => b.rigid.translation().y - b.restHeight);
      for (const h of heights) expect(Math.abs(h)).toBeLessThan(0.01);
    }
  });

  it('is held by the parking springs on a 20% grade, full, as the US brake rule asks', async () => {
    for (const grade of [0.2, -0.2]) {
      const t = await TestTrack.truck('full', { grade });
      t.run(1);
      const z = t.z;
      t.run(12);
      expect(Math.abs(t.z - z), `grade ${grade}`).toBeLessThan(0.05);
    }
  });

  it('goes on pumping air and cooling its drums while it sleeps', async () => {
    const t = await TestTrack.truck('full');
    t.run(4);
    expect(t.body.isSleeping()).toBe(true);
    t.car.brakes.vent(90);
    t.car.brakes.warm(300);
    t.run(60);
    expect(t.car.brakes.least).toBeGreaterThan(105);
    expect(t.car.brakes.hottest).toBeLessThan(299);
    expect(t.car.brakes.hottest).toBeGreaterThan(250);
  });
});

describe('the trailer', () => {
  const apart = new Vector3();

  it('hangs on a pivot that does not give: under braking, on hills and in bends the kingpin stays within a millimetre', async () => {
    const t = await TestTrack.truck('full');
    t.put(20);
    Object.assign(t.input, REAL);
    let most = 0;
    t.run(14, () => {
      t.input.steer = 0.06 * Math.sin(t.time * 1.5);
      Object.assign(t.input, { throttle: t.time % 6 < 3 ? 1 : 0, brake: t.time % 6 > 4 ? 0.7 : 0 });
      most = Math.max(most, t.car.hitch.apart(apart).length());
    });
    expect(most).toBeLessThan(0.001);
  });

  it('is let go and picked up again: the legs carry its nose, the tractor drives off alone, and backing up straight couples it', async () => {
    for (const load of ['empty', 'full'] as const) {
      const t = await TestTrack.truck(load);
      const { car } = t;
      const all = pounds(t);
      expect(car.command('trailer')).toContain('Uncoupling');
      expect(car.command('trailer')).toContain('still moving');
      t.run(3.5);
      expect(car.dash.truck.trailer).toBe('off');
      expect(t.said.at(-1)).toContain('Uncoupled');
      const stands = car.trailer.rigid.translation();
      leaveTrailerFrom(t, 12);
      // the tractor carries only itself, and the trailer has not moved
      const tractor = car.chassis.wheels.reduce((sum, w) => sum + w.load, 0);
      expect(tractor / (TRUCK.mass * G)).toBeCloseTo(1, 1);
      const now = car.trailer.rigid.translation();
      expect(Math.hypot(now.x - stands.x, now.y - stands.y, now.z - stands.z), `${load}: moved`).toBeLessThan(0.08);
      expect(car.tail).toBeLessThan(6);
      expect(car.hint).toMatch(/Kingpin \d+ ft back/);

      backUp(t);
      expect(car.dash.truck.trailer, `${load}: locked`).toBe('busy');
      t.input.brake = 0;
      t.run(4);
      expect(car.dash.truck.trailer).toBe('on');
      expect(t.said.at(-1)).toContain('Coupled');
      t.run(12);
      expect(pounds(t) / all).toBeCloseTo(1, 2);
      expect(car.hitch.apart(apart).length()).toBeLessThan(0.002);
      // and it comes along
      Object.assign(t.input, { throttle: 0.5, ...REAL });
      t.run(12);
      expect(Math.abs(car.hitch.angle)).toBeLessThan(0.02);
      expect(car.speed).toBeGreaterThan(2);
      expect(car.trailer.chassis.forward).toBeCloseTo(car.speed, 1);
    }
  });

  it('does not send the truck off when it has been picked up in a reverse selected by hand, and the pedal is still down', async () => {
    for (const controls of [REAL, KEYS]) {
      const t = await TestTrack.truck('empty');
      const { car } = t;
      car.command('trailer');
      t.run(3.5);
      leaveTrailerFrom(t, 8);
      car.command('shiftDown');
      Object.assign(t.input, { ...controls, brake: 0, throttle: 0.25 });
      t.until(() => car.dash.truck.trailer === 'on', 60);
      expect(car.dash.truck.trailer).toBe('on');
      t.run(5);
      expect([car.dash.selector, Math.abs(car.speed) < 0.05], 'with the pedal still down').toEqual(['P', true]);
      t.input.throttle = 0;
      t.run(0.1);
      t.input.throttle = 0.6;
      t.run(5);
      expect(car.speed, 'pressed anew').toBeGreaterThan(1);
    }
  });

  it('is only picked up when the kingpin meets the jaws, not beside them and not in passing', async () => {
    for (const [aside, coupled] of [[0.12, true], [-0.12, true], [0.45, false]] as const) {
      const t = await TestTrack.truck('empty');
      t.car.command('trailer');
      t.run(3.5);
      leaveTrailerFrom(t, 8);
      const at = t.body.translation();
      t.body.setTranslation({ x: at.x + aside, y: at.y, z: at.z }, true);
      backUp(t);
      expect(t.car.dash.truck.trailer !== 'off', `${aside} m aside`).toBe(coupled);
    }
  });

  it('cannot be let go on the move, or while it lies on its side', async () => {
    const t = await TestTrack.truck('full');
    t.put(5);
    t.run(0.5);
    expect(t.car.command('trailer')).toContain('Stop');
    expect(t.car.dash.truck.trailer).toBe('on');
    t.put(50 * MPH);
    t.until(() => t.car.upset, 15, () => { t.input.steer = 1; });
    t.input.steer = 0;
    t.run(12);
    expect(Math.abs(t.car.speed)).toBeLessThan(0.05);
    expect(t.car.command('trailer')).toBe('Not while the truck lies on its side');
    expect(t.car.dash.truck.trailer).toBe('on');
  });

  it('guides its driver: how far, to which side, when to go slower, and what to do after a miss', async () => {
    for (const aside of [1.2, -1.2, 0]) {
      const t = await TestTrack.truck('empty');
      const { car } = t;
      car.command('trailer');
      t.run(3.5);
      expect(car.hint, 'nothing to say while the kingpin is still in the plate').toBeNull();
      const z = t.z;
      t.until(() => t.z - z > 9, 20, () => { t.input.throttle = 1; });
      expect(car.speed).toBeGreaterThan(2.5);
      expect(car.hint, 'not while the tractor drives away').toBeNull();
      leaveTrailerFrom(t, 1);
      const at = t.body.translation();
      t.body.setTranslation({ x: at.x + aside, y: at.y, z: at.z }, true); // +x is to the left of the driver, who looks along +z
      t.run(0.2);
      expect(car.hint).toMatch(aside === 0 ? /^Kingpin \d+ ft back, straight behind you$/ : aside > 0 ? /^Kingpin \d+ ft back, 4 ft toward the passenger's side$/ : /^Kingpin \d+ ft back, 4 ft toward the driver's side$/);
      const rush = (away: number) => {
        t.body.setTranslation({ x: at.x + aside, y: at.y, z: t.body.translation().z + car.hitch.apart(new Vector3()).z + away }, true);
        t.body.setLinvel({ x: 0, y: 0, z: -2.5 }, true);
        for (const w of car.chassis.wheels) w.spin = -2.5 / TRUCK.wheels.radius;
        t.run(0.1);
        return car.hint;
      };
      expect(rush(20), 'far away it may go that fast').toMatch(/^Kingpin 65 ft back/);
      expect(car.hint).not.toContain('Slower');
      expect(rush(4)).toMatch(/ Slower!$/);
      if (aside === 0) continue;
      Object.assign(t.input, KEYS);
      t.input.brake = 1;
      t.run(2);
      t.input.brake = 0;
      t.run(0.5);
      t.input.brake = 1; // pressed again after stopping: backwards
      t.until(() => !/^Kingpin/.test(car.hint!), 60);
      expect(car.hint).toBe('You missed the kingpin. Pull ahead and line up again.');
      expect(car.dash.truck.trailer).toBe('off');
      // a driver who has turned round and comes back has the kingpin ahead too, but has missed nothing
      t.input.brake = 0;
      for (const ahead of [30, 5]) {
        t.body.setTranslation({ x: at.x + 4, y: at.y, z: t.body.translation().z + car.hitch.apart(new Vector3()).z - ahead }, true);
        t.body.setLinvel({ x: 0, y: 0, z: 1 }, true);
        t.run(0.1);
        expect(car.hitch.apart(new Vector3()).z).toBeCloseTo(ahead, 0);
        expect(car.hint, `the kingpin is ${ahead} m ahead`).toBeNull();
      }
    }
  });

  function leaveTrailerFrom(t: Track, far: number): void {
    Object.assign(t.input, REAL);
    const z = t.z;
    t.until(() => t.z - z > far, 40, () => { t.input.throttle = t.car.speed < 1.6 ? 0.4 : 0; });
    Object.assign(t.input, { throttle: 0, brake: 0.5 });
    t.run(3);
    t.input.brake = 0;
    t.run(0.5);
  }

  function backUp(t: Track): void {
    const { car } = t;
    t.input.brake = 1;
    t.until(() => car.dash.truck.trailer !== 'off' || car.hitch.apart(apart).z > 0.4, 60, () => {
      // in reverse the brake drives, and the throttle brakes
      Object.assign(t.input, { brake: car.speed > -0.8 ? 0.35 : 0, throttle: car.speed < -1 ? 0.2 : 0 });
    });
    Object.assign(t.input, { brake: 0, throttle: 0 });
  }
});

describe('driven too fast', () => {
  it('rolls over fully loaded when the wheel is held over, and stays up empty', async () => {
    for (const [load, mph, over] of [['full', 40, true], ['full', 60, true], ['empty', 45, false], ['full', 15, false], ['full', 25, false]] as const) {
      const t = await TestTrack.truck(load);
      t.put(mph * MPH);
      t.run(1);
      t.until(() => t.car.upset, 10, () => Object.assign(t.input, { steer: 1, throttle: t.mph < mph ? 1 : 0 }));
      expect(t.car.upset, `${load} at ${mph} mph`).toBe(over);
      if (!over) continue;
      // it takes its tractor along, slides to a stop on its side and stays there
      t.input.throttle = 0;
      t.run(12);
      expect(t.car.upset).toBe(true);
      expect(Math.abs(t.car.speed)).toBeLessThan(0.3);
      expect(t.body.isEnabled()).toBe(true);
    }
  });

  it('stands as tall as before when it is put back on the road afterwards', async () => {
    const t = await TestTrack.truck('full');
    t.run(1);
    const heights = () => t.car.bodies.map((b) => b.rigid.translation().y);
    const before = heights();
    t.put(50 * MPH);
    t.until(() => t.car.upset, 15, () => { t.input.steer = 1; });
    t.input.steer = 0;
    t.run(20); // its wheels hang in the air, and the air springs lose their air
    t.put();
    t.run(1);
    heights().forEach((y, i) => expect(Math.abs(y - before[i]!)).toBeLessThan(0.01));
  });

  it('jackknifes empty when the drive wheels lock in a bend, and anti-lock control prevents that', async () => {
    const [off, on] = [await brakeInBend('empty', 50, 220, 45, false), await brakeInBend('empty', 50, 220, 45)];
    report(`braking at 45 psi in a bend at 50 mph, empty: folds by ${off.toFixed(0)} degrees without anti-lock, by ${on.toFixed(0)} with it`);
    expect(off).toBeGreaterThan(80);
    expect(off).toBeLessThan(125); // the cab has hit the trailer
    expect(on).toBeLessThan(5);
  });
});

describe('with keys', () => {
  it('jackknifes the way docs/TRUCK.md says: empty, X, 45 mph, steering, S for two seconds', async () => {
    const folds = async (aids: boolean) => {
      const t = await TestTrack.truck('empty');
      t.put(45 * MPH);
      if (!aids) t.car.command('antiLock');
      t.input.steer = 1;
      t.run(1);
      t.input.brake = 1;
      t.run(2);
      t.input.brake = 0;
      let most = 0;
      t.run(6, () => { most = Math.max(most, Math.abs(t.car.hitch.angle)); });
      return (most * 180) / Math.PI;
    };
    expect(await folds(false)).toBeGreaterThan(90);
    expect(await folds(true)).toBeLessThan(45);
  });

  it('starts, stops, backs up slowly and goes forward again', async () => {
    const t = await TestTrack.truck('full');
    t.run(1);
    t.input.throttle = 1;
    expect(t.until(() => t.mph > 20, 30)).toBeLessThan(15);
    Object.assign(t.input, { throttle: 0, brake: 1 });
    t.until(() => t.car.speed < 0.05, 20);
    t.run(1.5);
    expect(t.car.dash.selector, 'holding S on only stops it').toBe('D');
    t.input.brake = 0;
    t.run(0.5);
    const z = t.z;
    t.run(5);
    expect(Math.abs(t.z - z), 'stays put').toBeLessThan(0.02);
    t.input.brake = 1;
    t.run(12);
    expect(t.car.dash.selector).toBe('R');
    expect(t.mph).toBeLessThan(-2);
    expect(t.mph).toBeGreaterThan(-4);
    Object.assign(t.input, { brake: 0, throttle: 1 });
    expect(t.until(() => t.mph > 2, 15)).toBeLessThan(8);
    expect(t.car.dash.selector).toBe('D');
  });

  it('a tap on S is gentle and holding it is an emergency stop', async () => {
    const hardest = async (seconds: number) => {
      const t = await TestTrack.truck('full');
      t.put(20);
      t.run(0.5);
      let most = 0;
      let smooth = 0;
      let v = t.car.speed;
      const start = t.time;
      t.run(3, () => {
        t.input.brake = t.time - start < seconds ? 1 : 0;
        smooth += ((v - t.car.speed) / t.physics.dt / G - smooth) * 0.05;
        most = Math.max(most, smooth);
        v = t.car.speed;
      });
      return most;
    };
    const [tap, press, hold] = [await hardest(0.15), await hardest(0.6), await hardest(2)];
    report(`S for 0.15, 0.6 and 2 s slows the full truck by up to ${tap.toFixed(2)}, ${press.toFixed(2)} and ${hold.toFixed(2)} g`);
    expect(tap).toBeLessThan(0.15);
    expect(press).toBeGreaterThan(tap + 0.05);
    expect(hold).toBeGreaterThan(0.5);
  });

  it('short presses of S add up: they keep the full truck at its speed down a long hill', async () => {
    const t = await TestTrack.truck('full', { grade: -0.06 });
    t.put(28 * MPH);
    let [next, until, fastest] = [0, -1, 0];
    t.run(60, () => {
      if (t.time >= next && t.mph > 28) [until, next] = [t.time + 0.3, t.time + 0.9];
      t.input.brake = t.time < until ? 1 : 0;
      fastest = Math.max(fastest, t.mph);
    });
    expect(fastest).toBeLessThan(31);
    expect(t.mph).toBeGreaterThan(22);
    expect(t.car.brakes.popped).toBe(false);
  });

  it('the wheel turns at a human pace, further when slow than when fast', async () => {
    const after = async (mph: number, seconds: number) => {
      const t = await TestTrack.truck('empty');
      t.put(mph * MPH);
      t.input.steer = 1;
      t.run(seconds);
      return Math.abs(t.car.steering.angle);
    };
    expect(await after(3, 0.3)).toBeLessThan(0.25);
    expect(await after(3, 2.5)).toBeGreaterThan(0.7);
    expect(await after(55, 0.8)).toBeLessThan(0.05);
    // a key that stays down asks for more and more: enough to tip the truck over, but not at town speeds
    expect(await after(55, 2.5)).toBeGreaterThan(0.08);
    expect(await after(55, 2.5)).toBeLessThan(0.12);
  });

  it('a short press steers gently again after a long one', async () => {
    const most = async (before: number) => {
      const t = await TestTrack.truck('empty');
      t.put(50 * MPH);
      t.input.steer = 1;
      t.run(before);
      t.input.steer = 0;
      t.run(3);
      t.input.steer = 1;
      let angle = 0;
      t.run(0.5, () => { angle = Math.max(angle, Math.abs(t.car.steering.angle)); });
      return angle;
    };
    expect((await most(1.6)) / (await most(0))).toBeLessThan(1.3);
  });
});

describe('the gauges', () => {
  it('show the air that the pedal sends to the brakes, and none while the truck is only parked', async () => {
    const t = await TestTrack.truck('full');
    const { air } = t.car.dash.truck;
    t.run(1);
    expect(air.applied).toBeLessThan(0.5);
    t.put(20);
    Object.assign(t.input, { ...REAL, brake: 0.89 });
    t.run(1);
    expect(air.applied).toBeCloseTo(35, 0);
  });

  it('show no wheel that spins any more once X has switched the help off', async () => {
    const t = await TestTrack.truck('empty', { surface: 'gravel' });
    const { lamps } = t.car.dash;
    t.input.throttle = 1;
    expect(t.until(() => lamps.stability, 10), 'traction control at work').toBeLessThan(10);
    t.car.command('antiLock');
    t.run(0.1);
    expect(lamps).toMatchObject({ stability: false, antiLockOff: true });
  });

  it('stay as they are when somebody looks for the switch that only the car has', async () => {
    const t = await TestTrack.truck('empty');
    t.run(0.1);
    const { selector, lamps } = structuredClone(t.car.dash);
    expect(t.car.command('stability')).toBe('Only the car has that');
    t.run(0.1);
    expect(t.car.dash).toMatchObject({ selector, lamps });
  });

  it('leave out the brakes of a trailer that was left behind', async () => {
    const t = await TestTrack.truck('full');
    const { truck: dash } = t.car.dash;
    t.run(0.5);
    expect(dash.drum, 'brakes that have been in use before').toBeCloseTo(150, -1);
    t.car.command('trailer');
    t.run(3.5);
    t.car.brakes.heats.forEach((_, i) => { if (i > 5) t.car.brakes.warm(300, i); });
    t.input.throttle = 0.5;
    t.run(0.5);
    expect(dash.drum).toBeLessThan(155);
    t.put();
    t.run(0.1);
    expect(dash.drum, 'and count them again when it is back').toBeGreaterThan(560);
  });
});

describe('advice for the driver', () => {
  it('points out the engine brake on a long hill, and warns of a bend before the trailer tips over', async () => {
    const hill = await TestTrack.truck('full', { grade: -0.055 });
    hill.put(12);
    Object.assign(hill.input, REAL);
    hill.run(9, () => { hill.input.brake = hill.car.speed > 12 ? 0.5 : 0.2; });
    expect(hill.said).toEqual(['Long downhill: {engineBrake} switches on the engine brake and saves your brakes.']);

    const bend = await TestTrack.truck('full');
    bend.put(48 * MPH);
    Object.assign(bend.input, REAL);
    let warned = Infinity;
    const over = bend.until(() => bend.car.upset, 40, () => {
      Object.assign(bend.input, { throttle: bend.mph < 48 ? 1 : 0.2, steer: Math.min(0.5, bend.time * 0.012) }); // tighter and tighter
      if (bend.said.length) warned = Math.min(warned, bend.time);
    });
    report(`a bend that gets tighter, 48 mph, full: warned after ${warned.toFixed(1)} s, on its side after ${over.toFixed(1)} s`);
    expect(over).toBeLessThan(40);
    expect(over - warned).toBeGreaterThan(1.5);
    expect(bend.said[0]).toContain('Too fast for this bend');
    bend.run(0.1);
    expect(bend.car.hint).toBe('Too fast for that bend.');
  });
});

describe('hot brakes', () => {
  it('are told to the driver once, when they begin to fade, and again only after they have cooled', async () => {
    const t = await TestTrack.truck('full', { grade: -0.06 });
    t.put(15);
    Object.assign(t.input, REAL);
    const told = () => t.said.filter((s) => s.includes('hot')).length;
    const { truck: dash } = t.car.dash;
    expect(dash.fades).toBeGreaterThan(340);
    expect(dash.half).toBeGreaterThan(dash.fades + 50);
    const roll = (seconds: number) => t.run(seconds, () => { t.input.brake = t.car.speed > 15 ? 0.5 : 0.3; });
    for (let k = 0; k < 4; k++) t.car.command('engineBrake'); // on and off again: this driver knows about it
    t.car.brakes.warm(150);
    roll(5);
    expect(told()).toBe(0);
    expect(t.car.dash.lamps.hotBrakes).toBe(false);
    t.car.brakes.warm(260);
    roll(5);
    expect(t.car.dash.lamps.hotBrakes).toBe(true);
    expect(told()).toBe(1);
    t.car.brakes.warm(215);
    roll(1);
    t.car.brakes.warm(260);
    roll(1);
    expect(told(), 'not again while they are still hot').toBe(1);
    t.car.brakes.warm(100);
    roll(5);
    t.car.brakes.warm(260);
    roll(1);
    expect(told()).toBe(2);
  });
});

describe('running out of air', () => {
  it('warns first, then the parking springs stop the truck, and it can go on when the tanks are full again', async () => {
    const t = await TestTrack.truck('full');
    const { brakes, dash } = t.car;
    t.put(20);
    t.run(1);
    expect(dash.lamps.lowAir).toBe(false);
    brakes.vent(55);
    t.input.brake = 0.2; // the pedal costs air as well
    Object.assign(t.input, REAL);
    t.run(0.3);
    expect(dash.lamps.lowAir).toBe(true);
    expect(brakes.popped).toBe(false);
    brakes.vent(TRUCK.brakes.parking.pops - 1);
    expect(t.until(() => Math.abs(t.car.speed) < 0.1, 30)).toBeLessThan(15);
    expect(brakes.popped).toBe(true);
    expect(dash.lamps.parkingBrake).toBe(true);
    expect(t.said.at(-1)).toContain('Out of air');
    // the throttle does not move it, but makes the engine pump faster
    const z = t.z;
    const refill = (throttle: number) => {
      brakes.vent(TRUCK.brakes.parking.pops - 1);
      Object.assign(t.input, { brake: 0, throttle });
      t.run(0.5);
      expect(t.car.hint).toMatch(/^Out of air: \d\d psi\. Hold \{throttle\} until it is 65\.$/);
      return t.until(() => brakes.ready, 180);
    };
    const [idling, revving] = [refill(0), refill(1)];
    report(`out of air: there is enough again after ${idling.toFixed(0)} s, with the throttle down after ${revving.toFixed(0)}`);
    expect(idling).toBeLessThan(120);
    expect(revving).toBeLessThan(40);
    // it does not drive off by itself: the pedal has to be let go and pressed again
    t.run(3);
    expect(t.car.hint).toContain('Let go of {throttle}');
    t.input.throttle = 0;
    t.run(3);
    expect(t.car.hint).toBe('The air is back. Press {throttle} to drive on.');
    expect(brakes.popped).toBe(true);
    expect(Math.abs(t.z - z)).toBeLessThan(0.05);
    t.input.throttle = 1;
    t.run(0.1);
    expect(brakes.popped).toBe(false);
    expect(t.car.hint).toBeNull();
    // and off it goes, with a lurch but not like a shot; the springs take some air, but not so much that the warning comes on again
    let least = Infinity;
    const air = () => { least = Math.min(least, brakes.least); };
    t.run(1, air);
    expect(t.mph).toBeLessThan(4);
    t.run(11, air);
    expect(t.mph).toBeGreaterThan(8);
    expect(least).toBeGreaterThan(TRUCK.brakes.warning + 1);
  });
});

describe('without a trailer', () => {
  it('backs up faster than with one, but slowly near the kingpin', async () => {
    const t = await TestTrack.truck('empty');
    const fastest = (seconds: number, near: number) => {
      let mph = 0;
      t.input.brake = 1;
      t.until(() => t.car.dash.truck.trailer === 'off' && t.car.hitch.apart(new Vector3()).length() < near, seconds, () => { mph = Math.max(mph, -t.mph); });
      t.input.brake = 0;
      return mph;
    };
    t.run(0.5);
    expect(fastest(10, 0)).toBeLessThan(4);
    t.put();
    t.car.command('trailer');
    t.run(3.5);
    t.input.throttle = 1;
    t.until(() => t.car.hitch.apart(new Vector3()).length() > 45, 40);
    Object.assign(t.input, { throttle: 0, brake: 1 });
    t.until(() => Math.abs(t.car.speed) < 0.05, 15);
    t.input.brake = 0;
    t.run(0.5);
    expect(fastest(40, 13)).toBeGreaterThan(4.5);
    t.input.brake = 1;
    t.until(() => t.car.hitch.apart(new Vector3()).length() < 6, 20);
    expect(fastest(20, 1)).toBeLessThan(4);
  });

  it('drives like a big car: quicker, and it stops short', async () => {
    const t = await TestTrack.truck('full');
    leaveTrailer(t);
    Object.assign(t.input, { throttle: 1, ...REAL });
    const start = t.time;
    t.until(() => t.mph >= 40, 40);
    expect(t.time - start).toBeLessThan(16);
    expect(t.car.trailer.rigid.isSleeping()).toBe(true);
    expect(t.car.bodies).toHaveLength(2);
    // the trailer is frozen when it is far behind, and still there
    t.run(10);
    expect(t.car.trailer.rigid.isEnabled()).toBe(false);
    expect(VAN.loads.full.mass).toBeGreaterThan(20000);
  });
});
