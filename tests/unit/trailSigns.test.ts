/** Signs, marker posts and posts for the winch beside the trails: they stand where the map says, on the ground, out of everybody's way, and facing whoever shall read them. */
import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Ground } from '../../src/map/Ground';
import type { MapSection } from '../../src/map/MapSection';
import type { RoadPath } from '../../src/map/RoadPath';
import { Breakaway } from '../../src/physics/Breakaway';
import { SUV } from '../../src/vehicles/Suv';
import { MarkerPost } from '../../src/world/trails/MarkerPost';
import { REAL, TestTrack } from '../../tools/car/TestTrack';
import { BreakableSign, Copies, type SignCopies } from '../../src/world/signs/BreakableSign';
import type { Plate } from '../../src/world/signs/faces';
import { Keepout } from '../../src/world/plants/Keepout';
import { signPlaces, trailSights, type SignPlace } from '../../src/world/trails/trailPlaces';
import { trailLayout } from '../../src/world/trails/TrailSigns';
import { COURSE } from './helpers';
import { CELLS, Land } from './land';

let section: MapSection;
let places: SignPlace[];
let land: Land;
beforeAll(async () => {
  land = await Land.open();
  section = Object.assign(await land.section(), { course: COURSE });
  places = signPlaces(section);
});
const trails = () => section.byways.filter((b) => b.kind === 'trail');
/** Every road on which somebody drives. */
const roads = (): RoadPath[] => [section.road, ...section.byways];
const plate = (width: number, height: number): Plate => ({ key: '', shape: 'rect', width, height, edge: '' });
/** Width of its plates, metres. */
const WIDE: Record<SignPlace['kind'], number> = { turnoff: 2.6, corner: 0.98, board: 1.52, start: 0.76, finish: 0.76, marker: 0.13 };
/** Both ends of its plates and the middle. */
const ends = (p: SignPlace) => {
  const { x, z, yaw } = p.kind === 'marker' ? p : trailLayout(p, [plate(WIDE[p.kind], 1)], 1, p.kind === 'board');
  return [-0.5, 0, 0.5].map((k) => ({ x: x + k * WIDE[p.kind] * Math.cos(yaw), z: z - k * WIDE[p.kind] * Math.sin(yaw) }));
};

