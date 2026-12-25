/** Reverse and drive, selected by hand with the shift buttons while the vehicle stands, or with the brake pedal as before. */
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import type { DriveInput } from '../../src/input/Input';
import { KEYS, REAL, TestTrack, type TrackOptions } from '../../tools/car/TestTrack';

const { truck: TRUCK } = PHYSICS;
/** Under hands and feet: keys, a gamepad, and a wheel whose brake pedal only brakes. */
const PAD: Partial<DriveInput> = { steering: 'stick', pedals: 'real', reverse: 'brake' };
const WHEEL: Partial<DriveInput> = { ...REAL, reverse: 'selector' };
const HANDS = [['keys', KEYS], ['a gamepad', PAD], ['a wheel with pedals', WHEEL]] as const;

type Track = TestTrack | Awaited<ReturnType<typeof TestTrack.truck>>;
const tracks: [string, (options?: TrackOptions) => Promise<Track>][] = [
  ['car', (o) => TestTrack.create(o)], ['empty truck', (o) => TestTrack.truck('empty', o)], ['full truck', (o) => TestTrack.truck('full', o)],
];
const selected = (t: Track) => { t.run(0.05); return t.car.dash.selector; };
/** It stands, though its body may still rock on its springs a little, m/s. */
const stands = (t: Track) => Math.abs(t.car.speed) < 0.05;
const stop = (t: Track) => { Object.assign(t.input, { throttle: 0, brake: 0.8 }); t.until(() => stands(t), 20); t.run(1); };

describe.each(tracks)('%s', (_name, create) => {
  it.each(HANDS)('with %s: Q selects reverse, where the throttle backs up and the brake brakes, and E selects drive', async (_hands, hands) => {
    const t = await create();
    Object.assign(t.input, hands);
    t.run(0.5);
    expect(selected(t)).toBe('P');
    expect(t.car.command('shiftDown')).toMatch(/^Reverse: \{throttle\} backs up, \{brake\} brakes/);
    expect(selected(t)).toBe('R');
    t.run(2);
    expect(stands(t), 'the brakes hold it').toBe(true);
    t.input.throttle = 0.6;
    t.run(4);
    expect(t.car.speed, 'the throttle backs it up').toBeLessThan(-0.8);
    expect(selected(t)).toBe('R');
    expect(t.car.command('shiftUp'), 'not on the move').toMatch(/^Stop first/);
    expect(t.car.command('shiftDown')).toBe('Already in reverse');
    stop(t);
    expect(stands(t), 'the brake stops it').toBe(true);
    t.input.brake = 0;
    t.run(1);
    t.input.brake = 1; // the second time, too
    t.run(1.5);
    expect([stands(t), selected(t)]).toEqual([true, 'R']);
    t.input.brake = 0;
    t.run(1.5);
    expect(stands(t), 'and holds it').toBe(true);
    expect(t.car.command('shiftUp')).toMatch(/^Drive/);
    expect(selected(t)).toBe('D');
    t.input.throttle = 0.6;
    t.run(4);
    expect(t.car.speed).toBeGreaterThan(1);
  });

  it('with keys and gamepads the brake still selects a reverse in which it drives; with a real pedal it only brakes, unless the player wants that', async () => {
    for (const [hands, reverses] of [[KEYS, true], [PAD, true], [WHEEL, false], [{ ...REAL, reverse: 'brake' }, true]] as const) {
      const t = await create();
      Object.assign(t.input, hands);
      t.input.throttle = 0.6;
      t.run(3);
      stop(t);
      t.input.brake = 0;
      t.run(0.3);
      t.input.brake = 1;
      t.run(3);
      expect(selected(t), JSON.stringify(hands)).toBe(reverses ? 'R' : 'D');
      if (reverses) expect(t.car.speed).toBeLessThan(-0.5);
      else expect(stands(t)).toBe(true);
      if (!reverses) continue;
      Object.assign(t.input, { brake: 0, throttle: 0.7 }); // there the throttle brakes, and then drives off forwards
      t.run(6);
      expect([selected(t), t.car.speed > 0.5]).toEqual(['D', true]);
    }
  });

  it('in a reverse that a trigger has selected, that trigger brakes at first and drives from there on, without a jump in between', async () => {
    const t = await create();
    Object.assign(t.input, PAD);
    t.run(0.5);
    const pulled = (way: number) => { t.input.brake = way; t.run(0.02); return t.car.feet; };
    pulled(1);
    expect(selected(t)).toBe('R');
    expect(pulled(1)).toMatchObject({ throttle: 1, brake: 0 });
    expect(pulled(0.2)).toMatchObject({ throttle: 0, brake: 0.2 });
    let before = 0;
    for (let way = 0.2; way <= 1; way += 0.01) {
      const { throttle } = pulled(way);
      expect(throttle - before, `${way.toFixed(2)} of the way`).toBeLessThan(0.02);
      expect(throttle).toBeGreaterThanOrEqual(before);
      before = throttle;
    }
    expect(before).toBeGreaterThan(0.98);
  });

  it('in a reverse that the brake has selected, Q makes the pedals do what they do in any vehicle', async () => {
    const t = await create();
    Object.assign(t.input, KEYS, { throttle: 1 });
    t.run(2);
    stop(t);
    t.input.brake = 0;
    t.run(0.3);
    t.input.brake = 1;
    t.run(2.5);
    const backing = t.car.speed;
    expect(backing).toBeLessThan(-0.5);
    expect(t.car.command('shiftDown')).toMatch(/^Reverse/); // S is still down, and brakes from now on
    t.run(3);
    expect(stands(t)).toBe(true);
    Object.assign(t.input, { brake: 0, throttle: 1 });
    t.run(3);
    expect([selected(t), t.car.speed < -0.5]).toEqual(['R', true]);
  });

  it('does not select anything on the move, but says what is in the way', async () => {
    const t = await create();
    t.put(1.4);
    Object.assign(t.input, REAL, { throttle: 0.15 });
    t.run(0.3);
    t.car.command('gearbox');
    let said: string | null = null;
    for (let k = 0; k < 12 && !said; k++) { said = t.car.command('shiftDown'); t.run(0.1); }
    expect(said).toMatch(/lowest gear.*stop first/);
    expect(selected(t)).toBe('M');
  });

  it('the parking brake parks it, whatever was selected, and from there the throttle drives ahead', async () => {
    const t = await create({ grade: 0.05 });
    Object.assign(t.input, WHEEL);
    t.run(0.5);
    t.car.command('shiftDown');
    t.input.throttle = 0.5;
    t.run(2);
    stop(t);
    Object.assign(t.input, { brake: 0, handbrake: true });
    t.run(0.5);
    t.input.handbrake = false;
    t.run(3);
    expect([selected(t), stands(t)]).toEqual(['P', true]);
    t.input.throttle = 0.8;
    t.run(4);
    expect([selected(t), t.car.speed > 0.5]).toEqual(['D', true]);
  });

  it('auto-drive finds the pedals as it knows them', async () => {
    const t = await create();
    Object.assign(t.input, WHEEL);
    t.run(0.5);
    t.car.command('shiftDown');
    t.input.throttle = 0.6;
    t.run(3);
    expect(t.car.speed).toBeLessThan(-0.5);
    t.car.command('automatic');
    Object.assign(t.input, { steering: 'auto', pedals: 'real', reverse: 'brake', throttle: 0.5 });
    t.run(8);
    expect([selected(t), t.car.speed > 1]).toEqual(['D', true]);
  });

  it('never rolls down a hill when it is selected', async () => {
    for (const grade of [-0.07, 0.07]) {
      const t = await create({ grade });
      Object.assign(t.input, WHEEL);
      t.run(1);
      for (const way of ['shiftDown', 'shiftUp', 'shiftDown'] as const) {
        const z = t.z;
        t.car.command(way);
        t.run(3);
        expect(Math.abs(t.z - z), `${way} on ${grade * 100}%`).toBeLessThan(0.15);
      }
    }
  });
});

