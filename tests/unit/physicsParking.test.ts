import { beforeAll, describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { repeat } from './helpers';
import { idle, LANE, LONG_MS, MPH, report, Rig, SETUP_MS, TestSection } from './physicsRig';

let rig: Rig;
beforeAll(async () => { rig = await Rig.create((await TestSection.read()).loadAll()); }, SETUP_MS);

/** The stretch where `steepness` is greatest. */
function most(steepness: (s: number) => number): number {
  let best = 100;
  for (let s = 100; s < rig.road.length - 100; s += 2) if (steepness(s) > steepness(best)) best = s;
  return best;
}

describe('standing still', () => {
  it('stays put for a minute on the steepest and most banked places, facing any way', () => {
    const { road } = rig;
    const grade = most((s) => Math.abs(road.at(s).grade));
    const both = most((s) => Math.hypot(road.at(s).grade, road.value('slope_r', s)));
    let worst = 0;
    for (const s of [grade, both]) {
      for (const turn of [0, Math.PI, Math.PI / 2, -0.7]) {
        rig.put(s, LANE, turn);
        const [x, z] = [rig.x, rig.z];
        rig.run(60, idle(), 1 / 30);
        const moved = Math.hypot(rig.x - x, rig.z - z);
        worst = Math.max(worst, moved);
        expect(moved, `s ${s}, turned ${turn.toFixed(1)}`).toBeLessThan(0.03);
      }
    }
    report(`parked 60 s on ${(Math.abs(road.at(grade).grade) * 100).toFixed(1)}% grade and on ${(road.at(both).grade * 100).toFixed(1)}% with ${(road.value('slope_r', both) * 100).toFixed(0)}% banking: moved at most ${(worst * 1000).toFixed(0)} mm`);
  }, LONG_MS);

  it('waits where it was left while the player flies the camera around', () => {
    const steep = most((s) => Math.abs(rig.road.at(s).grade));
    rig.put(steep, LANE);
    rig.run(4, idle());
    const [x, z] = [rig.x, rig.z];
    rig.run(120, { ...idle(), brake: 0.2 }, 1 / 30); // the light brake Input gives while flying
    expect(Math.hypot(rig.x - x, rig.z - z)).toBeLessThan(0.01);
  });

  it('brakes to rest downhill and does not creep after letting go', () => {
    const steep = most((s) => -rig.road.at(s).grade);
    rig.put(steep, LANE, 0, 15);
    const input = idle();
    input.brake = 0.7;
    for (let k = 0; k < 600 && rig.car.speed > 0.2; k++) rig.frame(1 / 60, input);
    const [x, z] = [rig.x, rig.z];
    rig.run(20, idle());
    expect(Math.hypot(rig.x - x, rig.z - z)).toBeLessThan(0.05);
    expect(rig.car.dash.selector).toBe('D');
  });
});

describe('pedals and gears', () => {
  it('accelerates and stops like a family car', () => {
    rig.put(2400, LANE);
    const input = idle();
    let seconds = 0;
    while (rig.car.speed < 60 * MPH && seconds < 20) {
      rig.autopilot.drive(rig.x, rig.z, rig.heading, rig.car.speed, input); // only for the steering
      input.throttle = 1;
      input.brake = 0;
      rig.frame(1 / 60, input);
      seconds += 1 / 60;
    }
    const [x, z] = [rig.x, rig.z];
    repeat(() => {
      rig.autopilot.drive(rig.x, rig.z, rig.heading, rig.car.speed, input);
      input.throttle = 0;
      input.brake = 1;
      rig.frame(1 / 60, input);
    }, () => rig.car.speed <= 0.2);
    const stop = Math.hypot(rig.x - x, rig.z - z);
    report(`0 to 60 mph in ${seconds.toFixed(1)} s, 60 to 0 mph in ${stop.toFixed(0)} m`);
    expect(seconds).toBeGreaterThan(5.5);
    expect(seconds).toBeLessThan(9);
    expect(stop).toBeGreaterThan(33);
    expect(stop).toBeLessThan(48);
  });

  it('the brake stops the car and holds it; pressed once more it backs up, and the throttle goes forward again', () => {
    rig.put(3300, LANE, 0, 8);
    const brake = { ...idle(), brake: 1 };
    rig.run(6, brake);
    expect(rig.car.dash.selector).toBe('D');
    expect(Math.abs(rig.car.speed)).toBeLessThan(0.01);
    rig.run(1, idle());
    expect(Math.abs(rig.car.speed)).toBeLessThan(0.01);
    rig.run(3, brake);
    expect(rig.car.dash.selector).toBe('R');
    expect(rig.car.speed).toBeLessThan(-3);
    expect(rig.car.speed).toBeGreaterThan(-PHYSICS.sedan.reverseTopSpeed - 0.5);
    const go = { ...idle(), throttle: 1 };
    rig.run(3, go);
    expect(rig.car.dash.selector).toBe('D');
    expect(rig.car.speed).toBeGreaterThan(3);
    rig.run(3, { ...idle(), handbrake: true });
    expect(rig.car.dash.selector).toBe('P');
    expect(Math.abs(rig.car.speed)).toBeLessThan(0.05);
  });

  it('a light brake slows the car down in either direction and never selects reverse', () => {
    const light = { ...idle(), brake: 0.2 };
    for (const speed of [6, -5]) {
      rig.put(3300, LANE, 0, Math.max(0, speed));
      if (speed < 0) {
        rig.run(0.1, idle());
        for (let k = 0; k < 600 && rig.car.speed > speed; k++) rig.frame(1 / 60, { ...idle(), brake: 1 });
      }
      const [gear, start] = [rig.car.dash.selector, rig.car.speed];
      rig.run(0.5, light);
      expect(Math.abs(rig.car.speed)).toBeLessThan(Math.abs(start) - 0.5);
      rig.run(8, light);
      expect(Math.abs(rig.car.speed)).toBeLessThan(0.05);
      expect(rig.car.dash.selector).toBe(gear);
    }
  });

  it('is slower on gravel and grass than on asphalt', () => {
    const topAfter = (surface: 'asphalt' | 'gravel' | 'grass') => {
      rig.put(3300, LANE, 0, 0);
      const real = rig.ctx.ground.sample.bind(rig.ctx.ground);
      rig.ctx.ground.sample = (...a) => { const g = real(...a); return g && { ...g, surface }; };
      const input = idle();
      let metres = 0;
      for (let k = 0; k < 360; k++) {
        rig.autopilot.drive(rig.x, rig.z, rig.heading, rig.car.speed, input);
        input.throttle = 1;
        input.brake = 0;
        rig.frame(1 / 60, input);
        metres += rig.car.speed / 60;
      }
      rig.ctx.ground.sample = real;
      return metres;
    };
    const [asphalt, gravel, grass] = [topAfter('asphalt'), topAfter('gravel'), topAfter('grass')];
    expect(gravel).toBeLessThan(asphalt * 0.98);
    expect(grass).toBeLessThan(gravel * 0.95);
  });

  it('full steering lock never spins or rolls the car, at any speed', () => {
    for (const speed of [8, 15, 25, 40]) {
      rig.put(10180, 6, 0, speed); // a wide pullout
      const input = { ...idle(), steer: speed % 2 ? 1 : -1, throttle: 0.3 };
      for (let k = 0; k < 45; k++) {
        rig.frame(1 / 60, input);
        const v = rig.body.linvel();
        const sideways = (v.x * Math.cos(rig.heading) + v.z * Math.sin(rig.heading)) / Math.hypot(v.x, v.z);
        expect(Math.abs(sideways), `${speed} m/s`).toBeLessThan(0.2);
        expect(rig.car.upset).toBe(false);
      }
    }
  });
});
