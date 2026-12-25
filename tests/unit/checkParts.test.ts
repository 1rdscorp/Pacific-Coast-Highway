/** Mistakes in single parts of a model that somebody has made: each has to be named with the words that Blender uses, and nothing else may be blamed. */
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { whatIsWrong } from '../../src/vehicles/checkModel';
import { plainTractor, tractorPlan } from '../../src/vehicles/plainTruck';
import { sedanPlan } from '../../src/vehicles/Sedan';

vi.mock('../../src/config/physics', async (original) => (await import('./deliveredCar')).withDeliveredCar(original));

const { size, wheels: { radius } } = PHYSICS.sedan;

/** An object as it arrives from Blender: a box of a size in metres, moved, or a shape of its own. */
function object(name: string, shape: readonly [number, number, number] | THREE.BufferGeometry, at: readonly [number, number, number] = [0, 0, 0], look: THREE.MeshStandardMaterialParameters = {}) {
  const mesh = new THREE.Mesh(shape instanceof THREE.BufferGeometry ? shape : new THREE.BoxGeometry(...shape), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...look }));
  mesh.name = mesh.userData.name = name;
  mesh.position.set(...at);
  return mesh;
}
/** A car that fits: a floor as long as the settings say, and four wheels. */
function car(...more: THREE.Object3D[]) {
  const model = new THREE.Group();
  model.add(object('Floor', [size.width, 0.1, size.length], [0, 0.3, 0]));
  sedanPlan().places.forEach(({ x, z }, k) => model.add(object(`wheel_${sedanPlan().wheels[k]}`, new THREE.CylinderGeometry(radius, radius, 0.2).rotateZ(Math.PI / 2), [x, radius, z])));
  return model.add(...more);
}
const said = (...more: THREE.Object3D[]) => whatIsWrong(more.length ? car(...more) : car(), sedanPlan());

describe('a mistake in a part of a model', () => {
  it('is not found where there is none', () => {
    expect(said()).toBeNull();
  });

  it('is half a body, because the Mirror modifier was not applied', () => {
    const half = object('Shell', [0.9, 0.6, 4.4], [0.45, 0.6, 0]);
    expect(said(half)).toMatch(/^Only one half of "Shell" has arrived .* tick Apply Modifiers when you export \(Data, Mesh\)\.$/);
    expect(said(object('Shell', [0.9, 0.6, 4.4], [-0.45, 0.6, 0])), 'the other half').toMatch(/^Only one half of "Shell"/);
    expect(said(half, object('Shell.001', [0.9, 0.6, 4.4], [-0.45, 0.6, 0])), 'both halves, each an object').toBeNull();
    expect(said(object('Glove box', [0.5, 0.2, 0.3], [-0.25, 0.7, 0.8])), 'something small beside the middle').toBeNull();
    expect(said(object('Exhaust', [0.08, 0.08, 3], [0.04, 0.3, 0])), 'something narrow beside the middle').toBeNull();
    expect(said(object('Door', [0.1, 0.6, 1.2], [0.85, 0.6, 0])), 'something on one side only').toBeNull();
  });

  it('is a windshield that is not see-through, or a dashboard as high as the eyes', () => {
    const pane = new THREE.PlaneGeometry(1.5, 0.6);
    expect(said(object('Windshield', pane, [0, 1.15, 0.7]))).toMatch(/^From the driver's seat "Windshield" hides the road\. If it is glass, give its material an Alpha below 1\..*views\.driver under sedan in src\/config\/physics\.ts\.$/);
    expect(said(object('Windshield', pane, [0, 1.15, 0.7], { transparent: true }))).toBeNull();
    expect(said(object('Dashboard', [1.6, 0.4, 0.3], [0, 0.8, 0.7]))).toBeNull();
    expect(said(object('Dashboard', [1.6, 0.8, 0.3], [0, 0.8, 0.7]))).toMatch(/"Dashboard" hides the road/);
    for (const x of [0.6, PHYSICS.sedan.views.driver[0]!]) expect(said(object('Pillar', [0.06, 0.6, 0.06], [x, 1.15, 0.6])), 'something narrow').toBeNull();
    const truck = plainTractor();
    const [left, up, ahead] = PHYSICS.truck.views.driver as [number, number, number];
    truck.add(object('Glass', pane, [left, up, ahead + 0.7]));
    expect(whatIsWrong(truck, tractorPlan())).toMatch(/"Glass" hides the road.*views\.driver under truck/);
  });

  it('is an object that is stretched and bends what hangs on it', () => {
    const on = (scale: readonly [number, number, number], lean: number) => {
      const dashboard = object('Dashboard', [1, 1, 1], [0, 0.8, 0.7]);
      const wheel = object('steering_wheel', [0.3, 0.3, 0.02], [0.2, 0, -1]);
      dashboard.scale.set(...scale);
      wheel.rotation.x = lean;
      return dashboard.add(wheel);
    };
    expect(said(on([1.6, 0.3, 0.15], 0.35))).toMatch(/^"Dashboard" is stretched, and that bends what hangs on it, such as "steering_wheel"\. Select "Dashboard" in Blender, apply its scale \(Ctrl\+A, Scale\), and export again\.$/);
    expect(said(on([1.6, 0.3, 0.15], 0)), 'nothing leans').toBeNull();
    expect(said(on([1.6, 0.3, 0.15], Math.PI / 2)), 'a plane made upright').toBeNull();
    expect(said(on([0.3, 0.3, 0.3], 0.35)), 'larger or smaller, but not stretched').toBeNull();
  });

  it('is a needle with its origin somewhere else', () => {
    /** 5 cm long and leaning, with its lower end so far above its origin. */
    const needle = (from: number, name = 'needle_speed') => {
      const o = object(name, new THREE.BoxGeometry(0.004, 0.05, 0.001).translate(0, 0.025 + from, 0), [0.4, 0.9, 0.6]);
      o.rotation.x = 0.3;
      return o;
    };
    for (const from of [0, -0.012, 0.005]) expect(said(needle(from)), `${from} m`).toBeNull();
    for (const from of [-0.025, 0.05, -0.9]) {
      expect(said(needle(from)), `${from} m`).toMatch(/^The origin of "needle_speed" is not at its axle, .* Set Origin, Origin to 3D Cursor\.$/);
    }
    expect(said(needle(-0.9, 'needle_volts')), 'one that the game does not turn').toBeNull();
  });

  it('is far more of everything than the game can draw quickly', () => {
    expect(said(object('Seats', new THREE.PlaneGeometry(1, 1, 510, 500).rotateX(Math.PI / 2), [0, 0.5, -0.5]))).toMatch(/^Your car model has 51\d,000 triangles\. .*Decimate/);
    const bolts = Array.from({ length: 500 }, (_, k) => object(`Bolt.${k}`, [0.01, 0.01, 0.01], [0.5, 0.4, k / 500]));
    expect(said(...bolts)).toMatch(/^Your car model consists of 505 pieces, .*\(Ctrl\+J\)\.$/);
  });

  it('is something that does not belong to the vehicle', () => {
    expect(said(object('Ground', [20, 0.01, 20]))).toMatch(/^"Ground" is 20 m long, and your car without it 4\.9 m\. .* tick Visible Objects when you export\.$/);
  });
});
