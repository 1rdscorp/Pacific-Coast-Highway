/** The graphics-card side of one terrain tile: shape, photo and material. */
import * as THREE from 'three';
import type { TileData } from '../../map/MapSection';
import { AROUND } from '../../map/openness';
import { ONLY_MIRRORS } from '../../render/layers';
import { cullByBox } from '../inView';
import {
  makeGroundMaterial, makeGroundShadowMaterial, makeTileUniforms, type GroundKind, type SharedUniforms, type TileUniforms,
} from './TerrainMaterial';
import type { TileGrid, TileShape } from './tileShape';

/** A tile blends into the next coarser level between these fractions of the distance at which it is swapped. */
const BLEND = { from: 0.68, to: 0.96 };
/** How deep skirts reach into the ground, and how far the shadow-casting copy is sunk: metres + share of the vertex spacing. */
const SKIRT = { metres: 0.4, spacings: 0.6 };
const SHADOW_SINK = { metres: 0.1, spacings: 0.2 };

/** Quadrants of a tile, as bits: see gridIndices(). */
const [NORTH, SOUTH, WEST, EAST] = [0b0011, 0b1100, 0b0101, 0b1010];

/** What all tiles of a terrain have in common. */
export interface TileStyle {
  kind: GroundKind;
  uniforms: SharedUniforms;
  anisotropy: number;
}

export class TileView {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  readonly uniforms: TileUniforms;
  readonly photo: THREE.Texture | null = null;
  /** Frame and time (seconds) it was last needed, by itself or by a finer tile inside it. */
  usedInFrame = 0;
  usedAt = 0;
  private readonly grid: TileGrid;
  private readonly size: number;
  /** Around the quadrants that are drawn. */
  private readonly box: THREE.Box3;
  private mask = 0;
  /** Its data has every vertex of the map, so every other one can be left out. */
  private readonly whole: boolean;
  private sparing = false;
  private sharpShadow = false;

  /** `roadside` marks gravel next to the road, see roadside.ts, and the beds of rills, see creekBeds.ts. `reach` is the distance to which this level is drawn. */
  constructor(private readonly style: TileStyle, t: TileData, shape: TileShape, roadside: Uint8Array | Float32Array | null, reach: number) {
    const { attributes: a, spacing, grid } = shape;
    this.grid = grid;
    this.size = t.size;
    this.whole = spacing === t.spacing;
    const u = (this.uniforms = makeTileUniforms());
    u.uSize.value = t.size;
    u.uLow.value = Math.round(a.base / a.unit);
    u.uUnit.value = a.unit;
    u.uSkirt.value = SKIRT.metres + SKIRT.spacings * spacing;
    u.uSink.value = SHADOW_SINK.metres + SHADOW_SINK.spacings * spacing;
    if (Number.isFinite(reach)) u.uMorph.value.set(reach * BLEND.from, 1 / (reach * (BLEND.to - BLEND.from)));
    if (t.photo) {
      const p = (this.photo = new THREE.Texture(t.photo));
      p.colorSpace = THREE.SRGBColorSpace;
      p.flipY = false;
      p.anisotropy = style.anisotropy;
      p.needsUpdate = true;
      u.uPhoto.value = p;
    } else u.uPhotoArea.value.set((t.i & 1) / 2, (t.j & 1) / 2, 0.5); // the finest tiles share their parent's photo

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', grid.position);
    g.setAttribute('aRim', grid.rim);
    g.setAttribute('aHeight', new THREE.BufferAttribute(a.height, 2));
    g.setAttribute('aNormal', new THREE.BufferAttribute(a.normal, 4, true));
    g.setAttribute('aGround', new THREE.BufferAttribute(a.ground, 4, true));
    g.setAttribute('aSky', new THREE.BufferAttribute(a.sky, 4, true));
    const skyline = new THREE.InterleavedBuffer(a.skyline, AROUND);
    g.setAttribute('aSkylineA', new THREE.InterleavedBufferAttribute(skyline, 4, 0, true));
    g.setAttribute('aSkylineB', new THREE.InterleavedBufferAttribute(skyline, 4, 4, true));
    if (roadside) g.setAttribute('aRoadside', new THREE.BufferAttribute(roadside, 1, roadside instanceof Uint8Array));
    // blending to the coarser level can lift or lower the ground a little beyond the tile's own range
    const slack = 4 * spacing;
    const box = (this.box = new THREE.Box3(new THREE.Vector3(0, t.min - slack, 0), new THREE.Vector3(t.size, t.max + slack, t.size)));
    g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const mesh = (this.mesh = new THREE.Mesh(g, makeGroundMaterial(style.kind, style.uniforms, u)));
    cullByBox(mesh, box, Infinity);
    // Every other vertex will do in the small picture of a mirror. On Low most tiles have no more than that anyway.
    if (this.whole) {
      mesh.onBeforeRender = (_gl, _scene, camera) => this.thin(camera.layers.isEnabled(ONLY_MIRRORS));
      mesh.onAfterRender = () => this.thin(false);
    }
    mesh.position.set(t.x0, 0, t.z0);
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    mesh.name = `terrain ${t.key}`;
  }

  /** Draws only the quadrants in `mask`; see gridIndices(). 0 hides the tile. `sparing` leaves out every other vertex. */
  show(mask: number, sparing = false): void {
    this.mesh.visible = mask !== 0;
    if (!mask || (mask === this.mask && sparing === this.sparing)) return;
    this.sparing = sparing;
    this.mask = mask;
    this.mesh.geometry.setIndex(this.grid.index[mask]!);
    this.thin(false);
    const { size } = this;
    const { min, max } = this.box;
    [min.x, max.x] = [mask & WEST ? 0 : size / 2, mask & EAST ? size : size / 2];
    [min.z, max.z] = [mask & NORTH ? 0 : size / 2, mask & SOUTH ? size : size / 2];
  }

  /** Draws the thinned-out copy of all triangles, which costs a quarter, or else what show() asked for. */
  private thin(always: boolean): void {
    const on = always || (this.sparing && this.whole);
    const full = this.grid.fullCount[this.mask]!;
    this.mesh.geometry.setDrawRange(on ? full : 0, on ? Infinity : full);
  }

  /** Lets the tile throw a shadow. `sharp` uses every triangle, for the ground right around the camera. */
  castShadow(on: boolean, sharp: boolean): void {
    const { mesh } = this;
    mesh.castShadow = on;
    this.sharpShadow = sharp;
    // Both faces, or light leaks in along the foot of a cut. The thinned copy bridges hollows, so its
    // sunny side would throw false specks of shadow; there only the side facing away from the sun counts.
    mesh.material.shadowSide = sharp ? THREE.DoubleSide : THREE.BackSide;
    if (!on || mesh.customDepthMaterial) return;
    mesh.customDepthMaterial = makeGroundShadowMaterial(this.style.uniforms, this.uniforms);
    mesh.onBeforeShadow = () => this.thin(!this.sharpShadow);
    mesh.onAfterShadow = () => this.thin(false);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    // take out what other tiles still use, or three.js would delete it from the graphics card for all of them
    const { geometry } = this.mesh;
    geometry.setIndex(null);
    geometry.deleteAttribute('position');
    geometry.deleteAttribute('aRim');
    geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.customDepthMaterial?.dispose();
    this.photo?.dispose();
  }
}
