import { beforeAll, describe, expect, it } from 'vitest';
import { LEVELS, TRAFFIC, type TrafficLevel } from '../../src/config/traffic';
import type { RoadPath } from '../../src/map/RoadPath';
import { perHour } from '../../src/traffic/Population';
import { Traffic, type Driven } from '../../src/traffic/Traffic';
import { loadRoad } from './helpers';
import { MPH, noon } from './platoon';
import { Watch } from './trafficWatch';

let road: RoadPath;
beforeAll(async () => { road = await loadRoad(); });

const { reach } = TRAFFIC;

/** Follows who is there from frame to frame. Gives how far away from the camera everybody was who came or went, and how much of him could be seen just before and after that. */
function comings(watch: Watch, seconds: number, lead: Parameters<Watch['run']>[1]): { far: number; presence: number; what: string }[] {
  const { traffic: { vehicles }, around: { eye } } = watch;
  let before = new Map<number, Driven>(vehicles.map((v) => [v.id, v]));
  const list: { far: number; presence: number; what: string }[] = [];
  const note = (v: Driven, what: string) => list.push({ far: Math.hypot(v.position.x - eye.x, v.position.y - eye.y, v.position.z - eye.z), presence: v.presence, what: `${v.model} ${what}` });
  watch.run(seconds, (player, all) => {
    lead?.(player, all);
    const now = new Map<number, Driven>(vehicles.map((v) => [v.id, v]));
    for (const [id, v] of now) if (!before.has(id)) note(v, 'comes');
    for (const [id, v] of before) if (!now.has(id)) note(v, 'goes');
    before = now;
  }, 1e9);
  return list;
}

describe('who comes and goes', () => {
  it.each<[TrafficLevel, boolean]>([['normal', false], ['full', false], ['busy', true]])('nobody appears or vanishes where the player could see it: %s, by night: %s', (level, dark) => {
    const watch = new Watch(road, level, 6000, { player: { speed: 0 }, seed: 12, changes: dark ? { dark, lamps: true, hour: 22 } : {} });
    const list = comings(watch, 420, (player) => { player.speed = Math.min(24, player.speed + 0.03); });
    expect(list.length).toBeGreaterThan(20);
    for (const { far, presence, what } of list) {
      expect(far, what).toBeGreaterThan((dark ? 0.9 * reach.atNight : reach.open) - 40); // both move on until he is there
      expect(presence, what).toBeLessThan(0.05);
    }
  });

  it('fills the road at once, with nobody close to the player, and then keeps it filled', () => {
    const counts: Record<string, number> = {};
    for (const level of ['light', 'normal', 'busy', 'full'] as const) {
      const watch = new Watch(road, level, 9500, { player: {}, seed: 3 });
      const { vehicles } = watch.traffic;
      for (const v of vehicles) {
        expect(v.presence).toBe(1);
        const gap = (v.s - 9500) * watch.player.way;
        if (v.way === 1) expect(gap > 35 || gap < -390).toBe(true);
      }
      const at = [vehicles.length];
      watch.run(240, (player) => { player.speed = Math.min(19, player.speed + 0.03); });
      at.push(vehicles.length);
      counts[level] = at.reduce((a, b) => a + b) / 2;
      expect(Math.max(...at)).toBeLessThanOrEqual(LEVELS[level].most);
    }
    expect(counts.light).toBeGreaterThan(1);
    expect(counts.normal).toBeGreaterThan(counts.light!);
    expect(counts.busy).toBeGreaterThan(counts.normal! * 1.3);
    expect(counts.full).toBeGreaterThan(counts.busy! * 1.1);
  });

  it('with "none" nobody is there', () => {
    const watch = new Watch(road, 'none', 9500, { player: {} });
    watch.run(30);
    expect(watch.traffic.vehicles).toEqual([]);
    expect(watch.traffic.ahead(9500, 1.8, 1, 500)).toBeNull();
  });

  it('follows the camera when that is far away, and is back with the player at once', () => {
    const watch = new Watch(road, 'busy', 5000, { player: {}, seed: 4 });
    const { traffic, around } = watch;
    const see = (s: number, up: number, seconds: number) => {
      const p = road.at(s);
      for (let t = 0; t < seconds; t += 1 / 60) {
        Object.assign(around.eye, { x: p.x, y: p.y + up, z: p.z });
        traffic.look(1 / 60, around);
        traffic.tick(1 / 120);
        traffic.tick(1 / 120);
        traffic.present(1);
      }
      return traffic.vehicles.filter((v) => Math.abs(v.s - s) < 1100);
    };
    // a jump to the other end of the map: they are there in the very first frame
    const there = see(17000, 60, 1 / 60);
    expect(there.length).toBeGreaterThan(8);
    for (const v of there) expect(v.presence).toBe(1);
    see(17000, 60, 10);
    const back = see(5000, 2, 1 / 60);
    expect(back.length).toBeGreaterThan(8);
    // nobody stands in the player who has waited there meanwhile
    for (const v of back) if (v.way === 1) expect(Math.abs(v.s - 5000)).toBeGreaterThan(35);
  });

  it('is the same again with the same seed, and another one with another', () => {
    const told = (seed: number) => {
      const watch = new Watch(road, 'busy', 12000, { player: {}, seed });
      watch.run(40);
      return watch.traffic.vehicles.map((v) => [v.model, v.paint, v.plate, v.position.x, v.position.z, v.speed]);
    };
    expect(told(7)).toEqual(told(7));
    expect(told(7)).not.toEqual(told(8));
  });

  it('is thin at night, and goes south in the morning and north in the evening', () => {
    expect(perHour('normal', 12, 1)).toBeCloseTo(240, 0);
    expect(perHour('normal', 12, -1)).toBeCloseTo(160, 0);
    expect(perHour('normal', 17, 1)).toBeLessThan(perHour('normal', 17, -1));
    expect(perHour('normal', 3, 1)).toBeLessThan(0.3 * perHour('normal', 12, 1));
    expect(perHour('normal', 23.99, 1)).toBeCloseTo(perHour('normal', 0, 1), 0);
  });
});