describe('the signs of the trails', () => {
  it('are all there: the way from the highway, a board, START, FINISH, and two posts at each checkpoint', () => {
    expect(trails().map(({ id }) => id)).toEqual(['fog-meadow', 'steelhead-crossing', 'condor-ladder']);
    for (const trail of trails()) {
      const own = places.filter((p) => p.trail === trail);
      const count = (kind: SignPlace['kind']): number => own.filter((p) => p.kind === kind).length;
      const { checkpoints } = COURSE.trails!.find(({ id }) => id === trail.id)!;
      expect([count('board'), count('start'), count('finish'), count('marker')], trail.id).toEqual([1, 2, 2, 2 * checkpoints.length]);
      expect(own.filter((p) => p.kind === 'turnoff' && p.road === section.road).length, trail.id).toBeGreaterThanOrEqual(2);
      expect(count('corner'), trail.id).toBe(2);
      checkpoints.forEach(({ s }, k) => expect(own.filter((p) => p.number === k + 1).map((p) => p.s)).toEqual([s, s]));
    }
  });

  it('stand on no road, and nothing of them hangs over one', () => {
    for (const p of places) {
      for (const { x, z } of ends(p)) for (const road of roads()) {
        const at = road.locate(x, z, 30);
        if (!at || at.distance > Math.abs(at.d) + 0.1) continue; // beyond its end
        expect(Math.abs(at.d) - road.edge(at.s, at.d), `${p.kind} of ${p.trail.id} at ${p.s}, ${p.d.toFixed(1)}`).toBeGreaterThan(0.2);
      }
    }
  });

  it('stand in no creek', () => {
    for (const p of places) for (const { x, z } of ends(p)) for (const creek of section.creeks) {
      expect(creek.beside(x, z, 20), `${p.kind} of ${p.trail.id} at ${p.s}, ${p.d.toFixed(1)}`).toBeGreaterThan(0.5);
    }
  });

  it('leave the winch posts beside the trail, on dry ground, where no wheel passes', () => {
    let count = 0;
    for (const trail of trails()) for (const { s, d } of section.trails[trail.id]!.posts ?? []) {
      const { x, z } = trail.offset(s, d);
      count++;
      for (const road of roads()) {
        const at = road.locate(x, z, 20);
        if (at) expect(Math.abs(at.d) - road.edge(at.s, at.d), `post of ${trail.id} at ${s}, ${d}`).toBeGreaterThan(0.6);
      }
      for (const creek of section.creeks) expect(creek.beside(x, z, 20), `post of ${trail.id} at ${s}, ${d}`).toBeGreaterThan(0.5);
      for (const p of places) expect(Math.hypot(p.x - x, p.z - z), `post of ${trail.id} at ${s} and ${p.kind} at ${p.s}`).toBeGreaterThan(0.5);
    }
    expect(count).toBeGreaterThan(40);
  });

  it('face those who shall read them', () => {
    for (const p of places) {
      const { road, s, d, yaw, kind, turn } = p;
      // where he is some seconds before he gets there
      const guide = kind === 'turnoff' || kind === 'corner';
      const coming = !guide || turnsFrom(p) > 0 ? 1 : -1;
      const before = road.offset(s - coming * (guide ? 40 : 12), guide ? coming * 1.8 : 0);
      const to = new THREE.Vector2(before.x - p.x, before.z - p.z).normalize();
      expect(to.dot(new THREE.Vector2(Math.sin(yaw), Math.cos(yaw))), `${kind} of ${p.trail.id} at ${s}, ${d.toFixed(1)}`).toBeGreaterThan(0.85);
      if (!guide) continue;
      // and the arrow points to the side on which the trail leaves, or the road that leads to it
      if (kind === 'corner') expect(Math.abs(road.nearest(p.trail.at(0).x, p.trail.at(0).z).s - s), `an arrow near the mouth of ${p.trail.id}`).toBeLessThan(16);
      const leaves = road === section.road && p.trail.id === 'steelhead-crossing' ? section.byways.find(({ id }) => id === 'old-coast-road')! : p.trail;
      const there = [0, leaves.length].map((end) => leaves.at(Math.abs(end - 20))).map(({ x, z }) => road.locate(x, z, 60)).filter((at) => at && Math.abs(at.s - s) < 300);
      expect(there.length, `near ${s}`).toBeGreaterThan(0);
      expect(Math.sign(there[0]!.d) * coming, `the arrow of ${p.trail.id} at ${s}`).toBe(turn === 'l' ? -1 : 1);
    }
  });

  it('are not hidden by plants: a bush in front of them is no place for one, and one beside them is', () => {
    const keepout = new Keepout(section.road, section.features, section.byways, section.creeks, trailSights(section));
    for (const p of places.filter(({ kind }) => kind === 'board' || kind === 'marker')) {
      const before = p.road.offset(p.s - 7, 0);
      const between = { x: (p.x + before.x) / 2, z: (p.z + before.z) / 2 };
      keepout.enter(p.x - 16, p.z - 16, 32);
      expect(keepout.blocks(between.x, p.y, between.z, 0.5, 2.5), `a bush before the ${p.kind} of ${p.trail.id} at ${p.s}`).toBe(true);
      expect(keepout.blocks(p.x, p.y, p.z, 0.3, 1.2), 'and one on its foot').toBe(true);
      expect(keepout.blocks(p.x + 7 * p.away.x, p.y, p.z + 7 * p.away.z, 0.5, 1.2), 'but not one beyond it').toBe(false);
    }
  });

  it('let one see from the highway where a trail leaves it: no bush grows in between', () => {
    const [keepout, signs] = [trailSights(section), []].map((sights) => new Keepout(section.road, section.features, section.byways, section.creeks, sights)) as [Keepout, Keepout];
    let mouths = 0;
    for (const trail of section.byways.filter((b) => b.kind === 'trail' && b.joins)) for (const end of trail.returns ? [0, trail.length] : [0]) {
      const there = trail.offset(Math.abs(end - 10), 0), { s } = section.road.nearest(trail.at(end).x, trail.at(end).z);
      for (const coming of [1, -1]) for (const before of [15, 27, 39]) {
        const eye = section.road.offset(s - coming * before, coming * 1.8);
        const [x, y, z] = [(eye.x + there.x) / 2, (eye.y + there.y) / 2, (eye.z + there.z) / 2];
        for (const k of [keepout, signs]) k.enter(x - 16, z - 16, 32);
        expect(keepout.blocks(x, y, z, 0.5, 1.5), `${trail.id} at ${s.toFixed(0)}, ${before} m before`).toBe(true);
        mouths += Number(!signs.blocks(x, y, z, 0.5, 1.5));
      }
    }
    expect(mouths).toBeGreaterThan(6);
  });

  it('stand on the ground, as soon as that has arrived', async () => {
    for (const p of places) {
      const [i, j] = [Math.floor(p.x / CELLS), Math.floor(p.z / CELLS)];
      expect(land.has(0, i, j), `the finest land for the ${p.kind} of ${p.trail.id} at ${p.s}`).toBe(true);
      await land.tile(0, i, j);
      const ground = new Ground(section).height(p.x, p.z, p.y + 2);
      // what the road alone tells is near enough for the distance, and the posts reach deep enough for the rest
      expect(Math.abs(ground - p.y), `${p.kind} of ${p.trail.id} at ${p.s}, ${p.d.toFixed(1)}`).toBeLessThan(p.kind === 'board' ? 2.5 : 1);
    }
  }, 120000);
});
/** Which way those drive who read a guide sign: on the right side of the road along it, 1, on the left back, -1. An arrow at the corner stands on the side of the trail, and the map says for whom. */
const turnsFrom = ({ kind, trail, s, d }: SignPlace): number => (kind === 'corner' ? section.trails[trail.id]!.corners!.find((c) => c.s === s && c.d === d)!.face : Math.sign(d));

