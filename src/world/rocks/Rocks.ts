/**
 * Draws the loose rocks around the camera: heaps at the foot of cliffs and cuts, scree, boulders in the surf, along pullouts, in creeks and on trails. Where they lie is decided in
 * scatter.ts, RoadsideBoulders.ts, creekRocks.ts and trailRocks.ts. A handful of shapes is drawn many times, each in three levels of detail, of which one turns into the next bit by bit. Small rocks end sooner than large
 * ones, and all of them sink into the ground at the end of their reach.
 */
import * as THREE from 'three';
import { tileKey, type TileData } from '../../map/MapSection';
import type { GraphicsPreset } from '../../config/graphics';
import type { RockGround } from '../../physics/RockColliders';
import { ONLY_MAIN_VIEW } from '../../render/layers';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { cullByCopies } from '../inView';
import { canvasReader, type PhotoReader } from '../plants/GroundCover';
import { Keepout } from '../plants/Keepout';
import { RoadsideBoulders } from '../structures/RoadsideBoulders';
import type { Terrain } from '../terrain/Terrain';
import { makeGroundMaterial, makeGroundShadowMaterial, makeTileUniforms } from '../terrain/TerrainMaterial';
import { CreekRocks } from '../trails/creekRocks';
import { TrailRocks } from '../trails/trailRocks';
import { noFarShadow } from './farShadows';
import { finer, LEAN, LEVELS, REFRESH, ROCK_SHAPE } from './rockShader';
import { cornersOn, rockShape } from './rockShape';
import { GRIDS, ROCK_SQUARE, Scatter, SHAPES, type Rock } from './scatter';

/** Squares are laid out while they are so much further away than their rocks are drawn, or these would pop up later, and kept until they are so much further away, metres. */
const [AHEAD, KEEP] = [16, 60];
/** Time for laying out new squares, milliseconds per frame: while driving, and after a jump. */
const WORK = { driving: 0.8, hurry: 6 };
/** Nearer than this a square that is missing counts as a hole in the picture, metres. While driving all of them are there before. */
const NEAR = 60;
/** Frames in which one copy of each is drawn at the start, so that the shaders are ready. */
const WARM_UP = 3;
/** Metres of photo read around a square: that far up the slope a rock may have come from. */
const PAD = 16;
/** Colour of a rock whose cliff cannot be seen on the photo, 0 to 255. */
const PLAIN = [158, 142, 118] as const;

export interface Batch {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry>;
  count: number;
  /** Four numbers for each rock in every one: what they say is told in rockShader.ts. */
  place: Float32Array; turn: Float32Array; colour: Uint8Array; soil: Uint8Array; lean: Uint8Array;
}
/** Rocks to be laid out: one grid of scatter.ts on one square. */
interface Place { key: string; grid: number; x0: number; z0: number; tile: TileData; away: number }
/** Bytes that tell how a rock looks: its colour, the ground under it, and how that leans, as rockShader.ts wants them. */
const LOOKS = 12;
/** The largest rocks come first. */
interface Square { x0: number; z0: number; rocks: Rock[]; colours: Uint8Array }

/** From a place on the map to the square with its corner at (x0, z0), metres. */
const distanceTo = (x0: number, z0: number, { x, z }: { x: number; z: number }): number => (
  Math.hypot(Math.max(x0 - x, 0, x - x0 - ROCK_SQUARE), Math.max(z0 - z, 0, z - z0 - ROCK_SQUARE)));

