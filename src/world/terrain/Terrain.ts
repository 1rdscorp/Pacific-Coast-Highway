/**
 * Draws the landscape with a quadtree of tiles: fine ones near the camera, coarse ones far away.
 *
 * Every vertex also knows its height at the next coarser level and slides towards it with distance,
 * so detail melts away without pops and neighbouring levels always meet.
 */
import * as THREE from 'three';
import { tileKey, type TileData } from '../../map/MapSection';
import { AROUND } from '../../map/openness';
import { LAND_REACH } from '../atmosphere/ShadeMap';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { layBeds } from './creekBeds';
import { GrainTexture } from './GrainTexture';
import { Roadside } from './roadside';
import { eyeAndSun, rockStops, sunWay } from './landNumbers';
import { kindAt, kindsOf, writeStops, type KindStop } from './rockKinds';
import { ScanTextures } from './ScanTextures';
import type { TileUniforms } from './TerrainMaterial';
import { halve, meetThinParent, TileGrid, type TileShape } from './tileShape';
import { TileView, type TileStyle } from './TileView';

/** New tiles sent to the graphics card per frame: gently while driving, quickly after a jump to a new place. */
const NEW_TILES = { driving: 1, catchingUp: 6 };
const CATCH_UP_ABOVE = 10; // tiles waiting
/** Tiles nobody has looked at for this many seconds give their graphics memory back. */
const FORGET_AFTER = 25;
/**
 * Which tiles take part in sun shadows, in multiples of the shadow distance. Hills shade the road from
 * further away than shadows are drawn; and shadows are drawn by depth, which reaches further at the edges
 * of the picture.
 */
const SHADOWS = { cast: 2, receive: 1.5 };
/** Tiles this close cast their shadow in full detail, metres per 1000 pixels of shadow map. */
const SHARP_SHADOW_REACH = 35;
/** On Low tiles that keep every vertex are drawn with all of them up to this distance, metres. Beyond it nobody sees a few centimetres more or less. */
const WHOLE = 60;

/** One place in the quadtree, whether or not its data has been downloaded yet. */
interface TileNode {
  level: number;
  x0: number; z0: number; size: number;
  low: number; high: number;
  data: TileData | null;
  view: TileView | null;
  parent: TileNode | null;
  /** North-west, north-east, south-west, south-east. */
  children: (TileNode | null)[];
}

export class Terrain implements WorldPart {
  readonly group = new THREE.Group();
  /** For the statistics overlay and for World.isReady(). */
  drawnTiles = 0;
  waitingTiles = 0;
  private readonly nodes = new Map<string, TileNode>();
  private readonly roots: TileNode[] = [];
  /** Close-up textures: all the scans, or the single one used on Low. */
  private readonly scans: ScanTextures | GrainTexture;
  /** What all of the ground has in common, for everything that is painted like it. */
  readonly style: TileStyle;
  /** Which kind of rock is where, from north to south. */
  readonly rocks: KindStop[];
  private readonly grid: TileGrid;
  /** On Low most tiles draw every other vertex, on this grid. */
  private readonly thin: TileGrid | null;
  /** Of the highway and of the smaller roads. */
  private readonly roadsides: Roadside[];
  /** Those of dirt roads and trails: no gravel is drawn beside them. */
  private readonly dirt: ReadonlySet<Roadside>;
  /** How far each level is drawn. */
  private readonly reach: number[] = [];
  private readonly shadowReach: { cast: number; receive: number; sharp: number };
  private readonly off: (() => void)[] = [];
  private frame = 0;
  private time = 0;
  private budget = 0;
  private eye: { x: number; y: number; z: number } = { x: 0, y: 0, z: 0 };
  /** Where the origin of the scene was when the shaders were told which kind of rock is where. */
  private originZ = NaN;

