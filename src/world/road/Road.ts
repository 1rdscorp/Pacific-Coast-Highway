/**
 * Draws the highway in pieces: short, detailed ones near the camera and long, simple ones far away.
 * New pieces are built a few milliseconds per frame, nearest first, so driving never stutters.
 */
import * as THREE from 'three';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { cullByBox } from '../inView';
import { drawnGround } from './drawnGround';
import { makeRoadMaterial, type RoadMaterial } from './RoadMaterial';
import { buildRoadStrip, type VergeFit } from './RoadMesher';
import { RoadMarkers } from './RoadMarkers';

/** Length of a near or middle piece, metres. Texture patterns repeat a whole number of times in this. */
const PIECE = 128;
const PIECES_PER_SPAN = 4;
/** Metres between cross-sections, and the distance up to which each kind of piece is used. */
const NEAR = { step: 1, upTo: 140 };
const MIDDLE = { step: 4, upTo: 600, dive: 0.3 };
const FAR = { step: 8, dive: 0.8 };
/** Pieces are thrown away this much further out than they are drawn, so turning round costs nothing. */
const KEEP = 400;
const BUILD_MS_PER_FRAME = 2;

interface Piece { s0: number; s1: number; step: number; fit: VergeFit; mesh: THREE.Mesh | null }
interface Circle { x: number; z: number; r: number }
interface Section extends Circle { near: Piece; middle: Piece; tiles: [i: number, j: number][] }
interface Span extends Circle { far: Piece; sections: Section[] }

export class Road implements WorldPart {
  readonly group = new THREE.Group();
  private readonly look: RoadMaterial;
  private readonly markers: RoadMarkers | null;
  private readonly spans: Span[] = [];
  private readonly reach: number;
  private missing: Piece | null = null;
  private missingAt = 0;

  constructor(private readonly ctx: WorldContext) {
    this.look = makeRoadMaterial(ctx);
    this.reach = ctx.graphics.roadDistance;
    const road = ctx.section.road;
    const ground = drawnGround(ctx.section);
    const piece = (s0: number, length: number, step: number, fit: VergeFit): Piece => ({ s0, s1: Math.min(s0 + length, road.length), step, fit, mesh: null });
    for (let a = 0; a < road.length - 1; a += PIECE * PIECES_PER_SPAN) {
      const far = piece(a, PIECE * PIECES_PER_SPAN, FAR.step, { dive: FAR.dive });
      const sections: Section[] = [];
      for (let s0 = a; s0 < far.s1 - 1; s0 += PIECE) {
        const near = piece(s0, PIECE, NEAR.step, { ground });
        sections.push({ ...this.circle(near), near, middle: piece(s0, PIECE, MIDDLE.step, { dive: MIDDLE.dive }), tiles: this.tilesUnder(near) });
      }
      this.spans.push({ ...this.circle(far), far, sections });
    }
    this.markers = ctx.graphics.name === 'low' ? null : new RoadMarkers(ctx.section.road, this.group);
    this.group.name = 'road';
    ctx.root.add(this.group);
  }

  /** True when every piece that should be in view has been built. */
  get complete(): boolean {
    return this.missing === null;
  }

  update(view: ViewInfo): void {
    const began = performance.now();
    this.choose(view);
    while (this.missing) {
      this.build(this.missing);
      this.choose(view);
      if (performance.now() - began > BUILD_MS_PER_FRAME) break;
    }
    this.markers?.update(view);
  }

  /** Shows the right pieces for this view and remembers the nearest one that still has to be built. */
  private choose(view: ViewInfo): void {
    this.missing = null;
    this.missingAt = Infinity;
    for (const span of this.spans) {
      const d = distance(view, span);
      const close = d < MIDDLE.upTo;
      if (!close && d < this.reach) this.want(span.far, d);
      if (close) for (const q of span.sections) this.want(this.bestPiece(view, q), distance(view, q));
      // whatever is on screen stays until its replacement is ready, so the road never has a hole in it
      const long = !!span.far.mesh && (!close || !span.sections.every(isBuilt));
      show(span.far, long && d < this.reach);
      for (const q of span.sections) {
        const best = this.bestPiece(view, q);
        const shown = long || d >= this.reach ? null : best.mesh ? best : q.near.mesh ? q.near : q.middle;
        show(q.near, shown === q.near);
        show(q.middle, shown === q.middle);
        if (d > NEAR.upTo + KEEP) this.free(q.near);
        if (d > MIDDLE.upTo + KEEP) this.free(q.middle);
      }
      if (d > this.reach + KEEP) this.free(span.far);
    }
  }

