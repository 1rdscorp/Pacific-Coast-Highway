import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { AirLines } from '../../src/vehicles/AirLines';

const { truck: TRUCK, trailer: VAN } = PHYSICS;
/** Back wall of the sleeper, metres ahead of the kingpin. */
const WALL = TRUCK.wheelbase - TRUCK.fifthWheel.ahead - TRUCK.bodywork.cabBack;
const DEGREES = Array.from({ length: 75 }, (_, k) => (k - 37) * 3);

/** Tractor and trailer somewhere on a slope, the trailer turned to the left by so many degrees. */
function rig(marks: Record<string, [number, number, number]> = {}) {
  const [tractor, trailer] = [new THREE.Group(), new THREE.Group()];
  for (const [name, at] of Object.entries(marks)) {
    const mark = new THREE.Object3D();
    mark.name = name;
    mark.position.set(...at);
    (name === 'lines_trailer' ? trailer : tractor).add(mark);
  }
  tractor.position.set(400, 70, -300);
  tractor.rotation.set(0.05, 1.1, 0.02);
  trailer.position.copy(tractor.position);
  const lines = new AirLines(tractor, trailer);
  const turn = (degrees: number, hooked = 1) => {
    trailer.quaternion.copy(tractor.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.02, THREE.MathUtils.degToRad(degrees), 0)));
    lines.present(hooked);
  };
  /** Every corner of a line, seen from the tractor or from the trailer. */
  const corners = (k: number, from: 'tractor' | 'trailer' = 'tractor') => {
    const at = lines.hoses[k]!.mesh.geometry.getAttribute('position');
    const out = Array.from({ length: at.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(at, i));
    if (from === 'tractor') return out;
    tractor.updateMatrixWorld(true);
    trailer.updateMatrixWorld(true);
    const m = trailer.matrixWorld.clone().invert().multiply(tractor.matrixWorld);
    return out.map((p) => p.applyMatrix4(m));
  };
  return { tractor, trailer, lines, turn, corners };
}

/** Middle of the five corners round one end of a line. */
const middle = (points: THREE.Vector3[], end: 0 | 1) => (end ? points.slice(-5) : points.slice(0, 5)).reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(5);

