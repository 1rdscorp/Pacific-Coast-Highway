/** How the vehicles of traffic get onto the graphics card: their models as one shape each, what every one of them does as a row of numbers, and which of them is drawn in which picture. */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { putRight } from '../../src/assets/fromBlender';
import { GRAPHICS } from '../../src/config/graphics';
import { TRAFFIC_MODELS, type TrafficModelId } from '../../src/config/trafficModels';
import { bake, type Corners, LAMP, PLATE, SPOKE, STEP } from '../../src/traffic/draw/trafficShape';
import { KINDS, switchLamps } from '../../src/traffic/draw/lampsOf';
import { lensesOf } from '../../src/traffic/draw/lenses';
import { plainVehicle } from '../../src/traffic/draw/plainVehicle';
import { plateCode, plateText } from '../../src/traffic/draw/plates';
import { ShapeStore } from '../../src/traffic/draw/ShapeStore';
import { TrafficBatch } from '../../src/traffic/draw/TrafficBatch';
import { STAND_GLSL, VARIED_GLSL } from '../../src/traffic/draw/trafficMaterial';
import { LEANS_ALL } from '../../src/traffic/draw/trafficPage';
import type { TrafficVehicle } from '../../src/traffic/types';
import { readBytes } from './helpers';
import { functionsOf, type Value } from './runShader';

/** The models that came with the game, as it gets them. */
const FOLDER = `${__dirname}/../../public/models`;
async function deliveredTraffic(): Promise<[TrafficModelId, THREE.Object3D][]> {
  const { models } = JSON.parse(readFileSync(`${FOLDER}/models.json`, 'utf8')) as { models: Record<string, { file: string; nodes?: string[] }> };
  const ids = (Object.keys(TRAFFIC_MODELS) as TrafficModelId[]).filter((id) => models[`traffic-${id}`]);
  return Promise.all(ids.map(async (id): Promise<[TrafficModelId, THREE.Object3D]> => {
    const { file, nodes = [] } = models[`traffic-${id}`]!;
    const { scene } = await new GLTFLoader().parseAsync(readBytes(`${FOLDER}/${file}`).slice().buffer, '');
    putRight(scene, nodes);
    return [id, scene];
  }));
}

const look = (name: string, more: THREE.MeshPhysicalMaterialParameters = {}) => new THREE.MeshPhysicalMaterial({ name, ...more });
const corner = ({ position }: Corners, k: number) => new THREE.Vector3(...position.subarray(4 * k, 4 * k + 3)).multiplyScalar(STEP);
const box = ({ position }: Corners) => new THREE.Box3().setFromPoints(Array.from({ length: position.length / 4 }, (_, k) => corner({ position } as Corners, k)));

