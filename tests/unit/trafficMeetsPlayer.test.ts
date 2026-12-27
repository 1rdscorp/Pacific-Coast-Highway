import { beforeAll, describe, expect, it } from 'vitest';
import { TRAFFIC } from '../../src/config/traffic';
import type { RoadPath } from '../../src/map/RoadPath';
import type { Driver } from '../../src/traffic/Driver';
import { loadRoad } from './helpers';
import { between, boxAt, boxOf } from './onTheGround';
import { MPH } from './platoon';
import { Watch, wreck, type Player } from './trafficWatch';

let road: RoadPath;
beforeAll(async () => { road = await loadRoad(); });

const CAR = { length: 4.9, width: 1.86 };
/** Tractor and trailer in one, which is what traffic has to get around. */
const TRUCK = { length: 21, width: 2.6 };
/** Places with all kinds of road: wide and open, a bend, a steep hill with a wall of rock on one side and a drop on the other. */
const PLACES = [9800, 12400, 16600, 21000];

/** Somebody who looks ahead, too: no faster than `wish`, and slower behind others. */
function drive(player: Player, { traffic }: Watch, wish: number): void {
  const { s, d, way, length } = player;
  const ahead = traffic.ahead(s + (way * length) / 2, d, way, 200);
  let speed = Math.min(wish, player.speed + 2.5 / 60);
  if (ahead) speed = Math.min(speed, Math.sqrt(Math.max(0, ahead.speed) ** 2 + 2 * 3 * Math.max(0, ahead.gap - 3)));
  player.speed = Math.max(0, speed, player.speed - 8 / 60);
}

/** All who come up behind the player or stand there. */
const behind = ({ drivers, player }: Watch, metres = 400): Driver[] =>
  drivers.filter((c) => c.way === player.way && c.task !== 'stand' && (player.s - c.s) * player.way > 0 && (player.s - c.s) * player.way < metres);

