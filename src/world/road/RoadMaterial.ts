/** Builds the road's material: three.js's standard lighting with our own painted surface (roadShader.ts). */
import * as THREE from 'three';
import type { WorldContext } from '../context';
import { makeNoiseTexture } from './noiseTexture';
import { LOOK } from './roadLook';
import { ROAD_COLOUR, ROAD_FRAGMENT_HEAD, ROAD_NORMAL, ROAD_ROUGHNESS, ROAD_SHINE, ROAD_VERTEX, ROAD_VERTEX_HEAD } from './roadShader';

/**
 * Terrain tiles of 2048 m and up are too coarse to have the road cut into them. They start to blend in at
 * `from` and take over at `to`, both times detail x 1024 m; from then on the road is drawn this much higher.
 */
const FAR_LIFT = { from: 0.68, to: 0.96, metres: 3 };

export interface RoadMaterial { material: THREE.MeshStandardMaterial; dispose(): void }

export function makeRoadMaterial(ctx: WorldContext): RoadMaterial {
  // Low leaves out bumps, cracks and repairs and reads each texture once
  const simple = ctx.graphics.name === 'low';
  const noise = makeNoiseTexture(ctx.graphics.anisotropy);
  const spare: THREE.Texture[] = [];
  /** A plain texture with the right average until the real one has downloaded. */
  const surface = (file: string, mean: readonly number[], colour: boolean) => {
    const plain = onePixel(mean);
    spare.push(plain);
    const uniform: THREE.IUniform<THREE.Texture> = { value: plain };
    ctx.textures.load(file, colour).then((t) => (uniform.value = t)).catch((e: unknown) => console.warn(`Road texture ${file} is missing:`, e));
    return uniform;
  };
  const flat = (rough: number) => [0.5, 0.5, rough];
  const uniforms: Record<string, THREE.IUniform> = {
    uNoise: { value: noise },
    uAsphalt: surface('asphalt_c.webp', LOOK.asphalt.mean, true),
    uGravel: surface('gravel_c.webp', LOOK.gravel.mean, true),
    uConcrete: surface('concrete_c.webp', LOOK.concrete.mean, true),
  };
  const coarse = ctx.graphics.terrain.detail * 1024;
  uniforms.uFarLift = { value: new THREE.Vector3(FAR_LIFT.from * coarse, 1 / ((FAR_LIFT.to - FAR_LIFT.from) * coarse), FAR_LIFT.metres) };
  if (!simple) {
    uniforms.uAsphaltN = surface('asphalt_n.webp', flat(LOOK.asphalt.mapRough), false);
    uniforms.uGravelN = surface('gravel_n.webp', flat(LOOK.gravel.mapRough), false);
    uniforms.uConcreteN = surface('concrete_n.webp', flat(LOOK.concrete.mapRough), false);
  }

  const material = new THREE.MeshStandardMaterial({ metalness: 0 });
  material.name = 'road';
  material.alphaToCoverage = ctx.graphics.msaa > 0; // smooths the broken edge of the verge
  if (simple) material.defines = { ...material.defines, ROAD_SIMPLE: '' };
  material.customProgramCacheKey = () => (simple ? 'road-simple' : 'road-full');
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${ROAD_VERTEX_HEAD}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${ROAD_VERTEX}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${ROAD_FRAGMENT_HEAD}`)
      .replace('#include <lights_physical_fragment>', ROAD_SHINE)
      .replace('#include <map_fragment>', ROAD_COLOUR)
      .replace('#include <roughnessmap_fragment>', ROAD_ROUGHNESS)
      .replace('#include <normal_fragment_maps>', simple ? '' : ROAD_NORMAL);
  };
  return {
    material,
    dispose: () => {
      material.dispose();
      noise.dispose();
      for (const t of spare) t.dispose();
    },
  };
}

function onePixel(rgb: readonly number[]): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([...rgb.map((v) => Math.round(v * 255)), 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}
