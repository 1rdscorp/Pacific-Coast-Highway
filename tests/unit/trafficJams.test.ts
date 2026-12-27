/** The player drives, and nobody locks the road ahead of him for good: whoever is held up half way into a pullout gets out of the lane again, and one key clears a queue that stands there all the same. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LEVELS, TRAFFIC } from '../../src/config/traffic';
import type { TrafficModelId } from '../../src/config/trafficModels';
import type { Ground } from '../../src/map/Ground';
import type { RoadPath } from '../../src/map/RoadPath';
import type { Driver } from '../../src/traffic/Driver';
import { gapBehind } from '../../src/traffic/gaps';
import type { Setting } from '../../src/traffic/Setting';
import { expectNoTouch, freeDrive, type Outing } from './freeDrive';
import { loadRoad } from './helpers';
import { LONG_MS } from './physicsRig';
import { landBeside, Watch, type Player } from './trafficWatch';

let road: RoadPath;
let ground: Ground;
beforeAll(async () => {
  road = await loadRoad();
  ground = await landBeside(road);
});

const CAR = { length: 4.9, width: 1.86 };
const settingOf = ({ traffic }: Watch): Setting => (traffic as unknown as { setting: Setting }).setting;

/** The player drives along at 45 mph where nobody is in his way, and keeps his distance to whoever is ahead. */
const cruises = ({ traffic }: Watch) => (player: Player): void => {
  const { s, d, way, speed, length } = player;
  const ahead = traffic.ahead(s + (way * length) / 2, d, way, 200);
  let accel = Math.min(1.8, 20 - speed);
  if (ahead) accel = Math.min(accel, 1.8 * (1 - ((3 + Math.max(0, speed * 1.8 + (speed * (speed - ahead.speed)) / 3.8)) / Math.max(ahead.gap, 0.2)) ** 2));
  player.speed = Math.max(0, speed + Math.max(-9, accel) / 60);
};

describe('somebody stops at nearly every pullout, and others already stand there', () => {
  const usual = { parked: LEVELS.full.parked, share: TRAFFIC.visits.share };
  beforeAll(() => {
    LEVELS.full.parked = 1;
    TRAFFIC.visits.share = 0.25;
  });
  afterAll(() => {
    LEVELS.full.parked = usual.parked;
    TRAFFIC.visits.share = usual.share;
  });

  it.each([[1, 1], [2, -1], [3, 1], [4, -1], [5, 1], [6, -1]] as const)('the player drives for 15 minutes, and the road is never blocked (seed %i, way %i)', (seed, way) => {
    const watch = new Watch(road, 'full', way > 0 ? 300 : road.length - 300, { seed, ground, player: { ...CAR, way, d: 1.8 * way } });
    const drives = cruises(watch);
    let [longest, stands, who] = [0, 0, ''];
    watch.run(900, (player, { drivers }) => {
      drives(player);
      stands = player.speed < 0.1 ? stands + 1 / 60 : 0;
      for (const c of drivers) {
        if (c.task === 'stand' || Math.min(c.y, c.tail) - c.half > 3.4 || c.track || c.stuck <= longest) continue;
        longest = c.stuck;
        who = `${c.model} ${c.task} at ${c.s.toFixed(0)} m, ${c.y.toFixed(1)} m`;
      }
      longest = Math.max(longest, stands);
    }, 30);
    expect(longest, who).toBeLessThan(100);
    expect([...watch.contacts.values()]).toEqual([]);
  }, LONG_MS);

  it('auto-drive gets through with the real car', async () => {
    const outing: Outing = { vehicle: 'car', way: 1, from: 60, to: 6000, level: 'full', seed: 1 };
    const r = await freeDrive(outing);
    expectNoTouch(r, outing);
    expect(r.stood).toBeLessThan(100);
  }, LONG_MS);
});

it('auto-drive gets through fog in full traffic, past a pullout that somebody steers into just when traffic begins to live there', async () => {
  const outing: Outing = { vehicle: 'car', way: 1, from: 60, to: 4300, level: 'full', weather: 'fog', seed: 108 };
  const r = await freeDrive(outing);
  expectNoTouch(r, outing);
  expect(r.stood).toBeLessThan(100);
}, LONG_MS);

