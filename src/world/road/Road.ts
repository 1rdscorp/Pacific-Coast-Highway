/**
 * Draws the highway and the smaller roads in pieces: short, detailed ones near the camera and long, simple ones far away. Trails are drawn by world/trails.
 * New pieces are built a few milliseconds per frame, nearest first, so driving never stutters.
 */
import * as THREE from 'three';
import { Byway } from '../../map/Byway';
import type { RoadPath } from '../../map/RoadPath';
import type { LandView } from '../../render/LandView';
import { ONLY_MAIN_VIEW } from '../../render/layers';
import type { ViewInfo, WorldContext, WorldPart } from '../context';
import { cullByBox } from '../inView';
import { canvasReader, type PhotoReader } from '../plants/GroundCover';
import type { Terrain } from '../terrain/Terrain';
import { drawnGround } from './drawnGround';
import { makeRoadMaterial, type RoadMaterial } from './RoadMaterial';
import { buildRoadStrip, type VergeFit } from './RoadMesher';
import { amberGlints, RoadMarkers } from './RoadMarkers';
import { dressRows } from './rowDress';
import { WetMirror } from './WetMirror';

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
/** Frames until it is looked again which pieces to show. No vehicle gets out of a piece meanwhile. */
const RESTS = 3;
/** Further than this in one frame, metres, the camera has not moved but jumped. */
const JUMP = 20;

/** `mirror` is its second coat when it is wet. */
interface Piece { road: RoadPath; s0: number; s1: number; step: number; fit: VergeFit; mesh: THREE.Mesh | null; mirror: THREE.Mesh | null }
interface Circle { x: number; z: number; r: number }
interface Section extends Circle { near: Piece; middle: Piece; tiles: [i: number, j: number][] }
interface Span extends Circle { far: Piece; sections: Section[] }

export class Road implements WorldPart {
  readonly group = new THREE.Group();
  private readonly look: RoadMaterial;
  private readonly markers: RoadMarkers | null;
  /** Null on Low. */
  private readonly mirror: WetMirror | null;
  private readonly spans: Span[] = [];
  private readonly reach: number;
  private missing: Piece | null = null;
  private missingAt = 0;
  private rests = 0;
  /** There was water on the road in the last frame that mirrors things. */
  private wet = false;
  /** Where the camera was in the last frame. */
  private readonly eye = { x: Infinity, z: 0 };
  /** Null outside a browser. */
  private readonly photo: PhotoReader | null;

  constructor(private readonly ctx: WorldContext, land: Pick<Terrain, 'style'>) {
    this.look = makeRoadMaterial(ctx, land);
    this.photo = 'OffscreenCanvas' in globalThis ? canvasReader(ctx.section) : null;
    this.mirror = ctx.graphics.wetRoad && new WetMirror(ctx, this.look.uniforms, ctx.graphics.wetRoad);
    this.reach = ctx.graphics.roadDistance;
    const ground = drawnGround(ctx.section);
    for (const road of [ctx.section.road, ...ctx.section.byways.filter(({ kind }) => kind !== 'trail')]) {
    const piece = (s0: number, length: number, step: number, fit: VergeFit): Piece => ({ road, s0, s1: Math.min(s0 + length, road.length), step, fit, mesh: null, mirror: null });
    for (let a = 0; a < road.length - 1; a += PIECE * PIECES_PER_SPAN) {
      const far = piece(a, PIECE * PIECES_PER_SPAN, FAR.step, { dive: FAR.dive });
      const sections: Section[] = [];
      for (let s0 = a; s0 < far.s1 - 1; s0 += PIECE) {
        const near = piece(s0, PIECE, NEAR.step, { ground });
        sections.push({ ...this.circle(near), near, middle: piece(s0, PIECE, MIDDLE.step, { dive: MIDDLE.dive }), tiles: this.tilesUnder(near) });
      }
      this.spans.push({ ...this.circle(far), far, sections });
    }
    }
    this.markers = ctx.graphics.name === 'low' ? null : new RoadMarkers(ctx.section.road, this.group);
    ctx.lamps.glints.add(amberGlints(ctx.section.road));
    this.group.name = 'road';
    ctx.root.add(this.group);
  }

