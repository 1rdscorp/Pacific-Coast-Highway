/** The dashboard of a model: needles, and the flat pieces that the game draws on. What they look like is for tests/e2e/cockpit.mjs. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GAUGES, type Needle } from '../../src/config/gauges';
import { Cockpit } from '../../src/vehicles/Cockpit';
import { lieFlat, type Shape } from '../../src/vehicles/cockpit/flat';
import type { Dash } from '../../src/vehicles/Vehicle';

const DASH: Dash = {
  selector: 'D', gear: 3, rpm: 2000, redline: 6600, maxRpm: 7000,
  lamps: { parkingBrake: false, abs: false, stability: false, stabilityOff: false, antiLockOff: false, lowAir: false, hotBrakes: false },
  fuel: 0.5, coolant: 195, odometer: 100,
};
/** A dashboard with nothing but needles that point straight up, each 5 cm long, and leaning away from the driver. */
function dashboard(names: readonly Needle[], lean = 0.3) {
  const model = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ name: 'gauge' });
  names.forEach((name, i) => {
    const needle = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.05, 0.001).translate(0, 0.025, 0), material);
    needle.name = name;
    needle.position.x = i / 10;
    needle.rotation.x = lean;
    model.add(needle);
  });
  return model;
}
/** Which way a needle points as the driver sees it, who looks along +z: degrees clockwise from straight up. */
function points(model: THREE.Object3D, name: Needle): number {
  const tip = new THREE.Vector3(0, 1, 0).applyQuaternion(model.getObjectByName(name)!.quaternion);
  return (Math.atan2(-tip.x, tip.y / Math.cos(0.3)) * 180) / Math.PI; // left is +x
}

describe('needles', () => {
  const car = Object.keys(GAUGES.car) as Needle[];

  it('turn clockwise from the beginning of their scale to its end, and no further than the pin beyond it', () => {
    const { from, to, turns } = GAUGES.car.needle_speed!;
    for (const share of [0, 0.1, 0.25, 0.5, 0.65]) {
      const model = dashboard(car);
      Cockpit.find(model, GAUGES.car)!.update(100, from + (to - from) * share, DASH);
      expect(((points(model, 'needle_speed') + 360) % 360), `${share}`).toBeCloseTo(turns * share, 3);
    }
    const model = dashboard(car);
    const cockpit = Cockpit.find(model, GAUGES.car)!;
    cockpit.update(100, 1000, DASH);
    expect((points(model, 'needle_speed') + 360) % 360).toBeCloseTo((turns * 1.02) % 360, 3);
  });

  it('follow without a jump, equally fast at every frame rate', () => {
    const after = (fps: number) => {
      const model = dashboard(car);
      const cockpit = Cockpit.find(model, GAUGES.car)!;
      cockpit.update(1 / fps, 0, DASH);
      for (let k = 0; k < fps / 5; k++) cockpit.update(1 / fps, 60, DASH);
      return points(model, 'needle_speed');
    };
    const full = (60 / 140) * GAUGES.car.needle_speed!.turns;
    expect(after(60)).toBeGreaterThan(full * 0.5);
    expect(after(60)).toBeLessThan(full);
    expect(after(20)).toBeCloseTo(after(120), 3);
  });

  it('may be missing, all or some of them', () => {
    expect(Cockpit.find(new THREE.Group(), GAUGES.car)).toBeNull();
    const cockpit = Cockpit.find(dashboard(['needle_fuel']), GAUGES.car)!;
    cockpit.update(1 / 60, 50, DASH);
    expect(cockpit.pixels(new THREE.PerspectiveCamera(), 720)).toBe(0);
  });

  it('know how large the speedometer is on the page', () => {
    const model = dashboard(['needle_speed'], 0);
    const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 100);
    camera.position.set(0, 0.025, -0.75);
    camera.updateMatrixWorld();
    // a dial of 5 cm at 75 cm, in a view that is 720 pixels high and 2 x 0.75 m x tan(27.5 degrees) at that distance
    expect(Cockpit.find(model, GAUGES.car)!.pixels(camera, 720)).toBeCloseTo((0.05 / (1.5 * Math.tan((27.5 * Math.PI) / 180))) * 720, -1);
  });

  it('are painted together, each where its own object is', () => {
    const model = dashboard(car);
    const cockpit = Cockpit.find(model, GAUGES.car)!;
    const batch = model.getObjectByName('needles') as THREE.BatchedMesh;
    expect(batch.instanceCount).toBe(car.length);
    cockpit.update(100, 70, DASH);
    const place = new THREE.Matrix4();
    car.forEach((name, i) => {
      const needle = model.getObjectByName(name)!;
      needle.updateMatrix();
      batch.getMatrixAt(i, place);
      place.elements.forEach((v, k) => expect(v, `${name} ${k}`).toBeCloseTo(needle.matrix.elements[k]!, 5));
      // and nobody paints it a second time
      expect(needle.layers.mask).toBe(0);
    });
  });

  it('rest while nobody can read them, and are in their places when somebody looks', () => {
    const model = dashboard(car);
    const cockpit = Cockpit.find(model, GAUGES.car)!;
    const [behind, seat] = [new THREE.Vector3(0, 2, -9), new THREE.Vector3(0.1, 0.3, -0.7)];
    for (let k = 0; k < 100; k++) cockpit.update(1 / 60, 70, DASH, behind);
    expect(points(model, 'needle_speed')).toBeCloseTo(0, 5);
    expect(model.getObjectByName('needles')!.visible).toBe(false);
    cockpit.update(1 / 60, 70, DASH, seat);
    expect(points(model, 'needle_speed')).toBeCloseTo(GAUGES.car.needle_speed!.turns / 2, 3);
    expect(model.getObjectByName('needles')!.visible).toBe(true);
  });
});

