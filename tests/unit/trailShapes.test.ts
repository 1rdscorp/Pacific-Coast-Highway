/** What trails.json and course.json put on and beside the trails: ruts, rocks and ledges that keep within the limits of their trail, posts for the winch, signs beside the way and not on it, and checkpoints in order. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Byway } from '../../src/map/Byway';
import type { Obstacle } from '../../src/map/trail/obstacles';
import type { RoadPath } from '../../src/map/RoadPath';
import type { Difficulty } from '../../src/map/types';
import { COURSE, features, loadByways, loadRoad, manifest, trailShapes } from './helpers';

/** The most that each kind may have on an easy, a medium and a difficult trail, metres; of a lean, the rise per metre. 0: it has no place there. */
const MOST: Record<Obstacle['kind'], readonly [easy: number, medium: number, difficult: number]> = {
  ruts: [0.1, 0.2, 0.25], gully: [0.1, 0.25, 0.3], holes: [0, 0.2, 0.58], ledge: [0, 0.3, 0.45], slab: [0, 0.12, 0.2], rocks: [0, 0.25, 0.4],
  stones: [0.05, 0.1, 0.1], bar: [0.1, 0.18, 0.2], lean: [0.06, 0.1, 0.12], ford: [0.06, 0.12, 0.12], boulder: [0, 0.35, 0.6], grass: [1, 1, 1], leaves: [1, 1, 1], wash: [0.1, 0.25, 0.3],
};
const LEVELS: readonly Difficulty[] = ['easy', 'medium', 'difficult'];
/** Metres that the single ones need, or they end in a step. */
const SHORTEST: Partial<Record<Obstacle['kind'], number>> = { ledge: 8, gully: 4, bar: 4, ruts: 10, holes: 8, lean: 15 };
/** So close to a road a trail is smooth, metres. */
const JUNCTION = 15;

const shapes = trailShapes();
let road: RoadPath;
let all: readonly Byway[];
let trails: readonly Byway[];
beforeAll(async () => {
  [road, all] = [await loadRoad(), await loadByways()];
  trails = all.filter(({ kind }) => kind === 'trail');
});
const span = (o: Obstacle): readonly [number, number] => (o.kind === 'boulder' ? [o.at - o.size, o.at + o.size] : [o.from, o.to]);
const spec = (b: Byway) => COURSE.trails!.find(({ id }) => id === b.id)!;

it('every trail has its list, and nothing else has one', () => {
  expect(Object.keys(shapes)).toEqual(trails.map(({ id }) => id));
  expect(COURSE.trails!.map(({ id }) => id)).toEqual(trails.map(({ id }) => id));
  const rough = trails.map(({ id }) => shapes[id]!.rough);
  expect(rough[0]).toBeLessThan(rough[1]!);
  expect(rough[1]).toBeLessThan(rough[2]!);
});

describe('obstacles', () => {
  it('lie on their trail, clear of the roads, and are long enough and no higher than they may be', () => {
    for (const b of trails) {
      let last = 0;
      for (const o of shapes[b.id]!.obstacles) {
        const [from, to] = span(o);
        const what = `${b.id}: ${o.kind} at ${from}`;
        expect(from, what).toBeGreaterThanOrEqual(JUNCTION);
        expect(to, what).toBeLessThanOrEqual(b.length - (b.returns ? JUNCTION : 0));
        expect(from, `${what} is in order`).toBeGreaterThanOrEqual(last);
        last = from;
        if (o.kind !== 'boulder') expect(to - from, what).toBeGreaterThanOrEqual(SHORTEST[o.kind] ?? 2);
        else expect(Math.abs(o.d) + o.size, what).toBeLessThan(b.edge(o.at, Math.sign(o.d)) + 1);
        expect(Math.abs(o.high), what).toBeGreaterThan(0);
        // boulders at the rim of the place to turn round, where nobody drives, mark its end and may be higher
        if (o.kind === 'boulder' && Math.abs(o.d) > 3.5 && o.at > b.length - 10) expect(o.high, what).toBeLessThanOrEqual(0.6);
        else expect(Math.abs(o.high), what).toBeLessThanOrEqual(MOST[o.kind][LEVELS.indexOf(b.level!)]!);
      }
    }
  });

  it('two that cross the trail do not run into each other', () => {
    for (const b of trails) {
      const across = shapes[b.id]!.obstacles.filter(({ kind }) => ['ledge', 'gully', 'bar'].includes(kind)).map(span);
      for (let k = 1; k < across.length; k++) expect(across[k]![0], `${b.id} at ${across[k]![0]}`).toBeGreaterThanOrEqual(across[k - 1]![1]);
    }
  });

  it('a field of rocks is small enough for the slowest computer', () => {
    for (const b of trails) for (const o of shapes[b.id]!.obstacles) {
      if (o.kind === 'rocks') expect((o.to - o.from) * (b.edge(o.from, -1) + b.edge(o.from, 1)), `${b.id} at ${o.from}`).toBeLessThan(90);
    }
  });

  it('there is enough to do, and there are places to rest', () => {
    for (const b of trails) {
      const busy = (s: number): boolean => shapes[b.id]!.obstacles.some((o) => !['lean', 'grass'].includes(o.kind) && span(o)[0] < s && span(o)[1] > s);
      const places = Array.from({ length: Math.floor(b.length) }, (_, s) => busy(s));
      const share = places.filter(Boolean).length / places.length;
      expect(share, b.id).toBeGreaterThan(0.35);
      expect(share, b.id).toBeLessThan(0.85);
    }
  });
});

