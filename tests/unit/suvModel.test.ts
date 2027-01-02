/** The SUV that comes with the game: whether it fits the physics, whether its wheels have the room that they need, and its inside as the driver sees it. */
import { NodeIO, type Node, type Primitive } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { ConvexHull } from 'three/addons/math/ConvexHull.js';
import { describe, expect, it } from 'vitest';
import { GAUGES, type Needle } from '../../src/config/gauges';
import { PHYSICS } from '../../src/config/physics';
import type { SolidPart } from '../../src/vehicles/offroad/solidParts';
import { SUV } from '../../src/vehicles/Suv';
import { readBytes } from './helpers';
import { allRound, named, Shapes, under } from './lookInside';
import { comingOut, holesFrom, most, picture } from './modelPictures';
import { bodywork, isPlaceholder, misfits, objectCalled } from './ownModel';

const CAR = PHYSICS.suv;
const file = readBytes(`${__dirname}/../../public/models/vehicles/suv.glb`);
const root = (await new NodeIO().registerExtensions(ALL_EXTENSIONS).readBinary(file)).getRoot();
/** You have put your own car there. It only has to fit the physics. */
const replaced = !isPlaceholder('suv');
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
/** What moves between the wheels and the frame. */
const MOVES = /^(axle|spring|shock|arm|link)_/;

describe('the SUV in public/models', () => {
  // if you have replaced the model, make these numbers under `suv` in config/physics.ts fit it
  it('fits the numbers in the settings', () => {
    const at = (wheel: string) => boxOf(corners(node(wheel))).getCenter(new THREE.Vector3());
    const { min, max } = boxOf(bodywork(root).filter((n) => !MOVES.test(n.getName())).flatMap(own));
    expect(misfits([
      ['wheelbase', (at('wheel_fl').z + at('wheel_fr').z - at('wheel_rl').z - at('wheel_rr').z) / 2, CAR.wheelbase, 0.01],
      ['track.front', at('wheel_fl').x - at('wheel_fr').x, CAR.track.front, 0.03],
      ['track.rear', at('wheel_rl').x - at('wheel_rr').x, CAR.track.rear, 0.03],
      ['size.length', max.z - min.z, CAR.size.length, 0.05],
      ['size.height', max.y, CAR.size.height, 0.05],
      ['bodyAhead', (max.z + min.z) / 2, CAR.bodyAhead, 0.05],
    ])).toEqual([]);
  });

  it('has the wheels where the physics has them', () => {
    for (const [name, side, end] of WHEELS) {
      const box = boxOf(corners(node(`wheel_${name}`)));
      const [middle, size] = [box.getCenter(new THREE.Vector3()), box.getSize(new THREE.Vector3())];
      expect(middle.x, name).toBeCloseTo((side * (end > 0 ? CAR.track.front : CAR.track.rear)) / 2, 1.5);
      expect(middle.y, name).toBeCloseTo(CAR.wheels.radius, 2);
      expect(middle.z, name).toBeCloseTo((end * CAR.wheelbase) / 2, 2);
      expect(size.y / 2, name).toBeCloseTo(CAR.wheels.radius, 2);
      if (!replaced) expect(Math.abs(size.x - CAR.wheels.width), name).toBeLessThan(0.02);
    }
  });

  it.skipIf(replaced)('has every part and lamp that the game can move and light', () => {
    for (const name of ['steering_wheel', 'caliper_fl', 'caliper_fr', 'caliper_rl', 'caliper_rr', 'cabin', 'cabin_far', 'wiper_left', 'wiper_right']) expect(node(name), name).toBeDefined();
    const materials = root.listMaterials().map((m) => m.getName());
    for (const name of ['brakelight', 'taillight', 'reverselight', 'headlight', 'indicator_left', 'indicator_right', 'plate', 'reflector']) expect(materials, name).toContain(name);
  });
});

/** The bodywork: everything outside that does not move. */
const body = () => corners(node('body'));
/** The triangles of an object, three corners each. */
function trianglesOf(part: Node): [THREE.Vector3, THREE.Vector3, THREE.Vector3][] {
  return (part.getMesh()?.listPrimitives() ?? []).flatMap((p) => {
    const [points, index] = [pointsOf(p, world(part)), p.getIndices()!];
    return Array.from({ length: index.getCount() / 3 }, (_, k) => [0, 1, 2].map((i) => points[index.getScalar(3 * k + i)]!) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]);
  });
}