  constructor(private readonly ctx: WorldContext) {
    const { graphics, section } = ctx;
    const { cells, levels } = section.manifest.terrain;
    const { materials: kind, textureSize, vertexStep } = graphics.terrain;
    this.scans = kind === 'full' ? new ScanTextures(ctx.gl, ctx.textures, textureSize) : new GrainTexture(ctx.textures, textureSize);
    this.style = {
      kind, anisotropy: graphics.anisotropy,
      uniforms: {
        ...this.scans.uniforms, uShadowReach: { value: graphics.shadows?.distance ?? LAND_REACH },
      },
    };
    this.rocks = kindsOf(section.manifest, section.road);
    this.grid = TileGrid.of(cells);
    this.thin = vertexStep === 2 ? TileGrid.of(cells / 2) : null;
    this.roadsides = [section.road, ...section.byways].map((road) => new Roadside(road));
    this.dirt = new Set(this.roadsides.filter((_, k) => k > 0 && section.byways[k - 1]!.kind !== 'paved'));
    const { distance, mapSize } = graphics.shadows ?? { distance: 0, mapSize: 0 };
    this.shadowReach = { cast: distance * SHADOWS.cast, receive: distance * SHADOWS.receive, sharp: (mapSize / 1000) * SHARP_SHADOW_REACH };
    for (let l = 0; l < levels; l++) this.reach.push(l === levels - 1 ? Infinity : graphics.terrain.detail * (cells << l));
    this.plant(cells);
    for (const t of section.loadedTiles) this.nodes.get(t.key)!.data = t;
    this.off.push(
      section.events.on('add', (t) => (this.nodes.get(t.key)!.data = t)),
      section.events.on('remove', (t) => {
        const n = this.nodes.get(t.key)!;
        n.data = null;
        this.forget(n);
      }),
    );
    this.group.name = 'terrain';
    ctx.root.add(this.group);
  }

  /** Builds the tree for the whole section up front; only the data comes and goes. */
  private plant(cells: number): void {
    const refs = this.ctx.section.refs;
    for (const [level, i, j, low, high] of refs.values()) {
      const size = cells << level;
      this.nodes.set(tileKey(level, i, j), { level, x0: i * size, z0: j * size, size, low, high, data: null, view: null, parent: null, children: [null, null, null, null] });
    }
    for (const [level, i, j] of refs.values()) {
      const n = this.nodes.get(tileKey(level, i, j))!;
      n.parent = this.nodes.get(tileKey(level + 1, i >> 1, j >> 1)) ?? null;
      if (n.parent) n.parent.children[(i & 1) + (j & 1) * 2] = n;
      else this.roots.push(n);
    }
  }

  update(view: ViewInfo): void {
    this.frame++;
    this.time = view.time;
    this.scans.update(view.dt);
    this.budget = this.waitingTiles > CATCH_UP_ABOVE ? NEW_TILES.catchingUp : NEW_TILES.driving;
    this.waitingTiles = 0;
    this.drawnTiles = 0;
    this.eye = view;
    view.camera.position.toArray(eyeAndSun);
    this.followSun();
    if (this.originZ !== this.ctx.origin.z) writeStops(this.rocks, (this.originZ = this.ctx.origin.z), rockStops);
    for (const n of this.roots) this.select(n, null);
    for (const n of this.nodes.values()) {
      if (!n.view || n.view.usedInFrame === this.frame) continue;
      n.view.show(0);
      if (view.time - n.view.usedAt > FORGET_AFTER) this.forget(n);
    }
  }

  /** Tells the shaders between which two of the directions of openness.ts the sun stands, or the moon, and how high. */
  private followSun(): void {
    const { x, y, z } = this.ctx.atmosphere.sunDirection;
    const at = ((Math.atan2(z, x) / (2 * Math.PI) + 1) % 1) * AROUND;
    for (let k = 0; k < AROUND; k++) {
      const off = Math.abs(k - at);
      sunWay[k] = Math.max(0, 1 - Math.min(off, AROUND - off));
    }
    eyeAndSun[3] = y;
  }

  /** Draws the part of the world this tile is responsible for. False means "not my job, let my parent draw it". */
  private select(n: TileNode, parent: TileView | null): boolean {
    if (!n.data) return false;
    const away = this.distance(n);
    if (away > this.reach[n.level]!) return false;
    const v = n.view ?? this.build(n);
    if (!v) {
      this.waitingTiles++;
      return false;
    }
    v.usedInFrame = this.frame;
    v.usedAt = this.time;
    if (!v.photo) v.uniforms.uPhoto.value = parent?.photo ?? null;
    let mask = 15;
    if (n.level > 0 && away < this.reach[n.level - 1]!) {
      for (let q = 0; q < 4; q++) {
        const c = n.children[q];
        if (c && this.select(c, v)) mask &= ~(1 << q);
      }
    }
    v.show(mask, !!this.thin && away > WHOLE);
    if (!mask) return true;
    this.drawnTiles++;
    v.mesh.renderOrder = this.order(n, mask);
    v.mesh.receiveShadow = away < this.shadowReach.receive;
    v.castShadow(away < this.shadowReach.cast, away < this.shadowReach.sharp);
    return true;
  }

