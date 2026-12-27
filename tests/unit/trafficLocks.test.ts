/** Traffic must never lock up for good: whatever stands somewhere, after a while somebody finds a way past it, or gives up what he wanted to do. */
import { beforeAll, describe, expect, it } from 'vitest';
import { random } from '../../src/core/math';
import type { Ground } from '../../src/map/Ground';
import type { RoadPath } from '../../src/map/RoadPath';
import type { Chance } from '../../src/traffic/Chance';
import type { Driver, Task } from '../../src/traffic/Driver';
import { staysFree } from '../../src/traffic/gaps';
import { Highway } from '../../src/traffic/Highway';
import type { Setting } from '../../src/traffic/Setting';
import { SideRoads } from '../../src/traffic/SideRoads';
import { considerPullout } from '../../src/traffic/tasks/pullOver';
import { considerTurn } from '../../src/traffic/tasks/turnOff';
import { loadRoad } from './helpers';
import { landBeside, showAll, Watch, wreck } from './trafficWatch';

let road: RoadPath;
let ground: Ground;
let sideRoads: SideRoads;
beforeAll(async () => {
  road = await loadRoad();
  ground = await landBeside(road);
  sideRoads = new SideRoads(new Highway(road), ground);
  showAll();
});

const CAR = { length: 4.9, width: 1.86 };
/** Tractor and trailer in one. */
const TRUCK = { length: 21, width: 2.6 };

/** How many get from before one place of the road to behind another one while the test runs for so many seconds, and the longest that anybody on the road has not got any further meanwhile, seconds. */
function flow(watch: Watch, seconds: number, way: 1 | -1, from: number, to: number): { passed: number; longest: number } {
  const came = new Set<number>();
  const passed = new Set<number>();
  let longest = 0;
  watch.run(seconds, (_, { drivers }) => {
    for (const c of drivers) {
      if (c.way !== way || c.track) continue;
      if ((c.s - from) * way < 0) came.add(c.id);
      else if ((c.s - to) * way > 0 && came.has(c.id)) passed.add(c.id);
      if (c.task !== 'stand' && c.task !== 'wait') longest = Math.max(longest, c.stuck);
    }
  }, 30);
  return { passed: passed.size, longest };
}

describe('something stands in one lane and sticks out into the other', () => {
  it.each([[5337, -1, 0.1], [7661, 1, 0.33], [9800, 1, 0.9]] as const)('at %i m, way %i, by %f m: they drive around it all the same', (s, way, over) => {
    const watch = new Watch(road, 'busy', s, { seed: 3, player: { ...CAR, way, d: way * (CAR.width / 2 - over) } });
    expect(flow(watch, 180, way, s - 20 * way, s + 20 * way).passed).toBeGreaterThan(2);
    expect([...watch.contacts.values()]).toEqual([]);
  });
});

it('something at the far edge of the other lane keeps nobody from driving around what stands in his own', () => {
  const watch = new Watch(road, 'busy', 20485, { seed: 4, ground, player: { ...CAR, d: NOWHERE } });
  watch.wrecks.push(wreck(20481, 20489, 2, 5.2), wreck(20481, 20484, -8.4, -3.5));
  const { passed, longest } = flow(watch, 180, 1, 20465, 20505);
  expect(passed).toBeGreaterThan(3);
  expect(longest).toBeLessThan(90);
  expect([...watch.contacts.values()]).toEqual([]);
});

it('a player who stands but still rocks a little, now forwards and now backwards, does not come towards anybody', () => {
  const watch = new Watch(road, 'busy', 9800, { seed: 3, player: { ...CAR, d: 3 } });
  const passed = new Set<number>();
  watch.run(150, (player, { drivers }) => {
    player.speed = -0.02;
    for (const c of drivers) if (c.way === 1 && c.s > player.s + 20 && c.s < player.s + 60) passed.add(c.id);
  });
  expect(passed.size).toBeGreaterThan(5);
});

