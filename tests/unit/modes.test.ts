/** The rules of deliveries and lessons, one at a time: who loses points for what, what the player is told, and what is remembered. */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_KEYS } from '../../src/config/controls';
import { COSTS, DELIVERY, SCHOOL, STARS } from '../../src/config/modes';
import { METRES_PER_MILE } from '../../src/core/math';
import type { RoadPath } from '../../src/map/RoadPath';
import { Bay } from '../../src/modes/Bay';
import { clock, Delivery } from '../../src/modes/Delivery';
import { Lesson } from '../../src/modes/Lesson';
import { Modes, type Host, type Outside } from '../../src/modes/Modes';
import { starsFor } from '../../src/modes/ScoreCard';
import type { Moment, Result, Session, Spot, StartSpec } from '../../src/modes/types';
import { DIFFICULTY } from '../../src/ui/difficulty';
import { COURSE, features, loadByways, loadRoad } from './helpers';

const DT = 1 / 60;
const MPH = 0.44704;
let road: RoadPath;
beforeAll(async () => { road = await loadRoad(); });

/** A vehicle of this length and width that stands somewhere on the road and faces along it. */
function outline(s: number, d: number, direction: 1 | -1, length: number, width: number): Spot[] {
  const { heading } = road.at(s);
  const { x, z } = road.offset(s, d);
  const h = heading + (direction > 0 ? 0 : Math.PI);
  const [fx, fz] = [Math.sin(h), -Math.cos(h)];
  return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => ({ x: x + (fx * a! * length) / 2 - (fz * b! * width) / 2, z: z + (fz * a! * length) / 2 + (fx * b! * width) / 2 }));
}
const truck = { drum: 100, fades: 374 };
type Change = Omit<Partial<Moment>, 'vehicle'> & { upset?: boolean; drum?: number; car?: boolean };
function moment(change: Change = {}): Moment {
  const { s = 5000, d = 1.8, direction = 1, upset = false, drum = truck.drum, car = false, ...rest } = change;
  const h = road.at(s).heading + (direction > 0 ? 0 : Math.PI);
  return {
    dt: DT, s, d, direction, speed: 0, limitMph: 45, outlines: [outline(s, d, direction, car ? 4.9 : 20, car ? 1.85 : 2.6)], facing: { x: Math.sin(h), z: -Math.cos(h) }, crashes: null, cones: 0, signs: 0,
    vehicle: { upset, dash: { truck: car ? null : { ...truck, drum } } } as unknown as Moment['vehicle'], ...rest,
  };
}
const job = COURSE.jobs[0]!;
const delivery = (allowed = 600) => new Delivery(job, road, allowed);
const lasts = (session: Session, seconds: number, change: Change | ((t: number) => Change) = {}) => {
  for (let t = 0; t < seconds; t += DT) session.update(moment(typeof change === 'function' ? change(t) : change));
};