describe('a model of a vehicle as one shape', () => {
  it('has a mirrored half on the other side, with its triangles still facing outward', () => {
    const half = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1, 4).translate(0.75, 1, 0), look('paint'));
    const other = half.clone();
    other.scale.x = -1;
    const model = new THREE.Group().add(half, other);
    const { solid, glass } = bake(model, model);
    expect(glass).toBeNull();
    const { min, max } = box(solid);
    expect([...min.toArray(), ...max.toArray()]).toEqual([-1, 0.5, -2, 1, 1.5, 2].map((v) => expect.closeTo(v, 3)));
    for (let k = 0; k < solid.index.length; k += 3) {
      const [a, b, c] = [0, 1, 2].map((i) => corner(solid, solid.index[k + i]!)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
      const side = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      const normal = new THREE.Vector3(...solid.normal.subarray(4 * solid.index[k]!, 4 * solid.index[k]! + 3)).normalize();
      expect(side.dot(normal), `triangle ${k / 3}`).toBeCloseTo(1, 2);
      const [middle, out] = [new THREE.Vector3(Math.sign(a.x) * 0.75, 1, 0), a.clone().add(b).add(c).divideScalar(3)];
      expect(side.dot(out.sub(middle)), `triangle ${k / 3} faces outward`).toBeGreaterThan(0);
    }
  });

  it('keeps what every material means in its corners', () => {
    const at = (name: string, x: number, z = 0, more = {}) => new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1).translate(x, 1, z), look(name, more));
    const model = new THREE.Group().add(
      at('paint', 0.1, 0, { color: 0x123456 }), at('trim', 0.2, 0, { color: 0x404040, roughness: 0.8 }), at('brakelight', 0.7), at('brakelight', -0.7), at('brakelight', 0), at('indicator', 0.8),
      at('indicator', -0.8), at('glass', 0.3, 0, { transparent: true, opacity: 0.62 }),
    );
    const { solid, glass } = bake(model, model);
    const kinds = Array.from({ length: 7 }, (_, k) => solid.finish[4 * 4 * k + 3]);
    expect(kinds).toEqual([0, 0, LAMP.brakeLeft, LAMP.brakeRight, LAMP.brakeMiddle, LAMP.signalLeft, LAMP.signalRight]);
    expect([...solid.color.subarray(0, 4)], 'the paint of the model does not matter, only its shades').toEqual([255, 255, 255, 255]);
    const { r } = new THREE.Color(0x404040);
    expect((solid.color[16]! / 255) ** 2).toBeCloseTo(r, 2);
    expect(solid.color[19], 'nothing of the paint of the vehicle on its trim').toBe(0);
    expect(solid.finish[16]! / 255).toBeCloseTo(0.8, 2);
    expect(glass!.color[3]! / 255).toBeCloseTo(0.62, 2);
  });

  it('tells a plate where one reads which character, ahead and at the back', () => {
    const plate = (turn: number, z: number) => new THREE.PlaneGeometry(0.3, 0.15).rotateY(turn).translate(0, 0.7, z);
    const model = new THREE.Group().add(new THREE.Mesh(plate(0, 2), look('plate')), new THREE.Mesh(plate(Math.PI, -2), look('plate')));
    const { solid } = bake(model, model);
    for (let k = 0; k < 8; k++) {
      const [x, y] = [corner(solid, k).x, corner(solid, k).y];
      const way = k < 4 ? 1 : -1; // whoever reads the one at the back has the left side of the car on his left
      expect(solid.finish[4 * k + 3]).toBe(PLATE);
      expect([solid.finish[4 * k], solid.finish[4 * k + 1]]).toEqual([way * x > 0 ? 255 : 0, y > 0.7 ? 255 : 0]);
    }
  });

  it('has a second side where Blender shows both of them, so that faces which look inward by mistake leave no hole', () => {
    const inward = new THREE.BoxGeometry(1.8, 1, 4).translate(0, 1, 0);
    const index = inward.getIndex()!;
    for (let k = 0; k < index.count; k += 3) {
      const second = index.getX(k + 1);
      index.setX(k + 1, index.getX(k + 2));
      index.setX(k + 2, second);
    }
    for (let k = 0; k < inward.getAttribute('normal').count; k++) for (const axis of [0, 1, 2]) inward.getAttribute('normal').setComponent(k, axis, -inward.getAttribute('normal').getComponent(k, axis));
    const lens = () => new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.1).rotateY(Math.PI).translate(0.7, 0.9, -2.1), look('taillight', { side: THREE.DoubleSide }));
    const model = new THREE.Group().add(new THREE.Mesh(inward, look('paint', { side: THREE.DoubleSide })), new THREE.Mesh(new THREE.BoxGeometry(1, 0.2, 1).translate(0, 0.3, 0), look('trim')), lens());
    const { solid } = bake(model, model);
    expect([solid.own, solid.index.length], 'only what is seen from both sides is there twice').toEqual([36 + 36 + 6, 36 + 36 + 6 + 36 + 6]);
    let outward = 0;
    for (let k = 0; k < solid.index.length; k += 3) {
      const [a, b, c] = [0, 1, 2].map((i) => corner(solid, solid.index[k + i]!)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
      const side = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      const o = 4 * solid.index[k]!;
      expect(side.dot(new THREE.Vector3(...solid.normal.subarray(o, o + 3)).normalize()), `the light falls on the side that is drawn, triangle ${k / 3}`).toBeCloseTo(1, 2);
      if (solid.color[o + 3] === 255 && side.dot(a.clone().add(b).add(c).divideScalar(3).sub(new THREE.Vector3(0, 1, 0))) > 0) outward++;
    }
    expect(outward, 'the whole outside of the body is there').toBe(12);
    const lenses = lensesOf(solid);
    expect(lenses.map(({ kind, area }) => [kind, area]), 'and a lens gives no more light for it').toEqual([['taillight', expect.closeTo(0.02, 4)]]);
  });

  it('is there for every kind of vehicle, as a box of its size with its lamps, even without any file', () => {
    for (const id of Object.keys(TRAFFIC_MODELS) as TrafficModelId[]) {
      const { width, height, length, ahead, head, tail, drives } = TRAFFIC_MODELS[id];
      const plain = plainVehicle(id);
      const { solid } = bake(plain, plain);
      const { min, max } = box(solid);
      expect([min.y, max.y, min.z, max.z], id).toEqual([0, height, ahead - length, ahead].map((v) => expect.closeTo(v, 1)));
      expect(max.x - min.x, id).toBeCloseTo(width, 0);
      const lenses = lensesOf(solid);
      const of = (kind: string) => lenses.filter((l) => l.kind === kind);
      if (drives) expect(of('headlight').map(({ at }) => [Math.abs(at.x), at.y]), id).toEqual(Array(head.out ? 2 : 1).fill([expect.closeTo(head.out, 2), expect.closeTo(head.up, 2)]));
      expect(of('taillight').reduce((sum, { share }) => sum + share, 0), id).toBeCloseTo(tail.out ? 2 : 1, 5);
      for (const { facing } of of('taillight')) expect(facing.z, id).toBeCloseTo(-1, 3);
    }
  });

  it('has two headlights even where a line of light runs across its nose, and one where there is only one in the middle', () => {
    const lens = (wide: number, x: number, y: number) => new THREE.Mesh(new THREE.PlaneGeometry(wide, 0.06, 12).translate(x, y, 2), look('headlight'));
    const [car, motorcycle] = [new THREE.Group().add(lens(1.9, 0, 0.72), lens(0.2, 0.7, 0.62), lens(0.2, -0.7, 0.62)), new THREE.Group().add(lens(0.2, 0, 0.9))];
    const places = (model: THREE.Group) => lensesOf(bake(model, model).solid).map(({ at }) => at.x).sort((a, b) => a - b);
    expect(places(car)).toEqual([expect.closeTo(-0.7, 1), expect.closeTo(0.7, 1)]);
    expect(places(motorcycle)).toEqual([expect.closeTo(0, 3)]);
  });
});

