/** What the game puts right by itself in every model: names and glass. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { nameInBlender, plainName, putRight } from '../../src/assets/fromBlender';

/** An object as the loader makes it. Its name in Blender may have characters that three.js takes out. */
const object = (name: string, o: THREE.Object3D = new THREE.Object3D()) => {
  o.name = name.replace(/\s/g, '_').replace(/[[\].:/]/g, '');
  o.userData.name = name;
  return o;
};
const mesh = (look: THREE.MeshPhysicalMaterialParameters) => new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshPhysicalMaterial(look));

describe('names in a model', () => {
  it('are read without what Blender or its user has added', () => {
    for (const [said, meant] of [
      ['gauge', 'gauge'], ['gauge.001', 'gauge'], ['gauge.1042', 'gauge'], ['Wheel FL', 'wheel_fl'], ['Needle-Speed.012', 'needle_speed'], [' interior.cloth ', 'interior_cloth'],
      ['shared:rock', 'shared:rock'], ['lod0', 'lod0'], ['wheel_01', 'wheel_01'], ['', ''],
    ] as const) expect(plainName(said), said).toBe(meant);
  });

  it('are given to the objects that are meant, and the rest keeps its own', () => {
    const model = new THREE.Group();
    const [body, front, copy, needle] = ['Body', 'wheel_fl', 'wheel_fl.001', 'Needle Speed.003'].map((name) => object(name));
    model.add(body!, copy!, front!, needle!);
    expect(putRight(model, ['wheel_fl', 'needle_speed', 'cabin'])).toEqual(['cabin']);
    expect(model.getObjectByName('wheel_fl'), 'the one with the right name comes before its copy').toBe(front);
    expect(model.getObjectByName('needle_speed')).toBe(needle);
    expect([body!.name, copy!.name]).toEqual(['Body', 'wheel_fl001']);
    expect(nameInBlender(needle!), 'for messages').toBe('Needle Speed.003');
  });

  it('are not those of the meshes inside an object, whose pieces are called like them', () => {
    const model = new THREE.Group();
    const wheel = object('Cylinder');
    const [tire, rim] = [mesh({}), mesh({})];
    [tire!.name, rim!.name] = ['wheel_fl', 'wheel_fl_1'];
    model.add(wheel.add(tire!, rim!));
    expect(putRight(model, ['wheel_fl'])).toEqual(['wheel_fl']);
    expect(model.getObjectByName('wheel_fl')).toBeUndefined();
  });

  it('are put right in materials too, once for all parts that share one', () => {
    const lamp = mesh({ name: 'Brakelight.002' });
    const model = new THREE.Group().add(lamp, new THREE.Mesh(lamp.geometry, lamp.material));
    putRight(model, []);
    expect(lamp.material.name).toBe('brakelight');
  });
});

describe('glass in a model', () => {
  const after = (look: THREE.MeshPhysicalMaterialParameters) => {
    const part = mesh(look);
    putRight(new THREE.Group().add(part), []);
    return part.material;
  };

  it('made with Transmission becomes see-through, and hides the more the less light it lets through', () => {
    const [clear, tinted] = [0xffffff, 0x404040].map((color) => after({ color, transmission: 1, roughness: 0 }));
    for (const glass of [clear, tinted]) {
      expect([glass!.transmission, glass!.transparent, glass!.depthWrite]).toEqual([0, true, false]);
      expect(glass!.color.getHex(), 'nothing of it scatters light').toBe(0);
    }
    expect(clear!.opacity).toBeCloseTo(0.25, 5);
    expect(tinted!.opacity).toBeGreaterThan(0.5);
    expect(tinted!.opacity).toBeLessThan(0.9);
  });

  it('is see-through as soon as its Alpha is below 1, whatever an older version of Blender says about it', () => {
    expect(after({ opacity: 0.4, transparent: false }).transparent).toBe(true);
    expect(after({ opacity: 0.4, transparent: true }).opacity).toBe(0.4);
  });

  it('is nothing else: paint, leaves that are cut out, and a picture that says where the glass is', () => {
    expect(after({ opacity: 1 }).transparent).toBe(false);
    expect(after({ opacity: 0.9, alphaTest: 0.5 }).transparent).toBe(false);
    const pictured = after({ transmission: 1, transmissionMap: new THREE.Texture() });
    expect([pictured.transmission, pictured.transparent]).toEqual([1, false]);
  });
});
