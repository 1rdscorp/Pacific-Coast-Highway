import { createHash } from 'node:crypto';
import { NodeIO, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { ConvexHull } from 'three/addons/math/ConvexHull.js';
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { tractorShells } from '../../src/vehicles/truckSpec';
import { readBytes } from './helpers';

const { truck: TRUCK, trailer: VAN } = PHYSICS;
const { bodywork, fifthWheel, size, suspension, tandem, track, wheelbase, wheels } = TRUCK;
const MODELS = `${__dirname}/../../public/models`;
const file = readBytes(`${MODELS}/vehicles/tractor.glb`);
const root = (await new NodeIO().registerExtensions(ALL_EXTENSIONS).readBinary(file)).getRoot();
/** You have put your own truck there. It only has to fit the physics. */
const { made } = JSON.parse(new TextDecoder().decode(readBytes(`${MODELS}/models.json`))).models.tractor;
const replaced = createHash('sha256').update(file).digest('hex').slice(0, 16) !== made;
const optional = (name: string): Node | undefined => root.listNodes().find((n) => n.getName() === name);
function node(name: string): Node {
  const found = optional(name);
  if (!found) throw new Error(`The model has no object called ${name}. It is listed in docs/MODELS.md, and the name has to be spelled exactly like that.`);
  return found;
}

/**
 * Every corner of a part and what hangs on it, where it is in the truck: metres, y = 0 on the road, z = 0 under the kingpin. With
 * `faces`, three in a row are a triangle.
 */
function corners(part: Node, out: THREE.Vector3[] = [], faces = false): THREE.Vector3[] {
  const place = new THREE.Matrix4().fromArray(part.getWorldMatrix());
  for (const p of part.getMesh()?.listPrimitives() ?? []) {
    const at = p.getAttribute('POSITION')!;
    const index = faces ? p.getIndices() : null;
    for (let k = 0; k < (index ?? at).getCount(); k++) out.push(new THREE.Vector3().fromArray(at.getElement(index ? index.getScalar(k) : k, [])).applyMatrix4(place));
  }
  for (const c of part.listChildren()) corners(c, out, faces);
  return out;
}

/** The front axle ahead of the kingpin, and the places of the wheels: metres to the left and ahead, and how wide they are. */
const AXLE = wheelbase - fifthWheel.ahead;
const PAIR = wheels.dual + wheels.width;
const WHEELS = ([['l', 1], ['r', -1]] as const).flatMap(([letter, side]) => [
  { name: `wheel_f${letter}`, x: (side * track.front) / 2, z: AXLE, wide: wheels.width, steered: true },
  { name: `wheel_m${letter}`, x: (side * track.rear) / 2, z: tandem / 2 - fifthWheel.ahead, wide: PAIR, steered: false },
  { name: `wheel_r${letter}`, x: (side * track.rear) / 2, z: -tandem / 2 - fifthWheel.ahead, wide: PAIR, steered: false },
]);
const body = optional('body') ? corners(node('body')) : [];
/** Door mirrors and those on the hood reach out beyond the solid body. */
const mirror = (p: THREE.Vector3): boolean => (Math.abs(p.x) > 0.9 && p.y > 1.85 && p.y < 2.5 && p.z > 4.6 && p.z < 5.6)
  || (Math.abs(p.x) > 0.7 && p.y > 1.4 && p.y < 1.9 && p.z > 6.1);

describe('the tractor in public/models', () => {
  it('has an object for the body and for every wheel', () => {
    for (const name of ['body', ...WHEELS.map((w) => w.name)]) expect(() => node(name)).not.toThrow();
  });

  // if you have replaced the model, make these numbers under `truck` in config/physics.ts fit it: wheelbase, tandem, track, wheels,
  // fifthWheel, size, bodywork
  it('has the wheels where the physics has them', () => {
    for (const { name, x, z } of WHEELS) {
      const points = corners(node(name));
      const box = new THREE.Box3().setFromPoints(points);
      const middle = new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(node(name).getWorldMatrix()));
      expect(middle.x, name).toBeCloseTo(x, 1.5);
      expect(middle.z, name).toBeCloseTo(z, 1.5);
      expect((box.max.y + box.min.y) / 2, name).toBeCloseTo(wheels.radius, 2);
      expect((box.max.y - box.min.y) / 2, name).toBeCloseTo(wheels.radius, 2);
    }
  });

  it('is as big as the solid body', () => {
    const box = new THREE.Box3().setFromPoints(body.filter((p) => !mirror(p)));
    expect(box.max.z).toBeCloseTo(AXLE + bodywork.nose, 1);
    expect(box.min.z).toBeCloseTo(AXLE - bodywork.end, 1);
    expect(box.max.z - box.min.z).toBeCloseTo(size.length, 1);
    expect(box.max.y).toBeCloseTo(size.height, 1);
    expect(box.max.x - box.min.x, 'panels under the doors').toBeCloseTo(bodywork.panels.width, 1.5);
    const above = new THREE.Box3().setFromPoints(body.filter((p) => !mirror(p) && p.y > bodywork.panels.top));
    expect(Math.abs(above.max.x - above.min.x - size.width), 'cab and sleeper').toBeLessThan(0.1);
  });

  it.skipIf(!optional('fifth_wheel'))('carries the plate for the trailer at the kingpin', () => {
    const plate = new THREE.Box3().setFromPoints(corners(node('fifth_wheel')));
    expect(plate.max.y).toBeCloseTo(fifthWheel.height, 2);
    expect(plate.min.z).toBeLessThan(-0.2);
    expect(plate.max.z).toBeGreaterThan(0.2);
  });

  it('has nothing in the way of the trailer', () => {
    // the corner of the van, rounded like real ones, sweeps round the kingpin above the plate
    const round = 0.12;
    const swing = Math.hypot(VAN.kingpin - round, VAN.size.width / 2 - round) + round;
    const inTheWay = body.filter((p) => p.y > fifthWheel.height + 0.02 && p.z < 3 && Math.hypot(p.x, p.z) < swing);
    expect(inTheWay).toEqual([]);
  });

  it('leaves the wheels room to steer, to go up and to go down', () => {
    for (const { name, x, z, wide, steered } of WHEELS) {
      const { up, down } = suspension[steered ? 'front' : 'rear'];
      const near = body.filter((p) => Math.abs(p.x - x) < 0.6 && Math.abs(p.z - z) < 0.75 && p.y < 1.3);
      // in a bend the inner wheel turns further than the outer one
      const [inner, outer] = [0.83 * Math.sign(x), -0.7 * Math.sign(x)];
      for (const turn of steered ? [inner, inner / 2, 0, outer / 2, outer] : [0]) {
        for (const lift of [up, 0, -down]) {
          const [c, s] = [Math.cos(turn), Math.sin(turn)];
          const inside = near.filter((p) => {
            const [dx, dz] = [p.x - x, p.z - z];
            const across = dx * c - dz * s;
            // what carries the hub may reach into the rim, but nothing may touch the rubber
            const r = Math.hypot(dx * s + dz * c, p.y - wheels.radius - lift);
            return Math.abs(across) < wide / 2 - 0.006 && r < wheels.radius - 0.006 && r > 0.30;
          });
          expect(inside.map((p) => p.toArray().map((v) => Number(v.toFixed(3)))), `${name} turned ${turn}, lifted ${lift}`).toEqual([]);
        }
      }
    }
  });

  it.skipIf(replaced)('fills the solid body: little sticks out of it but the mirrors and the thin side fairings behind the sleeper', () => {
    const behind = AXLE - bodywork.cabBack;
    const fairing = (p: THREE.Vector3): boolean => p.z < behind && p.z > behind - 0.6 && p.y > bodywork.frameTop;
    const hulls = tractorShells().map((shell) => new ConvexHull().setFromPoints(
      Array.from({ length: shell.length / 3 }, (_, k) => new THREE.Vector3().fromArray(shell, 3 * k)),
    ));
    const sticksOut = (p: THREE.Vector3): number => (
      Math.min(...hulls.map((h) => Math.max(...h.faces.map((f) => f.normal.dot(p) - f.constant)))));
    const outside = body.filter((p) => !mirror(p) && !fairing(p) && p.y > bodywork.clearance);
    expect(outside.reduce((far, p) => Math.max(far, sticksOut(p)), 0)).toBeLessThan(0.25);
  });

  it.skipIf(replaced)('gives the camera on the hood a clear view: ahead of the glass, over the end of the hood onto the road', () => {
    const { hood, hoodDown } = TRUCK.views;
    const points = corners(node('body'), [], true);
    const eye = new THREE.Vector3(...(hood as [number, number, number]));
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 100);
    camera.position.copy(eye);
    camera.rotation.set(-hoodDown, Math.PI, 0, 'YXZ');
    camera.updateMatrixWorld();
    // wherever the player looks, the corners of the picture are not cut off by something too close to the camera
    const corner = new THREE.Vector3(1, 1, camera.reversedDepth ? 1 : -1).unproject(camera).distanceTo(eye);
    let nearest = Infinity;
    for (let k = 0; k < points.length; k += 3) {
      nearest = Math.min(nearest, new THREE.Triangle(points[k], points[k + 1], points[k + 2]).closestPointToPoint(eye, new THREE.Vector3()).distanceTo(eye));
    }
    expect(nearest).toBeGreaterThan(corner);
    // how high the truck reaches in the middle of the picture, and beside the middle: 0 is the lower edge, 1 the upper one
    const mesh = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints(points), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const rays = new THREE.Raycaster();
    const reaches = (x: number): number => {
      let up = 0;
      while (up < 1 && (rays.setFromCamera(new THREE.Vector2(x, up * 2 - 1), camera), rays.intersectObject(mesh).length > 0)) up += 0.01;
      return up;
    };
    for (const x of [-0.6, -0.3, 0, 0.3, 0.6]) {
      expect(reaches(x)).toBeGreaterThan(0.06);
      expect(reaches(x)).toBeLessThan(0.25);
    }
  });

  it.skipIf(replaced)('has every part and lamp that the game can move and light, and the glasses it draws on', () => {
    for (const name of ['steering_wheel', 'fifth_wheel', 'lines_cab', 'lines_hook']) expect(optional(name), name).toBeDefined();
    const materials = root.listMaterials().map((m) => m.getName());
    expect(materials).toEqual(expect.arrayContaining([
      'brakelight', 'taillight', 'reverselight', 'headlight', 'indicator_left', 'indicator_right',
      'mirror_left', 'mirror_right', 'mirror_left_wide', 'mirror_right_wide', 'mirror_left_hood', 'mirror_right_hood',
    ]));
  });
});
