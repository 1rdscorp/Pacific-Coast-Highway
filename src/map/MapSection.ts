/**
 * One stretch of coast (Big Sur, later Malibu, Monterey...) loaded from public/maps/<id>/.
 *
 * The road, signs and far hills load at once. Detailed terrain arrives in packs as you drive and is
 * dropped again behind you. Nothing here is specific to Big Sur.
 */
import { Emitter } from '../core/events';
import { loadBytes, loadJson } from '../core/files';
import type { Course } from '../modes/types';
import { Byway } from './Byway';
import { decodeRoad, decodeShore, shoreMetres } from './decode';
import { RoadPath } from './RoadPath';
import { Creek } from './trail/Creeks';
import { layNets } from './trail/layNets';
import { decodeSurf, guessSurf, type SurfMap } from './surf';
import type { TileAttributes } from './tileMesh';
import type { WorkerReply, WorkerRequest, WorkerTile } from './terrain.worker';
import type { BywayInfo, Catalog, CatalogEntry, Features, PackInfo, RoadChannel, SectionManifest, TileRef, TrailShape } from './types';

export interface TileData {
  key: string;
  level: number; i: number; j: number;
  /** North-west corner and edge length, map metres. */
  x0: number; z0: number; size: number;
  spacing: number;
  min: number; max: number;
  /** (cells + 3)^2 heights with a one-sample border. */
  heights: Float32Array;
  attributes: TileAttributes;
  /** Ground photo, north up. Level 0 tiles have none and use their parent's. */
  photo: ImageBitmap | null;
}

export const tileKey = (l: number, i: number, j: number): string => `${l}/${i}/${j}`;

/** How far from the camera each ring of packs is kept, in metres. */
export interface StreamRadius { near: number; mid: number }

interface PackState {
  info: PackInfo;
  state: 'idle' | 'loading' | 'ready' | 'failed';
  /** How much of the file has arrived, 0 to 1, and the most there ever was over several attempts. */
  share: number;
  most: number;
  tiles: string[];
  retryAt: number;
}

export const loadCatalog = (base: string): Promise<Catalog> => loadJson<Catalog>(`${base}index.json`);

/** The map that somebody asks for by its id, or else the usual one. If that is another one than they wanted, `instead` tells them so. */
export function sectionFor({ sections, default: usual }: Catalog, id: string = usual): { entry: CatalogEntry; instead: string | null } {
  const wanted = sections.find((s) => s.id === id);
  if (wanted?.status === 'ready') return { entry: wanted, instead: null };
  const entry = sections.find((s) => s.id === usual)!;
  return { entry, instead: `${wanted ? `${wanted.name} is coming later` : 'There is no such map'}. This is ${entry.name}.` };
}

/** The smaller roads of a section, in the order of its list. */
async function loadByways(dir: string, { byways = [] }: SectionManifest, highway: RoadPath): Promise<Byway[]> {
  const files = await Promise.all(byways.map(async ({ road }) => decodeRoad(await loadBytes(dir + road.file), road)));
  return makeByways(byways, files, highway);
}
export function makeByways(infos: readonly BywayInfo[], files: readonly Record<RoadChannel, Float32Array>[], highway: RoadPath): Byway[] {
  const made = new Map<string, Byway>();
  infos.forEach((info, k) => made.set(info.id, new Byway(info, files[k]!, made.get(info.from ?? '') ?? highway, highway)));
  return [...made.values()];
}

/** A place on one of the roads: `road` is the highway or a byway. `beyond`: metres outside its drivable strip, less than 0 on it. */
export interface OnARoad { road: RoadPath; byway: Byway | null; s: number; d: number; beyond: number }

export class MapSection {
  readonly events = new Emitter<{ add: TileData; remove: TileData }>();
  readonly creeks: readonly Creek[];
  /** Every tile that exists, loaded or not. */
  readonly refs = new Map<string, TileRef>();
  private readonly tiles = new Map<string, TileData>();
  /** The finest tile that somebody asked for last. The next place is mostly on it as well, and the key of a tile is a new string every time. */
  private last: TileData | null = null;
  private readonly packs: PackState[];
  private readonly workers: Worker[] = [];
  private readonly jobs = new Map<number, { worker: Worker; pack: PackState; resolve: (t: WorkerTile[]) => void; reject: (e: Error) => void }>();
  /** When any part of the map last arrived, by performance.now(). */
  lastNews = 0;
  private nextId = 1;
  private closed = false;

