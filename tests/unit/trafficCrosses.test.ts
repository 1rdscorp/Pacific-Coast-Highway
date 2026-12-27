/** Somebody crosses the player's lane, to turn off or on his way out of a side road. The player has the right of way: he needs not brake, nobody sounds the horn at him, and auto-drive knows that such a one will be gone. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { TrafficModelId } from '../../src/config/trafficModels';
import type { Ground } from '../../src/map/Ground';
import type { RoadPath } from '../../src/map/RoadPath';
import type { Driver } from '../../src/traffic/Driver';
import type { Setting } from '../../src/traffic/Setting';
import type { SideRoad } from '../../src/traffic/SideRoads';
import { startOut, waitInside } from '../../src/traffic/tasks/turnOff';
import { loadRoad } from './helpers';
import { report } from './physicsRig';
import { MPH } from './platoon';
import { landBeside, Watch } from './trafficWatch';

let road: RoadPath;
let ground: Ground;
beforeAll(async () => {
  road = await loadRoad();
  ground = await landBeside(road);
});

/** The one that crosses comes south to the last side road there; the player comes north with a truck and its trailer. */
const LENGTH = 21;
const WAY = -1;
/** How much of his lane the player takes, metres to the left of the centreline as somebody sees it who comes south. */
const TAKES = [-3.1, -0.5] as const;
const inHisLane = (c: Driver): boolean => c.left < TAKES[1] && c.right > TAKES[0];

/** He has made up his mind to turn off there. */
function turnsOff(c: Driver, sideRoad: SideRoad): void {
  c.sideRoad = c.passedBy = sideRoad;
  c.track = sideRoad.tracks[c.way].off;
  sideRoad.leaving.push(c);
  c.begin('turnOff');
}

type Crosses = 'turns left' | 'comes out';

/** The player is so many metres away from the corner when it begins. Gives the seconds between the moment when the other one is out of his lane and that when he gets there: below 0 if he has been first. */
function meet(model: TrafficModelId, what: Crosses, away: number, mph: number, gains = 0) {
  const watch = new Watch(road, 'none', 22900, { ground, player: { length: LENGTH, width: 2.6, way: WAY, d: 40, speed: 0 } });
  const { sideRoads } = (watch.traffic as unknown as { setting: Setting }).setting;
  const sideRoad = sideRoads.last[1]!;
  const { off, on } = sideRoad.tracks[1];
  const c = watch.traffic.place(model, off.at - 110, 1);
  let corner = off.at + 6; // where he meets the player
  if (what === 'turns left') turnsOff(c, sideRoad);
  if (what === 'comes out') {
    waitInside(c, sideRoad);
    c.x = on.before(14) + c.nose;
    c.y = c.tail = on.side(c.x - c.nose);
    c.settle();
    startOut(c);
    corner = on.at - 6;
  }
  Object.assign(watch.player, { s: corner + away + LENGTH / 2, d: 1.8 * WAY, speed: mph * MPH });
  let [out, there, horn] = [Infinity, Infinity, false];
  let [least, told] = [Infinity, 0];
  watch.run(45, (player) => {
    player.speed = Math.min(mph * MPH + gains * watch.time, 45 * MPH);
    const front = player.s - LENGTH / 2;
    horn ||= c.horn;
    if (inHisLane(c)) out = watch.time;
    if (there === Infinity && front < corner) there = watch.time;
    if (there < Infinity) return;
    const ahead = watch.traffic.ahead(front, player.d, WAY, 300, player.speed);
    if (!ahead) return;
    told++;
    least = Math.min(least, ahead.speed);
  });
  expect([...watch.contacts.values()]).toEqual([]);
  return { spare: out < there ? there - out : -1, horn, told, least };
}

describe('whoever crosses the lane of the player', () => {
  it.each<[TrafficModelId, Crosses, number, number]>([
    ['suv', 'turns left', 33, 0], ['suv', 'turns left', 50, 0], ['suv', 'turns left', 15, 1], ['camper', 'turns left', 40, 0], ['motorcycle', 'turns left', 40, 0],
    ['suv', 'comes out', 33, 0], ['suv', 'comes out', 50, 0], ['suv', 'comes out', 15, 1], ['camper', 'comes out', 40, 0],
  ])('%s %s: gone well before he gets there at %i mph (and %i m/s^2 more), or waits; and no horn', (model, what, mph, gains) => {
    let [before, after, tight] = [0, 0, Infinity];
    const begins = what === 'turns left' ? 8 * mph * MPH + 32 * gains : 0; // he needs so many seconds to get to the corner
    for (let away = begins + 40; away <= begins + 400; away += 15) {
      const { spare, horn, told, least } = meet(model, what, away, mph, gains);
      expect(horn, `the horn, from ${away} m`).toBe(false);
      if (spare < 0) {
        after++;
        continue;
      }
      before++;
      tight = Math.min(tight, spare);
      expect(told, `from ${away.toFixed(0)} m, auto-drive heard of somebody at ${least.toFixed(1)} m/s`).toBe(0);
    }
    report(`${model} ${what}, player at ${mph} mph: ${before} went before him, ${after} after him; ${tight.toFixed(1)} s to spare at least`);
    expect(tight).toBeGreaterThan(2.5);
    expect(before).toBeGreaterThan(2);
    expect(after).toBeGreaterThan(2);
  });

  it('counts as something that stands there when he gets in the way all the same, and not as one who comes head-on', () => {
    const watch = new Watch(road, 'none', 22900, { ground });
    const sideRoad = (watch.traffic as unknown as { setting: Setting }).setting.sideRoads.last[1]!;
    const { off } = sideRoad.tracks[1];
    const c = watch.traffic.place('suv', off.at - 110, 1);
    turnsOff(c, sideRoad);
    watch.run(30, () => {
      if (!inHisLane(c) || !off.has(c.x - c.nose)) return;
      const nose = c.x - c.lag;
      const near = watch.traffic.ahead(nose + 12, -1.8, WAY, 100, 14)!;
      expect(near.gap).toBeCloseTo(12, 1);
      expect(near.speed).toBe(0);
      expect(watch.traffic.ahead(nose + 150, -1.8, WAY, 300, 14)).toBeNull();
      expect(watch.traffic.ahead(nose + 150, -1.8, WAY, 300)).not.toBeNull(); // who does not say how fast he is hears of everybody
      watch.time = Infinity;
    });
    expect(watch.time).toBe(Infinity);
  });
});
