import { createHash } from 'node:crypto';
import { NodeIO, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { ConvexHull } from 'three/addons/math/ConvexHull.js';
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { shell } from '../../src/vehicles/sedanSpec';
import { readBytes } from './helpers';
import { Shapes } from './lookInside';
import { bodywork, objectCalled } from './ownModel';

const CAR = PHYSICS.sedan;
const MODELS = `${__dirname}/../../public/models`;
const file = readBytes(`${MODELS}/vehicles/sedan.glb`);
const root = (await new NodeIO().registerExtensions(ALL_EXTENSIONS).readBinary(file)).getRoot();
/** You have put your own car there. It only has to fit the physics. */
const { made } = JSON.parse(new TextDecoder().decode(readBytes(`${MODELS}/models.json`))).models.sedan;
const replaced = createHash('sha256').update(file).digest('hex').slice(0, 16) !== made;
const node = (name: string): Node => objectCalled(root, name);

/** Every corner of a part, where it is in the car: metres, y = 0 on the road, z = 0 half way between the axles. */
function own(part: Node): THREE.Vector3[] {
  const place = new THREE.Matrix4().fromArray(part.getWorldMatrix());
  return (part.getMesh()?.listPrimitives() ?? []).flatMap((p) => {
    const at = p.getAttribute('POSITION')!;
    return Array.from({ length: at.getCount() }, (_, k) => new THREE.Vector3().fromArray(at.getElement(k, [])).applyMatrix4(place));
  });
}
/** With those of what hangs on it. */
const corners = (part: Node): THREE.Vector3[] => [...own(part), ...part.listChildren().flatMap(corners)];

describe('the sedan in public/models', () => {
  // if you have replaced the model, make these numbers in config/physics.ts fit it: track, wheelbase, wheels.radius, size, bodyAhead
  it('has the wheels where the physics has them', () => {
    for (const [name, side, end] of [['wheel_fl', 1, 1], ['wheel_fr', -1, 1], ['wheel_rl', 1, -1], ['wheel_rr', -1, -1]] as const) {
      const box = new THREE.Box3().setFromPoints(corners(node(name)));
      const middle = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      expect(middle.x, name).toBeCloseTo((side * (end > 0 ? CAR.track.front : CAR.track.rear)) / 2, 1.5);
      expect(middle.y, name).toBeCloseTo(CAR.wheels.radius, 2);
      expect(middle.z, name).toBeCloseTo((end * CAR.wheelbase) / 2, 2);
      expect(size.y / 2, name).toBeCloseTo(CAR.wheels.radius, 2);
    }
  });

  it('is as big as the solid body', () => {
    const box = new THREE.Box3().setFromPoints(bodywork(root).flatMap(own));
    expect(box.max.z - box.min.z).toBeCloseTo(CAR.size.length, 1);
    expect((box.max.z + box.min.z) / 2).toBeCloseTo(CAR.bodyAhead, 1);
    expect(box.max.y).toBeCloseTo(CAR.size.height, 1);
  });

  it.skipIf(replaced)('fills the solid body: nothing sticks out of it but the mirrors', () => {
    const mirror = (p: THREE.Vector3): boolean => Math.abs(p.x) > 0.8 && p.y > 0.9 && p.z > 0.2 && p.z < 0.6;
    const s = shell();
    const hull = new ConvexHull().setFromPoints(Array.from({ length: s.length / 3 }, (_, k) => new THREE.Vector3(s[3 * k], s[3 * k + 1], s[3 * k + 2]! + CAR.bodyAhead)));
    const sticksOut = (p: THREE.Vector3): number => Math.max(...hull.faces.map((f) => f.normal.dot(p) - f.constant));
    const outside = corners(node('body')).filter((p) => !mirror(p) && p.y > CAR.groundClearance + 0.05);
    expect(outside.reduce((far, p) => Math.max(far, sticksOut(p)), 0)).toBeLessThan(0.06);
  });

  it.skipIf(replaced)('has a strip of chrome under the side windows that goes on without a break to the front edge of the door', async () => {
    /** Height of the lower edge of the windows. */
    const { belt } = await import(new URL('../../tools/models/sedan/shape.mjs', import.meta.url).href) as { belt: (z: number) => number };
    const shapes = new Shapes(root, (name) => name === 'body');
    for (const side of [1, -1]) for (let z = 0.46; z < 0.77; z += 0.01) { // further back the mirror hides it
      const [first] = shapes.through(new THREE.Vector3(side * 1.4, belt(z) + 0.0075, z), new THREE.Vector3(-side, 0, 0));
      expect(Math.min(...first!.colour), `how bright it is at ${side}, ${z.toFixed(2)}`).toBeGreaterThan(0.5);
    }
  });

  it.skipIf(replaced)('has every part and lamp that the game can move and light', () => {
    for (const name of ['steering_wheel', 'caliper_fl', 'caliper_fr', 'caliper_rl', 'caliper_rr']) expect(node(name), name).toBeDefined();
    const materials = root.listMaterials().map((m) => m.getName());
    for (const name of ['brakelight', 'taillight', 'reverselight', 'headlight', 'indicator_left', 'indicator_right']) expect(materials, name).toContain(name);
  });
});