describe('lamps, signals and the engine', () => {
  const night = noon({ hour: 22, dark: true, lamps: true });

  it('switches on the headlights in the dark, high beams for the few who use them, and dims them for others', () => {
    const watch = new Watch(road, 'busy', 8000, { seed: 2, changes: night });
    let high = 0;
    watch.run(150, () => {
      if (watch.time < 30) return;
      for (const c of watch.drivers) {
        if (c.task !== 'drive' || c.flashes > 0) continue;
        expect(['low', 'high']).toContain(c.lights);
        if (c.lights !== 'high') continue;
        high++;
        for (const other of watch.drivers) {
          const gap = road.length - other.x - c.x;
          if (other.way !== c.way && other.occupied && other.task !== 'stand' && gap > 5 && gap < 150) throw new Error(`${c.model} blinds ${other.model} from ${gap.toFixed(0)} m`);
        }
      }
    });
    expect(high).toBeGreaterThan(100);
  });

  it('has its headlights on at once when the player sets the clock to the night, and off again by day', () => {
    const watch = new Watch(road, 'busy', 8000, { seed: 2, changes: { fresh: false } });
    const lights = () => new Set(watch.drivers.filter((c) => c.task === 'drive').map((c) => c.lights));
    const jump = (to: object) => {
      Object.assign(watch.around, to, { fresh: true });
      for (let k = 0; k < 2; k++) watch.frame();
      watch.around.fresh = false;
      watch.run(0.2);
      return [...lights()].sort();
    };
    watch.run(20);
    expect([...lights()].sort()).toEqual(['day', 'off']);
    expect(jump({ hour: 22, dark: true, lamps: true })).toEqual(['low']);
    expect(jump({ hour: 13, dark: false, lamps: false })).toEqual(['day', 'off']);
    // but when it gets dark bit by bit everybody notices in his own time
    Object.assign(watch.around, { hour: 20.6, lamps: true });
    watch.run(8);
    expect([...lights()].sort()).toEqual(['day', 'low', 'off']);
  });

  it('flashes at a player who comes towards them with the high beams on: some do, each at a distance and as often as he likes', () => {
    for (const dazzles of [true, false]) {
      const watch = new Watch(road, 'busy', 8000, { player: {}, seed: 2, changes: night });
      watch.around.player.dazzles = dazzles;
      const met = new Set<number>();
      const flashed = new Map<number, { far: number; seconds: number }>();
      watch.run(150, (player, { drivers }) => {
        player.speed = 15;
        for (const c of drivers) {
          const far = c.s - player.s;
          if (c.way > 0 || far < 0 || far > 145) continue;
          if (far < 50) met.add(c.id);
          if (!(c.flashes > 0)) continue;
          const own = flashed.get(c.id) ?? { far, seconds: 0 };
          flashed.set(c.id, own);
          if (c.lights === 'high') own.seconds += 1 / 60;
        }
      });
      if (!dazzles) {
        expect(flashed.size).toBe(0);
        continue;
      }
      expect(met.size).toBeGreaterThan(8);
      expect(flashed.size / met.size).toBeGreaterThan(0.3);
      expect(flashed.size / met.size).toBeLessThan(0.9);
      const [distances, lengths] = [[...flashed.values()].map(({ far }) => far), [...flashed.values()].map(({ seconds }) => Math.round(seconds / 0.2))];
      expect(Math.max(...distances) - Math.min(...distances)).toBeGreaterThan(30);
      expect(new Set(lengths).size).toBeGreaterThan(1);
    }
  });

  it('by day some have daytime running lamps, and in the rain everybody has the headlights on', () => {
    const count = (changes: object) => {
      const watch = new Watch(road, 'full', 8000, { seed: 2, changes });
      watch.run(40);
      return watch.drivers.filter((c) => c.task === 'drive').map((c) => c.lights);
    };
    const day = new Set(count({}));
    expect(day).toEqual(new Set(['day', 'off']));
    expect(new Set(count({ wet: 1, lamps: true, murky: true }))).toEqual(new Set(['low']));
  });

  it('flashes 60 to 120 times a minute, as the law wants, and the first flash comes at once', () => {
    const traffic = new Traffic(road, 1);
    traffic.level = 'none';
    const around = noon();
    const p = road.at(9000);
    Object.assign(around.eye, { x: p.x, y: p.y, z: p.z });
    Object.assign(around.player, { s: 9000 });
    traffic.look(0, around);
    const c = traffic.place('suv', 9000, 1);
    c.signal = 'left';
    let [flashes, lit] = [0, false];
    for (let k = 0; k < 60 * 30; k++) {
      traffic.look(1 / 60, around);
      if (k === 0) expect(c.flash).toBe(true);
      if (c.flash && !lit) flashes++;
      lit = c.flash;
    }
    expect(flashes * 2).toBeGreaterThan(70);
    expect(flashes * 2).toBeLessThan(100);
  });

  it('has an engine speed that fits its speed, and idles while it stands in a queue', () => {
    const watch = new Watch(road, 'full', 12400, { player: {}, seed: 3 });
    let waits = 0;
    watch.run(100, () => {
      for (const c of watch.drivers) {
        if (c.task === 'stand') continue;
        if (c.speed < 0.05 && c.task === 'drive' && c.stood > 2) {
          waits++;
          expect(c.rpm).toBeLessThan(1000);
        }
        expect(c.rpm).toBeGreaterThan(400);
        expect(c.rpm).toBeLessThan(5500);
        expect(Math.abs(c.load)).toBeLessThanOrEqual(1);
      }
    });
    expect(waits).toBeGreaterThan(60);
    const cruises = watch.drivers.filter((c) => c.speed > 35 * MPH && c.kind.drives === 'suv');
    for (const c of cruises) {
      expect(c.rpm).toBeGreaterThan(1000);
      expect(c.rpm).toBeLessThan(3200);
    }
  });
});

