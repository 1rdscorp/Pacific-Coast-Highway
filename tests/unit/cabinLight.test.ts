/** Light inside a cabin: what the tools work out when a model is made, and what the game makes of it. */
import { Document, type Node, type Primitive } from '@gltf-transform/core';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { CabinSun } from '../../src/render/CabinSun';
import { cabinUniforms, isInside, lightCabin } from '../../src/vehicles/cabinLight';
import type { Vehicle } from '../../src/vehicles/Vehicle';

let shadeCabin: (doc: Document, options?: Record<string, number>) => number;
beforeAll(async () => { ({ shadeCabin } = await import(new URL('../../tools/models/shared/bake.mjs', import.meta.url).href)); });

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
      ?? doc.createMaterial(material).setAlphaMode(material === 'glass' ? 'BLEND' : 'OPAQUE');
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
});

describe('the sun in a cabin', () => {
  /** The room from above as a vehicle somewhere on the map, heading some other way, with a steering wheel in it. */
  function vehicle(material = 'interior') {
    const object = new THREE.Group();
    object.position.set(120, 14, -300);
    object.rotation.set(0.03, 2.1, -0.04);
    const add = (name: string, geometry: THREE.BufferGeometry, transparent = false) => {
      const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ name, transparent }));
      object.add(mesh);
      return mesh;
    };
    const wall = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    add(material, wall(2, 0.02, 2, 0, 0, 0)); // floor
    add('paint', wall(2, 0.02, 2, 0, 1.2, 0)); // roof
    add('paint', wall(2, 1.2, 0.02, 0, 0.6, -1));
    add('glass', wall(2, 1.2, 0.02, 0, 0.6, 1), true);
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
  /** Counts what is painted. */
  function card() {
    const painted: { stage: THREE.Scene; camera: THREE.OrthographicCamera }[] = [];
    const gl = {
      state: { buffers: { depth: { getReversed: () => true } } }, getRenderTarget: () => null, setRenderTarget: () => {},
      render: (stage: THREE.Scene, camera: THREE.OrthographicCamera) => { painted.push({ stage, camera }); },
    } as unknown as THREE.WebGLRenderer;
    return { gl, painted };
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
    for (const [x, y, z] of [[0, 0, 0], [0.9, 0.1, -0.9], [-0.9, 1.1, 0.9], [0.3, 0.6, 0.5]] as const) {
      const here = onPicture(v, x, y, z);
      for (const c of here.toArray()) {
        expect(c).toBeGreaterThan(0.02);
        expect(c).toBeLessThan(0.98);
      }
      const higher = onPicture(v, x + ray.x, y + ray.y, z + ray.z);
      expect([higher.x, higher.y]).toEqual([expect.closeTo(here.x, 5), expect.closeTo(here.y, 5)]);
      expect(higher.z, 'nearer to the sun').toBeGreaterThan(here.z + 0.05);
    }
  });

  it('is stopped by everything solid near the cabin, but not by the windows', () => {
    const v = vehicle();
    const { gl, painted } = card();
    const sun = new CabinSun();
    sun.carry(v);
    sun.prepare(gl, looksFrom(v, 0, 0.8, -0.3), SUN);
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

  it('costs nothing from further away, where everything is lit as it always was', () => {
    const v = vehicle();
    const { gl, painted } = card();
    const sun = new CabinSun();
    sun.carry(v);
    for (const [x, y, z, near, inside] of [[0, 0.8, -0.3, 1, 1], [0.9, 1, 0, 1, 1], [3, 1, 0, 1, 0], [0, 2, -7, 0, 0]] as const) {
      painted.length = 0;
      sun.prepare(gl, looksFrom(v, x, y, z), SUN.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), x + z)); // another place in the sky each time
      expect([painted.length, cabinUniforms.cabinSeen.value]).toEqual([near, near]);
      if (near) expect(cabinUniforms.cabinInside.value).toBe(inside);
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
    expect(fragmentShader).toMatch(/getSunLightInfo\( sunLight, directLight \);\s*directLight\.color \*= cabinSun\(\);/);
    expect(fragmentShader.indexOf('irradiance = mixed(irradiance)')).toBeGreaterThan(fragmentShader.indexOf('#include <lights_fragment_maps>'));
    expect(fragmentShader.indexOf('irradiance = mixed(irradiance)')).toBeLessThan(fragmentShader.indexOf('#include <lights_fragment_end>'));
  });
});
