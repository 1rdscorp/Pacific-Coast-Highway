import { beforeAll, describe, expect, it } from 'vitest';
import { TRAFFIC } from '../../src/config/traffic';
import type { Ground } from '../../src/map/Ground';
import type { RoadPath } from '../../src/map/RoadPath';
import type { Driver, Task } from '../../src/traffic/Driver';
import { Highway } from '../../src/traffic/Highway';
import { Pullouts } from '../../src/traffic/Pullouts';
import type { Setting } from '../../src/traffic/Setting';
import { SideRoads } from '../../src/traffic/SideRoads';
import { loadRoad } from './helpers';
import { MPH } from './platoon';
import { landBeside, showAll, Watch } from './trafficWatch';

let road: RoadPath;
let ground: Ground;
let highway: Highway;
beforeAll(async () => {
  road = await loadRoad();
  ground = await landBeside(road);
  highway = new Highway(road);
  showAll();
});

/** What somebody did, one after the other. */
type Story = { task: Task; signal: string; speed: number; y: number; gap: number }[];

/** Seconds until the next one who drives in his lane is beside him. */
const secondsBehind = (c: Driver, drivers: Driver[]): number =>
  Math.min(...drivers.filter((o) => o !== c && o.way === c.way && o.task === 'drive' && o.x < c.x && o.speed > 1).map((o) => (c.rear - o.x) / o.speed));

/** Runs traffic until `enough` have done what `begins` tells, and writes down what became of them. */
function stories(watch: Watch, seconds: number, begins: Task): Map<Driver, Story> {
  const all = new Map<Driver, Story>();
  watch.run(seconds, (_, { drivers }) => {
    for (const c of drivers) {
      let story = all.get(c);
      if (!story) {
        if (c.task !== begins) continue;
        all.set(c, story = []);
      }
      const last = story.at(-1);
      if (!last || last.task !== c.task || last.signal !== c.signal) story.push({ task: c.task, signal: c.signal, speed: c.speed, y: c.y, gap: secondsBehind(c, drivers) });
    }
  });
  return all;
}

describe('pullouts', () => {
  it('finds those of the map that are wide and long enough, and some for motorhomes', () => {
    const { all } = new Pullouts(highway, new SideRoads(highway, ground));
    // the research counted 81 of the 129 by hand and eye
    expect(all[1].length + all[-1].length).toBeGreaterThan(60);
    expect(all[1].length + all[-1].length).toBeLessThan(110);
    const wide = [...all[1], ...all[-1]].filter((p) => p.wide);
    expect(wide.length).toBeGreaterThan(20);
    for (const { lane, from, to } of [...all[1], ...all[-1]]) for (let x = from; x <= to; x += 2) expect(lane.edge(x)).toBeGreaterThan(6.4);
  });

  it('somebody slow pulls over with the turn signal on, and comes back when there is a gap', () => {
    const watch = new Watch(road, 'full', 7000, { seed: 21 });
    const all = [...stories(watch, 420, 'pullOver')].filter(([, story]) => story.some((q) => q.task === 'drive'));
    expect(all.length).toBeGreaterThan(2);
    for (const [c, story] of all) {
      expect(story.some((q) => q.task === 'pullOver' && q.signal === 'right')).toBe(true);
      const joins = story.find((q) => q.task === 'join');
      if (!joins) continue; // held up on the way there, he has given up on it
      expect(joins.signal).toBe('left');
      expect(joins.y).toBeGreaterThan(4);
      expect(joins.gap).toBeGreaterThan(4);
      expect(story.at(-1)!.task === 'drive' ? c.y : 1.8).toBeLessThan(3);
    }
    expect([...watch.contacts.values()]).toEqual([]);
    expect([...watch.astray.values()]).toEqual([]);
  });
});

