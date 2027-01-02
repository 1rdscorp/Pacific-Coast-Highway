/** What one sees of the winch: a rope from the bumper to the hook, over the ground, and a strap around what holds it. */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { COLLIDES } from '../../src/physics/PhysicsWorld';
import { SUV } from '../../src/vehicles/Suv';
import { REAL, TestTrack } from '../../tools/car/TestTrack';

const TREE = { x: 2, y: 0.8, z: 16, radius: 0.3, what: 'tree' } as const;
/** Corners of the rope's rings: see RINGS and CORNERS in WinchRope.ts. */
const ROPE = 30 * 5;
/** Places of the strap, with four corners each. */
const STRAP = 34;
/** Corners of the stake: two boxes. */
const STAKE = 72;

async function hooked(): Promise<{ t: TestTrack; mesh: () => THREE.Mesh; corners: () => THREE.Vector3[] }> {
  const model = new THREE.Group();
  model.add(Object.assign(new THREE.Object3D(), { name: 'winch_hook' }));
  const t = await TestTrack.create({ kind: SUV, surface: 'dirt', anchors: [TREE] }, model);
  Object.assign(t.input, REAL);
  t.run(1);
  t.car.command('winch');
  const scene = t.car.object.parent!;
  const mesh = (): THREE.Mesh => scene.getObjectByName('winch rope') as THREE.Mesh;
  const corners = (): THREE.Vector3[] => {
    t.car.present(1);
    const { position } = mesh().geometry.attributes;
    return Array.from({ length: position!.count }, (_, k) => new THREE.Vector3().fromBufferAttribute(position as THREE.BufferAttribute, k).add(mesh().position));
  };
  return { t, mesh, corners };
}