describe('posts for the winch (anchors.test.ts tells whether there are enough)', () => {
  it('stand beside the trail', () => {
    for (const b of trails) for (const { s, d } of shapes[b.id]!.posts ?? []) {
      const beside = Math.abs(d) - b.edge(s, d);
      expect(beside, `${b.id} at ${s}`).toBeGreaterThan(0.5);
      expect(beside, `${b.id} at ${s}`).toBeLessThan(2.5);
      const p = b.offset(s, d);
      expect(Math.abs(b.nearest(p.x, p.z).s - s), `${b.id} at ${s}: not on another leg of it`).toBeLessThan(6);
    }
  });
});

describe('signs', () => {
  const clear = (x: number, z: number, room: number, what: string): void => {
    for (const r of [road, ...all]) {
      const q = r.nearest(x, z);
      expect(q.distance - r.edge(q.s, q.d), what).toBeGreaterThan(room);
    }
  };
  it('the board stands beside the trailhead, where one sets out', () => {
    for (const b of trails) {
      const { s, d } = shapes[b.id]!.board!;
      expect(s).toBeLessThan(spec(b).from);
      const p = b.offset(s, d);
      clear(p.x, p.z, 0.4, `${b.id}: board`);
    }
  });

  it('those that show the way stand beside the other road, before the trail and not in front of a guardrail', () => {
    const { guardrails, signs } = features();
    for (const b of trails) {
      const turnoffs = shapes[b.id]!.turnoffs!;
      for (const c of shapes[b.id]!.corners!) {
        const on = c.road ? all.find(({ id }) => id === c.road)! : road;
        const p = on.offset(c.s, c.d);
        clear(p.x, p.z, 0.9, `${b.id}: arrow at ${c.s}`);
        if (on === road) for (const other of signs) expect(Math.hypot(other.x - p.x, other.z - p.z), `arrow at ${c.s}: ${other.plates.join()}`).toBeGreaterThan(4);
      }
      const mouth = b.at(0);
      expect(turnoffs.filter(({ face }) => face === 1).length, b.id).toBeGreaterThan(0);
      expect(turnoffs.filter(({ face }) => face === -1).length, b.id).toBeGreaterThan(0);
      for (const t of turnoffs) {
        const what = `${b.id}: sign at ${t.s}`;
        const on = t.road ? all.find(({ id }) => id === t.road)! : road;
        // where the trail, or the road from which it starts, leaves the road with the sign
        const from = on === road && !b.joins ? all.find(({ id }) => id === manifest().byways!.find(({ id: mine }) => mine === b.id)!.from)! : null;
        const ends = from ? [from.at(0), from.at(from.length)] : [mouth];
        const goal = ends.map((p) => on.nearest(p.x, p.z)).sort((p, q) => Math.abs(p.s - t.s) - Math.abs(q.s - t.s))[0]!;
        expect((goal.s - t.s) * t.face, what).toBeGreaterThan(25);
        expect((goal.s - t.s) * t.face, what).toBeLessThan(200);
        expect(Math.sign(t.d), `${what}: on the right of whoever reads it`).toBe(t.face);
        expect(t.turn, what).toBe((goal.d < 0) === (t.face > 0) ? 'l' : 'r');
        const p = on.offset(t.s, t.d);
        clear(p.x, p.z, 0.3, what);
        if (on !== road) continue;
        for (const rail of guardrails) if ((rail.side === 'l' ? -1 : 1) === Math.sign(t.d) && rail.s0 - 1 < t.s && rail.s1 + 1 > t.s) {
          expect(Math.abs(t.d) - road.edge(t.s, t.d), `${what}: behind the rail`).toBeGreaterThan(1);
        }
        for (const other of signs) expect(Math.hypot(other.x - p.x, other.z - p.z), `${what}: ${other.plates.join()}`).toBeGreaterThan(12);
      }
    }
  });
});

describe('against the clock', () => {
  it('the start, the checkpoints and the finish come one after the other, with room between them', () => {
    for (const b of trails) {
      const { from, checkpoints, to, stop } = spec(b);
      const gates = [stop.s + 8, from, ...checkpoints.map(({ s }) => s), to, b.length - (b.returns ? 25 : 8)];
      for (let k = 1; k < gates.length; k++) expect(gates[k]! - gates[k - 1]!, `${b.id}: gate ${k}`).toBeGreaterThan(k === 1 ? 0 : k === gates.length - 1 ? 0 : 20);
      for (const { name } of checkpoints) expect(name).toMatch(/^[A-Z][a-z]+( [a-z]+){0,3}$/);
      expect(new Set(checkpoints.map(({ name }) => name)).size).toBe(checkpoints.length);
    }
  });

  it('one starts beside the trail, on ground that is nearly level', () => {
    for (const b of trails) {
      const { stop } = spec(b);
      for (const ds of [-3, 0, 3]) for (const dd of [-1.2, 1.2]) expect(Math.abs(stop.d + dd), b.id).toBeLessThan(b.edge(stop.s + ds, stop.d));
      expect(Math.abs(stop.d), b.id).toBeGreaterThan(3.5);
      expect(Math.abs(b.at(stop.s).grade), b.id).toBeLessThan(0.07);
      expect(Math.abs(b.value('slope_r', stop.s)), b.id).toBeLessThan(0.06);
    }
  });
});
