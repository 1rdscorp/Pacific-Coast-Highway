/** What the models of the truck show of its physics: wheels that roll, legs that go down, lamps that light, brakes that get hot. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { plainTractor, plainTrailer } from '../../src/vehicles/plainTruck';
import { REAL, TestTrack } from '../../tools/car/TestTrack';

const { legs } = PHYSICS.trailer;

/** Grey boxes on wheels, with lamps on them. `change` may put the trailer together in another way. */
async function dressed(change: (trailer: THREE.Object3D) => void = () => {}) {
  const lamp = (model: THREE.Object3D, name: string) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial({ name, color: 0x880000 }));
    mesh.position.y = 1;
    model.add(mesh);
    return mesh.material;
  };
  const [tractor, trailer] = [plainTractor(), plainTrailer()];
  const lamps = { tractor: lamp(tractor, 'brakelight'), trailer: lamp(trailer, 'brakelight'), reversing: lamp(tractor, 'reverselight') };
  change(trailer);
  const t = await TestTrack.truck('full', {}, { tractor, trailer });
  /** Draws the truck as it is, and tells which lamps glow. */
  const look = () => {
    t.car.present(1);
    for (const { lamps: own } of t.car.bodies) own!.shine(1, 'off', false, 1);
    for (const model of [tractor, trailer]) model.updateWorldMatrix(true, true);
    return Object.entries(lamps).filter(([, m]) => m.emissiveIntensity > 2).map(([name]) => name).join();
  };
  /** How high the feet of the trailer's legs are above the road, metres. */
  const feet = () => {
    look();
    return new THREE.Box3().setFromObject(trailer.getObjectByName('landing_gear')!).min.y;
  };
  return { t, tractor, trailer, look, feet };
}

describe('the truck you see', () => {
  it('stands its trailer on its legs when it lets go of it, and pulls them up again, whatever they hang on in the model', async () => {
    /** On something that is turned, and stretched in one direction, as a cube in Blender that was made the body of a van. */
    const elsewhere = (trailer: THREE.Object3D) => {
      const body = new THREE.Group();
      body.position.set(0, 2.6, -7);
      body.rotation.x = Math.PI / 2;
      body.scale.set(2.6, 16, 2.9);
      trailer.add(body);
      trailer.updateMatrixWorld(true);
      body.attach(trailer.getObjectByName('landing_gear')!);
    };
    for (const change of [undefined, elsewhere]) {
      const { t, feet } = await dressed(change);
      t.run(1);
      const floor = PHYSICS.trailer.floor - legs.raised;
      expect(feet()).toBeCloseTo(floor, 1);
      t.car.command('trailer');
      t.run(legs.seconds / 2);
      expect(feet()).toBeLessThan(floor - 0.1);
      expect(feet()).toBeGreaterThan(0.1);
      t.run(legs.seconds);
      expect(t.car.dash.truck.trailer).toBe('off');
      expect(Math.abs(feet()), 'on the road').toBeLessThan(0.03);
      t.put();
      expect(feet()).toBeCloseTo(floor, 1);
    }
  });

  it('rolls on all its wheels, and lights its lamps in front and behind', async () => {
    const { t, tractor, trailer, look } = await dressed();
    t.put(5);
    t.run(0.3);
    expect(look()).toBe('');
    /** Where the top of a wheel has gone. */
    const tops = () => [tractor, trailer].flatMap((model) => ['fl', 'fr', 'ml', 'mr', 'rl', 'rr'].flatMap((name) => {
      const wheel = model.getObjectByName(`wheel_${name}`);
      return wheel ? [new THREE.Vector3(0, 1, 0).transformDirection(wheel.matrixWorld)] : [];
    }));
    const before = tops();
    expect(before).toHaveLength(10);
    t.run(0.1); // half a metre, a sixth of a turn
    look();
    tops().forEach((top, i) => expect(top.angleTo(before[i]!), `wheel ${i}`).toBeGreaterThan(0.5));
    Object.assign(t.input, { brake: 1 });
    t.run(0.3);
    expect(look()).toBe('tractor,trailer');
    t.run(5);
    t.input.brake = 0;
    t.run(0.5);
    expect(look()).not.toContain('reversing');
    t.input.brake = 1; // pressed again after stopping
    t.run(3);
    expect(t.car.dash.selector).toBe('R');
    expect(look()).toContain('reversing');
    t.put();
    t.run(1);
    t.car.command('trailer');
    t.run(legs.seconds + 1);
    Object.assign(t.input, REAL);
    t.until(() => t.mph > 3, 20, () => { t.input.throttle = 0.5; });
    Object.assign(t.input, { throttle: 0, brake: 0.5 });
    t.run(0.3);
    expect(look(), 'the trailer that was left behind has no current').toBe('tractor');
  });

  it('lets hot drums smoke: the wheels tell how hot they are', async () => {
    const { t } = await dressed();
    t.put(10);
    t.car.brakes.warm(400);
    t.run(0.1);
    expect(t.car.tyres).toHaveLength(10);
    for (const { heat } of t.car.tyres) expect(heat).toBeGreaterThan(740); // degrees Fahrenheit
  });
});
