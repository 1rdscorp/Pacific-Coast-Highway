/**
 * While one kind of weather turns into another the light slides. If it went by steps one would see them: all of the picture gets brighter or darker at once. What lights the world is measured
 * here in every frame, as Medium and High have it: the sun, and the photo of the sky (SkyPhoto) that lights road and walls. And the haze, clouds and mist that one sees.
 */
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Conditions } from '../../src/conditions/Conditions';
import type { WeatherName } from '../../src/config/conditions';
import { GRAPHICS } from '../../src/config/graphics';
import { sharedNumbers } from '../../src/render/sharedNumbers';
import { Atmosphere } from '../../src/world/atmosphere/Atmosphere';
import { luminance } from '../../src/world/atmosphere/layers';
import type { SkyLights } from '../../src/world/atmosphere/SkyMap';
import { Painter } from '../../src/world/ocean/Painter';

// The tables of the sky are made in small steps, as many in a frame as there is time for. Here each of them takes 0.2 ms by the clock, however busy this computer is.
beforeAll(() => {
  let clock = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => (clock += 0.2));
  vi.spyOn(Painter.prototype, 'paint').mockImplementation(() => {});
});
afterAll(() => { vi.restoreAllMocks(); });

const CHANGES = [['clear', 'fog'], ['fog', 'clear'], ['clear', 'rain'], ['rain', 'clear'], ['fog', 'rain'], ['rain', 'fog']] as const;
const HOURS = { 'at noon': 13, 'at 5 PM': 17, 'at 7 PM': 19, 'at 7:48 PM': 19.8, 'by moonlight': 22.75 };
/** Seconds that a change takes, and one more. */
const LONG = 26;

/** The sides of a cube, as a graphics card counts them: +x, -x, +y, -y, +z, -z. What a road sees of the sky, of hillsides and of the ground, and what a wall sees. */
const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map(([x, y, z]) => new THREE.Vector3(x, y, z));
const UP = 2;
const WALLS = [0, 1, 4, 5];
const SEES = { road: [0.86, 0.14, 0], wall: [0.33, 0.17, 0.5] };

/** Stands in for the graphics card where the photo of the sky is taken. `light` is what its smallest size, which lights all that does not shine, holds for each side of the cube. */
function pretendedCard(atmosphere: Atmosphere) {
  const cube = SIDES.map(() => 0);
  let small = cube; // its small sizes are made when the last side is there
  const light = SIDES.map(() => 0);
  const at = { target: null as THREE.WebGLRenderTarget | null, side: 0, size: 0 };
  const card = {
    capabilities: { maxTextureSize: 16384 }, state: { buffers: { depth: { getReversed: () => true } } }, initRenderTarget: () => {}, xr: { enabled: false }, coordinateSystem: THREE.WebGLCoordinateSystem,
    autoClear: true, getRenderTarget: () => at.target, getActiveCubeFace: () => at.side, getActiveMipmapLevel: () => at.size,
    setRenderTarget: (target: THREE.WebGLRenderTarget | null, side = 0, size = 0) => { Object.assign(at, { target, side, size }); },
    render: (stage: THREE.Object3D) => {
      const thing = stage instanceof THREE.Mesh ? stage : stage.children[0];
      if (!(thing instanceof THREE.Mesh) || !at.target) return;
      const { name, uniforms, blending, blendSrc, blendDst, blendAlpha } = thing.material as THREE.ShaderMaterial;
      if (name === 'SkyPhoto') {
        const { ground, hill, much } = uniforms as Record<string, { value: never }>;
        const parts = [luminance(atmosphere.skylight.toArray()) / Math.PI, luminance((hill!.value as THREE.Color).toArray()), luminance((ground!.value as THREE.Color).toArray())];
        cube[at.side] = SEES[at.side === UP ? 'road' : 'wall'].reduce((sum, share, k) => sum + share * parts[k]!, 0) * Math.PI * (much!.value as number);
        if (at.side === 5) small = [...cube];
      } else if (at.target.texture === atmosphere.sky && at.size === at.target.texture.mipmaps!.length - 1) {
        const over = blending === THREE.CustomBlending;
        if (over) expect([blendSrc, blendDst, card.autoClear]).toEqual([THREE.ConstantAlphaFactor, THREE.OneMinusConstantAlphaFactor, false]);
        light[at.side]! += (small[at.side]! - light[at.side]!) * (over ? blendAlpha : 1);
      }
    },
  };
  return { card: card as unknown as THREE.WebGLRenderer, light };
}

