/** Plants make room for the vehicle of the player: nothing grows through its bodywork, and no leaves hang inside its cabin. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { random } from '../../src/core/math';
import { sharedNumbers } from '../../src/render/sharedNumbers';
import { trailerParts, tractorParts } from '../../src/vehicles/truckShape';
import type { VehicleBody } from '../../src/vehicles/Vehicle';
import { GIVE_WAY_GLSL, makeRoom } from '../../src/world/plants/giveWay';
import { plantLevels, type PlantPart } from '../../src/world/plants/PlantModel';
import { NAMES, SPECIES, type SpeciesName } from '../../src/world/plants/species';
import { isPlaceholder } from './ownModel';
import { functionsOf, type Value } from './runShader';

const MODELS = resolve(import.meta.dirname, '../../public/models');
const { sedan: CAR, truck: TRUCK, trailer: VAN } = PHYSICS;
const V = THREE.Vector3;

type Body = Pick<VehicleBody, 'object' | 'middle' | 'width' | 'height' | 'length' | 'restHeight' | 'parts'>;
/** One part of a vehicle on level ground: its bodywork from one height to another, and its middle so far ahead of its centre of mass, metres. */
function part({ width, length }: { width: number; length: number }, [under, roof]: [number, number], ahead: number, restHeight: number, parts?: VehicleBody['parts']): Body {
  const object = new THREE.Object3D();
  object.position.y = restHeight;
  return { object, width, length, height: roof - under, middle: new V(0, (under + roof) / 2 - restHeight, ahead), restHeight, parts };
}
const car = (): Body[] => [part(CAR.size, [CAR.groundClearance, CAR.size.height], 0.2, CAR.centerOfMassHeight)];
function truck(): Body[] {
  const tractor = part(TRUCK.size, [TRUCK.bodywork.clearance, TRUCK.size.height], 0, TRUCK.centerOfMassHeight, tractorParts());
  const trailer = part(VAN.size, [VAN.floor, VAN.size.height], 0, VAN.loads.full.centerOfMassHeight, trailerParts('full'));
  trailer.object.position.z = -11;
  return [tractor, trailer];
}

type GiveWay = (corner: THREE.Vector3, foot: THREE.Vector3, twig: number, plant: number[]) => THREE.Vector3;
/** The function of the shader, after makeRoom() has been told where the vehicle is. */
function shader(bodies: Body[]): GiveWay {
  makeRoom(bodies as unknown as VehicleBody[]);
  const { vehicleOutline: numbers } = sharedNumbers;
  const rows: Value = Array.from({ length: numbers.length / 4 }, (_, k) => [...numbers.subarray(4 * k, 4 * k + 4)]);
  const { giveWay } = functionsOf(GIVE_WAY_GLSL, { vehicleOutline: rows, mat4: (...columns) => columns });
  return (corner, foot, twig, plant) => new V().fromArray(giveWay!(corner.toArray(), foot.toArray(), twig, plant) as number[]);
}

/** How deep inside the bodywork a place is, more than `floor` metres above the ground: metres to the nearest side. Less than 0 is outside. */
const depth = (bodies: Body[], place: THREE.Vector3, floor: number): number => Math.max(...bodies.map(({ object, middle, width, height, length, restHeight }) => {
  const at = place.clone().sub(object.position).applyQuaternion(object.quaternion.clone().invert());
  return -Math.max(Math.abs(at.x - middle.x) - width / 2, Math.abs(at.z - middle.z) - length / 2, at.y - middle.y - height / 2, floor - restHeight - at.y);
}));

afterAll(() => makeRoom([]));

