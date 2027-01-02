/**
 * Draws every visible plant of one species: one instanced mesh for each detail level of its model. Where one level takes over from the next, both are drawn for a few metres,
 * and the shader lets the one appear before the other goes.
 */
import * as THREE from 'three';
import { standStill } from '../../render/still';
import { cullByCopies } from '../inView';
import { noFarShadow, NOTHING } from '../rocks/farShadows';
import { makePlantMaterials, type PlantMaterialOptions, type PlantMaterials, showsAttribute } from './PlantMaterial';
import { plantLevels } from './PlantModel';
import type { PlantGroup } from './Planter';
import { DRAWING } from './species';

interface Level {
  meshes: THREE.Mesh<THREE.InstancedBufferGeometry>[];
  place: Float32Array;
  look: Uint32Array;
  tint: Uint32Array;
  own: Uint32Array;
  skylineA: Uint32Array;
  skylineB: Uint32Array;
  attributes: THREE.InstancedBufferAttribute[];
  count: number;
}

/** What a plant brings along besides its place, four bytes of each. */
const PACKED = ['look', 'tint', 'own', 'skylineA', 'skylineB'] as const;
const START_SIZE = 1024;
/** Plants so many metres on each side of a change are gathered for both levels: the camera moves on before the next round. */
const SLACK = DRAWING.refreshMetres + DRAWING.behind;

export class PlantField {
  readonly group = new THREE.Group();
  private readonly levels: Level[] = [];
  /** One for all levels of detail that wear the same picture. */
  private readonly materials = new Map<string, PlantMaterials>();
  private readonly sources = new Set<THREE.Material>();
  /**
   * What has not been drawn yet. Until then it is shown with a single plant of no size, so that its picture and its shape are on the graphics card before the drive begins, and
   * not only when the first plant of a rare kind comes into view.
   */
  private readonly fresh = new Set<THREE.Mesh>();
  private anchorX = 0;
  private anchorZ = 0;
  private eyeX = 0;
  private eyeY = 0;
  private eyeZ = 0;
  /** Squares of the distances from which on the middle and the far model are drawn, and up to which the close-up and the middle one are. */
  private readonly from: readonly [middle: number, far: number];
  private readonly upTo: readonly [near: number, middle: number];

  /** `firstLevel` 1 leaves out the close-up model altogether. `shadowLevels` is how many levels cast shadows. */
  constructor(name: string, model: THREE.Group, options: PlantMaterialOptions, firstLevel: number, shadowLevels: number) {
    this.group.name = `plants ${name}`;
    const square = (v: number) => Math.max(0, v) ** 2;
    const [middle, far] = options.detail;
    this.from = [square(middle * (1 - DRAWING.change) - SLACK), square(far * (1 - DRAWING.change) - SLACK)];
    this.upTo = [middle > 0 ? square(middle + SLACK) : 0, far > 0 ? square(far + SLACK) : 0];
    const levels = plantLevels(model, options.species.rows);
    for (let l = 0; l < 3; l++) {
      const level: Level = {
        meshes: [], place: new Float32Array(0), look: new Uint32Array(0), tint: new Uint32Array(0), own: new Uint32Array(0), skylineA: new Uint32Array(0), skylineB: new Uint32Array(0),
        attributes: [], count: 0,
      };
      for (const part of levels[Math.min(Math.max(l, firstLevel), levels.length - 1)]!) {
        const worn = `${part.material.uuid} ${part.rows}`;
        const materials = this.materials.get(worn) ?? makePlantMaterials(part, options);
        this.materials.set(worn, materials);
        this.sources.add(part.material);
        const g = new THREE.InstancedBufferGeometry();
        g.setAttribute('aShow', showsAttribute(options.detail, l));
        for (const [key, a] of Object.entries(part.geometry.attributes)) g.setAttribute(key, a);
        g.setIndex(part.geometry.index);
        const mesh = new THREE.Mesh(g, materials.draw);
        mesh.customDepthMaterial = materials.shadow;
        mesh.castShadow = l < shadowLevels;
        // squares out of view are left out by PlantView.ts. Here only the shadow pictures ask: those that are empty now, and the far one, for which bushes are too small
        mesh.frustumCulled = mesh.castShadow;
        if (mesh.castShadow) {
          mesh.intersectsFrustum = (view) => view !== NOTHING;
          if (options.species.layer !== 'trees') noFarShadow(mesh);
        }
        mesh.receiveShadow = true;
        mesh.visible = false;
        mesh.name = `${name} ${l}`;
        this.fresh.add(mesh);
        mesh.onAfterRender = () => {
          this.fresh.delete(mesh);
          mesh.visible = level.count > 0;
          mesh.onAfterRender = () => {};
        };
        level.meshes.push(mesh);
        this.group.add(mesh);
      }
      this.levels.push(level);
      this.grow(level, START_SIZE);
    }
    standStill(this.group);
  }

  /** For plants that several cameras share, like the mirrors: one that sees none of them does not draw them. `radius` as in cullByCopies. */
  share(radius: number): void {
    this.fresh.clear(); // they wear what the main view wears
    for (const l of this.levels) {
      for (const m of l.meshes) {
        m.frustumCulled = true;
        cullByCopies(m, () => ({ places: l.place, first: 0, step: 4, count: l.count }), () => radius);
      }
    }
  }

