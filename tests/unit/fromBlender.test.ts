/** What the game puts right by itself in every model: names, glass, and what an armature carries. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { isGlass, nameInBlender, plainName, putRight } from '../../src/assets/fromBlender';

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

  it('of links and arms may end in any word too, and do not count as wipers', () => {
    const parts = ['Link Shaft.001', 'Arm Upper FL'].map((name) => object(name));
    expect(putRight(new THREE.Group().add(...parts), ['arm_lower_fl', 'wiper_left'])).toEqual(['wiper_left']);
    expect(parts.map((o) => o.name)).toEqual(['link_shaft', 'arm_upper_fl']);
  });

  it('of wipers may end in any word, and one is enough', () => {
    const wanted = ['wiper_left', 'wiper_right'];
    for (const names of [['Wiper Middle'], ['wiper_single.001'], ['WIPER-LEFT', 'wiper_left.001', 'Wiper_Third']]) {
      const wipers = names.map((name) => object(name));
      expect(putRight(new THREE.Group().add(...wipers), wanted), names.join()).toEqual([]);
      expect(wipers.map((o) => o.name)).toEqual(names.map(plainName));
    }
    // a mesh of that name in another object is none, and neither is something that only sounds like one
    const [other, piece] = [object('Hood'), mesh({})];
    piece.name = 'wiper_left';
    expect(putRight(new THREE.Group().add(other.add(piece), object('Wipers')), wanted)).toEqual(wanted);
    expect(piece.name).toBe('');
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

describe('what an armature carries', () => {
  it('has the shape that its bones give it, hangs where it did, and goes with the vehicle', () => {
    // an armature that is moved and turned, with a bone that is turned some more since the box was bound to it
    const [model, rig, bone] = [new THREE.Group(), object('Rig'), new THREE.Bone()];
    rig.position.set(1, 0, 2);
    rig.rotation.y = 0.4;
    model.add(rig.add(bone));
    model.updateMatrixWorld(true);
    const box = new THREE.BoxGeometry(1, 2, 3).toNonIndexed();
    const corners = box.getAttribute('position').count;
    box.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(4 * corners), 4));
    box.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: 4 * corners }, (_, k) => Number(k % 4 === 0)), 4));
    const bound = object('Body', new THREE.SkinnedMesh(box, new THREE.MeshStandardMaterial({ name: 'paint' }))) as THREE.SkinnedMesh;
    const handle = object('Handle');
    rig.add(bound.add(handle));
    bound.position.set(0, 5, 0); // such a mesh is where its bones are, wherever its own place is
    bound.bind(new THREE.Skeleton([bone]), new THREE.Matrix4());
    bone.rotation.x = 0.7;
    model.updateMatrixWorld(true);
    const place = (mesh: THREE.Mesh, k: number) => mesh.localToWorld(mesh.getVertexPosition(k, new THREE.Vector3()));
    const wanted = Array.from({ length: corners }, (_, k) => place(bound, k));

    putRight(model, []);
    const body = model.getObjectByName('Body') as THREE.Mesh;
    expect(body).not.toBeInstanceOf(THREE.SkinnedMesh);
    expect([body.parent, handle.parent, nameInBlender(body), (body.material as THREE.Material).name]).toEqual([rig, body, 'Body', 'paint']);
    expect(Object.keys(body.geometry.attributes).sort()).toEqual(['normal', 'position', 'uv']);
    model.updateMatrixWorld(true);
    wanted.forEach((at, k) => expect(place(body, k).distanceTo(at)).toBeLessThan(1e-5));
    // the light follows the shape
    const triangle = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(body.geometry.getAttribute('position'), k));
    expect(new THREE.Vector3().fromBufferAttribute(body.geometry.getAttribute('normal'), 0).angleTo(new THREE.Triangle(...triangle as [THREE.Vector3, THREE.Vector3, THREE.Vector3]).getNormal(new THREE.Vector3()))).toBeLessThan(1e-5);
    model.position.x = 100;
    model.updateMatrixWorld(true);
    wanted.forEach((at, k) => expect(place(body, k).x).toBeCloseTo(at.x + 100, 4));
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
    expect(isGlass(after({ opacity: 0.4 }))).toBe(true);
    for (const look of [{}, { transparent: true }, { opacity: 0.9, alphaTest: 0.5 }]) expect(isGlass(after(look))).toBe(false);
    expect(after({ opacity: 1 }).transparent).toBe(false);
    expect(after({ opacity: 0.9, alphaTest: 0.5 }).transparent).toBe(false);
    const pictured = after({ transmission: 1, transmissionMap: new THREE.Texture() });
    expect([pictured.transmission, pictured.transparent]).toEqual([1, false]);
  });

  it('is not what has a picture with an Alpha: whatever there is of that hides what is behind it, and it keeps its soft edges', () => {
    // three.js gives this to everything that Blender calls see-through
    const paint = after({ map: new THREE.Texture(), transparent: true, depthWrite: false, side: THREE.DoubleSide });
    expect(paint).toMatchObject({ transparent: true, depthWrite: true, forceSinglePass: true });
    expect(paint.alphaTest, 'where there is nothing it hides nothing').toBeGreaterThan(0);
    expect(paint.alphaTest).toBeLessThan(0.05);
  });
});