export class Rocks implements WorldPart, RockGround {
  private readonly group = new THREE.Group();
  /** For each level of detail one batch per shape. */
  private batches: Batch[][] = [];
  /** Makes another batch of the simplest level of a shape, once the models are there. */
  private more: ((shape: number) => Batch) | null = null;
  private readonly handfuls: Batch[] = [];
  /** Corners of the simplest level of each shape, for the physics. */
  private outlines: Float32Array[] = [];
  /** By grid of scatter.ts and place: small stones are laid out later than large rocks, because they are not seen from so far. */
  private readonly squares = new Map<string, Square & { grid: number }>();
  private waiting: Place[] = [];
  /** What is being laid out, two rows of spots at a time. */
  private work: { place: Place; rocks: Rock[]; steps: Generator<void> } | null = null;
  /** Boulders along pullouts. Once they are there they stay. */
  private readonly boulders: RoadsideBoulders;
  private readonly creekRocks: CreekRocks;
  /** Likewise the rocks on trails, and whether more of them may come at once. */
  private readonly trailRocks: TrailRocks;
  private busy = false;
  private readonly rows: Square[] = [];
  private readonly scatter: Scatter;
  private readonly readPhoto: PhotoReader;
  private readonly at = new THREE.Vector3(Infinity, 0, 0);
  private readonly planned = new THREE.Vector3(Infinity, 0, 0);
  private changed = false;
  /** The models are on their way. */
  private loading = true;
  private warm = WARM_UP;
  private readonly off: (() => void)[];

  constructor(private readonly ctx: WorldContext, terrain: Terrain, private readonly reach: GraphicsPreset['rocks']) {
    const { section, models, root, graphics } = ctx;
    this.scatter = new Scatter(section, new Keepout(section.road, section.features, section.byways, section.creeks), reach.share);
    this.boulders = new RoadsideBoulders(ctx);
    this.creekRocks = new CreekRocks(ctx);
    this.trailRocks = new TrailRocks(section.byways.flatMap(({ id, net }) => (net ? [{ net, obstacles: section.trails[id]?.obstacles ?? [] }] : [])), (shape) => this.corners(shape), reach.share);
    this.readPhoto = canvasReader(section);
    this.group.name = 'rocks';
    root.add(this.group);
    const { kind, uniforms } = terrain.style;
    const own = { ...makeTileUniforms(), uRockReach: { value: new THREE.Vector3(reach.perSize, reach.least, reach.most) } };
    const [material, shadow] = [makeGroundMaterial(kind, uniforms, own, ROCK_SHAPE), makeGroundShadowMaterial(uniforms, own, ROCK_SHAPE)];
    Promise.all(Array.from({ length: SHAPES }, (_, k) => models.get(`rock-${k + 1}`))).then((shapes) => {
      const make = (level: number) => (shape: THREE.Group) => this.batch(shape, level, material, shadow, !!graphics.shadows);
      this.batches = LEVELS.map((_, level) => shapes.map(make(level)));
      this.more = (shape) => make(LEVELS.length - 1)(shapes[shape % SHAPES]!);
      this.outlines = shapes.map((shape) => Float32Array.from(rockShape(shape, 2).attributes.position!.array));
      this.changed = true;
    }).catch((e: unknown) => console.error('There are no loose rocks:', e)).finally(() => (this.loading = false));
    const again = (): void => void (this.planned.x = Infinity);
    this.off = [section.events.on('add', again)];
  }

  private batch(shape: THREE.Group, level: number, material: THREE.Material, shadow: THREE.Material, shadows: boolean): Batch {
    const from = rockShape(shape, level);
    const last = level === LEVELS.length - 1;
    const next = cornersOn(last ? from : rockShape(shape, level + 1), from);
    const far = new Float32Array(next.up.length / 3).fill(Math.min(LEVELS[level]!, 1e6)); // shaders cannot reckon with infinity
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', from.attributes.position!);
    g.setAttribute('normal', from.attributes.normal!);
    g.setAttribute('aNext', new THREE.BufferAttribute(next.place, 3));
    g.setAttribute('aNextUp', new THREE.BufferAttribute(next.up, 3));
    g.setAttribute('aFar', new THREE.BufferAttribute(far, 1));
    g.setIndex(from.index);
    const mesh = new THREE.Mesh(g, material);
    mesh.customDepthMaterial = shadow;
    mesh.name = `rocks ${level}`;
    mesh.castShadow = shadows && !last;
    if (last) mesh.layers.set(ONLY_MAIN_VIEW); // far rocks are specks in a mirror
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    const [none, plain] = [new Float32Array(0), new Uint8Array(0)];
    const batch: Batch = { mesh, count: 0, place: none, turn: none, colour: plain, soil: plain, lean: plain };
    this.grow(batch, 128);
    cullByCopies(mesh, () => ({ places: batch.place, first: 0, step: 4, count: Math.min(batch.count, g.instanceCount) }), () => 2.6);
    noFarShadow(mesh);
    this.group.add(mesh);
    return batch;
  }

