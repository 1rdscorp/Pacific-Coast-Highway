/** Drivers do not get into each other's way where one of them could have waited, and they do not mind what is no trouble. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Ground } from '../../src/map/Ground';
import type { RoadPath } from '../../src/map/RoadPath';
import type { Chance } from '../../src/traffic/Chance';
import type { Driver } from '../../src/traffic/Driver';
import { staysFree } from '../../src/traffic/gaps';
import type { Setting } from '../../src/traffic/Setting';
import { considerTurn } from '../../src/traffic/tasks/turnOff';
import { loadRoad } from './helpers';
import { boxOf, reaches } from './onTheGround';
import { MPH } from './platoon';
import { landBeside, showAll, Watch, wreck } from './trafficWatch';

let road: RoadPath;
let ground: Ground;
beforeAll(async () => {
  road = await loadRoad();
  ground = await landBeside(road);
  showAll();
});

const CAR = { length: 4.9, width: 1.86 };
/** Out of everybody's way. */
const NOWHERE = 500;
const settingOf = ({ traffic }: Watch): Setting => (traffic as unknown as { setting: Setting }).setting;
/** Dice that always say yes. */
const YES = { next: () => 0, between: ([a]: readonly [number, number]) => a } as unknown as Chance;

it.each([[1900, 1], [21130, 1], [15600, 1]] as const)('the player waits in a queue beside wide gravel (%i m): nobody passes him there, because there is no way back into the lane', (s, way) => {
  const watch = new Watch(road, 'none', s, { ground, player: { ...CAR, way } });
  const { traffic } = watch;
  const [first, comes] = [traffic.place('suv', s + 10, way), traffic.place('hatch', s - 150, way)];
  watch.run(90, () => { first.speed = first.accel = 0; });
  expect(comes.s).toBeLessThan(s - 5);
  expect(comes.speed).toBe(0);
  expect([...watch.contacts.values()]).toEqual([]);
});

describe('somebody who turns left across the other lane', () => {
  /** He is on the way to the fourth side road, so many metres into the corner, and his tail is so much further to the right. */
  function turns(watch: Watch, into: number, speed: number, tail = 0): Driver {
    const { sideRoads, road: highway } = settingOf(watch);
    const { off } = sideRoads.all[3]!.tracks[-1];
    const c = watch.traffic.place('suv', road.length - off.at + 105, -1);
    considerTurn(c, sideRoads, YES, 9300);
    expect(c.track).toBe(off);
    const x = off.at + c.nose + into;
    Object.assign(c, { x, s: road.length - x, y: off.side(x - c.nose), lag: off.lag(x - c.nose), speed });
    c.settle();
    c.tail = c.y + tail;
    c.rig.settle();
    highway.sort();
    return c;
  }

  it('does not take somebody for parked who has only stopped for a moment', () => {
    const watch = new Watch(road, 'none', 9300, { ground, player: { ...CAR, d: NOWHERE } });
    const c = turns(watch, -1, 0);
    const other = watch.traffic.place('hatch', c.s - 24, 1);
    const { road: highway } = settingOf(watch);
    Object.assign(other, { speed: 0, stood: 1 });
    expect(staysFree(highway, c, 17, 6)).toBe(false);
    other.stood = 60; // that one waits for something else
    expect(staysFree(highway, c, 17, 6)).toBe(true);
  });

  it('who creeps past the line when somebody comes stops there, with his nose still on his own side', () => {
    const watch = new Watch(road, 'none', 9300, { ground, player: { ...CAR, d: NOWHERE } });
    const c = turns(watch, 0.2, 1.4);
    const other = watch.traffic.place('sedan2', c.s - 85, 1);
    let least = Infinity;
    for (let k = 0; k < 600 && other.rear < c.s; k++) watch.run(1 / 60, () => { least = Math.min(least, c.left); });
    expect(other.rear).toBeGreaterThan(c.s);
    expect(least).toBeGreaterThan(-0.1);
    expect(watch.hardest).toBeLessThan(4);
    watch.run(20);
    expect(c.left).toBeLessThan(-8); // and then he goes
    expect([...watch.contacts.values()]).toEqual([]);
  });

  it('who has to back out of there again waits until nobody comes in the lane behind him', () => {
    const watch = new Watch(road, 'none', 9300, { ground, player: { ...CAR, d: NOWHERE } });
    const c = turns(watch, 10, 0, 1.6);
    const { y } = c;
    watch.wrecks.push(wreck(c.s - 9, c.s - 3, -c.left - 0.6, -c.left + 4)); // right before him, beyond the other lane
    const { traffic } = watch;
    const others = [90, 112, 134, 156].map((metres) => traffic.place('van', c.s + metres, -1));
    for (const one of others) one.speed = 10;
    watch.run(60);
    expect(c.y).toBeGreaterThan(y + 1);
    expect(watch.hardest).toBeLessThan(4);
    expect([...watch.contacts.values()]).toEqual([]);
  });
});

