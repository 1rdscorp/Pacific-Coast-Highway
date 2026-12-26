/** What a change of the picture quality must not leave on the graphics card. That nothing else is left there is counted in the browser: tests/e2e/memory.mjs. */
import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { LandView } from '../../src/render/LandView';
import { SkyDome } from '../../src/world/atmosphere/SkyDome';
import type { SkyMap } from '../../src/world/atmosphere/SkyMap';
import { TileGrid } from '../../src/world/terrain/tileShape';

it('land that is built anew takes the grid that is there already', () => {
  const grid = TileGrid.of(16);
  expect(TileGrid.of(16)).toBe(grid);
  expect(TileGrid.of(8)).not.toBe(grid);
  expect(TileGrid.of(8).cells).toBe(8);
});

it('nobody can look any more at a picture that is thrown away', () => {
  const view = new LandView();
  const picture = new THREE.WebGLRenderTarget(4, 4, { samples: 4, depthTexture: new THREE.DepthTexture(4, 4) });
  const gl = { getRenderTarget: () => picture, render() {}, autoClear: true } as unknown as THREE.WebGLRenderer;
  expect(view.capture(gl, new THREE.Camera())).toBe(true);
  const { landColour, landDepth } = view.uniforms;
  expect([landColour.value, landDepth.value]).toEqual([picture.texture, picture.depthTexture]);
  view.dispose();
  expect([landColour.value, landDepth.value]).toEqual([null, null]);
});

it('the plain picture that stands in for the moon goes when that has arrived', async () => {
  const thrown: THREE.Texture[] = [];
  const dome = new SkyDome({ uniforms: {} } as SkyMap);
  const { moonFace } = dome.mesh.material.uniforms;
  const watch = (texture: THREE.Texture) => { texture.addEventListener('dispose', () => thrown.push(texture)); return texture; };
  const [plain, moon] = [watch(moonFace!.value as THREE.Texture), watch(new THREE.Texture())];
  vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockResolvedValue(moon as THREE.Texture<HTMLImageElement>);
  dome.loadMoon('moon.webp');
  await vi.waitFor(() => expect(moonFace!.value).toBe(moon));
  expect(thrown).toEqual([plain]);
  dome.dispose();
  expect(thrown).toEqual([plain, moon]);
});
