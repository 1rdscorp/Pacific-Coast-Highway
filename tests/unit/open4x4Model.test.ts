/** The open 4x4 that comes with the game: whether it fits the physics, whether its wheels have room, and what the driver sees of its inside. */
import { NodeIO, type Node, type Primitive } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { ConvexHull } from 'three/addons/math/ConvexHull.js';
import { describe, expect, it } from 'vitest';
import { GAUGES, type Needle } from '../../src/config/gauges';
import { PHYSICS } from '../../src/config/physics';
import type { SolidPart } from '../../src/vehicles/offroad/solidParts';
import { OPEN_4X4 } from '../../src/vehicles/Open4x4';
import { readBytes } from './helpers';
import { allRound, named, Shapes, under } from './lookInside';
import { isPlaceholder, misfits, objectCalled } from './ownModel';

const CAR = PHYSICS.open4x4;
const file = readBytes(`${__dirname}/../../public/models/vehicles/open4x4.glb`);
const root = (await new NodeIO().registerExtensions(ALL_EXTENSIONS).readBinary(file)).getRoot();
/** You have put your own car there. It only has to fit the physics. */
const replaced = !isPlaceholder('open4x4');
const node = (name: string): Node => objectCalled(root, name);
const world = (part: Node) => new THREE.Matrix4().fromArray(part.getWorldMatrix());
const pointsOf = (part: Primitive, place: THREE.Matrix4): THREE.Vector3[] => {
  const at = part.getAttribute('POSITION')!;
  return Array.from({ length: at.getCount() }, (_, k) => new THREE.Vector3().fromArray(at.getElement(k, [])).applyMatrix4(place));
};
const own = (part: Node): THREE.Vector3[] => (part.getMesh()?.listPrimitives() ?? []).flatMap((p) => pointsOf(p, world(part)));
const corners = (part: Node): THREE.Vector3[] => [...own(part), ...part.listChildren().flatMap(corners)];
const boxOf = (points: THREE.Vector3[]) => new THREE.Box3().setFromPoints(points);
/** Places on the triangles of an object, no further apart than `step` metres. */
function covered(part: Node, step: number): THREE.Vector3[] {
  const found: THREE.Vector3[] = [];
  for (const p of part.getMesh()!.listPrimitives()) {
    const [points, index] = [pointsOf(p, world(part)), p.getIndices()!];
    for (let k = 0; k < index.getCount(); k += 3) {
      const [a, b, c] = [0, 1, 2].map((i) => points[index.getScalar(k + i)]!) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
      const n = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / step));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) found.push(a.clone().multiplyScalar(i / n).addScaledVector(b, j / n).addScaledVector(c, (n - i - j) / n));
    }
  }
  return found;
}
const WHEELS = [['fl', 1, 1], ['fr', -1, 1], ['rl', 1, -1], ['rr', -1, -1]] as const;

