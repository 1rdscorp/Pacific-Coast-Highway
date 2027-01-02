/** What is different about a car without a roof: rain and daylight get in, and whoever sits at the wheel can be seen from outside. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Bodywork } from '../../src/physics/Bodywork';
import { CabinSun } from '../../src/render/CabinSun';
import { CabGlass } from '../../src/vehicles/CabGlass';
import { cabinUniforms, lightCabin } from '../../src/vehicles/cabinLight';
import { CarModel } from '../../src/vehicles/CarModel';
import { OPEN_4X4 } from '../../src/vehicles/Open4x4';
import { SUV } from '../../src/vehicles/Suv';
import { topSide } from '../../src/vehicles/topSide';
import type { Vehicle } from '../../src/vehicles/Vehicle';
import { WET_GLSL } from '../../src/world/atmosphere/wet';
import { TestTrack } from '../../tools/car/TestTrack';
import { functionsOf } from './runShader';

const V = (...at: number[]) => new THREE.Vector3(...at as [number, number, number]);
/** A tub with two seats and a dashboard behind a windshield, and a driver. */
function tub() {
  const model = new THREE.Group();
  const add = (name: string, material: string, [w, h, d]: number[], [x, y, z]: number[], parent: THREE.Object3D = model) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(x!, y!, z!), new THREE.MeshStandardMaterial({ name: material }));
    mesh.name = name;
    parent.add(mesh);
  };
  add('body', 'paint', [1.8, 0.5, 4], [0, 0.8, 0]);
  model.add(new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.5).translate(0, 1.4, 0.5), new THREE.MeshStandardMaterial({ name: 'glass', transparent: true, opacity: 0.3 })));
  const cabin = new THREE.Group();
  cabin.name = 'cabin';
  model.add(cabin);
  add('seats', 'interior', [1.3, 0.5, 0.5], [0, 1.1, -0.4], cabin);
  add('dashboard', 'interior', [1.3, 0.2, 0.2], [0, 1.1, 0.35], cabin);
  add('driver', 'people', [0.5, 0.9, 0.4], [0.37, 1.3, -0.2]);
  return model;
}
const EYES = [0.37, 1.55, -0.1];

describe('a cabin that is open to the sky', () => {
  it('has no walls, so the rain falls into it, and its windshield is a window like any other', () => {
    const model = tub();
    const cabin = model.getObjectByName('cabin')!;
    const [open, closed] = [true, false].map((yes) => CabGlass.of(model, cabin, V(...EYES), undefined, yes)!);
    expect(open!.walls).toEqual([]);
    expect(closed!.walls.length).toBeGreaterThanOrEqual(6);
    expect(open!.panes.map(({ side }) => side)).toEqual(['front']);
  });

  it('is drawn for the view over the hood while any of it is in the picture, not only the windshield', () => {
    const shown = (open: boolean, from: THREE.Vector3, to: THREE.Vector3) => {
      const model = tub();
      const car = new CarModel(model, [], 0, undefined, { eyes: EYES, wipers: {} as never, open });
      const camera = new THREE.PerspectiveCamera(50, 16 / 9);
      camera.position.copy(from);
      camera.lookAt(to);
      camera.updateMatrixWorld();
      car.seenFrom(camera, 'hood');
      return model.getObjectByName('cabin')!.visible;
    };
    const ahead = [V(0, 1.5, 1), V(0, 1.4, 9)] as const;
    expect([shown(true, ...ahead), shown(false, ...ahead)]).toEqual([false, false]);
    const beside = [V(1.6, 1.2, 0), V(0, 1.1, -1.2)] as const; // past the edge of the windshield onto the seats
    expect([shown(true, ...beside), shown(false, ...beside)]).toEqual([true, false]);
  });

  it('throws the shadows of its seats onto the floor, which one with a roof does not need', () => {
    const casts = [true, false].map((open) => {
      const model = tub();
      new CarModel(model, [], 0, undefined, { eyes: EYES, wipers: {} as never, open });
      return model.getObjectByName('seats')!.castShadow;
    });
    expect(casts).toEqual([true, false]);
  });

  it('hides the driver from himself, and shows him to everybody else', () => {
    const model = tub();
    const car = new CarModel(model, [], 0, undefined, { eyes: EYES, wipers: {} as never, open: true });
    const seen = (['seat', 'outside', 'hood'] as const).map((from) => {
      car.seenFrom(new THREE.PerspectiveCamera(), from);
      return model.getObjectByName('driver')!.visible;
    });
    expect(seen).toEqual([false, true, true]);
  });
});