describe.skipIf(replaced)('the SUV from outside', () => {
  it('fills the solid body: nothing sticks out of it but the mirrors, and what hangs over the wheels', () => {
    const parts = (SUV.hull as readonly SolidPart[]).map(({ points: s }) =>
      new ConvexHull().setFromPoints(Array.from({ length: s.length / 3 }, (_, k) => new THREE.Vector3(s[3 * k], s[3 * k + 1], s[3 * k + 2]))));
    const sticksOut = (p: THREE.Vector3): number => Math.min(...parts.map((hull) => Math.max(...hull.faces.map((f) => f.normal.dot(p) - f.constant))));
    const mirror = (p: THREE.Vector3): boolean => Math.abs(p.x) > 0.85 && p.y > 1.15 && p.z > 0.3 && p.z < 0.9;
    const arch = (p: THREE.Vector3): boolean => p.y < 1.03 && Math.abs(Math.abs(p.z) - CAR.wheelbase / 2) < 0.58;
    const worst = body().filter((p) => !mirror(p) && !arch(p) && p.y > CAR.groundClearance + 0.05).reduce((far, p) => (sticksOut(p) > sticksOut(far) ? p : far));
    expect(sticksOut(worst), worst.toArray().map((v) => v.toFixed(2)).join(', ')).toBeLessThan(0.06);
  });

  it('clears rocks as the physics says: under the belly, and ahead of and behind the wheels', () => {
    const r = CAR.wheels.radius;
    /** The steepest slope up which a wheel at z = 0 rolls before a place so far ahead and so high touches it, degrees. */
    const slopeTo = (ahead: number, high: number): number => {
      let [low, top] = [0, Math.PI / 2];
      for (let k = 0; k < 40; k++) {
        const a = (low + top) / 2;
        if ((ahead - r * Math.tan(a / 2)) * Math.tan(a) < high) low = a; else top = a;
      }
      return (low * 180) / Math.PI;
    };
    const axle = CAR.wheelbase / 2;
    const all = body();
    const lowest = (from: number, to: number) => Math.min(...all.filter((p) => p.z > from && p.z < to).map((p) => p.y));
    expect(lowest(-axle + r, axle - r)).toBeGreaterThan(CAR.groundClearance - 0.012);
    expect(Math.min(...all.filter((p) => p.z > axle + r).map((p) => slopeTo(p.z - axle, p.y))), 'approach').toBeGreaterThan(33);
    expect(Math.min(...all.filter((p) => p.z < -axle - r).map((p) => slopeTo(-axle - p.z, p.y))), 'departure').toBeGreaterThan(24.5);
  });

  it('leaves the wheels their room: all the way up and down, steered as far as they go, on an axle that leans', () => {
    const steer = CAR.steering.maxAngle;
    /** As far as the springs let a wheel go, and a little more on the way down: one end of a beam axle sinks further when the other one rises. */
    const travel = (end: 'front' | 'rear') => [-CAR.suspension[end].down - (end === 'rear' ? 0.08 : 0.02), CAR.suspension[end].up + CAR.suspension.rubber];
    const hub = new THREE.Vector3(CAR.track.front / 2, CAR.wheels.radius, 0);
    // the tire as it is when it turns: how far out it reaches at every distance from its middle
    const tire = corners(node('wheel_fl')).map((p) => p.clone().sub(new THREE.Vector3(hub.x, hub.y, CAR.wheelbase / 2)));
    const rings = Array.from({ length: 30 }, (_, k) => Math.max(0, ...tire.filter((p) => Math.abs(p.x - (k - 14.5) * 0.01) < 0.008).map((p) => Math.hypot(p.y, p.z))));
    const inTire = (p: THREE.Vector3): boolean => { const k = Math.floor(p.x / 0.01 + 15); return k >= 0 && k < 30 && Math.hypot(p.y, p.z) < rings[k]! - 0.003; };
    /** Places all over the bodywork that are near a wheel, about a centimeter apart. */
    const near = (z: number): THREE.Vector3[] => trianglesOf(node('body')).flatMap(([a, b, c]) => {
      const middle = a.clone().add(b).add(c).divideScalar(3);
      const size = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
      if (middle.x < 0.1 || Math.hypot(middle.y - hub.y, middle.z - z) > 0.68 + size) return [];
      const n = Math.max(1, Math.ceil(size / 0.012));
      return Array.from({ length: n + 1 }, (_, i) => Array.from({ length: n + 1 - i }, (__, j) => a.clone().addScaledVector(b.clone().sub(a), i / n).addScaledVector(c.clone().sub(a), j / n))).flat();
    }).filter((p) => p.x > 0.2 && Math.hypot(p.y - hub.y, p.z - z) < 0.68);
    const hits = (places: THREE.Vector3[], z: number, lift: number, turn: number, lean: number): number => {
      const back = new THREE.Matrix4().makeTranslation(hub.x, hub.y + lift, z).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, turn, lean, 'ZYX'))).invert();
      const q = new THREE.Vector3();
      return places.filter((p) => inTire(q.copy(p).applyMatrix4(back))).length;
    };
    const front = near(CAR.wheelbase / 2);
    expect(front.length).toBeGreaterThan(5000);
    const [low, high] = travel('front');
    for (const lift of [low!, low! / 2, 0, high! / 2, high!]) for (const turn of [-steer, -steer / 2, 0, steer / 2, steer]) {
      expect(hits(front, CAR.wheelbase / 2, lift, turn, 0), `front, up ${lift.toFixed(2)}, steered ${turn}`).toBe(0);
    }
    const rear = near(-CAR.wheelbase / 2);
    const [down, up] = travel('rear');
    for (const [left, right] of [[0, 0], [up!, up!], [down!, down!], [up!, down!], [down!, up!]] as const) {
      expect(hits(rear, -CAR.wheelbase / 2, left, 0, Math.atan2(left - right, CAR.track.rear)), `rear, left ${left}, right ${right}`).toBe(0);
    }
  });

  it('shows nobody the back of a sheet: the game paints fronts only, and one would see the world through it', () => {
    const shapes = new Shapes(root, (name) => !/^(cabin|cabin_still|steering_wheel)$|^needle_/.test(name));
    const places = new Map<string, number>();
    let [backs, all] = [0, 0];
    for (const way of allRound(24)) {
      const eye = new THREE.Vector3(way.x * 2.6, 0.9 + way.y * 1.9, way.z * 4.2);
      const ahead = new THREE.Vector3(0, 0.75, eye.z * 0.25).sub(eye);
      const [both, fronts] = [picture(shapes, eye, ahead, 80, 500, () => true, true), picture(shapes, eye, ahead, 80, 500, () => true)];
      both.triangle.forEach((t, pixel) => {
        if (t < 0) return;
        all++;
        const front = fronts.triangle[pixel]!;
        if (front === t || shapes.owner[t]!.material === 'glass' || (front >= 0 && fronts.ahead[pixel]! - both.ahead[pixel]! < 0.004)) return;
        backs++;
        const place = `${shapes.owner[t]!.object} near ${both.place(pixel).toArray().map((v) => v.toFixed(1)).join(', ')}`;
        places.set(place, (places.get(place) ?? 0) + 1);
      });
    }
    // a thousandth of what one sees: the edges of thin things
    expect(backs / all, [...places].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([place, n]) => `${place} (${n})`).join('; ')).toBeLessThan(0.001);
  });

  it('has the axle, springs and arms that follow the wheels, all in one material', () => {
    const moving = root.listNodes().filter((n) => MOVES.test(n.getName()));
    const names = moving.map((n) => n.getName());
    expect(names).toEqual(expect.arrayContaining(['axle_rear', ...['fl', 'fr', 'rl', 'rr'].flatMap((w) => [`spring_${w}`, `shock_${w}`]), 'arm_lower_fl', 'arm_lower_fr', 'arm_upper_fl', 'arm_upper_fr']));
    for (const n of moving) for (const p of n.getMesh()!.listPrimitives()) expect(p.getMaterial()!.getName(), n.getName()).toBe('fittings');
    expect(moving.flatMap((n) => n.getMesh()!.listPrimitives()).reduce((sum, p) => sum + p.getAttribute('POSITION')!.getCount(), 0)).toBeLessThan(4_200); // they are worked out on the processor
    for (const n of moving) expect(n.getParentNode(), `${n.getName()} hangs on nothing`).toBeNull();
  });
});