describe('after a blow', () => {
  it('goes on driving where it is, or refuses if it cannot', () => {
    const watch = new Watch(road, 'none', 9000);
    const { traffic } = watch;
    const c = traffic.place('pickup', 9000, 1);
    watch.run(1);
    traffic.lose(c);
    expect(c.held).toBe('physics');
    const { x, y } = c;
    watch.run(1);
    expect([c.x, c.y]).toEqual([x, y]); // nobody drives it
    expect(traffic.resume(c, 9050, -4, 5, false)).toBe(false); // far over in the other lane
    expect(traffic.resume(c, 9050, 2.4, 5, false)).toBe(true);
    expect(c.held).toBe('driver');
    watch.run(12);
    expect(c.s).toBeGreaterThan(9120);
    expect(Math.abs(c.y - 1.8)).toBeLessThan(0.6);
    expect(c.signal).toBe('off');
  });

  it('takes a trailer along, whichever of the two is asked', () => {
    const watch = new Watch(road, 'none', 9000);
    const { traffic } = watch;
    const semi = traffic.place('semi', 9000, -1);
    watch.run(1);
    expect(traffic.vehicles.length).toBe(2);
    const trailer = traffic.vehicles.find((v) => v.pulledBy)!;
    expect(trailer.pulledBy).toBe(semi);
    // the kingpin sits on the plate
    const behind = semi.kind.hitch!.z - trailer.kind.hitch!.z;
    expect(semi.position.distanceTo(trailer.position)).toBeCloseTo(-behind, 0);
    traffic.lose(trailer);
    expect(semi.held).toBe('physics');
    traffic.remove(trailer);
    expect(traffic.vehicles.length).toBe(0);
  });
});
