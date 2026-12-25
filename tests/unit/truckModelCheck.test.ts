import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { describe, expect, it, vi } from 'vitest';
import { putRight } from '../../src/assets/fromBlender';
import type { ModelLibrary } from '../../src/assets/ModelLibrary';
import { PHYSICS } from '../../src/config/physics';
import { FloatingOrigin } from '../../src/core/origin';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { whatIsWrong } from '../../src/vehicles/checkModel';
import { plainTractor, plainTrailer, tractorPlan, trailerPlan } from '../../src/vehicles/plainTruck';
import { createTruck } from '../../src/vehicles/Truck';
import type { Ground } from '../../src/map/Ground';
import { readBytes } from './helpers';
import { isPlaceholder } from './ownModel';

/** A truck or trailer that fits, with nothing but what the guide in docs/MODELS.md asks for. */
const good = (plain: () => THREE.Group) => {
  const model = plain();
  const body = new THREE.Group();
  body.name = 'body';
  body.add(...model.children.filter((c) => !c.name));
  return model.add(body);
};
const wrong = (plain: () => THREE.Group, plan: ReturnType<typeof tractorPlan>, spoil: (model: THREE.Group) => void) => {
  const model = good(plain);
  spoil(model);
  return whatIsWrong(model, plan);
};

describe('a mistake in a model of the truck', () => {
  const tractor = (spoil: (model: THREE.Group) => void) => wrong(plainTractor, tractorPlan(), spoil);
  const trailer = (spoil: (model: THREE.Group) => void) => wrong(plainTrailer, trailerPlan(), spoil);

  it('is not found where there is none', () => {
    expect(tractor(() => {})).toBeNull();
    expect(trailer(() => {})).toBeNull();
  });

  it('is named in words that help', () => {
    expect(tractor((m) => { m.getObjectByName('wheel_ml')!.name = 'wheel_ml.001'; })).toMatch(/^Your truck model has no object called wheel_ml\. .*wheel_fl, wheel_fr, wheel_ml, wheel_mr, wheel_rl and wheel_rr/);
    expect(trailer((m) => { m.getObjectByName('wheel_rr')!.name = 'Cube'; })).toMatch(/^Your trailer model has no object called wheel_rr\./);
    const { wheelbase, fifthWheel } = PHYSICS.truck;
    // half way between the axles, as in a car
    expect(tractor((m) => { m.position.z = fifthWheel.ahead - wheelbase / 2; })).toMatch(/^The origin of your truck model is 2\.7 m off: it belongs on the ground, exactly under the kingpin\./);
    expect(trailer((m) => { m.position.z = 1; })).toMatch(/^The origin of your trailer model is 1\.0 m off/);
    for (const say of [tractor, trailer]) {
      expect(say((m) => { m.rotation.y = Math.PI; })).toMatch(/faces backwards/);
      expect(say((m) => { m.scale.x = -1; })).toMatch(/^Left and right are swapped .*wheel_fl and .*wheel_rl belong on the left/);
      expect(say((m) => m.scale.setScalar(0.01))).toMatch(/cm long, but the settings say/);
      expect(say((m) => { m.position.y = -0.5; })).toMatch(/50 cm too low/);
    }
    expect(tractor((m) => { m.getObjectByName('wheel_rr')!.position.z -= 0.3; })).toMatch(/^Your truck's wheel_rr is 30 cm away.*wheelbase, tandem, track and fifthWheel under truck/);
  });

  it('is not blamed on the origin when the model only has another wheelbase', () => {
    for (const longer of [-0.6, -0.2, 0.2, 0.4, 0.9]) {
      const said = tractor((m) => { for (const w of ['wheel_fl', 'wheel_fr']) m.getObjectByName(w)!.position.z += longer; });
      expect(said, `${longer} m`).toMatch(new RegExp(`^Your truck's wheel_fl is ${Math.abs(longer * 100).toFixed(0)} cm away.* or make wheelbase`));
      const both = tractor((m) => { m.position.z = 2; for (const w of ['wheel_fl', 'wheel_fr']) m.getObjectByName(w)!.position.z += longer; });
      expect(both, `${longer} m, and the origin`).toMatch(/^The origin of your truck model/);
    }
  });

  it.runIf(isPlaceholder('tractor'))('is found when a wheel has another name in Blender, even if the mesh inside it still has the right one', async () => {
    vi.stubGlobal('self', globalThis); // the loader looks for a browser, then does without the pictures
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const file = readBytes(`${__dirname}/../../public/models/vehicles/tractor.glb`);
    const model = (await new GLTFLoader().parseAsync(file.slice().buffer, '')).scene;
    putRight(model, ['wheel_ml']);
    expect(whatIsWrong(model, tractorPlan())).toBeNull();
    const wheel = model.getObjectByName('wheel_ml')!;
    expect(wheel.children.length, 'a wheel of several materials').toBeGreaterThan(1);
    wheel.name = wheel.userData.name = 'Cylinder';
    wheel.children[0]!.name = 'wheel_ml';
    expect(putRight(model, ['wheel_ml'])).toEqual(['wheel_ml']);
    expect(whatIsWrong(model, tractorPlan())).toMatch(/^Your truck model has no object called wheel_ml\./);
  });

  it('is shown to the player, and the truck drives anyway', async () => {
    const origin = new FloatingOrigin();
    const said: string[] = [];
    const truck = await createTruck(await PhysicsWorld.create(origin), {
      scene: new THREE.Scene(), origin, ground: { sample: () => null } as unknown as Ground,
      models: { get: async (id: string) => (id === 'trailer' ? good(plainTrailer) : new THREE.Group()), complain: (m: string) => said.push(m) } as unknown as ModelLibrary,
    }, 'full');
    expect(said).toEqual([expect.stringMatching(/^The game cannot find the wheels of your truck model\. /)]);
    truck.place(0, 0, 0, 0);
    truck.present(1);
  });

  it('in both models is told in one message, because a second one would wipe out the first', async () => {
    const origin = new FloatingOrigin();
    const said: string[] = [];
    await createTruck(await PhysicsWorld.create(origin), {
      scene: new THREE.Scene(), origin, ground: { sample: () => null } as unknown as Ground,
      models: { get: async () => new THREE.Group(), complain: (m: string) => said.push(m) } as unknown as ModelLibrary,
    }, 'full');
    expect(said).toEqual([expect.stringMatching(/wheels of your truck model\. .* wheels of your trailer model\. /)]);
  });
});