const EYE = new THREE.Vector3(...(CAR.views.driver as [number, number, number]));
const needles = Object.keys(GAUGES.suv) as Needle[];
const partsWith = (material: string) => root.listNodes().flatMap((n) => (n.getMesh()?.listPrimitives() ?? [])
  .filter((p) => p.getMaterial()!.getName() === material).map((p) => ({ part: p, points: pointsOf(p, world(n)), place: world(n) })));
const primitives = (names: string[]) => names.flatMap((n) => named(root, n).getMesh()?.listPrimitives() ?? []);
const triangles = (names: string[]) => primitives(names).reduce((sum, p) => sum + p.getIndices()!.getCount() / 3, 0);

/** What is there for somebody in the seat. */
const fromSeat = (name: string) => name !== 'cabin_far' && name !== 'driver' && !/^(wheel|caliper)_/.test(name);

/** Share of some places that the driver can see, with the steering wheel turned by so many degrees. */
function seen(places: THREE.Vector3[], degrees = 0): number {
  const wheel = named(root, 'steering_wheel');
  const straight = wheel.getRotation();
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (degrees * Math.PI) / 180);
  wheel.setRotation(new THREE.Quaternion(...straight).multiply(turn).toArray() as [number, number, number, number]);
  const shapes = new Shapes(root, (name) => fromSeat(name) && !name.startsWith('needle_'));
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
  const turn = new THREE.Matrix4().makeRotationZ(((k / 12) * GAUGES.suv[name]!.turns * Math.PI) / 180);
  return new THREE.Vector3(0, far, 0).applyMatrix4(world(named(root, name)).multiply(turn));
});