describe('the rope of the winch', () => {
  it('runs from the fairlead to the hook in front of the tree, and the strap goes around that', async () => {
    const { t, corners } = await hooked();
    const all = corners();
    const { up, ahead } = PHYSICS.suv.offroad.fairlead;
    const middle = (k: number): THREE.Vector3 => all.slice(5 * k, 5 * k + 5).reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(5);
    expect(middle(0).y).toBeCloseTo(up, 1);
    expect(middle(0).z - t.z).toBeCloseTo(ahead - 0.056, 1);
    const end = middle(29);
    expect(Math.hypot(end.x - TREE.x, end.z - TREE.z)).toBeCloseTo(TREE.radius + PHYSICS.winch.strap, 1);
    const strap = all.slice(-4 * STRAP);
    const away = strap.map((p) => Math.hypot(p.x - TREE.x, p.z - TREE.z));
    expect(Math.min(...away)).toBeGreaterThan(TREE.radius * 0.9);
    expect(Math.min(...strap.map((p) => p.z)), 'in front of it').toBeLessThan(TREE.z - TREE.radius);
    expect(Math.max(...strap.map((p) => p.z)), 'and behind it').toBeGreaterThan(TREE.z + TREE.radius * 0.8);
    for (const p of all) expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
  });

  it('shows the stake if it is on one: a bar that leans back, with its foot in the ground. Beside a tree there is none', async () => {
    const { t, corners } = await hooked();
    const stake = (): THREE.Vector3[] => corners().slice(-4 * STRAP - STAKE, -4 * STRAP);
    for (const p of stake()) expect(p.distanceTo(new THREE.Vector3(TREE.x, TREE.y, TREE.z))).toBeLessThan(1e-3);
    t.car.command('winch');
    t.body.setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2), true);
    t.body.setTranslation({ x: 0, y: 1.1, z: 0 }, true);
    t.run(3);
    t.car.command('winch');
    const { anchor } = t.car.offroad!.winch;
    expect(anchor!.what).toBe('stake');
    const high = stake().map((p) => p.y);
    expect(Math.max(...high)).toBeGreaterThan(0.4);
    expect(Math.min(...high)).toBeLessThan(-0.3);
    const [top, foot] = [Math.max, Math.min].map((most) => stake().find((p) => p.y === most(...high))!) as [THREE.Vector3, THREE.Vector3];
    const away = (p: THREE.Vector3): number => Math.hypot(p.x - t.x, p.z - t.z);
    expect(away(top), 'away from the pull').toBeGreaterThan(away(foot) + 0.3);
  });

  it('is straight under load, and lies on the ground when it is slack', async () => {
    const { t, corners } = await hooked();
    t.input.cable = 1;
    t.run(3);
    const taut = corners().slice(0, ROPE);
    const line = new THREE.Line3(taut[0], taut[ROPE - 5]);
    for (const p of taut) expect(line.closestPointToPoint(p, true, new THREE.Vector3()).distanceTo(p)).toBeLessThan(0.1);
    t.input.cable = -1;
    t.run(14);
    const slack = corners().slice(0, ROPE);
    expect(Math.min(...slack.map((p) => p.y)), 'it does not go into the ground').toBeGreaterThan(-0.01);
    expect(slack.filter((p) => p.y < 0.06).length, 'some of it lies there').toBeGreaterThan(20);
  });

  it('lies on the sides of a boulder, whose shape is its own', async () => {
    // a slab: 1.8 m to either side of its middle, and only 0.5 m thick where the cable arrives
    const slab = { x: 0, y: 0.6, z: 15, radius: 1.8, what: 'boulder' } as const;
    const t = await TestTrack.create({ kind: SUV, surface: 'dirt', anchors: [slab] });
    Object.assign(t.input, REAL);
    const { world } = t.physics;
    const corners = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].flatMap((z) => [1.8 * x, 0.6 * y, 0.5 * z])));
    world.createCollider(RAPIER.ColliderDesc.convexHull(new Float32Array(corners))!.setCollisionGroups(COLLIDES.barrier), world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(t.physics.toLocalX(slab.x), slab.y, t.physics.toLocalZ(slab.z))));
    t.run(1);
    t.car.command('winch');
    t.car.present(1);
    expect(t.car.offroad!.winch.anchor).toBe(slab);
    const mesh = t.car.object.parent!.getObjectByName('winch rope') as THREE.Mesh;
    const { position } = mesh.geometry.attributes;
    const strap = Array.from({ length: 4 * (STRAP - 2) }, (_, k) => new THREE.Vector3().fromBufferAttribute(position as THREE.BufferAttribute, position!.count - 4 * (STRAP - 1) + k));
    for (const p of strap) {
      const out = Math.max(Math.abs(p.x) - 1.8, Math.abs(p.z) - 0.5);
      expect(out, `${p.x.toFixed(2)}, ${p.z.toFixed(2)}`).toBeLessThan(0.05);
      expect(out, `${p.x.toFixed(2)}, ${p.z.toFixed(2)}`).toBeGreaterThan(-0.06); // between two of the directions in which it was measured it cuts a corner
    }
    expect(Math.max(...strap.map((p) => Math.abs(p.x))), 'around its ends').toBeGreaterThan(1.6);
    expect([strap[0]!, strap.at(-1)!].map((p) => Math.abs(p.x)), 'straight from the hook to its two ends, and not along its front').toEqual([expect.closeTo(1.75, 0), expect.closeTo(1.75, 0)]);
  });

  it('is as bright from ring to ring when it is thinner than a pixel', async () => {
    const { t, mesh, corners } = await hooked();
    const camera = new THREE.PerspectiveCamera();
    const up = (): number[] => {
      t.car.seenFrom(camera, 'outside');
      corners();
      const { normal } = mesh().geometry.attributes;
      return Array.from({ length: ROPE }, (_, k) => normal!.getY(k));
    };
    camera.position.set(0, 20, -60);
    expect(Math.min(...up()), 'from afar all of it is lit from above').toBeGreaterThan(0.9);
    camera.position.set(0.3, 0.9, t.z + 2.6);
    expect(Math.min(...up().slice(0, 10)), 'close by it has a lower side').toBeLessThan(-0.5);
  });

  it('goes over the edge of the frame when the vehicle lies on its side', async () => {
    const t = await TestTrack.create({ kind: SUV, surface: 'dirt', anchors: [{ ...TREE, x: -12, z: 1 }] });
    Object.assign(t.input, REAL);
    t.run(0.5);
    t.body.setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2), true);
    t.body.setTranslation({ x: 0, y: 1.1, z: 0 }, true);
    t.run(3);
    t.car.command('winch');
    t.input.cable = 1;
    t.run(1);
    t.car.present(1);
    const { winch } = t.car.offroad!;
    const mesh = t.car.object.parent!.getObjectByName('winch rope') as THREE.Mesh;
    const rope = Array.from({ length: ROPE }, (_, k) => new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position as THREE.BufferAttribute, k).add(mesh.position));
    for (const place of [winch.mouth, winch.edge]) {
      const at = t.car.object.localToWorld(place.clone());
      expect(Math.min(...rope.map((p) => p.distanceTo(at)))).toBeLessThan(0.3);
    }
    expect(rope[ROPE - 1]!.x).toBeCloseTo(-12 + TREE.radius + PHYSICS.winch.strap, 0);
  });

  it('is there only while the hook is on something, and the one in the bumper only while it is not', async () => {
    const { t, mesh, corners } = await hooked();
    corners();
    const stowed = t.car.object.getObjectByName('winch_hook')!;
    expect([mesh().visible, stowed.visible]).toEqual([true, false]);
    t.car.command('winch');
    t.car.present(1);
    expect([mesh().visible, stowed.visible]).toEqual([false, true]);
    const scene = mesh().parent!;
    t.car.dispose();
    expect(scene.getObjectByName('winch rope')).toBeUndefined();
  });

  it('is drawn with nothing to see in the first frames, so that hooking on prepares no shader', async () => {
    const t = await TestTrack.create({ kind: SUV, surface: 'dirt' });
    const seen = Array.from({ length: 5 }, () => {
      t.car.present(1);
      return t.car.object.parent!.getObjectByName('winch rope')!.visible;
    });
    expect([seen[0], seen.at(-1)]).toEqual([true, false]);
    const { position } = (t.car.object.parent!.getObjectByName('winch rope') as THREE.Mesh).geometry.attributes;
    expect((position!.array as Float32Array).every((v) => v === 0)).toBe(true);
  });

  it('is never thinner than one sees from afar', async () => {
    const { t, corners } = await hooked();
    const camera = new THREE.PerspectiveCamera();
    const thick = (metres: number): number => {
      camera.position.set(-metres, 2, 8);
      t.car.seenFrom(camera, 'outside');
      const all = corners();
      return all[5 * 15]!.distanceTo(all[5 * 15 + 2]!);
    };
    expect(thick(2)).toBeLessThan(0.013);
    expect(thick(60)).toBeGreaterThan(0.08);
  });
});