  private constructor(
    readonly url: string,
    readonly manifest: SectionManifest,
    readonly features: Features,
    readonly course: Course,
    /** The ruts, rocks and ledges of its trails, by the id of each. */
    readonly trails: Readonly<Record<string, TrailShape>>,
    readonly road: RoadPath,
    /** The smaller roads that leave it. */
    readonly byways: readonly Byway[],
    readonly shore: Uint8Array,
    private readonly surfFile: Uint8Array | null,
  ) {
    this.packs = manifest.terrain.packs.map((info) => ({ info, state: 'idle', share: 0, most: 0, tiles: [], retryAt: 0 }));
    this.creeks = (features.creeks ?? []).map((info) => new Creek(info));
    for (const p of manifest.terrain.packs) for (const t of p.tiles) this.refs.set(tileKey(t[0], t[1], t[2]), t);
    layNets(this);
  }

  static async load(entry: CatalogEntry, base: string, progress?: (fraction: number, what: string) => void): Promise<MapSection> {
    if (!entry.path) throw new Error(`${entry.name} is not available yet`);
    const manifestUrl = base + entry.path;
    const dir = manifestUrl.slice(0, manifestUrl.lastIndexOf('/') + 1);
    progress?.(0.05, 'Reading the map');
    const manifest = await loadJson<SectionManifest>(manifestUrl);
    if (manifest.format !== 1) throw new Error(`Map format ${manifest.format} is newer than this build understands`);
    const [roadFile, shoreFile, features, surfFile, course, trails] = await Promise.all([
      loadBytes(dir + manifest.road.file), loadBytes(dir + manifest.shore.file), loadJson<Features>(dir + manifest.features),
      manifest.surf ? loadBytes(dir + manifest.surf.file) : null, entry.course ? loadJson<Course>(base + entry.course) : { jobs: [], lessons: [] },
      entry.trails ? loadJson<Record<string, TrailShape>>(base + entry.trails) : {},
    ]);
    progress?.(0.25, 'Laying the road');
    const [channels, shore] = await Promise.all([decodeRoad(roadFile, manifest.road), decodeShore(shoreFile, manifest.shore)]);
    const road = new RoadPath(channels, manifest.road.spacing, manifest.road.verge);
    const section = new MapSection(dir, manifest, features, course, trails, road, await loadByways(dir, manifest, road), shore, surfFile);
    progress?.(0.35, 'Raising the hills');
    await Promise.all(section.packs.filter((p) => p.info.ring === 'base').map((p) => section.loadPack(p)));
    progress?.(0.5, 'Raising the hills');
    return section;
  }

