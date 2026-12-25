import { describe, expect, it, vi } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { shifts } from '../../tools/car/measure';
import { KEYS, REAL, TestTrack } from '../../tools/car/TestTrack';
import { repeat } from './helpers';
import { MPH, report } from './physicsRig';

vi.mock('../../src/config/physics', async (original) => (await import('./deliveredCar')).withDeliveredCar(original));

const { engine, gearbox } = PHYSICS.sedan;

describe('the automatic', () => {
  it('goes up through the gears, later the further the pedal is down', async () => {
    const [light, full] = [await shifts(0.3), await shifts(1)];
    report(`light foot: ${light.join(', ')} mph; floored: ${full.join(', ')} mph`);
    const speed = (list: string[], k: number) => Number(list[k]!.split(' ').at(-1));
    for (const k of [0, 1, 2]) expect(speed(full, k)).toBeGreaterThan(speed(light, k) * 1.8);
    expect(light.length).toBeGreaterThan(4);
  });

  it('settles in a high gear at a steady speed, and drops several gears at once when floored', async () => {
    const t = await TestTrack.create();
    t.put(55 * MPH);
    Object.assign(t.input, REAL);
    t.run(8, () => { t.input.throttle = Math.max(0, (55 - t.mph) * 0.2 + 0.12); });
    const cruising = t.car.dash.gear;
    expect(cruising).toBeGreaterThanOrEqual(6);
    let changes = 0;
    let gear = cruising;
    t.input.throttle = 1;
    t.run(1, () => { if (t.car.dash.gear !== gear) { changes++; gear = t.car.dash.gear; } });
    expect(gear).toBeLessThanOrEqual(cruising - 2);
    expect(changes).toBeLessThanOrEqual(2);
    expect(t.car.dash.rpm).toBeGreaterThan(3500);
  });

  it('helps on the way down: after braking on a descent it holds a lower gear', async () => {
    const roll = async (brake: boolean) => {
      const t = await TestTrack.create({ grade: -0.07 });
      t.put(40 * MPH);
      Object.assign(t.input, REAL);
      if (brake) t.run(2, () => { t.input.brake = t.mph > 38 ? 0.15 : 0; });
      t.input.brake = 0;
      t.run(4);
      return { gear: t.car.dash.gear, pull: -t.car.chassis.accelerating };
    };
    const [free, braked] = [await roll(false), await roll(true)];
    expect(braked.gear).toBeLessThan(free.gear);
    expect(braked.pull).toBeGreaterThan(free.pull);
  });

  it('changes up without a shove', async () => {
    for (const [pedal, speed] of [[0.3, 9], [1, 20]] as const) {
      const t = await TestTrack.create();
      t.put(speed);
      Object.assign(t.input, { ...REAL, throttle: pedal });
      t.run(1.5);
      const gear = t.car.dash.gear;
      let before = 0;
      t.until(() => { if (t.car.dash.gear === gear) before = t.car.chassis.accelerating; return t.car.dash.gear > gear; }, 20);
      let most = 0;
      t.run(0.5, () => { most = Math.max(most, t.car.chassis.accelerating); });
      expect(most / before, `pedal ${pedal}, up from ${gear}`).toBeLessThan(1.4);
    }
  });

  it('does not hold the car back before a kick-down', async () => {
    for (const controls of [REAL, KEYS]) {
      for (const mph of [18, 25, 45, 60]) {
        const t = await TestTrack.create();
        t.put(mph * MPH);
        Object.assign(t.input, REAL);
        t.run(6, () => { t.input.throttle = Math.max(0, (mph - t.mph) * 0.2 + 0.12); });
        Object.assign(t.input, { ...controls, throttle: 1 });
        t.run(3, () => expect(t.car.chassis.accelerating / 9.81, `${mph} mph`).toBeGreaterThan(-0.06));
        expect(t.mph).toBeGreaterThan(mph + 1.5);
        t.run(3);
        expect(t.mph).toBeGreaterThan(mph + 8); // by now the gear is there, with a key too
      }
    }
  });

  it('letting go of the pedal never makes the car faster', async () => {
    for (const mph of [20, 30, 50, 65]) {
      const t = await TestTrack.create();
      Object.assign(t.input, { ...REAL, throttle: 1 });
      t.until(() => t.mph >= mph, 30);
      t.input.throttle = 0;
      t.run(0.5); // the engine needs a moment to notice
      const speed = t.car.speed;
      t.run(3, () => expect(t.car.speed, `${mph} mph`).toBeLessThan(speed + 0.25));
    }
  });

  it('changes up in a bend too when the engine runs out of breath', async () => {
    for (const radius of [30, 80, 150]) {
      const t = await TestTrack.create();
      Object.assign(t.input, { ...REAL, throttle: 1 });
      let highest = 0;
      t.run(12, () => {
        const v = t.car.speed;
        t.input.steer = t.car.handling.steerFor(1 / radius, Math.min(8, (v * v) / radius));
        highest = Math.max(highest, t.car.dash.rpm);
      });
      expect(highest, `circle of ${radius} m`).toBeLessThan(engine.limitRpm);
      expect(t.car.dash.gear).toBeGreaterThan(1);
    }
  });

  it('never hangs at the limiter, even if the settings ask for changes above it', async () => {
    const before = gearbox.shiftUp.map((p) => [...p] as [number, number]);
    try {
      gearbox.shiftUp.at(-1)![1] = engine.limitRpm + 500;
      const t = await TestTrack.create();
      Object.assign(t.input, { ...REAL, throttle: 1 });
      t.run(10);
      expect(t.car.dash.gear).toBeGreaterThan(1);
    } finally { gearbox.shiftUp.splice(0, before.length, ...before); }
  });

  it('changes up in time after a kick-down out of a slow bend', async () => {
    for (const mph of [15, 18, 20, 22, 25]) {
      for (const wait of [0, 1, 3]) {
        const t = await TestTrack.create();
        t.put(45 * MPH);
        t.input.brake = 1;
        repeat(() => t.run(0.05), () => t.mph <= mph);
        t.input.brake = 0;
        t.run(wait);
        t.input.throttle = 1;
        const gears = new Set<number>();
        let hanging = 0;
        t.run(9, () => {
          gears.add(t.car.dash.gear);
          if (t.car.dash.rpm > engine.limitRpm - engine.limiterBand - 50) hanging++;
        });
        expect(hanging / PHYSICS.world.ticksPerSecond, `seconds at the limiter, from ${mph} mph after ${wait} s`).toBeLessThan(0.2);
        expect(gears.size).toBeGreaterThan(1);
      }
    }
  });

  it('keeps the engine alive when the car rolls backwards in Drive', async () => {
    const t = await TestTrack.create();
    t.put(-15);
    t.car.gearbox.reset('D', 0);
    Object.assign(t.input, { ...REAL, throttle: 1 });
    t.run(2, () => expect(t.car.dash.rpm).toBeGreaterThan(engine.idleRpm * 0.85));
  });

  it('stays calm when a key holds the speed: a tap changes nothing, and longer presses do not make the engine howl', async () => {
    for (const mph of [30, 45, 55]) {
      const t = await TestTrack.create();
      t.put(mph * MPH);
      Object.assign(t.input, REAL);
      t.run(8, () => { t.input.throttle = Math.max(0, (mph - t.mph) * 0.2 + 0.12); });
      const cruising = t.car.dash.gear;
      Object.assign(t.input, { ...KEYS, throttle: 1 });
      t.run(0.2, () => expect(t.car.dash.gear).toBe(cruising));
      t.input.throttle = 0;
      t.run(1, () => expect(t.car.dash.gear).toBe(cruising));

      // a player who presses W when 1 mph too slow and lets go when a little too fast, both a quarter of a second late
      const late: number[] = Array(30).fill(0);
      let gear = cruising;
      let changes = 0;
      let highest = 0;
      let press = 0;
      t.run(60, () => {
        if (t.mph < mph - 1) press = 1;
        else if (t.mph > mph + 0.5) press = 0;
        late.push(press);
        t.input.throttle = late.shift()!;
        if (t.car.dash.gear !== gear) changes++;
        gear = t.car.dash.gear;
        highest = Math.max(highest, t.car.dash.rpm);
      });
      report(`holding ${mph} mph with W: ${changes} gear changes a minute, at most ${highest.toFixed(0)} rpm`);
      expect(changes, `${mph} mph`).toBeLessThan(25);
      expect(highest, `${mph} mph`).toBeLessThan(3000);
    }
  });

  it('does not hunt on a hill: it keeps a gear that can carry the car', async () => {
    for (const mph of [45, 55]) {
      const t = await TestTrack.create({ grade: 0.07 });
      t.put(mph * MPH);
      Object.assign(t.input, REAL);
      // a driver whose speed wanders a little
      const drive = () => { t.input.throttle = Math.min(1, Math.max(0, (mph + 1.5 * Math.sin(t.time * 0.6) - t.mph) * 0.12 + 0.38)); };
      t.run(8, drive);
      let gear = t.car.dash.gear;
      let changes = 0;
      t.run(40, () => { drive(); if (t.car.dash.gear !== gear) changes++; gear = t.car.dash.gear; });
      expect(changes, `${mph} mph`).toBeLessThanOrEqual(2);
      expect(t.mph).toBeGreaterThan(mph - 3);
    }
  });

  it('creeps at idle, and does not stall when the brake holds it', async () => {
    const t = await TestTrack.create();
    Object.assign(t.input, { ...REAL, throttle: 0.2 });
    t.run(0.6);
    t.input.throttle = 0;
    t.run(10);
    expect(t.mph).toBeGreaterThan(2.5);
    t.input.brake = 0.4;
    t.run(5);
    expect(Math.abs(t.mph)).toBeLessThan(0.05);
    expect(t.car.dash.rpm).toBeGreaterThan(engine.idleRpm * 0.85);
  });
});

