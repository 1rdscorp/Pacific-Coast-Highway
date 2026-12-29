/** The supercar that comes with the game: whether it fits the physics, and its inside as the driver sees it from the middle. */
import { NodeIO, type Node, type Primitive } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { ConvexHull } from 'three/addons/math/ConvexHull.js';
import { describe, expect, it } from 'vitest';
import { GAUGES, type Needle } from '../../src/config/gauges';
import { PHYSICS } from '../../src/config/physics';
import { shell } from '../../src/vehicles/carSpec';
import { SUPERCAR } from '../../src/vehicles/Supercar';
import { readBytes } from './helpers';
import { named, Shapes, under } from './lookInside';
import { comingOut, holesFrom, most } from './modelPictures';
import { bodywork, isPlaceholder, misfits, objectCalled } from './ownModel';

const CAR = PHYSICS.supercar;
const file = readBytes(`${__dirname}/../../public/models/vehicles/supercar.glb`);
const root = (await new NodeIO().registerExtensions(ALL_EXTENSIONS).readBinary(file)).getRoot();
/** You have put your own car there. It only has to fit the physics. */
const replaced = !isPlaceholder('supercar');
const node = (name: string): Node => objectCalled(root, name);
const world = (part: Node) => new THREE.Matrix4().fromArray(part.getWorldMatrix());
const pointsOf = (part: Primitive, place: THREE.Matrix4): THREE.Vector3[] => {
  const at = part.getAttribute('POSITION')!;
  return Array.from({ length: at.getCount() }, (_, k) => new THREE.Vector3().fromArray(at.getElement(k, [])).applyMatrix4(place));
};
const own = (part: Node): THREE.Vector3[] => (part.getMesh()?.listPrimitives() ?? []).flatMap((p) => pointsOf(p, world(part)));
const corners = (part: Node): THREE.Vector3[] => [...own(part), ...part.listChildren().flatMap(corners)];
const boxOf = (points: THREE.Vector3[]) => new THREE.Box3().setFromPoints(points);
const WHEELS = [['fl', 1, 1], ['fr', -1, 1], ['rl', 1, -1], ['rr', -1, -1]] as const;
const sizeOf = (end: number) => (end > 0 ? CAR.wheels : { ...CAR.wheels, ...CAR.wheels.rear });

describe('the supercar in public/models', () => {
  // if you have replaced the model, make these numbers under `supercar` in config/physics.ts fit it
  it('fits the numbers in the settings', () => {
    const at = (wheel: string) => boxOf(corners(node(wheel))).getCenter(new THREE.Vector3());
    const { min, max } = boxOf(bodywork(root).flatMap(own));
    expect(misfits([
      ['wheelbase', (at('wheel_fl').z + at('wheel_fr').z - at('wheel_rl').z - at('wheel_rr').z) / 2, CAR.wheelbase, 0.01],
      ['track.front', at('wheel_fl').x - at('wheel_fr').x, CAR.track.front, 0.03],
      ['track.rear', at('wheel_rl').x - at('wheel_rr').x, CAR.track.rear, 0.03],
      ['size.length', max.z - min.z, CAR.size.length, 0.05],
      ['size.height', max.y, CAR.size.height, 0.05],
      ['bodyAhead', (max.z + min.z) / 2, CAR.bodyAhead, 0.05],
    ])).toEqual([]);
  });

  it('has the wheels where the physics has them, the larger ones at the back', () => {
    for (const [name, side, end] of WHEELS) {
      const box = boxOf(corners(node(`wheel_${name}`)));
      const [middle, size, { radius, width }] = [box.getCenter(new THREE.Vector3()), box.getSize(new THREE.Vector3()), sizeOf(end)];
      expect(middle.x, name).toBeCloseTo((side * (end > 0 ? CAR.track.front : CAR.track.rear)) / 2, 1.5);
      expect(middle.y, name).toBeCloseTo(radius, 2);
      expect(middle.z, name).toBeCloseTo((end * CAR.wheelbase) / 2, 2);
      expect(size.y / 2, name).toBeCloseTo(radius, 2);
      if (!replaced) expect(Math.abs(size.x - width), name).toBeLessThan(0.02);
    }
    expect(CAR.wheels.rear.radius).toBeGreaterThan(CAR.wheels.radius);
  });

  it.skipIf(replaced)('fills the solid body: nothing sticks out of it but the mirrors', () => {
    const mirror = (p: THREE.Vector3): boolean => Math.abs(p.x) > 0.72 && p.y > 0.72 && p.z > 0.4 && p.z < 1.1;
    const s = shell(SUPERCAR.numbers, SUPERCAR.hull);
    const hull = new ConvexHull().setFromPoints(Array.from({ length: s.length / 3 }, (_, k) => new THREE.Vector3(s[3 * k], s[3 * k + 1], s[3 * k + 2]! + CAR.bodyAhead)));
    const sticksOut = (p: THREE.Vector3): number => Math.max(...hull.faces.map((f) => f.normal.dot(p) - f.constant));
    const outside = corners(node('body')).filter((p) => !mirror(p) && p.y > CAR.groundClearance + 0.05);
    const worst = outside.reduce((far, p) => (sticksOut(p) > sticksOut(far) ? p : far));
    expect(sticksOut(worst), worst.toArray().map((v) => v.toFixed(2)).join(', ')).toBeLessThan(0.06);
  });

  it.skipIf(replaced)('has every part and lamp that the game can move and light', () => {
    for (const name of ['steering_wheel', 'caliper_fl', 'caliper_fr', 'caliper_rl', 'caliper_rr', 'cabin', 'cabin_far']) expect(node(name), name).toBeDefined();
    const materials = root.listMaterials().map((m) => m.getName());
    for (const name of ['brakelight', 'taillight', 'reverselight', 'headlight', 'indicator_left', 'indicator_right']) expect(materials, name).toContain(name);
  });
});