describe('the open 4x4 in public/models', () => {
  // if you have replaced the model, make these numbers under `open4x4` in config/physics.ts fit it
  it('fits the numbers in the settings', () => {
    const at = (wheel: string) => boxOf(corners(node(wheel))).getCenter(new THREE.Vector3());
    const { min, max } = boxOf(corners(node('body')));
    expect(misfits([
      ['wheelbase', (at('wheel_fl').z + at('wheel_fr').z - at('wheel_rl').z - at('wheel_rr').z) / 2, CAR.wheelbase, 0.01],
      ['track.front', at('wheel_fl').x - at('wheel_fr').x, CAR.track.front, 0.02],
      ['track.rear', at('wheel_rl').x - at('wheel_rr').x, CAR.track.rear, 0.02],
      ['size.length', max.z - min.z, CAR.size.length, 0.03],
      ['size.height', max.y, CAR.size.height, 0.03],
      ['bodyAhead', (max.z + min.z) / 2, CAR.bodyAhead, 0.03],
    ])).toEqual([]);
  });

  it('has the wheels where the physics has them', () => {
    for (const [name, side, end] of WHEELS) {
      const box = boxOf(corners(node(`wheel_${name}`)));
      const [middle, size] = [box.getCenter(new THREE.Vector3()), box.getSize(new THREE.Vector3())];
      expect(middle.x, name).toBeCloseTo((side * CAR.track.front) / 2, 1.5);
      expect(middle.y, name).toBeCloseTo(CAR.wheels.radius, 2);
      expect(middle.z, name).toBeCloseTo((end * CAR.wheelbase) / 2, 2);
      expect(size.y / 2, name).toBeCloseTo(CAR.wheels.radius, 2);
      if (!replaced) expect(Math.abs(size.x - CAR.wheels.width), name).toBeLessThan(0.02);
    }
  });

  it.skipIf(replaced)('leaves room for the wheels, however far an axle moves up and leans and the front wheels steer', () => {
    const { radius, width } = CAR.wheels;
    /** How far the left and the right wheel of an axle can stand from where they are at rest. Its stops sit between the wheels, so one goes further up while the other one hangs. */
    const stands = (end: 'front' | 'rear'): [number, number][] => {
      const [up, low, { stops }] = [CAR.suspension[end].up + CAR.suspension.rubber, CAR.suspension[end].down, CAR.beams[end]];
      const highest = (other: number) => (2 * up - (1 - stops) * other) / (1 + stops);
      const pairs: [number, number][] = [...[up, 0.08, 0, -0.1, -low - 0.04].map((other): [number, number] => [highest(other), other]), [0, 0], [-low, -low]];
      return [...pairs, ...pairs.map(([left, right]): [number, number] => [right, left])];
    };
    const near = covered(node('body'), 0.03).filter((p) => Math.abs(p.z) > 0.6 && Math.abs(p.z) < 1.9 && p.x > 0.2);
    const half = CAR.track.front / 2;
    let worst = { deep: 0, where: '' };
    for (const end of [1, -1]) {
      const places = near.filter((p) => p.z * end > 0);
      for (const [left, right] of stands(end > 0 ? 'front' : 'rear')) for (const steer of end > 0 ? [-CAR.steering.maxAngle, -0.3, 0, 0.3, CAR.steering.maxAngle] : [0]) {
        const lean = Math.atan2(left - right, 2 * half);
        const middle = new THREE.Vector3(half * Math.cos(lean), radius + (left + right) / 2 + half * Math.sin(lean), (end * CAR.wheelbase) / 2);
        const back = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, steer, lean, 'ZYX')).setPosition(middle).invert();
        for (const place of places) {
          const q = place.clone().applyMatrix4(back);
          const aside = Math.abs(q.x);
          const deep = Math.min(width / 2 - aside, radius - Math.max(0, aside - 0.12) - Math.hypot(q.y, q.z));
          if (deep > worst.deep) worst = { deep, where: `${place.toArray().map((v) => v.toFixed(2)).join(', ')} at lifts ${left.toFixed(2)}, ${right.toFixed(2)}, steering ${steer}` };
        }
      }
    }
    expect(worst.deep, worst.where).toBeLessThan(0.005);
  });

  it.skipIf(replaced)('fills the solid body: nothing sticks out of it but the mirrors and the aerial', () => {
    const hulls = (OPEN_4X4.hull as readonly SolidPart[]).map(({ points: s }) => (
      new ConvexHull().setFromPoints(Array.from({ length: s.length / 3 }, (_, k) => new THREE.Vector3(s[3 * k], s[3 * k + 1], s[3 * k + 2]!)))));
    const sticksOut = (p: THREE.Vector3): number => Math.min(...hulls.map((hull) => Math.max(...hull.faces.map((f) => f.normal.dot(p) - f.constant))));
    const mirror = (p: THREE.Vector3): boolean => Math.abs(p.x) > 0.8 && p.y > 1.04 && p.z > 0.4 && p.z < 0.76;
    const aerial = (p: THREE.Vector3): boolean => p.x < -0.66 && p.y > 1.14 && p.z > 0.63 && p.z < 0.83;
    const outside = corners(node('body')).filter((p) => !mirror(p) && !aerial(p) && p.y > CAR.groundClearance + 0.05);
    const worst = outside.reduce((far, p) => (sticksOut(p) > sticksOut(far) ? p : far));
    expect(sticksOut(worst), worst.toArray().map((v) => v.toFixed(2)).join(', ')).toBeLessThan(0.06);
  });

  it.skipIf(replaced)('shows nobody the back of a sheet, which the game does not paint: from no side does one look through the car into its hollow inside', () => {
    const shapes = new Shapes(root, (name) => name !== 'cabin_far');
    const found = new Map<string, number>();
    let rays = 0;
    for (const way of allRound(24)) {
      const eye = new THREE.Vector3(way.x * 2.9, Math.max(0.12, 0.9 + way.y * 2.2), way.z * 3.6);
      if (Math.abs(eye.x) < 1.3 && Math.abs(eye.z) < 2.6 && eye.y < 2.1) continue; // that is in the car or below it
      for (let x = -0.93; x <= 0.94; x += 0.17) for (let y = 0.15; y <= 1.8; y += 0.15) for (let z = -2; z <= 2; z += 0.5) {
        const look = new THREE.Vector3(x, y, z).sub(eye).normalize();
        const hits = shapes.through(eye, look).filter(({ material }) => material !== 'glass');
        const [hit] = hits;
        if (!hit || hit.material === 'rim') continue; // one may look through the slots of a wheel
        rays++;
        if (hits.some(({ front, far }) => front && far < hit.far + 0.002)) continue; // thin things have a sheet for each side
        const at = `${hit.object}, ${hit.material} near ${eye.clone().addScaledVector(look, hit.far).toArray().map((v) => (Math.round(v * 5) / 5).toFixed(1)).join(' ')}`;
        found.set(at, (found.get(at) ?? 0) + 1);
      }
    }
    // a few graze the edge of something round; where a sheet is the wrong way round or a wall is missing there are many in one place
    const worst = [...found].sort((a, b) => b[1] - a[1]);
    const where = worst.slice(0, 12).map(([at, n]) => `${n} ${at}`).join('; ');
    expect(worst[0]?.[1] ?? 0, where).toBeLessThan(6);
    expect(worst.reduce((sum, [, n]) => sum + n, 0) / rays, where).toBeLessThan(0.005);
  });

  it.skipIf(replaced)('has every part and lamp that the game can move and light', () => {
    for (const name of ['steering_wheel', 'cabin', 'cabin_far', 'wiper_left', 'wiper_right', 'driver', 'winch_hook',
      ...WHEELS.flatMap(([w]) => [`caliper_${w}`, `spring_${w}`, `shock_${w}`])]) expect(node(name), name).toBeDefined();
    const materials = root.listMaterials().map((m) => m.getName());
    for (const name of ['brakelight', 'taillight', 'reverselight', 'headlight', 'indicator_left', 'indicator_right', 'plate', 'glass']) expect(materials, name).toContain(name);
  });
});

