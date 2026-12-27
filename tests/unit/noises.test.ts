/** What the vehicles tell of themselves for the sound: air, levers, gears, and the trailer that locks. Each thing is told once, when it happens. */
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import type { Sedan } from '../../src/vehicles/Sedan';
import type { Truck } from '../../src/vehicles/Truck';
import type { Noise } from '../../src/vehicles/Vehicle';
import { KEYS, REAL, TestTrack } from '../../tools/car/TestTrack';

interface Heard { what: Noise; strength: number; at: number }

/** Runs for so many seconds and writes down what is to be heard, as the game does once per frame. */
function listen(t: TestTrack<Sedan> | TestTrack<Truck>, seconds: number, drive?: () => void): Heard[] {
  const heard: Heard[] = [];
  t.run(seconds, () => {
    drive?.();
    for (const n of t.car.noises) heard.push({ ...n, at: t.time });
    t.car.noises.length = 0;
  });
  return heard;
}
const names = (heard: Heard[]): Noise[] => heard.map((h) => h.what);

describe('the air of the truck', () => {
  it('leaves the foot brake once when the pedal comes up, louder after a hard stop', async () => {
    const t = await TestTrack.truck('full');
    const stop = (pedal: number): Heard[] => {
      t.put(25);
      Object.assign(t.input, REAL);
      expect(names(listen(t, 1.5, () => { t.input.brake = t.time < 1.5 ? pedal : 0; })), 'nothing while the pedal is down').toEqual([]);
      const since = t.time;
      const heard = listen(t, 2, () => { t.input.brake = 0; }).filter((h) => h.what === 'brakeAir');
      expect(heard.length, `pedal at ${pedal}`).toBe(1);
      expect(heard[0]!.at - since).toBeLessThan(0.15);
      return heard;
    };
    const [soft, hard] = [stop(0.3)[0]!, stop(0.85)[0]!];
    expect(soft.strength).toBeLessThan(0.3);
    expect(hard.strength).toBeGreaterThan(soft.strength + 0.2);
  });

  it('is heard with keys too, and nothing is heard of a pedal that is only touched', async () => {
    const t = await TestTrack.truck('full');
    t.put(20);
    Object.assign(t.input, KEYS);
    const heard = listen(t, 4, () => { t.input.brake = t.time < 1 ? 1 : 0; });
    expect(names(heard)).toEqual(['brakeAir']);
    t.put(20);
    Object.assign(t.input, REAL);
    expect(listen(t, 2, () => { t.input.brake = t.time < 0.5 ? 0.02 : 0; })).toEqual([]);
  });

  it('stutters while the anti-lock system works', async () => {
    const t = await TestTrack.truck('empty', { wet: 1 });
    t.put(25);
    Object.assign(t.input, REAL);
    const heard = listen(t, 2, () => { t.input.brake = 1; }).filter((h) => h.what !== 'gear');
    expect(heard.length).toBeGreaterThan(5);
    expect(heard.length).toBeLessThan(2 / 0.07 + 1);
    expect(heard.every((h) => h.what === 'brakeAir' && h.strength < 0.2)).toBe(true);
  });

  it('is let out by the parking brake and let in again when it drives off', async () => {
    const t = await TestTrack.truck('full');
    expect(names(listen(t, 1)), 'nobody hears how it was put down').toEqual([]);
    Object.assign(t.input, KEYS);
    const off = names(listen(t, 3, () => { t.input.throttle = 1; }));
    expect(off.filter((n) => n === 'parkingBrakeOff')).toHaveLength(1);
    expect(off.filter((n) => n === 'lever')).toHaveLength(1);
    t.input.throttle = 0;
    t.input.handbrake = true;
    expect(names(listen(t, 1)).filter((n) => n.startsWith('parkingBrake'))).toEqual(['parkingBrakeOn']);
    t.input.handbrake = false;
    expect(names(listen(t, 1)).filter((n) => n.startsWith('parkingBrake'))).toEqual(['parkingBrakeOff']);
  });

  it('comes out of the dryer when the compressor has filled the tanks, and the springs are heard when it runs out', async () => {
    const t = await TestTrack.truck('full');
    t.run(0.5);
    t.car.brakes.vent(PHYSICS.truck.brakes.compressor.on - 1);
    t.run(0.1);
    expect(t.car.brakes.pumping).toBe(true);
    const heard = listen(t, 150);
    expect(names(heard)).toEqual(['airDryer']);
    expect(heard[0]!.at).toBeGreaterThan(5);
    expect(t.car.brakes.pumping).toBe(false);
    t.put(20);
    t.car.brakes.vent(PHYSICS.truck.brakes.parking.pops - 1);
    expect(names(listen(t, 0.5))).toContain('parkingBrakeOn');
  });
});

describe('levers and gears', () => {
  it('the truck tells of every gear that comes out and goes in', async () => {
    const t = await TestTrack.truck('empty');
    Object.assign(t.input, KEYS);
    const heard = listen(t, 14, () => { t.input.throttle = 1; });
    const gears = heard.filter((h) => h.what === 'gear');
    expect(gears.length).toBeGreaterThanOrEqual(6);
    gears.forEach((g, k) => expect(g.strength > 0.5).toBe(k % 2 === 1)); // out, in, out, in
  });

  it('the car tells of its selector and its parking brake', async () => {
    const t = await TestTrack.create();
    Object.assign(t.input, KEYS);
    expect(names(listen(t, 2, () => { t.input.throttle = 1; }))).toEqual(['lever']);
    t.input.handbrake = true;
    expect(names(listen(t, 0.3))).toEqual(['parkingBrakeOn']);
  });

  it('the jaws are heard when they open and when they lock', async () => {
    const t = await TestTrack.truck('empty');
    t.run(3);
    t.car.noises.length = 0;
    t.car.command('trailer');
    expect(names(listen(t, 4))).toContain('uncoupled');
    Object.assign(t.input, REAL);
    listen(t, 4, () => { t.input.throttle = 0.15; });
    listen(t, 4, () => { t.input.throttle = 0; t.input.brake = 0.6; });
    t.car.command('shiftDown');
    const back = listen(t, 30, () => { t.input.brake = 0; t.input.throttle = Math.abs(t.car.speed) > 0.9 ? 0 : 0.25; });
    expect(names(back)).toContain('coupled');
  });
});
