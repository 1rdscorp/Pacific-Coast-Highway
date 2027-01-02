/** What a winch finds along the trails of the map, from the places where somebody gets stuck: a post or a boulder ahead, in sight and far enough to pull at, and none beside the front wheel if there is a better one. */
import { Vector3 } from 'three';
import { beforeAll, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { Ground } from '../../src/map/Ground';
import type { MapSection } from '../../src/map/MapSection';
import type { Byway } from '../../src/map/Byway';
import type { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { findAnchor } from '../../src/vehicles/offroad/findAnchor';
import type { VehicleContext, WinchAnchor } from '../../src/vehicles/Vehicle';
import { anchorsNear } from '../../src/world/trails/Anchors';
import { trailRocks } from '../../src/world/trails/trailRocks';
import { CELLS, Land } from './land';

/** Kinds of obstacles that hold a 4x4 which has chosen the wrong line. */
const HARD = new Set(['ledge', 'rocks', 'gully', 'holes']);
/** Here the river crossing runs under trees, which are planted only in the game: they were looked at there, and hold at every one of these places. Metres along it. */
const WOODS: Partial<Record<string, readonly [from: number, to: number]>> = { 'steelhead-crossing': [533, 873] };
let section: MapSection;
let ground: Ground;
/** No trunks and no walls in the way: only the ground hides something here. */
const EMPTY = { toLocalX: (x: number) => x, toLocalZ: (z: number) => z, world: { castRay: () => null } } as unknown as PhysicsWorld;

beforeAll(async () => {
  const land = await Land.open();
  section = await land.section();
  ground = new Ground(section);
  for (const b of section.byways) {
    if (b.kind !== 'trail') continue;
    for (let s = 0; s <= b.length; s += 20) for (const d of [-30, 0, 30]) {
      const { x, z } = b.offset(s, d);
      const [i, j] = [Math.floor(x / CELLS), Math.floor(z / CELLS)];
      if (land.has(0, i, j)) await land.tile(0, i, j);
    }
  }
}, 120000);

/** What the hook of an SUV goes to that stands with its front axle at this place: how far away that is, metres, and how far to the side, radians. Without the one that it has `tried`. */
function found(trail: Byway, holds: Parameters<typeof anchorsNear>[0], s: number, tried: WinchAnchor[] = []): { anchor: WinchAnchor; far: number; aside: number } | null {
  const { ahead, up } = PHYSICS.suv.offroad.fairlead;
  const p = trail.at(s - PHYSICS.suv.wheelbase / 2);
  const from = { x: p.x + p.tx * ahead, y: 0, z: p.z + p.tz * ahead };
  from.y = ground.height(from.x, from.z, p.y + 3) + up;
  const ctx = { ground, anchors: (x, z, reach) => anchorsNear(holds, x, z, reach) } as Partial<VehicleContext> as VehicleContext;
  const forward = new Vector3(p.tx, 0, p.tz);
  const anchor = findAnchor(EMPTY, ctx, from, forward, false, tried);
  const to = anchor && new Vector3(anchor.x - from.x, anchor.y - from.y, anchor.z - from.z);
  return anchor && { anchor, far: to!.length() - anchor.radius - PHYSICS.winch.strap, aside: to!.setY(0).angleTo(forward) };
}

it.each(['condor-ladder', 'steelhead-crossing'])('there is something at every hard place of %s', (id) => {
  const trail = section.byways.find((b) => b.id === id)!;
  const { obstacles, posts = [] } = section.trails[id]!;
  const all = posts.map(({ s, d }): WinchAnchor => {
    const { x, y, z } = trail.offset(s, d);
    return { x, y: ground.height(x, z, y + 3) + 0.6, z, radius: 0.15, what: 'post' };
  });
  const rocks = obstacles.flatMap((o) => trailRocks(trail.net!, o, null, 0));
  const holds = {
    trunks: () => [], posts: (x: number, z: number, reach: number) => all.filter((p) => Math.hypot(p.x - x, p.z - z) < reach),
    rocks: { near: (x: number, z: number, reach: number, size: number) => rocks.filter((r) => (r.size >= size || r.climb) && Math.hypot(r.x - x, r.z - z) < reach) },
  };
  const [from, to] = WOODS[id] ?? [0, 0];
  const without: string[] = [];
  const beside: string[] = [];
  let before = true;
  let places = 0;
  for (const o of obstacles) {
    if (o.kind === 'boulder' || !HARD.has(o.kind)) continue;
    for (let s = o.from; s <= o.to; s += 2) {
      if (s >= from && s <= to) continue;
      places++;
      const best = found(trail, holds, s);
      const held = best !== null;
      const other = held && best.far < 7 ? found(trail, holds, s, [best.anchor]) : null;
      if (other && other.far > 7 && other.aside < 0.4) beside.push(`${o.kind} ${s}`);
      if (!held && !before) without.push(`${o.kind} ${s}`); // one place alone does not matter: two metres on or back there is something
      before = held;
    }
  }
  expect(places).toBeGreaterThan(60);
  expect(beside, 'places where it takes something beside the front wheel, and there is another one further ahead').toEqual([]);
  if (id === 'condor-ladder') expect(found(trail, holds, 289)!.far, 'from the first deep holes of the climb it pulls along the trail, and not to its edge').toBeGreaterThan(12);
  expect(without, 'places without an anchor: a post a little further on helps, in trails.json').toEqual([]);
}, 120000);
