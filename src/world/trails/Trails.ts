/**
 * Draws the trails: fine pieces of 16 m around the camera, which turn flat with distance, and long plain strips from there on, until the land and its photo take over. Everything is made a little at a time,
 * nearest first, and long before one gets there, so that the physics finds the net of a trail ready as well.
 */
import * as THREE from 'three';
import type { QualityName } from '../../config/graphics';
import { PIECE, type TrailGrid } from '../../map/trail/TrailGrid';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import type { Terrain } from '../terrain/Terrain';
import type { TileUniforms } from '../terrain/TerrainMaterial';
import { farStrip, PARTS, STRIP, tilesUnder, type FarPatch } from './farStrip';
import { netPatches } from './netPatches';
import { freePatch, patchMesh, type Patch } from './patch';

/** Up to so many metres the net is drawn, and the plain strip. The land still has its two finest levels there, which are sunk under a trail. */
const REACH: Record<QualityName, { net: number; strip: number }> = { low: { net: 60, strip: 300 }, medium: { net: 100, strip: 415 }, high: { net: 140, strip: 500 } };
/** Over the last share of its reach the net turns flat. */
const FLATTENS = 0.4;
/** What is so much further away than it is drawn gives its memory back, metres. */
const KEEP = 40;
/** Time for making new ones, milliseconds per frame: while driving, and after a jump. */
const WORK = { driving: 1.5, hurry: 8 };
/** Nearer than this a piece that is missing counts as a hole in the picture, metres. */
const NEAR = 60;
/** Where a trail begins on a road, and where it comes back to one, it lies on the shoulder of that for so many metres. */
const ON_SHOULDER = 14;

interface View { mesh: THREE.Mesh; tile: Patch['tile']; land: TileUniforms; parts: Uint16Array[] | null }
interface Piece {
  net: TrailGrid;
  /** Number of this piece or strip on its trail, and where it begins and ends on that, metres. */
  index: number; s0: number; s1: number;
  /** A circle it fits in, from above, and how far that is from the camera. */
  x: number; z: number; r: number; away: number;
  reach: number;
  tiles: [level: number, i: number, j: number][];
  views: View[] | null;
}
/** `shown` has one bit for each of the pieces along it that the strip itself has to draw. `close`: the camera was near enough for those pieces when it was looked at last. */
interface Strip extends Piece { near: Piece[]; shown: number; close: boolean }
const ALL = (1 << PARTS) - 1;
const NONE: readonly Piece[] = [];

export class Trails implements WorldPart {
  readonly group = new THREE.Group();
  private readonly strips: Strip[] = [];
  /** The nearest piece that has to be made, and what is being made. */
  private next: Piece | null = null;
  private work: { piece: Piece; steps: Generator<void> } | null = null;

  constructor(private readonly ctx: WorldContext, private readonly terrain: Pick<Terrain, 'style' | 'uniformsOf'>) {
    const reach = REACH[ctx.graphics.name];
    this.group.name = 'trails';
    ctx.root.add(this.group);
    for (const { net } of ctx.section.byways) {
      if (!net) continue;
      const near = Array.from({ length: net.count }, (_, k) => this.piece(net, k, PIECE, reach.net, 0));
      for (let k = 0; k * PARTS < near.length; k++) this.strips.push({ ...this.piece(net, k, STRIP, reach.strip, 1), near: near.slice(k * PARTS, (k + 1) * PARTS), shown: ALL, close: false });
    }
  }

  private piece(net: TrailGrid, index: number, long: number, reach: number, level: number): Piece {
    const { path } = net;
    const s0 = index * long, s1 = Math.min(s0 + long, path.length);
    const { x, z } = path.at((s0 + s1) / 2);
    let r = 0;
    for (const s of [s0, s1]) for (const side of [-1, 1]) {
      const at = path.offset(s, side * (path.edge(s, side) + 1.3 * path.verge));
      r = Math.max(r, Math.hypot(at.x - x, at.z - z));
    }
    return { net, index, s0, s1, x, z, r, away: Infinity, reach, views: null, tiles: tilesUnder(net, s0, s1, this.ctx.section.manifest.terrain.cells, level) };
  }

  /** A piece close to the camera is not there yet. */
  get missing(): boolean {
    return !!this.next && this.next.away < NEAR;
  }

  update(view: ViewInfo): void {
    this.choose(view);
    const until = performance.now() + (this.missing ? WORK.hurry : WORK.driving);
    while (performance.now() < until) {
      if (!this.work || !this.wanted(this.work.piece)) {
        if (!this.next) break;
        this.work = { piece: this.next, steps: this.make(this.next) };
      }
      if (!this.work.steps.next().done) continue;
      this.work = null;
      this.choose(view);
    }
  }

