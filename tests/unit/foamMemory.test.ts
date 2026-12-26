import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GRAPHICS } from '../../src/config/graphics';
import { FloatingOrigin, ORIGIN_STEP } from '../../src/core/origin';
import { FoamMemory } from '../../src/world/ocean/FoamMemory';

/** A graphics card that only writes down what it was asked to paint. */
function make(metres = 512) {
  const origin = new FloatingOrigin();
  const memory = new FoamMemory({ pixels: 64, metres }, {}, origin);
  const camera = new THREE.PerspectiveCamera();
  const painted: { known: number; before: number; middle: [number, number]; last: [number, number] }[] = [];
  let before = -1;
  const ticks: number[] = [];
  const gl = {
    getRenderTarget: () => null, setRenderTarget: () => {},
    render: (scene: THREE.Scene) => {
      const { known, middles } = ((scene.children[0] as THREE.Mesh).material as THREE.ShaderMaterial).uniforms;
      const m = middles!.value as THREE.Vector4;
      painted.push({ known: known!.value as number, before, middle: [m.x, m.y], last: [m.z, m.w] });
    },
  } as unknown as THREE.WebGLRenderer;
  let time = 0;
  /** Seconds in which nobody looks at the sea, and nothing is painted. */
  const away = (seconds: number) => { time += seconds; };
  /** Frames of dt seconds. */
  const play = (frames: number, dt: number) => {
    painted.length = ticks.length = 0;
    for (let k = 0; k < frames; k++) {
      time += dt;
      memory.step(gl, camera, time, (b) => ticks.push((before = b)));
    }
    return painted.slice();
  };
  return { origin, memory, camera, play, away, ticks };
}

describe('the picture that remembers foam', () => {
  it('lives equally fast on a quick and on a slow computer', () => {
    const steps = [120, 60, 30, 12].map((rate) => {
      const { memory, play } = make();
      play(rate, 1 / rate);
      const many = play(rate * 5, 1 / rate).length;
      memory.dispose();
      return many;
    });
    for (const many of steps) expect(Math.abs(many - steps[0]!)).toBeLessThanOrEqual(1);
    // one that is far too slow falls behind instead of getting slower still
    const { memory, play } = make();
    expect(play(20, 0.5).length).toBeLessThanOrEqual(40);
    memory.dispose();
  });

  it('sees the waves at the time of each step, one after the other, and leaves the clock at now', () => {
    const { memory, play, ticks } = make();
    play(1, 1 / 60);
    const at: number[] = [];
    let now = 0;
    for (let k = 0; k < 60; k++) {
      now += 0.07;
      for (const p of play(1, 0.07)) at.push(now - p.before);
      expect(ticks.at(-1)).toBe(0);
    }
    for (let k = 1; k < at.length; k++) expect(at[k]! - at[k - 1]!).toBeCloseTo(at[1]! - at[0]!, 5);
    memory.dispose();
  });

  it('begins afresh at the start, after a jump and after a long pause, and not otherwise', () => {
    const { memory, play, away } = make();
    const known = (frames: number, dt: number) => play(frames, dt).map((p) => p.known);
    expect(known(30, 1 / 60)[0]).toBe(0);
    expect(known(30, 1 / 60).every((k) => k === 1)).toBe(true);
    memory.forget();
    const after = known(30, 1 / 60);
    expect(after[0]).toBe(0);
    expect(after.slice(1).every((k) => k === 1)).toBe(true);
    expect(known(1, 5)).toEqual([0]);
    expect(known(30, 1 / 60).every((k) => k === 1)).toBe(true);
    away(1.5);
    expect(known(30, 1 / 60).every((k) => k === 1)).toBe(true);
    away(3);
    const back = known(30, 1 / 60);
    expect(back[0]).toBe(0);
    expect(back.slice(1).every((k) => k === 1)).toBe(true);
    memory.dispose();
  });

  it('goes ahead of the camera, and stays where it is on the map when the origin moves', () => {
    const { memory, camera, origin, play } = make();
    camera.position.set(100, 40, -300);
    camera.lookAt(1100, 0, -300);
    camera.updateMatrixWorld(true);
    const first = play(12, 1 / 60).at(-1)!;
    expect(first.middle[0]).toBeGreaterThan(200);
    expect(first.middle[0]).toBeLessThan(100 + 256);
    expect(first.middle[1]).toBeCloseTo(-300, 3);
    origin.focus(1500, -300);
    camera.position.x -= origin.x;
    camera.updateMatrixWorld(true);
    const next = play(12, 1 / 60)[0]!;
    expect(next.last[0] + origin.x).toBeCloseTo(first.middle[0], 3);
    expect(next.middle[0] + origin.x).toBeCloseTo(first.middle[0], 3);
    memory.dispose();
  });

  it('is as wide as a whole part of the steps in which the origin moves, or foam would jump with it', () => {
    for (const { foam } of Object.values(GRAPHICS)) if (foam) expect(ORIGIN_STEP % foam.metres).toBe(0);
  });
});
