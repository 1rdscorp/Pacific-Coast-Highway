import { resolve } from 'node:path';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { CragColliders } from '../../src/physics/CragColliders';
import { COLLIDES } from '../../src/physics/PhysicsWorld';
import { RockColliders } from '../../src/physics/RockColliders';
import { TreeColliders, type Trunk } from '../../src/physics/TreeColliders';
import { rockShape } from '../../src/world/rocks/rockShape';
import { SHAPES } from '../../src/world/rocks/scatter';
import { pulloutBoulders } from '../../src/world/structures/RoadsideBoulders';
import { roadClosures } from '../../src/world/structures/RoadsideClosures';
import { readBuffer } from './helpers';
import { idle, LANE, MPH, report, Rig, SETUP_MS, TestSection } from './physicsRig';
import { TestFaces } from './pretendedRock';

const MODELS = resolve(import.meta.dirname, '../../public/models/rocks');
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

  it('boulders at pullouts are solid where they are drawn', async () => {
    const { road, section, physics } = rig;
    const models = await Promise.all(Array.from({ length: SHAPES }, (_, k) => new GLTFLoader().parseAsync(readBuffer(resolve(MODELS, `rock-${k + 1}.glb`)), '')));
    /** Corners of a model: of the shape that one sees from close by, and of the plain one that is solid. */
    const corners = (level: number) => models.map(({ scene }) => rockShape(scene, level).attributes.position!.array as Float32Array);
    const [drawn, plain] = [corners(0), corners(2)];
    const ground = (x: number, z: number) => rig.ctx.ground.terrain(x, z)?.height ?? Infinity;
    const rows = section.features.pullouts.map((q) => pulloutBoulders(road, q, ground)).filter((row) => row.length > 3);
    expect(rows.length).toBeGreaterThan(20);
    const boulders = rows.filter((_, k) => k % 6 === 0).flat();
    const stones = new RockColliders(physics, {
      near: (x, z, reach, size) => boulders.filter((r) => r.size >= size && Math.hypot(r.x - x, r.z - z) < reach),
      corners: (shape) => plain[shape]!,
    });
    // a wide board comes from one side after the other, as the front of a truck might: it stops at the outermost corner that one sees there
    const board = new RAPIER.Cuboid(3, 3, 0.01);
    const [way, turn, corner] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
    let most = 0;
    for (const { x, y, z, size, shape, turn: lies } of boulders) {
      rig.origin.focus(x, z);
      for (let k = 0; k < 30; k++) stones.update(x, z);
      physics.step();
      const at = { x: physics.toLocalX(x), y, z: physics.toLocalZ(z) };
      for (let k = 0; k < 9; k++) {
        if (k < 8) way.set(Math.cos((k * Math.PI) / 4), 0, Math.sin((k * Math.PI) / 4));
        else way.set(0, 1, 0);
        let seen = 0;
        turn.set(...lies);
        const list = drawn[shape]!;
        for (let c = 0; c < list.length; c += 3) seen = Math.max(seen, corner.fromArray(list, c).multiplyScalar(size).applyQuaternion(turn).dot(way));
        turn.setFromUnitVectors(corner.set(0, 0, 1), way);
        const from = { x: at.x + way.x * 3, y: at.y + way.y * 3, z: at.z + way.z * 3 };
        const alone = (c: RAPIER.Collider) => corner.copy(c.parent()!.translation()).distanceTo(at as THREE.Vector3) < 0.01; // not what lies beside it
        const hit = physics.world.castShape(from, turn, way.clone().negate(), board, 0, 3, true, undefined, COLLIDES.barrier, undefined, undefined, alone);
        expect(hit, `boulder at ${x.toFixed(1)}, ${z.toFixed(1)}`).not.toBeNull();
        most = Math.max(most, Math.abs(3 - 0.01 - hit!.time_of_impact - seen));
      }
    }
    stones.dispose();
    report(`${boulders.length} boulders at pullouts: solid within ${(100 * most).toFixed(1)} cm of what one sees`);
    expect(boulders.length).toBeGreaterThan(100);
    expect(most).toBeLessThan(0.06);
  });

  it('a car that runs into a cut stops at the rock that one sees', () => {
    const { road, section, physics } = rig;
    const seen = new TestFaces(section);
    const faces = new CragColliders(physics, rig.origin, seen);
    const [middle, corner, out] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    /** How far drawn rock is inside the bodywork, metres. */
    const inside = () => {
      const bodywork = rig.body.collider(0);
      let most = 0;
      for (const { x, y, z, place } of seen.near(middle.set(rig.x, rig.y, rig.z), 3)) {
        for (let k = 0; k < place.length; k += 3) {
          corner.set(physics.toLocalX(x + place[k]!), y + place[k + 1]!, physics.toLocalZ(z + place[k + 2]!));
          const nearest = bodywork.projectPoint(corner, false);
          if (nearest?.isInside) most = Math.max(most, out.copy(nearest.point).distanceTo(corner));
        }
      }
      return most;
    };
    const deep: number[] = [];
    for (const s of [2200, 7200, 15700, 20700]) {
      const p = road.offset(s, -LANE);
      rig.putAt(p.x, p.y, p.z, road.at(s).heading + Math.PI + 0.6, 30 * MPH); // off the lane, at 35 degrees
      let most = 0;
      for (let k = 0; k < 180; k++) {
        faces.update(rig.car.bodies);
        rig.frame(1 / 60, idle());
        if (k % 6 === 0) most = Math.max(most, inside());
      }
      deep.push(most);
    }
    faces.dispose();
    report(`drawn rock inside a car that has run into it: ${deep.map((d) => `${(100 * d).toFixed(0)} cm`).join(', ')}`);
    expect(Math.max(...deep)).toBeLessThan(0.12);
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