  /** The near piece needs the finest terrain to lie on; until that has loaded, the middle one has to do. */
  private bestPiece(view: ViewInfo, q: Section): Piece {
    return distance(view, q) < NEAR.upTo && (q.near.mesh || this.groundLoaded(q)) ? q.near : q.middle;
  }

  private want(p: Piece, d: number): void {
    if (p.mesh || d >= this.missingAt) return;
    this.missing = p;
    this.missingAt = d;
  }

  private build(p: Piece): void {
    const strip = buildRoadStrip(this.ctx.section.road, p.s0, p.s1, p.step, p.fit);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(strip.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(strip.normal, 3));
    g.setAttribute('aRoad', new THREE.BufferAttribute(strip.road, 4));
    g.setAttribute('aFlags', new THREE.BufferAttribute(strip.flags, 4));
    g.setAttribute('aAlong', new THREE.BufferAttribute(strip.along, 3));
    g.setIndex(new THREE.BufferAttribute(strip.index, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    const m = new THREE.Mesh(g, this.look.material);
    cullByBox(m, g.boundingBox!);
    m.position.set(strip.origin.x, strip.origin.y, strip.origin.z);
    m.updateMatrix();
    m.matrixAutoUpdate = false;
    m.receiveShadow = true;
    m.renderOrder = -1; // before the terrain, which then skips everything hidden under the road
    m.name = `road ${p.s0}`;
    this.group.add(m);
    p.mesh = m;
  }

  private free(p: Piece): void {
    if (!p.mesh) return;
    this.group.remove(p.mesh);
    p.mesh.geometry.dispose();
    p.mesh = null;
  }

  private groundLoaded(q: Section): boolean {
    return q.tiles.every(([i, j]) => !!this.ctx.section.tile(0, i, j));
  }

  /** Finest terrain tiles that the verges of a piece lie on. */
  private tilesUnder(p: Piece): [number, number][] {
    const { section } = this.ctx;
    const size = section.manifest.terrain.cells;
    const found = new Map<string, [number, number]>();
    for (let s = p.s0; s <= p.s1; s += 8) {
      for (const side of [-1, 1]) {
        const at = section.road.offset(s, side * (section.road.edge(s, side) + 2 * section.road.verge));
        const i = Math.floor(at.x / size);
        const j = Math.floor(at.z / size);
        if (section.refs.has(`0/${i}/${j}`)) found.set(`${i}/${j}`, [i, j]);
      }
    }
    return [...found.values()];
  }

  private circle(p: Piece): Circle {
    const road = this.ctx.section.road;
    const mid = road.at((p.s0 + p.s1) / 2);
    const { x, z } = mid;
    let r = 0;
    for (let s = p.s0; s <= p.s1; s += 8) {
      const q = road.at(s, mid);
      r = Math.max(r, Math.hypot(q.x - x, q.z - z));
    }
    return { x, z, r };
  }

  dispose(): void {
    for (const span of this.spans) {
      this.free(span.far);
      for (const q of span.sections) { this.free(q.near); this.free(q.middle); }
    }
    this.markers?.dispose();
    this.look.dispose();
    this.ctx.root.remove(this.group);
  }
}

const isBuilt = (q: Section): boolean => !!(q.near.mesh ?? q.middle.mesh);

/** From the camera to the edge of a circle round a piece, seen from above; 0 inside it. */
const distance = (view: ViewInfo, c: Circle): number => Math.max(0, Math.hypot(view.x - c.x, view.z - c.z) - c.r);

function show(p: Piece, visible: boolean): void {
  if (p.mesh) p.mesh.visible = visible;
}