describe.skipIf(replaced)('the cabin of the SUV', () => {
  it('has the steering wheel straight ahead of the driver', () => {
    expect(named(root, 'steering_wheel').getWorldTranslation()[0]).toBeCloseTo(EYE.x, 2);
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

  it('has room for the display that the game draws: 100 by 66 mm', () => {
    const size = boxOf(partsWith('display')[0]!.points).getSize(new THREE.Vector3());
    expect(size.x).toBeCloseTo(0.100, 2);
    expect(Math.hypot(size.y, size.z)).toBeCloseTo(0.066, 2);
  });

  it('has needles that point at the beginning of their scale', () => {
    for (const name of needles) {
      const place = world(named(root, name));
      const axis = new THREE.Vector3(0, 0, 1).transformDirection(place);
      expect(axis.z, `${name} looks away from the driver`).toBeGreaterThan(0.9);
      const up = new THREE.Vector3(0, 1, 0).addScaledVector(axis, -axis.y).normalize();
      const points = new THREE.Vector3(0, 1, 0).transformDirection(place);
      const degrees = (Math.atan2(-points.x, points.dot(up)) * 180) / Math.PI;
      expect(degrees, name).toBeCloseTo(-GAUGES.suv[name]!.turns / 2, 1);
    }
  });

  it('shows the driver the dials, the display, the screen and the mirrors past the steering wheel', () => {
    for (const [name, far] of [['needle_revs', 0.046], ['needle_speed', 0.046], ['needle_fuel', 0.021], ['needle_coolant', 0.021]] as const) expect(seen(sweep(name, far)), name).toBeGreaterThan(0.95);
    expect(seen(spread('display')), 'display').toBe(1);
    expect(seen(spread('screen')), 'screen').toBeGreaterThan(0.95);
    expect(seen(spread('mirror_inside')), 'inside').toBe(1);
    expect(seen(spread('mirror_left')), 'left').toBeGreaterThan(0.95);
    expect(seen(spread('mirror_right')), 'right').toBeGreaterThan(0.85);
    for (const degrees of [-90, 90, 180]) expect(seen(sweep('needle_speed', 0.040), degrees), `speed with the wheel turned by ${degrees}`).toBeGreaterThan(0.5);
  });

  it('leaves room round the head: nothing but window glass is close to the eyes', () => {
    const { far, object, material } = new Shapes(root, (name) => name !== 'cabin_far' && name !== 'driver').nearest(EYE);
    expect(far, `${object}, ${material}`).toBeGreaterThan(0.2);
  });

  it('is closed: wherever the driver looks there is something of the cabin, or the view out through a window', () => {
    const shapes = new Shapes(root, (name) => fromSeat(name) && !MOVES.test(name));
    for (const by of [[0, 0, 0], [0.06, 0.03, 0.05], [-0.07, -0.03, -0.03]]) {
      const holes = holesFrom(shapes, EYE.clone().add(new THREE.Vector3().fromArray(by)), (name) => name !== 'body');
      expect(holes.length, most(holes)).toBeLessThanOrEqual(45); // of three million lines of sight
    }
  });

  it('stays inside: from all round both insides are only seen through the windows', () => {
    const cabin = under(named(root, 'cabin')).map((n) => n.getName());
    for (const [inside, other] of [[cabin, ['cabin_far']], [['cabin_far', 'driver'], cabin]] as const) {
      const out = comingOut(new Shapes(root, (name) => !(other as string[]).includes(name)), (name) => (inside as string[]).includes(name));
      expect(out.length, most(out)).toBeLessThanOrEqual(60); // of 24 million lines of sight
    }
  });

  it('is cheap from afar, and near by costs no more than it may', () => {
    const cabin = under(named(root, 'cabin')).map((n) => n.getName());
    const others = root.listNodes().map((n) => n.getName()).filter((n) => !cabin.includes(n) && !/^(wheel|caliper|wiper)_/.test(n));
    expect(triangles(others), 'body, axles and plain inside').toBeLessThanOrEqual(42_000);
    expect(triangles(['wheel_fl']), 'one wheel').toBeLessThanOrEqual(5_800);
    expect(triangles(cabin), 'cabin').toBeLessThanOrEqual(70_000);
    const still = others.filter((n) => !MOVES.test(n));
    expect(primitives(still).length, 'draws').toBeLessThanOrEqual(16);
    expect(primitives([...cabin, 'body']).length, 'draws from the seat').toBeLessThanOrEqual(23);
    expect(file.length).toBeLessThanOrEqual(3_500_000);
  });
});

describe.skipIf(replaced)('whoever sits at the wheel of the SUV', () => {
  const person = corners(named(root, 'driver'));

  it('has his eyes where the camera in the seat is, and both hands on the wheel', () => {
    const head = boxOf(person.filter((p) => p.y > EYE.y - 0.12));
    expect(head.clone().expandByScalar(0.02).containsPoint(EYE), 'the eyes are in the head').toBe(true);
    const wheel = world(named(root, 'steering_wheel')).invert();
    const rim = named(root, 'steering_wheel').getMesh()!.listPrimitives().flatMap((p) => pointsOf(p, new THREE.Matrix4())).reduce((most, p) => Math.max(most, Math.hypot(p.x, p.y)), 0) - 0.016;
    for (const side of [1, -1]) {
      const near = person.map((p) => p.clone().applyMatrix4(wheel)).filter((p) => p.x * side > 0.05).map((p) => Math.hypot(Math.hypot(p.x, p.y) - rim, p.z));
      expect(Math.min(...near), side > 0 ? 'left hand' : 'right hand').toBeLessThan(0.03);
    }
  });

  it('does not hang on the cabin, sits above the floor and below the lining, and is lit like the inside', () => {
    expect(named(root, 'driver').getParentNode()).toBeNull();
    const { min, max } = boxOf(person);
    expect(min.y, 'above the floor').toBeGreaterThan(0.55);
    expect(max.y, 'below the lining of the roof').toBeLessThan(1.71);
    expect(max.x, 'not through the door: furthest out is the loop of his belt').toBeLessThan(0.81);
    expect(primitives(['driver']).map((p) => p.getMaterial()!.getName())).toEqual(['interior_far']);
    expect(triangles(['driver'])).toBeLessThanOrEqual(2600);
  });
});

it.skipIf(replaced)('the plain inside of the SUV has all of its mirror: seen from in front it is no empty frame', () => {
  const glass = partsWith('mirror_inside')[0]!.points;
  const middle = boxOf(glass).getCenter(new THREE.Vector3());
  const plain = new Shapes(root, (name) => name === 'cabin_far');
  for (const [u, v] of [[0, 0], [0.07, 0], [-0.07, 0], [0, 0.015], [0, -0.015]] as const) {
    const from = new THREE.Vector3(middle.x + u, middle.y + v, 3);
    const way = new THREE.Vector3(0, 0, -1);
    expect(plain.through(from, way, 3 - middle.z + 0.02).some(({ front }) => front), `${u}, ${v}`).toBe(true);
  }
});