it('at the last side road before the closed end somebody waits behind a player who has only stopped for a moment, and turns off after that', () => {
  const watch = new Watch(road, 'none', 23060, { ground, player: { ...CAR } });
  const { sideRoads } = settingOf(watch);
  const c = watch.traffic.place('camper', 22800, 1);
  considerTurn(c, sideRoads, YES);
  expect(c.track).toBe(sideRoads.last[1]!.tracks[1].off);
  watch.run(28, (player) => { if (watch.time > 24) player.speed = Math.min(12, player.speed + 2 / 60); });
  expect(c.task).toBe('turnOff');
  watch.run(60, (player) => { if (player.s > road.length - 40) player.speed = 0; });
  expect(c.left > 5 || c.right < -5 || !watch.drivers.includes(c)).toBe(true);
  expect([...watch.contacts.values()]).toEqual([]);
});

it('nobody honks at a player who waits at the closed end of the highway, nor squeezes past him', () => {
  const watch = new Watch(road, 'none', road.length - 32, { ground, player: { ...CAR } });
  const c = watch.traffic.place('camper', road.length - 150, 1);
  let honks = 0;
  watch.run(120, () => { honks += Number(c.horn); });
  expect(honks).toBe(0);
  expect(c.s).toBeLessThan(watch.player.s - 5);
});

it.each([[1, 'pickup'], [2, 'van'], [3, 'box-truck'], [4, 'suv-large']] as const)('the player comes with his wheels a foot and a half over the line (%i): a %s moves over a little, without a fright and without the horn', (seed, model) => {
  const watch = new Watch(road, 'none', 10400, { seed, ground, player: { ...CAR, way: -1, d: -CAR.width / 2 + 0.44, speed: 40 * MPH } });
  const c = watch.traffic.place(model, 9900, 1);
  let honks = 0;
  watch.run(25, () => { honks += Number(c.horn); });
  expect(c.s).toBeGreaterThan(watch.player.s + 50);
  expect(honks).toBe(0);
  expect(watch.hardest).toBeLessThan(3);
  expect([...watch.contacts.values()]).toEqual([]);
});

it('a truck with a trailer does not pull out behind somebody who stands so close before it that the trailer would touch him', () => {
  const watch = new Watch(road, 'none', 18900);
  const { traffic } = watch;
  const [semi, stands] = [traffic.place('semi', 18900, 1), traffic.place('suv', 18930, 1)];
  Object.assign(semi, { y: 7.4, speed: 0 });
  Object.assign(stands, { x: semi.x + 18.5 + stands.long, y: 5.4, speed: 0 });
  for (const [c, task] of [[semi, 'wait'], [stands, 'stand']] as const) {
    c.settle();
    c.rig.settle();
    c.begin(task);
  }
  stands.stays = 15;
  watch.run(50);
  expect(semi.s).toBeGreaterThan(18960);
  expect([...watch.contacts.values()]).toEqual([]);
});

it.each([4, 6])('a truck with a trailer swings out early enough in bends: its tail hardly ever comes over the centreline (%i)', (seed) => {
  const watch = new Watch(road, 'none', 11900, { seed, ground, player: { ...CAR, d: NOWHERE } });
  const semi = watch.traffic.place('semi', 11900, 1);
  let [over, all, most] = [0, 0, 0];
  watch.run(460, (player) => {
    player.s = semi.x;
    for (const v of watch.traffic.vehicles) {
      const metres = reaches(road, boxOf(v), 1).over;
      all++;
      over += Number(metres > 0.1);
      most = Math.max(most, metres);
    }
  });
  expect(semi.x).toBeGreaterThan(18000);
  expect(over / all).toBeLessThan(0.018);
  expect(most).toBeLessThan(0.35);
}, 60_000);