describe('a long rig that pulls out', () => {
  it.each([21, 25, 29, 33])('drives past somebody who stands %i m ahead of it in the same pullout, though its tail is not in the lane yet', (ahead) => {
    const watch = new Watch(road, 'none', 18900);
    const { traffic } = watch;
    const stands = (model: 'semi' | 'suv', s: number, y: number, task: 'wait' | 'stand') => {
      const c = traffic.place(model, s, 1);
      c.y = c.tail = c.claims = y;
      c.speed = 0;
      c.stays = Infinity;
      c.starts = task === 'wait';
      c.begin(task);
      c.rig.settle();
      return c;
    };
    const semi = stands('semi', 18900, 7.2, 'wait');
    stands('suv', 18900 + semi.kind.ahead + ahead + 2.3, 5.8, 'stand');
    watch.run(30);
    expect(semi.s).toBeGreaterThan(18960);
    expect(watch.hardest).toBeLessThan(2);
    expect([...watch.contacts.values()]).toEqual([]);
  });
});

describe('side roads', () => {
  it('has ways through every junction that a car can drive', () => {
    const { all } = new SideRoads(highway, ground);
    expect(all.length).toBeGreaterThan(5);
    for (const sideRoad of all) {
      let ways = 0;
      for (const way of [1, -1] as const) for (const track of Object.values(sideRoad.tracks[way])) {
        if (track.radius > 4.4) ways++;
        // it begins or ends in the middle of the lane, and on the way there is no jump
        expect(track.side(track.at)).toBeCloseTo(1.8, 1);
        const [a, b] = [{ x: 0, z: 0 }, { x: 0, z: 0 }];
        for (let u = 0; u < track.length; u += 1) {
          const x = track.leaves ? track.at + u : track.at - u;
          track.point(x, a);
          track.point(x + 1, b);
          expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.9);
          expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(1.05);
        }
      }
      expect(ways).toBeGreaterThan(1);
    }
  });

  it('somebody turns off slowly, with the signal on the right side, and nobody hits him', () => {
    const { turnsOff } = TRAFFIC.sideRoads;
    TRAFFIC.sideRoads.turnsOff = 0.4;
    const watch = new Watch(road, 'busy', 9500, { seed: 5, ground });
    const all = stories(watch, 300, 'turnOff');
    TRAFFIC.sideRoads.turnsOff = turnsOff;
    let [left, right] = [0, 0];
    for (const [c, story] of all) {
      const signals = new Set(story.map((q) => q.signal));
      if (signals.has('left')) left++;
      if (signals.has('right')) right++;
      expect(signals.has('left') && signals.has('right')).toBe(false);
      if (c.track && c.sideRoad && story.some((q) => q.signal === (c.sideRoad!.left(c.lane) ? 'right' : 'left'))) throw new Error('signals to the wrong side');
    }
    expect(left).toBeGreaterThan(0);
    expect(right).toBeGreaterThan(0);
    expect([...watch.contacts.values()]).toEqual([]);
    expect([...watch.astray.values()]).toEqual([]);
  });

  it('somebody comes out, stops at the line, and joins the traffic', () => {
    const { comesOut } = TRAFFIC.sideRoads;
    TRAFFIC.sideRoads.comesOut = 1;
    const seen = new Set<number>();
    for (const s of [4700, 9500, 18800, 22400]) {
      const watch = new Watch(road, 'busy', s, { seed: s, ground });
      const all = stories(watch, 200, 'comeOut');
      for (const [c, story] of all) {
        if (story.at(-1)!.task !== 'drive') continue;
        seen.add(c.id);
        expect(story.some((q) => q.signal === 'left' || q.signal === 'right')).toBe(true);
      }
      expect([...watch.contacts.values()]).toEqual([]);
    }
    TRAFFIC.sideRoads.comesOut = comesOut;
    expect(seen.size).toBeGreaterThan(1);
  });
});

