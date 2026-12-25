/**
 * The few boxes that stand for the truck where it meets signs and posts, and in its shade and dust, against the models that came with the game. A model of your
 * own may have quite another shape: these boxes follow its numbers in config/physics.ts and at the top of truckShape.ts.
 */
import { NodeIO, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { tractorParts, trailerParts } from '../../src/vehicles/truckShape';
import { kingpin, PLATE } from '../../src/vehicles/truckSpec';
import type { Box } from '../../src/vehicles/Vehicle';
import { readBytes } from './helpers';
import { isPlaceholder } from './ownModel';

const { truck: TRUCK, trailer: VAN } = PHYSICS;
const visible = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });

/** The bodywork of a model without its wheels, y = 0 on the road and z = 0 under the kingpin. */
async function model(name: string): Promise<THREE.Mesh> {
  const root = (await new NodeIO().registerExtensions(ALL_EXTENSIONS).readBinary(readBytes(`${__dirname}/../../public/models/vehicles/${name}.glb`))).getRoot();
  const points: THREE.Vector3[] = [];
  const add = (n: Node): void => {
    const place = new THREE.Matrix4().fromArray(n.getWorldMatrix());
    for (const p of n.getMesh()?.listPrimitives() ?? []) {
      const [at, index] = [p.getAttribute('POSITION')!, p.getIndices()!];
      for (let k = 0; k < index.getCount(); k++) points.push(new THREE.Vector3().fromArray(at.getElement(index.getScalar(k), [])).applyMatrix4(place));
    }
    n.listChildren().forEach(add);
  };
  add(root.listNodes().find((n) => n.getName() === 'body')!);
  return new THREE.Mesh(new THREE.BufferGeometry().setFromPoints(points), visible);
}

/** The boxes in the same place. */
function outline(boxes: Box[], height: number, pin: number): THREE.Group {
  const group = new THREE.Group();
  for (const b of boxes) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(b.width, b.height, b.length), visible);
    m.position.set(b.x, b.y + height, b.z - pin);
    group.add(m);
  }
  group.updateMatrixWorld(true);
  return group;
}

/** Looks along many lines, and says where one of the two is met nearer than the other by more than `most` metres, or not met at all. */
function differ(a: THREE.Object3D, b: THREE.Object3D, way: THREE.Vector3, most: number, from: THREE.Vector3[]): string[] {
  const rays = new THREE.Raycaster();
  const meets = (o: THREE.Object3D, p: THREE.Vector3) => { rays.set(p, way); return rays.intersectObject(o, true)[0]?.distance ?? 99; };
  return from.flatMap((p) => { const off = meets(a, p) - meets(b, p); return Math.abs(off) > most ? [`${p.toArray().map((v) => v.toFixed(2)).join(' ')}: ${off.toFixed(2)}`] : []; });
}
const grid = (us: number[], heights: number[], at: (u: number, y: number) => THREE.Vector3) => us.flatMap((u) => heights.map((y) => at(u, y)));
const steps = (from: number, to: number, count: number) => Array.from({ length: count }, (_, k) => from + ((to - from) * k) / (count - 1));

const BACK = new THREE.Vector3(0, 0, -1);
const FORWARD = new THREE.Vector3(0, 0, 1);
const RIGHT = new THREE.Vector3(-1, 0, 0);

describe('the outline of the truck', () => {
  it.runIf(isPlaceholder('tractor'))('is that of the tractor in public/models: bumper, hood, cab and sleeper', async () => {
    const [seen, boxes] = [await model('tractor'), outline(tractorParts(), TRUCK.centerOfMassHeight, PLATE.z)];
    expect(differ(seen, boxes, BACK, 0.2, grid([-0.6, -0.2, 0.2, 0.6], [0.4, 0.7, 1, 1.4, 2.3], (x, y) => new THREE.Vector3(x, y, 9)))).toEqual([]);
    expect(differ(seen, boxes, RIGHT, 0.2, grid(steps(1.65, 4.6, 15), [0.4, 0.7, 1.4, 1.8, 2.3], (z, y) => new THREE.Vector3(4, y, z)))).toEqual([]);
  });

  it.runIf(isPlaceholder('trailer'))('is that of the trailer in public/models: the van, the panels between legs and wheels, the bar behind, and the free space below', async () => {
    const [seen, boxes] = [await model('trailer'), outline(trailerParts('full'), VAN.loads.full.centerOfMassHeight, kingpin('full').z)];
    const side = (z: number, y: number) => new THREE.Vector3(4, y, z);
    expect(differ(seen, boxes, FORWARD, 0.15, grid([-1.15, -0.6, 0, 0.6, 1.15], [0.55, 1.3, 1.8, 2.6, 3.4, 4], (x, y) => new THREE.Vector3(x, y, -18)))).toEqual([]);
    expect(differ(seen, boxes, RIGHT, 0.05, grid(steps(-15, 0.8, 33), [1.3, 2, 3, 4], side))).toEqual([]);
    expect(differ(seen, boxes, RIGHT, 0.05, grid([...steps(-9.5, -4.3, 9), -14.4, -13.6, -2, -1.2], [0.4, 0.6, 0.9], side))).toEqual([]);
  });
});