  /** Shows what there is, lets go of what is far away, and finds the nearest piece that has to be made. */
  private choose(view: ViewInfo): void {
    this.next = null;
    for (const strip of this.strips) {
      this.look(strip, view);
      const close = strip.away < strip.near[0]!.reach + KEEP;
      const near = close || strip.close ? strip.near : NONE;
      let shown = ALL;
      for (let k = 0; k < near.length; k++) {
        const piece = near[k]!;
        this.look(piece, view);
        const fine = !!piece.views && piece.away < piece.reach;
        if (piece.views) for (const { mesh } of piece.views) mesh.visible = fine;
        if (fine) shown &= ~(1 << k);
      }
      strip.close = close;
      if (strip.views) show(strip, strip.away < strip.reach ? shown : 0);
    }
  }

  /** Measures how far away a piece is. Takes away what nobody needs any more, or what lies on land that has been drawn anew. */
  private look(p: Piece, view: ViewInfo): void {
    p.away = Math.max(0, Math.hypot(p.x - view.x, p.z - view.z) - p.r);
    const gone = p.away > p.reach + KEEP;
    if (p.views && (gone || this.outdated(p.views))) free(p);
    if (gone && !('near' in p)) p.net.forget(p.index);
    if ((!this.next || p.away < this.next.away) && this.wanted(p)) this.next = p;
  }

  private outdated(views: View[]): boolean {
    for (const { tile, land } of views) if (this.terrain.uniformsOf(tile) !== land) return true;
    return false;
  }

  /** It is near, not there yet, and all the land under it has arrived and is drawn. */
  private wanted(p: Piece): boolean {
    if (p.views || p.away >= p.reach) return false;
    for (const [level, i, j] of p.tiles) {
      const tile = this.ctx.section.tile(level, i, j);
      if (!tile || !this.terrain.uniformsOf(tile)) return false;
    }
    return true;
  }

  private *make(p: Piece): Generator<void> {
    const { section, ground, graphics: { shadows } } = this.ctx;
    const { net, index, s0 } = p;
    if ('near' in p) {
      p.views = farStrip(section, net, s0, (x, z) => ground.terrain(x, z)?.height ?? null).map((patch) => this.view(p, patch, false));
      return;
    }
    const [before, after] = [Math.max(0, index - 1), Math.min(net.count - 1, index + 1)];
    for (const k of [index, before, after]) yield* net.lay(k);
    const patches: Patch[] = [];
    yield* netPatches(section, net.piece(index), before < index ? net.piece(before) : null, after > index ? net.piece(after) : null, patches);
    p.views = patches.map((patch) => this.view(p, patch, !!shadows));
  }

  private view({ net, index, s0, s1, reach }: Piece, patch: Patch | FarPatch, shadow: boolean): View {
    const land = this.terrain.uniformsOf(patch.tile)!;
    const strip = 'parts' in patch;
    // close to the camera its height alone decides where earth lies on the gravel. Smaller roads are pulled towards the camera themselves
    const onTop = (strip || !net.path.joins) && (s0 < ON_SHOULDER || s1 > net.path.length - ON_SHOULDER);
    const mesh = patchMesh(patch, land, this.terrain.style, { morph: { from: reach * (1 - FLATTENS), over: reach * FLATTENS }, shadow, onTop });
    mesh.name = `${strip ? 'strip' : 'trail'} ${index}`;
    mesh.visible = false;
    this.group.add(mesh);
    return { mesh, tile: patch.tile, land, parts: strip ? patch.parts : null };
  }

  dispose(): void {
    for (const strip of this.strips) for (const p of [strip, ...strip.near]) free(p);
    this.ctx.root.remove(this.group);
  }
}

/** Draws of the strip only what lies along the pieces that are not drawn by themselves. */
function show(strip: Strip, shown: number): void {
  for (const { mesh, parts } of strip.views!) {
    const { geometry } = mesh;
    if (shown !== strip.shown) {
      const index = geometry.index!;
      let count = 0;
      for (let k = 0; k < PARTS; k++) {
        if (!(shown & (1 << k))) continue;
        (index.array as Uint16Array).set(parts![k]!, count);
        count += parts![k]!.length;
      }
      index.needsUpdate = true;
      geometry.setDrawRange(0, count);
    }
    mesh.visible = geometry.drawRange.count > 0;
  }
  strip.shown = shown;
}

function free(p: Piece): void {
  if (!p.views) return;
  for (const { mesh } of p.views) freePatch(mesh);
  p.views = null;
  if ('shown' in p) p.shown = ALL;
}
