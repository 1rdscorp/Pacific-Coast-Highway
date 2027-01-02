/**
 * A piece of a trail as it is drawn. A trail is land with a finer net: it has the numbers of a tile of terrain (terrain/tileShader.ts) at each of its corners and wears the same material, with the same photo. So
 * it joins the land without a seam, has all of its rock, rain, light and fog, and needs no shader of its own.
 */
import * as THREE from 'three';
import type { TileData } from '../../map/MapSection';
import { AROUND } from '../../map/openness';
import { cullByBox } from '../inView';
import { noFarShadow } from '../rocks/farShadows';
import { makeGroundMaterial, makeGroundShadowMaterial, makeTileUniforms, type TileUniforms } from '../terrain/TerrainMaterial';
import type { TileStyle } from '../terrain/TileView';

/** The part of a piece that lies on one tile of land. */
export interface Patch {
  tile: TileData;
  /** x and z in shares of the tile, and nothing in between. */
  position: Float32Array;
  /** Metres: its own height, and that into which it turns with distance. */
  height: Float32Array;
  /** x and z of the way the ground faces, for both heights. */
  normal: Int16Array;
  /** Rock, loose stones, earth, and green. On trodden ground what is missing of the earth is covered with leaves, and green is how much wheels have polished it. */
  ground: Uint8Array;
  /** 0 on the land, -1 where nothing grows on the trail, down to -2 where it is soaked. */
  trodden: Float32Array;
  /** Open sky for both heights, and the bulge for both: TILE_OPENNESS_HEAD. */
  sky: Uint8Array;
  skyline: Uint8Array;
  index: Uint16Array;
  low: number; high: number;
}

export const blankPatch = (tile: TileData, corners: number, index: Uint16Array): Patch => ({
  tile, index, low: Infinity, high: -Infinity,
  position: new Float32Array(corners * 3), height: new Float32Array(corners * 2), normal: new Int16Array(corners * 4), ground: new Uint8Array(corners * 4), trodden: new Float32Array(corners),
  sky: new Uint8Array(corners * 4), skyline: new Uint8Array(corners * AROUND),
});

/**
 * How far the copy that throws the shadow is sunk into the ground, in pixels of the shadow picture as they would be if that covered its whole reach. With less of it a side slope in the sun has fine stripes of
 * its own shade, and with more the ruts have none.
 */
const SINK = 0.5;

export interface PatchStyle {
  /** From so many metres on it turns into its second height, and is done after so many more. */
  morph: { from: number; over: number };
  /** The shadow picture that it is drawn into: pixels along one side, and how far it reaches, metres. */
  shadows: { mapSize: number; distance: number } | null;
  /** It lies on the shoulder of a road like a sheet of paper, and would flicker through that. */
  onTop: boolean;
}

/** `land` is what belongs to the tile under it (Terrain.uniformsOf). */
export function patchMesh(patch: Patch, land: TileUniforms, { kind, uniforms }: TileStyle, { morph, shadows, onTop }: PatchStyle): THREE.Mesh {
  const { tile: { x0, z0, size }, low, high } = patch;
  const own = { ...makeTileUniforms(), uPhoto: land.uPhoto, uPhotoArea: land.uPhotoArea, uKinds: land.uKinds };
  own.uSize.value = size;
  if (shadows) own.uSink.value = (SINK * shadows.distance) / shadows.mapSize;
  own.uMorph.value.set(morph.from, 1 / morph.over);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(patch.position, 3));
  g.setAttribute('aHeight', new THREE.BufferAttribute(patch.height, 2));
  g.setAttribute('aNormal', new THREE.BufferAttribute(patch.normal, 4, true));
  g.setAttribute('aGround', new THREE.BufferAttribute(patch.ground, 4, true));
  g.setAttribute('aRoadside', new THREE.BufferAttribute(patch.trodden, 1));
  g.setAttribute('aSky', new THREE.BufferAttribute(patch.sky, 4, true));
  const skyline = new THREE.InterleavedBuffer(patch.skyline, AROUND);
  g.setAttribute('aSkylineA', new THREE.InterleavedBufferAttribute(skyline, 4, 0, true));
  g.setAttribute('aSkylineB', new THREE.InterleavedBufferAttribute(skyline, 4, 4, true));
  g.setIndex(new THREE.BufferAttribute(patch.index, 1));
  const box = new THREE.Box3(new THREE.Vector3(Infinity, low, Infinity), new THREE.Vector3(-Infinity, high, -Infinity));
  for (const v of patch.index) {
    const x = patch.position[v * 3]! * size, z = patch.position[v * 3 + 2]! * size;
    box.min.x = Math.min(box.min.x, x);
    box.max.x = Math.max(box.max.x, x);
    box.min.z = Math.min(box.min.z, z);
    box.max.z = Math.max(box.max.z, z);
  }
  g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  const material = makeGroundMaterial(kind, uniforms, own);
  material.polygonOffset = onTop;
  material.polygonOffsetFactor = material.polygonOffsetUnits = -1;
  const mesh = new THREE.Mesh(g, material);
  cullByBox(mesh, box);
  mesh.receiveShadow = true;
  if (shadows) {
    mesh.castShadow = true;
    noFarShadow(mesh);
    material.shadowSide = THREE.DoubleSide; // as for the tiles around the camera
    mesh.customDepthMaterial = makeGroundShadowMaterial(uniforms, own);
  }
  mesh.position.set(x0, 0, z0);
  mesh.updateMatrix();
  mesh.matrixAutoUpdate = false;
  mesh.renderOrder = -1; // before the land, like the roads, which then skips everything hidden under it
  return mesh;
}

export function freePatch(mesh: THREE.Mesh): void {
  mesh.removeFromParent();
  mesh.geometry.dispose();
  (mesh.material as THREE.Material).dispose();
  mesh.customDepthMaterial?.dispose();
}
