/**
 * Coastal scrub, grass and trees.
 *
 * Land near the camera is planted square by square, a little each frame (Planter decides what grows, from
 * the ground photo). Every few metres the visible plants are gathered into one instanced mesh per species
 * and detail level (PlantField), so thousands of plants cost a few dozen draw calls.
 */
import * as THREE from 'three';
import { tileKey, type TileData } from '../../map/MapSection';
import type { Trunk } from '../../physics/TreeColliders';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { canvasReader, GroundCover } from './GroundCover';
import { Keepout } from './Keepout';
import { keep, type PlantUniforms } from './PlantMaterial';
import { PlantField } from './PlantField';
import { GIRTH, LAST_RANK, Planter, type PlantGroup, type PlantSquare } from './Planter';
import { DRAWING, LAYERS, NAMES, SPECIES, type LayerName, type SpeciesName } from './species';

interface Wanted { key: number; x0: number; z0: number; distance: number }

interface LayerState {
  name: LayerName;
  reach: number;
  squares: Map<number, PlantSquare>;
  /** Squares still to be planted, nearest last. */
  waiting: Wanted[];
  scannedX: number; scannedZ: number;
}

const WAVE_PERIOD = 20 * Math.PI; // every wave in the wind repeats after this many seconds
const squareKey = (i: number, j: number): number => (i + 32768) * 65536 + (j + 32768);

export class Plants implements WorldPart {
  /** Plants drawn at the moment, for the statistics overlay and tests. */
  drawn = 0;
  private readonly layers: LayerState[] = [];
  private readonly fields = new Map<SpeciesName, PlantField>();
  private readonly planter: Planter;
  private readonly uniforms: PlantUniforms = { uEye: { value: new THREE.Vector3() }, uTime: { value: 0 } };
  private readonly off: () => void;
  private disposed = false;
  private modelsLoading = 0;
  /** New land arrived, so squares that had to wait may be planted now. */
  private landChanged = true;
  /** Gathering was put off in the last frame. */
  private rested = false;
  /** What one square costs on this computer, smoothed. */
  private typicalMs = 0.5;
  /** Until this time planting may take longer than usual. */
  private hurryUntil = 0;
  /** Species still to be gathered in this round. */
  private round: SpeciesName[] = [];
  private stale = true;
  /** Camera at the start of the last round, in map coordinates, so a jump of the origin does not count as movement. */
  private readonly lastEye = new THREE.Vector3(Infinity, 0, 0);
  private readonly lastAim = new THREE.Vector3();
  private readonly aim = new THREE.Vector3();
  /** The view a little wider than it is, for leaving out squares nobody can see. */
  private readonly wide = new THREE.PerspectiveCamera();
  private readonly frustum = new THREE.Frustum();
  private readonly sphere = new THREE.Sphere();

  constructor(private readonly ctx: WorldContext) {
    const { graphics, section } = ctx;
    const cover = new GroundCover(section.manifest.terrain.cells, canvasReader(section));
    this.planter = new Planter(section, cover, new Keepout(section.road, section.features), graphics.plantDensity, graphics.terrain.vertexStep);
    this.off = section.events.on('add', () => (this.landChanged = true));
    if (graphics.plantDensity <= 0) return;
    for (const name of Object.keys(LAYERS) as LayerName[]) {
      const { reach, reachPerView } = LAYERS[name];
      this.layers.push({ name, reach: reach + reachPerView * graphics.plantDistance, squares: new Map(), waiting: [], scannedX: Infinity, scannedZ: 0 });
    }
    for (const s of NAMES) void this.load(s);
  }

  /** True when everything in range has been planted. */
  get ready(): boolean {
    return this.layers.length === 0 || (this.modelsLoading === 0 && !this.stale && this.layers.every((l) => l.waiting.length === 0));
  }

  /** The player has only just arrived, and there are plants missing further away. */
  get hurrying(): boolean {
    return performance.now() < this.hurryUntil && this.nearestWaiting() !== null;
  }

  /** Trunks of the trees that have been planted within `reach` of a map position. */
  trunks(x: number, z: number, reach: number): Trunk[] {
    const out: Trunk[] = [];
    const planted = this.layers.find((l) => l.name === 'trees')?.squares;
    const { square } = LAYERS.trees;
    const cell = (v: number) => Math.floor(v / square);
    for (let i = cell(x - reach); planted && i <= cell(x + reach); i++) {
      for (let j = cell(z - reach); j <= cell(z + reach); j++) {
        const q = planted.get(squareKey(i, j));
        for (const [name, g] of Object.entries(q?.groups ?? {}) as [SpeciesName, PlantGroup][]) {
          const { trunk, height } = SPECIES[name];
          if (!trunk || !this.fields.has(name)) continue; // no model, no tree
          for (let k = 0; k < g.count; k++) {
            const [px, py, pz, size] = g.place.subarray(k * 4, k * 4 + 4) as unknown as [number, number, number, number];
            // the same turn and girth as in the shader
            const turn = (((g.look[k]! >>> 16) & 255) / 255) * 2 * Math.PI;
            const wide = size * (GIRTH[0] + (GIRTH[1] * (g.look[k]! >>> 24)) / 255);
            const at = { x: q!.x0 + px + Math.sin(turn) * trunk.z * wide, z: q!.z0 + pz + Math.cos(turn) * trunk.z * wide };
            if (Math.hypot(at.x - x, at.z - z) < reach) out.push({ key: `${i}/${j}/${name}/${k}`, ...at, y: py, radius: trunk.radius * wide, height: Math.min(4, height * size * 0.4) });
          }
        }
      }
    }
    return out;
  }