const MOVING = /^(axle|spring|shock|link|arm)_/;
const box = (name: string) => boxOf(corners(named(root, name)));
describe.skipIf(replaced)('what moves below the open 4x4', () => {
  const names = root.listNodes().map((n) => n.getName()).filter((n) => MOVING.test(n));

  it('hangs on nothing and has one material, so that the game can draw all of it at once, with few corners', () => {
    const parts = names.map((name) => named(root, name));
    for (const part of parts) expect(part.getParentNode(), part.getName()).toBeNull();
    const materials = new Set(parts.flatMap((part) => part.getMesh()!.listPrimitives().map((p) => p.getMaterial()!.getName())));
    expect([...materials]).toEqual(['fittings']);
    // they are worked out anew in every frame in which a wheel has moved
    expect(parts.flatMap((part) => part.getMesh()!.listPrimitives()).reduce((sum, p) => sum + p.getAttribute('POSITION')!.getCount(), 0)).toBeLessThanOrEqual(4500);
  });

  it('reaches from the axles to the frame', () => {
    for (const end of ['front', 'rear']) {
      const axle = box(`axle_${end}`);
      expect(axle.max.x - axle.min.x, 'an axle reaches from wheel to wheel').toBeGreaterThan(1.2);
      expect(axle.getCenter(new THREE.Vector3()).y).toBeCloseTo(CAR.wheels.radius, 1);
    }
    for (const [wheel, side, end] of WHEELS) {
      const z = (end * CAR.wheelbase) / 2;
      for (const kind of ['spring', 'shock']) {
        const { min, max } = box(`${kind}_${wheel}`);
        expect(min.y, `${kind}_${wheel} stands on the axle`).toBeLessThan(CAR.wheels.radius + 0.08);
        expect(max.y, `${kind}_${wheel} ends at the frame`).toBeGreaterThan(CAR.wheels.radius + 0.3);
        expect(Math.sign(min.x)).toBe(side);
        expect(Math.abs((min.z + max.z) / 2 - z)).toBeLessThan(0.2);
      }
    }
    for (const name of names.filter((n) => n.startsWith('link_'))) { // one end is at an axle, and the other one is not
      const { min, max } = box(name);
      const far = [min.z, max.z].map((z) => Math.abs(Math.abs(z) - CAR.wheelbase / 2));
      expect(Math.min(...far), name).toBeLessThan(0.28);
      expect(Math.hypot(...max.clone().sub(min).toArray()), `${name} is an arm`).toBeGreaterThan(0.4);
    }
  });

  it('has shock absorbers of two pieces that stay in one another when the wheel goes all the way down, and do not come out at the top when it goes all the way up', () => {
    for (const [wheel, , end] of WHEELS) {
      const { up, down } = CAR.suspension[end > 0 ? 'front' : 'rear'];
      // the tube and the rod are the two longest loose pieces
      const pieces = loose(named(root, `shock_${wheel}`)).sort((a, b) => b.max.y - b.min.y - (a.max.y - a.min.y)).slice(0, 2).sort((a, b) => b.max.y - a.max.y) as [THREE.Box3, THREE.Box3];
      const [tube, rod] = pieces;
      expect(rod.max.y - tube.min.y, `${wheel}, all the way down`).toBeGreaterThan(down + 0.02);
      expect(tube.max.y - rod.max.y, `${wheel}, all the way up`).toBeGreaterThan(up + CAR.suspension.rubber - 0.02);
    }
  });
});
/** Boxes round the loose pieces that an object is made of. */
function loose(part: Node): THREE.Box3[] {
  const found: THREE.Box3[] = [];
  for (const p of part.getMesh()!.listPrimitives()) {
    const [points, index] = [pointsOf(p, world(part)), p.getIndices()!];
    const place = (k: number) => points[k]!.toArray().map((v) => Math.round(v * 1e4)).join();
    const group = new Map<string, string>(points.map((_, k) => [place(k), place(k)]));
    const top = (name: string): string => (group.get(name) === name ? name : top(group.get(name)!));
    for (let k = 0; k < index.getCount(); k += 3) for (const i of [1, 2]) group.set(top(place(index.getScalar(k + i))), top(place(index.getScalar(k))));
    const boxes = new Map<string, THREE.Box3>();
    points.forEach((q, k) => boxes.set(top(place(k)), (boxes.get(top(place(k))) ?? new THREE.Box3()).expandByPoint(q)));
    found.push(...boxes.values());
  }
  return found;
}

