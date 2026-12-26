/** A car made in the usual ways of Blender, with everything that is easily overlooked there: tests/blender/car.py tells what. It has to work all the same. */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { isGlass } from '../../src/assets/fromBlender';
import { ModelLibrary } from '../../src/assets/ModelLibrary';
import { GAUGES, type Needle } from '../../src/config/gauges';
import { GRAPHICS } from '../../src/config/graphics';
import { PHYSICS } from '../../src/config/physics';
import { FloatingOrigin } from '../../src/core/origin';
import type { Ground } from '../../src/map/Ground';
import { COLLIDES, PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { Mirrors } from '../../src/render/Mirrors';
import { isInside } from '../../src/vehicles/cabinLight';
import { prepareModel } from '../../src/vehicles/prepareModel';
import { createSedan, type Sedan } from '../../src/vehicles/Sedan';
import { readBytes } from './helpers';

vi.mock('../../src/config/physics', async (original) => (await import('./deliveredCar')).withDeliveredCar(original));

/** The dashboard leans by this, and the steering wheel by that, radians. */
const [LEAN, COLUMN] = [(15 * Math.PI) / 180, (21 * Math.PI) / 180];
const EYES = new THREE.Vector3(...(PHYSICS.sedan.views.driver as [number, number, number]));

type Part = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
let car: Sedan;
let model: THREE.Object3D;
const said: string[] = [];
beforeAll(async () => {
  vi.stubGlobal('self', globalThis); // the loader looks for a browser, and for somebody who can read pictures
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1 }));
  const files: Record<string, Uint8Array> = { 'sedan.glb': readBytes(`${__dirname}/../blender/car.glb`), 'models.json': readBytes(`${__dirname}/../../public/models/models.json`) };
  vi.stubGlobal('fetch', async (url: string) => new Response(files[url.split('/').pop()!] as Uint8Array<ArrayBuffer>));
  vi.spyOn(console, 'warn').mockImplementation((text: string) => said.push(text));
  const physics = await PhysicsWorld.create(new FloatingOrigin());
  physics.world.createCollider(RAPIER.ColliderDesc.cuboid(500, 1, 500).setTranslation(0, -1, 0).setDensity(0).setCollisionGroups(COLLIDES.ground),
    physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed()));
  const flat = { height: 0, nx: 0, ny: 1, nz: 0, surface: 'asphalt', onRoad: true, bridge: false, s: null, d: null };
  car = await createSedan(physics, {
    scene: new THREE.Scene(), origin: new FloatingOrigin(), ground: { sample: () => flat } as unknown as Ground,
    models: new ModelLibrary('/models/', (message) => said.push(message), prepareModel),
  });
  model = car.object.children[0]!;
  model.updateMatrixWorld(true);
});
afterAll(() => vi.unstubAllGlobals());

const parts = (): Part[] => {
  const list: Part[] = [];
  model.traverse((o) => { if (o instanceof THREE.Mesh) list.push(o as Part); });
  return list;
};
const named = (name: string): Part => parts().find((part) => part.userData.name === name)!;
/**
 * The triangles of a part in the frame of the model: one of its corners, the way that its front faces, which is the side that three.js paints, and the way that the
 * light takes it to face.
 */
function triangles(part: THREE.Mesh<THREE.BufferGeometry>) {
  const into = model.matrixWorld.clone().invert().multiply(part.matrixWorld);
  const { position, normal } = part.geometry.attributes as Record<'position' | 'normal', THREE.BufferAttribute>;
  const index = part.geometry.getIndex()!;
  return Array.from({ length: index.count / 3 }, (_, k) => {
    const [a, b, c] = [0, 1, 2].map((i) => new THREE.Vector3().fromBufferAttribute(position, index.getX(3 * k + i)).applyMatrix4(into)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    const light = normal && new THREE.Vector3().fromBufferAttribute(normal, index.getX(3 * k)).applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(into));
    return { place: a, front: b.clone().sub(a).cross(c.clone().sub(a)).normalize().multiplyScalar(Math.sign(into.determinant())), light };
  });
}
/** Square to a panel that leans back by an angle, and away from the driver. */
const away = (lean: number) => new THREE.Vector3(0, -Math.sin(lean), Math.cos(lean));