  /** Lets the wet road mirror what stands beside it. */
  lookAtLand(land: LandView): void {
    this.mirror?.lookAtLand(land);
  }

  /** True when every piece that should be in view has been built. */
  get complete(): boolean {
    return this.missing === null;
  }

  update(view: ViewInfo): void {
    const began = performance.now();
    const moved = Math.hypot(view.x - this.eye.x, view.z - this.eye.z);
    if (view.dt > 0) this.look.rush(moved < JUMP ? moved / view.dt : 0, view.dt);
    Object.assign(this.eye, { x: view.x, z: view.z });
    const wet = !!this.mirror?.wanted;
    if (this.missing || moved >= JUMP || wet !== this.wet || --this.rests < 0) {
      this.rests = RESTS;
      this.wet = wet; // the second coat has to come in the frame in which the first one leaves the mirroring to it
      this.choose(view);
    }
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
        for (const p of [q.near, q.middle]) {
          show(p, shown === p);
          if (p.mirror) p.mirror.visible = shown === p && this.mirror!.shows(distance(view, q));
        }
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
    const { section } = this.ctx;
    const { road } = p;
    const strip = buildRoadStrip(road, p.s0, p.s1, p.step, p.fit);
    const dress = dressRows({ road, manifest: section.manifest, finestTile: (x, z) => section.finestTile(x, z) }, strip, p.s0, p.s1, this.photo);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(strip.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(strip.normal, 3));
    g.setAttribute('aRoad', new THREE.BufferAttribute(strip.road, 4));
    g.setAttribute('aFlags', new THREE.BufferAttribute(strip.flags, 4));
    g.setAttribute('aAlong', new THREE.BufferAttribute(strip.along, 3));
    g.setAttribute('aHard', new THREE.BufferAttribute(dress.hard, 4));
    g.setAttribute('aSoft', new THREE.BufferAttribute(dress.soft, 3));
    g.setAttribute('aLand', new THREE.BufferAttribute(dress.land, 4, true));
    g.setIndex(new THREE.BufferAttribute(strip.index, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    const m = new THREE.Mesh(g, road instanceof Byway ? this.look.byways[road.kind as 'paved' | 'dirt'] : this.look.material);
    cullByBox(m, g.boundingBox!);
    m.position.set(strip.origin.x, strip.origin.y, strip.origin.z);
    m.updateMatrix();
    m.matrixAutoUpdate = false;
    m.receiveShadow = true;
    m.renderOrder = -1; // before the terrain, which then skips everything hidden under the road
    m.name = `${road instanceof Byway ? road.id : 'road'} ${p.s0}`;
    if (road === section.road) m.onBeforeRender = this.tellMirrors;
    this.group.add(m);
    p.mesh = m;
    if (!this.mirror || p.step === FAR.step || road !== section.road) return;
    p.mirror = this.mirror.cover(m);
    this.group.add(p.mirror);
  }

  /** The main view and the mirrors of the vehicle share one material. three.js reads its numbers anew whenever the camera has changed. */
  private readonly tellMirrors = (_gl: THREE.WebGLRenderer, _scene: THREE.Scene, camera: THREE.Camera): void => {
    this.look.mirrored.value = this.mirror?.wanted && camera.layers.isEnabled(ONLY_MAIN_VIEW) ? 1 : 0;
  };

  private free(p: Piece): void {
    if (!p.mesh) return;
    this.group.remove(p.mesh);
    if (p.mirror) this.group.remove(p.mirror);
    p.mesh.geometry.dispose();
    p.mesh = p.mirror = null;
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
        const at = p.road.offset(s, side * (p.road.edge(s, side) + 2 * p.road.verge));
        const i = Math.floor(at.x / size);
        const j = Math.floor(at.z / size);
        if (section.refs.has(`0/${i}/${j}`)) found.set(`${i}/${j}`, [i, j]);
      }
    }
    return [...found.values()];
  }

  private circle(p: Piece): Circle {
    const { road } = p;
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
    this.mirror?.dispose();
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
