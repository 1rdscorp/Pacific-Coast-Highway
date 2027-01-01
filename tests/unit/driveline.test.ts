/**
 * The transfer case and the lockers by themselves: does everything that is tied together turn alike after every small step, does the torque add up, and do brakes hold exactly? Then on the ground:
 * what does each of them bring?
 */
import { describe, expect, it } from 'vitest';
import { clamp, random } from '../../src/core/math';
import type { Chassis } from '../../src/vehicles/parts/Chassis';
import { Driveline } from '../../src/vehicles/parts/Driveline';
import type { Wheel } from '../../src/vehicles/parts/Wheel';
import { OPEN_4X4 } from '../../src/vehicles/Open4x4';
import { SUV } from '../../src/vehicles/Suv';
import { climbs, hanging } from '../../tools/offroad/measure';

const STEP = 1 / 480;
type Plain = { spin: number; pull: number; rolling: number; heft: number; brake: number };

/** Four wheels that are nothing but numbers, and a chassis that turns them as the real one does. */
function rig(meshes = Infinity) {
  const wheels: Plain[] = Array.from({ length: 4 }, () => ({ spin: 0, pull: 0, rolling: 0.4, heft: 1, brake: 0 }));
  const given = [0, 0, 0, 0];
  const chassis = {
    drag: (w: Plain) => w.brake,
    turnWheel(w: Plain, h: number, torque: number) {
      given[wheels.indexOf(w)] = torque;
      w.spin += (h * (torque - w.pull * w.rolling)) / w.heft;
      const most = (h * w.brake) / w.heft;
      w.spin -= clamp(w.spin, -most, most);
    },
  } as unknown as Chassis;
  return { wheels, given, chassis, line: new Driveline({ low: 2.5, meshes }, wheels as unknown as Wheel[]) };
}

describe('the ties', () => {
  it('hold exactly, whatever the wheels, the ground and the brakes do', () => {
    const chance = random(11);
    const { wheels, given, chassis, line } = rig();
    const worst = { axles: 0, lock: 0, torque: 0, held: 0, holds: 0 };
    for (let k = 0; k < 60000; k++) {
      const still = chance() < 0.3;
      for (const w of wheels) {
        w.spin = still ? 0 : (chance() - 0.5) * 60 * chance();
        w.pull = chance() < 0.8 ? 0 : (chance() - 0.5) * 12000;
        w.heft = 2 + (chance() < 0.3 ? 0 : 30 * chance());
        w.brake = chance() < 0.5 ? 100 * chance() : 5000 * chance();
      }
      line.range = chance() < 0.3 ? '2H' : '4H';
      line.lock.front = chance() < 0.4;
      line.lock.rear = chance() < 0.5;
      const [shaft, own] = [(chance() - 0.5) * 16000, chance() < 0.5 ? 0 : 60 * chance()];
      line.feel(STEP, chassis);
      const { mean } = line;
      line.turn(STEP, chassis, shaft, own);
      const [a, b, c, d] = wheels.map((w) => w.spin) as [number, number, number, number];
      if (line.four) worst.axles = Math.max(worst.axles, Math.abs(a + b - c - d) / 2);
      if (line.locked.front) worst.lock = Math.max(worst.lock, Math.abs(a - b));
      if (line.locked.rear) worst.lock = Math.max(worst.lock, Math.abs(c - d));
      const after = line.four ? (a + b + c + d) / 4 : (c + d) / 2;
      worst.torque = Math.max(worst.torque, Math.abs(given.reduce((x, y) => x + y) - shaft + (own / STEP) * (after - mean)));
      if (!still || !line.four || !line.locked.front || !line.locked.rear) continue;
      const load = Math.abs(shaft - wheels.reduce((sum, w) => sum + w.pull * w.rolling, 0));
      if (load >= wheels.reduce((sum, w) => sum + w.brake, 0) * 0.999) continue;
      worst.holds++; // one rigid thing, and the brakes together can hold it: so it stands
      worst.held = Math.max(worst.held, ...wheels.map((w) => Math.abs(w.spin)));
    }
    expect(worst.axles).toBeLessThan(1e-8);
    expect(worst.lock).toBeLessThan(1e-9);
    expect(worst.torque).toBeLessThan(1e-4);
    expect(worst.holds).toBeGreaterThan(1000);
    expect(worst.held).toBeLessThan(1e-9);
  });

  it('let each wheel of an open axle have half of the torque, and a locked one as much as it can use', () => {
    for (const locked of [false, true]) {
      const { wheels, given, chassis, line } = rig();
      wheels[3]!.pull = 5000; // the right rear one grips, the left one turns in the air
      wheels[3]!.heft = 200;
      line.lock.rear = locked;
      line.feel(STEP, chassis);
      line.turn(STEP, chassis, 1000, 0);
      expect(given[0]).toBe(0);
      if (!locked) expect(given[2]).toBeCloseTo(given[3]!, 9);
      else expect(given[3]! - given[2]!).toBeGreaterThan(900);
    }
  });

  it('go in only when both sides turn nearly alike, and the low range can be put into neutral', () => {
    const { wheels, chassis, line } = rig(1.5);
    line.lock.rear = true;
    wheels[2]!.spin = 20;
    line.feel(STEP, chassis);
    expect(line.locked.rear).toBe(false);
    wheels[2]!.spin = 1;
    line.feel(STEP, chassis);
    expect(line.locked.rear).toBe(true);
    wheels[2]!.spin = 20; // the teeth hold
    line.feel(STEP, chassis);
    expect(line.locked.rear).toBe(true);
    line.range = '4H';
    wheels[0]!.spin = wheels[1]!.spin = 2;
    line.feel(STEP, chassis);
    expect(line.four).toBe(false);
    wheels[0]!.spin = wheels[1]!.spin = 10;
    line.feel(STEP, chassis);
    expect(line.four).toBe(true);
    for (const [range, reduction] of [['2H', 1], ['4H', 1], ['4L', 2.5], ['N', 0]] as const) {
      line.range = range;
      expect(line.reduction).toBe(reduction);
    }
  });
});

describe('on the ground', () => {
  it('on dry sand two wheels dig and four pull', async () => {
    expect(await climbs(SUV, 0.03, 'sand', { drive: '2H' })).toBe(false);
    expect(await climbs(SUV, 0.03, 'sand', { drive: '4H' })).toBe(true);
  });

  it('with one front and the opposite rear wheel over a hole it stands still in 2H, and drives on in 4L with the lockers in', async () => {
    for (const kind of [SUV, OPEN_4X4]) {
      expect(await hanging(kind, { drive: '2H' }, { seconds: 4 }), kind.id).toBeLessThan(0.3);
      expect(await hanging(kind, { drive: '4L', lockers: 2 }), kind.id).toBeGreaterThan(1.1);
    }
  });
});