const EYE = new THREE.Vector3(...(CAR.views.driver as [number, number, number]));
const needles = Object.keys(GAUGES.supercar) as Needle[];
const partsWith = (material: string) => root.listNodes().flatMap((n) => (n.getMesh()?.listPrimitives() ?? [])
  .filter((p) => p.getMaterial()!.getName() === material).map((p) => ({ part: p, points: pointsOf(p, world(n)), place: world(n) })));
const primitives = (names: string[]) => names.flatMap((n) => named(root, n).getMesh()?.listPrimitives() ?? []);
const triangles = (names: string[]) => primitives(names).reduce((sum, p) => sum + p.getIndices()!.getCount() / 3, 0);

/** Share of some places that the driver can see, with the steering wheel turned by so many degrees. */
function seen(places: THREE.Vector3[], degrees = 0): number {
  const wheel = named(root, 'steering_wheel');
  const straight = wheel.getRotation();
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (degrees * Math.PI) / 180);
  wheel.setRotation(new THREE.Quaternion(...straight).multiply(turn).toArray() as [number, number, number, number]);
  const shapes = new Shapes(root, (name) => name !== 'cabin_far' && !name.startsWith('needle_') && !/^(wheel|caliper)_/.test(name));
  wheel.setRotation(straight);
  return places.filter((p) => {
    const way = p.clone().sub(EYE);
    const far = way.length();
    return shapes.through(EYE, way.normalize(), far - 0.006).every(({ material, front }) => material === 'glass' || !front);
  }).length / places.length;
}
function spread(material: string): THREE.Vector3[] {
  const { points } = partsWith(material)[0]!;
  const middle = points.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(points.length);
  return points.flatMap((p) => [0.3, 0.6, 0.9].map((t) => middle.clone().lerp(p, t)));
}
/** Places along the scale of a dial. */
const sweep = (name: Needle, far: number) => Array.from({ length: 13 }, (_, k) => {
  const turn = new THREE.Matrix4().makeRotationZ(((k / 12) * GAUGES.supercar[name]!.turns * Math.PI) / 180);
  return new THREE.Vector3(0, far, 0).applyMatrix4(world(named(root, name)).multiply(turn));
});

