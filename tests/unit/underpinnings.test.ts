/** Axles, springs, shock absorbers, arms and links between the wheels and the body: whether they stay joined to both while the wheels move. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CarModel } from '../../src/vehicles/CarModel';
import type { Wheel } from '../../src/vehicles/parts/Wheel';

const [RADIUS, HALF, AXLE] = [0.4, 0.8, 1.25];
const PAINT = new THREE.MeshStandardMaterial({ name: 'fittings' });
const V = (...at: number[]) => new THREE.Vector3(...at as [number, number, number]);

/** A rod from one place to another. */
function rod(from: THREE.Vector3, to: THREE.Vector3, radius = 0.02, sides = 8): THREE.BufferGeometry {
  const way = to.clone().sub(from);
  return new THREE.CylinderGeometry(radius, radius, way.length(), sides).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), way.clone().normalize()))
    .translate(...from.clone().add(to).divideScalar(2).toArray());
}
function coil(x: number, z: number, low: number, high: number): THREE.BufferGeometry {
  const turns = 6;
  const path = new THREE.CatmullRomCurve3(Array.from({ length: turns * 12 + 1 }, (_, k) => V(x + 0.06 * Math.cos(k / 12 * 2 * Math.PI), low + ((high - low) * k) / (turns * 12), z + 0.06 * Math.sin(k / 12 * 2 * Math.PI))));
  return new THREE.TubeGeometry(path, turns * 12, 0.008, 6);
}

interface Turn { lift?: number; steer?: number; aside?: number }
const SPEC = { weight: 0, tyreSpring: 1, envelope: {}, travel: { up: 0.125, down: 0.19, rubber: 0.05 } };
/** A model that stands on four wheels, with these parts under it, and what moves it. */
function stand(parts: Record<string, THREE.BufferGeometry[]>, { spec = SPEC as object, paint = () => PAINT as THREE.Material } = {}) {
  const model = new THREE.Group();
  for (const [id, x, z] of [['fl', HALF, AXLE], ['fr', -HALF, AXLE], ['rl', HALF, -AXLE], ['rr', -HALF, -AXLE]] as const) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(RADIUS, RADIUS, 0.2, 24).rotateZ(Math.PI / 2));
    wheel.name = `wheel_${id}`;
    wheel.position.set(x, RADIUS, z);
    model.add(wheel);
  }
  for (const [name, shapes] of Object.entries(parts)) {
    const part = new THREE.Group();
    part.name = name;
    shapes.forEach((shape) => part.add(new THREE.Mesh(shape, paint())));
    model.add(part);
  }
  const wheels = Array.from({ length: 4 }, () => ({ lift: 0, steer: 0, aside: 0, angle: 0, spin: 0, spec }) as unknown as Wheel);
  const car = new CarModel(model, wheels, 0);
  const camera = new THREE.PerspectiveCamera();
  return {
    model, car,
    /** All that is under it, as it is painted. */
    under: () => model.children.filter((o) => o.name === 'underpinnings') as THREE.Mesh[],
    /** Front left, front right, rear left, rear right. */
    lift: (...turns: Turn[]) => {
      turns.forEach((turn, k) => Object.assign(wheels[k]!, turn));
      car.remember();
      car.pose(0, 1, 0);
      car.seenFrom(camera, 'outside');
      model.updateMatrixWorld(true);
    },
  };
}
const places = (mesh: THREE.Mesh): THREE.Vector3[] => {
  const at = mesh.geometry.getAttribute('position');
  return Array.from({ length: at.count }, (_, k) => V(0, 0, 0).fromBufferAttribute(at, k));
};
const nearest = (list: readonly THREE.Vector3[], to: THREE.Vector3): number => Math.min(...list.map((p) => p.distanceTo(to)));
const hub = (model: THREE.Object3D, id: string): THREE.Vector3 => model.getObjectByName(`wheel_${id}`)!.getWorldPosition(V(0, 0, 0));
const axleOf = (model: THREE.Object3D, id: string): THREE.Vector3 => V(1, 0, 0).transformDirection(model.getObjectByName(`wheel_${id}`)!.matrixWorld);
const BEAM = { axle_front: [rod(V(-HALF, RADIUS, AXLE), V(HALF, RADIUS, AXLE), 0.04)] };

