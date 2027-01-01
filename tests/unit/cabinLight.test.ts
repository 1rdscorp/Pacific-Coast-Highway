/** Light inside a cabin: what the tools work out when a model is made, and what the game makes of it. */
import { Document, type Material, type Node, type Primitive } from '@gltf-transform/core';
import { KHRMaterialsTransmission } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { random } from '../../src/core/math';
import { CabinSun } from '../../src/render/CabinSun';
import { cabinUniforms, isInside, lightCabin } from '../../src/vehicles/cabinLight';
import type { Vehicle } from '../../src/vehicles/Vehicle';

let shadeCabin: (doc: Document, options?: Record<string, number | Record<string, number>>) => number;
let hasCabin: (doc: Document) => boolean;
let shadedByHand: (shapes: THREE.BufferGeometry[], walls: THREE.BufferGeometry[], options?: Record<string, number>) => THREE.BufferGeometry[];
beforeAll(async () => { ({ shadeCabin, hasCabin, shadedByHand } = await import(new URL('../../tools/models/shared/bake.mjs', import.meta.url).href)); });

/** A flat piece from `at` along two edges, with four corners, facing where their cross product points. */
interface Piece { material: string; at: number[]; u: number[]; v: number[]; node?: string }
/**
 * A cabin of the simplest kind, 2 x 1.2 x 2 metres, open towards +z above a parapet of 0.5 m: that is its window. Everything has two triangles, no matter how
 * large it is. `more` are other pieces.
 */
const ROOM: Piece[] = [
  { material: 'interior', at: [-1, 0, -1], u: [0, 0, 2], v: [2, 0, 0] }, // floor, facing up
  { material: 'interior', at: [-1, 1.2, -1], u: [2, 0, 0], v: [0, 0, 2] }, // lining of the roof, facing down
  { material: 'interior_cloth', at: [-1, 0, -1], u: [2, 0, 0], v: [0, 1.2, 0] }, // back wall, facing the window
  { material: 'paint', at: [-1, 0, -1], u: [0, 1.2, 0], v: [0, 0, 2] },
  { material: 'paint', at: [1, 0, -1], u: [0, 0, 2], v: [0, 1.2, 0] },
  { material: 'paint', at: [-1, 0, 1], u: [0, 0.5, 0], v: [2, 0, 0] },
  { material: 'glass', at: [-1, 0.5, 1], u: [0, 0.7, 0], v: [2, 0, 0] },
];

/** `packed`: the points are stored as whole numbers of steps, 32767 for two metres. */
function model(pieces: Piece[], packed = false): Document {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene();
  const nodes = new Map<string, Node>();
  for (const { material, at, u, v, node = 'body' } of pieces) {
    if (!nodes.has(node)) {
      nodes.set(node, doc.createNode(node).setMesh(doc.createMesh()).setScale(packed ? [2, 2, 2] : [1, 1, 1]));
      scene.addChild(nodes.get(node)!);
    }
    const [a, b, c] = [at, u, v].map((p) => new THREE.Vector3(...p as [number, number, number]));
    const normal = b!.clone().cross(c!).normalize();
    const corners = [[0, 0], [1, 0], [1, 1], [0, 1]] as const;
    type Numbers = Float32Array<ArrayBuffer> | Int16Array<ArrayBuffer> | Uint16Array<ArrayBuffer> | Uint8Array<ArrayBuffer>;
    const store = (type: 'SCALAR' | 'VEC2' | 'VEC3', array: Numbers, normalized = false) => (
      doc.createAccessor().setType(type).setArray(array).setBuffer(buffer).setNormalized(normalized));
    const points = corners.flatMap(([s, t]) => a!.clone().addScaledVector(b!, s).addScaledVector(c!, t).toArray());
    const look = doc.getRoot().listMaterials().find((m) => m.getName() === material)
      ?? (material === 'glass' ? doc.createMaterial(material).setAlphaMode('BLEND').setAlpha(0.4) : doc.createMaterial(material));
    nodes.get(node)!.getMesh()!.addPrimitive(doc.createPrimitive().setMaterial(look).setIndices(store('SCALAR', new Uint16Array([0, 1, 2, 0, 2, 3])))
      .setAttribute('POSITION', store('VEC3', packed ? Int16Array.from(points, (v) => Math.round((v / 2) * 32767)) : new Float32Array(points), packed))
      .setAttribute('NORMAL', store('VEC3', new Float32Array(corners.flatMap(() => normal.toArray()))))
      .setAttribute('TEXCOORD_0', store('VEC2', new Float32Array(corners.flat())))
      .setAttribute('COLOR_0', store('VEC3', new Uint8Array(corners.flatMap(() => [200, 100, 50])), true)));
  }
  return doc;
}
const pieces = (doc: Document, node = 'body') => doc.getRoot().listNodes().find((n) => n.getName() === node)!.getMesh()!.listPrimitives();
const named = (doc: Document, material: string, node?: string) => pieces(doc, node).filter((p) => p.getMaterial()!.getName() === material);
const values = (p: Primitive, what: string): number[][] => Array.from({ length: p.getAttribute(what)!.getCount() }, (_, k) => p.getAttribute(what)!.getElement(k, []));
/** Every corner with its share of the daylight. */
const lit = (p: Primitive) => {
  const colors = values(p, 'COLOR_0');
  return values(p, 'POSITION').map((at, k) => ({ at, share: colors[k]![3]!, color: colors[k]!.slice(0, 3) }));
};
/** The share at the corner that is nearest to a place. */
const near = (list: ReturnType<typeof lit>, x: number, y: number, z: number) => {
  const far = ({ at }: { at: number[] }) => Math.hypot(at[0]! - x, at[1]! - y, at[2]! - z);
  return list.reduce((a, b) => (far(b) < far(a) ? b : a)).share;
};