describe('a car from Blender', () => {
  it('is taken without a complaint', () => {
    // only the console has what is optional
    expect(said).toEqual([expect.stringMatching(/^Model vehicles\/sedan\.glb has no object called cabin_far or caliper_fl or caliper_fr or caliper_rl or caliper_rr /)]);
  });

  it('has a steering wheel that turns in the plane of its rim, although nothing was applied', () => {
    const wheel = model.getObjectByName('steering_wheel')!;
    const rim = () => {
      model.updateMatrixWorld(true);
      return Array.from({ length: 36 }, (_, k) => (k * Math.PI) / 18).map((a) => model.worldToLocal(wheel.localToWorld(new THREE.Vector3(0.17 * Math.cos(a), 0, 0.17 * Math.sin(a)))));
    };
    const { looks } = car as unknown as { looks: { pose(behind: number, tick: number, turn: number): void } };
    const before = rim();
    looks.pose(0, 1, Math.PI / 2);
    const after = rim();
    const middle = new THREE.Vector3(0.37, 0.922, 0.385);
    for (const p of [...before, ...after]) {
      expect(p.distanceTo(middle)).toBeCloseTo(0.17, 4);
      expect(p.clone().sub(middle).dot(away(COLUMN))).toBeCloseTo(0, 4);
    }
    // a quarter to the right: what was at the top is now on the driver's right, at -x
    const top = before.reduce((most, p, k) => (p.y > before[most]!.y ? k : most), 0);
    expect(after[top]!.x).toBeCloseTo(0.37 - 0.17, 2);
    looks.pose(0, 1, 0);
  });

  it('has needles that point where they should, with their rotation applied and without', () => {
    const readings = { needle_speed: 70, needle_revs: 3000, needle_fuel: 0.5, needle_coolant: 220 };
    car.cockpit!.update(1000, readings.needle_speed, { ...car.dash, rpm: readings.needle_revs, fuel: readings.needle_fuel, coolant: readings.needle_coolant });
    model.updateMatrixWorld(true);
    for (const [name, reading] of Object.entries(readings) as [Needle, number][]) {
      const { from, to, turns } = GAUGES.car[name]!;
      const needle = model.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry>;
      const pin = model.worldToLocal(needle.getWorldPosition(new THREE.Vector3()));
      const at = needle.geometry.getAttribute('position');
      const corners = Array.from({ length: at.count }, (_, k) => model.worldToLocal(needle.localToWorld(new THREE.Vector3().fromBufferAttribute(at, k))).sub(pin));
      for (const p of corners) expect(p.dot(away(LEAN)), `${name} lies on its dial`).toBeCloseTo(0, 4);
      const far = Math.max(...corners.map((p) => p.length()));
      const tip = corners.filter((p) => p.length() > 0.6 * far).reduce((sum, p) => sum.add(p), new THREE.Vector3());
      const degrees = (Math.atan2(-tip.x, tip.y / Math.cos(LEAN)) * 180) / Math.PI; // clockwise from straight up, for the driver
      expect(degrees, name).toBeCloseTo(((reading - from) / (to - from) - 0.5) * turns, 0);
    }
  });

  it('has a display and a map that the driver can see, one of them named by its object, the other one a thin box', () => {
    const { display, map } = car.cockpit as unknown as Record<'display' | 'map', { piece: { width: number; height: number; meshes: Part[] } }>;
    for (const [{ piece }, size] of [[display, [0.09, 0.062]], [map, [0.236, 0.135]]] as const) {
      expect([piece.width, piece.height]).toEqual(size.map((v) => expect.closeTo(v, 4)));
      const large = triangles(piece.meshes[0]!).filter(({ front }) => Math.abs(front.dot(away(LEAN))) > 0.99);
      expect(large.length).toBeGreaterThan(1);
      for (const { place, front } of large) expect(front.dot(EYES.clone().sub(place))).toBeGreaterThan(0);
    }
  });

  it('has dials and needles with a light of their own, also those that Blender has called gauge.001', () => {
    const gauges = parts().filter((part) => /^(Dial|needle_)/.test(part.userData.name as string));
    expect(gauges.length).toBe(8);
    for (const { material } of gauges) expect(material).toBeInstanceOf(THREE.MeshBasicMaterial);
  });

  it('has three mirrors, each on its side, although all have the same material and two of them are one mesh', () => {
    const mirrors = new Mirrors(GRAPHICS.low);
    mirrors.carry(car);
    const list = (mirrors as unknown as { mirrors: { name: string; at: THREE.Vector3; glasses: unknown[] }[] }).mirrors;
    expect(list.map(({ name, glasses }) => `${name} ${glasses.length}`)).toEqual(['inside 1', 'left 1', 'right 1']);
    expect(list.map(({ at }) => at.x)).toEqual([0, 0.97, -0.97].map((x) => expect.closeTo(x, 3)));
    for (const glass of parts().filter((part) => part.material.name.startsWith('mirror_'))) {
      for (const { front } of triangles(glass)) expect(front.z, `${glass.material.name} looks back`).toBeLessThan(-0.9);
    }
  });

  it('has windows that the driver looks out of, and that are there for those outside', () => {
    const panes = parts().filter((part) => isGlass(part.material));
    expect(panes.map((pane) => pane.userData.name)).toEqual(['Rear window', 'Side window', 'Windshield']);
    for (const pane of panes) {
      expect(pane.material.side).toBe(THREE.FrontSide);
      expect((pane.material as THREE.MeshPhysicalMaterial).transmission).toBe(0);
      expect(pane.material.opacity).toBeCloseTo(0.25, 5);
      for (const { place, front, light } of triangles(pane)) {
        expect(front.dot(place.clone().sub(EYES)), 'its front is outside').toBeGreaterThan(0);
        expect(light.dot(front), 'and so is the light on it').toBeCloseTo(1, 4);
      }
    }
  });

  it('has paint and a sticker that are no windows, although Blender calls them see-through', () => {
    for (const name of ['Hood', 'Number']) {
      const { material, castShadow } = named(name);
      expect(material, name).toMatchObject({ transparent: true, depthWrite: true, side: THREE.DoubleSide });
      expect(castShadow, name).toBe(true);
    }
  });

  it('has a trunk where it belongs, although an armature carries it', () => {
    const trunk = named('Trunk');
    expect(trunk).not.toBeInstanceOf(THREE.SkinnedMesh);
    const { min, max } = new THREE.Box3().setFromPoints(triangles(trunk).map(({ place }) => place));
    expect([...min, ...max]).toEqual([-0.9, 0.75, -2.45, 0.9, 0.95, -1.45].map((v) => expect.closeTo(v, 4)));
  });

  it('has lamps that wait for the brakes and for reverse gear, although one shines all the time in Blender and the other has no shade', () => {
    const lamps = car.bodies[0]!.lamps!;
    for (const [object, name, does, colour] of [['Brake lamp', 'brakelight', 'brake', [1, 0.0125, 0.0125]], ['Reversing lamp', 'reverselight', 'reverse', [1, 1, 1]]] as const) {
      const { material } = named(object);
      const shines = () => material.emissive.toArray().map((v) => v * material.emissiveIntensity);
      expect(shines(), name).toEqual([0, 0, 0]);
      expect(material.color.r, 'its glass is not black').toBeGreaterThan(0.1);
      lamps[does] = true;
      lamps.shine(1, 'off', false, 1);
      expect(shines()[0], name).toBeGreaterThan(1.5);
      expect(material.emissive.toArray()).toEqual(colour.map((v) => expect.closeTo(v, 4)));
      lamps[does] = false;
      lamps.shine(1, 'off', false, 1);
      expect(shines(), name).toEqual([0, 0, 0]);
    }
  });

  it('has the light of a cabin on everything that hangs there, and shows it from any distance', () => {
    const names = (inside: boolean) => [...new Set(parts().filter((part) => isInside(part.material) === inside).map((part) => part.material.name))].sort();
    expect(names(true)).toEqual(['interior_black_plastic', 'interior_cloth']);
    expect(names(false)).toEqual(expect.arrayContaining(['paint', 'tire', 'brakelight']));
    const camera = new THREE.PerspectiveCamera();
    car.object.localToWorld(camera.position.set(0, 1, 30));
    car.seenFrom(camera, 'outside');
    expect(model.getObjectByName('cabin')!.visible).toBe(true);
  });
});