describe('a beam axle', () => {
  it('ends in the middle of both wheels however they stand, and is as long as ever', () => {
    const { model, under, lift } = stand(BEAM);
    for (const [left, right] of [[0, 0], [0.12, 0.12], [0.25, -0.28], [-0.2, 0.17]]) {
      lift({ lift: left }, { lift: right });
      const [l, r] = [hub(model, 'fl'), hub(model, 'fr')];
      expect([l.y, r.y]).toEqual([expect.closeTo(RADIUS + left!, 6), expect.closeTo(RADIUS + right!, 6)]);
      expect(l.distanceTo(r)).toBeCloseTo(2 * HALF, 6);
      for (const end of [l, r]) expect(nearest(places(under()[0]!), end), 'the middle of the lid of the rod').toBeLessThan(1e-6);
    }
  });

  it('makes its wheels lean with it, steered or not, and only its own', () => {
    const { model, lift } = stand(BEAM);
    lift({ lift: 0.2, steer: 0.5 }, { lift: -0.2, steer: 0.5 }, { lift: 0.1 }, { lift: -0.1 });
    const way = hub(model, 'fl').sub(hub(model, 'fr')).normalize();
    expect(Math.asin(way.y)).toBeCloseTo(Math.asin(0.25), 6);
    const up = V(-way.y, way.x, 0); // the pin about which they steer
    for (const id of ['fl', 'fr']) {
      const axle = axleOf(model, id);
      expect(axle.dot(up), 'square to the pin').toBeCloseTo(0, 6);
      expect(axle.dot(way), 'steered by so much').toBeCloseTo(Math.cos(0.5), 6);
      expect(axle.z, 'to the left').toBeLessThan(0);
    }
    for (const id of ['rl', 'rr']) expect(axleOf(model, id).x).toBeCloseTo(1, 9);
  });

  it('is there for the wheels when the physics says so, although the model has none', () => {
    const { model, lift } = stand({}, { spec: { ...SPEC, beam: { stops: 0.6 } } });
    lift({ lift: 0.2 }, { lift: -0.2 });
    expect(axleOf(model, 'fl').y).toBeCloseTo(0.25, 6);
  });

  it('moves aside under a body that leans, as the physics has it', () => {
    const { model, under, lift } = stand(BEAM);
    lift({ lift: 0.1, aside: 0.06 }, { lift: -0.1, aside: 0.06 });
    expect((hub(model, 'fl').x + hub(model, 'fr').x) / 2).toBeCloseTo(0.06, 6);
    expect(nearest(places(under()[0]!), hub(model, 'fl'))).toBeLessThan(1e-6);
  });
});

describe('a wheel', () => {
  it('is drawn as far up as its own stop lets it, and one for roads as far as ever', () => {
    for (const [spec, highest] of [[SPEC, 0.175], [{ ...SPEC, envelope: undefined }, 0.1]] as const) {
      const { model, lift } = stand({}, { spec });
      lift({ lift: 0.4 }, {}, { lift: 0.09 });
      expect(hub(model, 'fl').y).toBeCloseTo(RADIUS + highest, 6);
      expect(hub(model, 'rl').y).toBeCloseTo(RADIUS + 0.09, 6);
    }
  });
});

