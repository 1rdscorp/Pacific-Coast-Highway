/** Ties the ground shaders to three.js materials. All tiles share one compiled program per kind. */
import * as THREE from 'three';
import { GROUND_COLOR, GROUND_NORMAL, GROUND_ROUGHNESS } from './groundRules';
import { FULL_GROUND } from './groundShader';
import { LOW_GROUND } from './groundShaderLow';
import { TILE_BEGIN, TILE_BEGIN_SHADOW, TILE_GROUND, TILE_PROJECT, TILE_VERTEX_HEAD } from './tileShader';

/** Values that differ from tile to tile. */
export interface TileUniforms {
  [name: string]: THREE.IUniform;
  uSize: { value: number };
  /** Lowest height as a whole number of steps, and the size of a step in metres. */
  uLow: { value: number };
  uUnit: { value: number };
  /** Depth of the skirts. */
  uSkirt: { value: number };
  /** How far the shadow-casting copy is sunk into the ground. */
  uSink: { value: number };
  /** Distance where blending to the coarser level starts, and 1 / length of the blend. */
  uMorph: { value: THREE.Vector2 };
  uPhoto: { value: THREE.Texture | null };
  /** Part of the photo this tile uses: offset x, offset z, scale. */
  uPhotoArea: { value: THREE.Vector3 };
}

/** Values all tiles share. */
export type SharedUniforms = Record<string, THREE.IUniform> & { uEye: { value: THREE.Vector3 } };

/** 'full' blends all the scans, 'photo' is the cheap version for Low. */
export type GroundKind = 'photo' | 'full';

export function makeTileUniforms(): TileUniforms {
  return {
    uSize: { value: 1 }, uLow: { value: 0 }, uUnit: { value: 1 }, uSkirt: { value: 1 }, uSink: { value: 0 },
    uMorph: { value: new THREE.Vector2(1e9, 1) }, uPhoto: { value: null }, uPhotoArea: { value: new THREE.Vector3(0, 0, 1) },
  };
}

/** Swaps shader chunks and complains if three.js ever renames one, instead of silently drawing nonsense. */
function rewrite(source: string, changes: Record<string, string>): string {
  for (const [chunk, code] of Object.entries(changes)) {
    const tag = `#include <${chunk}>`;
    if (!source.includes(tag)) throw new Error(`Shader chunk <${chunk}> not found in three.js r${THREE.REVISION}`);
    source = source.replace(tag, code);
  }
  return source;
}

export function makeGroundMaterial(kind: GroundKind, shared: SharedUniforms, tile: TileUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  m.customProgramCacheKey = () => `ground-${kind}`;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, tile);
    shader.vertexShader = rewrite(shader.vertexShader, {
      common: `#include <common>\n${TILE_VERTEX_HEAD}
        attribute vec4 aGround;
        attribute float aRoadside; // only tiles beside the road have it; elsewhere WebGL supplies 0
        varying vec3 vGroundAt; varying vec3 vGroundUp; varying vec4 vGround; varying vec2 vTile; varying float vRoadside;`,
      beginnormal_vertex: `${TILE_GROUND}\nvec3 objectNormal = groundUp;`,
      begin_vertex: `${TILE_BEGIN}\nvGroundAt = groundAt;\nvGroundUp = groundUp;\nvGround = aGround;\nvTile = position.xz;\nvRoadside = aRoadside;`,
      project_vertex: TILE_PROJECT,
      // skirts are shaded and shadowed like the edge they hang from
      worldpos_vertex: 'vec4 worldPosition = vec4(groundAt, 1.0);',
    });
    shader.fragmentShader = rewrite(shader.fragmentShader, {
      common: `#include <common>\n${kind === 'full' ? FULL_GROUND : LOW_GROUND}`,
      map_fragment: GROUND_COLOR,
      roughnessmap_fragment: `#include <roughnessmap_fragment>\n${GROUND_ROUGHNESS}`,
      normal_fragment_begin: `#include <normal_fragment_begin>\n${GROUND_NORMAL}`,
    });
  };
  return m;
}

/**
 * Draws the same shape into the sun's shadow map, sunk a little into the ground. That keeps a slope from
 * shading itself through rounding, at the price of a shadow edge that is a few decimetres short.
 */
export function makeGroundShadowMaterial(shared: SharedUniforms, tile: TileUniforms): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial();
  m.customProgramCacheKey = () => 'ground-shadow';
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, tile);
    shader.vertexShader = rewrite(shader.vertexShader, {
      common: `#include <common>\n${TILE_VERTEX_HEAD}\nuniform float uSink;`,
      begin_vertex: `${TILE_GROUND}\n${TILE_BEGIN_SHADOW}`,
      project_vertex: TILE_PROJECT,
    });
  };
  return m;
}
