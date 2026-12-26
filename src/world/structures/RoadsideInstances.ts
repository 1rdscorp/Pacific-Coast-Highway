/**
 * Draws hundreds of copies of a few small models with a handful of draw calls.
 *
 * Every copy has its place on the map. The ones near the camera are written into buffers on the graphics card: close
 * ones as the detailed model, the rest as a simpler one. The buffers are only rewritten after the camera has moved a
 * few metres. Positions in them are relative to a point near the camera, because the graphics card's numbers are too
 * coarse for millimetres at a distance of many kilometres.
 */
import * as THREE from 'three';
import type { ViewInfo, WorldContext } from '../context';
import { cullByCopies, instances } from '../inView';
import { throwsBack } from '../light/lampPatch';
import { BEND, bendable, bendableShadow } from './RoadsideBend';
import { cutModel } from './RoadsideCut';

/** One copy of a model. */
export interface Placement {
  /** Map coordinates. */
  x: number; y: number; z: number;
  /** How it is turned and stretched. The position part of the matrix is ignored. */
  turn: THREE.Matrix4;
  /** Multiplies the colours of the model. */
  tint?: THREE.Color;
  /** Only for guardrail panels: see RoadsideBend.ts. */
  bend?: THREE.Vector4;
  /** A number of its own for a shader: see `marked` in Detail. */
  mark?: number;
}

export interface Detail {
  /** Name in models.json. */
  model: string;
  /** Used up to this distance from the camera, metres, starting where the detail before it stops. */
  upTo: number;
  shadows?: boolean;
  /** Swaps the model's left and right. */
  mirror?: boolean;
  /** Bends each copy with its `bend`. */
  bend?: boolean;
  /** Name of the only material that takes on the `tint` of each copy. Without it the whole model does. */
  tinted?: string;
  /** Name of the attribute in which a shader finds the `mark` of each copy. */
  marked?: string;
  /** Draws only the part of the model above or below this height: see RoadsideCut.ts. */
  cut?: { height: number; keep: 'above' | 'below' };
}

type Drawn = THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

interface Level {
  upTo: number;
  shadows: boolean;
  meshes: THREE.InstancedMesh[];
  /** Distance from the origin of the model to its furthest corner. */
  size: number;
  matrix: THREE.InstancedBufferAttribute;
  tint: THREE.InstancedBufferAttribute;
  bend: THREE.InstancedBufferAttribute | null;
  mark: THREE.InstancedBufferAttribute | null;
  count: number;
  /** Everything drawn at this level: the nearest copy, and a box and ball around all of them. */
  nearest: number;
  box: THREE.Box3;
  ball: THREE.Sphere;
}

/** The camera may move this far before the buffers are rewritten, metres. */
const SLACK = 8;
/** Frames during which every model is drawn at least once, so its shader is ready before it first comes into view. */
const WARM_UP = 3;

/** Several sets of instances that load in the background and are thrown away together. */
export class RoadsidePools {
  private readonly pools: RoadsideInstances[] = [];
  private closed = false;

  constructor(private readonly ctx: WorldContext) {}

  /** `capacity` is the largest number of copies the set will ever hold. A missing model is reported and left out. */
  async add(name: string, details: Detail[], placements: Placement[], capacity = placements.length): Promise<RoadsideInstances | null> {
    if (!capacity) return null;
    const pool = new RoadsideInstances(this.ctx, name);
    try {
      await pool.load(details, capacity);
    } catch (e) {
      console.error(`Could not load the ${name}:`, e);
      return null;
    }
    if (this.closed) {
      pool.dispose();
      return null;
    }
    pool.add(placements);
    this.pools.push(pool);
    return pool;
  }

  update(view: ViewInfo): void {
    for (const p of this.pools) p.update(view);
  }

  dispose(): void {
    this.closed = true;
    for (const p of this.pools) p.dispose();
    this.pools.length = 0;
  }
}