describe('what costs points in a delivery', () => {
  it('nothing, as long as all is well', () => {
    const d = delivery();
    lasts(d, 30, { speed: 45 * MPH });
    expect(d.live.score).toBe(100);
    expect(d.news).toEqual([]);
  });

  it('speeding, but not a moment of it, and no more than its most', () => {
    const d = delivery();
    lasts(d, 2.5, { speed: 58 * MPH });
    expect(d.live.score).toBe(100);
    lasts(d, 1, { speed: 48 * MPH });
    lasts(d, COSTS.speeding.grace + 10, { speed: 55 * MPH });
    expect(d.live.score).toBe(100 - Math.ceil(10 * COSTS.speeding.each));
    expect(d.news).toEqual(['Too fast. That costs points.']);
    lasts(d, 300, { speed: 65 * MPH });
    expect(d.live.score).toBe(100 - COSTS.speeding.most);
  });

  it('braking hard, once for every time, and not braking gently', () => {
    const d = delivery();
    const stop = (pull: number) => (t: number) => ({ speed: Math.max(0, 20 - pull * t) });
    lasts(d, 12, stop(2.2));
    expect(d.live.score).toBe(100);
    lasts(d, 2, { speed: 20 });
    lasts(d, 6, stop(4.5));
    expect(d.live.score).toBe(100 - COSTS.braking.each);
    lasts(d, 2, { speed: 20 });
    lasts(d, 6, stop(4.5));
    expect(d.live.score).toBe(100 - 2 * COSTS.braking.each);
  });

  it('brakes that are too hot, every second', () => {
    const d = delivery();
    lasts(d, 10, { speed: 15, drum: 380 });
    expect(d.live.score).toBe(100 - 10 * COSTS.hotBrakes.each);
    expect(d.news).toHaveLength(1);
  });

  it('a crash as much as its force, a sign, a cone, and being put back', () => {
    const d = delivery();
    const blow = (what: string, energy: number) => ({ speed: 10, crashes: { blows: [{ what, energy }], scraping: { force: 0, speed: 0 } } as unknown as Moment['crashes'] });
    d.update(moment(blow('rail', 5 * COSTS.damage.joules)));
    expect(d.live.score).toBe(95);
    d.update(moment(blow('ground', COSTS.damage.ground - 1)));
    expect(d.live.score).toBe(95);
    d.update(moment({ speed: 10, signs: 1 }));
    expect(d.live.score).toBe(95 - COSTS.damage.sign);
    d.update(moment({ speed: 10, cones: 1 }));
    expect(d.live.score).toBe(95 - COSTS.damage.sign - COSTS.cone);
    expect(d.putBack()).toBeNull();
    d.update(moment({ speed: 10 }));
    expect(d.live.score).toBe(95 - COSTS.damage.sign - COSTS.cone - COSTS.putBack);
    d.update(moment(blow('rock', 200 * COSTS.damage.joules)));
    expect(d.over).toMatchObject({ passed: false, headline: 'The load is lost', score: 0 });
  });

  it('being late, and the clock stands still until it sets off', () => {
    const d = delivery(20);
    lasts(d, 60);
    expect(d.live.left).toBe(20);
    lasts(d, 20 + 5 * DELIVERY.late.secondsEach, { speed: 15 });
    expect(100 - d.live.score).toBeGreaterThanOrEqual(5);
    expect(100 - d.live.score).toBeLessThanOrEqual(6);
    expect(d.news.filter((text) => /Out of time/.test(text))).toHaveLength(1);
    expect(clock(-3)).toBe('0:00');
  });

  it('a truck on its side is the end', () => {
    const d = delivery();
    lasts(d, COSTS.upset + 0.2, { upset: true });
    expect(d.over).toMatchObject({ passed: false, score: 0 });
  });
});

describe('the end of a delivery', () => {
  it('is standing in the bay, all of it, for a moment', () => {
    const d = delivery();
    lasts(d, 1, { speed: 10 });
    lasts(d, 4, { s: job.bay.s, d: job.bay.d, speed: 2 });
    expect(d.over).toBeNull();
    lasts(d, 4, { s: job.bay.s - 12, d: job.bay.d });
    expect(d.over).toBeNull();
    expect(d.live.hint).toMatch(/^Go \d+ ft further\.$/);
    lasts(d, 2, { s: job.bay.s, d: job.bay.d });
    expect(d.over).toMatchObject({ passed: true, headline: 'Delivered', score: 100 });
  });

  it('whoever has passed it is told so, and comes to it again', () => {
    const d = delivery();
    lasts(d, 1, { s: job.bay.s + 60, speed: 10 });
    expect(d.live.hint).toMatch(/passed it/);
    expect(d.putBack()).toEqual({ s: job.bay.s - DELIVERY.again, direction: 1 });
  });
});

describe('lessons', () => {
  const lesson = (id: string) => new Lesson(COURSE.lessons.find((one) => one.id === id)!, road);

  it('lanes: over the yellow line and too fast', () => {
    const l = lesson('lanes');
    lasts(l, 5, { s: 3300, speed: 21, car: true });
    expect(l.live.score).toBe(100);
    lasts(l, 2 + SCHOOL.lines.grace, { s: 3300, d: 0.3, speed: 21, car: true });
    expect(l.live.hint).toMatch(/yellow line\. Steer right/);
    expect(100 - l.live.score - 2 * SCHOOL.lines.each).toBeGreaterThanOrEqual(0);
    expect(100 - l.live.score - 2 * SCHOOL.lines.each).toBeLessThanOrEqual(1); // a frame more
    lasts(l, SCHOOL.pace.grace + 3, { s: 3300, speed: 27, car: true });
    expect(l.live.hint).toMatch(/Too fast/);
    expect(100 - l.live.score).toBeGreaterThanOrEqual(2 * SCHOOL.lines.each + 3);
  });

  it('downhill: whoever misses the bay is told so, and is put back in front of it', () => {
    const l = lesson('downhill');
    l.update(moment({ s: 18275, speed: 10 }));
    l.update(moment({ s: 18300, speed: 10 }));
    expect(l.live.hint).toMatch(/Stop between the cones/);
    l.update(moment({ s: 18420 + SCHOOL.bay.passed + 5, speed: 10 }));
    expect(l.live.hint).toMatch(/passed it/);
    expect(l.putBack()).toEqual({ s: 18420 - SCHOOL.bay.again, direction: 1 });
  });

  it('backing: back on the road is where the lesson began', () => {
    const l = lesson('backing');
    l.update(moment({ s: 10212, d: 6.6 }));
    expect(l.live.hint).not.toMatch(/passed it/);
    expect(l.putBack()).toEqual(COURSE.lessons.find((one) => one.id === 'backing')!.start);
  });
});