describe('a player who is in the way', () => {
  it.each(PLACES)('stands in the lane at %i m: they stop, wait, lose patience, and drive around him when nobody comes', (s) => {
    const watch = new Watch(road, 'busy', s, { player: CAR, seed: 3 });
    const passed = new Set<number>();
    let [most, hazards, horns] = [0, false, 0];
    watch.run(240, (player, { drivers }) => {
      for (const c of drivers) {
        if (c.way !== player.way || Math.abs(c.s - player.s) > 60) continue;
        if (c.task === 'round') passed.add(c.id);
        hazards ||= c.signal === 'both';
        if (c.horn && c.speed < 1) horns++;
      }
      most = Math.max(most, behind(watch, 250).filter((c) => c.speed < 0.5).length);
    });
    expect([...watch.contacts.values()]).toEqual([]);
    expect(watch.hardest).toBeLessThan(6);
    expect(passed.size).toBeGreaterThan(2);
    expect(hazards).toBe(true);
    if (s !== 9800) expect(horns).toBeGreaterThan(0); // there one sees far, and nobody has to wait for long
    expect(most).toBeLessThan(16); // not all of the traffic of a day
  });

  it.each(PLACES)('stands there with a truck and its trailer, at %i m', (s) => {
    const watch = new Watch(road, 'normal', s, { player: { ...TRUCK, way: -1, d: -1.8 }, seed: 8 });
    const passed = new Set<number>();
    watch.run(300, (_, { drivers }) => { for (const c of drivers) if (c.task === 'round' && c.speed > 3) passed.add(c.id); });
    expect([...watch.contacts.values()]).toEqual([]);
    expect(passed.size).toBeGreaterThan(0);
  });

  it('stands beside the lane in a tight bend with a truck: a bus, whose nose swings out there, does not squeeze past', () => {
    const player = { ...TRUCK, way: -1, d: -4.7 } as const;
    const watch = new Watch(road, 'none', 20258.7, { player });
    const bus = watch.traffic.place('bus', 20450, -1);
    let least = Infinity;
    watch.run(50, ({ s, d, length, width }) => {
      bus.sideWave = -1; // in the middle of the lane, where the bend would take it to the right
      least = Math.min(least, between(boxAt(road, s, d, length, width), boxOf(bus)));
    });
    expect(bus.s).toBeLessThan(20200);
    expect(least).toBeGreaterThan(0.5);
  });

  it.each(PLACES)('stands half in the lane at %i m: they get past him slowly', (s) => {
    const watch = new Watch(road, 'normal', s, { player: { ...CAR, d: 3.3 }, seed: 5 });
    const passed = new Set<number>();
    watch.run(180, (player, { drivers }) => {
      for (const c of drivers) if (c.way === 1 && c.task === 'round' && Math.abs(c.s - player.s) < 5) {
        passed.add(c.id);
        expect(c.speed).toBeLessThan(9);
      }
    });
    expect([...watch.contacts.values()]).toEqual([]);
    expect(passed.size).toBeGreaterThan(2);
  });

  it.each(PLACES)('stops, drives off, and stops again, at %i m', (s) => {
    const watch = new Watch(road, 'busy', s, { player: CAR, seed: 11 });
    watch.run(260, (player, all) => {
      const phase = all.time % 50;
      if (phase < 26) drive(player, all, 20);
      else player.speed = Math.max(0, player.speed - 7 / 60);
    });
    expect([...watch.contacts.values()]).toEqual([]);
  });

  it('brakes as hard as he can, again and again, with somebody close behind, who gets a fright and sounds the horn', () => {
    let [tried, frights] = [0, 0];
    for (let seed = 1; seed <= 8; seed++) {
      const watch = new Watch(road, 'full', 7300, { player: CAR, seed });
      watch.run(75, (player, all) => drive(player, all, 12));
      if (behind(watch, 40).length) tried++;
      let honks = 0;
      watch.run(20, (player) => {
        player.speed = Math.max(0, player.speed - 9.5 / 60);
        for (const c of behind(watch, 60)) if (c.horn && c.speed > 2) honks++;
      });
      if (honks) frights++;
      expect([...watch.contacts.values()]).toEqual([]);
    }
    expect(tried).toBeGreaterThan(3);
    expect(frights).toBeGreaterThan(3);
  });

  it('makes a queue stop behind him: they stand with their wheels straight and do not slide sideways', () => {
    const watch = new Watch(road, 'full', 12400, { player: CAR, seed: 3 });
    const before = new Map<number, number>();
    let stood = 0;
    watch.run(100, (_, { drivers }) => {
      for (const c of drivers) {
        const sideways = Math.abs(c.y - (before.get(c.id) ?? c.y)) * 60;
        before.set(c.id, c.y);
        if (c.task !== 'drive') continue;
        expect(sideways).toBeLessThan(0.2 * c.speed + 0.01);
        if (c.speed > 0.05) continue;
        stood++;
        expect(Math.abs(c.steer)).toBeLessThan(0.25);
      }
    });
    expect(stood).toBeGreaterThan(100);
  });

  it('crawls along at 10 mph: a queue forms, and nobody pushes', () => {
    const watch = new Watch(road, 'busy', 9000, { player: CAR, seed: 2 });
    watch.run(150, (player, all) => drive(player, all, 10 * MPH));
    expect([...watch.contacts.values()]).toEqual([]);
    const queue = behind(watch, 120);
    expect(queue.length).toBeGreaterThan(2);
    for (const c of queue) expect(c.speed).toBeLessThan(15 * MPH);
  });

  it('stands in front of somebody who wants to leave a pullout: he waits there, and keeps the lane free for others', () => {
    const watch = new Watch(road, 'none', 10100, { player: { ...CAR, s: 10128, d: 5.6 } });
    const { traffic } = watch;
    watch.frame();
    const c = traffic.place('suv', 10118, 1);
    c.y = c.tail = c.claims = 5.6;
    c.speed = 0;
    c.starts = true;
    c.begin('wait');
    c.rig.settle();
    const passing = traffic.place('hatch', 9950, 1);
    watch.run(25);
    expect(c.task).toBe('wait');
    expect(passing.s).toBeGreaterThan(10250);
    watch.run(12, (player) => { player.speed = Math.min(10, player.speed + 0.05); });
    expect(c.task).toBe('drive');
    expect([...watch.contacts.values()]).toEqual([]);
  });

  it('drives in the wrong lane: they sound the horn, flash, move over and stop', () => {
    const watch = new Watch(road, 'busy', 9000, { player: { ...CAR, d: -1.8 }, seed: 4 });
    const warned = { horn: false, high: false, aside: 0 };
    let near = Infinity;
    watch.run(60, (player, { drivers }) => {
      player.speed = Math.min(15, player.speed + 2 / 60);
      for (const c of drivers) {
        const gap = c.s - player.s;
        if (c.way !== -1 || gap < 0 || gap > 120 || c.task === 'stand') continue;
        warned.horn ||= c.horn;
        warned.high ||= c.lights === 'high';
        if (gap < 25 && gap < near) {
          near = gap;
          warned.aside = Math.max(warned.aside, c.y);
          expect(c.speed).toBeLessThan(9); // from 18 m/s
        }
      }
    });
    expect(warned.horn).toBe(true);
    expect(warned.high).toBe(true);
    expect(warned.aside).toBeGreaterThan(2);
  });

  it('passes somebody and cuts in right in front of him', () => {
    let cut = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const watch = new Watch(road, 'busy', 7000, { player: { ...CAR, d: -1.8 }, seed });
      watch.run(60, (player, all) => {
        const { drivers } = all;
        for (const c of drivers) if (c.way === -1 && Math.abs(c.s - player.s) < 250) all.traffic.remove(c); // nobody comes: this is not about them
        if (player.d >= 1.8) {
          drive(player, all, 14);
          return;
        }
        const mine = drivers.filter((c) => c.way === 1 && c.task !== 'stand');
        const beside = mine.some((c) => player.s + 4 > c.s - c.long && player.s - 7 < c.s + c.kind.ahead);
        player.speed = Math.min(24, player.speed + 3 / 60);
        const back = player.d > -1.8 || (!beside && player.speed > 18 && mine.some((c) => player.s - c.s > 0 && player.s - c.s < 14));
        if (!back) return;
        if (player.d === -1.8) cut++;
        player.d = Math.min(1.8, player.d + 2.4 / 60);
        player.speed = Math.max(13, player.speed - 6 / 60);
      });
      expect([...watch.contacts.values()]).toEqual([]);
    }
    expect(cut).toBeGreaterThan(1);
  });
});