describe('light in the open', () => {
  /** The functions of the shader that the cabin gets, with these numbers from CabinSun. */
  const shader = (() => {
    const material = new THREE.MeshStandardMaterial({ name: 'interior' });
    lightCabin(material);
    const program = { uniforms: {}, vertexShader: THREE.ShaderChunk.meshphysical_vert, fragmentShader: THREE.ShaderChunk.meshphysical_frag } as unknown as THREE.WebGLProgramParametersWithUniforms;
    material.onBeforeCompile(program, null as never);
    return program.fragmentShader;
  })();
  const light = (numbers: { cabinOpen: number; cabinInside?: number; cabinDark?: number }) => functionsOf(shader.slice(0, shader.indexOf('vec3 instruments')), { cabinInside: 0, cabinDark: 0, ...numbers }) as unknown as {
    daylight(share: number): number; litBy(sky: number[], light: number): number[]; mixed(sky: number[]): number[];
  };
  const SKY = [0.5, 0.7, 1];

  it('a seat under the sky is as bright as the hood, by day and at night, for whoever sits on it and from outside', () => {
    for (const cabinInside of [0, 1]) {
      for (const cabinDark of [0, 1]) {
        const { daylight, litBy } = light({ cabinOpen: 1, cabinInside, cabinDark });
        litBy(SKY, daylight(1)).forEach((v, k) => expect(v / SKY[k]!).toBeCloseTo(1, 0.9));
      }
    }
  });

  it('a footwell is dark without a roof too', () => {
    const { daylight, litBy } = light({ cabinOpen: 1 });
    const [foot, seat] = [0.15, 0.95].map((share) => litBy(SKY, daylight(share))[1]!);
    expect(foot! / seat!).toBeLessThan(0.3);
    expect(foot).toBeGreaterThan(0);
  });

  it('with a roof everything is as it was: eyes get used to the shade, and the light in it has no colour', () => {
    const inside = light({ cabinOpen: 0, cabinInside: 1 });
    expect(inside.daylight(0.25)).toBeCloseTo(0.25 * 0.8 * 4.5, 6);
    expect(light({ cabinOpen: 0 }).daylight(0.25)).toBeCloseTo(0.25 * 0.8 * 1.8, 6);
    const night = light({ cabinOpen: 0, cabinInside: 1, cabinDark: 1 });
    expect(night.litBy(SKY, 0.5)[1]! / inside.litBy(SKY, 0.5)[1]!).toBeCloseTo(2.2, 6);
    const [r, , b] = inside.mixed(SKY) as [number, number, number];
    expect(b / r).toBeLessThan(1.15);
    const [r1, , b1] = light({ cabinOpen: 1 }).mixed(SKY) as [number, number, number];
    expect(b1 / r1).toBeCloseTo(2, 6);
  });

  it('rain wets the seats, but not what is under the dashboard, and nothing at all under a roof', () => {
    const begins = shader.indexOf('if (cabinOpen * wetNow.x > 0.0)');
    expect(begins, 'before the material is made from colour and roughness').toBeGreaterThan(0);
    expect(begins).toBeLessThan(shader.indexOf('#include <lights_physical_fragment>'));
    expect(shader.match(/wetNow/g)!.length, 'nowhere else').toBe(WET_GLSL.match(/wetNow/g)!.length + 2);
    const { smoothstep } = THREE.MathUtils;
    const [, from, to] = /reached = smoothstep\(([\d.]+), ([\d.]+), vColor\.a\)/.exec(shader)!.map(Number) as [number, number, number];
    expect([0.15, 0.95].map((share) => smoothstep(share, from, to))).toEqual([0, 1]);
    // so much that one sees it: a soaked seat is hardly more than half as bright as a dry one, and smooth enough to shine at its edges
    const number = (text: RegExp) => Number(text.exec(shader)![1]);
    expect(1 - number(/wetten\(diffuseColor\.rgb, roughnessFactor, ([\d.]+)/) * (1 - number(/colour \*= mix\(1\.0, ([\d.]+), porous/))).toBeLessThan(0.6);
    expect(number(/roughnessFactor = max\(roughnessFactor, ([\d.]+)\);\s*}\s*#include <lights_physical_fragment>/)).toBeLessThan(0.25);
  });

  it('belongs to the vehicle that one has', () => {
    const sun = new CabinSun();
    for (const open of [true, false]) {
      sun.carry({ object: tub(), open, views: { driver: V(...EYES) } } as unknown as Vehicle);
      expect(cabinUniforms.cabinOpen.value).toBe(Number(open));
    }
  });

  it('the driver throws a shadow onto his seat while he can be seen', () => {
    const object = tub();
    const painted: number[] = [];
    const gl = {
      state: { buffers: { depth: { getReversed: () => true } } }, getRenderTarget: () => null, setRenderTarget: () => {},
      render: (stage: THREE.Scene) => {
        const parts = stage.children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[];
        if (parts[0]!.material.name !== 'CabinGaps') painted.push(parts.filter((mesh) => mesh.visible).length);
      },
    } as unknown as THREE.WebGLRenderer;
    const sun = new CabinSun();
    sun.carry({ object, open: true, views: { driver: V(...EYES) } } as unknown as Vehicle);
    const eye = new THREE.PerspectiveCamera();
    eye.position.set(0.37, 1.6, -0.1);
    const look = (seen: boolean) => {
      object.getObjectByName('driver')!.visible = seen;
      sun.prepare(gl, eye, V(0.3, 0.9, 0.2).normalize());
      return painted.splice(0);
    };
    expect([look(true), look(true), look(false), look(false), look(true)]).toEqual([[2], [], [1], [], [2]]);
  });
});

describe('what moves under a 4x4, and whoever sits in it', () => {
  const object = new THREE.Group();
  const add = (name: string, material: string, at: number[]) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 1).translate(...at as [number, number, number]), new THREE.MeshStandardMaterial({ name: material }));
    mesh.name = name;
    object.add(mesh);
  };
  add('body', 'paint', [0, 1, 0]);
  add('underpinnings', 'fittings', [3, 1.2, 0]);
  add('driver', 'people', [6, 1.2, 0]);

  it('no drop of rain splashes on', () => {
    const places = topSide(object, 200);
    expect(places.length).toBeGreaterThan(300);
    for (let k = 0; k < places.length; k += 3) expect(Math.abs(places[k]!)).toBeLessThanOrEqual(0.5);
  });

  it('is not in the way of the sun in the cabin, but for the driver', () => {
    const stage: THREE.Object3D[] = [];
    const gl = { state: { buffers: { depth: { getReversed: () => true } } }, getRenderTarget: () => null, setRenderTarget: () => {}, render: (scene: THREE.Scene) => { stage.push(...scene.children); } };
    add('seats', 'interior', [3, 1, 0]);
    const sun = new CabinSun();
    sun.carry({ object, open: true, views: { driver: V(3, 1.5, 0) } } as unknown as Vehicle);
    const eye = new THREE.PerspectiveCamera();
    eye.position.set(3, 1.5, 0);
    sun.prepare(gl as unknown as THREE.WebGLRenderer, eye, V(0, 1, 0));
    const shapes = (stage as THREE.Mesh[]).filter((mesh) => mesh.geometry.getAttribute('position').count % 24 === 0);
    expect(shapes, 'the driver, and all that stands still').toHaveLength(2);
    expect(Math.max(...shapes.map((mesh) => mesh.geometry.getAttribute('position').count)), 'seats, and nothing of what lies above them under another name').toBe(24);
  });
});