export class RoadsideInstances {
  private readonly group = new THREE.Group();
  private readonly levels: Level[] = [];
  private readonly placements: Placement[] = [];
  private readonly at = new THREE.Vector3(Infinity, 0, 0);
  /** The largest stretch of any copy. */
  private stretch = 1;
  private warm = WARM_UP;

  constructor(private readonly ctx: WorldContext, name: string) {
    this.group.name = name;
  }

  async load(details: Detail[], capacity: number): Promise<void> {
    const made = await Promise.allSettled(details.map((d) => this.makeLevel(d, capacity)));
    const bad = made.filter((m) => m.status === 'rejected');
    if (bad.length === made.length) throw bad[0]!.reason;
    for (const { reason } of bad) console.error('A simpler or finer model is used instead:', reason);
    this.levels.push(...made.flatMap((m) => (m.status === 'fulfilled' ? [m.value] : [])));
    this.levels[this.levels.length - 1]!.upTo = details[details.length - 1]!.upTo;
    for (const l of this.levels) this.group.add(...l.meshes);
    this.ctx.root.add(this.group);
  }

  private async makeLevel(d: Detail, capacity: number): Promise<Level> {
    const buffer = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(THREE.DynamicDrawUsage);
    const level: Level = {
      upTo: d.upTo, shadows: !!d.shadows, meshes: [], size: 0, matrix: buffer(16), tint: buffer(3), bend: d.bend ? buffer(4) : null, mark: d.marked ? buffer(1) : null,
      count: 0, nearest: Infinity, box: new THREE.Box3(), ball: new THREE.Sphere(),
    };
    for (const part of await this.ctx.models.parts(d.model)) {
      const material = part.material as THREE.MeshStandardMaterial;
      await dressMaterial(this.ctx, material);
      if (d.mirror) mirror(part.geometry);
      if (d.cut) cutModel(part.geometry, d.cut.height, d.cut.keep);
      const mesh = new THREE.InstancedMesh(part.geometry, d.bend ? bendable(material) : material, 0);
      mesh.instanceMatrix = level.matrix;
      if (!d.tinted || d.tinted === material.name) mesh.instanceColor = level.tint;
      if (level.bend) {
        part.geometry.setAttribute(BEND, level.bend);
        mesh.customDepthMaterial = bendableShadow(material.name === 'steel');
      }
      if (level.mark) part.geometry.setAttribute(d.marked!, level.mark);
      mesh.name = `${d.model} ${part.name}`;
      mesh.castShadow = level.shadows;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.boundingSphere = level.ball;
      cullByCopies(mesh, instances(mesh), () => level.size * this.stretch);
      part.geometry.computeBoundingSphere();
      const own = part.geometry.boundingSphere!;
      level.size = Math.max(level.size, own.center.length() + own.radius);
      level.meshes.push(mesh);
    }
    return level;
  }

  add(placements: Placement[]): void {
    for (const p of placements) {
      this.placements.push(p);
      this.stretch = Math.max(this.stretch, p.turn.getMaxScaleOnAxis());
    }
    this.moved();
  }

  /** Call after changing the place or the turn of a copy. */
  moved(): void {
    this.at.x = Infinity; // look again at the next update
  }

  /** What is made of the material of that name, for things that blink or shine. */
  made(of: string): Drawn | undefined {
    return this.levels.flatMap((l) => l.meshes as Drawn[]).find(({ material }) => material.name === of);
  }

  update(view: ViewInfo): void {
    const far = Math.hypot(view.x - this.at.x, view.y - this.at.y, view.z - this.at.z) > SLACK;
    if (far) this.fill(view);
    if (this.warm > 0) this.warm--;
    else if (!far) return;
    const warming = this.warm > 0;
    const { shadows } = this.ctx.graphics;
    for (const l of this.levels) {
      for (const m of l.meshes) {
        m.count = warming ? Math.max(1, l.count) : l.count;
        m.visible = m.count > 0;
        m.frustumCulled = !warming;
        m.castShadow = l.shadows && !!shadows && (warming || l.nearest < shadows.distance + SLACK);
      }
    }
  }