const EYE = new THREE.Vector3(...(CAR.views.driver as [number, number, number]));
const needles = Object.keys(GAUGES.open4x4) as Needle[];
const partsWith = (material: string) => root.listNodes().flatMap((n) => (n.getMesh()?.listPrimitives() ?? [])
  .filter((p) => p.getMaterial()!.getName() === material).map((p) => ({ part: p, points: pointsOf(p, world(n)), place: world(n) })));
const primitives = (names: string[]) => names.flatMap((n) => named(root, n).getMesh()?.listPrimitives() ?? []);
const triangles = (names: string[]) => primitives(names).reduce((sum, p) => sum + p.getIndices()!.getCount() / 3, 0);
/** What is there for somebody in the seat. */
const fromSeat = (name: string) => name !== 'cabin_far' && name !== 'driver' && !name.startsWith('needle_') && !/^(wheel|caliper)_/.test(name) && !MOVING.test(name);

/** Share of some places that the driver can see, with the steering wheel turned by so many degrees. */
function seen(places: THREE.Vector3[], degrees = 0): number {
  const wheel = named(root, 'steering_wheel');
  const straight = wheel.getRotation();
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (degrees * Math.PI) / 180);
  wheel.setRotation(new THREE.Quaternion(...straight).multiply(turn).toArray() as [number, number, number, number]);
  const shapes = new Shapes(root, fromSeat);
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
  const turn = new THREE.Matrix4().makeRotationZ(((k / 12) * GAUGES.open4x4[name]!.turns * Math.PI) / 180);
  return new THREE.Vector3(0, far, 0).applyMatrix4(world(named(root, name)).multiply(turn));
});

