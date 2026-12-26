/**
 * Rock faces with real shapes around the camera: ledges, joints and blocks on road cuts and cliffs, in front of the smooth land of the map. A worker makes them, one
 * quarter of a terrain tile at a time, nearest first; crag.ts says how. They grow out of the ground with nearness and sink back into it, so none ever pops up.
 *
 * What is drawn stays on the graphics card alone. For the few faces around a vehicle the worker works out the same triangles once more, cut up for the physics.
 */
import * as THREE from 'three';
import type { TileData } from '../../map/MapSection';
import type { RockFaces } from '../../physics/CragColliders';
import { ONLY_MIRRORS } from '../../render/layers';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { cullByBox } from '../inView';
import type { Terrain } from '../terrain/Terrain';
import { makeGroundMaterial, makeGroundShadowMaterial, makeTileUniforms, type GroundShape, type TileUniforms } from '../terrain/TerrainMaterial';
import type { CragMesh, CragPlot } from './crag';
import type { CragReply, CragRequest } from './crag.worker';
import { CRAG_BEGIN, CRAG_BEGIN_SHADOW, CRAG_GROUND, CRAG_PROJECT, CRAG_VARYINGS, CRAG_VERTEX_HEAD } from './cragShader';
import { noFarShadow } from './farShadows';
import { distanceTo, onMap, type SolidPiece } from './pieces';

const SHAPE: GroundShape = {
  name: 'crag', solid: true, head: `${CRAG_VERTEX_HEAD}\nuniform vec2 uCragCorner;\nuniform float uSize;`,
  ground: CRAG_GROUND, begin: CRAG_BEGIN, shadow: CRAG_BEGIN_SHADOW, varyings: CRAG_VARYINGS, project: CRAG_PROJECT,
};
/** Each level turns into the next one over this last share of its reach. */
const CHANGE = 0.3;
/** Faces are made so many metres before they can be seen, and forgotten so many metres after. */
const AHEAD = 50;
const KEEP = 110;
/** What is near is looked for again after so many metres, or after so many frames if some of the land was not drawn yet. */
const LOOK_AGAIN = 8;
const PATIENCE = 20;
/** Pieces of land that the worker has in hand at the same time. */
const AT_ONCE = 2;
/** Without the faces that are nearer than this the picture is not finished, metres. */
const NEAR = 70;
/** Frames in which one empty face is drawn at the start, so that its shaders are ready before the first real one comes into view. */
const WARM_UP = 3;
/** The pieces of a face are asked for when somebody is so many metres short of needing them, and forgotten after so many frames in which nobody was that near. */
const SOON = 45;
const FORGET = 300;

interface Face {
  mesh: THREE.Mesh;
  fineCount: number;
  count: number;
  box: THREE.Box3;
  /** Drawn on the fine level. */
  fine: boolean;
  /** Belongs to the ground behind it, whose photo it shows. */
  tile: TileUniforms;
}
interface Quarter {
  key: string;
  tile: TileData;
  quarter: number;
  /** From the camera when it was asked for. */
  distance: number;
  face: Face | null;
  /** The face in pieces for the physics, and for how many frames nobody has been near it. */
  solid: SolidPiece[] | 'asked for' | null;
  idle: number;
}

export class Crags implements WorldPart, RockFaces {
  private readonly group = new THREE.Group();
  /** What has been made or is being made; without a face where there is no steep rock. */
  private readonly quarters = new Map<string, Quarter>();
  private readonly worker: Worker;
  private waiting: Quarter[] = [];
  private readonly inHand = new Set<Quarter>();
  /** Those whose faces are wanted in pieces. One goes to the worker in every frame, because putting together what it needs takes half a millisecond. */
  private readonly wanted: Quarter[] = [];
  private readonly arrived: Extract<CragReply, { mesh: unknown }>[] = [];
  private readonly at = new THREE.Vector3(Infinity, 0, 0);
  /** Frames until the next look, if the last one found land that was not drawn yet. */
  private again = Infinity;
  private readonly fades = { value: new THREE.Vector4() };
  private readonly reach: { fine: number; coarse: number };
  private readonly dummy: THREE.Mesh;
  private warm = WARM_UP;
  private ready = false;
  /** The worker cannot be had, for example because a newer build of the game has taken the place of this one on the web. Then the land stays smooth. */
  private broken = false;
  private closed = false;
  private readonly off: (() => void)[];

