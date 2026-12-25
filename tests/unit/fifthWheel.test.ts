import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { FifthWheel } from '../../src/vehicles/FifthWheel';

/** A tractor whose plate looks up, and a trailer, both level at first. */
function rig() {
  const [tractor, trailer, plate] = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
  plate.name = 'fifth_wheel';
  tractor.add(plate);
  const wheel = new FifthWheel(tractor);
  /** Which way the plate looks, and how far that is from the way the floor of the trailer looks, radians. */
  const gap = (away = 0) => {
    wheel.show(tractor, trailer, away);
    tractor.updateMatrixWorld(true);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(plate.getWorldQuaternion(new THREE.Quaternion()));
    return { up, off: up.angleTo(new THREE.Vector3(0, 1, 0).applyQuaternion(trailer.quaternion)) };
  };
  return { tractor, trailer, gap };
}

describe('the plate of the fifth wheel', () => {
  it('lies flat under a trailer that comes over a crest or out of a dip, wherever the tractor points', () => {
    const { tractor, trailer, gap } = rig();
    for (const [heading, climb, tip] of [[0, 0, 0.08], [1.3, 0.05, -0.1], [-2.4, -0.07, 0.12]] as const) {
      tractor.quaternion.setFromEuler(new THREE.Euler(climb, heading, 0, 'YXZ'));
      trailer.quaternion.setFromEuler(new THREE.Euler(climb + tip, heading, 0, 'YXZ'));
      expect(gap().off).toBeLessThan(1e-6);
    }
  });

  it('tips only backwards and forwards when the trailer is turned', () => {
    const { trailer, gap } = rig();
    trailer.quaternion.setFromEuler(new THREE.Euler(0.1, Math.PI / 2, 0, 'YXZ')); // at right angles its slope is a lean for the tractor
    expect(gap().up.x).toBeCloseTo(0, 9);
    expect(gap().up.y).toBeCloseTo(1, 5);
  });

  it('lets its ramps hang down behind without a trailer, and is pressed level by the next one', () => {
    const { gap } = rig();
    const angle = (away: number) => gap(away).up.z; // the ramps are behind: looking back means that they hang down
    expect(angle(5)).toBeCloseTo(-Math.sin(0.19), 6);
    expect(angle(1.05)).toBeGreaterThan(angle(5));
    expect(angle(0.9)).toBeCloseTo(0, 6);
  });

  it('tips about a line 8.5 cm below its top, wherever its origin is and whatever it hangs on', () => {
    const { height } = PHYSICS.truck.fifthWheel;
    const tractor = new THREE.Group();
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.7).translate(0, height - 0.025, 0)); // its origin is on the ground
    plate.name = 'fifth_wheel';
    const frame = new THREE.Group();
    frame.rotation.set(0.4, -1.1, 2);
    frame.position.set(0, 1, 3);
    tractor.add(frame, plate);
    tractor.updateMatrixWorld(true);
    frame.attach(plate);
    const wheel = new FifthWheel(tractor);
    /** Where the middle of its top is, and its ends. */
    const top = (away: number) => {
      wheel.show(tractor, new THREE.Group(), away);
      tractor.updateMatrixWorld(true);
      return [0, 0.35, -0.35].map((z) => plate.localToWorld(new THREE.Vector3(0, height, z)));
    };
    const [middle] = top(0);
    expect(middle!.toArray()).toEqual([0, height, 0].map((v) => expect.closeTo(v, 6)));
    const [tipped, front, back] = top(5);
    const pivot = new THREE.Vector3(0, height - 0.085, 0);
    expect(tipped!.distanceTo(pivot)).toBeCloseTo(0.085, 6);
    expect(tipped!.z).toBeCloseTo(-0.085 * Math.sin(0.19), 6);
    expect(front!.y - back!.y, 'the ramps hang down behind').toBeCloseTo(0.7 * Math.sin(0.19), 6);
  });

  it('does without a model that has no such part', () => {
    expect(() => new FifthWheel(new THREE.Group()).show(new THREE.Group(), new THREE.Group(), 0)).not.toThrow();
  });
});