describe('the lamps in a model', () => {
  it('shine straight back where their glass goes round the corner of the body, from the part of it that one sees there', () => {
    const red = look('brakelight');
    const [back, side] = [new THREE.PlaneGeometry(0.12, 0.1).rotateY(Math.PI).translate(0.78, 1, -2.3), new THREE.PlaneGeometry(0.4, 0.1).rotateY(Math.PI / 2).translate(0.84, 1, -2.1)];
    const model = new THREE.Group().add(new THREE.Mesh(back, red), new THREE.Mesh(side, red));
    const other = model.clone();
    other.scale.x = -1;
    // and the high one is a whole box, which faces no way at all
    const all = new THREE.Group().add(model, other, new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.03, 0.02).translate(0, 1.5, -2), red));
    const lenses = lensesOf(bake(all, all).solid);
    expect(lenses.map(({ lamp }) => lamp).sort()).toEqual([LAMP.brakeLeft, LAMP.brakeRight, LAMP.brakeMiddle].sort());
    for (const { facing } of lenses) expect(facing.toArray()).toEqual([0, 0, -1]);
    const left = lenses.find(({ lamp }) => lamp === LAMP.brakeLeft)!;
    expect(left.at.toArray()).toEqual([0.78, 1, -2.3].map((v) => expect.closeTo(v, 2)));
    expect(lenses.reduce((sum, { share }) => sum + share, 0)).toBeCloseTo(2, 5);
  });

  it('of all models that came with the game face the way in which they have to be seen', async () => {
    for (const [id, model] of await deliveredTraffic()) {
      const lenses = lensesOf(bake(model.getObjectByName('lod0') ?? model, model).solid);
      const of = (kind: string) => lenses.filter((l) => l.kind === kind);
      const { drives, ahead, length } = TRAFFIC_MODELS[id];
      for (const kind of ['taillight', 'brakelight']) {
        expect(of(kind).length, `${kind} of ${id}`).toBeGreaterThan(0);
        for (const { at, facing } of of(kind)) expect([facing.z, at.z < ahead - length * 0.4], `${kind} of ${id}`).toEqual([-1, true]);
      }
      if (drives) for (const { at, facing } of of('headlight')) expect([facing.z, at.z > ahead - length * 0.35], `headlight of ${id}`).toEqual([1, true]);
      if (drives) expect(of('headlight').length, id).toBeGreaterThan(0);
    }
  });
});