describe('the closed ends of the highway', () => {
  it.each([[600, -1], [22750, 1]] as const)('from %i m on a whole queue turns off, one close behind the other', (s, way) => {
    const watch = new Watch(road, 'none', s, { ground, player: { speed: 0, d: 40 } });
    const { sideRoads } = (watch.traffic as unknown as { setting: Setting }).setting;
    for (const sideRoad of sideRoads.all) sideRoad.rests = Infinity; // nobody comes out
    const queue = (['suv', 'camper', 'hatch', 'van', 'sedan2'] as const).map((model, k) => watch.traffic.place(model, s - way * k * 22, way));
    for (const c of queue) c.looksIn = Infinity; // and nobody lets the others pass at a pullout
    const { off } = sideRoads.last[way]!.tracks[way];
    const inside = new Set<Driver>();
    let slowest = 0;
    watch.run(75, () => {
      for (const c of queue) {
        slowest = Math.max(slowest, c.stood);
        if (c.track === off && c.x > off.at + 40) inside.add(c);
      }
    });
    expect(inside.size).toBe(queue.length);
    expect(slowest).toBeLessThan(6);
    expect([...watch.contacts.values()]).toEqual([]);
  });

  it.each([[600, -1], [23000, 1]] as const)('at %i m everybody turns off before the barrier, or stops there', (s, way) => {
    const watch = new Watch(road, 'busy', s, { seed: 2, ground });
    let last = 0;
    watch.run(300, (_, { drivers }) => { for (const c of drivers) if (c.way === way && !c.track) last = Math.max(last, c.x); });
    expect(last).toBeLessThan(road.length - 20);
    expect([...watch.contacts.values()]).toEqual([]);
    // and somebody comes from there as well
    expect(watch.drivers.some((c) => c.way === -way && c.x < 2600)).toBe(true);
  });
});

describe('a player who waits near a closed end, for example where the drive begins', () => {
  it.each([[60, 1, 'busy', 1], [23350, -1, 'full', 3]] as const)('at %i m, way %i, with %s traffic (%i): nobody drives on to the barrier and stands there in the lane', (s, way, level, seed) => {
    const watch = new Watch(road, level, s, { seed, ground, player: { way, d: 1.8 * way } });
    let [longest, turned] = [0, 0];
    watch.run(240, (_, { drivers }) => {
      for (const c of drivers) {
        if (c.way === way) continue;
        if (c.track?.leaves && c.x > c.track.at + 40) turned = Math.max(turned, c.id);
        else if (c.task !== 'stand' && c.task !== 'wait' && !c.track) longest = Math.max(longest, c.stuck);
      }
    }, 60);
    expect(turned).toBeGreaterThan(0);
    expect(longest).toBeLessThan(75);
    expect([...watch.contacts.values()]).toEqual([]);
  });
});

describe('at the beginning of the map', () => {
  it.each([[300, 1, 192], [23300, -1, 462]] as const)('at %i m everybody has a place, and nobody comes from where the highway is closed', (s, way, corner) => {
    for (let seed = 1; seed <= 12; seed++) {
      const watch = new Watch(road, 'full', s, { seed, ground });
      for (const c of watch.drivers) if (c.way === way && c.task === 'drive') expect(c.x, `${c.model}, seed ${seed}`).toBeGreaterThan(corner);
      if (seed > 4) continue;
      watch.run(20);
      expect([...watch.astray.values()]).toEqual([]);
    }
  });

  it('somebody who stands right there points along the road', () => {
    const watch = new Watch(road, 'none', 300);
    const c = watch.traffic.place('semi', 5, 1);
    watch.frame();
    expect(Number.isFinite(c.position.x + c.quaternion.w)).toBe(true);
    const { tx, tz } = road.at(5);
    const { x, y, z, w } = c.quaternion;
    expect(2 * (x * z + w * y) * tx + (1 - 2 * (x * x + y * y)) * tz).toBeGreaterThan(0.99);
  });
});

describe('uphill', () => {
  it('a full dump truck crawls, and a car does not', () => {
    const watch = new Watch(road, 'none', 18000);
    const slow: Record<string, number> = {};
    for (const model of ['dump-truck', 'sedan2'] as const) {
      const c = watch.traffic.place(model, 18300, -1);
      let least = Infinity;
      watch.run(90, () => { if (c.x > road.length - 18000) least = Math.min(least, c.speed); });
      slow[model] = least / MPH;
      watch.traffic.remove(c);
    }
    expect(slow['dump-truck']).toBeLessThan(33);
    expect(slow['sedan2']).toBeGreaterThan(slow['dump-truck']! + 3);
  });
});
