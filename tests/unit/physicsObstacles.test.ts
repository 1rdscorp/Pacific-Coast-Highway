import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { COLLIDES } from '../../src/physics/PhysicsWorld';
import { TreeColliders, type Trunk } from '../../src/physics/TreeColliders';
import { pulloutBoulders } from '../../src/world/structures/RoadsideBoulders';
import { roadClosures } from '../../src/world/structures/RoadsideClosures';
import { idle, LANE, MPH, report, Rig, SETUP_MS, TestSection } from './physicsRig';

let rig: Rig;
beforeAll(async () => { rig = await Rig.create((await TestSection.read()).loadAll()); }, SETUP_MS);

describe('things beside the road', () => {
  it('the closures at both ends stop a car, wherever it hits them', () => {
    const { road } = rig;
    for (const { s: barricades, barrier, facing } of roadClosures(road)) {
      const [left, right] = [-road.edge(barrier, -1), road.edge(barrier, 1)];
      for (const share of [0.15, 0.5, 0.85]) {
        rig.put(barrier + facing * 25, left + (right - left) * share, facing > 0 ? Math.PI : 0, 40 * MPH);
        let furthest = Infinity;
        for (let k = 0; k < 150; k++) {
          rig.frame(1 / 60, idle());
          furthest = Math.min(furthest, (road.locate(rig.x, rig.z, 60)!.s - barrier) * facing);
        }
        expect(furthest, `closure at ${barrier}, ${share}`).toBeGreaterThan(PHYSICS.sedan.size.length / 2 - 0.4);
        expect(furthest, `closure at ${barrier}, ${share}: reached`).toBeLessThan(4);
        expect((barrier - barricades) * facing, 'the concrete stands in front of the barricades').toBeGreaterThan(1);
        expect(rig.car.upset).toBe(false);
      }
    }
  });

  it('boulders are solid where they are drawn', () => {
    const { road, section, physics } = rig;
    const ground = (x: number, z: number) => rig.ctx.ground.terrain(x, z)?.height ?? Infinity;
    const rows = section.features.pullouts.map((q) => ({ q, boulders: pulloutBoulders(road, q, ground) })).filter((r) => r.boulders.length > 3);
    expect(rows.length).toBeGreaterThan(20);
    let checked = 0;
    for (const { q, boulders } of rows.filter((_, k) => k % 6 === 0)) {
      rig.put((q.s0 + q.s1) / 2, 0);
      for (let k = 0; k < 200 && !rig.colliders.update(rig.x, rig.z); k++) physics.step();
      for (let k = 0; k < 40; k++) { rig.colliders.update(rig.x, rig.z); physics.step(); }
      for (const b of boulders) {
        const from = b.y + 5;
        const ray = new RAPIER.Ray({ x: physics.toLocalX(b.x), y: from, z: physics.toLocalZ(b.z) }, { x: 0, y: -1, z: 0 });
        const hit = physics.world.castRay(ray, 20, true, undefined, COLLIDES.barrier);
        expect(hit, `boulder at ${b.x.toFixed(1)}, ${b.z.toFixed(1)}`).not.toBeNull();
        expect(Math.abs(from - hit!.timeOfImpact - (b.y + b.height))).toBeLessThan(0.05);
        checked++;
      }
    }
    report(`${checked} boulders checked at ${rows.length} pullouts`);
  });

  it('tree trunks stop a car, and are gone once it has left', () => {
    const { road, physics } = rig;
    // a trunk in the lane on the straightest part of the road
    let s = 100;
    for (let q = 100; q < road.length - 200; q += 10) if (Math.abs(road.at(q + 20).curvature) < Math.abs(road.at(s + 20).curvature)) s = q;
    const trunk: Trunk = { key: 'test', ...road.offset(s + 30, LANE), radius: 0.4, height: 4 };
    const trees = new TreeColliders(physics, (x, z, reach) => (Math.hypot(trunk.x - x, trunk.z - z) < reach ? [trunk] : []));
    const run = () => {
      rig.put(s, LANE, 0, 40 * MPH);
      let furthest = 0;
      for (let k = 0; k < 150; k++) {
        trees.update(rig.x, rig.z);
        rig.frame(1 / 60, idle());
        furthest = Math.max(furthest, road.locate(rig.x, rig.z, 60)!.s - s);
      }
      return furthest;
    };
    const stopped = run();
    expect(stopped).toBeGreaterThan(24);
    expect(stopped).toBeLessThan(30 - PHYSICS.sedan.size.length / 2 + 0.6);
    trees.dispose();
    trunk.x += 1000; // felled
    expect(run()).toBeGreaterThan(35);
  });
});