  constructor(private readonly ctx: WorldContext, private readonly terrain: Terrain, reach: { fine: number; coarse: number }) {
    this.reach = reach;
    this.fades.value.set(reach.fine * (1 - CHANGE), 1 / (reach.fine * CHANGE), reach.coarse * (1 - CHANGE), 1 / (reach.coarse * CHANGE));
    this.worker = new Worker(new URL('./crag.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }: MessageEvent<CragReply>) => {
      if ('solid' in data) this.takeIn(data);
      else this.arrived.push(data);
    };
    this.worker.onerror = (e) => {
      console.warn('Rock faces stay smooth:', e.message);
      this.broken = true;
      this.ready = false; // nobody waits for them any more
    };
    ctx.textures.bitmap('relief.webp', 512).then((relief) => {
      if (this.closed || this.broken) return relief.close();
      this.worker.postMessage({ relief, kinds: terrain.rocks } satisfies CragRequest, [relief]);
      this.ready = true;
    }, (e: unknown) => console.warn('Rock faces stay smooth:', e));
    this.dummy = this.meshOf(new THREE.BufferGeometry().setAttribute('aBase', new THREE.BufferAttribute(new Int16Array(12), 4)).setIndex([0, 1, 2]), makeTileUniforms(), 0);
    this.dummy.frustumCulled = false;
    this.group.name = 'crags';
    this.group.add(this.dummy);
    ctx.root.add(this.group);
    const { events } = ctx.section;
    this.off = [events.on('add', () => (this.at.x = Infinity)), events.on('remove', (t) => this.dropTile(t))];
  }

  /** Pieces of land in reach that are not dealt with yet. */
  get left(): number {
    return this.ready ? this.inHand.size + this.waiting.length + this.arrived.length : 0;
  }

  /** Faces close by are still being made. */
  get missing(): boolean {
    return this.ready && [...this.inHand, ...this.waiting].some((q) => q.distance < NEAR);
  }

  update(view: ViewInfo): void {
    if (this.warm > 0 && --this.warm === 0) this.dummy.visible = false;
    if (!this.ready) return;
    const next = this.arrived.shift();
    if (next) this.put(next);
    if (--this.again <= 0 || Math.hypot(view.x - this.at.x, view.y - this.at.y, view.z - this.at.z) > LOOK_AGAIN) this.look(view);
    while (this.inHand.size < AT_ONCE && this.waiting.length) this.ask(this.waiting.pop()!);
    const cut = this.wanted.shift();
    if (cut) this.worker.postMessage({ key: cut.key, plot: this.plotOf(cut), solid: true } satisfies CragRequest);
    eye.set(view.x, view.y, view.z);
    const { shadows } = this.ctx.graphics;
    for (const q of this.quarters.values()) {
      const { face } = q;
      if (!face) continue;
      if (Array.isArray(q.solid) && ++q.idle > FORGET) q.solid = null;
      const away = face.box.distanceToPoint(eye);
      face.mesh.visible = away < this.reach.coarse;
      face.mesh.castShadow = !!shadows && away < shadows.distance;
      face.fine = away < this.reach.fine;
      range(face, face.fine);
    }
  }

  /** Forgets what is far behind, and lists the pieces of land around the camera that have no face yet, furthest first. */
  private look(view: ViewInfo): void {
    this.at.set(view.x, view.y, view.z);
    const { cells } = this.ctx.section.manifest.terrain;
    const half = cells / 2;
    const reach = this.reach.coarse + AHEAD;
    for (const q of this.quarters.values()) {
      const { tile, face } = q;
      if (face && (face.box.distanceToPoint(this.at) > this.reach.coarse + KEEP || this.terrain.uniformsOf(tile) !== face.tile)) this.drop(q);
      else if (!face && Math.hypot(tile.x0 + half - view.x, tile.z0 + half - view.z) > this.reach.coarse + KEEP + 2 * cells) this.quarters.delete(q.key);
    }
    this.waiting = [];
    this.again = Infinity;
    const lo = (v: number) => Math.floor((v - reach) / cells);
    const hi = (v: number) => Math.floor((v + reach) / cells);
    for (let i = lo(view.x); i <= hi(view.x); i++) {
      for (let j = lo(view.z); j <= hi(view.z); j++) {
        const tile = this.ctx.section.tile(0, i, j);
        if (!tile) continue;
        for (let quarter = 0; quarter < 4; quarter++) {
          const key = `${i}/${j}/${quarter}`;
          if (this.quarters.has(key)) continue;
          const [x0, z0] = [tile.x0 + (quarter & 1) * half, tile.z0 + (quarter >> 1) * half];
          const beyond = (from: number, at: number, to: number) => Math.max(from - at, 0, at - to);
          const distance = Math.hypot(beyond(x0, view.x, x0 + half), beyond(tile.min, view.y, tile.max), beyond(z0, view.z, z0 + half));
          if (distance >= reach) continue;
          if (this.terrain.uniformsOf(tile)) this.waiting.push({ key, tile, quarter, distance, face: null, solid: null, idle: 0 });
          else this.again = PATIENCE;
        }
      }
    }
    this.waiting.sort((a, b) => b.distance - a.distance);
  }

  private ask(quarter: Quarter): void {
    this.quarters.set(quarter.key, quarter);
    this.inHand.add(quarter);
    this.worker.postMessage({ key: quarter.key, plot: this.plotOf(quarter), solid: false } satisfies CragRequest);
  }

  private plotOf({ tile, quarter }: Quarter): CragPlot {
    const { x0, z0, heights, attributes: { ground, sky } } = tile;
    return { cells: this.ctx.section.manifest.terrain.cells, quarter, x0, z0, heights, ground, sky, beside: this.terrain.gravelOf(tile) };
  }

  *near(at: THREE.Vector3, reach: number): Generator<SolidPiece> {
    for (const q of this.quarters.values()) {
      if (!q.face || q.face.box.distanceToPoint(at) > reach + SOON) continue;
      q.idle = 0;
      if (Array.isArray(q.solid)) {
        for (const piece of q.solid) if (distanceTo(piece, at) < reach) yield piece;
      } else if (!q.solid) {
        q.solid = 'asked for';
        this.wanted.push(q);
      }
    }
  }

  private takeIn({ key, solid }: Extract<CragReply, { solid: unknown }>): void {
    const q = this.quarters.get(key);
    if (!q) return;
    const half = this.ctx.section.manifest.terrain.cells / 2;
    q.solid = solid ? onMap(key, q.tile.x0 + (q.quarter & 1) * half, q.tile.z0 + (q.quarter >> 1) * half, solid) : [];
  }

  private put({ key, mesh }: Extract<CragReply, { mesh: unknown }>): void {
    for (const asked of this.inHand) if (asked.key === key) this.inHand.delete(asked);
    const q = this.quarters.get(key);
    if (!q || !mesh) return;
    const { cells } = this.ctx.section.manifest.terrain;
    const uniforms = this.terrain.uniformsOf(q.tile);
    if (!uniforms) {
      this.quarters.delete(key); // the ground there has gone meanwhile
      return;
    }
    q.face = this.faceOf(q, mesh, uniforms, cells / 2);
    this.group.add(q.face.mesh);
  }

  private faceOf({ tile, quarter }: Quarter, made: CragMesh, uniforms: TileUniforms, half: number): Face {
    const g = new THREE.BufferGeometry();
    g.setAttribute('aBase', once(made.base, 4));
    g.setAttribute('aFace', once(made.face, 4, true));
    g.setAttribute('aRock', once(made.normal, 4, true));
    g.setAttribute('aRockCoarse', once(made.coarse, 4, true));
    g.setIndex(once(made.index, 1));
    const mesh = this.meshOf(g, uniforms, quarter);
    const [x0, z0] = [tile.x0 + (quarter & 1) * half, tile.z0 + (quarter >> 1) * half];
    mesh.position.set(x0, made.middle, z0);
    mesh.updateMatrix();
    const local = new THREE.Box3(new THREE.Vector3(-2, made.low - made.middle, -2), new THREE.Vector3(half + 2, made.high - made.middle, half + 2));
    g.boundingSphere = local.getBoundingSphere(new THREE.Sphere());
    cullByBox(mesh, local);
    noFarShadow(mesh);
    const face: Face = { mesh, fineCount: made.fineCount, count: made.index.length, box: local.clone().translate(mesh.position), fine: false, tile: uniforms };
    mesh.onBeforeRender = (_gl, _scene, camera) => range(face, face.fine && !camera.layers.isEnabled(ONLY_MIRRORS));
    mesh.onAfterRender = () => range(face, face.fine);
    return face;
  }

  private meshOf(geometry: THREE.BufferGeometry, tile: TileUniforms, quarter: number): THREE.Mesh {
    const half = this.ctx.section.manifest.terrain.cells / 2;
    const own: TileUniforms = { ...tile, uCragFades: this.fades, uCragCorner: { value: new THREE.Vector2((quarter & 1) * half, (quarter >> 1) * half) } };
    const { kind, uniforms } = this.terrain.style;
    const material = makeGroundMaterial(kind, uniforms, own, SHAPE);
    material.shadowSide = THREE.DoubleSide; // it is a thin skin, open at the back
    const mesh = new THREE.Mesh(geometry, material);
    mesh.customDepthMaterial = makeGroundShadowMaterial(uniforms, own, SHAPE);
    mesh.receiveShadow = true;
    mesh.castShadow = !!this.ctx.graphics.shadows;
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = -1e-6; // just before the land, which it hides
    mesh.name = 'crag';
    return mesh;
  }

  private drop(q: Quarter): void {
    this.quarters.delete(q.key);
    if (!q.face) return;
    this.group.remove(q.face.mesh);
    free(q.face.mesh);
    q.face = null;
  }

  private dropTile(t: TileData): void {
    for (let quarter = 0; quarter < 4; quarter++) {
      const q = this.quarters.get(`${t.i}/${t.j}/${quarter}`);
      if (t.level === 0 && q) this.drop(q);
    }
  }

  dispose(): void {
    this.closed = true;
    for (const f of this.off) f();
    this.worker.terminate();
    for (const q of [...this.quarters.values()]) this.drop(q);
    free(this.dummy);
    this.ctx.root.remove(this.group);
  }
}

const eye = new THREE.Vector3();

/** Numbers that nobody needs any more once they are on the graphics card: a face can have two megabytes of them. */
function once(numbers: THREE.TypedArray, size: number, share = false): THREE.BufferAttribute {
  return new THREE.BufferAttribute(numbers, size, share).onUpload(function (this: THREE.BufferAttribute) { this.array = new (numbers.constructor as Uint8ArrayConstructor)(0); });
}

/** Draws the triangles of the fine level or those of the coarse one. */
function range({ mesh, fineCount, count }: Face, fine: boolean): void {
  if (fine) mesh.geometry.setDrawRange(0, fineCount);
  else mesh.geometry.setDrawRange(fineCount, count - fineCount);
}

function free(mesh: THREE.Mesh): void {
  mesh.geometry.dispose();
  (mesh.material as THREE.Material).dispose();
  mesh.customDepthMaterial?.dispose();
}