describe('how a corner stands in its vehicle', () => {
  const { stand } = functionsOf(STAND_GLSL) as unknown as Record<string, (...args: Value[]) => { place: number[]; turned: number[][] }>;
  const [spin, steer, roll, pitch, pivot] = [2.1, 0.3, 0.06, 0.04, 0.45];
  const steps = (v: THREE.Vector3) => v.toArray().map((x) => x / STEP);
  const close = (v: THREE.Vector3) => v.toArray().map((x) => expect.closeTo(x, 6));

  it('is where three.js would put it: wheels turn and steer, and the body leans above them', () => {
    const [wheel, spot] = [new THREE.Object3D(), new THREE.Vector3(0.1, 0.2, -0.15)];
    wheel.position.set(0.8, 0.36, 1.35);
    wheel.rotation.set(spin, steer, 0, 'YXZ');
    wheel.updateMatrixWorld();
    const flat = wheel.position.clone().add(spot);
    const s = stand!(steps(flat), [...steps(wheel.position), 2], 0, [spin, steer, roll, pitch], [1, 0, 1, 0]);
    expect(s.place).toEqual(close(spot.clone().applyMatrix4(wheel.matrixWorld)));
    // a wheel that rolls ahead goes ahead at its top, one that steers to the left turns its front to the left, which is +x
    const turned = (part: number, turns: number[]) => stand!([0, 0, 0], [0, 0, 0, part], 0, turns, [1, 0, 1, 0]).turned as [number[], number[], number[]];
    expect(turned(1, [0.1, 0, 0, 0])[1][2]).toBeGreaterThan(0);
    expect(turned(2, [0, 0.1, 0, 0])[2][0]).toBeGreaterThan(0);
    expect(turned(1, [0, 0.1, 0, 0])[2][0]).toBe(0);
    const [body, roof] = [new THREE.Object3D(), new THREE.Vector3(0.5, 1.6, -0.4)];
    body.position.y = pivot;
    body.rotation.set(pitch, 0, roll, 'ZYX');
    body.updateMatrixWorld();
    const leaning = stand!(steps(roof), [0, 0, 0, 0], 0, [spin, steer, roll, pitch], [1, 0, 1, 0]);
    expect(leaning.place).toEqual(close(roof.clone().setY(roof.y - pivot).applyMatrix4(body.matrixWorld)));
    // to the right is -x, and with its nose down
    expect(stand!([0, 1 / STEP, 0], [0, 0, 0, 0], 0, [0, 0, roll, 0], [1, 0, 1, 0]).place[0]).toBeLessThan(0);
    expect(stand!([0, 0, 1 / STEP], [0, 0, 0, 0], 0, [0, 0, 0, pitch], [1, 0, 1, 0]).place[1]).toBeLessThan(0);
  });

  it('has a wheel on the ground at each corner where that is twisted, and the body stays as it is', () => {
    const twist = 0.03; // the further to the front, the more it falls to the right, which is -x
    const place = (x: number, z: number, part: number) => stand!([x / STEP, 0, z / STEP], [x / STEP, 0, z / STEP, part], 0, [0, 0, 0, 0], [1, 0, 1, twist]).place[1];
    for (const [x, z] of [[0.8, 1.4], [-0.8, 1.4], [0.8, -1.4], [-0.8, -1.4]] as const) {
      expect(place(x, z, 1)).toBeCloseTo(twist * z * x, 6);
      expect(stand!([x / STEP, 0, z / STEP], [0, 0, 0, 0], 0, [0, 0, 0, 0], [1, 0, 1, twist]).place[1]).toBeCloseTo(0, 6);
    }
    expect(place(-0.8, 1.4, 1)).toBeLessThan(0);
  });

  it('leans with its wheels if it is a motorcycle, about the road', () => {
    const [hub, tread] = [new THREE.Vector3(0, 0.325, 0.8), new THREE.Vector3(0, 0, 0.8)];
    const s = stand!(steps(tread), [...steps(hub), 1], 0, [0, 0, 0.5, 0], [1, 0, 1, LEANS_ALL]);
    expect(s.place, 'the tire stays where it touches the road').toEqual(close(tread));
    const rider = stand!([0, 1.4 / STEP, 0], [0, 0, 0, 3], 0, [0, 0, 0.5, 0], [1, 0, 1, LEANS_ALL]);
    expect(rider.place).toEqual(close(new THREE.Vector3(-1.4 * Math.sin(0.5), 1.4 * Math.cos(0.5), 0)));
  });

  it('is gone with the driver who has got out, and with the spokes of a wheel that turns fast', () => {
    const [seat, head] = [new THREE.Vector3(0.4, 0.9, 0), new THREE.Vector3(0.4, 1.4, 0)];
    const driver = (there: number) => stand!(steps(head), [...steps(seat), 3], 0, [0, 0, 0, 0], [1, 0, there, 0]).place;
    expect([driver(1), driver(0)]).toEqual([close(head), close(seat)]);
    const kickstand = (there: number) => stand!(steps(head), [...steps(seat), 4], 0, [0, 0, 0, 0], [1, 0, there, LEANS_ALL]).place;
    expect([kickstand(1), kickstand(0)], 'which a motorcycle only leans on while nobody is there').toEqual([close(seat), close(head)]);
    const spoke = (blur: number) => stand!(steps(head), [...steps(seat), 1], SPOKE, [0, 0, 0, 0], [1, blur, 1, 0]).place;
    expect([spoke(0), spoke(0.6), spoke(1)]).toEqual([close(head), close(head), close(seat)]);
  });
});