  /** A few stones of one shape for somebody who moves them about by himself (trails/FlungStones.ts): he writes their numbers and tells how many there are. Null while the models have not arrived. */
  handful(shape: number, many: number): Batch | null {
    const batch = this.more?.(shape) ?? null;
    if (!batch) return null;
    while (batch.place.length < many * 4) this.grow(batch, (batch.place.length / 4) * 2);
    batch.mesh.visible = false;
    this.handfuls.push(batch);
    return batch;
  }

  private grow(b: Batch, size: number): void {
    const g = b.mesh.geometry;
    const more = <T extends Float32Array | Uint8Array>(old: T, Kind: new (n: number) => T): T => {
      const next = new Kind(size * 4);
      next.set(old);
      return next;
    };
    b.place = more(b.place, Float32Array);
    b.turn = more(b.turn, Float32Array);
    b.colour = more(b.colour, Uint8Array);
    b.soil = more(b.soil, Uint8Array);
    b.lean = more(b.lean, Uint8Array);
    g.dispose(); // or the old, smaller buffers would stay on the graphics card
    const put = (name: string, array: Float32Array | Uint8Array, share: boolean) => {
      g.setAttribute(name, new THREE.InstancedBufferAttribute(array, 4, share).setUsage(THREE.DynamicDrawUsage));
    };
    put('aPlace', b.place, false);
    put('aTurn', b.turn, false);
    put('aColour', b.colour, true);
    put('aSoil', b.soil, true);
    put('aLean', b.lean, true);
  }

  /** Up to how far away a rock of so much half width is drawn, metres. The shader repeats this. */
  private far(size: number): number {
    const { perSize, least, most } = this.reach;
    return Math.min(Math.max(size * perSize, least), most);
  }

  /** Squares in reach that are not dealt with yet. */
  get left(): number {
    return this.waiting.length + (this.work ? 1 : 0);
  }

  /** The shapes have not been drawn once yet, or squares close by are without their rocks. */
  get missing(): boolean {
    const next = this.work?.place ?? this.waiting[this.waiting.length - 1];
    return this.loading || this.busy || (this.batches.length > 0 && this.warm > 0) || (!!next && next.away < NEAR);
  }

  corners(shape: number): Float32Array | null {
    return this.outlines[shape] ?? null;
  }

  *near(x: number, z: number, reach: number, size: number): Generator<Rock> {
    for (const s of [...this.squares.values(), ...this.rows]) {
      if (distanceTo(s.x0, s.z0, { x, z }) > reach) continue;
      for (const r of s.rocks) if ((r.size >= size || r.climb) && Math.hypot(r.x - x, r.z - z) < reach) yield r;
    }
  }

  update(view: ViewInfo): void {
    if (Math.hypot(view.x - this.planned.x, view.z - this.planned.z) > ROCK_SQUARE / 4) this.plan(view);
    const until = performance.now() + (this.missing ? WORK.hurry : WORK.driving);
    while ((this.work || this.waiting.length) && performance.now() < until) this.lay();
    const row = this.boulders.next(view);
    if (row) this.line(this.fewShapes(row));
    const washed = this.creekRocks.next(view);
    if (washed) this.line(washed);
    do {
      const rocks = this.loading ? null : this.trailRocks.next(); // how deep they lie depends on their shape
      this.busy = !!rocks;
      if (rocks) this.line(rocks);
    } while (this.busy && performance.now() < until);
    if (!this.batches.length) return;
    if (this.changed || Math.hypot(view.x - this.at.x, view.y - this.at.y, view.z - this.at.z) > REFRESH) this.fill(view);
    if (this.warm > 0) this.warm--;
    for (const list of this.batches) {
      for (const { mesh, count } of list) {
        mesh.frustumCulled = this.warm === 0;
        mesh.geometry.instanceCount = this.warm ? Math.max(1, count) : count;
        mesh.visible = mesh.geometry.instanceCount > 0;
      }
    }
  }

