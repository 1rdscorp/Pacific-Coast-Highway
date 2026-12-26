/** After a jump along the route the sky belongs to the new place at once. Painted part by part, it would show both places with a seam between them. */
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Conditions } from '../../src/conditions/Conditions';
import { GRAPHICS } from '../../src/config/graphics';
import { Atmosphere } from '../../src/world/atmosphere/Atmosphere';
import { Painter } from '../../src/world/ocean/Painter';

const card = { capabilities: { maxTextureSize: 16384 }, state: { buffers: { depth: { getReversed: () => true } } }, initRenderTarget: () => {} } as unknown as THREE.WebGLRenderer;

/** What a frame has painted: by whom, and which share of the picture. */
let painted: { name: string; share: number }[] = [];
beforeAll(() => {
  vi.spyOn(Painter.prototype, 'paint').mockImplementation(function (this: Painter, _gl, { scissorTest, scissor, height }) {
    painted.push({ name: this.material.name, share: scissorTest ? scissor.w / height : 1 });
  });
});
afterAll(() => { vi.restoreAllMocks(); });

describe('the sky after a jump along the route', () => {
  it('is painted afresh in the first frame, all of it, and part by part while one drives or flies', () => {
    for (const quality of ['low', 'medium', 'high'] as const) {
      const conditions = new Conditions('clear', 17);
      const atmosphere = new Atmosphere(new THREE.Scene(), GRAPHICS[quality], conditions);
      const photo = vi.fn(() => new THREE.Texture());
      Object.assign(atmosphere.photo, { take: photo, begin: () => {}, step: () => false });
      const camera = new THREE.PerspectiveCamera();
      const frame = (metres: number) => {
        painted = [];
        camera.position.x += metres;
        conditions.update(1 / 60);
        atmosphere.update(camera, 1 / 60);
        atmosphere.prepare(card);
        return ['Clouds', 'SkyMap'].map((name) => painted.filter((one) => one.name === name).reduce((sum, { share }) => sum + share, 0));
      };
      frame(0);
      for (let k = 0; k < 9; k++) frame(0.5);
      photo.mockClear();
      expect(frame(16_000), quality).toEqual([1, 1]);
      expect(photo, `${quality}: the light of the sky as well`).toHaveBeenCalledTimes(1);
      const [clouds, sky] = Array.from({ length: 12 }, () => frame(20)).reduce((all, one) => all.map((sum, k) => sum + one[k]!));
      expect(clouds! / 12, `${quality}: clouds`).toBeLessThan(0.1);
      expect(sky! / 12, `${quality}: sky`).toBeLessThan(0.6);
      expect(photo).toHaveBeenCalledTimes(1);
    }
  });
});
