/** The smoothing of edges on Low, by the real text of its shader: straight edges come close to how smooth they would be with many samples per pixel, and points of light stay round. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SMOOTH_EDGES_GLSL } from '../../src/render/smoothEdges';
import type { SkyMap } from '../../src/world/atmosphere/SkyMap';
import { Stars } from '../../src/world/atmosphere/Stars';
import { Glints } from '../../src/world/light/Glints';
import { LampList } from '../../src/world/light/LampList';
import { LampSpots } from '../../src/world/light/LampSpots';
import { functionsOf, type Value } from './runShader';

/** Pixels along one side of the pictures here. */
const N = 32;
type Picture = (x: number, y: number) => number;

/** What becomes of a grey picture whose alpha is `alpha` all over. Places are pixels, the first one from -0.5 to 0.5. */
function smooth(picture: Picture, alpha = 1): Picture {
  const at = (x: number, y: number) => picture(Math.min(N - 1, Math.max(0, x)), Math.min(N - 1, Math.max(0, y)));
  const seen = ([x, y]: number[]) => { // between the pixels, as the graphics card reads it
    const [i, j] = [Math.floor(x!), Math.floor(y!)];
    const row = (n: number) => at(i, n) + (at(i + 1, n) - at(i, n)) * (x! - i);
    return Array<number>(3).fill(row(j) + (row(j + 1) - row(j)) * (y! - j));
  };
  const { smoothed } = functionsOf(SMOOTH_EDGES_GLSL, { pixel: [1, 1], seen: (p) => seen(p as number[]), finite: (c) => c });
  return (x, y) => (smoothed!([x, y], [...seen([x, y]), alpha]) as number[])[0]!;
}
/** How different two pictures look along an edge, whose brightness is between `dark` and `bright` in the first one. */
function off(good: Picture, other: Picture, [dark, bright]: readonly [number, number]): number {
  let [sum, count] = [0, 0];
  for (let y = 5; y < N - 5; y++) for (let x = 5; x < N - 5; x++) {
    const [a, b] = [good(x, y), other(x, y)];
    if (a > dark && a < bright) count++;
    sum += (Math.sqrt(a) - Math.sqrt(b)) ** 2;
  }
  return Math.sqrt(sum / count);
}

describe('jagged edges on Low', () => {
  it('get closer to smooth ones, whichever way they run', () => {
    const [dark, bright] = [0.05, 0.6];
    const left: number[] = [];
    for (let degrees = 1; degrees < 180; degrees += 6) {
      const [c, s] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
      const beyond = (x: number, y: number) => s * (x - N / 2) - c * (y - N / 2) + 0.3 > 0;
      const hard: Picture = (x, y) => (beyond(x, y) ? bright : dark);
      const soft: Picture = (x, y) => {
        let share = 0;
        for (let k = 0; k < 64; k++) share += Number(beyond(x + ((k % 8) + 0.5) / 8 - 0.5, y + (Math.floor(k / 8) + 0.5) / 8 - 0.5)) / 64;
        return dark + (bright - dark) * share;
      };
      const [before, after] = [hard, smooth(hard)].map((picture) => off(soft, picture, [dark + 1e-3, bright - 1e-3])) as [number, number];
      left.push(after / before);
      expect(after / before, `an edge at ${degrees} degrees`).toBeLessThan(1.03);
    }
    // averages across an edge instead of along it leave 85%
    expect(left.reduce((a, b) => a + b) / left.length).toBeLessThan(0.8);
  });

  it('but a point of light stays as it was painted, and is no cross', () => {
    const star: Picture = (x, y) => 0.02 + 1.2 * Math.exp(-((x - 15.6) ** 2 + (y - 16) ** 2) / (2 * 0.75 ** 2));
    const [marked, plain] = [smooth(star, 2), smooth(star)];
    let changed = 0;
    for (let y = 12; y < 21; y++) for (let x = 11; x < 21; x++) {
      expect(marked(x, y)).toBeCloseTo(star(x, y), 9);
      changed = Math.max(changed, Math.abs(plain(x, y) - star(x, y)));
    }
    expect(changed, 'without its mark').toBeGreaterThan(0.3);
  });

  it('stars, reflectors and lamps far away leave that mark: they are added to the picture with an alpha of 1', () => {
    const [scene, sky] = [new THREE.Scene(), { uniforms: {} } as SkyMap];
    new Glints(scene);
    new LampSpots(scene, new LampList());
    const points = [new Stars(sky, 5).points, ...scene.children] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[];
    expect(points.length).toBe(3);
    for (const { material: m } of points) {
      expect(m.fragmentShader).toMatch(/gl_FragColor = vec4\([\s\S]*, 1\.0\);\s*\}/);
      if (m.blending === THREE.AdditiveBlending) expect(m.premultipliedAlpha).toBe(false); // three.js adds alpha to alpha then
      else expect([m.blending, m.blendDst, m.blendSrc, m.blendDstAlpha ?? m.blendDst, m.blendSrcAlpha ?? m.blendSrc]).toEqual([THREE.CustomBlending, ...Array<Value>(4).fill(THREE.OneFactor)]);
    }
  });
});