  /**
   * True while land close by still has to be planted. When driving, new squares come up at the far edge, so this
   * means that the player has just arrived here.
   */
  get bare(): boolean {
    const next = this.nearestWaiting();
    return next !== null && next.waiting[next.waiting.length - 1]!.distance < Math.min(DRAWING.hurryMetres, next.reach * 0.6);
  }

  private async load(name: SpeciesName): Promise<void> {
    const species = SPECIES[name];
    const { graphics } = this.ctx;
    const reach = this.layers.find((l) => l.name === species.layer)!.reach;
    this.modelsLoading++;
    try {
      const model = await this.ctx.models.get(species.model);
      if (this.disposed) return;
      // simpler models take over sooner on lower settings; Low never uses the close-up ones
      const sooner = species.layer === 'trees' ? 1 : 0.3 + 0.7 * graphics.plantDensity; // a tree changing shape would be noticed
      const field = new PlantField(name, model, {
        species, reach, detail: [species.detail[0] * sooner, species.detail[1] * sooner], layer: LAYERS[species.layer],
        shared: this.uniforms, wind: graphics.name !== 'low', softEdges: graphics.msaa > 0,
      }, graphics.name === 'low' ? 1 : 0, graphics.shadows ? species.shadows : 0);
      this.fields.set(name, field);
      this.ctx.root.add(field.group);
      this.stale = true;
    } catch (e) {
      console.warn(`The hills will do without ${name}:`, e);
    } finally {
      this.modelsLoading--;
    }
  }

  update(view: ViewInfo): void {
    if (!this.layers.length) return;
    this.uniforms.uEye.value.copy(view.camera.position);
    this.uniforms.uTime.value = view.time % WAVE_PERIOD;
    const start = performance.now();
    this.plantMore(view);
    // after a costly bit of planting, gathering waits for the next frame, but never for two
    this.rested = !this.rested && performance.now() - start > DRAWING.budgetMs / 2;
    this.gather(view, this.rested);
  }

  // ------------------------------------------------------------------ planting
  private plantMore(view: ViewInfo): void {
    for (const l of this.layers) {
      const step = LAYERS[l.name].square / 4;
      if (this.landChanged || Math.hypot(view.x - l.scannedX, view.z - l.scannedZ) > step) this.scan(l, view);
    }
    this.landChanged = false;
    let next = this.nearestWaiting();
    let now = performance.now();
    if (this.bare) this.hurryUntil = now + DRAWING.hurrySeconds * 1000;
    const until = now + (now < this.hurryUntil ? DRAWING.hurryMs : DRAWING.budgetMs);
    for (; next; next = this.nearestWaiting()) {
      const want = next.waiting.pop()!;
      const tile = this.finestTile(want.x0, want.z0);
      if (!tile) continue; // unloaded since the scan; the next scan asks again
      next.squares.set(want.key, this.planter.plant(next.name, want.x0, want.z0, tile));
      this.stale = true;
      const then = now;
      now = performance.now();
      this.typicalMs += (now - then - this.typicalMs) * 0.1;
      if (now + this.typicalMs > until) return;
    }
  }

  /** Lists the squares in range that are not planted yet and forgets those left behind. */
  private scan(l: LayerState, view: ViewInfo): void {
    l.scannedX = view.x;
    l.scannedZ = view.z;
    const { square } = LAYERS[l.name];
    const away = (x0: number, z0: number) => Math.hypot(Math.max(x0 - view.x, 0, view.x - x0 - square), Math.max(z0 - view.z, 0, view.z - z0 - square));
    for (const [key, q] of l.squares) if (away(q.x0, q.z0) > l.reach + square * 2) l.squares.delete(key);
    l.waiting.length = 0;
    const n = Math.ceil(l.reach / square);
    const ci = Math.floor(view.x / square);
    const cj = Math.floor(view.z / square);
    for (let i = ci - n; i <= ci + n; i++) {
      for (let j = cj - n; j <= cj + n; j++) {
        const distance = away(i * square, j * square);
        if (distance > l.reach || l.squares.has(squareKey(i, j)) || !this.finestTile(i * square, j * square)) continue;
        l.waiting.push({ key: squareKey(i, j), x0: i * square, z0: j * square, distance });
      }
    }
    l.waiting.sort((a, b) => b.distance - a.distance);
  }

