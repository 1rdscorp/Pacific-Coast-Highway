/** On Low nothing but the outside of the vehicles is lit by the picture of the sky, which lights everything from Medium on. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Conditions } from '../../src/conditions/Conditions';
import { GRAPHICS } from '../../src/config/graphics';
import { VehicleSky } from '../../src/render/VehicleSky';
import type { Vehicle } from '../../src/vehicles/Vehicle';
import { Atmosphere } from '../../src/world/atmosphere/Atmosphere';

/** A vehicle of so many bodies, each with these materials. */
function vehicle(...bodies: THREE.Material[][]) {
  return {
    bodies: bodies.map((materials) => {
      const object = new THREE.Group();
      const model = new THREE.Group();
      object.add(model);
      for (const material of materials) model.add(new THREE.Mesh(new THREE.BoxGeometry(), material));
      return { object };
    }),
  } as unknown as Vehicle;
}
/** What the atmosphere wants to know of the renderer when nothing is painted. */
const card = { capabilities: { maxTextureSize: 16384 }, state: { buffers: { depth: { getReversed: () => true } } }, initRenderTarget: () => {} } as unknown as THREE.WebGLRenderer;
const standard = (name: string) => new THREE.MeshStandardMaterial({ name });

describe('the picture of the sky on the vehicles', () => {
  it('is on everything outside, the trailer too, but not in the cabin', () => {
    const [paint, chrome, wall] = [new THREE.MeshPhysicalMaterial({ name: 'paint', clearcoat: 1 }), standard('chrome'), standard('wall')];
    const cabin = [standard('interior'), standard('interior_cloth'), standard('interior_far')];
    const sky = new VehicleSky();
    sky.carry(vehicle([paint, chrome, ...cabin, new THREE.MeshBasicMaterial({ name: 'gauge' })], [wall]));
    for (const picture of [new THREE.Texture(), new THREE.Texture()]) { // a new one after a change of the picture quality
      sky.wear(picture, 0.3);
      expect([paint, chrome, wall].map((m) => m.envMap === picture && m.envMapIntensity === 0.3)).toEqual([true, true, true]);
      for (const m of cabin) expect(m.envMap, m.name).toBeNull();
    }
    const other = standard('paint');
    sky.carry(vehicle([other]));
    const picture = new THREE.Texture();
    sky.wear(picture, 1);
    expect(other.envMap).toBe(picture);
  });

  it('is taken at the start on every quality, lights the whole scene from Medium on, and follows the light bit by bit', () => {
    for (const preset of Object.values(GRAPHICS)) {
      const scene = new THREE.Scene();
      const conditions = new Conditions();
      const atmosphere = new Atmosphere(scene, preset, conditions);
      const picture = new THREE.Texture();
      let [taken, begun] = [0, 0];
      for (const painted of [atmosphere.map, atmosphere.clouds, atmosphere.shade, atmosphere.fogMap]) painted.paint = () => {};
      Object.assign(atmosphere.photo, { take: () => { taken++; return picture; }, begin: () => { begun++; }, step: () => false });
      const camera = new THREE.PerspectiveCamera();
      const frame = () => { atmosphere.update(camera, 1 / 60); atmosphere.prepare(card); };
      for (let k = 0; k < 5; k++) frame();
      expect([taken, begun]).toEqual([1, 0]);
      expect(atmosphere.sky).toBe(picture);
      const low = preset.name === 'low';
      expect(scene.environment === picture, preset.name).toBe(!low);
      expect(atmosphere.ambient.visible).toBe(low);
      if (!low) expect(scene.environmentIntensity).toBe(atmosphere.skyBrightness);
      expect(atmosphere.shadows?.map?.texture.format, 'one byte of colour beside the depths of shadows, not four').toBe(low ? undefined : THREE.RedFormat);
      conditions.pace = 3600; // one hour per second
      for (let k = 0; k < 6; k++) {
        conditions.update(1 / 60);
        frame();
      }
      expect(taken, 'only once in one go').toBe(1);
      expect(begun, 'again when the sun has moved').toBeGreaterThan(1);
      conditions.setTime(20);
      frame();
      expect(taken, 'all at once after a jump').toBe(2);
    }
  });

  it('takes the place of the two colours of ambient light in the shader, for the light on a surface as well as for what shines in it', () => {
    const both = ['lights_fragment_begin', 'lights_pars_begin'] as const;
    const uses = both.map((name) => THREE.ShaderChunk[name].split('hemisphereLights[ i ]')[0]!.split('#if').at(-1)!.split('\n')[0]!.trim());
    expect(uses).toEqual(both.map(() => '( NUM_HEMI_LIGHTS > 0 ) && ! defined( USE_ENVMAP )'));
  });
});
