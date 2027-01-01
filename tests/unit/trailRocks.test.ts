/** Rocks on trails: the same on every picture setting, seated on the ground, as far out of it as trails.json says, and with a way through. */
import { resolve } from 'node:path';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Byway } from '../../src/map/Byway';
import { TRACK, type Boulder, type Stretch } from '../../src/map/trail/obstacles';
import { PIECE, type TrailSpot } from '../../src/map/trail/TrailGrid';
import { PHYSICS } from '../../src/config/physics';
import { FloatingOrigin } from '../../src/core/origin';
import { COLLIDES, PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { RockColliders, type RockGround } from '../../src/physics/RockColliders';
import { finer } from '../../src/world/rocks/rockShader';
import { rockShape } from '../../src/world/rocks/rockShape';
import { SHAPES, type Rock } from '../../src/world/rocks/scatter';
import { betterLine, TrailRocks, trailRocks } from '../../src/world/trails/trailRocks';
import { readBuffer } from './helpers';
import { report, SETUP_MS, TestSection } from './physicsRig';

let section: TestSection;
let trails: Byway[];
/** Corners of the solid shape of each rock model. */
let outlines: Float32Array[];
beforeAll(async () => {
  section = (await TestSection.read()).loadAll();
  trails = section.byways.filter(({ net }) => net);
  outlines = await Promise.all(Array.from({ length: SHAPES }, async (_, k) => {
    const { scene } = await new GLTFLoader().parseAsync(readBuffer(resolve(__dirname, `../../public/models/rocks/rock-${k + 1}.glb`)), '');
    return Float32Array.from(rockShape(scene, 2).attributes.position!.array);
  }));
}, SETUP_MS);

const corners = (shape: number): Float32Array => outlines[shape]!;
const obstacles = (b: Byway) => section.trails[b.id]!.obstacles;
/** Every rock that wheels climb over on a trail, with the obstacle that it belongs to. */
const solid = (b: Byway) => obstacles(b).flatMap((o) => trailRocks(b.net!, o, corners).filter(({ climb }) => climb).map((r) => ({ r, o })));
/** How far the solid shape of a rock stands out of the ground, at right angles to that, metres. */
function top({ size, shape, turn, y, ground, lean: [gx, gz] }: Rock): number {
  const [turned, v, out] = [new THREE.Quaternion(...turn), new THREE.Vector3(), new THREE.Vector3(-gx, 1, -gz).normalize()];
  let high = -Infinity;
  for (let k = 0; k < outlines[shape]!.length; k += 3) high = Math.max(high, v.fromArray(outlines[shape]!, k).applyQuaternion(turned).multiplyScalar(size).dot(out));
  return (y - ground) * out.y + high;
}

describe('rocks on a trail', () => {
  it('lie the same way every time, and on the lower settings only small stones are missing', () => {
    for (const b of trails) for (const o of obstacles(b)) {
      const [all, few] = [trailRocks(b.net!, o, corners), trailRocks(b.net!, o, corners, 0.12)];
      expect(trailRocks(b.net!, o, corners)).toEqual(all);
      expect(few.filter(({ climb }) => climb)).toEqual(all.filter(({ climb }) => climb));
      for (const r of all) if (!r.climb) expect(r.size).toBeLessThan(PHYSICS.scenery.smallestRock);
      const [many, left] = [all, few].map((rocks) => rocks.filter(({ climb }) => !climb).length) as [number, number];
      if (many > 40) expect(left).toBeLessThan(0.3 * many);
    }
  });

  it('stand out of the ground as far as is said, and never float', () => {
    for (const b of trails) {
      let [highest, count] = [0, 0];
      for (const { r, o } of solid(b)) {
        const stands = top(r);
        expect(stands, `${b.id}: ${o.kind}`).toBeLessThan(o.high + 0.001);
        if (o.kind === 'boulder') expect(stands, `${b.id}: boulder at ${o.at}`).toBeGreaterThan(0.85 * o.high);
        // its foot is under the ground on every side, also where that falls away beside it
        const at = b.locate(r.x, r.z)!;
        for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const spot = b.net!.sample(at.s + 0.5 * r.size * u, at.d + 0.5 * r.size * v, {} as TrailSpot);
          if (spot) expect(r.y - 0.5 * r.size, `${b.id}: ${o.kind} at ${at.s.toFixed(1)}, ${at.d.toFixed(1)}`).toBeLessThan(spot.height + 0.12);
        }
        highest = Math.max(highest, stands / o.high);
        count++;
      }
      report(`${b.id}: ${count} rocks, the highest ${highest.toFixed(2)} times as high as said`);
    }
  });

  it('leave the first and the last metres beside a road free, and never fill a place with more than a laptop can draw', () => {
    for (const b of trails) {
      const all = solid(b).map(({ r }) => b.locate(r.x, r.z)!.s).sort((x, y) => x - y);
      for (const s of all) expect(b.returns ? Math.min(s, b.length - s) : s, b.id).toBeGreaterThan(15);
      for (let k = 0; k < all.length; k++) expect(all.filter((s) => Math.abs(s - all[k]!) < 20).length, `${b.id} at ${all[k]!.toFixed(0)}`).toBeLessThan(140);
    }
  });

  it('are low along one line for the two wheels that winds through each field, and high beside it', () => {
    const b = trails.find(({ level }) => level === 'difficult')!;
    for (const o of obstacles(b).filter((q): q is Stretch => q.kind === 'rocks')) {
      let [line, beside] = [0, 0];
      for (const r of trailRocks(b.net!, o, corners).filter(({ climb }) => climb)) {
        const { s, d } = b.locate(r.x, r.z)!;
        const off = Math.abs(Math.abs(d - betterLine(o, s)) - TRACK);
        if (off < 0.13) line = Math.max(line, top(r));
        else if (off > 0.3) beside = Math.max(beside, top(r));
        expect(r.size - off, 'reaches into the lane').toBeLessThan(0.46 * (o.size ?? 0.45));
      }
      expect(line, `field at ${o.from}`).toBeLessThan(0.62 * o.high);
      expect(beside, `field at ${o.from}`).toBeGreaterThan(0.75 * o.high);
    }
  });
});