describe('the bodywork of a 4x4 for signs and dust', () => {
  it.each([SUV, OPEN_4X4])('is two boxes about as large as it: $name', async (kind) => {
    const { car } = await TestTrack.create({ kind });
    const [body] = car.bodies;
    const { size, bodyAhead, centerOfMassHeight } = kind.numbers;
    const all = new THREE.Box3();
    for (const b of body!.parts!) all.expandByPoint(V(b.x - b.width / 2, b.y - b.height / 2, b.z - b.length / 2)).expandByPoint(V(b.x + b.width / 2, b.y + b.height / 2, b.z + b.length / 2));
    expect(body!.parts).toHaveLength(2);
    expect(Math.abs(all.max.x - all.min.x - size.width)).toBeLessThan(0.1);
    expect(Math.abs(all.max.z - all.min.z - size.length)).toBeLessThan(0.12);
    expect(Math.abs((all.max.z + all.min.z) / 2 - body!.middle.z)).toBeLessThan(0.08);
    expect(Math.abs(all.max.y + centerOfMassHeight - size.height)).toBeLessThan(0.06);
    expect(body!.wheels).toHaveLength(4);
    expect(bodyAhead).toBeLessThan(0);
    // a post that falls onto the hood of a 4x4 lies there, and does not sink into it as into the cabin of a low car
    const work = new Bodywork(body!);
    work.follow({ toMapX: (x: number) => x, toMapZ: (z: number) => z } as never);
    /** How high above the road something comes to lie that falls onto it so far ahead of its centre of mass. */
    const over = (ahead: number) => {
      const { x, y, z } = work.middle;
      let up = 2;
      while (work.distance(x, y + up, z + ahead - body!.middle.z, V(0, 0, 0)) > 0) up -= 0.01;
      return body!.middle.y + up + centerOfMassHeight;
    };
    expect(over(1.5)).toBeGreaterThan(1.05);
    expect(over(1.5)).toBeLessThan(1.3);
    expect(over(-1)).toBeGreaterThan(1.6);
  });
});