describe.skipIf(replaced)('the inside of the open 4x4', () => {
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

  it('has mirrors that are turned half way between the eyes and what the settings want to be seen in them', () => {
    for (const [name, side] of [['inside', 1], ['left', 1], ['right', -1]] as const) {
      const { at, out, down, shape } = CAR.views.mirrors[name];
      const { part, points, place } = partsWith(`mirror_${name}`)[0]!;
      const middle = boxOf(points).getCenter(new THREE.Vector3());
      expect(middle.distanceTo(new THREE.Vector3(...(at as [number, number, number]))), name).toBeLessThan(0.012);
      const n = new THREE.Vector3().fromArray(part.getAttribute('NORMAL')!.getElement(0, [])).transformDirection(place);
      const wanted = new THREE.Vector3(side * Math.sin(out) * Math.cos(down), -Math.sin(down), -Math.cos(out) * Math.cos(down));
      const way = middle.clone().sub(EYE).normalize();
      const thrown = way.clone().addScaledVector(n, -2 * way.dot(n)); // what comes from the eye goes there
      expect(thrown.angleTo(wanted), name).toBeLessThan(0.03);
      const across = new THREE.Vector3(0, 1, 0).cross(n).normalize();
      const size = (axis: THREE.Vector3) => Math.max(...points.map((p) => p.dot(axis))) - Math.min(...points.map((p) => p.dot(axis)));
      expect(size(across) / size(n.clone().cross(across)), `${name}: width by height`).toBeCloseTo(shape, 1);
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
      expect(degrees, name).toBeCloseTo(-GAUGES.open4x4[name]!.turns / 2, 1);
    }
  });

  it('shows the driver the dials, the display, the map and the mirrors past the steering wheel', () => {
    for (const name of ['needle_revs', 'needle_speed'] as const) expect(seen(sweep(name, 0.046)), name).toBeGreaterThan(0.8);
    for (const name of ['needle_fuel', 'needle_coolant'] as const) expect(seen(sweep(name, 0.018)), name).toBe(1);
    expect(seen(spread('display')), 'display').toBe(1);
    expect(seen(spread('screen')), 'screen').toBe(1);
    for (const name of ['inside', 'left', 'right']) expect(seen(spread(`mirror_${name}`)), name).toBe(1);
    for (const degrees of [-90, 90, 180]) expect(seen(spread('display'), degrees), `display with the wheel turned by ${degrees}`).toBeGreaterThan(0.5);
  });

  it('leaves room round the head', () => {
    const { far, object, material } = new Shapes(root, fromSeat).nearest(EYE);
    expect(far, `${object}, ${material}`).toBeGreaterThan(0.2);
  });

  it('has a tub without a hole: whoever looks down into it, from the seat or from beside the car, sees its floor and never the road', () => {
    const shapes = new Shapes(root, (name) => name === 'body' || under(named(root, 'cabin')).some((n) => n.getName() === name));
    const holes: string[] = [];
    for (const eye of [EYE, new THREE.Vector3(1.6, 2.1, -0.4), new THREE.Vector3(-1.5, 2.2, -1.6), new THREE.Vector3(0, 2.6, -3.2)]) {
      for (let x = -0.66; x <= 0.661; x += 0.06) for (let z = -1.74; z <= 0.66; z += 0.06) {
        if (eye !== EYE && Math.abs(x) > 0.48 && Math.abs(z + CAR.wheelbase / 2) < 0.54) continue; // from beside the car one sees these through the openings for the wheels
        const way = new THREE.Vector3(x, 0.48, z).sub(eye); // a place below the floor
        const far = way.length();
        if (!shapes.through(eye, way.normalize(), far).some(({ front, material }) => front && material !== 'glass')) holes.push([x, z].map((v) => v.toFixed(2)).join(' '));
      }
    }
    expect(holes).toEqual([]);
  });

  it('stays within the bodywork, the plain one for far away as well', () => {
    for (const name of ['cabin', 'cabin_far']) {
      const { min, max } = box(name);
      for (const x of [-min.x, max.x]) expect(x, name).toBeLessThan(0.78);
      expect(max.y, name).toBeLessThan(CAR.size.height);
      expect(min.y, `${name} stands on the floor`).toBeGreaterThan(0.495);
      expect(min.z, name).toBeGreaterThan(-1.75);
    }
  });

  it('is cheap from afar, and near by costs no more than it may', () => {
    const cabin = under(named(root, 'cabin')).map((n) => n.getName());
    expect(triangles(['body']), 'body with the spare wheel').toBeLessThanOrEqual(46_000);
    expect(triangles(['cabin_far']), 'plain inside').toBeLessThanOrEqual(12_000);
    expect(triangles(cabin), 'cabin').toBeLessThanOrEqual(50_000);
    expect(triangles(['wheel_fl']), 'a wheel').toBeLessThanOrEqual(8_500);
    expect(primitives(['body', 'cabin_far', 'driver']).length, 'draws from outside').toBeLessThanOrEqual(15);
    expect(primitives([...cabin, 'body']).length, 'draws from the seat').toBeLessThanOrEqual(23);
    expect(file.length).toBeLessThanOrEqual(3_500_000);
  });
});