describe.skipIf(replaced)('the cabin of the supercar', () => {
  it('has the driver in the middle, with the wheel straight ahead', () => {
    expect(EYE.x).toBe(0);
    expect(named(root, 'steering_wheel').getWorldTranslation()[0]).toBeCloseTo(0, 3);
  });

  it('has every part that the game moves, draws on or shows a picture on, facing the driver', () => {
    const cabin = under(named(root, 'cabin')).map((n) => n.getName());
    expect(cabin).toEqual(expect.arrayContaining(['cabin', 'steering_wheel', ...needles]));
    for (const name of ['display', 'screen', 'mirror_inside', 'mirror_left', 'mirror_right']) {
      const parts = partsWith(name);
      expect(parts.length, name).toBe(1);
      const { part, points, place } = parts[0]!;
      const n = new THREE.Vector3().fromArray(part.getAttribute('NORMAL')!.getElement(0, [])).transformDirection(place);
      for (const p of points) expect(Math.abs(p.clone().sub(points[0]!).dot(n)), name).toBeLessThan(0.0012);
      expect(n.dot(EYE.clone().sub(points[0]!).normalize()), name).toBeGreaterThan(0.7);
    }
  });

  it('has needles that point at the beginning of their scale', () => {
    for (const name of needles) {
      const place = world(named(root, name));
      const axis = new THREE.Vector3(0, 0, 1).transformDirection(place);
      expect(axis.z, `${name} looks away from the driver`).toBeGreaterThan(0.9);
      const up = new THREE.Vector3(0, 1, 0).addScaledVector(axis, -axis.y).normalize();
      const points = new THREE.Vector3(0, 1, 0).transformDirection(place);
      const degrees = (Math.atan2(-points.x, points.dot(up)) * 180) / Math.PI;
      expect(degrees, name).toBeCloseTo(-GAUGES.supercar[name]!.turns / 2, 1);
    }
  });

  it('shows the driver the revs, the speed, the display, the screen and the mirrors past the steering wheel', () => {
    expect(seen(sweep('needle_revs', 0.048)), 'revs').toBeGreaterThan(0.95);
    expect(seen(sweep('needle_speed', 0.048)), 'speed').toBeGreaterThan(0.6); // the display has it in figures as well
    expect(seen(spread('display')), 'display').toBeGreaterThan(0.85);
    expect(seen(spread('screen')), 'screen').toBe(1);
    expect(seen(spread('mirror_inside')), 'inside').toBe(1);
    expect(seen(spread('mirror_left')), 'left').toBeGreaterThan(0.85);
    expect(seen(spread('mirror_right')), 'right').toBeGreaterThan(0.85);
    for (const degrees of [-90, 90, 180]) expect(seen(sweep('needle_revs', 0.040), degrees), `revs with the wheel turned by ${degrees}`).toBeGreaterThan(0.5);
  });

  it('leaves room round the head: nothing but window glass is close to the eyes', () => {
    const { far, object, material } = new Shapes(root, (name) => name !== 'cabin_far').nearest(EYE);
    expect(far, `${object}, ${material}`).toBeGreaterThan(0.15);
  });

  it('is closed: wherever the driver looks there is something of the cabin, or the view out through a window', () => {
    const shapes = new Shapes(root, (name) => name !== 'cabin_far' && !/^(wheel|caliper)_/.test(name));
    for (const by of [[0, 0, 0], [0.06, 0.03, 0.05], [-0.07, -0.03, -0.03]]) {
      const holes = holesFrom(shapes, EYE.clone().add(new THREE.Vector3().fromArray(by)), (name) => name !== 'body');
      // of three million lines of sight a few slip through seams as thin as a hair at the edges of the windows
      expect(holes.length, most(holes)).toBeLessThanOrEqual(45);
    }
  });

  it('stays inside: from all round both insides are only seen through the windows', () => {
    const cabin = under(named(root, 'cabin')).map((n) => n.getName());
    for (const [inside, other] of [[cabin, ['cabin_far']], [['cabin_far'], cabin]] as const) {
      const out = comingOut(new Shapes(root, (name) => !(other as string[]).includes(name)), (name) => (inside as string[]).includes(name));
      expect(out.length, most(out)).toBeLessThanOrEqual(60); // of 24 million lines of sight
    }
  });

  it('is cheap from afar, and near by costs no more than it may', () => {
    const cabin = under(named(root, 'cabin')).map((n) => n.getName());
    const others = root.listNodes().map((n) => n.getName()).filter((n) => !cabin.includes(n) && !/^(wheel|caliper|wiper)_/.test(n));
    expect(triangles(others), 'body and plain inside').toBeLessThanOrEqual(40_200);
    expect(triangles(cabin), 'cabin').toBeLessThanOrEqual(70_000);
    expect(primitives(others).length, 'draws').toBeLessThanOrEqual(14);
    expect(primitives([...cabin, 'body']).length, 'draws from the seat').toBeLessThanOrEqual(23);
    expect(file.length).toBeLessThanOrEqual(3_500_000);
  });
});
