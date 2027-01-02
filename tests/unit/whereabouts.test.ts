/** Where the game thinks the player is: on which road, which way, and where it puts him down again. */
import { Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Byway } from '../../src/map/Byway';
import { driveFor, introduce, noAutodrive } from '../../src/game/byways';
import { Whereabouts } from '../../src/game/Whereabouts';
import { MapSection } from '../../src/map/MapSection';
import type { RoadPath } from '../../src/map/RoadPath';
import { loadByways, loadRoad } from './helpers';

const UP = new Vector3(0, 1, 0);
let section: Pick<MapSection, 'road' | 'byways' | 'roadAt'>;
beforeAll(async () => { section = { road: await loadRoad(), byways: await loadByways(), roadAt: MapSection.prototype.roadAt }; });
const byway = (id: string): Byway => section.byways.find((b) => b.id === id)!;

/** Somebody who stands `d` metres beside the middle of a road and faces along it, 1, or back, or is turned aside by so many degrees. */
function at(road: RoadPath, s: number, { d = 0, way = 1, turned = 0, speed = 0, upset = false }: { d?: number; way?: 1 | -1; turned?: number; speed?: number; upset?: boolean } = {}) {
  const p = road.offset(s, d);
  const heading = road.at(s).heading + (way > 0 ? 0 : Math.PI) + (turned * Math.PI) / 180;
  const position = new Vector3(p.x, road.height(s, d) + 0.7, p.z);
  return { object: { position, quaternion: new Quaternion().setFromAxisAngle(UP, Math.PI - heading) }, speed, upset, dash: { offroad: {} } };
}
const origin = { toMapX: (x: number) => x, toMapZ: (z: number) => z };
function game(vehicle: ReturnType<typeof at>) {
  const all = { origin, section, vehicle };
  return { all, whereabouts: new Whereabouts(all as never) };
}

describe('where he is', () => {
  it('on the highway and on a trail, and which way', () => {
    const { all, whereabouts } = game(at(section.road, 9000, { d: 1.8, way: -1 }));
    expect(whereabouts.here).toMatchObject({ byway: null, way: -1, onRoad: true });
    expect(whereabouts.on(section.road)).toMatchObject({ direction: -1, onRoad: true });
    expect(whereabouts.on(section.road).s).toBeCloseTo(9000, 0);
    all.vehicle = at(byway('condor-ladder'), 700, { d: 0.5 });
    expect(whereabouts.here).toMatchObject({ byway: byway('condor-ladder'), way: 1, onRoad: true });
    expect(whereabouts.here.s).toBeCloseTo(700, 0);
    expect(whereabouts.on(section.road).onRoad).toBe(false);
  });

  it('the way that he was driving outlasts a spin', () => {
    const { all, whereabouts } = game(at(section.road, 9000, { way: -1, speed: 15 }));
    const look = () => whereabouts.follow(whereabouts.here, whereabouts.on(section.road), true);
    look();
    all.vehicle = at(section.road, 8990, { way: 1, speed: 1 });
    look();
    expect(whereabouts.course).toBe(-1);
    const trail = byway('fog-meadow');
    all.vehicle = at(trail, 600, { way: 1, speed: 5 });
    look();
    all.vehicle = at(trail, 610, { way: -1, speed: 0.5 });
    look();
    expect(whereabouts.wayAlong(trail, -1)).toBe(1);
    expect(whereabouts.wayAlong(byway('condor-ladder'), -1), 'but not on another road').toBe(-1);
  });
});

