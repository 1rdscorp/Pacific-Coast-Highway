/**
 * The cloudy noise of core/noise.ts as a texture. Used at several sizes to break up anything that would look
 * regular. Because it is a real texture the graphics card smooths it with distance, so it never shimmers.
 */
import * as THREE from 'three';
import { cloudyNoise, NOISE_SIZE } from '../../core/noise';

export function makeNoiseTexture(anisotropy: number): THREE.DataTexture {
  const t = new THREE.DataTexture(cloudyNoise(), NOISE_SIZE, NOISE_SIZE, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}