describe('auto-drive is told who is ahead', () => {
  it('finds the nearest one in its own lane, how fast he goes, and nobody in the other', () => {
    const watch = new Watch(road, 'full', 9000, { seed: 9 });
    const { traffic, drivers } = watch;
    for (const s of [8500, 8800, 9100, 9400]) {
      const ahead = traffic.ahead(s, 1.8, 1, 300);
      const next = drivers.filter((c) => c.way === 1 && c.task === 'drive' && c.rear > s - 0.5).sort((a, b) => a.rear - b.rear)[0];
      if (!next || next.rear - s > 300) continue;
      expect(ahead!.gap).toBeCloseTo(next.rear - s, 3);
      expect(ahead!.speed).toBe(next.speed);
    }
    // in the wrong lane they come towards him
    const other = drivers.filter((c) => c.way === -1 && c.task === 'drive' && road.length - c.x > 9000).sort((a, b) => b.x - a.x).find((c) => road.length - c.x < 9600)!;
    const ahead = traffic.ahead(road.length - other.x - 30, -1.8, 1, 200)!;
    expect(ahead.gap).toBeCloseTo(30, 3);
    expect(ahead.speed).toBe(-other.speed);
  });

  it('sees things that stand there, but not the vehicle that asks', () => {
    const watch = new Watch(road, 'light', 9000, { player: CAR });
    watch.frame();
    expect(watch.traffic.ahead(9000 + 2.45, 1.8, 1, 30)).toBeNull();
    expect(watch.traffic.ahead(8980, 1.8, 1, 30)!.gap).toBeCloseTo(20 - 2.45, 3);
    expect(watch.traffic.ahead(8980, -1.8, 1, 30)).toBeNull();
  });
});

describe('the horn', () => {
  /** This long, seconds, it only sounds for somebody who comes closer and closer, and not for one who is in the way. */
  const LOUD = TRAFFIC.horns.short[1];

  it.each([['car', CAR], ['truck', TRUCK]] as const)('sounds behind a %s that stands in the lane, but not when it waits behind something itself', (_, size) => {
    const horns = [true, false].map((first) => {
      const watch = new Watch(road, 'full', 9800, { player: size, seed: 3 });
      if (!first) watch.wrecks.push(wreck(9800 + size.length / 2 + 4, 9809 + size.length / 2, 0.9, 2.7));
      let heard = 0;
      watch.run(150, (player, { drivers }) => { for (const c of drivers) if (c.horn && c.way === player.way && c.s < player.s) heard++; });
      return heard;
    });
    expect(horns[0]).toBeGreaterThan(0);
    expect(horns[1]).toBe(0);
  });

  it.each([[2, 'car', CAR], [4, 'truck', TRUCK]] as const)('sounds before the player is there who rolls back at %i mph with the %s; and whoever stands behind him backs up', (mph, _, size) => {
    let [reached, honked, backed] = [0, 0, 0];
    for (const seed of [2, 5, 9]) {
      const watch = new Watch(road, 'none', 9800, { player: size, seed });
      watch.frame();
      const rear = 9800 - size.length / 2;
      const first = watch.traffic.place('suv', rear - 60, 1);
      watch.traffic.place('hatch', rear - 90, 1);
      let [warned, back] = [false, false];
      watch.run(40, (player) => {
        if (watch.time > 14) player.speed = Math.max(-mph * MPH, player.speed - 1 / 60);
        const gap = player.s - size.length / 2 - first.x;
        if (gap > 0.3) warned ||= first.honks > LOUD;
        back ||= first.task === 'back';
        if (gap < 1.5) player.speed = 0;
      });
      reached++;
      if (warned) honked++;
      if (back) backed++;
      expect([...watch.contacts.values()]).toEqual([]);
    }
    expect(honked).toBe(reached);
    expect(backed).toBe(reached);
  });

  it('sounds when the player comes slowly towards somebody in the wrong lane', () => {
    const watch = new Watch(road, 'none', 9800, { player: { ...CAR, d: -1.8 } });
    watch.frame();
    const c = watch.traffic.place('sedan2', 9900, -1);
    let warned = false;
    watch.run(45, (player) => {
      player.speed = road.length - c.x - player.s - CAR.length / 2 > 1.5 ? 2 : 0;
      warned ||= c.honks > LOUD && c.speed < 0.3;
    });
    expect(warned).toBe(true);
    expect([...watch.contacts.values()]).toEqual([]);
  });
});