  /** Lists the squares around the camera whose rocks are not laid out yet, furthest first. */
  private plan(view: ViewInfo): void {
    this.planned.set(view.x, 0, view.z);
    const reach = GRIDS.map(({ size }) => this.far(size[1]) + AHEAD);
    for (const [key, s] of this.squares) {
      if (distanceTo(s.x0, s.z0, view) < reach[s.grid]! + KEEP) continue;
      this.squares.delete(key);
      this.changed = true;
    }
    this.waiting = [];
    for (const [grid, most] of reach.entries()) {
      const first = (v: number) => Math.floor((v - most) / ROCK_SQUARE) * ROCK_SQUARE;
      for (let x0 = first(view.x); x0 <= view.x + most; x0 += ROCK_SQUARE) {
        for (let z0 = first(view.z); z0 <= view.z + most; z0 += ROCK_SQUARE) {
          const away = distanceTo(x0, z0, view);
          const key = `${grid}/${x0}/${z0}`;
          if (away > most || this.squares.has(key) || this.work?.place.key === key) continue;
          const tile = this.finest(x0, z0);
          if (tile) this.waiting.push({ key, grid, x0, z0, tile, away });
        }
      }
    }
    this.waiting.sort((a, b) => b.away - a.away);
  }

  /** The most detailed land that exists here, or null while it has not arrived. */
  private finest(x: number, z: number): TileData | null {
    const { section } = this.ctx;
    const { cells, levels } = section.manifest.terrain;
    for (let l = 0; l < levels; l++) {
      const [i, j] = [Math.floor(x / (cells << l)), Math.floor(z / (cells << l))];
      const tile = section.tile(l, i, j);
      if (tile) return tile;
      if (section.refs.has(tileKey(l, i, j))) return null;
    }
    return null;
  }

  /** One step of laying out a square. */
  private lay(): void {
    if (!this.work) {
      const place = this.waiting.pop()!;
      const rocks: Rock[] = [];
      this.work = { place, rocks, steps: this.scatter.lay(place.grid, place.x0, place.z0, place.tile, rocks) };
    }
    if (!this.work.steps.next().done) return;
    const { place: { key, grid, x0, z0, tile }, rocks } = this.work;
    this.work = null;
    this.fewShapes(rocks).sort((a, b) => b.size - a.size);
    const colours = new Uint8Array(rocks.length * LOOKS);
    if (rocks.length) this.colour(x0, z0, tile, rocks, colours);
    this.squares.set(key, { grid, x0, z0, rocks, colours });
    this.changed ||= rocks.length > 0;
  }

  /** Rocks of the land come in fewer shapes on the lower settings. Those on trails are the same everywhere. */
  private fewShapes(rocks: Rock[]): Rock[] {
    for (const r of rocks) r.shape %= this.reach.shapes;
    return rocks;
  }

  /** Takes in the boulders of a pullout, or the rocks on a few metres of a trail. */
  private line(rocks: Rock[]): void {
    const squares = new Map<string, Rock[]>();
    for (const r of rocks) {
      const key = `${Math.floor(r.x / ROCK_SQUARE)}/${Math.floor(r.z / ROCK_SQUARE)}`;
      if (!squares.get(key)?.push(r)) squares.set(key, [r]);
    }
    for (const [key, list] of squares) {
      list.sort((a, b) => b.size - a.size);
      const [x0, z0] = key.split('/').map((n) => Number(n) * ROCK_SQUARE) as [number, number];
      const tile = this.finest(x0, z0);
      if (!tile) continue;
      const colours = new Uint8Array(list.length * LOOKS);
      this.colour(x0, z0, tile, list, colours);
      this.rows.push({ x0, z0, rocks: list, colours });
      this.changed = true;
    }
  }