  private fill(view: ViewInfo): void {
    this.at.set(view.x, view.y, view.z);
    const ax = Math.round(view.x);
    const az = Math.round(view.z);
    for (const l of this.levels) {
      l.count = 0;
      l.nearest = Infinity;
      l.box.makeEmpty();
    }
    for (const p of this.placements) {
      const d = Math.hypot(p.x - view.x, p.y - view.y, p.z - view.z);
      let level: Level | null = null;
      for (const l of this.levels) {
        if (d < l.upTo) {
          level = l;
          break;
        }
      }
      if (!level) continue;
      const n = level.count++;
      level.nearest = Math.min(level.nearest, d);
      level.box.expandByPoint(corner.set(p.x - ax, p.y, p.z - az));
      const m = level.matrix.array;
      p.turn.toArray(m as unknown as number[], n * 16);
      m[n * 16 + 12] = p.x - ax;
      m[n * 16 + 13] = p.y;
      m[n * 16 + 14] = p.z - az;
      (p.tint ?? PLAIN).toArray(level.tint.array, n * 3);
      if (level.mark) level.mark.array[n] = p.mark ?? 0;
      if (level.bend) (p.bend ?? STRAIGHT).toArray(level.bend.array as unknown as number[], n * 4);
    }
    for (const l of this.levels) {
      upload(l.matrix, l.count);
      upload(l.tint, l.count);
      if (l.bend) upload(l.bend, l.count);
      if (l.mark) upload(l.mark, l.count);
      l.box.getBoundingSphere(l.ball);
      l.ball.radius += l.size * this.stretch;
      for (const m of l.meshes) {
        m.position.set(ax, 0, az);
        m.updateMatrix();
      }
    }
  }

  dispose(): void {
    this.ctx.root.remove(this.group);
    for (const l of this.levels) {
      for (const m of l.meshes) {
        freeMesh(m);
        m.customDepthMaterial?.dispose();
        m.dispose();
      }
    }
  }
}

const corner = new THREE.Vector3();
const PLAIN = new THREE.Color(1, 1, 1);
const STRAIGHT = new THREE.Vector4();

function upload(a: THREE.InstancedBufferAttribute, count: number): void {
  if (!count) return;
  a.clearUpdateRanges();
  a.addUpdateRange(0, count * a.itemSize);
  a.needsUpdate = true;
}

function mirror(g: THREE.BufferGeometry): void {
  g.scale(-1, 1, 1);
  if (!g.index) g.setIndex(Array.from({ length: g.attributes.position!.count }, (_, k) => k));
  const index = g.index!;
  for (let k = 0; k < index.count; k += 3) {
    const a = index.getX(k);
    index.setX(k, index.getX(k + 1));
    index.setX(k + 1, a);
  }
}

/** Frees the graphics memory of a mesh. Shared pictures go too: the whole world is rebuilt together, never one part. */
export function freeMesh(mesh: THREE.Mesh): void {
  const m = mesh.material as THREE.MeshStandardMaterial;
  m.map?.dispose();
  m.normalMap?.dispose();
  m.dispose();
  mesh.geometry.dispose();
}

/** Sharpens a model's own picture, gives materials called "shared:concrete" and the like the game's texture of that name, and lets a "reflector" shine in headlights. */
export async function dressMaterial(ctx: WorldContext, m: THREE.MeshStandardMaterial): Promise<void> {
  if (m.name === 'reflector') throwsBack(m);
  if (m.map) m.map.anisotropy = ctx.graphics.anisotropy;
  else if (m.name.startsWith('shared:')) {
    const name = m.name.slice('shared:'.length);
    const plain = (e: unknown): null => {
      console.warn(`"${m.name}" stays plain:`, e);
      return null;
    };
    m.map = await ctx.textures.load(`${name}_c.webp`, true).catch(plain);
    if (ctx.graphics.terrain.materials === 'full') m.normalMap = await ctx.textures.load(`${name}_n.webp`).catch(plain);
  }
}
