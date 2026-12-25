import { NodeIO, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { ConvexHull } from 'three/addons/math/ConvexHull.js';
import { describe, expect, it } from 'vitest';
import { plainName } from '../../src/assets/fromBlender';
import { PHYSICS } from '../../src/config/physics';
import { tractorShells } from '../../src/vehicles/truckSpec';
import { readBytes } from './helpers';
import { bodywork as bodyOf, findObject, isPlaceholder, misfits, objectCalled } from './ownModel';

const { truck: TRUCK, trailer: VAN } = PHYSICS;
const { bodywork, fifthWheel, size, suspension, tandem, track, wheelbase, wheels } = TRUCK;
const file = readBytes(`${__dirname}/../../public/models/vehicles/tractor.glb`);
const root = (await new NodeIO().registerExtensions(ALL_EXTENSIONS).readBinary(file)).getRoot();
/** You have put your own truck there. It only has to fit the physics. */
const replaced = !isPlaceholder('tractor');
const optional = (name: string): Node | undefined => findObject(root, name);
const node = (name: string): Node => objectCalled(root, name);

/**
 * Every corner of a part, where it is in the truck: metres, y = 0 on the road, z = 0 under the kingpin. With `faces`, three in a row are a triangle. `material` is
 * how the name of its material has to begin.
 */
function own(part: Node, faces = false, material = ''): THREE.Vector3[] {
  const place = new THREE.Matrix4().fromArray(part.getWorldMatrix());
  return (part.getMesh()?.listPrimitives() ?? []).filter((p) => plainName(p.getMaterial()?.getName() ?? '').startsWith(material)).flatMap((p) => {
    const at = p.getAttribute('POSITION')!;
    const index = faces ? p.getIndices() : null;
    return Array.from({ length: (index ?? at).getCount() }, (_, k) => new THREE.Vector3().fromArray(at.getElement(index ? index.getScalar(k) : k, [])).applyMatrix4(place));
  });
}
/** With those of what hangs on it. */
const corners = (part: Node, faces = false): THREE.Vector3[] => [...own(part, faces), ...part.listChildren().flatMap((c) => corners(c, faces))];

/** The front axle ahead of the kingpin, and the places of the wheels: metres to the left and ahead, and how wide they are. */
const AXLE = wheelbase - fifthWheel.ahead;
const PAIR = wheels.dual + wheels.width;
const WHEELS = ([['l', 1], ['r', -1]] as const).flatMap(([letter, side]) => [
  { name: `wheel_f${letter}`, x: (side * track.front) / 2, z: AXLE, wide: wheels.width, steered: true },
  { name: `wheel_m${letter}`, x: (side * track.rear) / 2, z: tandem / 2 - fifthWheel.ahead, wide: PAIR, steered: false },
  { name: `wheel_r${letter}`, x: (side * track.rear) / 2, z: -tandem / 2 - fifthWheel.ahead, wide: PAIR, steered: false },
]);
const body = bodyOf(root).flatMap((part) => own(part));
const glass = root.listNodes().flatMap((part) => own(part, false, 'mirror'));
/** Door mirrors and those on the hood reach out beyond the solid body: what is out there, above or below their glass and close to it. */
const mirror = (p: THREE.Vector3): boolean => Math.abs(p.x) > 0.7 && glass.some((g) => Math.abs(p.y - g.y) < 0.3 && Math.abs(p.z - g.z) < 0.5);

describe('the tractor in public/models', () => {
  it('has an object for every wheel', () => {
    for (const { name } of WHEELS) expect(() => node(name)).not.toThrow();
  });

  // if you have replaced the model, make these numbers under `truck` in config/physics.ts fit it
  it('fits the numbers in the settings', () => {
    const box = (points: THREE.Vector3[]) => new THREE.Box3().setFromPoints(points);
    const at = (wheel: string) => box(corners(node(wheel))).getCenter(new THREE.Vector3());
    const [front, first, second] = ['f', 'm', 'r'].map((axle) => (at(`wheel_${axle}l`).z + at(`wheel_${axle}r`).z) / 2) as [number, number, number];
    const { min, max } = box(body.filter((p) => !mirror(p)));
    const cab = box(body.filter((p) => !mirror(p) && p.y > bodywork.panels.top + 0.02));
    expect(misfits([
      ['wheelbase', front - (first + second) / 2, wheelbase, 0.03],
      ['tandem', first - second, tandem, 0.03],
      ['fifthWheel.ahead', (first + second) / -2, fifthWheel.ahead, 0.03],
      ['track.front', at('wheel_fl').x - at('wheel_fr').x, track.front, 0.12], // the hub of a front wheel stands out
      ['track.rear', at('wheel_ml').x - at('wheel_mr').x, track.rear, 0.03],
      ['wheels.radius', box(corners(node('wheel_fl'))).getSize(new THREE.Vector3()).y / 2, wheels.radius, 0.005],
      ['size.length', max.z - min.z, size.length, 0.05],
      ['size.height', max.y, size.height, 0.05],
      ['size.width', cab.max.x - cab.min.x, size.width, 0.1],
      ['bodywork.nose', max.z - front, bodywork.nose, 0.05],
      ['bodywork.end', front - min.z, bodywork.end, 0.05],
      ['bodywork.panels.width', max.x - min.x, bodywork.panels.width, 0.03],
    ])).toEqual([]);
  });

  it('has the wheels where the physics has them', () => {
    for (const { name, x, z, steered } of WHEELS) {
      const points = corners(node(name));
      const box = new THREE.Box3().setFromPoints(points);
      const middle = box.getCenter(new THREE.Vector3());
      expect(middle.x, name).toBeCloseTo(x, steered ? 0.9 : 1.5);
      expect(middle.z, name).toBeCloseTo(z, 1.5);
      expect((box.max.y + box.min.y) / 2, name).toBeCloseTo(wheels.radius, 2);
      expect((box.max.y - box.min.y) / 2, name).toBeCloseTo(wheels.radius, 2);
    }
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
    const points = corners(node('body'), true);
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