describe('what stands on a beam', () => {
  const [x, low, high] = [0.5, 0.45, 0.75];
  const spring = { ...BEAM, spring_fl: [coil(x, AXLE, low, high)] };

  it('a spring stays under its seat on the body, and its lower end goes with the beam', () => {
    const { model, under, lift } = stand(spring);
    const top = places(under()[0]!).filter((p) => p.y > high - 0.012);
    for (const [left, right] of [[0.17, 0.17], [-0.19, -0.19], [0.25, -0.2], [-0.25, 0.2]]) {
      lift({ lift: left }, { lift: right });
      const now = places(under()[0]!);
      for (const p of top) expect(nearest(now, p), `the top stays, at ${left} and ${right}`).toBeLessThan(0.015);
      // where the seat on the beam has gone
      const [l, r] = [hub(model, 'fl'), hub(model, 'fr')];
      const way = l.clone().sub(r).divideScalar(2 * HALF);
      const seat = l.clone().add(r).divideScalar(2).addScaledVector(way, x).add(V(-way.y, way.x, 0).multiplyScalar(low - RADIUS));
      expect(Math.abs(nearest(now, seat) - 0.06), 'a coil goes round its seat').toBeLessThan(0.015);
    }
  });

  it('a spring gets shorter and longer, but not thicker', () => {
    const { under, lift } = stand({ ...BEAM, spring_fl: [coil(x, AXLE, low, high)] });
    const ofSpring = () => places(under()[0]!).filter((p) => p.x > 0.4 && p.x < 0.6 && Math.abs(p.z - AXLE) > 0.045);
    const size = () => new THREE.Box3().setFromPoints(ofSpring()).getSize(V(0, 0, 0));
    lift({ lift: 0.15 }, { lift: 0.15 });
    const short = size();
    lift({ lift: -0.15 }, { lift: -0.15 });
    const long = size();
    expect(long.y / short.y).toBeCloseTo((0.316 + 0.15) / (0.316 - 0.15), 1);
    expect(Math.abs(long.z - short.z)).toBeLessThan(0.002);
  });

  it('the rod of a shock absorber slides out of its tube, and neither gets longer', () => {
    const [foot, head] = [V(0.56, 0.4, 1.1), V(0.47, 0.9, 1.05)];
    const at = (share: number) => foot.clone().lerp(head, share);
    const { under, lift } = stand({ ...BEAM, shock_fl: [rod(at(0), at(0.6), 0.03, 12), rod(at(0.35), at(1), 0.012, 8)] });
    const ends = (radius: number) => { // of the tube or the rod, by how thick it is: the middles of the two lids
      const all = places(under()[0]!).filter((p) => p.z < AXLE - 0.05);
      const list = radius > 0.02 ? all.slice(0, all.length * 12 / 20) : all.slice(all.length * 12 / 20);
      const [down, up] = [Math.min(...list.map(({ y }) => y)), Math.max(...list.map(({ y }) => y))];
      return [down, up].map((y) => list.filter((p) => Math.abs(p.y - y) < 2.2 * radius).reduce((sum, p, _, l) => sum.addScaledVector(p, 1 / l.length), V(0, 0, 0))) as [THREE.Vector3, THREE.Vector3];
    };
    const long = ([a, b]: [THREE.Vector3, THREE.Vector3]) => a.distanceTo(b);
    const [tube, piston] = [long(ends(0.03)), long(ends(0.012))];
    const together = () => ends(0.012)[1].distanceTo(ends(0.03)[0]);
    const before = together();
    lift({ lift: -0.2 }, { lift: -0.2 });
    expect([long(ends(0.03)), long(ends(0.012))]).toEqual([expect.closeTo(tube, 2), expect.closeTo(piston, 2)]);
    expect(ends(0.012)[1].distanceTo(head), 'it hangs where it hung').toBeLessThan(0.01);
    const way = ([a, b]: [THREE.Vector3, THREE.Vector3]) => b.clone().sub(a).normalize();
    expect(way(ends(0.03)).angleTo(way(ends(0.012))), 'the two are in one line').toBeLessThan(0.01);
    expect(together() - before).toBeGreaterThan(0.15);
  });

  it('a link stays with the body at one end and goes with the nearer beam at the other', () => {
    const [body, beam] = [V(0.43, 0.46, 0.3), V(0.5, 0.38, 1.2)];
    for (const shape of [rod(body, beam), rod(beam, body)]) {
      const { under, lift } = stand({ ...BEAM, axle_rear: [rod(V(-HALF, RADIUS, -AXLE), V(HALF, RADIUS, -AXLE))], link_lower_left: [shape] });
      lift({ lift: 0.15 }, { lift: 0.15 }, { lift: -0.2 }, { lift: -0.2 });
      const now = places(under()[0]!);
      expect(nearest(now, body)).toBeLessThan(0.025);
      expect(nearest(now, beam.clone().add(V(0, 0.15, 0)))).toBeLessThan(0.025);
    }
  });
});

describe('what hangs on a wheel without a beam', () => {
  /** A wishbone: two bushings on the body, one joint at the wheel. */
  const wishbone = (y: number) => [rod(V(0.36, y, AXLE + 0.2), V(0.7, y, AXLE)), rod(V(0.36, y, AXLE - 0.2), V(0.7, y, AXLE))];
  const parts = { arm_lower_fl: wishbone(0.34), arm_upper_fl: wishbone(0.62), spring_fl: [coil(0.53, AXLE, 0.36, 0.7)] };

  it('an arm stays on the body and follows its wheel', () => {
    const { under, lift } = stand(parts);
    for (const up of [0.12, -0.15]) {
      lift({ lift: up });
      const now = places(under()[0]!);
      for (const y of [0.34, 0.62]) {
        for (const z of [0.2, -0.2]) expect(nearest(now, V(0.36, y, AXLE + z))).toBeLessThan(0.03);
        expect(nearest(now, V(0.7, y + up, AXLE))).toBeLessThan(0.03);
      }
    }
  });

  it('a spring stands on the lower arm, so its foot goes up by less than the wheel', () => {
    const { under, lift } = stand({ arm_lower_fl: wishbone(0.34), spring_fl: [coil(0.53, AXLE, 0.36, 0.7)] });
    const foot = () => Math.min(...places(under()[0]!).filter((p) => Math.abs(p.z - AXLE) > 0.045 && Math.abs(p.z - AXLE) < 0.07 && p.x > 0.5 && p.x < 0.56).map(({ y }) => y));
    const before = foot();
    lift({ lift: 0.12 });
    expect(foot() - before).toBeCloseTo(0.12 * (0.53 - 0.34) / (0.72 - 0.34), 1);
    const alone = stand({ spring_fl: [coil(0.53, AXLE, 0.36, 0.7)] });
    alone.lift({ lift: 0.12 });
    expect(Math.min(...places(alone.under()[0]!).map(({ y }) => y)), 'without an arm it goes with the wheel').toBeCloseTo(0.352 + 0.12, 2);
  });
});