/** The world in this weather, with a clock that stands still. */
function world(weather: WeatherName, hours: number) {
  const conditions = new Conditions(weather, hours);
  conditions.pace = 0;
  const atmosphere = new Atmosphere(new THREE.Scene(), GRAPHICS.medium, conditions);
  Object.assign(conditions, { bank: atmosphere.bank, here: { x: 0, z: 0 } });
  const { card, light } = pretendedCard(atmosphere);
  atmosphere.reserve(card);
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 60, 0);
  const { lights } = atmosphere as unknown as { lights: SkyLights };
  const frame = (dt: number) => {
    conditions.update(dt);
    atmosphere.update(camera, dt);
    atmosphere.prepare(card);
  };
  /** How bright everything is, for the eyes of this moment. */
  const look = (): Record<string, number> => {
    const { sunDirection, skyBrightness, ambient } = atmosphere;
    const sun = luminance(atmosphere.sunlight.toArray());
    const lit = (side: number) => sun * Math.max(0, sunDirection.dot(SIDES[side]!)) + light[side]! * skyBrightness;
    const { hazeValues: v } = sharedNumbers;
    const haze = [0, 1, 2, 3].map((k) => {
      let waves = v[9]!;
      for (let n = 1; n <= 3; n++) waves += v[(1 + 2 * n) * 4 + 1]! * Math.cos((n * k * Math.PI) / 2) + v[(2 + 2 * n) * 4 + 1]! * Math.sin((n * k * Math.PI) / 2);
      return Math.exp(waves);
    });
    return {
      road: lit(UP), 'road on Low': sun * Math.max(0, sunDirection.y) + luminance(ambient.color.toArray()), eye: atmosphere.eye, ...Object.fromEntries(WALLS.map((side) => [`wall ${side}`, lit(side)])),
      ...Object.fromEntries(haze.map((light, k) => [`haze ${k}`, light])), mist: luminance(lights.mist.toArray()), clouds: luminance(lights.shade.toArray()) * (1 - lights.covered) + luminance(lights.deck.toArray()) * lights.covered,
    };
  };
  return { conditions, atmosphere, frame, look };
}

/** Two frames that differ by so much can be told apart when all of the picture does. */
const STEP = 0.005;

describe('while one weather turns into another, no light makes a step', () => {
  for (const [when, hours] of Object.entries(HOURS)) {
    for (const fps of [60, 20]) {
      it(`${when}, at ${fps} frames a second`, () => {
        for (const [from, to] of CHANGES) {
          const { conditions, frame, look } = world(from, hours);
          for (let k = 0; k < fps; k++) frame(1 / fps);
          conditions.setWeather(to);
          const seen = Array.from({ length: LONG * fps }, () => {
            frame(1 / fps);
            return look();
          });
          for (const what of Object.keys(seen[0]!)) {
            const change = seen.slice(1).map((now, k) => Math.log(now[what]! / seen[k]![what]!));
            const where = (k: number) => `${what}, ${from} to ${to}, after ${((k + 2) / fps).toFixed(2)} s`;
            const whole = /^(road|eye|clouds)/.test(what); // and not what looks to one side only, where the low sun comes out
            change.forEach((now, k) => {
              const [before, after] = [change[k - 1] ?? now, change[k + 1] ?? now];
              // it goes on as in the frames before and after this one
              expect(Math.abs(now - (before + after) / 2), where(k)).toBeLessThan(whole || fps === 60 ? STEP : 3 * STEP);
              // and nowhere fast, by the clock and not by frames
              expect(Math.abs(now) * fps, where(k)).toBeLessThan(60 * STEP * (whole ? 1.2 : 4));
            });
          }
        }
      });
    }
  }
});