  /** Takes the colour of each rock from the photo, where it has broken off, and looks at the ground on which it lies. */
  private colour(x0: number, z0: number, tile: TileData, rocks: Rock[], out: Uint8Array): void {
    const side = ROCK_SQUARE + 2 * PAD;
    const { rgba } = this.readPhoto(x0 - PAD, z0 - PAD, side, tile);
    const { cells } = this.ctx.section.manifest.terrain;
    const { ground, sky } = tile.attributes;
    const within = (v: number, most: number) => Math.min(Math.max(Math.round(v), 0), most);
    rocks.forEach((r, n) => {
      const at = (within(r.from.z - z0 + PAD - 0.5, side - 1) * side + within(r.from.x - x0 + PAD - 0.5, side - 1)) * 4;
      const [red, green, blue] = [rgba[at]!, rgba[at + 1]!, rgba[at + 2]!];
      const bare = !r.colour && rgba[at + 3] === 255 && red > green && red > 60; // leaves, shade and water say nothing about the rock
      const o = n * LOOKS;
      const plain = r.colour ?? PLAIN;
      for (let c = 0; c < 3; c++) out[o + c] = bare ? 0.75 * [red, green, blue][c]! + 0.25 * PLAIN[c]! : plain[c]!;
      out[o + 3] = within(((r.ground - r.y) / r.size / Math.hypot(1, ...r.lean) + 1) * 127.5, 255);
      const k = (within((r.z - tile.z0) / tile.spacing, cells) * (cells + 1) + within((r.x - tile.x0) / tile.spacing, cells)) * 4;
      out.set([ground[k]!, ground[k + 1]!, ground[k + 2]!, sky[k]!], o + 4);
      out.set(r.lean.map((g) => within((g / LEAN + 1) * 127.5, 255)), o + 8);
      if (r.colour) out[o + 10] = finer(r.size);
    });
  }

  /** Writes the places of all rocks in reach into the buffers of their shapes, relative to a point near the camera. */
  private fill(view: ViewInfo): void {
    this.changed = false;
    this.at.set(view.x, view.y, view.z);
    const [ax, az] = [Math.round(view.x), Math.round(view.z)];
    for (const list of this.batches) for (const b of list) b.count = 0;
    for (const { x0, z0, rocks, colours } of [...this.squares.values(), ...this.rows]) {
      const nearest = distanceTo(x0, z0, view);
      for (let n = 0; n < rocks.length; n++) {
        const r = rocks[n]!;
        const reach = this.far(r.size) + REFRESH;
        if (reach < nearest) break; // all the others are smaller still
        const away = Math.hypot(r.x - view.x, r.y - view.y, r.z - view.z);
        if (away > reach) continue;
        const list = this.batches[LEVELS.findIndex((far) => away < r.size * far)]!;
        const b = list[r.shape]!;
        if (b.count * 4 === b.place.length) this.grow(b, b.count * 2);
        const o = b.count++ * 4;
        b.place[o] = r.x - ax;
        b.place[o + 1] = r.y;
        b.place[o + 2] = r.z - az;
        b.place[o + 3] = r.size;
        b.turn.set(r.turn, o);
        for (let c = 0; c < 4; c++) {
          b.colour[o + c] = colours[n * LOOKS + c]!;
          b.soil[o + c] = colours[n * LOOKS + 4 + c]!;
          b.lean[o + c] = colours[n * LOOKS + 8 + c]!;
        }
      }
    }
    for (const list of this.batches) {
      for (const b of list) {
        b.mesh.position.set(ax, 0, az);
        b.mesh.updateMatrix();
        if (!b.count) continue;
        for (const name of ['aPlace', 'aTurn', 'aColour', 'aSoil', 'aLean']) {
          const a = b.mesh.geometry.attributes[name] as THREE.InstancedBufferAttribute;
          a.clearUpdateRanges();
          a.addUpdateRange(0, b.count * 4);
          a.needsUpdate = true;
        }
      }
    }
  }

  dispose(): void {
    for (const f of this.off) f();
    this.ctx.root.remove(this.group);
    for (const { mesh } of [...this.batches.flat(), ...this.handfuls]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.customDepthMaterial?.dispose();
    }
  }
}