describe('all of them together', () => {
  const parts = {
    ...BEAM, axle_rear: [rod(V(-HALF, RADIUS, -AXLE), V(HALF, RADIUS, -AXLE))],
    spring_fl: [coil(0.5, AXLE, 0.45, 0.75)], spring_fr: [coil(-0.5, AXLE, 0.45, 0.75)], shock_rl: [rod(V(0.5, 0.4, -1.1), V(0.45, 0.8, -1.05))],
  };

  it('are one mesh if they share a material, and one for each material otherwise. Nothing is left of the objects', () => {
    const { model, under } = stand(parts);
    expect(under()).toHaveLength(1);
    for (const name of Object.keys(parts)) expect(model.getObjectByName(name)).toBeUndefined();
    const more = [PAINT, new THREE.MeshStandardMaterial({ name: 'metal' })];
    expect(stand(parts, { paint: () => more.reverse()[0]! }).under()).toHaveLength(2);
    expect(stand({}).under()).toHaveLength(0);
  });

  it('are only what is under the vehicle, and not what is in the cabin under such a name', () => {
    const model = new THREE.Group();
    const cabin = new THREE.Group();
    cabin.name = 'cabin';
    const chain = new THREE.Mesh(rod(V(0, 1, 0), V(0, 1, 0.1)), PAINT);
    chain.name = 'link_of_a_chain';
    model.add(cabin.add(chain));
    new CarModel(model, [], 0);
    expect(chain.parent).toBe(cabin);
  });

  it('stand as they were made while the vehicle stands level', () => {
    const { under, lift } = stand(parts);
    const made = Object.values(parts).flat().flatMap((shape) => places(new THREE.Mesh(shape)));
    lift({}, {}, {}, {});
    const now = places(under()[0]!);
    for (const p of made.filter((_, k) => k % 7 === 0)) expect(nearest(now, p)).toBeLessThan(1e-5);
  });

  it('are worked out anew only when a wheel has moved and somebody can see them', () => {
    const { car, under, lift } = stand(parts);
    lift({ lift: 0.05 });
    const at = under()[0]!.geometry.getAttribute('position') as THREE.BufferAttribute;
    const { version } = at;
    lift({ lift: 0.0501 }, { steer: 0.3 });
    expect(at.version).toBe(version);
    car.seenFrom(new THREE.PerspectiveCamera(), 'seat');
    expect(under()[0]!.visible).toBe(false);
    lift({ lift: 0.06 });
    expect(at.version).toBeGreaterThan(version);
    expect(under()[0]!.visible).toBe(true);
  });

  it('stay within the ball around them that says whether they are in the picture', () => {
    const { under, lift } = stand(parts);
    for (const [left, right] of [[0.3, -0.3], [-0.3, 0.3], [0.17, 0.17]]) {
      lift({ lift: left }, { lift: right }, { lift: right }, { lift: left });
      const { boundingSphere } = under()[0]!.geometry;
      for (const p of places(under()[0]!)) expect(boundingSphere!.containsPoint(p)).toBe(true);
    }
  });

  it('give the graphics card its memory back when the vehicle goes', () => {
    const { car, under } = stand(parts);
    let gone = 0;
    under()[0]!.geometry.addEventListener('dispose', () => { gone++; });
    car.dispose();
    expect(gone).toBe(1);
  });

  it('a mirrored copy is not turned inside out', () => {
    const model = new THREE.Group();
    for (const side of [1, -1]) {
      const arm = new THREE.Mesh(rod(V(0.36, 0.34, AXLE), V(0.7, 0.34, AXLE)), PAINT);
      arm.name = `arm_${side > 0 ? 'fl' : 'fr'}`;
      arm.scale.x = side;
      model.add(arm);
    }
    new CarModel(model, [], 0);
    const { geometry } = model.getObjectByName('underpinnings') as THREE.Mesh;
    const [at, normal, index] = [geometry.getAttribute('position'), geometry.getAttribute('normal'), geometry.getIndex()!];
    for (let k = 0; k < index.count; k += 3) {
      const [a, b, c] = [0, 1, 2].map((i) => V(0, 0, 0).fromBufferAttribute(at, index.getX(k + i)));
      const way = b!.sub(a!).cross(c!.sub(a!));
      if (way.length() > 1e-9) expect(way.dot(V(0, 0, 0).fromBufferAttribute(normal, index.getX(k)))).toBeGreaterThan(0);
    }
  });
});