describe('two things stand in the two lanes, as after a head-on crash', () => {
  it.each([[20213, 53, 4], [20213, 53, 5], [12000, 70, 5], [2690, 58, 5]])('at %i m, %i m apart: neither queue locks the other one in (traffic %i)', (s, apart, seed) => {
    const watch = new Watch(road, 'busy', s, { seed, player: { ...CAR, way: -1, d: -2.4 } });
    watch.wrecks.push(wreck(s + apart, s + apart + 4.5, 1.2, 3.4));
    const ids = { south: new Set<number>(), north: new Set<number>() };
    let longest = 0;
    watch.run(300, (_, { drivers }) => {
      for (const c of drivers) {
        if (c.task === 'round') (c.way > 0 ? ids.south : ids.north).add(c.id);
        if (Math.abs(c.s - s) < 300 && c.task !== 'stand') longest = Math.max(longest, c.stuck);
      }
    }, 30);
    expect(ids.south.size).toBeGreaterThan(3);
    expect(ids.north.size).toBeGreaterThan(3);
    expect(longest).toBeLessThan(150);
    expect([...watch.contacts.values()]).toEqual([]);
  });

  // found among many places that were tried at random: each of them locked up for another reason
  it.each([
    [14735, 1, 1.5, 104, 2, 'busy', 7, 'the second one stands far away, and is not driven around together with the first'],
    [16152, -1, 2.6, 63, 2, 'full', 13, 'the free way is on the right, but somebody is parked there'],
    [7339, 1, 2, 27, 1.9, 'full', 37, 'there is room to get back into the lane between them'],
    [19650, 1, 3.1, 31, 2.6, 'busy', 42, 'and here'],
    [4178, 1, 2, 22, 1.4, 'busy', 56, 'and here, if one weaves through'],
    [14234.854, 1, 1.4034, 34.54, 2.2976, 'full', 8, 'somebody parks beside it just when the next one wants to go past there'],
    [17939.4, -1, 2.325, 23.3, 1.196, 'busy', 126, 'whoever sets off from afar does not become patient again on the way'],
    [8279, -1, 1.2, 38, 1, 'busy', 5, 'whoever comes from afar goes past those who stand there before he swings out'],
  ] as const)('at %i m, way %i, %f m from the middle, and %i m further on, %f m on the other side, with %s traffic (%i): %s', (s, way, d, apart, y, level, seed, _why) => {
    const watch = new Watch(road, level, s, { seed, ground, player: { ...CAR, way, d: way * d } });
    watch.wrecks.push(wreck(s + apart, s + apart + 4.5, way > 0 ? -y - 1.9 : y, way > 0 ? -y : y + 1.9));
    let longest = 0;
    const went = { south: new Set<number>(), north: new Set<number>() };
    watch.run(300, (_, { drivers }) => {
      for (const c of drivers) {
        if (c.task === 'round') (c.way > 0 ? went.south : went.north).add(c.id);
        if (Math.abs(c.s - s) < 300 && (c.task === 'drive' || c.task === 'round' || c.task === 'back')) longest = Math.max(longest, c.stuck);
      }
    }, 30);
    expect(Math.min(went.south.size, went.north.size)).toBeGreaterThan(1);
    expect(longest).toBeLessThan(150);
    expect([...watch.contacts.values()]).toEqual([]);
  });

  it('two of them 30 m apart in the same lane are passed in one go, because there is no gap to go into between them', () => {
    const watch = new Watch(road, 'busy', 3815, { seed: 12, player: { ...TRUCK, d: 1.3 } });
    watch.wrecks.push(wreck(3856, 3860.5, 1.9, 3.9));
    const { passed, longest } = flow(watch, 300, 1, 3790, 3880);
    expect(passed).toBeGreaterThan(4);
    expect(longest).toBeLessThan(150);
    expect([...watch.contacts.values()]).toEqual([]);
  });
});

/** The setting of the traffic: who is where, and what the map has. */
const settingOf = ({ traffic }: Watch): Setting => (traffic as unknown as { setting: Setting }).setting;
/** Dice that always say yes. */
const YES = { next: () => 0, between: ([a]: readonly [number, number]) => a } as unknown as Chance;
/** Out of everybody's way. */
const NOWHERE = 500;

/** Waits until somebody comes along the way to a place who can do it, and has him begin with that. */
function first(watch: Watch, way: 1 | -1, begins: (c: Driver) => void, task: Task): Driver {
  for (let k = 0; k < 60 * 180; k++) {
    watch.frame();
    for (const c of watch.drivers) {
      if (c.way !== way || c.task !== 'drive' || c.speed < 8) continue;
      begins(c);
      if (c.task === task) return c;
    }
  }
  throw new Error(`nobody begins with ${task}`);
}