describe('two of a kind', () => {
  const { bandOf, clothesOf } = functionsOf(VARIED_GLSL) as unknown as Record<string, (own: number[], which: number) => number[]>;
  it('have bands of another color, and people in darker or lighter clothes, but nobody who glows', () => {
    const rust = [0.3, 0.08, 0.02];
    expect(new Set([0, 1, 2, 3].map((which) => String(bandOf!(rust, which)))).size).toBe(4);
    const [dark, light] = [clothesOf!(rust, 0), clothesOf!(rust, 6)];
    expect([dark[0]! < 0.2, light[0]! > 0.4]).toEqual([true, true]);
    expect(Math.max(...[0, 1, 2, 3, 4, 5, 6].flatMap((which) => clothesOf!([0.9, 0.9, 0.9], which)))).toBeLessThanOrEqual(0.9);
  });
});

describe('the list of all shapes', () => {
  const shape = (size: number) => {
    const model = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(size, size, size), look('paint')));
    return bake(model, model).solid;
  };

  it('has each of them where it says, also after it had to become larger', () => {
    const store = new ShapeStore(30, 50);
    const sizes = [1, 2, 3, 4];
    const numbers = sizes.map((size) => store.add(shape(size)));
    const { position } = store.geometry.attributes;
    const index = store.geometry.getIndex()!;
    sizes.forEach((size, k) => {
      const { start, count } = store.shapes[numbers[k]!]!;
      expect(count).toBe(36);
      const places = Array.from({ length: count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position as THREE.BufferAttribute, index.getX(start + i)).multiplyScalar(STEP));
      expect(new THREE.Box3().setFromPoints(places).getSize(new THREE.Vector3()).toArray()).toEqual([size, size, size].map((v) => expect.closeTo(v, 3)));
    });
  });

  it('only shows in a picture what is in view, in rows that always stay the same, or one behind the other where the browser draws them one by one', () => {
    const store = new ShapeStore(100, 200);
    const [one, other] = [store.add(shape(1)), store.add(shape(2))];
    const balls = new Float32Array([0, 0, -10, 1, 0, 0, 10, 1, 0, 0, -20, 1, 3, 0, -20, 1]); // the second one is behind the camera
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    camera.updateMatrixWorld();
    for (const together of [true, false]) {
      const batch = new TrafficBatch(store, new THREE.Material(), balls, together);
      batch.eye = camera;
      batch.rows = 4;
      batch.shows.main.set([one, one, -1, other]);
      batch.shows.mirror.set([other, other, other, other]);
      batch.onBeforeRender(null, null, camera);
      const counts = [...batch._multiDrawCounts.subarray(0, batch._multiDrawCount)];
      expect(counts).toEqual(together ? [36, 0, 0, 36] : [36, 36]);
      const starts = counts.map((_, k) => batch._multiDrawStarts[k]! / 4);
      expect([starts[0], starts.at(-1)]).toEqual([store.shapes[one]!.start, store.shapes[other]!.start]);
      batch.onBeforeRender(null, null, camera.clone().rotateY(Math.PI) as THREE.PerspectiveCamera); // any other camera is that of a mirror
      expect(batch._multiDrawCount).toBeGreaterThan(0);
      expect(batch._multiDrawStarts[batch._multiDrawCount - 1]! / 4).toBe(store.shapes[other]!.start);
      const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      expect(batch.intersectsFrustum(view)).toBe(true);
      for (const picture of ['main', 'mirror', 'shadow'] as const) batch.shows[picture].fill(-1);
      expect(batch.intersectsFrustum(view), 'nothing of it to be seen anywhere').toBe(false);
    }
  });
});

