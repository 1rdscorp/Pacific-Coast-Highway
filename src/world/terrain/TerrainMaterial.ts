/** Ties the ground shaders to three.js materials. All tiles share one compiled program per kind. */
import * as THREE from 'three';
import { oneList } from '../../render/oneList';
import { GROUND_COLOR, GROUND_NORMAL, GROUND_ROUGHNESS, GROUND_SHINE } from './groundRules';
import { FULL_GROUND } from './groundShader';
import { LOW_GROUND } from './groundShaderLow';
import { OPEN_SKY, openSun } from './openShader';
import { TILE_BEGIN, TILE_BEGIN_SHADOW, TILE_GROUND, TILE_OPENNESS, TILE_OPENNESS_HEAD, TILE_PROJECT, TILE_VERTEX_HEAD } from './tileShader';

/** Values that differ from tile to tile. They have to be there before it is drawn for the first time, and do not change afterwards. The picture may. */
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
  /** Shares of slabs and of crumbling rock along its northern edge, and along its southern one. */
  uKinds: { value: THREE.Vector4 };
}

/** What all tiles share, besides landNumbers.ts: their pictures, and how far the shadow pictures reach. */
export type SharedUniforms = Record<string, THREE.IUniform> & { uShadowReach: { value: number } };

/** 'full' blends all the scans, 'photo' is the cheap version for Low. */
export type GroundKind = 'photo' | 'full';

export function makeTileUniforms(): TileUniforms {
  return {
    uSize: { value: 1 }, uLow: { value: 0 }, uUnit: { value: 1 }, uSkirt: { value: 1 }, uSink: { value: 0 },
    uMorph: { value: new THREE.Vector2(1e9, 1) }, uPhoto: { value: null }, uPhotoArea: { value: new THREE.Vector3(0, 0, 1) }, uKinds: { value: new THREE.Vector4() },
  };
}

/** Swaps shader chunks and complains if three.js ever renames one, instead of silently drawing nonsense. */
function rewrite(source: string, changes: Record<string, string>): string {
  for (const [chunk, code] of Object.entries(changes)) {
    const tag = `#include <${chunk}>`;
    if (!source.includes(tag)) throw new Error(`Shader chunk <${chunk}> not found in three.js r${THREE.REVISION}`);
    source = source.replace(tag, () => code);
  }
  return source;
}

/**
 * The vertex code of something that is painted like the ground. `head` goes ahead of everything, `ground` declares groundAt and groundUp, `begin` and `shadow` say where the
 * vertex is drawn. `solid` is rock all over, and never turns to loose stones where it is level. `loose` is for things that lie on the ground: they bring their own
 * colour, vOwnColour, in place of the photo, and the place where their rock is looked up in the scans, vRockAt.
 */
export interface GroundShape {
  name: string; head: string; ground: string; begin: string; shadow: string; varyings: string; project: string; solid?: true; loose?: true;
}

const TILE: GroundShape = {
  name: 'tile', ground: TILE_GROUND, begin: TILE_BEGIN, shadow: TILE_BEGIN_SHADOW, project: TILE_PROJECT,
  head: `${TILE_VERTEX_HEAD}
    attribute vec4 aGround;
    attribute float aRoadside; // only tiles beside the road have it; elsewhere WebGL supplies 0
    ${TILE_OPENNESS_HEAD}
    uniform vec4 uKinds;`,
  varyings: `vGroundAt = groundAt; vGroundUp = groundUp; vGroundFace = groundUp;
    vGround = aGround; vTile = position.xz; vRoadside = aRoadside; vRocks = mix(uKinds.xy, uKinds.zw, position.z);
    ${TILE_OPENNESS}`,
};
const VARYINGS = /* glsl */ `
varying vec3 vGroundAt; varying vec3 vGroundUp; varying vec3 vGroundFace;
varying vec4 vGround; varying vec2 vTile; varying float vRoadside; varying vec3 vOpen; varying vec2 vRocks;
#ifdef LOOSE
  varying vec3 vOwnColour; varying vec3 vRockAt;
#endif`;

export function makeGroundMaterial(kind: GroundKind, shared: SharedUniforms, tile: TileUniforms, shape = TILE): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  m.defines = { ...m.defines, ...(shape.solid && { SOLID: '' }), ...(shape.loose && { LOOSE: '' }) };
  m.customProgramCacheKey = () => `ground-${kind}-${shape.name}`;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, tile);
    shader.vertexShader = rewrite(shader.vertexShader, {
      common: `#include <common>\n${VARYINGS}\n${shape.head}`,
      beginnormal_vertex: `${shape.ground}\nvec3 objectNormal = groundUp;`,
      begin_vertex: `${shape.begin}\n${shape.varyings}`,
      project_vertex: shape.project,
      // skirts are shaded and shadowed like the edge they hang from
      worldpos_vertex: 'vec4 worldPosition = vec4(groundAt, 1.0);',
    });
    shader.fragmentShader = rewrite(shader.fragmentShader, {
      common: `#include <common>\n${kind === 'full' ? FULL_GROUND : LOW_GROUND}`,
      map_fragment: GROUND_COLOR,
      roughnessmap_fragment: `#include <roughnessmap_fragment>\n${GROUND_ROUGHNESS}`,
      normal_fragment_begin: `#include <normal_fragment_begin>\n${GROUND_NORMAL}`,
      lights_physical_fragment: `#include <lights_physical_fragment>\n${GROUND_SHINE}`,
      lights_fragment_begin: openSun(),
      aomap_fragment: OPEN_SKY,
    });
    oneList(shader, { ...tile, uShadowReach: shared.uShadowReach });
  };
  return m;
}

/**
 * Draws the same shape into the sun's shadow map, sunk a little into the ground. That keeps a slope from
 * shading itself through rounding, at the price of a shadow edge that is a few decimetres short.
 */
export function makeGroundShadowMaterial(shared: SharedUniforms, tile: TileUniforms, shape = TILE): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial();
  m.customProgramCacheKey = () => `ground-shadow-${shape.name}`;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, tile);
    shader.vertexShader = rewrite(shader.vertexShader, {
      common: `#include <common>\n${VARYINGS}\n${shape.head}\nuniform float uSink;`,
      begin_vertex: `${shape.ground}\n${shape.shadow}`,
      project_vertex: shape.project,
    });
    oneList(shader, tile);
  };
  return m;
}