describe('somebody has stopped behind a parked car, his nose beside the lane and his tail still in it', () => {
  const S = 2820;
  /** Puts somebody there: his front bumper is so many metres to the right of the centreline and so far behind the car that is parked at `S`. */
  function held(watch: Watch, model: TrafficModelId, y: number, gap: number): Driver {
    const { traffic } = watch;
    const { pullouts, road: highway } = settingOf(watch);
    const [parks, c] = [traffic.place('sedan2', S, 1), traffic.place(model, S - 10, 1)];
    Object.assign(parks, { x: S, y: 5.3, speed: 0 });
    Object.assign(c, { x: parks.rear - gap, y, speed: 0 });
    for (const one of [parks, c]) {
      one.settle();
      one.rig.settle();
      pullouts.enter(pullouts.at(1, S - 5)!, one);
    }
    parks.begin('stand');
    parks.stays = Infinity;
    c.begin('pullOver');
    Object.assign(c, { tail: 2.3, slowAt: c.x - 10, standsAt: S + 40, standsBeside: 5.3 });
    c.shift(5.3, 26);
    highway.sort();
    return c;
  }
  /** The next ones stand close behind him. */
  function queue({ traffic }: Watch, x: number, models: readonly TrafficModelId[]): Driver[] {
    return models.map((model) => {
      const c = traffic.place(model, x, 1);
      Object.assign(c, { x, speed: 0 });
      c.settle();
      c.rig.settle();
      x = c.rear - 3;
      return c;
    });
  }

  it.each([
    ['hatch', 5.2, 0.7, 'nobody'], ['hatch', 5.2, 0.7, 'a queue'], ['suv-large', 4.3, 1.2, 'the player'], ['camper', 3.6, 0.4, 'the player'], ['rv-c', 5.2, 1.2, 'a queue'], ['semi', 4.3, 0.4, 'a queue'],
    ['motorcycle', 4.3, 0.4, 'the player'],
  ] as const)('%s, %f m from the centreline and %f m behind it, and behind him stands %s: he is out of there within a minute', (model, y, gap, behind) => {
    const watch = new Watch(road, 'none', S - 60, { ground, player: { ...CAR, d: behind === 'the player' ? 1.8 : 500 } });
    const c = held(watch, model, y, gap);
    const others = behind === 'a queue' ? queue(watch, c.rear - 3, ['suv', 'rv-c', 'hatch']) : [];
    if (behind === 'the player') watch.player.s = c.rear - 3 - CAR.length / 2;
    const drives = cruises(watch);
    watch.run(60, behind === 'the player' ? drives : undefined);
    expect(c.s).toBeGreaterThan(S + 50);
    for (const one of others) expect(one.s).toBeGreaterThan(S);
    expect([...watch.contacts.values()]).toEqual([]);
  });

  it('whoever is parked and wants to go does not wait for somebody who stands behind him, however close that is, but for whoever still moves or is beside him', () => {
    const watch = new Watch(road, 'none', S - 60, { ground });
    const c = held(watch, 'hatch', 5.2, 2.5);
    const { road: highway } = settingOf(watch);
    const parks = watch.drivers.find((one) => one.task === 'stand')!;
    expect(gapBehind(highway, parks)).toBe(Infinity);
    c.speed = 2;
    expect(gapBehind(highway, parks)).toBe(0);
    Object.assign(c, { speed: 0, x: parks.rear + 1 });
    expect(gapBehind(highway, parks)).toBe(0);
  });

  it('the player asks for a free road: the whole queue ahead of him goes with whoever holds it up, and nobody else', () => {
    const watch = new Watch(road, 'none', S - 200, { ground, player: { ...CAR } });
    const { traffic } = watch;
    const c = held(watch, 'hatch', 5.2, 0.7);
    const others = queue(watch, c.rear - 3, ['suv', 'rv-c', 'semi', 'hatch', 'bus', 'van', 'pickup', 'camper', 'suv']);
    const parks = watch.drivers.find((one) => one.task === 'stand')!;
    const [comes, drives] = [traffic.place('van', S - 60, -1), traffic.place('van', S + 60, 1)];
    const { rear } = others.at(-1)!;
    const reach = traffic.clearQueue(rear - 5, 1);
    expect(reach).toBeCloseTo(c.x - rear + 5, 0);
    expect(new Set(watch.drivers)).toEqual(new Set([parks, comes, drives]));
    expect(traffic.clearQueue(rear - 5, 1)).toBe(0);
  });
});