describe('license plates', () => {
  const CHARACTERS = '0123456789ABCDEFGHJKLMNPRSTUVWXYZ';
  /** As the shader takes them out of the two numbers. */
  const read = ([first, last]: readonly [number, number]) => Array.from({ length: 7 }, (_, k) => {
    let left = Math.trunc(Math.fround(k < 4 ? first : last));
    for (let n = k < 4 ? k : k - 4; n > 0; n--) left = Math.trunc(left / CHARACTERS.length);
    return CHARACTERS[left % CHARACTERS.length];
  }).join('');

  it('arrive in the shader as they are written, look like those of California, and are not in a row', () => {
    const all = Array.from({ length: 300 }, (_, k) => plateText(k, false));
    for (const text of all) {
      expect(text).toMatch(/^\d[A-Z]{3}\d{3}$/);
      expect(read(plateCode(text))).toBe(text);
    }
    expect(new Set(all).size).toBeGreaterThan(298);
    expect(new Set(all.slice(0, 40).map((text) => text.slice(1, 3))).size).toBeGreaterThan(30);
    expect(plateText(5, true)).toMatch(/^\d{5}[A-Z]\d$/);
    expect(read(plateCode('9ZZZ999')), 'the largest there is').toBe('9ZZZ999');
  });
});

describe('the lamps of a vehicle in traffic', () => {
  const lit = (v: Partial<TrafficVehicle>) => {
    const all = new Float32Array(KINDS);
    switchLamps(all, { model: 'suv', lights: 'off', brake: false, reverse: false, signal: 'off', flash: false, ...v } as TrafficVehicle, Infinity);
    return (names: (keyof typeof LAMP)[]) => names.map((name) => all[LAMP[name]]);
  };

  it('are lit when their driver says so', () => {
    expect(lit({})(['headlight', 'taillight', 'brakeLeft', 'signalLeft', 'reverselight', 'markerlight'])).toEqual([0, 0, 0, 0, 0, 0]);
    expect(lit({ lights: 'low' })(['headlight', 'taillight', 'markerlight'])).toEqual([1, 1, 1]);
    const [day, tail] = lit({ lights: 'day' })(['headlight', 'taillight']);
    expect([day! > 0 && day! < 1, tail]).toEqual([true, 0]);
    expect(lit({ brake: true, signal: 'left', flash: true })(['brakeLeft', 'brakeRight', 'brakeMiddle', 'signalLeft', 'signalRight'])).toEqual([1, 1, 1, 1, 0]);
    expect(lit({ signal: 'both', flash: false })(['signalLeft', 'signalRight'])).toEqual([0, 0]);
  });

  it('flash in red at the back of a pickup, and the other side goes on braking', () => {
    const back = (flash: boolean, brake: boolean) => lit({ model: 'pickup', signal: 'left', flash, brake })(['brakeLeft', 'brakeRight', 'brakeMiddle']);
    expect([back(true, false), back(false, false)]).toEqual([[1, 0, 0], [0, 0, 0]]);
    expect([back(true, true), back(false, true)]).toEqual([[1, 1, 1], [0, 1, 1]]);
  });
});

describe('the settings', () => {
  it('draw more detail further away on every higher quality', () => {
    const [low, medium, high] = [GRAPHICS.low.traffic, GRAPHICS.medium.traffic, GRAPHICS.high.traffic];
    for (const what of ['near', 'middle', 'shade', 'beams'] as const) expect([low[what] <= medium[what], medium[what] <= high[what]], what).toEqual([true, true]);
  });
});
