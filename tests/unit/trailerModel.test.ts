import { NodeIO, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { ConvexHull } from 'three/addons/math/ConvexHull.js';
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { trailerShells } from '../../src/vehicles/truckSpec';
import { readBytes } from './helpers';
import { bodywork, findObject, isPlaceholder, misfits, objectCalled } from './ownModel';

const { trailer: VAN, truck: TRUCK } = PHYSICS;
const { size, kingpin, floor, legs } = VAN;
const { radius, width, dual } = TRUCK.wheels;
const file = readBytes(`${__dirname}/../../public/models/vehicles/trailer.glb`);
const root = (await new NodeIO().registerExtensions(ALL_EXTENSIONS).readBinary(file)).getRoot();
/** You have put your own trailer there. It only has to fit the physics. */
const replaced = !isPlaceholder('trailer');
const optional = (name: string): Node | undefined => findObject(root, name);
const node = (name: string): Node => objectCalled(root, name);

/** Every triangle of a part, where it is on the trailer: metres, y = 0 on the road, z = 0 at the kingpin. */
function own(part: Node, material?: string): THREE.Vector3[][] {
  const place = new THREE.Matrix4().fromArray(part.getWorldMatrix());
  return (part.getMesh()?.listPrimitives() ?? []).filter((p) => !material || p.getMaterial()!.getName() === material).flatMap((p) => {
    const [at, index] = [p.getAttribute('POSITION')!, p.getIndices()!];
    const points = Array.from({ length: index.getCount() }, (_, k) => new THREE.Vector3().fromArray(at.getElement(index.getScalar(k), [])).applyMatrix4(place));
    return Array.from({ length: points.length / 3 }, (_, k) => points.slice(k * 3, k * 3 + 3));
  });
}
/** With those of what hangs on it. */
const triangles = (part: Node, material?: string): THREE.Vector3[][] => [...own(part, material), ...part.listChildren().flatMap((c) => triangles(c, material))];
const corners = (name: string, material?: string) => triangles(node(name), material).flat();
const body = bodywork(root).flatMap((part) => own(part).flat());
const boxOf = (points: THREE.Vector3[]) => new THREE.Box3().setFromPoints(points);
const WHEELS = [['fl', 1, 1], ['fr', -1, 1], ['rl', 1, -1], ['rr', -1, -1]] as const;

describe('the trailer in public/models', () => {
  it('has an object for every pair of wheels', () => {
    for (const [name] of WHEELS) expect(() => node(`wheel_${name}`)).not.toThrow();
  });

  // if you have replaced the model, make these numbers under `trailer` in config/physics.ts fit it; the tires are those of the truck
  it('fits the numbers in the settings', () => {
    const at = (wheel: string) => boxOf(corners(wheel)).getCenter(new THREE.Vector3());
    const [first, second] = ['f', 'r'].map((axle) => (at(`wheel_${axle}l`).z + at(`wheel_${axle}r`).z) / 2) as [number, number];
    const tires = boxOf(corners('wheel_fl')).getSize(new THREE.Vector3());
    const { min, max } = boxOf(body);
    expect(misfits([
      ['wheelbase', (first + second) / -2, VAN.wheelbase, 0.01],
      ['tandem', first - second, VAN.tandem, 0.01],
      ['track', at('wheel_fl').x - at('wheel_fr').x, VAN.track, 0.06],
      ['wheels.radius', tires.y / 2, radius, 0.005],
      ['wheels.dual and wheels.width', Math.min(tires.x, dual + width), dual + width, 0.03], // a hub may stand out
      ['kingpin', Math.min(max.z, kingpin), kingpin, 0.02], // so may the couplings on the nose
      ['size.length', kingpin - min.z, size.length, 0.03],
      ['size.height', max.y, size.height, 0.03],
      ['size.width', max.x - min.x, size.width, 0.05],
    ])).toEqual([]);
    expect(max.z, 'the couplings on the nose').toBeLessThan(kingpin + 0.15);
  });

  it('has its pairs of wheels where the physics has them', () => {
    for (const [name, side, end] of WHEELS) {
      const box = boxOf(corners(`wheel_${name}`));
      const middle = box.getCenter(new THREE.Vector3());
      const large = box.getSize(new THREE.Vector3());
      expect(middle.x, name).toBeCloseTo((side * VAN.track) / 2, 1.2);
      expect(middle.y, name).toBeCloseTo(radius, 2);
      expect(middle.z, name).toBeCloseTo((end * VAN.tandem) / 2 - VAN.wheelbase, 2);
      expect(large.y / 2, name).toBeCloseTo(radius, 2);
      expect(large.x, name).toBeGreaterThan(dual + width - 0.03);
    }
  });

  it('lies flat on the plate of the tractor, and nothing but the kingpin reaches below that', () => {
    const over = body.filter((p) => p.z > TRUCK.wheelbase - TRUCK.fifthWheel.ahead - TRUCK.bodywork.end);
    const plate = over.filter((p) => Math.hypot(p.x, p.z) > 0.1);
    expect(Math.min(...plate.map((p) => p.y))).toBeCloseTo(floor, 2);
  });

  it.skipIf(!optional('landing_gear'))('has legs that reach as low as the settings say, up and down', () => {
    const box = boxOf(corners('landing_gear'));
    const left = boxOf(corners('landing_gear').filter((p) => p.x > 0));
    expect(misfits([
      ['legs.raised', floor - box.min.y, legs.raised, 0.005],
      ['legs.behind', (box.min.z + box.max.z) / -2, legs.behind, 0.05],
      ['legs.aside', (left.min.x + left.max.x) / 2, legs.aside, 0.05],
    ])).toEqual([]);
  });

  it.skipIf(replaced)('has legs long enough to stay in their sleeves when they are all the way down', () => {
    const near = (p: THREE.Vector3) => Math.abs(p.x - legs.aside) < 0.08 && Math.abs(p.z + legs.behind) < 0.08;
    const sleeve = Math.min(...corners('body').filter((p) => near(p) && p.y < floor).map((p) => p.y));
    const top = boxOf(corners('landing_gear')).max.y;
    expect(sleeve).toBeLessThan(0.6);
    expect(top - (legs.longest - legs.raised)).toBeGreaterThan(sleeve + 0.02);
  });

  it.skipIf(replaced)('fills the solid van: nothing sticks out of its walls but the couplings and lamps', () => {
    const s = trailerShells()[0]!;
    const hull = new ConvexHull().setFromPoints(Array.from({ length: s.length / 3 }, (_, k) => new THREE.Vector3(s[3 * k], s[3 * k + 1], s[3 * k + 2])));
    const sticksOut = (p: THREE.Vector3): number => Math.max(...hull.faces.map((f) => f.normal.dot(p) - f.constant));
    const walls = corners('body').filter((p) => p.y > floor && p.z < kingpin);
    expect(walls.reduce((far, p) => Math.max(far, sticksOut(p)), 0)).toBeLessThan(0.025);
  });

  it.skipIf(replaced)('has every lamp that the game lights, on its own side', () => {
    const lamp = (name: string) => boxOf(corners('body', name));
    const tail = kingpin - size.length;
    for (const name of ['brakelight', 'taillight', 'markerlight', 'indicator_left', 'indicator_right']) expect(lamp(name).isEmpty(), name).toBe(false);
    expect(lamp('brakelight').max.z).toBeLessThan(tail + 0.15);
    expect(lamp('indicator_left').min.x).toBeGreaterThan(0);
    expect(lamp('indicator_right').max.x).toBeLessThan(0);
    expect(lamp('markerlight').max.z, 'on the nose').toBeGreaterThan(kingpin);
    // red lamps between 15 and 72 inches above the road, and three in the middle of the header, 6 to 12 inches apart
    expect(lamp('brakelight').min.y).toBeGreaterThan(0.38);
    expect(lamp('brakelight').max.y).toBeLessThan(1.83);
    const high = corners('body', 'taillight').filter((p) => p.y > 3.9 && Math.abs(p.x) < 0.5).map((p) => p.x);
    const middle = (from: number, to: number) => {
      const lens = high.filter((x) => x > from && x < to);
      return (Math.min(...lens) + Math.max(...lens)) / 2;
    };
    expect(middle(-0.1, 0.1)).toBeCloseTo(0, 3);
    for (const x of [middle(0.1, 0.5), -middle(-0.5, -0.1)]) {
      expect(x).toBeGreaterThan(0.152);
      expect(x).toBeLessThan(0.305);
    }
  });

  it.skipIf(replaced)('wears reflecting tape along at least half of each side and right across the back', () => {
    /** Share of a stretch that is covered by the tape, given as [from, to] of every triangle. */
    const covered = (parts: [number, number][], from: number, to: number) => {
      let [sum, reached] = [0, from];
      for (const [a, b] of parts.sort((p, q) => p[0] - q[0])) {
        sum += Math.max(0, b - Math.max(a, reached));
        reached = Math.max(reached, b);
      }
      return sum / (to - from);
    };
    const tape = triangles(node('body'), 'reflector');
    const reach = (t: THREE.Vector3[], axis: 'x' | 'z'): [number, number] => [Math.min(...t.map((p) => p[axis])), Math.max(...t.map((p) => p[axis]))];
    for (const side of [1, -1]) {
      const strip = tape.filter((t) => t.every((p) => p.x * side > size.width / 2 - 0.01 && p.y > 0.375 && p.y < 1.525));
      expect(covered(strip.map((t) => reach(t, 'z')), kingpin - size.length, kingpin), `side ${side}`).toBeGreaterThan(0.485);
    }
    for (const [low, high] of [[0.38, 0.56 + 0.1], [1, 1.525]] as const) { // on the bar and on the doors
      const strip = tape.filter((t) => t.every((p) => p.y > low && p.y < high && Math.abs(p.x) < size.width / 2 - 0.01));
      expect(covered(strip.map((t) => reach(t, 'x')), -size.width / 2, size.width / 2), `behind, above ${low}`).toBeGreaterThan(0.88);
    }
  });

  it.skipIf(replaced)('says where the air lines go', () => {
    const at = node('lines_trailer').getWorldTranslation();
    expect(at[2]).toBeGreaterThan(kingpin);
    expect(at[2]).toBeLessThan(kingpin + 0.12);
    expect(at[0], 'left of the middle').toBeGreaterThan(0.3);
  });

  it.skipIf(replaced)('is cheap to load and to draw', () => {
    const drawn = root.listNodes().filter((n) => n.getMesh());
    const parts = drawn.flatMap((n) => n.getMesh()!.listPrimitives());
    expect(parts.reduce((sum, p) => sum + p.getIndices()!.getCount() / 3, 0)).toBeLessThanOrEqual(45_000);
    expect(node('body').getMesh()!.listPrimitives().length).toBeLessThanOrEqual(12);
    for (const [name] of WHEELS) expect(node(`wheel_${name}`).getMesh()!.listPrimitives().length, name).toBeLessThanOrEqual(2);
    expect(node('landing_gear').getMesh()!.listPrimitives().length).toBe(1);
    for (const n of drawn) { // one draw per material
      const names = n.getMesh()!.listPrimitives().map((p) => p.getMaterial()!.getName());
      expect(new Set(names).size, n.getName()).toBe(names.length);
    }
    expect(file.length).toBeLessThanOrEqual(2_500_000);
    for (const t of root.listTextures()) expect(Math.max(...t.getSize()!), t.getName()).toBeLessThanOrEqual(1024);
  });
});
