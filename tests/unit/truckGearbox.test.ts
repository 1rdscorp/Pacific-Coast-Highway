/** The 10-speed of the truck: automatic, and shifted by hand with E and Q. */
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import type { Truck } from '../../src/vehicles/Truck';
import { KEYS, REAL, TestTrack } from '../../tools/car/TestTrack';
import { repeat } from './helpers';
import { MPH, report } from './physicsRig';

const { gearbox: BOX, engine: ENGINE } = PHYSICS.truck;
type Track = TestTrack<Truck>;

/** Goes on for some time and writes down every change of gear: [seconds, new gear, rpm before it, mph]. */
function watch(t: Track, seconds: number, each?: () => void): [number, number, number, number][] {
  const list: [number, number, number, number][] = [];
  each?.();
  t.run(0.02);
  const start = t.time;
  let gear = t.car.dash.gear;
  let rpm = t.car.dash.rpm;
  t.run(seconds, () => {
    each?.();
    if (t.car.dash.gear !== gear) list.push([t.time - start, gear = t.car.dash.gear, rpm, t.mph]);
    rpm = t.car.dash.rpm;
  });
  return list;
}

describe('automatic', () => {
  it('has ten forward gears and pulls away in a low one, lower when the load or the hill is great', async () => {
    expect(BOX.ratios).toHaveLength(10);
    const first = async (load: 'empty' | 'full', grade: number) => {
      const t = await TestTrack.truck(load, { grade });
      t.run(1);
      t.input.throttle = 1;
      t.until(() => t.mph > 1.5, 10);
      return t.car.dash.gear;
    };
    const [empty, full, hill] = [await first('empty', 0), await first('full', 0), await first('full', 0.07)];
    expect(empty).toBeGreaterThan(full);
    expect(full).toBeGreaterThan(hill);
    expect(hill).toBeLessThanOrEqual(2);
  });

  it('goes up through the gears one by one, with a break in the pull for each', async () => {
    const t = await TestTrack.truck('full');
    t.run(1);
    t.input.throttle = 1;
    let least = Infinity;
    const changes = watch(t, 75, () => { if (t.mph > 5 && t.car.gearbox.shifting) least = Math.min(least, t.car.engine.torque); });
    const gears = changes.map(([, gear]) => gear);
    report(`full, pedal down: ${changes.map(([s, gear, rpm, mph]) => `${gear}. at ${mph.toFixed(0)} mph (${s.toFixed(0)} s, ${rpm.toFixed(0)} rpm)`).join(', ')}`);
    for (let k = 1; k < gears.length; k++) expect(gears[k]! - gears[k - 1]!).toBe(1);
    expect(gears.at(-1)).toBeGreaterThanOrEqual(9);
    for (const [, , rpm] of changes.slice(1)) {
      expect(rpm).toBeGreaterThan(1500);
      expect(rpm).toBeLessThan(ENGINE.redline + 60);
    }
    expect(least).toBeLessThan(50);
  });

  it('gets out of 1st gear on every hill of the road and on steeper ones, without going back and forth', async () => {
    for (const controls of [REAL, KEYS]) for (const grade of [0.05, 0.07, 0.075, 0.084, 0.09]) { // the road has 7.5 percent at most
      const t = await TestTrack.truck('full', { grade });
      t.put(0);
      Object.assign(t.input, { ...controls, throttle: 1 });
      const gears = [t.car.dash.gear, ...watch(t, 40).map((c) => c[1])];
      const says = `${controls.pedals} on ${(grade * 100).toFixed(1)}%: ${gears.join(' ')}`;
      expect(t.car.dash.gear, says).toBeGreaterThan(3);
      expect(gears, says).toEqual([...new Set(gears)].sort((a, b) => a - b));
      expect(t.mph, says).toBeGreaterThan(14);
    }
  });

  it('does not hunt: on a steady hill it settles in one gear', async () => {
    for (const [grade, mph] of [[0.03, 45], [0.05, 32], [0, 57], [0.015, 55]] as const) {
      const t = await TestTrack.truck('full', { grade });
      t.put(mph * MPH);
      Object.assign(t.input, REAL);
      const hold = () => { t.input.throttle = Math.min(1, Math.max(0, 0.3 + 0.6 * (mph * MPH - t.car.speed) + 7 * grade)); };
      watch(t, 25, hold);
      const changes = watch(t, 60, hold);
      expect(changes.length, `${grade * 100}% at ${mph} mph: ${changes.map((c) => c[1]).join(' ')}`).toBeLessThanOrEqual(1);
    }
  });

  it('keeps the speed on the way down with the engine brake, instead of crawling to a stop in 1st gear', async () => {
    const lines: string[] = [];
    for (const [grade, step, ...speeds] of [[0.03, 1, 28], [0.03, 2, 28, 40], [0.03, 3, 36, 46], [0.045, 2, 28], [0.045, 3, 28, 40], [0.06, 2, 28], [0.06, 3, 28, 31]] as const) {
      for (const from of speeds) {
        const t = await TestTrack.truck('full', { grade: -grade });
        t.put(from * MPH);
        t.car.engineBrake = step;
        const first = watch(t, 40);
        const [mph, gear] = [t.mph, t.car.dash.gear];
        const later = watch(t, 40);
        lines.push(`step ${step} on ${(grade * 100).toFixed(1)}% from ${from} mph: ${mph.toFixed(0)} mph in ${gear}`);
        expect(first.length, lines.at(-1)).toBeLessThanOrEqual(2);
        expect(later, lines.at(-1)).toHaveLength(0);
        expect(mph / from, lines.at(-1)).toBeGreaterThan(0.72);
        expect(mph / from, lines.at(-1)).toBeLessThan(1.15);
        expect(Math.abs(t.mph - mph), `${lines.at(-1)}: holds it`).toBeLessThan(1.5);
      }
    }
    report(`engine brake, no pedals, after 40 s: ${lines.join('; ')}`);
  });

  it('only goes down, gear by gear, while the engine brake slows the truck on a gentle slope', async () => {
    for (const [load, grade, mph] of [['full', -0.01, 28], ['full', -0.01, 45], ['full', -0.015, 15], ['empty', -0.015, 28], ['empty', 0, 45]] as const) {
      const t = await TestTrack.truck(load, { grade });
      t.put(mph * MPH);
      t.car.engineBrake = 3;
      const gears = [t.car.dash.gear, ...watch(t, 70).map((c) => c[1])];
      expect(gears, `${load}, ${grade * 100}% from ${mph} mph`).toEqual([...new Set(gears)].sort((a, b) => b - a));
    }
  });

  it('gives the engine brake a lower gear while the driver brakes, and a higher one again when that drags the truck down', async () => {
    const t = await TestTrack.truck('full', { grade: -0.045 });
    t.put(28 * MPH);
    Object.assign(t.input, REAL);
    t.car.engineBrake = 3;
    t.input.brake = 0.2;
    t.until(() => t.mph < 24, 20);
    const braking = t.car.gearbox.gear;
    t.input.brake = 0;
    t.run(40);
    expect(braking).toBeLessThan(8);
    expect(t.car.dash.gear).toBeGreaterThanOrEqual(braking);
    expect(t.mph).toBeGreaterThan(17);
  });

  it('keeps the speed at which a hill begins, not the one from before the engine brake has slowed the truck down', async () => {
    const t = await TestTrack.truck('full', { grade: -0.06 });
    const { gearbox } = t.car;
    t.put(45 * MPH);
    t.run(0.5, () => { t.input.throttle = 0.3; });
    t.input.throttle = 0;
    t.car.engineBrake = 2;
    // the test track is one long hill, so somebody else has to slow the truck down, and the gearbox has to believe that the road is level
    const think = gearbox.think.bind(gearbox);
    gearbox.think = (dt, now) => think(dt, { ...now, resistance: 5000 });
    t.run(10, () => { for (const { rigid } of t.car.bodies) if (t.mph > 25) rigid.setLinvel(new Vector3().copy(rigid.linvel()).multiplyScalar(0.999), true); });
    gearbox.think = think;
    let most = 0;
    t.run(60, () => { most = Math.max(most, t.mph); });
    expect(most).toBeLessThan(33);
    expect(t.mph).toBeLessThan(30);
  });

  it('costs no change of gear to keep the speed with short presses of W', async () => {
    for (const mph of [25, 40]) {
      const t = await TestTrack.truck('full');
      t.put(mph * MPH);
      const changes = watch(t, 90, () => { t.input.throttle = t.mph < mph - 1 ? 1 : t.mph > mph + 1 ? 0 : t.input.throttle; });
      expect(changes.length, `${mph} mph`).toBeLessThanOrEqual(2);
    }
  });

  it('does not roll back after a short press on W on a climb, and stops however lightly the brake is pressed', async () => {
    for (const grade of [0.05, 0.075]) {
      const t = await TestTrack.truck('full', { grade });
      t.run(1);
      const z = t.z;
      t.input.throttle = 1;
      t.run(0.4);
      t.input.throttle = 0;
      let back = 0;
      t.run(12, () => { back = Math.min(back, t.z - z); });
      expect(back, `${grade * 100}%`).toBeGreaterThan(-0.1);
    }
    for (const brake of [0.15, 0.3, 0.6]) {
      const t = await TestTrack.truck('full');
      t.put(6);
      Object.assign(t.input, { ...REAL, brake });
      expect(t.until(() => Math.abs(t.car.speed) < 0.05, 40), `pedal at ${brake}`).toBeLessThan(40);
    }
  });

  it('goes down in time on a climb and keeps the engine from flying apart downhill', async () => {
    const up = await TestTrack.truck('full', { grade: 0.06 });
    up.put(55 * MPH);
    up.input.throttle = 1;
    const down = watch(up, 60);
    expect(down.length).toBeGreaterThanOrEqual(1);
    for (const [, gear, rpm] of down.slice(0, 2)) {
      expect(gear).toBeLessThan(10);
      expect(rpm).toBeGreaterThan(900);
    }
    const hill = await TestTrack.truck('full', { grade: -0.06 });
    hill.put(20 * MPH);
    let fastest = 0;
    watch(hill, 40, () => { fastest = Math.max(fastest, hill.car.dash.rpm); });
    expect(fastest).toBeLessThan(BOX.highestRpm + 120);
  });
});

