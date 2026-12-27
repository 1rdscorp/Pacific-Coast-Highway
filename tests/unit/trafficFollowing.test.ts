import { beforeAll, describe, expect, it } from 'vitest';
import type { RoadPath } from '../../src/map/RoadPath';
import { follow } from '../../src/traffic/follow';
import { bendSpeed } from '../../src/traffic/Lane';
import { loadRoad } from './helpers';
import { DT, emptyRoad, MPH, noon, Platoon } from './platoon';

let road: RoadPath;
beforeAll(async () => { road = await loadRoad(); });

const share = (values: number[], of: number): number => values.sort((a, b) => a - b)[Math.floor(of * (values.length - 1))]!;

/** So many queues of nine, whose first one stops as hard as `brakes`, m/s^2. Gives the hardest braking of every place in the queue, how many touched the one in front, and how close it got. */
function suddenStops(queues: number, mph: number, brakes: number, around = noon()): { hardest: number[][]; touched: number; closest: number } {
  const hardest: number[][] = Array.from({ length: 9 }, () => []);
  let [touched, closest] = [0, Infinity];
  for (let seed = 1; seed <= queues; seed++) {
    const queue = new Platoon(road, seed, 8, 3700, mph * MPH, around);
    queue.run(6);
    const { cars } = queue;
    const peak = cars.map(() => 0);
    const gap = cars.map(() => Infinity);
    let pedal = 0;
    for (let t = 0; t < 42; t += DT) {
      queue.tick((first) => (first.speed > 0 ? -(pedal = Math.min(brakes, pedal + 25 * DT)) : 0));
      for (let k = 1; k < cars.length; k++) {
        peak[k] = Math.max(peak[k]!, -cars[k]!.accel);
        gap[k] = Math.min(gap[k]!, cars[k - 1]!.rear - cars[k]!.x);
      }
    }
    for (let k = 1; k < cars.length; k++) {
      hardest[k]!.push(peak[k]!);
      closest = Math.min(closest, gap[k]!);
      if (gap[k]! <= 0) touched++;
    }
    expect(cars.every((c) => c.speed < 0.1)).toBe(true);
  }
  return { hardest, touched, closest };
}

describe('speed in bends', () => {
  // the table of the study, for 50 mph on the straight before
  it.each([[100, 0, 32], [200, 0, 40], [400, 0, 47], [100, 0.06, 35], [200, 0.06, 44]])('a radius of %i m and a bank of %f give %i mph', (radius, bank, mph) => {
    expect(Math.abs(bendSpeed(radius, bank) / MPH - mph)).toBeLessThan(0.8);
  });

  it('nobody has to brake hard for a bend: the speed that they aim at falls gently', () => {
    const { south, north } = emptyRoad(road);
    for (const lane of [south, north]) {
      for (let x = 0; x < lane.length - 10; x += 10) expect((lane.pace(x) ** 2 - lane.pace(x + 10) ** 2) / 20).toBeLessThan(1.3);
      // the same place, from both sides
      expect(lane.bend(5000)).toBeCloseTo(-(lane === south ? north : south).bend(lane.length - 5000), 4);
    }
  });
});

describe('following', () => {
  it('keeps the time gap at a steady speed', () => {
    const me = { accel: 1.4, brake: 1.8, stands: 2.2, gap: 1.4 };
    // far behind it speeds up, too close it brakes, and somewhere between two and three seconds behind it does neither
    const at = (gap: number) => follow(20, 1.4 * (1 - (20 / 25) ** 4), me, gap, 20, 0);
    expect(at(150)).toBeGreaterThan(0.5);
    expect(at(15)).toBeLessThan(-1);
    let gap = 150;
    while (at(gap) > 0) gap -= 0.5;
    expect(gap / 20).toBeGreaterThan(1.4);
    expect(gap / 20).toBeLessThan(2.2);
  });

  it('brakes for somebody who stands, also when that one has just stopped', () => {
    const me = { accel: 1.4, brake: 1.8, stands: 2.2, gap: 1.4 };
    expect(follow(20, 0, me, 60, 0, 0)).toBeLessThan(-3);
  });

  it.each([
    ['dry, 45 mph', 120, 45, 7.8, noon()],
    ['dry, 52 mph', 80, 52, 7.8, noon()],
    ['as hard as the player can', 120, 45, 9.3, noon()],
    ['wet, 45 mph', 80, 45, 5.5, noon({ wet: 1, sight: 2000, lamps: true, murky: true })],
  ])('nobody touches the one in front in a sudden stop: %s', (_, queues, mph, brakes, around) => {
    const { hardest, touched, closest } = suddenStops(queues, mph, brakes, around);
    expect(touched).toBe(0);
    expect(closest).toBeGreaterThan(0.2);
    // the first one is frightened, and further back it becomes an ordinary stop
    expect(share(hardest[1]!, 0.5)).toBeGreaterThan(3);
    expect(share(hardest[8]!, 0.5)).toBeLessThan(4);
    expect(share(hardest[8]!, 0.5)).toBeLessThan(share(hardest[1]!, 0.5));
  });

  it('gets going one after the other when the first one drives off', () => {
    const queue = new Platoon(road, 3, 7, 3700, 0);
    queue.run(20, () => 0); // they close up
    const { cars } = queue;
    expect(cars.every((c) => c.speed < 0.05)).toBe(true);
    const starts = cars.map(() => 0);
    for (let t = 0; t < 40; t += DT) {
      queue.tick((first) => (first.speed < 15 ? 1.5 : 0));
      cars.forEach((c, k) => { if (!starts[k] && c.speed > 0.3) starts[k] = t; });
    }
    const between = starts.slice(1).map((t, k) => t - starts[k]!);
    // at traffic lights it takes one to two seconds from one to the next, and longer for somebody heavy
    for (const seconds of between) {
      expect(seconds).toBeGreaterThan(0.4);
      expect(seconds).toBeLessThan(3.6);
    }
    expect(cars[7]!.speed).toBeGreaterThan(9);
  });
});