describe('a picture on a flat piece of the dashboard', () => {
  /** A rectangle that faces the driver, 25 x 14 cm, then turned as told. `round` cuts its corners. */
  function piece(turn: THREE.Euler, { round = 0, backwards = false } = {}): Shape & { place: (u: number, v: number) => THREE.Vector3 } {
    const [w, h] = [0.25, 0.14];
    const shape = new THREE.Shape();
    const r = round || 1e-6;
    shape.moveTo(-w / 2 + r, -h / 2).lineTo(w / 2 - r, -h / 2).quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r)
      .lineTo(w / 2, h / 2 - r).quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2)
      .lineTo(-w / 2 + r, h / 2).quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r).lineTo(-w / 2, -h / 2 + r).quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    const geometry = new THREE.ShapeGeometry(shape, 4);
    // a shape faces +z; the driver looks along +z, so it has to be turned round
    const into = new THREE.Matrix4().makeRotationFromEuler(turn).multiply(new THREE.Matrix4().makeRotationY(Math.PI)).setPosition(0.1, 0.9, 0.6);
    const at = geometry.getAttribute('position');
    const corners = Array.from({ length: at.count }, (_, k) => new THREE.Vector3().fromBufferAttribute(at, k).applyMatrix4(into));
    const triangles = [...geometry.index!.array];
    const place = (u: number, v: number) => new THREE.Vector3((u - 0.5) * w, (v - 0.5) * h, 0).applyMatrix4(into);
    return { corners, triangles: backwards ? triangles.reverse() : triangles, place };
  }
  const ways: Record<string, THREE.Euler> = {
    'facing the driver': new THREE.Euler(0, 0, 0),
    'leaning back': new THREE.Euler(0.35, 0, 0),
    'lying nearly flat': new THREE.Euler(1.3, 0, 0),
    'turned to the driver': new THREE.Euler(0, 0.5, 0),
    'leaning back, then turned, as put() in tools/models does it': new THREE.Euler(0.3, 0.45, 0, 'XYZ'),
    'turned, then leaning back': new THREE.Euler(0.3, 0.45, 0, 'YXZ'),
  };

  for (const [name, turn] of Object.entries(ways)) {
    it(`fills it, upright and not mirrored: ${name}`, () => {
      for (const options of [{}, { round: 0.012 }, { backwards: true }]) {
        const shape = piece(turn, options);
        const { width, height, uv } = lieFlat([shape]);
        expect(width).toBeCloseTo(0.25, 4);
        expect(height).toBeCloseTo(0.14, 4);
        shape.corners.forEach((corner, k) => {
          const [u, v] = [uv[0]![2 * k]!, uv[0]![2 * k + 1]!];
          expect(shape.place(u, v).distanceTo(corner), JSON.stringify(options)).toBeLessThan(1e-4);
        });
      }
    });
  }

  it('may be made of several meshes', () => {
    const { corners, triangles } = piece(new THREE.Euler(0.2, 0.2, 0));
    const [left, right] = [triangles, triangles].map((list, side) => Array.from(list).slice(side ? list.length / 2 : 0, side ? undefined : list.length / 2));
    const whole = lieFlat([{ corners, triangles }]);
    const parts = lieFlat([{ corners, triangles: left! }, { corners, triangles: right! }]);
    expect(parts.width).toBeCloseTo(whole.width, 5);
    parts.uv.forEach((list) => list.forEach((v, k) => expect(v).toBeCloseTo(whole.uv[0]![k]!, 5)));
  });
});