describe('by hand', () => {
  it('goes from 1st to 10th with E and back with Q, and says when a gear does not fit', async () => {
    const t = await TestTrack.truck('empty');
    t.run(1);
    t.input.throttle = 1;
    t.run(1);
    t.input.throttle = 0.4;
    expect(t.car.command('gearbox')).toContain('Manual shifting');
    t.run(0.02);
    expect(t.car.dash.selector).toBe('M');
    repeat(() => t.car.command('shiftDown'), () => t.car.gearbox.gear === 1, 20);
    t.input.throttle = 1;
    const up = watch(t, 60, () => { if (t.car.dash.rpm > 1700 && t.car.dash.gear < 10 && !t.car.gearbox.shifting) t.car.command('shiftUp'); });
    expect(up.map((c) => c[1])).toEqual(expect.arrayContaining([3, 4, 5, 6, 7, 8, 9, 10]));
    expect(t.mph).toBeGreaterThan(50);
    expect(t.car.command('shiftUp')).toBe('Already in the highest gear');
    // it takes the gear whose engine speed fits, and refuses the next one
    let refused: string | null = null;
    for (let k = 0; k < 8 && !refused; k++) {
      refused = t.car.command('shiftDown');
      t.run(1.8);
    }
    expect(refused).toBe('Too fast for a lower gear');
    expect(t.car.dash.rpm).toBeLessThan(BOX.highestRpm + 50);
    expect(t.car.dash.rpm).toBeGreaterThan(1600);

    // slowing to a stop does not stall the engine, and it pulls away again
    Object.assign(t.input, { throttle: 0, brake: 0.4, ...REAL });
    let slowest = Infinity;
    t.until(() => t.car.speed < 0.05, 40, () => { slowest = Math.min(slowest, t.car.dash.rpm); });
    expect(slowest).toBeGreaterThan(450);
    expect(t.car.dash.selector).toBe('M');
    Object.assign(t.input, { brake: 0, throttle: 0.8 });
    t.run(6);
    expect(t.mph).toBeGreaterThan(4);
    expect(t.car.command('gearbox')).toBe('Automatic shifting');
    t.run(0.02);
    expect(t.car.dash.selector).toBe('D');
  });

  it('pulls away in the gear that the driver has picked', async () => {
    for (const [load, gear, grade] of [['full', 2, 0], ['empty', 3, 0], ['empty', 4, 0], ['full', 2, 0.06]] as const) {
      const t = await TestTrack.truck(load, { grade });
      t.run(1);
      t.input.throttle = 1; // it has to roll first: S before that would mean backwards
      t.until(() => t.mph > 3, 10);
      Object.assign(t.input, { throttle: 0, brake: 1 });
      t.until(() => Math.abs(t.car.speed) < 0.05, 10);
      t.input.brake = 0;
      t.run(0.5);
      t.car.command('gearbox');
      for (let k = 0; k < 10; k++) if (t.car.gearbox.gear !== gear) t.car.command(t.car.gearbox.gear > gear ? 'shiftDown' : 'shiftUp');
      expect(t.car.gearbox, `${load}, ${grade * 100}%`).toMatchObject({ selector: 'D', manual: true, gear });
      t.input.throttle = 1;
      expect(watch(t, 6).filter(([, , , mph]) => mph > 0.2), `${load} in ${gear}`).toHaveLength(0);
      expect(t.car.dash.gear).toBe(gear);
      expect(t.mph).toBeGreaterThan(5);
    }
  });

  it('stays in the gear on the way down a hill, where the automatic would have changed', async () => {
    const t = await TestTrack.truck('full', { grade: -0.06 });
    t.put(18 * MPH);
    t.car.gearbox.engage(6, 18 * MPH);
    t.car.engineBrake = 3;
    const changes = watch(t, 40);
    expect(changes).toHaveLength(0);
    expect(t.car.dash.gear).toBe(6);
    expect(t.car.dash.rpm).toBeLessThan(BOX.highestRpm);
    // without the engine brake the truck runs away with it, until it has to go up a gear
    t.car.engineBrake = 0;
    expect(watch(t, 25)[0]?.[1]).toBe(7);
  });
});