describe('truck', () => {
  it('by hand, Q goes down to 1st and then to reverse, and E back through drive', async () => {
    const t = await TestTrack.truck('empty');
    t.run(1);
    t.car.command('shiftUp'); // drive
    t.car.command('gearbox');
    t.car.command('shiftUp');
    t.car.command('shiftUp');
    const seen: string[] = [];
    for (const way of ['shiftDown', 'shiftDown', 'shiftDown', 'shiftUp', 'shiftUp'] as const) {
      t.car.command(way);
      t.run(0.1);
      seen.push(`${t.car.dash.selector}${t.car.dash.gear}`);
    }
    expect(seen).toEqual(['M2', 'M1', 'R0', 'M1', 'M2']);
  });

  it('couples and uncouples with reverse selected by hand, and waits for the legs', async () => {
    const t = await TestTrack.truck('empty');
    Object.assign(t.input, WHEEL);
    t.run(1);
    expect(t.car.command('trailer')).toMatch(/Uncoupling/);
    t.run(0.5);
    for (const way of ['shiftDown', 'shiftUp'] as const) expect(t.car.command(way)).toMatch(/legs of the trailer/);
    t.until(() => t.car.dash.truck.trailer === 'off', 10);
    t.input.throttle = 0.5;
    t.until(() => t.car.hitch.apart(new Vector3()).z < -9, 20);
    stop(t);
    t.input.brake = 0;
    expect(t.car.command('shiftDown')).toMatch(/^Reverse/);
    const taps = () => { t.input.throttle = t.car.speed > -1 ? 0.35 : 0; t.input.brake = t.car.speed < -1.4 ? 0.4 : 0; };
    expect(t.until(() => t.car.dash.truck.trailer === 'busy', 60, taps), 'the kingpin locks').toBeLessThan(60);
    Object.assign(t.input, { throttle: 0, brake: 0 });
    expect(t.until(() => t.car.dash.truck.trailer === 'on', 10)).toBeLessThan(10);
    t.run(2);
    expect([selected(t), stands(t)]).toEqual(['P', true]);
    t.input.throttle = 0.7;
    t.run(5);
    expect([selected(t), t.car.speed > 1]).toEqual(['D', true]);
  });

  it('fills its tanks in reverse as well when it has run out of air, and then backs up', async () => {
    const t = await TestTrack.truck('full');
    Object.assign(t.input, WHEEL);
    t.run(0.5);
    t.car.command('shiftDown');
    t.car.brakes.vent(30);
    t.run(0.5);
    expect(t.car.hint).toMatch(/Out of air/);
    t.input.throttle = 1;
    expect(t.until(() => t.car.brakes.least > TRUCK.brakes.parking.ready + 2, 120)).toBeLessThan(120);
    expect(Math.abs(t.car.speed)).toBeLessThan(0.05);
    t.input.throttle = 0;
    t.run(0.5);
    expect(t.car.hint).toMatch(/The air is back/);
    t.input.throttle = 0.6;
    t.run(6);
    expect([selected(t), t.car.speed < -0.4]).toEqual(['R', true]);
  });
});