describe('the course', () => {
  it('every bay lies on ground that a vehicle can stand on, and no cone stands in a lane where others drive', () => {
    for (const { id, bay } of COURSE.jobs) {
      const { cones } = new Bay(bay, road);
      for (const { x, z } of cones) expect(Math.abs(road.nearest(x, z).d), id).toBeGreaterThan(3.7);
      const heights = cones.map(({ x, z }) => { const at = road.nearest(x, z); return road.height(at.s, at.d) - road.at(at.s).y; });
      expect(Math.max(...heights) - Math.min(...heights), id).toBeLessThan(1.2);
    }
  });

  it('is written as the game expects it: it is a file that people change by hand', () => {
    const [vehicles, sides] = [['car', 'truck-empty', 'truck-full'], ['left', 'right', 'front', 'back']];
    const on = (s: number) => s > 0 && s < road.length;
    for (const { id, vehicle, start } of [...COURSE.jobs, ...COURSE.lessons]) expect([vehicles.includes(vehicle), Math.abs(start.direction), on(start.s)], id).toEqual([true, 1, true]);
    for (const { id, vehicle, start, bay } of COURSE.jobs) expect([vehicle.startsWith('truck'), Math.sign(bay.s - start.s)], id).toEqual([true, start.direction]);
    const bays = [...COURSE.jobs.map(({ bay }) => bay), ...COURSE.lessons.flatMap(({ steps }) => steps.flatMap((step) => (step.do === 'park' ? [step.bay] : [])))];
    for (const { s, length, width, rows = [] } of bays) expect([on(s), length > 5, width > 2, rows.every((side) => sides.includes(side))], `bay at ${s}`).toEqual([true, true, true, true]);
    for (const { id, steps } of COURSE.lessons) for (const step of steps) expect(step.do === 'park' || (step.do === 'drive' && on(step.to)), id).toBe(true);
  });

  it('every trail goes from its first sign past the checkpoints to its last one, in this order, and begins beside the trail with room for the vehicle', async () => {
    const byways = await loadByways();
    for (const { id, stop, from, checkpoints, to } of COURSE.trails!) {
      const road = byways.find((b) => b.id === id)!;
      expect(road.level, id).not.toBeNull();
      const places = [stop.s, from, ...checkpoints.map(({ s }) => s), to];
      expect(places, id).toEqual([...places].sort((a, b) => a - b));
      expect(places[0]!, id).toBeGreaterThan(9 + 2.5); // as near to an end as the game puts a vehicle down
      expect(to, id).toBeLessThan(road.length - 5);
      for (let k = 2; k < places.length; k++) expect(places[k]! - places[k - 1]!, `${id}: gate ${k - 1}`).toBeGreaterThan(20);
      expect(Math.abs(stop.d), `${id}: the way is free`).toBeGreaterThan(4);
      for (const ahead of [-2, 0, 2]) expect(road.edge(stop.s + ahead, stop.d) - Math.abs(stop.d), `${id}: on the level ground beside it`).toBeGreaterThan(1.2);
    }
  });

  it('says everything in words that are there: all {actions} have a name, and no lesson lacks a text', () => {
    for (const { brief, counts, tip, steps } of COURSE.lessons) {
      for (const text of [...brief, ...counts, tip, ...steps.map((step) => step.says)]) {
        expect(text.length).toBeGreaterThan(4);
        for (const [, action] of text.matchAll(/\{(\w+)\}/g)) expect(Object.keys(DEFAULT_KEYS), text).toContain(action);
      }
    }
    for (const { blurb, advice, checkpoints } of COURSE.trails!) {
      for (const text of [blurb, advice, ...checkpoints.map(({ name }) => name)]) expect(text.length).toBeGreaterThan(3);
      for (const [, action] of advice.matchAll(/\{(\w+)\}/g)) expect(Object.keys(DEFAULT_KEYS), advice).toContain(action);
    }
    expect(new Set([...COURSE.jobs, ...COURSE.lessons, ...COURSE.trails!].map(({ id }) => id)).size).toBe(13);
  });
});