describe('the lines between tractor and trailer', () => {
  it('are fixed at both ends, whichever way the trailer is turned', () => {
    const { turn, corners } = rig();
    for (const degrees of DEGREES) {
      turn(degrees);
      [0.125, 0, -0.125].forEach((aside, k) => {
        expect(middle(corners(k), 0).distanceTo(new THREE.Vector3(0.3 + aside, 1.8, WALL)), `${degrees} on the cab`).toBeLessThan(0.002);
        expect(middle(corners(k, 'trailer'), 1).distanceTo(new THREE.Vector3(0.6 + aside, 1.61, VAN.kingpin + 0.075)), `${degrees} on the trailer`).toBeLessThan(0.002);
      });
    }
  });

  it('never go through the trailer, the cab or the deck between them', () => {
    const { turn, corners } = rig();
    for (const degrees of DEGREES) {
      turn(degrees);
      for (const k of [0, 1, 2]) {
        const name = `line ${k} at ${degrees} degrees`;
        const inTrailer = corners(k, 'trailer').filter((p) => p.y > VAN.floor && p.z < VAN.kingpin && Math.abs(p.x) < VAN.size.width / 2);
        expect(inTrailer.map((p) => p.toArray().map((v) => v.toFixed(2)).join()), name).toEqual([]);
        const all = corners(k).slice(30); // the first rings are the fitting on the wall
        expect(Math.max(...all.map((p) => p.z)), name).toBeLessThan(WALL);
        expect(Math.min(...all.map((p) => p.y)), name).toBeGreaterThan(TRUCK.bodywork.frameTop + 0.1);
        expect(all.every((p) => Number.isFinite(p.x + p.y + p.z)), name).toBe(true);
      }
    }
  });

  it('hang in a bow behind a straight trailer and are pulled out when it turns', () => {
    const { turn, corners } = rig();
    const lowest = (k: number) => Math.min(...corners(k).map((p) => p.y));
    const long = (k: number) => { // along the middle of the coil: every tenth ring lies at the same side of it
      const points = corners(k);
      let sum = 0;
      for (let i = 50; i < points.length; i += 50) sum += points[i]!.distanceTo(points[i - 50]!);
      return sum;
    };
    turn(0);
    const straight = [0, 1, 2].map((k) => ({ low: lowest(k), long: long(k) }));
    for (const { low } of straight) expect(low).toBeLessThan(1.45);
    turn(80);
    [0, 1, 2].forEach((k) => {
      expect(long(k)).toBeGreaterThan(straight[k]!.long * 1.6);
      expect(lowest(k)).toBeGreaterThan(straight[k]!.low);
    });
  });

  it('move smoothly', () => {
    const { turn, corners } = rig();
    let last: THREE.Vector3[][] | null = null;
    for (let degrees = -95; degrees <= 95; degrees += 0.5) {
      turn(degrees);
      const now = [0, 1, 2].map((k) => corners(k));
      // half a degree moves the couplings by about a centimetre
      last?.forEach((points, k) => points.forEach((p, i) => expect(p.distanceTo(now[k]![i]!), `line ${k} at ${degrees}`).toBeLessThan(0.06)));
      last = now;
    }
  });

  it('hang on the back of the cab when the trailer is gone', () => {
    const { turn, corners, trailer } = rig();
    turn(0, 0);
    trailer.position.x += 50;
    turn(40, 0);
    for (const k of [0, 1, 2]) {
      const points = corners(k);
      const box = new THREE.Box3().setFromPoints(points);
      expect(box.max.z).toBeLessThan(WALL + 0.02);
      expect(box.min.z).toBeGreaterThan(WALL - 0.45);
      expect(box.min.y).toBeGreaterThan(TRUCK.bodywork.frameTop + 0.05);
      expect(Math.max(-box.min.x, box.max.x)).toBeLessThan(0.8);
    }
  });

  it('go where the models say', () => {
    const { turn, corners, lines } = rig({ lines_cab: [0.1, 1.9, 1.9], lines_hook: [0, 1.3, 1.96], lines_trailer: [0.4, 1.7, 1.0] });
    turn(10);
    expect(middle(corners(1), 0).distanceTo(new THREE.Vector3(0.1, 1.9, 1.9))).toBeLessThan(0.002);
    expect(middle(corners(1, 'trailer'), 1).distanceTo(new THREE.Vector3(0.4, 1.7, 1.0))).toBeLessThan(0.002);
    turn(10, 0);
    expect(middle(corners(0), 1).distanceTo(new THREE.Vector3(0.125, 1.3, 1.96))).toBeLessThan(0.002);
    expect(Math.min(...corners(0).map((p) => p.y))).toBeGreaterThan(TRUCK.bodywork.frameTop + 0.05);
    // the plate that holds them is only there when the cab has nothing of its own
    expect(lines.object.children.length).toBe(3);
    expect(rig().lines.object.children.length).toBe(4);
  });

  it('cost next to nothing', () => {
    const { turn, lines } = rig();
    expect(lines.hoses.reduce((sum, { mesh }) => sum + mesh.geometry.getIndex()!.count / 3, 0)).toBeLessThan(5000);
    turn(0);
    const at = lines.hoses[0]!.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const { version } = at;
    turn(0);
    expect(at.version, 'nothing has moved').toBe(version);
    // about 0.1 milliseconds on an ordinary computer. The best of ten counts, because this one may be busy with other tests
    const times = Array.from({ length: 10 }, () => {
      const t = performance.now();
      for (let k = 0; k < 40; k++) turn((k % 60) - 30);
      return (performance.now() - t) / 40;
    });
    expect(Math.min(...times), 'milliseconds').toBeLessThan(3);
  });
});