describe('a player who takes the place that somebody wants', () => {
  // the lane narrows beside him: they may have to wait for others who come
  it.each([-30, 2, 9, 16, 22])('stands in the pullout when that one is %i m into it: the lane is free again soon', (into) => {
    const watch = new Watch(road, 'busy', 3500, { seed: 6, ground, player: { ...CAR, d: NOWHERE } });
    const { player } = watch;
    const setting = settingOf(watch);
    const place = setting.pullouts.all[1].find(({ from, guests }) => from > 3800 && !guests.length)!;
    const c = first(watch, 1, (one) => {
      if (one.x > place.from - 110 || one.x < place.from - 400) return;
      one.looksIn = 0;
      one.asked = null;
      considerPullout(one, setting.road.on(1).indexOf(one), { ...setting, chance: YES });
    }, 'pullOver');
    const { slowAt } = c;
    while (c.x < slowAt + into) watch.frame();
    player.s = Math.max(slowAt + 12, c.x + 5 + (c.speed * c.speed) / 8);
    player.d = 5.6;
    const { passed, longest } = flow(watch, 150, 1, player.s - 40, player.s + 40);
    expect(passed).toBeGreaterThan(5);
    expect(longest).toBeLessThan(60);
    // he has driven on, or stands beside the lane
    expect(c.s > player.s + 40 || c.left > 3.6 || !watch.drivers.includes(c)).toBe(true);
    expect([...watch.contacts.values()]).toEqual([]);
  });

  it.each([[1, -40], [1, 3], [1, 8], [-1, -40], [-1, 3], [-1, 8]] as const)('stands in the mouth of a side road when somebody (way %i) is %i m into the turn: both lanes are free again soon', (way, into) => {
    const watch = new Watch(road, 'busy', 9340 - 500 * way, { seed: 4, ground, player: { ...CAR, d: NOWHERE } });
    const { player } = watch;
    const { sideRoads: roads } = settingOf(watch);
    const { off } = roads.all[3]!.tracks[way]; // on the right as seen along the route
    const c = first(watch, way, (one) => {
      one.passedBy = null;
      if (one.x < off.at - 90 && one.x > off.at - 300) considerTurn(one, roads, YES);
    }, 'turnOff');
    expect(c.track).toBe(off);
    while (c.x < off.at + c.nose + into && c.task === 'turnOff') watch.frame();
    expect(c.task).toBe('turnOff');
    const place = { x: 0, z: 0 };
    off.point(off.at + 19, place);
    const { s, d } = road.nearest(place.x, place.z);
    Object.assign(player, { s, d });
    // the lane that he comes from, and the one that he may have to cross
    for (const lane of [way, -way] as const) {
      const { passed, longest } = flow(watch, 120, lane as 1 | -1, s - 40 * lane, s + 40 * lane);
      expect(passed).toBeGreaterThan(2);
      expect(longest).toBeLessThan(60);
    }
    expect([...watch.contacts.values()]).toEqual([]);
    expect([...watch.astray.values()]).toEqual([]); // whoever has backed out of the junction stands straight in his lane again
  });

  it.each([1, -1] as const)('stands in the lane (way %i) a little before the corner where somebody wants to turn off: he is driven around all the same', (way) => {
    const watch = new Watch(road, 'busy', 9340 - 500 * way, { seed: 4, ground, player: { ...CAR, d: NOWHERE } });
    const { sideRoads: roads } = settingOf(watch);
    const { off } = roads.all[3]!.tracks[way];
    first(watch, way, (one) => {
      one.passedBy = null;
      if (one.x < off.at - 110 && one.x > off.at - 300) considerTurn(one, roads, YES);
    }, 'turnOff');
    Object.assign(watch.player, { s: way > 0 ? off.at - 60 : road.length - off.at + 60, d: way * 1.8, way });
    const { passed, longest } = flow(watch, 150, way, watch.player.s - 20 * way, watch.player.s + 20 * way);
    expect(passed).toBeGreaterThan(2);
    expect(longest).toBeLessThan(90);
    expect([...watch.contacts.values()]).toEqual([]);
  });
});

describe('somebody far down a side road', () => {
  it('is not on the highway any more, for whoever wants to know whether the other lane is free', () => {
    const highway = new Highway(road);
    const watch = new Watch(road, 'none', 9300, { ground });
    const [stands, asks] = [watch.traffic.place('camper', 9300, -1), watch.traffic.place('suv', 9290, 1)];
    const { off } = sideRoads.all[3]!.tracks[-1];
    highway.add(stands);
    highway.add(asks);
    stands.x = off.at + 200;
    stands.y = stands.tail = stands.claims = off.side(stands.x);
    stands.lag = off.lag(stands.x);
    stands.speed = 0;
    expect(Math.abs(stands.y)).toBeGreaterThan(150);
    expect(staysFree(highway, asks, 60, 12)).toBe(true);
    stands.y = stands.tail = stands.claims = 1.8;
    expect(staysFree(highway, asks, 60, 12)).toBe(false);
  });
});

