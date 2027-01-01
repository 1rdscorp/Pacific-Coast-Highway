/**
 * Coastal scrub, grass and trees.
 *
 * Land near the camera is planted square by square, a little each frame (Planter decides what grows, from
 * the ground photo). What the camera sees of it is up to PlantView, and there is a second one for the truck's mirrors, with fewer and
 * simpler plants.
 */
import { tileKey, type TileData } from '../../map/MapSection';
import type { Trunk } from '../../physics/TreeColliders';
import { trailSights } from '../trails/trailPlaces';
import { ONLY_MAIN_VIEW, ONLY_MIRRORS } from '../../render/layers';
import type { Vehicle } from '../../vehicles/Vehicle';
import { LAND_REACH } from '../atmosphere/ShadeMap';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { makeRoom } from './giveWay';
import { canvasReader, GroundCover } from './GroundCover';
import { Keepout } from './Keepout';
import { GIRTH, Planter, type PlantGroup, type PlantSquare } from './Planter';
import { PlantView } from './PlantView';
import { DRAWING, LAYERS, NAMES, SPECIES, type Layer, type LayerName, type SpeciesName } from './species';
import { blow } from './wind';

interface Wanted { key: number; x0: number; z0: number; distance: number }

interface LayerState {
  name: LayerName;
  reach: number;
  squares: Map<number, PlantSquare>;
  /** Squares still to be planted, nearest last. */
  waiting: Wanted[];
  scannedX: number; scannedZ: number;
}

const squareKey = (i: number, j: number): number => (i + 32768) * 65536 + (j + 32768);

export class Plants implements WorldPart {
  private readonly layers: LayerState[] = [];
  private readonly main: PlantView;
  private readonly mirrored: PlantView;
  private readonly planter: Planter;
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

  constructor(private readonly ctx: WorldContext, private readonly vehicle: () => Vehicle | null) {
    const { graphics, section } = ctx;
    const cover = new GroundCover(section.manifest.terrain.cells, canvasReader(section));
    this.planter = new Planter(section, cover, new Keepout(section.road, section.features, section.byways, section.creeks, trailSights(section)), graphics.plantDensity, graphics.terrain.vertexStep, section.features.buildings);
    this.off = section.events.on('add', () => (this.landChanged = true));
    const { scrub, grass, trees } = LAYERS;
    const reach = ({ reach: own, reachPerView }: Layer) => own + reachPerView * graphics.plantDistance;
    const reaches = { scrub: reach(scrub), grass: reach(grass), trees: reach(trees) };
    const low = graphics.name === 'low';
    const looks = {
      shadowReach: graphics.shadows?.distance ?? LAND_REACH, wind: !low, softEdges: graphics.msaa > 0, anisotropy: Math.min(4, graphics.anisotropy), smallPictures: low,
    };
    const squares = (name: LayerName): Iterable<PlantSquare> => this.layers.find((l) => l.name === name)!.squares.values();
    this.main = new PlantView('plants', ctx.origin, squares, {
      ...looks, reach: reaches, finest: low ? 1 : 0, layer: ONLY_MAIN_VIEW, shared: false, shows: () => true,
      detail: (name) => {
        const { layer, detail: [middle, far] } = SPECIES[name];
        // simpler models take over sooner on lower settings, but a tree that changes its shape would be noticed; Low never uses the close-up ones
        if (low) return [0, far * DRAWING.soonOnLow[layer]];
        const sooner = layer === 'trees' ? 1 : 0.3 + 0.7 * graphics.plantDensity;
        return [middle * sooner, far * sooner];
      },
      shadows: (name) => (graphics.shadows ? SPECIES[name].shadows : 0),
    });
    const share = DRAWING.mirrorShare;
    this.mirrored = new PlantView('plants in the mirrors', ctx.origin, squares, {
      ...looks, reach: { ...reaches, scrub: reaches.scrub * share }, finest: 1, // a tree that sinks into the ground behind you would be noticed
      // nothing close-up. Only High shows more than the far models: they are pictures of a few triangles, and two models of a species take a second draw call
      detail: (name) => [0, graphics.name === 'high' ? SPECIES[name].detail[1] * share : 0],
      shadows: () => 0, layer: ONLY_MIRRORS, shared: true,
      // nobody misses a few flowers in a mirror
      shows: (name) => SPECIES[name].layer === 'trees' || name === 'grass' || (SPECIES[name].layer === 'scrub' && (graphics.name === 'high' || !SPECIES[name].rare)),
    });
    ctx.root.add(this.main.group, this.mirrored.group);
    if (graphics.plantDensity <= 0) return;
    for (const name of Object.keys(LAYERS) as LayerName[]) {
      this.layers.push({ name, reach: reaches[name], squares: new Map(), waiting: [], scannedX: Infinity, scannedZ: 0 });
    }
    for (const s of NAMES) void this.load(s);
  }

  /** True when everything in range has been planted. */
  get ready(): boolean {
    return this.layers.length === 0 || (this.modelsLoading === 0 && this.main.complete && this.layers.every((l) => l.waiting.length === 0));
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
          if (!trunk || !this.main.has(name)) continue; // no model, no tree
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
    this.modelsLoading++;
    try {
      const model = await this.ctx.models.get(SPECIES[name].model);
      if (this.disposed) return;
      this.main.add(name, model);
      this.mirrored.add(name, model);
    } catch (e) {
      console.warn(`The hills will do without ${name}:`, e);
    } finally {
      this.modelsLoading--;
    }
  }

  update(view: ViewInfo): void {
    if (!this.layers.length) return;
    blow(this.ctx.conditions, view.dt);
    makeRoom(this.vehicle()?.bodies ?? []);
    const start = performance.now();
    this.plantMore(view);
    // after a costly bit of planting, gathering waits for the next frame, but never for two
    this.rested = !this.rested && performance.now() - start > DRAWING.budgetMs / 2;
    this.main.clearing = view.clearing;
    this.main.rest(view.camera, view.dt);
    this.main.gather(view.camera, this.rested);
    this.mirrored.group.visible = !!view.behind; // or three.js would look at every one of them
    if (!view.behind) return;
    this.mirrored.rest(view.behind, view.dt);
    this.mirrored.gather(view.behind, this.rested);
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
      this.main.fresh = this.mirrored.fresh = false;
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

  dispose(): void {
    this.disposed = true;
    this.off();
    for (const v of [this.main, this.mirrored]) {
      this.ctx.root.remove(v.group);
      v.dispose();
    }
  }
}