describe('the name of a smaller road', () => {
  it('is told once, some way into it, and how difficult a trail is', () => {
    const trail = byway('condor-ladder');
    const { all, whereabouts } = game(at(trail, 5, { speed: 3 }));
    const look = () => whereabouts.follow(whereabouts.here, whereabouts.on(section.road), true);
    expect(look()).toBeNull();
    all.vehicle = at(trail, 25, { speed: 3 });
    expect(look()).toBe('Condor Ladder Trail: a difficult trail, 0.8 miles');
    all.vehicle = at(trail, 30, { speed: 3 });
    expect(look()).toBeNull();
  });

  it('comes with a warning for whoever has no 4x4: a car gets round the easy trail, when it is driven slowly', () => {
    expect(introduce(byway('fog-meadow'), '4x4')).toBe('Fog Meadow Trail: an easy trail, 1.5 miles');
    expect(introduce(byway('fog-meadow'), 'car')).toBe('Fog Meadow Trail: an easy trail, 1.5 miles. Made for 4x4s: go slowly');
    expect(introduce(byway('steelhead-crossing'), 'car')).toMatch(/\. Only a 4x4 gets through$/);
    expect(introduce(byway('fog-meadow'), 'truck')).toMatch(/\. Only a 4x4 gets through$/);
  });

  it('is not told to whoever has chosen it in the menu', () => {
    const trail = byway('fog-meadow');
    const { whereabouts } = game(at(trail, 40, { speed: 3 }));
    whereabouts.arrive({ s: 34, d: -5, direction: 1, byway: trail });
    expect(whereabouts.follow(whereabouts.here, whereabouts.on(section.road), true)).toBeNull();
  });
});

describe('where the vehicle is put down again when the picture quality or the vehicle changes', () => {
  it('on a trail just as it stands there, but not on its roof', () => {
    const trail = byway('condor-ladder');
    const { all, whereabouts } = game(at(trail, 700, { d: 0.6, turned: 20 }));
    const place = whereabouts.place();
    expect(place).toMatchObject({ byway: trail, direction: 1 });
    expect(place.pose!.turn.angleTo(all.vehicle.object.quaternion)).toBeLessThan(1e-6);
    expect([place.pose!.x, place.pose!.z]).toEqual([all.vehicle.object.position.x, all.vehicle.object.position.z]);
    all.vehicle = at(trail, 700, { upset: true });
    expect(whereabouts.place().pose).toBeUndefined();
  });

  it('in its lane on the other roads, and beside the highway only if it is about to park there', () => {
    const { all, whereabouts } = game(at(section.road, 9000, { d: 7, way: -1 }));
    expect(whereabouts.place()).toMatchObject({ byway: null, direction: -1 });
    expect(whereabouts.place().d).toBeUndefined();
    expect(whereabouts.place(section.road).d).toBeCloseTo(7, 1);
    const coast = byway('old-coast-road');
    all.vehicle = at(coast, 3000);
    expect(whereabouts.place()).toMatchObject({ byway: coast, direction: 1 });
    expect(whereabouts.place().pose).toBeUndefined();
  });

  it('against the clock of a trail just where and how it is, on any road or none, or on its roof: nobody gets back on the trail for nothing', () => {
    const [coast, trail] = [byway('old-coast-road'), byway('steelhead-crossing')];
    for (const vehicle of [at(coast, 11_000), at(trail, 700, { d: 20 }), at(trail, 700, { upset: true }), at(section.road, 18_800, { d: 9, turned: 40 })]) {
      const { whereabouts } = game(vehicle);
      const place = whereabouts.place(trail);
      expect(place.byway).toBe(whereabouts.here.byway);
      expect([place.pose!.x, place.pose!.y, place.pose!.z]).toEqual(vehicle.object.position.toArray());
      expect(place.pose!.turn.angleTo(vehicle.object.quaternion)).toBeLessThan(1e-6);
      expect(place.d).toBeUndefined();
    }
  });
});

it('auto-drive is to be had on every road, on the easy trail in a 4x4, and not on the others', () => {
  const says = (id: string | null) => (['car', '4x4', 'truck'] as const).map((vehicle) => noAutodrive(id === null ? null : byway(id), vehicle)?.replace(/^Auto-drive /, '') ?? null);
  expect(says(null)).toEqual([null, null, null]);
  expect(says('old-coast-road')).toEqual([null, null, null]);
  const only = 'takes this trail only in a 4x4';
  expect(says('fog-meadow')).toEqual([only, null, only]);
  expect(says('steelhead-crossing')).toEqual([only, 'does not know this trail. Here you drive.', only]);
  expect(says('condor-ladder')).toEqual([only, 'does not know this trail. Here you drive.', only]);
});

it('and it shifts a 4x4 to what the road asks for', () => {
  const shifts = (id: string | null) => (['2H', '4H', '4L'] as const).map((drive) => driveFor(id === null ? null : byway(id), drive)).join();
  expect([null, 'palo-colorado', 'old-coast-road', 'fog-meadow'].map(shifts)).toEqual(['2H,2H,2H', '2H,2H,2H', '2H,4H,4H', '4H,4H,4H']);
});