describe('a vehicle among plants', () => {
  /** What the models are made of, close up and at middle distance. */
  const shapes = new Map<SpeciesName, PlantPart[][]>();
  beforeAll(async () => {
    const list = JSON.parse(readFileSync(resolve(MODELS, 'models.json'), 'utf8')).models as Record<string, { file: string }>;
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
    for (const name of NAMES.filter((n) => isPlaceholder(SPECIES[n].model))) {
      const model = new THREE.Group();
      for (const node of (await io.read(resolve(MODELS, list[SPECIES[name].model]!.file))).getRoot().listNodes()) {
        const level = Object.assign(new THREE.Group(), { name: node.getName() });
        for (const p of node.getMesh()?.listPrimitives() ?? []) {
          const shape = new THREE.BufferGeometry().setIndex([...p.getIndices()!.getArray()!]);
          const places = p.getAttribute('POSITION')!;
          shape.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: places.getCount() }, (_, k) => places.getElement(k, [])).flat(), 3));
          level.add(new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ name: p.getMaterial()!.getName() })));
        }
        model.add(level);
      }
      shapes.set(name, plantLevels(model).slice(0, 2));
    }
  });

  /**
   * Share of a plant that is seen inside the bodywork, with and without giving way: it is looked at in `LOOKS` places on every triangle. Trunks are solid, and no concern of this. `pictures` looks at nothing
   * but the pictures of the whole plant that cross in its middle.
   */
  function inside(name: SpeciesName, bodies: Body[], rnd: () => number, give: GiveWay, pictures = false): { before: number; now: number } {
    const { layer, radius, height, rows } = SPECIES[name];
    const tree = Number(layer === 'trees');
    const size = 0.6 + (pictures && !tree ? 0.95 : 0.5) * rnd(); // bushes on Low, where there are fewer of them, are larger
    const wide = radius * size;
    // as PlantMaterial.ts has it: a picture of the whole plant gives way all of it at once, and the trunk of a tree does not
    const plant = (whole: number) => [wide, whole ? 2 * wide : layer === 'scrub' && !rows ? 0 : Math.min(1, wide), tree * height * size];
    const gives = (part: THREE.BufferAttribute, k: number) => Math.max(part.getZ(k), part.getW(k)) >= tree;
    const { object, middle, width, length } = bodies[Math.floor(rnd() * bodies.length)]!;
    const side = rnd() < 0.5 ? -1 : 1;
    // low plants stand under it or right beside it, and trees beside it, some of them further down a slope
    const foot = new V(side * (tree ? width / 2 + 1 + radius * rnd() : rnd() * (width / 2 + wide)), tree * -9 * rnd() ** 2, object.position.z + middle.z + (rnd() - 0.5) * (length + 2 * wide));
    const turn = rnd() * 2 * Math.PI;
    const levels = shapes.get(name)!;
    let [all, before, now] = [0, 0, 0];
    for (const { geometry: { attributes: { position, aPart }, index } } of levels[pictures ? 1 : Math.floor(rnd() * levels.length)]!) {
      const was = Array.from({ length: position!.count }, (_, k) => new V().fromBufferAttribute(position!, k).multiplyScalar(size).applyAxisAngle(new V(0, 1, 0), turn).add(foot));
      const part = aPart as THREE.BufferAttribute;
      const is = was.map((p, k) => (gives(part, k) ? give(p, foot, part.getX(k), plant(part.getW(k))) : p));
      for (let t = 0; t < index!.count; t += 3) {
        const [a, b, c] = [index!.getX(t), index!.getX(t + 1), index!.getX(t + 2)];
        if (!gives(part, a) || (pictures && !part.getW(a))) continue;
        for (let look = 0; look < LOOKS * (pictures ? 20 : 1); look++) {
          let [u, v] = [where(), where()];
          if (u + v > 1) [u, v] = [1 - u, 1 - v];
          const at = (list: THREE.Vector3[]) => list[a]!.clone().multiplyScalar(1 - u - v).addScaledVector(list[b]!, u).addScaledVector(list[c]!, v);
          all++;
          before += Number(depth(bodies, at(was), FLOOR) > DOOR);
          now += Number(depth(bodies, at(is), FLOOR) > DOOR);
        }
      }
    }
    return { before: before / all, now: now / all };
  }
  /** The places on a triangle have dice of their own: so the same plants stand in the same places whatever they are made of. */
  const where = random(17);
  /** What is lower than this is on the floor of the cabin or below, and what is no deeper than this is in a door, metres. */
  const [FLOOR, DOOR, LOOKS] = [0.5, 0.12, 5];

  it('has next to nothing of them inside its bodywork, wherever they stand', () => {
    const rnd = random(3);
    let [before, now] = [0, 0];
    for (const bodies of [car(), truck()]) {
      const give = shader(bodies);
      for (const name of shapes.keys()) {
        let [most, sum] = [0, 0];
        for (let n = 0; n < 16; n++) {
          const share = inside(name, bodies, rnd, give);
          before += share.before;
          sum += share.now;
          most = Math.max(most, share.now);
        }
        now += sum;
        expect(sum / 16, `${name}, usually`).toBeLessThan(0.002);
        expect(most, `${name}, at worst`).toBeLessThan(0.02);
      }
    }
    expect(before, 'they would be').toBeGreaterThan(100 * now);
    expect(before / (32 * shapes.size)).toBeGreaterThan(0.02);
  });

  it('nor of the pictures of a whole plant, which are most of what one sees of it on Low', () => {
    const rnd = random(11);
    for (const bodies of [car(), truck()]) {
      const give = shader(bodies);
      for (const name of ['coffeeberry', 'coyoteBrush', 'sagebrush', 'lupine', 'cypress', 'pine', 'alder'] as const) {
        const all = Array.from({ length: 250 }, () => inside(name, bodies, rnd, give, true));
        const [before, now] = [all.reduce((sum, one) => sum + one.before, 0), all.reduce((sum, one) => sum + one.now, 0)];
        expect(before, `${name}, if it stayed as it is`).toBeGreaterThan(0.2);
        expect(now, name).toBeLessThan(0.1 * before);
      }
    }
  });

  it('also when it leans, or lies on its side or on its roof', () => {
    const bodies = car();
    const { object, middle, width, height } = bodies[0]!;
    const rnd = random(8);
    for (const [roll, down] of [[-0.3, -CAR.centerOfMassHeight], [1.4, -width / 2], [-1.7, -width / 2], [3.1, -middle.y - height / 2]] as const) {
      object.position.set(300, 40, -200);
      object.rotation.set(0.2, 1, roll, 'YXZ');
      const give = shader(bodies);
      let was = 0;
      for (let n = 0; n < 200; n++) {
        const foot = object.position.clone().add(new V((rnd() - 0.5) * 2, down, (rnd() - 0.5) * 3));
        const corner = foot.clone().add(new V(0.2 * rnd(), 0.4 + rnd(), 0.2 * rnd()));
        was += Number(depth(bodies, corner, 0.3) > 0);
        expect(depth(bodies, give(corner, foot, rnd(), [1, 0, 0]), 0.3), `rolled by ${roll}`).toBeLessThan(1e-6);
      }
      expect(was).toBeGreaterThan(50);
    }
  });

  it('leaves the others as they are: those a little away, the bushes on a bank above it, and trees that it does not touch', () => {
    const [low, tall, tree] = [[0.98, 0, 0], [1.1, 1, 0], [4, 1, 9]];
    for (const bodies of [car(), truck()]) {
      const give = shader(bodies);
      const side = bodies[0]!.width / 2;
      const roof = bodies[0]!.restHeight + bodies[0]!.middle.y + bodies[0]!.height / 2;
      const same = (foot: THREE.Vector3, corner: THREE.Vector3, plant: number[]) => expect(give(corner, foot, 0, plant).distanceTo(corner)).toBeLessThan(1e-9);
      // no plant reaches closer than this to a vehicle in its lane
      same(new V(side + 1.5, 0, 0), new V(side + 0.5, 1.2, 0), low);
      same(new V(side + 1.7, 0, 0), new V(side + 0.6, 1.2, 0), tall);
      same(new V(side + 4.6, 0, 0), new V(side + 0.5, 1, 0), tree);
      same(new V(side + 0.3, roof + 0.5, 0), new V(side - 0.3, roof + 1.2, 0), low);
      same(new V(side + 40, 0, 0), new V(side + 39, 1, 0), low);
      // the same bush, but close by, and the tree with the vehicle under it
      expect(give(new V(side + 0.1, 1.2, 0), new V(side + 0.6, 0, 0), 0, low).y).toBeLessThan(0.4);
      expect(give(new V(side + 0.2, 1, 0), new V(side + 3, 0, 0), 0, tree).y).toBeGreaterThan(roof - 0.01);
    }
  });

  it('is nobody without a vehicle', () => {
    const give = shader([]);
    for (const plant of [[0.98, 0, 0], [4, 1, 9]]) expect(give(new V(0, 1, 0), new V(0, 0, 0), 0, plant).toArray()).toEqual([0, 1, 0]);
  });
});