  /** Starts a new set of plants. Positions are stored relative to an anchor near the camera, for precision. */
  begin(eyeX: number, eyeY: number, eyeZ: number): void {
    this.eyeX = eyeX;
    this.eyeY = eyeY;
    this.eyeZ = eyeZ;
    this.anchorX = Math.round(eyeX / 64) * 64;
    this.anchorZ = Math.round(eyeZ / 64) * 64;
    for (const l of this.levels) l.count = 0;
  }

  /** Adds the first `count` plants of a square whose corner is at (x0, z0) and whose nearest edge is `nearest` metres away. */
  add(plants: PlantGroup, x0: number, z0: number, count: number, nearest: number): void {
    if (nearest * nearest > this.upTo[1]) {
      this.addFar(plants, x0, z0, count);
      return;
    }
    const [fromMiddle, fromFar] = this.from;
    const [toNear, toMiddle] = this.upTo;
    const p = plants.place;
    const dx = x0 - this.anchorX;
    const dz = z0 - this.anchorZ;
    const ex = this.eyeX - x0;
    const ez = this.eyeZ - z0;
    for (let k = 0, o = 0; k < count; k++, o += 4) {
      const x = p[o]!;
      const y = p[o + 1]!;
      const z = p[o + 2]!;
      const d2 = (x - ex) * (x - ex) + (y - this.eyeY) * (y - this.eyeY) + (z - ez) * (z - ez);
      if (d2 < toNear) this.put(0, plants, k, x + dx, y, z + dz);
      if (d2 > fromMiddle && d2 < toMiddle) this.put(1, plants, k, x + dx, y, z + dz);
      if (d2 > fromFar) this.put(2, plants, k, x + dx, y, z + dz);
    }
  }

  private put(l: 0 | 1 | 2, plants: PlantGroup, k: number, x: number, y: number, z: number): void {
    const level = this.levels[l]!;
    if (level.count === level.look.length) this.grow(level, level.count * 2);
    const n = level.count++;
    const q = n * 4;
    const { place } = level;
    place[q] = x;
    place[q + 1] = y;
    place[q + 2] = z;
    place[q + 3] = plants.place[k * 4 + 3]!;
    level.look[n] = plants.look[k]!;
    level.tint[n] = plants.tint[k]!;
    level.own[n] = plants.own[k]!;
    level.skylineA[n] = plants.skylineA[k]!;
    level.skylineB[n] = plants.skylineB[k]!;
  }

  /** The same for squares where every plant is far away: nothing to decide, so it is just a quick copy. */
  private addFar(plants: PlantGroup, x0: number, z0: number, count: number): void {
    const level = this.levels[2]!;
    while (level.count + count > level.look.length) this.grow(level, level.look.length * 2);
    for (const key of PACKED) level[key].set(plants[key].subarray(0, count), level.count);
    const { place } = level;
    const p = plants.place;
    const dx = x0 - this.anchorX;
    const dz = z0 - this.anchorZ;
    for (let o = 0, q = level.count * 4; o < count * 4; o += 4, q += 4) {
      place[q] = p[o]! + dx;
      place[q + 1] = p[o + 1]!;
      place[q + 2] = p[o + 2]! + dz;
      place[q + 3] = p[o + 3]!;
    }
    level.count += count;
  }

  /** Hands the new set to the graphics card. */
  finish(): void {
    this.group.position.set(this.anchorX, 0, this.anchorZ);
    this.group.updateMatrix();
    this.group.updateMatrixWorld(true);
    for (const l of this.levels) {
      for (const m of l.meshes) {
        m.visible = l.count > 0 || this.fresh.has(m);
        m.geometry.instanceCount = Math.max(1, l.count); // the lists begin with zeros: a plant of no size
      }
      if (!l.count) continue;
      for (const a of l.attributes) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, l.count * 4);
        a.needsUpdate = true;
      }
    }
  }

  /** Makes room for `size` plants, keeping those already added. */
  private grow(level: Level, size: number): void {
    const { place } = level;
    level.place = new Float32Array(size * 4);
    level.place.set(place);
    for (const key of PACKED) {
      const before = level[key];
      level[key] = new Uint32Array(size);
      level[key].set(before);
    }
    level.attributes = [new THREE.InstancedBufferAttribute(level.place, 4), ...PACKED.map((key) => new THREE.InstancedBufferAttribute(new Uint8Array(level[key].buffer), 4, true))];
    for (const a of level.attributes) a.setUsage(THREE.DynamicDrawUsage);
    for (const m of level.meshes) {
      m.geometry.dispose(); // frees the old buffers; the rest is uploaded again when next drawn
      ['aPlace', 'aLook', 'aTint', 'aOwn', 'aSkylineA', 'aSkylineB'].forEach((key, i) => m.geometry.setAttribute(key, level.attributes[i]!));
    }
  }

  get plants(): number {
    return this.levels.reduce((n, l) => n + l.count, 0);
  }

  dispose(): void {
    for (const l of this.levels) for (const m of l.meshes) m.geometry.dispose();
    for (const source of this.sources) for (const value of Object.values(source)) if (value instanceof THREE.Texture) value.dispose();
    for (const m of this.materials.values()) {
      m.draw.dispose();
      m.shadow.dispose();
    }
  }
}
