import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { ViewInfo, WorldContext } from '../../src/world/context';
import { PIECES } from '../../src/world/ocean/spray.glsl';
import { Spray } from '../../src/world/ocean/Spray';

/** A straight coast from north to south with a place for spray every 20 m, and a beach on every fifth of them. */
const PLACES = Float32Array.from(Array.from({ length: 200 }, (_, k) => [0, (k - 100) * 20, -1, 0, 0.5]).flat());

function make(most: number) {
  let land: ((x: number, z: number) => number) | null = null;
  const ctx = {
    root: new THREE.Group(), conditions: { now: { wind: [3, 4] } },
    ground: { terrain: (x: number, z: number) => land && { height: land(x, z) } },
    atmosphere: { sunlight: new THREE.Color(), skylight: new THREE.Color(), sunDirection: new THREE.Vector3(0, 1, 0) },
  } as unknown as WorldContext;
  const spray = new Spray(ctx, most, {}, () => PLACES);
  const look = (z: number, time: number) => {
    spray.update({ x: 50, z, time } as ViewInfo);
    const places = spray.mesh.geometry.getAttribute('aPlace');
    return Array.from({ length: spray.mesh.geometry.instanceCount / PIECES }, (_, k) => places.getY(k));
  };
  return { spray, look, arrive: () => (land = (_x, z) => (Math.round(z / 20) % 5 ? 6 : 0.3)) };
}

describe('spray', () => {
  it('waits for the land to arrive, and then begins without the camera having to move', () => {
    const { spray, look, arrive } = make(30);
    expect(look(0, 0)).toEqual([]);
    arrive();
    expect(look(0, 1)).toEqual([]); // not every frame
    expect(look(0, 2.5).length).toBe(30);
    spray.dispose();
  });

  it('is at the nearest rocks, never on a beach, and goes on with the camera', () => {
    const { spray, look, arrive } = make(12);
    arrive();
    const here = look(0, 0);
    expect(here.length).toBe(12);
    for (const z of here) {
      expect(Math.abs(z)).toBeLessThan(170);
      expect(Math.round(z / 20) % 5).not.toBe(0);
    }
    const there = look(400, 0.1);
    expect(Math.min(...there)).toBeGreaterThan(400 - 170);
    expect(Math.max(...there)).toBeLessThan(400 + 170);
    spray.dispose();
  });

  it('fades before it comes and goes: nothing is drawn beyond the first place that has no room', () => {
    const { spray, look, arrive } = make(12);
    arrive();
    for (let z = -300; z < 300; z += 13) {
      const farthest = Math.max(...look(z, 0).map((at) => Math.hypot(50, at - z)));
      const { reach } = spray.mesh.material.uniforms as { reach: { value: number } };
      expect(reach.value).toBeGreaterThanOrEqual(farthest);
      expect(reach.value).toBeLessThan(farthest + 45);
    }
    spray.dispose();
  });
});