  private distance(n: TileNode): number {
    return this.away(n, n.x0, n.z0, n.size);
  }

  /** From the camera to a part of a tile: a square with its corner at (x0, z0), at any height the tile reaches. */
  private away(n: TileNode, x0: number, z0: number, size: number): number {
    const { x, y, z } = this.eye;
    return Math.hypot(Math.max(x0 - x, 0, x - x0 - size), Math.max(n.low - y, 0, y - n.high), Math.max(z0 - z, 0, z - z0 - size));
  }

  /**
   * Draws the ground nearest first, after everything else that is solid, so that a hillside hidden behind something
   * costs next to nothing. By itself three.js would go by material, which means in no useful order.
   */
  private order(n: TileNode, mask: number): number {
    const half = n.size / 2;
    let nearest = Infinity;
    for (let q = 0; q < 4; q++) {
      if (mask & (1 << q)) nearest = Math.min(nearest, this.away(n, n.x0 + (q & 1) * half, n.z0 + (q >> 1) * half, half));
    }
    return (nearest + n.level) * 1e-5; // stays below the sea and the sky
  }

  private build(n: TileNode): TileView | null {
    if (this.budget <= 0 && n.level < this.reach.length - 1) return null;
    this.budget--;
    const shape = this.shapeOf(n);
    const gravel = n.level <= 1 ? this.marks(n, shape.grid.cells) : null;
    const beds = n.level <= 1 ? layBeds(shape, n, this.ctx.section.creeks, gravel) : null;
    n.view = new TileView(this.style, n.data!, beds ? { ...shape, attributes: { ...shape.attributes, ground: beds.ground } } : shape, beds?.roadside ?? gravel, this.reach[n.level]!);
    const [north, south] = [kindAt(this.rocks, n.z0), kindAt(this.rocks, n.z0 + n.size)];
    n.view.uniforms.uKinds.value.set(north[1], north[2], south[1], south[2]);
    this.group.add(n.view.mesh);
    return n.view;
  }

  /**
   * The tile's vertex data, thinned out if the settings ask for half the vertices (Low). Where a vehicle can get to, the ground keeps all of them, or its tires would
   * sink into what is drawn: on the finest level, and on the next one where that ends.
   */
  private shapeOf(n: TileNode): TileShape {
    const { attributes, spacing } = n.data!;
    const { grid, thin } = this;
    const up = n.parent;
    const whole = (t: TileNode): boolean => t.level === 0 || (t.level === 1 && t.children.includes(null));
    if (!thin || (whole(n) && up && whole(up))) return { attributes, spacing, grid };
    const parent = up?.data?.attributes ?? null;
    const south = !!up && n.z0 > up.z0;
    const east = !!up && n.x0 > up.x0;
    if (whole(n)) return { attributes: parent ? meetThinParent(attributes, parent, grid.cells, south, east) : attributes, spacing, grid };
    return { attributes: halve(attributes, parent, grid.cells, south, east), spacing: spacing * 2, grid: thin };
  }

  /** Where vehicles drive on a tile, and what lies right beside that: one byte per corner; null where the road is far. See roadside.ts. */
  gravelOf(t: TileData): Uint8Array | null {
    return this.marks(t, this.grid.cells, true);
  }

  private marks(t: Pick<TileData, 'x0' | 'z0' | 'size'>, cells: number, drivable = false): Uint8Array | null {
    let all: Uint8Array | null = null;
    for (const roadside of this.roadsides) {
      if (!drivable && this.dirt.has(roadside)) continue;
      const one = roadside.mark(t, cells, drivable);
      if (all && one) for (let v = 0; v < all.length; v++) all[v] = Math.max(all[v]!, one[v]!);
      else all ??= one;
    }
    return all;
  }

  /** What belongs to one tile only, such as its photo, for things that lie on it. Null while it is not drawn. */
  uniformsOf(t: TileData): TileUniforms | null {
    return this.nodes.get(t.key)?.view?.uniforms ?? null;
  }

  private forget(n: TileNode): void {
    n.view?.dispose();
    n.view = null;
  }

  dispose(): void {
    for (const f of this.off) f();
    for (const n of this.nodes.values()) this.forget(n);
    this.scans.dispose();
    this.ctx.root.remove(this.group);
  }
}