describe('the daylight that gets into a cabin', () => {
  it('is worked out for every surface inside, and leaves everything else as it is', () => {
    const doc = model(ROOM);
    const before = pieces(model(ROOM));
    expect(shadeCabin(doc)).toBeGreaterThan(10);
    pieces(doc).forEach((p, i) => {
      const name = p.getMaterial()!.getName();
      if (name.startsWith('interior')) {
        expect(p.getAttribute('COLOR_0')!.getType(), name).toBe('VEC4');
        for (const { color } of lit(p)) expect(color.map((v) => Math.round(v * 255))).toEqual([200, 100, 50]);
      } else for (const what of ['POSITION', 'COLOR_0']) expect(values(p, what), name).toEqual(values(before[i]!, what));
    });
    expect(shadeCabin(model(ROOM.filter(({ material }) => !material.startsWith('interior'))))).toBe(0);
  });

  it('falls off with the distance from the window, is less under the parapet and least behind something', () => {
    const table: Piece[] = [
      { material: 'interior', at: [-0.5, 0.2, -0.4], u: [0, 0, 0.8], v: [1, 0, 0] },
      { material: 'interior', at: [-0.5, 0.19, -0.4], u: [1, 0, 0], v: [0, 0, 0.8] },
    ];
    const doc = model([...ROOM, ...table]);
    shadeCabin(doc);
    const [floor, roof, top] = named(doc, 'interior').map(lit);
    const back = lit(named(doc, 'interior_cloth')[0]!);
    expect(near(top!, 0, 0.2, 0.2)).toBeGreaterThan(1.3 * near(top!, 0, 0.2, -0.4));
    expect(near(floor!, 0.8, 0, 0)).toBeGreaterThan(1.5 * near(floor!, 0, 0, 0)); // in the middle the table is above it
    expect(near(floor!, 0.8, 0, 0)).toBeGreaterThan(1.3 * near(floor!, 1, 0, 1)); // at the foot of the parapet
    for (const { share } of [floor, roof, top, back].flatMap((l) => l!)) {
      expect(share).toBeGreaterThan(0.03);
      expect(share).toBeLessThan(0.75);
    }
  });

  it('is next to nothing without a window, and nearly all of it in the open', () => {
    const dark = model([...ROOM, { material: 'paint', at: [-1, 0, 1], u: [0, 1.2, 0], v: [2, 0, 0] }]);
    expect(shadeCabin(dark), 'nothing to divide where all is alike').toBe(0);
    for (const p of pieces(dark).slice(0, 3)) for (const { share } of lit(p)) expect(share).toBeCloseTo(0.05, 1);
    const open = model([ROOM[0]!]);
    shadeCabin(open);
    for (const { share } of lit(pieces(open)[0]!)) expect(share).toBeGreaterThan(0.99);
  });

  it('gives large surfaces the corners that light and shade need, without changing their shape or opening a crack', () => {
    const doc = model(ROOM);
    shadeCabin(doc);
    const floor = named(doc, 'interior')[0]!;
    const [at, uv] = [values(floor, 'POSITION'), values(floor, 'TEXCOORD_0')];
    const index = [...floor.getIndices()!.getArray()!];
    expect(index.length / 3).toBeGreaterThan(8);
    let area = 0;
    const sides = new Map<string, number>();
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromArray(at[index[t + k]!]!));
      const across = b!.clone().sub(a!).cross(c!.clone().sub(a!));
      expect(across.y, 'it faces up as before').toBeGreaterThan(0);
      area += across.length() / 2;
      for (const [p, q] of [[a, b], [b, c], [c, a]]) {
        const side = [p!, q!].map((v) => v.toArray().map((n) => n.toFixed(4)).join()).sort().join(' ');
        sides.set(side, (sides.get(side) ?? 0) + 1);
      }
    }
    expect(area).toBeCloseTo(4, 5);
    expect([...sides.values()].every((n) => n <= 2)).toBe(true);
    // An edge with a triangle on one side only is on the rim. Three walls that stay as they are meet the floor there, and the back wall, which gets the same new corners.
    const rim = [...sides].filter(([, n]) => n === 1).map(([side]) => side.split(' ').map((p) => p.split(',').map(Number)));
    const along = (axis: number, where: number) => rim.filter((side) => side.every((p) => p[axis] === where)).length;
    expect([along(0, -1), along(0, 1), along(2, 1)]).toEqual([1, 1, 1]);
    expect(along(2, -1)).toBeGreaterThan(1);
    const wall = values(named(doc, 'interior_cloth')[0]!, 'POSITION').filter(([, y]) => y === 0);
    expect(new Set(wall.map(([x]) => x!.toFixed(4)))).toEqual(new Set(at.filter(([, , z]) => z === -1).map(([x]) => x!.toFixed(4))));
    for (const [k, p] of at.entries()) expect(uv[k]!.map((v) => 2 * v - 1)).toEqual([expect.closeTo(p[2]!, 5), expect.closeTo(p[0]!, 5)]); // pictures stay where they were
  });

  it('takes the near one of two cabins, among everything but the far one', () => {
    const chest = (node: string): Piece[] => [ // a lid close above the floor, which takes all light from what is under it
      { material: 'interior', at: [-1, 0.02, -1], u: [0, 0, 2], v: [2, 0, 0], node }, { material: 'interior', at: [-1, 0.01, -1], u: [0, 0, 2], v: [2, 0, 0], node },
    ];
    const inCabin = ROOM.map((p) => (p.material.startsWith('interior') ? { ...p, node: 'cabin' } : p));
    const doc = model([...inCabin, ...chest('cabin_far')]);
    shadeCabin(doc);
    expect(near(lit(named(doc, 'interior', 'cabin')[0]!), 0, 0, 0)).toBeGreaterThan(0.08);
    for (const p of pieces(doc, 'cabin_far')) {
      expect(p.getAttribute('COLOR_0')!.getType()).toBe('VEC3');
      expect(p.getIndices()!.getCount()).toBe(6);
    }
  });

  it('is given to the far cabin as well if that is asked for: as if the near one were not there, and with settings of its own', () => {
    const inside = ROOM.filter(({ material }) => material.startsWith('interior'));
    const both = [...ROOM.filter((p) => !inside.includes(p)), ...['cabin', 'cabin_far'].flatMap((node) => inside.map((p) => ({ ...p, node })))];
    const lid: Piece = { material: 'interior', at: [-1, 0.02, -1], u: [0, 0, 2], v: [2, 0, 0], node: 'cabin' }; // close above the near floor
    const floors = [both, [...both, lid]].map((list) => {
      const doc = model(list);
      shadeCabin(doc, { rounds: 1, far: { rounds: 0 } });
      return ['cabin', 'cabin_far'].map((node) => lit(named(doc, 'interior', node)[0]!)) as [ReturnType<typeof lit>, ReturnType<typeof lit>];
    });
    const [[open], [covered, plain]] = floors as [(typeof floors)[0], (typeof floors)[0]];
    expect(near(open!, 0, 0, 0)).toBeGreaterThan(1.5 * near(covered!, 0, 0, 0));
    expect(plain!.length, 'no new corners').toBe(4);
    for (const { at, share, color } of plain!) {
      expect(share).toBeCloseTo(near(open!, at[0]!, at[1]!, at[2]!), 2);
      expect(color.map((v) => Math.round(v * 255))).toEqual([200, 100, 50]);
    }
  });

  it('does not depend on how the file stores the points', () => {
    const [plain, packed] = [model(ROOM), model(ROOM, true)];
    shadeCabin(plain, { rays: 60 });
    shadeCabin(packed, { rays: 60 });
    pieces(plain).forEach((p, k) => {
      if (!p.getMaterial()!.getName().startsWith('interior')) return;
      const [a, b] = [lit(p), lit(pieces(packed)[k]!)];
      expect(Math.abs(b.length - a.length), 'as many new corners, more or less').toBeLessThan(4);
      for (const i of [0, 1, 2, 3]) expect(Math.abs(b[i]!.share - a[i]!.share)).toBeLessThan(0.03);
    });
  });

  it('is worked out for each linked copy of a seat by itself', () => {
    const seat = (node: string, z: number): Piece => ({ material: 'interior_cloth', at: [-0.3, 0.3, z], u: [0, 0, 0.2], v: [0.6, 0, 0], node }); // facing up
    const shares = (linked: boolean) => {
      const doc = model([...ROOM, seat('front', 0.75), seat('rear', -0.95)]);
      const [front, rear] = ['front', 'rear'].map((name) => doc.getRoot().listNodes().find((n) => n.getName() === name)!);
      if (linked) rear!.setMesh(front!.getMesh()).setTranslation([0, 0, -1.7]); // as Alt+D stores them
      shadeCabin(doc);
      return [front, rear].map((n) => lit(n!.getMesh()!.listPrimitives()[0]!).reduce((sum, { share }, _, { length }) => sum + share / length, 0));
    };
    const [near, far] = shares(true);
    expect(near!).toBeGreaterThan(1.5 * far!);
    expect([near, far]).toEqual(shares(false).map((v) => expect.closeTo(v, 2)));
  });

  it('counts on the side that is in the light if a sheet is painted from both sides', () => {
    const lining = (bothSides: boolean, turned: boolean) => {
      const roof: Piece = { material: 'paint', at: [-1, 1.2, -1], u: [0, 0, 2], v: [2, 0, 0] };
      const [u, v] = [[1.4, 0, 0], [0, 0, 1.4]]; // facing down
      const doc = model([...ROOM.filter((_, k) => k !== 1), roof, { material: 'interior_lining', at: [-0.7, 1.19, -0.7], u: turned ? v! : u!, v: turned ? u! : v! }]);
      doc.getRoot().listMaterials().find((m) => m.getName() === 'interior_lining')!.setDoubleSided(bothSides);
      shadeCabin(doc, { rounds: 0 });
      return near(lit(named(doc, 'interior_lining')[0]!), 0.7, 1.19, -0.7);
    };
    const right = lining(false, false);
    expect(lining(false, true), 'one that shows its back to the cabin').toBeLessThan(0.7 * right);
    expect(lining(true, true)).toBeCloseTo(right, 2);
    expect(lining(true, false)).toBeCloseTo(right, 2);
  });

  it('comes in through every kind of glass, with an Alpha below 1 or with Transmission, but not through paint whose picture has an Alpha', () => {
    const floor = (change: (glass: Material, doc: Document) => void) => {
      const doc = model(ROOM);
      change(doc.getRoot().listMaterials().find((m) => m.getName() === 'glass')!.setAlphaMode('OPAQUE').setAlpha(1), doc);
      shadeCabin(doc, { rays: 60 });
      return near(lit(named(doc, 'interior')[0]!), 0, 0, 0);
    };
    const open = floor((glass) => glass.setAlphaMode('BLEND').setAlpha(0.4));
    expect(floor(() => {})).toBeLessThan(open / 2);
    expect(floor((glass) => glass.setAlphaMode('BLEND')), 'as Blender stores such paint').toBeLessThan(open / 2);
    expect(floor((glass) => glass.setAlpha(0.4)), 'as older versions of Blender store glass').toBe(open);
    expect(floor((glass, doc) => glass.setExtension('KHR_materials_transmission', doc.createExtension(KHRMaterialsTransmission).createTransmission().setTransmissionFactor(1)))).toBe(open);
  });

  it('reaches what hangs elsewhere, too, if its material says that it is inside', () => {
    const doc = model([...ROOM.map((p) => ({ ...p, node: p.material.startsWith('interior') ? 'cabin' : 'body' })),
      { material: 'interior_black', at: [-0.1, 0.6, 0.2], u: [0.2, 0, 0], v: [0, 0.2, 0], node: 'steering_wheel' }]);
    shadeCabin(doc);
    expect(pieces(doc, 'steering_wheel')[0]!.getAttribute('COLOR_0')!.getType()).toBe('VEC4');
  });

  it('reaches everything solid that hangs in the cabin, whatever its material is called, and is not taken in by names that Blender has changed', () => {
    const { at, u, v } = ROOM[0]!;
    const inside: Piece[] = [ROOM[1]!, ROOM[2]!, { material: 'Carpet', at, u, v }, { material: 'Gauge.002', at: [-0.1, 0.6, 0], u: [0.2, 0, 0], v: [0, 0.2, 0] }].map((p) => ({ ...p, node: 'Cabin.001' }));
    const doc = model([...ROOM.slice(3), ...inside]);
    expect(hasCabin(doc)).toBe(true);
    shadeCabin(doc);
    const type = (material: string, node?: string) => named(doc, material, node)[0]!.getAttribute('COLOR_0')!.getType();
    expect(['Carpet', 'Gauge.002', 'interior'].map((name) => type(name, 'Cabin.001'))).toEqual(['VEC4', 'VEC3', 'VEC4']);
    expect(type('paint')).toBe('VEC3');
    expect(hasCabin(model(ROOM.slice(3)))).toBe(false);
    const numbered = model(ROOM.map((p) => ({ ...p, material: p.material === 'interior' ? 'Interior.003' : p.material })));
    shadeCabin(numbered);
    expect(near(lit(named(numbered, 'Interior.003')[0]!), 0, 0, 0)).toBeGreaterThan(0.08);
  });

  it('is the same all round on a part that turns', () => {
    const rim: Piece[] = [0, 1, 2, 3].map((k) => {
      const a = (k * Math.PI) / 2;
      const [x, y] = [0.2 * Math.cos(a), 0.6 + 0.2 * Math.sin(a)];
      const [c, s] = [0.01 * Math.cos(a), 0.01 * Math.sin(a)];
      return { material: 'interior', at: [x, y, 0.2], u: [c, s, 0], v: [-s, c, 0], node: 'steering_wheel' };
    });
    // the node of a steering wheel has its origin on the axis
    const doc = model([...ROOM, ...rim]);
    const wheel = doc.getRoot().listNodes().find((n) => n.getName() === 'steering_wheel')!;
    for (const p of wheel.getMesh()!.listPrimitives()) {
      const at = p.getAttribute('POSITION')!;
      for (let k = 0; k < at.getCount(); k++) at.setElement(k, at.getElement(k, []).map((v, i) => v - [0, 0.6, 0.2][i]!));
    }
    wheel.setTranslation([0, 0.6, 0.2]);
    shadeCabin(doc);
    const shares = pieces(doc, 'steering_wheel').map((p) => lit(p)[0]!.share);
    expect(Math.max(...shares) - Math.min(...shares)).toBeLessThan(0.02);
  });

  it('is so too on what hangs on such a part, which stops no light', () => {
    const spoke = (node: string, y: number): Piece => ({ material: 'interior', at: [0, y, 0.6], u: [0.02, 0, 0], v: [0, 0.02, 0], node }); // facing the window
    const spokes = [...ROOM, spoke('low', 0.15), spoke('high', 1.05)]; // the first behind the parapet, the second above it
    const pad: Piece = { material: 'interior', at: [-1, 0.02, -1], u: [0, 0, 2], v: [2, 0, 0], node: 'pad' }; // a lid close above the floor
    const hang = (doc: Document, ...names: string[]) => {
      const find = (name: string) => doc.getRoot().listNodes().find((n) => n.getName() === name)!;
      const wheel = doc.createNode('Steering Wheel').setTranslation([0, 0.61, 0.6]);
      doc.getRoot().listScenes()[0]!.addChild(wheel);
      for (const name of names) wheel.addChild(find(name).setTranslation([0, -0.61, -0.6]));
      shadeCabin(doc);
      return doc;
    };
    const share = (doc: Document, node: string) => lit(pieces(doc, node)[0]!)[0]!.share;
    const [still, turning] = [hang(model(spokes)), hang(model(spokes), 'low', 'high')];
    expect(share(still, 'high')).toBeGreaterThan(1.3 * share(still, 'low'));
    expect(share(turning, 'high')).toBeCloseTo(share(turning, 'low'), 1.5);
    const floor = (doc: Document) => near(lit(named(doc, 'interior')[0]!), 0, 0, 0);
    expect(floor(hang(model([...ROOM, pad])))).toBeLessThan(0.7 * floor(still));
    expect(floor(hang(model([...ROOM, pad]), 'pad'))).toBeCloseTo(floor(still), 2);
  });
});