describe('one of them', () => {
  const copies = (): SignCopies => ({ panels: new Copies(), diamonds: new Copies(), paddles: new Copies(), posts: new Copies(), rods: new Copies(), splinters: new Copies() });
  const area = (): THREE.Vector4 => new THREE.Vector4();

  it('comes down to the ground with everything on it, and stands there again after it has been knocked over', () => {
    const place = { ...places.find(({ kind }) => kind === 'board')!, y: 10 };
    const out = copies();
    const sign = new BreakableSign(trailLayout(place, [plate(1.5, 1)], 0.7, true), out, area, 500);
    const heights = () => [...out.panels.matrices, ...out.posts.matrices].map((m) => m.elements[13]!);
    const before = heights();
    sign.seat(8.5);
    expect(sign.y).toBe(8.5);
    heights().forEach((y, k) => expect(y).toBeCloseTo(before[k]! - 1.5, 6));
    sign.cut([0.1, 0.1]);
    sign.stand();
    heights().forEach((y, k) => expect(y).toBeCloseTo(before[k]! - 1.5, 6));
    expect(sign.posts.map(({ thick }) => thick)).toEqual([0.14, 0.14]);
    expect(sign.plates[0]!.y, 'the board hangs at the height of the eyes').toBeCloseTo(1.2, 1);
  });

  it('is set down with its picture, and a post of a checkpoint as well', () => {
    const markers = new Copies();
    const post = new MarkerPost({ ...places[0]!, x: 3, y: 10, z: 4 }, markers, area(), 500);
    post.seat(9.4);
    expect(post.y).toBe(9.4);
    expect(new THREE.Vector3().setFromMatrixPosition(markers.matrices[0]!).toArray()).toEqual([3, 9.4, 4].map((v) => expect.closeTo(v, 5)));
  });

  it('gives way to a 4x4: START breaks off, and the post of a checkpoint lies down and comes back up', async () => {
    const t = await TestTrack.create({ kind: SUV, surface: 'dirt' });
    Object.assign(t.input, REAL);
    const [out, markers] = [copies(), new Copies()];
    const at = (z: number): SignPlace => ({ ...places[0]!, x: 0.3, y: 0, z, yaw: Math.PI, beyond: 9 });
    const start = new BreakableSign(trailLayout(at(9), [plate(0.76, 0.3)], 1.15), out, area, 500);
    const post = new MarkerPost(at(18), markers, area(), 500);
    let lean = 0;
    const move = post.move.bind(post);
    post.move = (motion) => {
      lean = Math.max(lean, Math.acos(Math.min(1, motion.elements[5]!)));
      move(motion);
    };
    const broken = vi.spyOn(start, 'cut');
    const breakaway = new Breakaway(t.physics, { ctx: { ground: { height: () => 0, sample: () => ({ height: 0, nx: 0, ny: 1, nz: 0, surface: 'dirt', onRoad: true, bridge: false, s: null, d: null, water: 0 }) } }, breakables: [start, post] } as never);
    t.put(6);
    t.input.throttle = 0.15;
    t.run(4, () => {
      breakaway.tick(t.car);
      breakaway.present(1);
    });
    expect(t.z).toBeGreaterThan(21);
    expect(broken).toHaveBeenCalledTimes(1);
    expect(t.car.speed, 'neither holds it up').toBeGreaterThan(5);
    expect(lean * 57.3, 'flat under the vehicle').toBeGreaterThan(55);
    t.run(6, () => breakaway.tick(t.car));
    breakaway.present(1);
    expect(markers.matrices[0]!.elements[5]).toBeCloseTo(1, 2);
    expect(t.car.noises.map(({ what }) => what)).toEqual(expect.arrayContaining(['sign', 'post']));
  });
});
