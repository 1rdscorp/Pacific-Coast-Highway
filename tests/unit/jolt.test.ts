/** What a blow does to the view. */
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Jolt } from '../../src/cameras/Jolt';

/** Looks north, and is hit so that its speed changes by `deltaV` towards `push`. Gives how far the view nods up and leans to the left over a second, degrees. */
function hit(push: Vector3, deltaV: number, rate = 60): { nod: number[]; lean: number[] } {
  const camera = new PerspectiveCamera();
  const straight = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.4);
  camera.quaternion.copy(straight);
  const jolt = new Jolt();
  jolt.hit(push.clone().applyQuaternion(straight), deltaV, camera);
  const [nod, lean]: number[][] = [[], []];
  for (let k = 0; k < rate; k++) {
    camera.quaternion.copy(straight);
    jolt.update(1 / rate, camera, 1);
    const turned = straight.clone().invert().multiply(camera.quaternion);
    nod!.push(2 * Math.asin(turned.x) * 57.3);
    lean!.push(2 * Math.asin(turned.z) * 57.3);
  }
  return { nod: nod!, lean: lean! };
}
const most = (angles: number[]): number => Math.max(...angles.map(Math.abs));
const [back, left] = [new Vector3(0, 0, 1), new Vector3(-1, 0, 0)];

describe('a blow', () => {
  it('from ahead makes the head nod forward, and one from the right makes it fall to the right', () => {
    const front = hit(back, 10);
    expect(front.nod[2]).toBeLessThan(-1);
    expect(most(front.lean)).toBeLessThan(0.01);
    const side = hit(left, 10);
    expect(side.lean[2]).toBeLessThan(-0.7);
    expect(most(side.nod)).toBeLessThan(0.01);
  });

  it('is felt more the harder it is, but never turns the view far, and is over within a second', () => {
    const [touch, bump, crash, worst] = [0.2, 1, 10, 50].map((v) => most(hit(back, v).nod)) as [number, number, number, number];
    expect(touch).toBe(0);
    expect(bump).toBeGreaterThan(0.6);
    expect(crash).toBeGreaterThan(2.5);
    expect(worst).toBeLessThan(4.5);
    expect(most(hit(back, 50).nod.slice(-6))).toBeLessThan(0.05);
  });

  it('looks the same at any frame rate', () => {
    const [slow, fast] = [hit(back, 10, 30).nod, hit(back, 10, 120).nod];
    slow.forEach((angle, k) => expect(angle).toBeCloseTo(fast[k * 4 + 3]!, 1));
  });
});