  private nearestWaiting(): LayerState | null {
    let best: LayerState | null = null;
    let least = Infinity;
    for (const l of this.layers) {
      const w = l.waiting[l.waiting.length - 1];
      if (!w) continue;
      const urgency = l.name === 'trees' ? w.distance * 0.4 : w.distance; // trees are seen from further away
      if (urgency < least) {
        least = urgency;
        best = l;
      }
    }
    return best;
  }

  /** The most detailed terrain that exists here, or null while it has not arrived. */
  private finestTile(x: number, z: number): TileData | null {
    const { section } = this.ctx;
    const { cells, levels } = section.manifest.terrain;
    for (let l = 0; l < levels; l++) {
      const size = cells << l;
      const i = Math.floor(x / size);
      const j = Math.floor(z / size);
      const tile = section.tile(l, i, j);
      if (tile) return tile;
      if (section.refs.has(tileKey(l, i, j))) return null;
    }
    return null;
  }

  // ------------------------------------------------------------------ drawing
  /** Refreshes one species per frame; all of them at once after a jump or a very quick turn, even if asked to wait. */
  private gather(view: ViewInfo, wait: boolean): void {
    const { camera } = view;
    camera.getWorldDirection(this.aim);
    const moved = Math.hypot(view.x - this.lastEye.x, view.y - this.lastEye.y, view.z - this.lastEye.z);
    const turned = THREE.MathUtils.radToDeg(this.aim.angleTo(this.lastAim));
    const jumped = moved > 40 || turned > DRAWING.marginDegrees * 0.7;
    if (wait && !jumped) return;
    if (!this.round.length || jumped) {
      if (!this.stale && moved < DRAWING.refreshMetres && turned < DRAWING.refreshDegrees) return;
      this.stale = false;
      this.lastEye.set(view.x, view.y, view.z);
      this.lastAim.copy(this.aim);
      this.round = [...this.fields.keys()];
    }
    this.widen(camera);
    do {
      const name = this.round.pop();
      if (!name) break;
      this.fill(name, view);
    } while (jumped);
    if (this.round.length) return;
    this.drawn = 0;
    for (const f of this.fields.values()) this.drawn += f.plants;
  }

  private widen(camera: THREE.PerspectiveCamera): void {
    const w = this.wide;
    w.fov = Math.min(150, camera.fov + 2 * DRAWING.marginDegrees);
    w.aspect = camera.aspect;
    w.near = 0.1;
    w.far = 5000;
    w.updateProjectionMatrix();
    matrix.multiplyMatrices(w.projectionMatrix, matrix2.copy(camera.matrixWorld).invert());
    this.frustum.setFromProjectionMatrix(matrix);
  }

  private fill(name: SpeciesName, view: ViewInfo): void {
    const field = this.fields.get(name)!;
    const { layer: layerName, radius } = SPECIES[name];
    const layer = LAYERS[layerName];
    const state = this.layers.find((l) => l.name === layerName)!;
    const { origin } = this.ctx;
    const half = layer.square / 2;
    field.begin(view.x, view.y, view.z);
    for (const q of state.squares.values()) {
      const plants = q.groups[name];
      if (!plants) continue;
      const flat = Math.hypot(Math.max(q.x0 - view.x, 0, view.x - q.x0 - q.size), Math.max(q.z0 - view.z, 0, view.z - q.z0 - q.size));
      const distance = Math.hypot(flat, Math.max(q.low - view.y, 0, view.y - q.high));
      if (distance > state.reach) continue;
      if (flat > layer.always) {
        this.sphere.center.set(q.x0 + half - origin.x, (q.low + q.high) / 2, q.z0 + half - origin.z);
        this.sphere.radius = Math.hypot(half * 1.42 + radius, (q.high - q.low) / 2);
        if (!this.frustum.intersectsSphere(this.sphere)) continue;
      }
      // a few metres of slack: the camera moves on before the next round
      const share = keep(Math.max(0, distance - 2 * DRAWING.refreshMetres), state.reach, layer) / LAST_RANK;
      field.add(plants, q.x0, q.z0, Math.min(plants.count, Math.ceil(plants.count * share)), distance);
    }
    field.finish();
  }

  dispose(): void {
    this.disposed = true;
    this.off();
    for (const f of this.fields.values()) {
      this.ctx.root.remove(f.group);
      f.dispose();
    }
    this.fields.clear();
  }
}

const matrix = new THREE.Matrix4();
const matrix2 = new THREE.Matrix4();
