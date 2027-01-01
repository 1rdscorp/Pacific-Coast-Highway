/** Builds the road's material: three.js's standard lighting with our own painted surface (roadShader.ts). */
import * as THREE from 'three';
import type { Byway } from '../../map/Byway';
import type { WorldContext } from '../context';
import type { Terrain } from '../terrain/Terrain';
import { makeNoiseTexture } from './noiseTexture';
import { LOOK } from './roadLook';
import { ROAD_COLOUR, ROAD_FRAGMENT_HEAD, ROAD_MIRROR, ROAD_NORMAL, ROAD_ROUGHNESS, ROAD_SHINE, ROAD_VERTEX, ROAD_VERTEX_HEAD } from './roadShader';

/**
 * Terrain tiles of 2048 m and up are too coarse to have the road cut into them. They start to blend in at
 * `from` and take over at `to`, both times detail x 1024 m; from then on the road is drawn this much higher.
 */
const FAR_LIFT = { from: 0.68, to: 0.96, metres: 3 };
/**
 * A shutter that is open for this share of a frame, or of the longest one in seconds. How long a streak a pixel can hold depends on how many looks the graphics
 * card takes along it (anisotropy): metres for each. With more everything would be blurred, across the road too.
 */
const SHUTTER = { share: 0.3, longest: 1 / 30, perLook: 0.006 };
/** Until the pictures of bumps have arrived: level ground of middling height. */
const LEVEL = [0.5, 0.5, 0.64];

export interface RoadMaterial {
  material: THREE.MeshStandardMaterial;
  uniforms: Record<string, THREE.IUniform>;
  /** 1 while the main view is painted, in which WetMirror.ts puts a second coat on the wet road, and 0 for the mirrors of the vehicle. */
  mirrored: { value: number };
  /** The same for the smaller roads: without paint, or of packed dirt. It is one program for all. */
  readonly byways: Record<Byway['kind'], THREE.MeshStandardMaterial>;
  /** Call once per frame: how fast the eye moves over the road, m/s. */
  rush(speed: number, dt: number): void;
  dispose(): void;
}

/** `ground` lends its scans of gravel and grass, or the grain that it has in their place on Low, which the land beside the road is painted with. */
export function makeRoadMaterial(ctx: WorldContext, ground: Pick<Terrain, 'style'>): RoadMaterial {
  // Low leaves out bumps, cracks and repairs and reads each texture once
  const simple = ctx.graphics.name === 'low';
  const noise = makeNoiseTexture(simple ? 1 : ctx.graphics.anisotropy);
  const spare: THREE.Texture[] = [];
  /** A plain texture with the right average until the real one has downloaded. */
  const surface = (file: string, mean: readonly number[], colour: boolean, format?: THREE.PixelFormat) => {
    const plain = onePixel(mean);
    spare.push(plain);
    const uniform: THREE.IUniform<THREE.Texture> = { value: plain };
    ctx.textures.load(file, colour).then((t) => {
      if (format) t.format = format;
      uniform.value = t;
    }).catch((e: unknown) => console.warn(`Road texture ${file} is missing:`, e));
    return uniform;
  };
  const mirrored = { value: 0 }, rush = { value: 0 };
  const uniforms: Record<string, THREE.IUniform> = {
    uMirrored: mirrored, uRush: rush, uByway: { value: 0 },
    uNoise: { value: noise },
    uAsphalt: surface('asphalt_c.webp', LOOK.asphalt.mean, true),
    uConcrete: surface('concrete_c.webp', LOOK.concrete.mean, true),
  };
  const coarse = ctx.graphics.terrain.detail * 1024;
  uniforms.uFarLift = { value: new THREE.Vector3(FAR_LIFT.from * coarse, 1 / ((FAR_LIFT.to - FAR_LIFT.from) * coarse), FAR_LIFT.metres) };
  if (simple) Object.assign(uniforms, ctx.atmosphere.map.uniforms, { uGravel: surface('gravel_c.webp', LOOK.gravel.mean, true) });
  else {
    uniforms.uAsphaltN = surface('asphalt_n.webp', LEVEL, false);
    uniforms.uConcreteN = surface('concrete_n.webp', [0.5, 0.5, LOOK.concrete.mapRough], false);
    uniforms.uCracks = surface('cracks.webp', [0, 0, 0], false, THREE.RGFormat);
  }
  for (const name of simple ? ['uGrain', 'uDetail'] : ['uScanColor', 'uScanNormal', 'uDetail']) uniforms[name] = ground.style.uniforms[name]!;

  /** The wet mirror of WetMirror.ts lies only on the highway. */
  const make = (own: Record<string, THREE.IUniform>) => {
  const material = new THREE.MeshStandardMaterial({ metalness: 0 });
  material.name = 'road';
  material.alphaToCoverage = ctx.graphics.msaa > 0; // smooths the broken edge of the verge
  if (simple) material.defines = { ...material.defines, ROAD_SIMPLE: '' };
  material.customProgramCacheKey = () => (simple ? 'road-simple' : 'road-full');
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, own);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${ROAD_VERTEX_HEAD}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${ROAD_VERTEX}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${ROAD_FRAGMENT_HEAD}`)
      .replace('#include <lights_physical_fragment>', ROAD_SHINE)
      .replace('#include <lights_fragment_maps>', ROAD_MIRROR)
      .replace('#include <map_fragment>', ROAD_COLOUR)
      .replace('#include <roughnessmap_fragment>', ROAD_ROUGHNESS)
      .replace('#include <normal_fragment_maps>', simple ? '' : ROAD_NORMAL);
  };
  return material;
  };
  const material = make({});
  const small = (kind: 1 | 2) => {
    const one = make({ uByway: { value: kind }, uMirrored: { value: 0 } });
    // where it leaves the highway it lies on the shoulder of that like a sheet of paper
    one.polygonOffset = true;
    one.polygonOffsetFactor = one.polygonOffsetUnits = -1;
    return one;
  };
  const dirt = small(2);
  const byways = { paved: small(1), dirt, trail: dirt };
  return {
    material, uniforms, mirrored, byways,
    rush: (speed, dt) => { rush.value = Math.min(speed * Math.min(dt, SHUTTER.longest) * SHUTTER.share, ctx.graphics.anisotropy * SHUTTER.perLook); },
    dispose: () => {
      for (const m of [material, byways.paved, dirt]) m.dispose();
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
