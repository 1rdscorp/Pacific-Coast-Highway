/** The player waits beside the road with the turn signal on: others let him in after a while, but not for ever, and not when he only stands there. */
import { beforeAll, describe, expect, it } from 'vitest';
import { TRAFFIC } from '../../src/config/traffic';
import type { RoadPath } from '../../src/map/RoadPath';
import { loadRoad } from './helpers';
import { Watch, type Player } from './trafficWatch';

let road: RoadPath;
beforeAll(async () => { road = await loadRoad(); });

const { after, patience, rests } = TRAFFIC.letsIn;
const CAR = { length: 4.9, width: 1.86 };
const TRUCK = { length: 21, width: 2.6 };

/** Stands beside the road from the beginning on with this signal. Gives when somebody let him in first, on each side, and the hardest that anybody braked for that. */
function wait(player: Partial<Player>, signal: 'left' | 'right' | 'off' | 'both', seconds: number, seed = 2) {
  const watch = new Watch(road, 'full', 10818, { player: { ...CAR, ...player }, seed });
  const seen = { first: { [1]: Infinity, [-1]: Infinity } as Record<1 | -1, number>, braked: 0, flashed: false, lets: [] as number[], horns: 0, closest: Infinity };
  watch.run(seconds, () => {
    watch.around.player.signal = signal;
    for (const c of watch.drivers) {
      if (c.horn) seen.horns++;
      if (!c.lets) continue;
      seen.first[c.way] = Math.min(seen.first[c.way], watch.time);
      seen.braked = Math.max(seen.braked, -c.accel);
      seen.flashed ||= c.lights === 'high';
      seen.lets.push(watch.time);
      if (c.speed < 0.1) seen.closest = Math.min(seen.closest, Math.abs(c.s - watch.player.s));
    }
  });
  expect([...watch.contacts.values()]).toEqual([]);
  return seen;
}

describe('a player who waits beside the road with the turn signal on', () => {
  it('on his own side is let in by somebody in his lane, who stops gently and flashes his lights', () => {
    const { first, braked, flashed, closest } = wait({ d: 6 }, 'left', 60);
    expect(first[1]).toBeGreaterThan(after);
    expect(first[1]).toBeLessThan(after + 25);
    expect(first[-1]).toBe(Infinity);
    expect(braked).toBeLessThan(3.5);
    expect(flashed).toBe(true);
    expect(closest).toBeGreaterThan(6);
  });

  it('on the far side is let in by one in each lane, and with a truck they leave him more room', () => {
    const car = wait({ d: -6 }, 'right', 75);
    const truck = wait({ ...TRUCK, d: -6.5 }, 'right', 75);
    for (const { first, braked } of [car, truck]) {
      expect(Math.max(first[1], first[-1])).toBeLessThan(after + 45);
      expect(braked).toBeLessThan(3.5);
    }
    expect(truck.closest).toBeGreaterThan(car.closest + 5);
  });

  it('and does not set off: they drive on, and nobody tries it again so soon', () => {
    const { lets } = wait({ d: 6 }, 'left', 190);
    const gaps = lets.map((t, k) => t - (lets[k - 1] ?? 0));
    expect(Math.max(...gaps.slice(1))).toBeGreaterThan(rests - 1);
    const first = lets.slice(0, gaps.findIndex((gap, k) => k > 0 && gap > rests - 1));
    expect(first.at(-1)! - first[0]!).toBeGreaterThan(patience - 1);
    expect(first.at(-1)! - first[0]!).toBeLessThan(patience + 25);
  });

  it.each(['off', 'both', 'right'] as const)('nobody stops for a player whose signals are like this: %s', (signal) => {
    expect(wait({ d: 6 }, signal, 60).lets).toEqual([]);
  });

  it('nor for one who drives in his lane with the signal on', () => {
    expect(wait({ d: 1.8, speed: 8 }, 'left', 60).lets).toEqual([]);
  });

  it('stands across the lane of somebody who waits right in front of him: that one backs up', () => {
    const watch = new Watch(road, 'full', 10818, { player: { ...CAR, d: -1.8 }, seed: 4 });
    const gap = () => Math.min(...watch.drivers.filter((c) => c.way === -1 && c.s > watch.player.s && c.speed < 0.3).map((c) => c.s - watch.player.s));
    let [before, most, backs] = [Infinity, 0, false];
    watch.run(80, () => {
      watch.around.player.signal = watch.time > 15 ? 'right' : 'off';
      if (watch.time < 15 + after) before = Math.min(before, gap());
      else if (gap() < Infinity) most = Math.max(most, gap());
      backs ||= watch.drivers.some((c) => c.task === 'back' && c.way === -1);
    });
    expect(before).toBeLessThan(16);
    expect(backs).toBe(true);
    expect(most).toBeGreaterThan(before + 4);
    expect([...watch.contacts.values()]).toEqual([]);
  });
});
