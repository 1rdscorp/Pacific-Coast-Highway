/** What the place of a thing in the model of a vehicle says about it: whether it is inside, which mirror it is, which side of a window is seen. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { prepareModel, SPECIAL } from '../../src/vehicles/prepareModel';

type Part = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
const material = (name: string, transparent = false) => new THREE.MeshStandardMaterial({ name, transparent, side: THREE.DoubleSide });
const pane = (look: THREE.MeshStandardMaterial, at: readonly [number, number, number]) => {
  const part = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.1), look);
  part.position.set(...at);
  return part as Part;
};
const named = <T extends THREE.Object3D>(name: string, o: T): T => Object.assign(o, { name, userData: { name } });
const parts = (model: THREE.Object3D) => {
  const list: Part[] = [];
  model.traverse((o) => { if (o instanceof THREE.Mesh) list.push(o as Part); });
  return list;
};

describe('the cabin of a model', () => {
  it('has the light of a cabin on everything that is solid, whatever it is called, but for what has a light of its own', () => {
    const [cloth, paint, glass, gauge, display, mirror, housing, leather] = [material('cloth'), material('paint'), material('window', true), material('gauge_red'), material('display'), material('mirror'),
      material('mirror_housing'), material('interior_leather')];
    const inside = [cloth, paint, glass, gauge, display, mirror, housing, leather].map((look) => pane(look!, [0, 1, 0]));
    const outside = pane(paint!, [0, 0.5, 2]);
    const model = new THREE.Group().add(named('cabin', new THREE.Group()).add(...inside), outside);
    prepareModel('sedan', model);
    expect(inside.map((part) => part.material.name)).toEqual(
      ['interior_cloth', 'interior_paint', 'window', 'gauge_red', 'display', 'mirror_inside', 'interior_mirror_housing', 'interior_leather']);
    expect(outside.material, 'the same paint outside stays as it is').toBe(paint);
    expect([inside[7]!.material, inside[0]!.material]).toEqual([leather, expect.not.objectContaining({ uuid: cloth!.uuid })]);
  });

  it('knows the same special names as the tool that works out the light', async () => {
    const bake = (await import(new URL('../../tools/models/shared/bake.mjs', import.meta.url).href)) as { SPECIAL: RegExp };
    for (const name of ['gauge', 'gauge_red', 'display', 'screen', 'plate', 'brakelight', 'markerlight', 'indicator_left', 'mirror_inside', 'mirror_left_wide', 'mirror_right_hood',
      'screen_frame', 'mirror_housing', 'plates', 'cloth', 'interior', 'displays', 'brakelights']) expect(bake.SPECIAL.test(name), name).toBe(SPECIAL.test(name));
  });
});

describe('mirrors of a model', () => {
  const glasses = (model: THREE.Object3D) => Object.fromEntries(parts(model).map((part) => {
    part.geometry.computeBoundingBox();
    const box = new THREE.Box3();
    const at = part.geometry.getAttribute('position');
    const index = part.geometry.getIndex()!;
    for (let k = 0; k < index.count; k++) box.expandByPoint(part.localToWorld(new THREE.Vector3().fromBufferAttribute(at, index.getX(k))));
    return [part.material.name, box.getCenter(new THREE.Vector3()).toArray().map((v) => Math.round(v * 100) / 100)];
  }));

  it('belong to the side on which they hang, whatever their material is called', () => {
    const [one, swapped] = [material('mirror'), material('mirror_left')];
    const car = new THREE.Group().add(pane(one, [0.9, 1, 0.4]), pane(one, [-0.9, 1, 0.4]), pane(one, [0.02, 1.3, 0.4]));
    prepareModel('sedan', car);
    expect(glasses(car)).toEqual({ mirror_left: [0.9, 1, 0.4], mirror_right: [-0.9, 1, 0.4], mirror_inside: [0.02, 1.3, 0.4] });
    const other = new THREE.Group().add(pane(swapped, [0.9, 1, 0.4]), pane(swapped, [-0.9, 1, 0.4]));
    prepareModel('sedan', other);
    expect(Object.keys(glasses(other))).toEqual(['mirror_left', 'mirror_right']);
    const truck = new THREE.Group().add(...['mirror', 'mirror_wide', 'mirror_hood'].flatMap((name, k) => [1.4, -1.4].map((x) => pane(material(name), [x, 2, 5 + k]))));
    prepareModel('tractor', truck);
    expect(Object.keys(glasses(truck)).sort()).toEqual(['mirror_left', 'mirror_left_hood', 'mirror_left_wide', 'mirror_right', 'mirror_right_hood', 'mirror_right_wide']);
  });

  it('are taken apart if a Mirror modifier has made both of them in one mesh', () => {
    const [left, right] = [0.9, -0.9].map((x) => new THREE.PlaneGeometry(0.2, 0.1).translate(x, 1, 0.4));
    const both = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) {
      const [a, b] = [left!, right!].map((g) => g.getAttribute(name));
      both.setAttribute(name, new THREE.Float32BufferAttribute([...a!.array, ...b!.array], a!.itemSize));
    }
    both.setIndex([...left!.getIndex()!.array, ...Array.from(right!.getIndex()!.array, (k) => k + 4)]);
    const car = new THREE.Group().add(new THREE.Mesh(both, material('mirror_right')).add(named('arm', new THREE.Object3D())));
    prepareModel('sedan', car);
    expect(glasses(car)).toEqual({ mirror_left: [0.9, 1, 0.4], mirror_right: [-0.9, 1, 0.4] });
    let arms = 0;
    car.traverse((o) => { if (o.name === 'arm') arms++; });
    expect(arms, 'what hangs on it is there once').toBe(1);
  });
});

describe('windows of a model', () => {
  it('are painted only for those outside, whichever way round they were made and mirrored', () => {
    const [x, y, z] = PHYSICS.sedan.views.driver as [number, number, number];
    const glass = material('window', true);
    const shape = new THREE.PlaneGeometry(0.4, 0.3);
    const model = new THREE.Group();
    for (const [dx, dz, turn] of [[0.6, 0, Math.PI / 2], [-1, 0, Math.PI / 2], [0, 0.8, 0], [0, -1.4, 0], [0.6, 0, -Math.PI / 2], [0, 0.8, Math.PI]] as const) {
      for (const mirrored of [1, -1]) {
        const window = new THREE.Mesh(shape, glass);
        window.position.set(x + dx, y, z + dz);
        window.rotation.y = turn;
        window.scale.x = mirrored;
        model.add(window);
      }
    }
    prepareModel('sedan', model);
    model.updateMatrixWorld(true);
    const eyes = new THREE.Vector3(x, y, z);
    const list = parts(model);
    expect(list.length).toBe(12);
    const ray = new THREE.Raycaster();
    for (const window of list) {
      expect(window.material.side).toBe(THREE.FrontSide);
      const at = window.position;
      const way = at.clone().sub(eyes).normalize();
      ray.set(eyes, way);
      expect(ray.intersectObject(window).length, 'from the seat').toBe(0);
      ray.set(at.clone().add(way), way.clone().negate());
      expect(ray.intersectObject(window).length, 'from outside').toBeGreaterThan(0);
    }
    expect(shape.getIndex()!.array[1], 'the shape that they share stays as it was').toBe(new THREE.PlaneGeometry(0.4, 0.3).getIndex()!.array[1]);
  });
});

describe('the display and the screen of a model', () => {
  it('may have their name on the object, unless a material has it', () => {
    const [display, screen, frame] = [named('Display.001', pane(material('black_glass'), [0.4, 1, 0.6])), pane(material('screen'), [0, 1, 0.6]), named('screen', pane(material('plastic'), [0, 1, 0.61]))];
    const model = new THREE.Group().add(display, screen, frame);
    prepareModel('sedan', model);
    expect([display, screen, frame].map((part) => part.material.name)).toEqual(['display', 'screen', 'plastic']);
  });
});
