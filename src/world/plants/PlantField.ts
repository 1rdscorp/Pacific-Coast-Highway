/** Draws every visible plant of one species: one instanced mesh for each detail level of its model. */
import * as THREE from 'three';
import { cullByCopies } from '../inView';
import { makePlantMaterials, type PlantMaterialOptions, type PlantMaterials } from './PlantMaterial';
import type { PlantGroup } from './Planter';

interface Level {
  meshes: THREE.Mesh<THREE.InstancedBufferGeometry>[];
  place: Float32Array;
  look: Uint32Array;
  tint: Uint32Array;
  attributes: THREE.InstancedBufferAttribute[];
  count: number;
}

const START_SIZE = 1024;

export class PlantField {
  readonly group = new THREE.Group();
  private readonly levels: Level[] = [];
  private readonly materials = new Map<THREE.Material, PlantMaterials>();
  private anchorX = 0;
  private anchorZ = 0;
  private eyeX = 0;
  private eyeY = 0;
  private eyeZ = 0;
  /** Squares of the distances where the middle and far models take over. */
  private readonly middle2: number;
  private readonly far2: number;

  /** `firstLevel` 1 leaves out the close-up model altogether. `shadowLevels` is how many levels cast shadows. */
  constructor(name: string, model: THREE.Group, options: PlantMaterialOptions, firstLevel: number, shadowLevels: number) {
    this.group.name = `plants ${name}`;
    this.middle2 = options.detail[0] ** 2;
    this.far2 = options.detail[1] ** 2;
    const levels = modelLevels(model);
    for (let l = 0; l < 3; l++) {
      const parts = levels[Math.min(Math.max(l, firstLevel), levels.length - 1)]!;
      const level: Level = { meshes: [], place: new Float32Array(0), look: new Uint32Array(0), tint: new Uint32Array(0), attributes: [], count: 0 };
      for (const part of parts) {
        const materials = this.materials.get(part.material) ?? makePlantMaterials(part.material, options);
        this.materials.set(part.material, materials);
        const g = new THREE.InstancedBufferGeometry();
        for (const [key, a] of Object.entries(part.geometry.attributes)) g.setAttribute(key, a);
        g.setIndex(part.geometry.index);
        const mesh = new THREE.Mesh(g, materials.draw);
        mesh.customDepthMaterial = materials.shadow;
        mesh.frustumCulled = false; // squares out of view are left out by PlantView.ts
        mesh.castShadow = l < shadowLevels;
        mesh.receiveShadow = true;
        mesh.visible = false;
        mesh.name = `${name} ${l}`;
        level.meshes.push(mesh);
        this.group.add(mesh);
      }
      this.levels.push(level);
      this.grow(level, START_SIZE);
    }
  }

  /** For plants that several cameras share, like the mirrors: one that sees none of them does not draw them. `radius` as in cullByCopies. */
  share(radius: number): void {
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
    if (nearest * nearest > this.far2) {
      this.addFar(plants, x0, z0, count);
      return;
    }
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
      const level = this.levels[d2 < this.middle2 ? 0 : d2 < this.far2 ? 1 : 2]!;
      if (level.count === level.look.length) this.grow(level, level.count * 2);
      const n = level.count++;
      const q = n * 4;
      level.place[q] = x + dx;
      level.place[q + 1] = y;
      level.place[q + 2] = z + dz;
      level.place[q + 3] = p[o + 3]!;
      level.look[n] = plants.look[k]!;
      level.tint[n] = plants.tint[k]!;
    }
  }

  /** The same for squares where every plant is far away: nothing to decide, so it is just a quick copy. */
  private addFar(plants: PlantGroup, x0: number, z0: number, count: number): void {
    const level = this.levels[2]!;
    while (level.count + count > level.look.length) this.grow(level, level.look.length * 2);
    level.look.set(plants.look.subarray(0, count), level.count);
    level.tint.set(plants.tint.subarray(0, count), level.count);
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
    this.group.updateMatrixWorld(true);
    for (const l of this.levels) {
      for (const m of l.meshes) {
        m.visible = l.count > 0;
        m.geometry.instanceCount = l.count;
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
    const { place, look, tint } = level;
    level.place = new Float32Array(size * 4);
    level.look = new Uint32Array(size);
    level.tint = new Uint32Array(size);
    level.place.set(place);
    level.look.set(look);
    level.tint.set(tint);
    level.attributes = [
      new THREE.InstancedBufferAttribute(level.place, 4),
      new THREE.InstancedBufferAttribute(new Uint8Array(level.look.buffer), 4, true),
      new THREE.InstancedBufferAttribute(new Uint8Array(level.tint.buffer), 4, true),
    ];
    for (const a of level.attributes) a.setUsage(THREE.DynamicDrawUsage);
    for (const m of level.meshes) {
      m.geometry.dispose(); // frees the old buffers; the rest is uploaded again when next drawn
      ['aPlace', 'aLook', 'aTint'].forEach((key, i) => m.geometry.setAttribute(key, level.attributes[i]!));
    }
  }

  get plants(): number {
    return this.levels.reduce((n, l) => n + l.count, 0);
  }

  dispose(): void {
    for (const l of this.levels) for (const m of l.meshes) m.geometry.dispose();
    for (const [source, m] of this.materials) {
      for (const value of Object.values(source)) if (value instanceof THREE.Texture) value.dispose();
      m.draw.dispose();
      m.shadow.dispose();
    }
  }
}

interface Part { geometry: THREE.BufferGeometry; material: THREE.Material }

/** The meshes under the nodes lod0, lod1, lod2. A model without such nodes is used whole at every distance. */
function modelLevels(model: THREE.Group): Part[][] {
  model.updateMatrixWorld(true);
  const levels: Part[][] = [];
  const collect = (root: THREE.Object3D): Part[] => {
    const parts: Part[] = [];
    root.traverse((o) => {
      if (o instanceof THREE.Mesh) parts.push({ geometry: (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrixWorld), material: o.material as THREE.Material });
    });
    return parts;
  };
  for (let l = 0; l < 3; l++) {
    const node = model.getObjectByName(`lod${l}`);
    if (node) levels.push(collect(node));
  }
  return levels.length ? levels : [collect(model)];
}