describe.skipIf(replaced)('whoever sits at the wheel of the open 4x4', () => {
  const person = corners(named(root, 'driver'));

  it('has his eyes where the camera in the seat is, and both hands on the wheel', () => {
    const head = boxOf(person.filter((p) => p.y > EYE.y - 0.12));
    expect(head.clone().expandByScalar(0.02).containsPoint(EYE), 'the eyes are in the head').toBe(true);
    const wheel = world(named(root, 'steering_wheel')).invert();
    const rim = partsOf('steering_wheel').reduce((most, p) => Math.max(most, Math.hypot(p.x, p.y)), 0) - 0.016;
    for (const side of [1, -1]) {
      const near = person.map((p) => p.clone().applyMatrix4(wheel)).filter((p) => p.x * side > 0.05).map((p) => Math.hypot(Math.hypot(p.x, p.y) - rim, p.z));
      expect(Math.min(...near), side > 0 ? 'left hand' : 'right hand').toBeLessThan(0.03);
    }
  });

  it('does not hang on the cabin, sits in the car and has as many triangles as people in traffic', () => {
    expect(named(root, 'driver').getParentNode()).toBeNull();
    const { min, max } = boxOf(person);
    expect(min.y, 'above the floor').toBeGreaterThan(0.47);
    expect(max.y, 'below the hoop').toBeLessThan(CAR.size.height - 0.08);
    expect(max.x, 'not through the door').toBeLessThan(0.76);
    expect(triangles(['driver'])).toBeLessThanOrEqual(1800);
  });
});
/** Corners of an object in its own frame. */
function partsOf(name: string): THREE.Vector3[] {
  return named(root, name).getMesh()!.listPrimitives().flatMap((p) => pointsOf(p, new THREE.Matrix4()));
}