  /** The worker with the least to do. Workers are started as they are needed, also in place of one that has died. */
  private freeWorker(): Worker {
    const most = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 2));
    const load = (w: Worker) => [...this.jobs.values()].filter((j) => j.worker === w).length;
    const idlest = this.workers.reduce<Worker | null>((a, b) => (a && load(a) <= load(b) ? a : b), null);
    if (idlest && (load(idlest) === 0 || this.workers.length >= most)) return idlest;
    const worker = new Worker(new URL('./terrain.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<WorkerReply>) => {
      const job = this.jobs.get(e.data.id);
      if (!job) return;
      if ('share' in e.data) {
        job.pack.share = e.data.share;
        if (e.data.share > job.pack.most) { // a download that fails over and over at the same place is no news
          job.pack.most = e.data.share;
          this.lastNews = performance.now();
        }
        return;
      }
      this.jobs.delete(e.data.id);
      if ('error' in e.data) job.reject(new Error(e.data.error));
      else job.resolve(e.data.tiles);
    };
    worker.onerror = (e) => {
      worker.terminate();
      this.workers.splice(this.workers.indexOf(worker), 1);
      for (const [id, job] of this.jobs) {
        if (job.worker !== worker) continue;
        this.jobs.delete(id);
        job.reject(new Error(e.message || 'A map worker failed'));
      }
    };
    this.workers.push(worker);
    return worker;
  }

  tile(level: number, i: number, j: number): TileData | undefined {
    return this.tiles.get(tileKey(level, i, j));
  }

  get loadedTiles(): Iterable<TileData> {
    return this.tiles.values();
  }

  /** The most detailed loaded tile covering a map position. */
  finestTile(x: number, z: number, from = 0): TileData | undefined {
    const { last } = this;
    if (last && !from && x >= last.x0 && z >= last.z0 && x < last.x0 + last.size && z < last.z0 + last.size) return last;
    const { cells, levels } = this.manifest.terrain;
    for (let l = from; l < levels; l++) {
      const size = cells << l;
      const t = this.tiles.get(tileKey(l, Math.floor(x / size), Math.floor(z / size)));
      if (!t) continue;
      if (!l) this.last = t;
      return t;
    }
    return undefined;
  }

  /** The road that one is on, or else the nearest one. On a junction the highway counts. Without `trails` only the others do. */
  roadAt(x: number, z: number, trails = true): OnARoad {
    const { road } = this;
    const at = road.nearest(x, z);
    let best: OnARoad = { road, byway: null, s: at.s, d: at.d, beyond: at.distance - road.edge(at.s, at.d) };
    if (best.beyond <= 0) return best;
    for (const byway of this.byways) {
      if (byway.level && !trails) continue;
      const q = byway.nearest(x, z);
      const beyond = q.distance - byway.edge(q.s, q.d);
      if (beyond < best.beyond) best = { road: byway, byway, s: q.s, d: q.d, beyond };
    }
    return best;
  }

  /** Metres from the shoreline of the mainland, positive over water. Clamped at the edge of the data. */
  shoreDistance(x: number, z: number): number {
    const s = this.manifest.shore;
    const c = Math.min(Math.max(Math.round((x - s.x0) / s.step), 0), s.w - 1);
    const r = Math.min(Math.max(Math.round((z - s.z0) / s.step), 0), s.h - 1);
    return shoreMetres(this.shore[r * s.w + c]!);
  }

  /** The water near the shore, for drawing the sea. Unpacked anew every time, because it takes 40 MB in full, and 10 with `every` = 2. */
  surf(every: 1 | 2): Promise<SurfMap> {
    const { surf, shore } = this.manifest;
    return surf && this.surfFile ? decodeSurf(this.surfFile, surf, every) : Promise.resolve(guessSurf(this.shore, shore));
  }

  /** Call every so often with the camera's map position. Starts and drops downloads. */
  update(x: number, z: number, radius: StreamRadius): void {
    if (this.closed) return;
    const now = performance.now();
    const wanted: { p: PackState; d: number }[] = [];
    let busy = 0;
    for (const p of this.packs) {
      if (p.state === 'loading') busy++;
      if (p.info.ring === 'base') continue;
      const d = this.packDistance(p, x, z);
      const reach = radius[p.info.ring];
      if (d < reach && (p.state === 'idle' || (p.state === 'failed' && now > p.retryAt))) wanted.push({ p, d: p.info.ring === 'mid' ? d - 1500 : d });
      else if (p.state === 'ready' && d > reach + 900) this.dropPack(p);
      else if (p.state === 'failed' && d >= reach) p.state = 'idle'; // left behind: no longer missed
    }
    wanted.sort((a, b) => a.d - b.d);
    for (const { p } of wanted) {
      if (busy >= 4) break;
      if (!this.parentsReady(p)) continue;
      busy++;
      void this.loadPack(p).catch((e: unknown) => console.warn('Map pack will be retried:', e));
    }
  }

  /** True once everything within `radius` of a position has arrived. */
  isReady(x: number, z: number, radius: StreamRadius): boolean {
    return this.packs.every((p) => p.state === 'ready' || (p.info.ring !== 'base' && this.packDistance(p, x, z) >= radius[p.info.ring]));
  }

  /** How much of the land within `radius` has been downloaded, 0 to 1. */
  arrived(x: number, z: number, radius: StreamRadius): number {
    let wanted = 0;
    let here = 0;
    for (const p of this.packs) {
      if (p.info.ring !== 'base' && this.packDistance(p, x, z) >= radius[p.info.ring]) continue;
      wanted += p.info.bytes;
      here += p.info.bytes * (p.state === 'ready' ? 1 : p.state === 'loading' ? p.share : 0);
    }
    return wanted ? here / wanted : 1;
  }

  get stats(): { packs: number; loading: number; failed: number; tiles: number } {
    const count = (s: PackState['state']) => this.packs.filter((p) => p.state === s).length;
    return { packs: count('ready'), loading: count('loading'), failed: count('failed'), tiles: this.tiles.size };
  }

  private packDistance(p: PackState, x: number, z: number): number {
    if (!p.info.cell) return 0;
    const [x0, z0, size] = p.info.cell;
    return Math.hypot(Math.max(x0 - x, 0, x - x0 - size), Math.max(z0 - z, 0, z - z0 - size));
  }

  /** Keys of all the tiles above this pack's own, up to the coarsest. They live in other packs. */
  private keysAbove(p: PackState): string[] {
    const own = new Set(p.info.tiles.map((t) => tileKey(t[0], t[1], t[2])));
    const out = new Set<string>();
    for (const [level, i, j] of p.info.tiles) {
      for (let up = 1; this.refs.has(tileKey(level + up, i >> up, j >> up)); up++) {
        const k = tileKey(level + up, i >> up, j >> up);
        if (!own.has(k)) out.add(k);
      }
    }
    return [...out];
  }

  private parentsReady(p: PackState): boolean {
    return this.keysAbove(p).every((k) => this.tiles.has(k));
  }

  private async loadPack(p: PackState): Promise<void> {
    p.state = 'loading';
    p.share = 0;
    try {
      const above = this.keysAbove(p).flatMap((key) => {
        const t = this.tiles.get(key);
        return t ? [{ key, heights: t.heights }] : [];
      });
      const id = this.nextId++;
      const url = new URL(this.url + p.info.file, document.baseURI).href;
      // while driving, a failed pack goes back in the queue and the player is told; at the start there is only this one chance
      const request: WorkerRequest = { id, url, size: p.info.bytes, cells: this.manifest.terrain.cells, above, attempts: p.info.ring === 'base' ? 3 : 1 };
      const tiles = await new Promise<WorkerTile[]>((resolve, reject) => {
        const worker = this.freeWorker();
        this.jobs.set(id, { worker, pack: p, resolve, reject });
        worker.postMessage(request);
      });
      if (this.closed) return;
      p.state = 'ready';
      p.most = 0;
      this.lastNews = performance.now();
      for (const t of tiles) {
        const size = this.manifest.terrain.cells << t.l;
        const data: TileData = {
          key: tileKey(t.l, t.i, t.j), level: t.l, i: t.i, j: t.j, x0: t.i * size, z0: t.j * size, size, spacing: 1 << t.l,
          min: t.attributes.min, max: t.attributes.max, heights: t.heights, attributes: t.attributes, photo: t.photo,
        };
        this.tiles.set(data.key, data);
        p.tiles.push(data.key);
        this.events.emit('add', data);
      }
    } catch (e) {
      p.state = 'failed';
      p.retryAt = performance.now() + 4000;
      throw e;
    }
  }

  private dropPack(p: PackState): void {
    p.state = 'idle';
    for (const key of p.tiles) {
      const t = this.tiles.get(key);
      if (!t) continue;
      this.tiles.delete(key);
      if (t === this.last) this.last = null;
      this.events.emit('remove', t);
      t.photo?.close();
    }
    p.tiles = [];
  }

  dispose(): void {
    this.closed = true;
    for (const w of this.workers) w.terminate();
    for (const p of this.packs) if (p.state === 'ready') this.dropPack(p);
  }
}