describe('the sun in a cabin', () => {
  /** The room from above as a vehicle somewhere on the map, heading some other way, with a steering wheel in it. */
  function vehicle(material = 'interior') {
    const object = new THREE.Group();
    object.position.set(120, 14, -300);
    object.rotation.set(0.03, 2.1, -0.04);
    const add = (name: string, geometry: THREE.BufferGeometry, look: THREE.MeshStandardMaterialParameters = {}) => {
      const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ name, ...look }));
      object.add(mesh);
      return mesh;
    };
    const wall = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    add(material, wall(2, 0.02, 2, 0, 0, 0)); // floor
    add('paint', wall(2, 0.02, 2, 0, 1.2, 0), { transparent: true }); // roof, with a picture whose Alpha is connected in Blender
    add('paint', wall(2, 1.2, 0.02, 0, 0.6, -1));
    add('glass', wall(2, 1.2, 0.02, 0, 0.6, 1), { transparent: true, opacity: 0.4 });
    add('paint', wall(2.2, 0.8, 4, 0, -0.5, 6)); // far ahead of the cabin, and low
    add('interior_far', wall(2, 1.2, 0.02, 0, 0.6, 0)).name = 'cabin_far'; // is never there together with the near one
    add('tyre', wall(0.2, 0.6, 0.6, 0.9, -0.2, 0.6)).name = 'wheel_fl';
    const wheel = add(material, new THREE.TorusGeometry(0.2 / 1.6, 0.02 / 1.6, 6, 12));
    wheel.name = 'steering_wheel';
    wheel.position.set(0, 0.6, 0.5);
    wheel.scale.setScalar(1.6); // a file may store the points in another unit
    object.updateMatrixWorld(true);
    return { object, views: { driver: new THREE.Vector3(0, 0.8, -0.3) } } as unknown as Vehicle & { object: THREE.Group };
  }
  /** Keeps what is painted: the vehicle as the sun sees it, and from which picture of that into which one the gaps are closed. */
  function card() {
    const painted: { stage: THREE.Scene; camera: THREE.OrthographicCamera; into: THREE.Texture }[] = [];
    const closed: { from: THREE.Texture; into: THREE.Texture }[] = [];
    let into: THREE.Texture;
    const gl = {
      state: { buffers: { depth: { getReversed: () => true } } }, getRenderTarget: () => null,
      setRenderTarget: (picture: THREE.WebGLRenderTarget | null) => { if (picture) into = picture.depthTexture!; },
      render: (stage: THREE.Scene, camera: THREE.OrthographicCamera) => {
        const { material } = stage.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
        if (material.name === 'CabinGaps') closed.push({ from: material.uniforms.seen!.value, into });
        else painted.push({ stage, camera, into });
      },
    } as unknown as THREE.WebGLRenderer;
    return { gl, painted, closed };
  }
  const SUN = new THREE.Vector3(-0.62, 0.62, 0.48).normalize();
  const looksFrom = (v: Vehicle, x: number, y: number, z: number) => {
    const eye = new THREE.PerspectiveCamera();
    eye.position.copy(v.object.localToWorld(new THREE.Vector3(x, y, z)));
    return eye;
  };
  /** Where the shader looks a place of the vehicle up in the picture: across, up, and depth from 1 near the sun to 0. */
  const onPicture = (v: Vehicle, x: number, y: number, z: number) => v.object.localToWorld(new THREE.Vector3(x, y, z)).applyMatrix4(cabinUniforms.cabinView.value);

  it('is looked up along its rays, wherever the vehicle is and whichever way it faces', () => {
    const v = vehicle();
    const { gl, painted } = card();
    const sun = new CabinSun();
    sun.carry(v);
    sun.prepare(gl, looksFrom(v, 0, 0.8, -0.3), SUN, 160);
    expect(painted.length).toBe(1);
    expect(cabinUniforms.cabinSeen.value).toBe(1);
    // the shadows of the world are asked about a place outside, in the second of their pictures, which covers from 11.2 to 44.8 m then
    const { x: sx, y: sy, z: sz, w } = cabinUniforms.cabinAway.value;
    expect(new THREE.Vector3(sx, sy, sz).normalize().dot(SUN)).toBeCloseTo(1, 5);
    expect(Math.hypot(sx, sy, sz), 'further than from one end to the other of what is inside').toBeGreaterThan(Math.hypot(2, 0.8, 2));
    expect(w).toBeGreaterThan(12);
    expect(w).toBeLessThan(40);
    const ray = SUN.clone().applyQuaternion(v.object.quaternion.clone().invert());
    for (const [x, y, z] of [[0, 0, 0], [0.9, 0.1, -0.9], [-0.9, 0.7, 0.9], [0.3, 0.6, 0.5]] as const) {
      const here = onPicture(v, x, y, z);
      for (const c of here.toArray()) {
        expect(c).toBeGreaterThan(0);
        expect(c).toBeLessThan(1);
      }
      const higher = onPicture(v, x + ray.x, y + ray.y, z + ray.z);
      expect([higher.x, higher.y]).toEqual([expect.closeTo(here.x, 5), expect.closeTo(here.y, 5)]);
      expect(higher.z, 'nearer to the sun').toBeGreaterThan(here.z + 0.05);
    }
  });

  it('has a picture that is just large enough for what is inside, whichever way the vehicle faces', () => {
    const v = vehicle();
    const { gl } = card();
    const sun = new CabinSun();
    sun.carry(v);
    // floor and steering wheel: from edge to edge and from 1 cm below the floor to the top of the rim
    const corners = [-1, 1].flatMap((x) => [-0.01, 0.82].flatMap((y) => [-1, 1].map((z) => [x, y, z] as const)));
    const rnd = random(4);
    for (let k = 0; k < 50; k++) {
      v.object.rotation.set(0.1 * rnd(), 6.3 * rnd(), 0.1 * rnd());
      v.object.updateMatrixWorld(true);
      sun.prepare(gl, looksFrom(v, 0, 0.8, -0.3), SUN);
      const places = corners.map((corner) => onPicture(v, ...corner));
      for (const axis of ['x', 'y'] as const) {
        const [from, to] = [Math.min(...places.map((p) => p[axis])), Math.max(...places.map((p) => p[axis]))];
        expect(from).toBeGreaterThan(0);
        expect(from).toBeLessThan(0.03);
        expect(to).toBeGreaterThan(0.9);
        expect(to).toBeLessThan(1);
      }
    }
  });

  it('has pixels that catch the same details in every frame of a bend: their grid turns round a place in front of the driver', () => {
    const v = vehicle();
    const { gl } = card();
    const sun = new CabinSun();
    sun.carry(v);
    const { x, y, z } = v.views.driver;
    /** Where a place so far from the driver's eyes falls on the picture, pixels. */
    const pixel = (right: number, up: number, ahead: number) => onPicture(v, x + right, y + up, z + ahead).multiplyScalar(1024);
    /** By how much of a pixel two places differ in how they lie between the pixels. */
    const shifted = (a: number, b: number) => Math.abs(a - b - Math.round(a - b));
    let [before, jumps] = [new THREE.Vector3(Infinity, 0, 0), 0];
    for (let k = 0; k < 200; k++) {
      v.object.rotation.set(0.03, 2.1 + (k * 0.1 * Math.PI) / 180, -0.04); // a tenth of a degree per frame
      v.object.updateMatrixWorld(true);
      sun.prepare(gl, looksFrom(v, 0, 0.8, -0.3), SUN);
      const middle = pixel(0, -0.35, 0.7);
      expect(Math.max(shifted(middle.x, 0), shifted(middle.y, 0)), `frame ${k}`).toBeLessThan(0.01);
      const vent = pixel(0.25, -0.4, 0.65);
      if (k && Math.max(shifted(vent.x, before.x), shifted(vent.y, before.y)) > 0.35) jumps++;
      before = vent;
    }
    expect(jumps, 'when the picture gets wider or narrower').toBeLessThan(5);
  });

  it('is stopped by everything solid near the cabin, but not by the windows', () => {
    const v = vehicle();
    const { gl, painted, closed } = card();
    const sun = new CabinSun();
    sun.carry(v);
    sun.prepare(gl, looksFrom(v, 0, 0.8, -0.3), SUN);
    expect(closed.map(({ from }) => from), 'nor does it get in through gaps as thin as a hair').toEqual([painted[0]!.into]);
    expect(cabinUniforms.cabinPicture.value).toBe(closed[0]!.into);
    const box = new THREE.Box3();
    let triangles = 0;
    for (const mesh of painted[0]!.stage.children as THREE.Mesh[]) {
      box.expandByObject(mesh);
      triangles += mesh.geometry.getIndex()!.count / 3;
    }
    expect(painted[0]!.stage.children.length, 'draw calls').toBe(2);
    expect(triangles).toBe(12 * 3 + 6 * 12 * 2); // floor, roof, back wall and the steering wheel
    expect(box.max.z).toBeLessThan(1.05); // neither the glass nor what is far ahead
  });

  it('is painted again when the vehicle or its steering wheel has turned, and not otherwise', () => {
    const v = vehicle();
    const { gl, painted } = card();
    const sun = new CabinSun();
    sun.carry(v);
    const eye = () => looksFrom(v, 0, 0.8, -0.3);
    const frames = (change: () => void) => {
      painted.length = 0;
      for (let k = 0; k < 10; k++) {
        change();
        sun.prepare(gl, eye(), SUN);
      }
      return painted.length;
    };
    expect(frames(() => {})).toBe(1);
    expect(frames(() => { v.object.position.x += 0.4; }), 'driving straight on').toBe(0);
    expect(frames(() => { v.object.rotation.y += 0.001; }), 'in a bend').toBe(10);
    expect(frames(() => { v.object.getObjectByName('steering_wheel')!.rotation.z += 0.02; }), 'steering').toBe(10);
    sun.forget();
    expect(frames(() => {}), 'after the graphics card has lost everything').toBe(1);
  });

  it('costs nothing from further away', () => {
    const v = vehicle();
    const { gl, painted } = card();
    const sun = new CabinSun();
    sun.carry(v);
    for (const [x, y, z, near, inside] of [[0, 0.8, -0.3, 1, 1], [0.9, 1, 0, 1, 1], [3, 1, 0, 1, 0], [0, 2, -7, 0, 0]] as const) {
      painted.length = 0;
      sun.prepare(gl, looksFrom(v, x, y, z), SUN.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), x + z)); // another place in the sky each time
      expect([painted.length, cabinUniforms.cabinSeen.value]).toEqual([near, near]);
      expect(cabinUniforms.cabinInside.value).toBe(inside);
      expect(Math.hypot(...cabinUniforms.cabinAway.value.toArray()) > 2).toBe(!!near);
    }
    const fine = new THREE.Group(); // comes and goes by itself, and so does its light
    fine.name = 'cabin';
    v.object.add(fine);
    sun.carry(v);
    for (const [ahead, visible] of [[-0.3, false], [-7, true]] as const) {
      fine.visible = visible;
      sun.prepare(gl, looksFrom(v, 0, 0.8, ahead), SUN);
      expect(cabinUniforms.cabinSeen.value).toBe(visible ? 1 : 0);
    }
    const other = vehicle('dull'); // a model without such materials
    sun.carry(other);
    sun.prepare(gl, looksFrom(other, 0, 0.8, -0.3), SUN);
    expect(cabinUniforms.cabinSeen.value).toBe(0);
  });

  it('goes on for the plain cabin where the world has no shadows, and fades out further away, if that one knows its daylight', () => {
    const v = vehicle();
    const { gl } = card();
    const sun = new CabinSun();
    const fine = new THREE.Group();
    fine.name = 'cabin';
    fine.visible = false;
    v.object.add(fine);
    const plain = v.object.getObjectByName('cabin_far') as THREE.Mesh;
    /** How much the picture counts for an eye so far in front of the vehicle, metres. */
    const seen = (ahead: number, shadows = 0) => {
      sun.carry(v);
      sun.prepare(gl, looksFrom(v, 0, 0.6, ahead), SUN, shadows);
      return cabinUniforms.cabinSeen.value;
    };
    expect(seen(5), 'it is lit like everything else').toBe(0);
    plain.geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(plain.geometry.getAttribute('position').count * 4), 4));
    expect(seen(5), 'where the fine one takes its place').toBe(1);
    expect(cabinUniforms.cabinInside.value).toBe(0);
    const [near, far] = [seen(5.5), seen(6)];
    expect(near).toBeLessThan(1);
    expect(near).toBeGreaterThan(far);
    expect(far).toBeGreaterThan(0);
    expect(seen(6.5), 'as far as the view from behind the car').toBe(0);
    expect(seen(5, 160), 'on Medium and High the shadows of the world do it').toBe(0);
    plain.visible = false;
    expect(seen(1.5), 'over the hood nothing of the inside can be seen').toBe(0);
  });

  it('gets into the shader of three.js at all the places that it needs', () => {
    const material = new THREE.MeshStandardMaterial({ name: 'interior_cloth' });
    expect(isInside(material)).toBe(true);
    expect(['gloss', 'interiors', 'my_interior'].some((name) => isInside(new THREE.MeshStandardMaterial({ name })))).toBe(false);
    lightCabin(material);
    const { version } = material;
    lightCabin(material);
    expect(material.version, 'done once').toBe(version);
    const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
    material.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, null!);
    expect(Object.keys(shader.uniforms)).toEqual(Object.keys(cabinUniforms));
    expect(shader.vertexShader).toMatch(/#include <shadowmap_vertex>[\s\S]*vCabin = \(cabinView/);
    const { fragmentShader } = shader;
    expect(fragmentShader).toMatch(/getSunLightInfo\( sunLight, directLight \);\s*if \(indoors\) directLight\.color \*= cabinSun\(share\);/);
    expect(fragmentShader.indexOf('bool indoors'), 'known before the first light').toBeLessThan(fragmentShader.indexOf('getSunLightInfo( sunLight, directLight )'));
    expect(fragmentShader.indexOf('irradiance = litBy(irradiance')).toBeGreaterThan(fragmentShader.indexOf('#include <lights_fragment_maps>'));
    expect(fragmentShader.indexOf('irradiance = litBy(irradiance')).toBeLessThan(fragmentShader.indexOf('#include <lights_fragment_end>'));
  });
});