it('a player stands beside a pullout: whoever drives around him there keeps clear of somebody who is parked, and does not get caught between the two', () => {
  const watch = new Watch(road, 'full', 18810, { seed: 3, ground, player: { ...CAR, way: -1, d: -1.8 } });
  const { passed, longest } = flow(watch, 240, -1, 18850, 18780);
  expect(passed).toBeGreaterThan(5);
  expect(longest).toBeLessThan(120);
  expect([...watch.contacts.values()]).toEqual([]);
});

it('whoever is held up half way into a pullout by somebody who is parked there backs out again, and the lane is free', () => {
  const watch = new Watch(road, 'none', 2800, { ground });
  const { traffic } = watch;
  const { pullouts } = settingOf(watch);
  const place = pullouts.all[1].find(({ from, to }) => from < 2800 && to > 2815)!;
  const [parks, c, next] = [traffic.place('sedan2', 2807, 1), traffic.place('camper', 2797, 1), traffic.place('hatch', 2700, 1)];
  parks.y = 5.9;
  parks.speed = c.speed = 0;
  parks.settle();
  parks.rig.settle();
  parks.begin('stand');
  parks.stays = Infinity;
  Object.assign(c, { y: 3.9, slowAt: 2785, standsAt: 2830, standsBeside: 5 });
  c.settle();
  c.rig.settle();
  pullouts.enter(place, c);
  c.begin('pullOver');
  c.shift(c.standsBeside, 26);
  expect(parks.left - c.half - 3.9).toBeLessThan(0.25); // he cannot get past
  watch.run(45);
  expect(c.s).toBeGreaterThan(2900);
  expect(next.s).toBeGreaterThan(2900);
  expect([...watch.contacts.values()]).toEqual([]);
});

describe('whoever does not get any further for minutes', () => {
  it('turns around as soon as nobody sees that', () => {
    const watch = new Watch(road, 'none', 9300, { player: { ...CAR, s: 10350 } });
    watch.wrecks.push(wreck(9320, 9326, -3.4, 3.4)); // from edge to edge
    const c = watch.traffic.place('van', 9250, 1);
    watch.run(100);
    expect(watch.drivers).toContain(c);
    watch.run(50);
    expect(watch.drivers).not.toContain(c);
  });
});

describe('the closed ends of the highway', () => {
  it.each([[1500, -1], [22000, 1]] as const)('at %i m nobody who is too long for the last side road is on the way there', (s, way) => {
    const watch = new Watch(road, 'full', s, { seed: 7, ground });
    const { off } = sideRoads.last[way]!.tracks[way];
    let [turned, stands] = [0, 0];
    watch.run(240, (_, { drivers }) => {
      stands = 0;
      for (const c of drivers) {
        if (c.way !== way) continue;
        if (c.x < road.length + 1 && !c.track) stands += Number(c.x > road.length - 60);
        if (c.track?.at === off.at) turned++;
      }
    });
    expect(turned).toBeGreaterThan(0);
    expect(stands).toBeLessThan(2);
    expect([...watch.contacts.values()]).toEqual([]);
  });
});

describe('in the long run', () => {
  /** The player stands somewhere for five minutes: in a lane or half in it, in a pullout, or at a side road. Each time somewhere else, among other people. */
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])('nobody waits for ever, wherever the player stops (place %i)', (seed) => {
    const any = random(seed * 991);
    const way = any() < 0.5 ? 1 : -1;
    const long = any() < 0.3;
    const player = { ...(long ? TRUCK : CAR), way, d: way * (0.3 + any() * 5.5) } as const;
    let s = 2000 + any() * (road.length - 4000);
    while (road.isBridge(s)) s += 50; // on a bridge a truck with a trailer really does not get past a car in the middle of the road
    const watch = new Watch(road, seed % 2 ? 'busy' : 'full', s, { seed, ground, player });
    let [longest, who] = [0, ''];
    watch.run(300, (_, { drivers }) => {
      for (const c of drivers) {
        // beside the road one may wait as long as one likes
        if (c.task === 'stand' || c.task === 'wait' || c.task === 'comeOut' || c.stuck <= longest) continue;
        longest = c.stuck;
        who = `${c.model} ${c.task} at ${c.s.toFixed(0)} m, ${c.y.toFixed(1)} m`;
      }
    }, 30);
    expect(longest, who).toBeLessThan(150);
    expect([...watch.contacts.values()]).toEqual([]);
  });
});