describe('a rock on a trail that is solid', () => {
  it('is climbed by wheels, and stops the bodywork as well, while a loose rock of the land stops the bodywork alone', async () => {
    const physics = await PhysicsWorld.create(new FloatingOrigin());
    const b = trails.at(-1)!;
    const [on] = trailRocks(b.net!, { kind: 'boulder', at: 200, d: 0, size: 0.5, high: 0.4 }, corners) as [Rock];
    const loose: Rock = { ...on, x: on.x + 8, climb: undefined };
    const small: Rock = { ...on, x: on.x - 8, size: 0.15 };
    const all = [on, loose, small];
    const ground: RockGround = { corners, near: (_x, _z, _reach, size) => all.filter((r) => r.size >= size || r.climb) };
    const colliders = new RockColliders(physics, ground);
    for (let k = 0; k < 3; k++) colliders.update(on.x, on.z);
    physics.step();
    const from = on.y + 5;
    const hit = ({ x, z }: Rock, who: number): number | null => {
      const ray = new RAPIER.Ray({ x: physics.toLocalX(x), y: from, z: physics.toLocalZ(z) }, { x: 0, y: -1, z: 0 });
      const at = physics.world.castRay(ray, 10, true, undefined, who);
      return at && from - at.timeOfImpact;
    };
    expect(hit(on, COLLIDES.wheels)).toBeCloseTo(hit(on, COLLIDES.vehicle)!, 5);
    expect(hit(on, COLLIDES.wheels)! - on.ground).toBeGreaterThan(0.25);
    expect(hit(small, COLLIDES.wheels)).not.toBeNull();
    expect(hit(loose, COLLIDES.vehicle)).not.toBeNull();
    expect(hit(loose, COLLIDES.wheels)).toBeNull();
    physics.dispose();
  });
});

describe('TrailRocks', () => {
  it('wear the pattern of a cliff if they are large, and a finer one the smaller they are, so that none of them is all crack', () => {
    for (const size of [0.3, 0.6, 2]) expect(finer(size)).toBe(0);
    let before = 0;
    for (const size of [0.2, 0.1, 0.05, 0.02]) {
      const wide = size * (1 + 24 * (finer(size) / 255)); // so wide a piece of the pattern lies on it
      expect(finer(size)).toBeGreaterThan(before);
      expect(wide, `${size}`).toBeCloseTo(0.3, 1);
      before = finer(size);
    }
    expect(finer(0.001)).toBe(255);
  });

  it('hands out the rocks of an obstacle once, as soon as the net under it is there', () => {
    const b = trails.at(-1)!;
    const net = b.net!;
    for (let k = 0; k < net.count; k++) net.forget(k);
    const boulder: Boulder = { kind: 'boulder', at: 200, d: 0, size: 0.5, high: 0.4 };
    const field: Stretch = { kind: 'rocks', from: 300, to: 312, high: 0.3 };
    const rocks = new TrailRocks([{ net, obstacles: [boulder, field] }], corners, 1);
    const next = (): Rock[] | null => { for (let k = 0; k < 20; k++) { const some = rocks.next(); if (some) return some; } return null; };
    expect(next()).toBeNull();
    net.piece(Math.floor(200 / PIECE));
    expect(next()).toHaveLength(1);
    expect(next()).toBeNull();
    for (let k = Math.floor(299 / PIECE); k <= Math.floor(313 / PIECE); k++) net.piece(k);
    expect(next()!.length).toBeGreaterThan(5);
    expect(next()).toBeNull();
  });
});