describe('Modes', () => {
  function game() {
    const now: Outside = { clock: 17, weather: 'rain', pace: 1, traffic: 'busy' };
    const seen = { cones: 0, free: null as unknown, starts: [] as StartSpec[], results: [] as Result[] };
    const host: Host = {
      outside: () => ({ ...now }), setOutside: (o) => { Object.assign(now, o); }, begin: (start) => { seen.starts.push(start); }, showCones: (cones) => { seen.cones = cones.length; },
      keepFree: (at) => { seen.free = at; }, toast: () => {}, result: (result) => { seen.results.push(result); },
    };
    const modes = new Modes(host);
    modes.open('big-sur', road, COURSE);
    return { modes, now, seen };
  }
  const manner = {} as never;

  it('a lesson has its own weather, and gives back what was there, with what the player has changed since', () => {
    const { modes, now, seen } = game();
    modes.start('school', 'lanes', manner);
    expect(now).toEqual({ clock: SCHOOL.hour, weather: 'clear', pace: 0, traffic: 'none' });
    expect(seen.cones).toBe(2);
    modes.chose({ traffic: 'light' });
    modes.start('school', 'curves', manner);
    modes.stop();
    expect(now).toEqual({ clock: 17, weather: 'rain', pace: 1, traffic: 'light' });
    expect(seen.cones).toBe(0);
  });

  it('keeps only the best result', () => {
    const { modes, seen } = game();
    const pass = (cones: number) => {
      modes.start('school', 'backing', manner);
      const { s, d } = { s: 10134, d: 9.4 };
      modes.update(moment({ s, d, cones }));
      for (let t = 0; t < 2; t += DT) modes.update(moment({ s, d }));
    };
    pass(2); pass(0); pass(1);
    expect(seen.results.map(({ score, before, best, stars }) => [score, before, best, stars])).toEqual([[84, null, true, 2], [100, 84, true, 3], [92, 100, false, 3]]);
    expect(modes.best('school', 'backing')).toBe(100);
    expect(seen.results[0]!.next).toEqual({ id: 'parking', title: 'Parking' });
  });

  it('a map without a course has neither', () => {
    const { modes } = game();
    modes.open('malibu', road, { jobs: [], lessons: [] });
    expect([modes.jobs.length, modes.lessons.length]).toEqual([0, 0]);
  });
});

it('stars', () => {
  expect([STARS.pass - 1, STARS.pass, STARS.two, STARS.three].map((score) => starsFor(score, score >= STARS.pass))).toEqual([0, 1, 2, 3]);
});

describe('docs/MODES.md', () => {
  const rows = (heading: string): string[][] => readFileSync('docs/MODES.md', 'utf8').split(`\n${heading}\n`)[1]!.split('\n##')[0]!.split('\n').filter((line) => line.startsWith('|')).slice(2)
    .map((row) => row.split('|').slice(1, -1).map((cell) => cell.trim()));

  it('has the trails as they are: their names, how hard and how long they are, and how many checkpoints they have', async () => {
    const byways = await loadByways();
    const trails = COURSE.trails!.map(({ id, checkpoints }) => {
      const { name, level, length } = byways.find((b) => b.id === id)!;
      return [name, DIFFICULTY[level!], (length / METRES_PER_MILE).toFixed(1), String(checkpoints.length)];
    });
    expect(trails).toHaveLength(3);
    expect(rows('## The trails').map((row) => row.slice(0, 4))).toEqual(trails);
  });

  it('and the way to each from the highway: how far from which bridge, and at which postmile', async () => {
    const byways = await loadByways();
    const begins = Object.fromEntries(byways.map((b) => [b.id, road.nearest(b.at(0).x, b.at(0).z).s]));
    const from = (id: string, place: string): string => (Math.abs(begins[id]! - features().landmarks.find((l) => l.id === place)!.s) / METRES_PER_MILE).toFixed(1);
    const at = (s: number): string => `postmile ${road.value('postmile', s).toFixed(1)}`;
    const old = byways.find(({ id }) => id === 'old-coast-road')!;
    const south = road.nearest(old.at(old.length).x, old.at(old.length).z).s;
    const { x, z } = byways.find(({ id }) => id === 'steelhead-crossing')!.at(0);
    expect((old.length - old.nearest(x, z).s) / METRES_PER_MILE).toBeCloseTo(0.25, 1);
    expect(south).toBeGreaterThan(features().landmarks.find((l) => l.id === 'little-sur')!.s);
    const [easy, medium, difficult] = rows('### Getting there').map(([, where]) => where!);
    expect(easy).toContain(`${from('fog-meadow', 'bixby')} miles south of Bixby Creek Bridge, ${at(begins['fog-meadow']!)}`);
    expect(medium).toContain(at(south));
    expect(difficult).toContain(`${from('condor-ladder', 'garrapata-creek')} miles north of Garrapata Creek Bridge, ${at(begins['condor-ladder']!)}`);
  });
});