describe('shade that is painted onto what lies deep in the open', () => {
  /** A gray floor, and two boards that stand on it a hand's breadth apart. */
  const floor = (size = 2): THREE.BufferGeometry => {
    const g = new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2);
    return g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(12).fill(0.5), 3));
  };
  const boards = [-0.06, 0.06].map((x) => new THREE.PlaneGeometry(2, 0.5).rotateY(Math.PI / 2).translate(x, 0.25, 0));
  const corners = (g: THREE.BufferGeometry) => Array.from({ length: g.getAttribute('position').count }, (_, k) => ({
    at: new THREE.Vector3().fromBufferAttribute(g.getAttribute('position'), k), gray: g.getAttribute('color').getX(k),
  }));

  it('leaves the color as it is where nothing stands in the way, and adds no triangles there', () => {
    const [plain] = shadedByHand([floor(0.3)], [floor(0.3)]);
    expect(corners(plain!)).toHaveLength(6);
    for (const { gray } of corners(plain!)) expect(gray).toBeGreaterThan(0.49);
  });

  it('is darkest in the slot between two boards and fades away from them', () => {
    const [dark] = shadedByHand([floor()], [floor(), ...boards], { strength: 0.8 });
    const mean = (near: number, far: number): number => {
      const list = corners(dark!).filter(({ at }) => Math.abs(at.x) >= near && Math.abs(at.x) <= far && Math.abs(at.z) < 0.6);
      expect(list.length, `corners from ${near} to ${far} m`).toBeGreaterThan(0);
      return list.reduce((sum, { gray }) => sum + gray, 0) / list.length;
    };
    expect(mean(0, 0.04)).toBeLessThan(0.25);
    expect(mean(0.1, 0.3)).toBeGreaterThan(mean(0, 0.04) + 0.05);
    expect(mean(0.8, 1)).toBeGreaterThan(mean(0.1, 0.3));
  });

  it('divides triangles without opening a crack: what was covered before is covered exactly once', () => {
    const [cut] = shadedByHand([floor()], [floor(), ...boards]);
    const list = corners(cut!).map(({ at }) => at);
    expect(list.length).toBeGreaterThan(60);
    let area = 0;
    const edges = new Map<string, number>();
    const name = (p: THREE.Vector3) => p.toArray().map((v) => Math.round(v * 1e5)).join();
    for (let k = 0; k < list.length; k += 3) {
      const [a, b, c] = [list[k]!, list[k + 1]!, list[k + 2]!];
      area += b.clone().sub(a).cross(c.clone().sub(a)).y / 2;
      for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
        const edge = [name(p), name(q)].sort().join(' ');
        edges.set(edge, (edges.get(edge) ?? 0) + 1);
      }
    }
    expect(area).toBeCloseTo(4, 4);
    // an edge with one triangle only lies on the rim: nowhere does a long edge meet two short ones
    for (const [edge, count] of edges) if (count === 1) expect(edge.split(' ').map((p) => p.split(',').map(Number)).every(([x, , z]) => Math.abs(x!) === 1e5 || Math.abs(z!) === 1e5), edge).toBe(true);
  });
});
