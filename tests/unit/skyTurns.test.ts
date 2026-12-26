/** Clouds, sky, shade and fog are pictures that are painted anew all the time, a few strips of one of them in each frame. */
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Conditions } from '../../src/conditions/Conditions';
import type { WeatherName } from '../../src/config/conditions';
import { GRAPHICS } from '../../src/config/graphics';
import { Atmosphere } from '../../src/world/atmosphere/Atmosphere';
import { Painter } from '../../src/world/ocean/Painter';

const card = { capabilities: { maxTextureSize: 16384 }, state: { buffers: { depth: { getReversed: () => true } } }, initRenderTarget: () => {} } as unknown as THREE.WebGLRenderer;

/** What has been painted: by whom, and which share of the picture. */
let painted: { name: string; share: number }[] = [];
beforeAll(() => {
  vi.spyOn(performance, 'now').mockReturnValue(0);
  vi.spyOn(Painter.prototype, 'paint').mockImplementation(function (this: Painter, _gl, { scissorTest, scissor, height }) {
    painted.push({ name: this.material.name, share: scissorTest ? scissor.w / height : 1 });
  });
});
afterAll(() => { vi.restoreAllMocks(); });

function world(quality: keyof typeof GRAPHICS, hours = 13, weather: WeatherName = 'clear') {
  const conditions = new Conditions(weather, hours);
  conditions.pace = 0;
  const atmosphere = new Atmosphere(new THREE.Scene(), GRAPHICS[quality], conditions);
  Object.assign(atmosphere.photo, { take: () => new THREE.Texture(), begin: () => {}, step: () => false });
  const camera = new THREE.PerspectiveCamera();
  /** What so many frames paint, each for itself. */
  const frames = (many: number) => Array.from({ length: many }, () => {
    painted = [];
    conditions.update(1 / 60);
    atmosphere.update(camera, 1 / 60);
    atmosphere.prepare(card);
    return painted;
  });
  frames(1); // all at once
  return { conditions, atmosphere, frames };
}
const shareOf = (frames: (typeof painted)[], name: string) => frames.flat().filter((one) => one.name === name).reduce((sum, { share }) => sum + share, 0);

describe('the pictures of the sky', () => {
  it('take turns: a frame works on one of them, or on none', () => {
    for (const quality of ['low', 'medium', 'high'] as const) {
      const names = (weather: WeatherName) => world(quality, 13, weather).frames(12).slice(8).map((frame) => [...new Set(frame.map(({ name }) => name))].join());
      expect(names('clear').sort(), quality).toEqual(['', 'Clouds', 'ShadeMap', 'SkyRing,SkyMap']);
      // while fog drifts by it gets lighter and darker overhead, and then the sky comes more often
      expect(names('fog').map((all) => all.replace(/(SkyRing,)?SkyMap,?/, '')).sort(), quality).toEqual(['', 'Clouds', 'FogMap', 'ShadeMap']);
    }
  });

  it('are renewed as fast as the settings say', () => {
    for (const { name, sky: { parts, strips } } of Object.values(GRAPHICS)) {
      const { frames } = world(name, 13, 'fog');
      const long = frames(strips * 6);
      expect(shareOf(long, 'Clouds'), name).toBeCloseTo(6);
      expect(shareOf(long, 'ShadeMap'), name).toBeCloseTo(6);
      expect(shareOf(long, 'FogMap'), name).toBeCloseTo(12);
      expect(shareOf(long, 'SkyMap') / ((strips * 6) / parts), name).toBeCloseTo(1, 0);
    }
  });

  it('are there at once after a jump of the clock', () => {
    const { conditions, frames } = world('low');
    frames(7);
    conditions.setTime(19);
    const [frame] = frames(1);
    for (const name of ['Clouds', 'SkyRing', 'SkyMap', 'ShadeMap']) expect(shareOf([frame!], name), name).toBeCloseTo(1);
  });

  it('while the weather changes the sky is painted whole in every frame, and a deck of clouds opens and closes by the same way in each', () => {
    for (const { name, sky: { strips } } of Object.values(GRAPHICS)) {
      const { conditions, atmosphere: { clouds }, frames } = world(name, 19.3, 'rain');
      conditions.setWeather('clear');
      frames(2 * strips); // until the first picture after a jump has another one to slide to
      const ways: number[] = [];
      let before = { share: clouds.share, newer: clouds.newer };
      for (let k = 0; k < 3 * strips; k++) {
        const [frame] = frames(1);
        expect(shareOf([frame!], 'SkyMap'), name).toBeCloseTo(1);
        const { share, older, newer } = clouds;
        const next = newer !== before.newer; // from a finished picture on to the one after it
        if (next) expect([before.share, older], name).toEqual([1, before.newer]);
        ways.push(share - (next ? 0 : before.share));
        before = { share, newer };
      }
      for (const way of ways) expect(way, name).toBeCloseTo(1 / strips, 9);
      frames(26 * 60);
      expect(conditions.coming).toBe(false);
      expect(shareOf(frames(40), 'SkyMap') / 40, `${name}: and in turns again when the new weather is there`).toBeLessThan(0.6);
    }
  });

  it('do not wait for their turn while the light changes fast: the sky is painted more often then, and more of it', () => {
    const { conditions, frames } = world('low', 20.4);
    const calm = frames(40);
    conditions.pace = 60;
    frames(10);
    const dusk = frames(40);
    const often = (list: (typeof painted)[]) => list.filter((frame) => frame.some(({ name }) => name === 'SkyMap')).length;
    expect(often(calm)).toBe(10);
    expect(often(dusk)).toBeGreaterThan(16);
    expect(shareOf(dusk, 'SkyMap')).toBeGreaterThan(1.3 * shareOf(calm, 'SkyMap'));
  });
});