describe('shifting by hand', () => {
  it('E and Q take over for a while, and as long as the foot is off the pedal', async () => {
    const t = await TestTrack.create();
    t.put(40 * MPH);
    Object.assign(t.input, REAL);
    t.run(1);
    const gear = t.car.dash.gear;
    expect(t.car.command('shiftDown')).toMatch(/by hand/);
    t.run(0.5);
    expect(t.car.dash.selector).toBe('M');
    expect(t.car.dash.gear).toBe(gear - 1);
    expect(t.car.command('shiftUp')).toBeNull();
    t.run(0.1);
    t.input.throttle = 0.3;
    t.run(gearbox.handBack - 1, () => expect(t.car.dash.gear).toBe(gear));
    expect(t.car.command('shiftDown')).toBeNull(); // counts anew
    t.run(gearbox.handBack - 1);
    expect(t.car.dash.selector).toBe('M');
    t.run(2);
    expect(t.car.dash.selector).toBe('D');
    // rolling with a gear chosen to hold the car back
    t.put(40 * MPH);
    t.input.throttle = 0;
    t.car.command('shiftDown');
    t.run(gearbox.handBack + 2);
    expect(t.car.dash.selector).toBe('M');
  });

  it('E and Q never leave the engine howling: not when flooring it, and not when setting off after a stop or in reverse', async () => {
    for (const between of ['nothing', 'a stop', 'reversing'] as const) {
      const t = await TestTrack.create();
      t.input.throttle = 1;
      t.until(() => t.mph > 31, 10);
      t.input.throttle = 0;
      t.run(0.5);
      t.car.command('shiftDown');
      expect(t.car.gearbox.lent).toBe(true);
      if (between !== 'nothing') {
        t.input.brake = 1;
        t.until(() => t.car.speed < 0.05, 10);
        t.input.brake = 0;
        t.run(1);
        t.input.brake = between === 'reversing' ? 1 : 0;
        t.run(2);
        t.input.brake = 0;
      }
      t.input.throttle = 1;
      let hanging = 0;
      t.run(10, () => { if (t.car.dash.rpm > engine.limitRpm - engine.limiterBand - 50) hanging++; });
      expect(hanging / PHYSICS.world.ticksPerSecond, `seconds at the limiter after ${between}`).toBeLessThan(0.2);
      expect(t.mph, between).toBeGreaterThan(55);
    }
  });

  it('T keeps it manual, also after E or Q, and T again gives it back to the automatic', async () => {
    const t = await TestTrack.create();
    Object.assign(t.input, { ...REAL, throttle: 0.3 });
    for (const first of [null, 'shiftDown'] as const) {
      t.put(40 * MPH);
      t.run(1);
      if (first) t.car.command(first);
      expect(t.car.command('gearbox')).toMatch(/Manual shifting/);
      t.run(gearbox.handBack + 2);
      expect(t.car.dash.selector).toBe('M');
      expect(t.car.command('gearbox')).toMatch(/Automatic/);
      t.run(0.1);
      expect(t.car.dash.selector).toBe('D');
    }
  });

  it('a refused gear leaves the automatic in charge', async () => {
    const t = await TestTrack.create();
    t.put(60 * MPH);
    t.run(0.2);
    let refused: string | null = null;
    for (let k = 0; k < 8 && !refused?.startsWith('Too'); k++) refused = t.car.command('shiftDown');
    expect(refused).toMatch(/Too fast/);
    t.put(75 * MPH);
    t.run(0.2);
    expect(t.car.dash.gear).toBe(gearbox.ratios.length);
    expect(t.car.command('shiftUp')).toMatch(/highest/);
    t.run(0.1);
    expect(t.car.dash.selector).toBe('D');
    t.put(4 * MPH);
    t.input.throttle = 0.3;
    t.run(0.1);
    expect(t.car.command('shiftUp')).toMatch(/Too slow/);
    expect(t.car.command('shiftDown')).toMatch(/lowest/);
    t.run(0.1);
    expect(t.car.dash.selector).toBe('D');
  });

  it('stays in gear at the limiter, and does not over-rev the engine on the way down', async () => {
    const t = await TestTrack.create();
    t.run(0.1);
    t.car.command('gearbox');
    t.input.throttle = 1;
    let highest = 0;
    t.run(9, () => { highest = Math.max(highest, t.car.dash.rpm); });
    expect(t.car.dash.gear).toBe(1);
    expect(highest).toBeGreaterThan(engine.redline);
    expect(highest).toBeLessThan(engine.limitRpm + 150);
    t.put(75 * MPH);
    t.car.command('gearbox');
    t.run(0.2);
    let refused = 0;
    for (let k = 0; k < 8; k++) {
      if (t.car.command('shiftDown')) refused++;
      t.run(0.4, () => { highest = Math.max(highest, t.car.dash.rpm); });
    }
    expect(refused).toBeGreaterThan(1);
    expect(t.car.dash.gear).toBeGreaterThanOrEqual(3);
    expect(highest).toBeLessThan(engine.limitRpm + 150);
  });

  it('goes down a gear without a jerk when the foot is off the pedal', async () => {
    for (const [mph, from] of [[45, 3], [60, 4], [35, 4]] as const) {
      const t = await TestTrack.create();
      t.put(mph * MPH);
      t.car.command('gearbox');
      t.run(0.1);
      repeat(() => {
        t.car.command(t.car.dash.gear > from ? 'shiftDown' : 'shiftUp');
        t.run(0.5);
      }, () => t.car.dash.gear === from, 20);
      t.run(1.5);
      const speed = t.car.speed;
      t.car.command('shiftDown');
      t.run(1.5, () => expect(-t.car.chassis.accelerating / 9.81, `${mph} mph, down from ${from}`).toBeLessThan(0.3));
      expect(t.car.speed).toBeLessThan(speed - 0.4); // but it does slow the car
    }
  });

  it('goes down by itself when the car gets too slow for the gear', async () => {
    const t = await TestTrack.create();
    t.put(45 * MPH);
    t.car.command('gearbox');
    t.input.brake = 0.3;
    Object.assign(t.input, { ...REAL });
    t.until(() => t.car.speed < 0.1, 20);
    expect(t.car.dash.selector).toBe('M');
    expect(t.car.dash.gear).toBe(1);
  });

  it('says no to a gear that is too high for the speed, instead of taking it and going back at once', async () => {
    const t = await TestTrack.create();
    t.car.command('gearbox');
    t.input.throttle = 0.3;
    t.until(() => t.mph > 5, 5);
    const seen = new Set<number>();
    expect(t.car.command('shiftUp')).toMatch(/Too slow/);
    t.run(0.5, () => seen.add(t.car.dash.gear));
    expect([...seen]).toEqual([1]);
    t.until(() => t.mph > 15, 5);
    expect(t.car.command('shiftUp')).toBeNull();
    t.run(0.5);
    expect(t.car.dash.gear).toBe(2);
  });

  it('has as many gears as the settings say', async () => {
    const t = await TestTrack.create();
    t.put(50);
    t.car.command('gearbox');
    for (let k = 0; k < 12; k++) { t.car.command('shiftUp'); t.run(0.3); }
    expect(t.car.dash.gear).toBe(gearbox.ratios.length);
  });
});
