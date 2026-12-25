/** On Low nothing but the outside of the vehicles is lit by the picture of the sky, which lights everything from Medium on. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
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
const standard = (name: string) => new THREE.MeshStandardMaterial({ name });

describe('the picture of the sky on the vehicles', () => {
  it('is on everything outside, the trailer too, but not in the cabin', () => {
    const [paint, chrome, wall] = [new THREE.MeshPhysicalMaterial({ name: 'paint', clearcoat: 1 }), standard('chrome'), standard('wall')];
    const cabin = [standard('interior'), standard('interior_cloth'), standard('interior_far')];
    const sky = new VehicleSky();
    sky.carry(vehicle([paint, chrome, ...cabin, new THREE.MeshBasicMaterial({ name: 'gauge' })], [wall]));
    for (const picture of [new THREE.Texture(), new THREE.Texture()]) { // a new one after a change of the picture quality
      sky.wear(picture);
      expect([paint, chrome, wall].map((m) => m.envMap === picture)).toEqual([true, true, true]);
      for (const m of cabin) expect(m.envMap, m.name).toBeNull();
    }
    const other = standard('paint');
    sky.carry(vehicle([other]));
    const picture = new THREE.Texture();
    sky.wear(picture);
    expect(other.envMap).toBe(picture);
  });

  it('is taken once on every quality, and lights the whole scene from Medium on', () => {
    for (const preset of Object.values(GRAPHICS)) {
      const scene = new THREE.Scene();
      const atmosphere = new Atmosphere(scene, preset);
      const picture = new THREE.Texture();
      let taken = 0;
      atmosphere.dome.capture = () => {
        taken++;
        return picture;
      };
      for (let k = 0; k < 5; k++) atmosphere.prepare(null!);
      expect(taken).toBe(1);
      expect(atmosphere.sky).toBe(picture);
      const low = preset.name === 'low';
      expect(scene.environment === picture, preset.name).toBe(!low);
      expect(atmosphere.ambient.visible).toBe(low);
      atmosphere.setSun(new THREE.Vector3(0.3, 0.2, 0.5));
      atmosphere.prepare(null!);
      expect(taken, 'once more when the sun has moved').toBe(2);
    }
  });

  it('takes the place of the two colours of ambient light in the shader, for the light on a surface as well as for what shines in it', () => {
    const both = ['lights_fragment_begin', 'lights_pars_begin'] as const;
    const uses = both.map((name) => THREE.ShaderChunk[name].split('hemisphereLights[ i ]')[0]!.split('#if').at(-1)!.split('\n')[0]!.trim());
    expect(uses).toEqual(both.map(() => '( NUM_HEMI_LIGHTS > 0 ) && ! defined( USE_ENVMAP )'));
  });
});
