/**
 * Keeps the ground, road, rails and buildings solid around the vehicle.
 *
 * Shapes are made a few at a time, nearest first, so driving into new country never causes a hitch.
 * Terrain comes in squares the size of the finest map tile (128 m). Each square is made from the most
 * detailed tile that has been downloaded, and is swapped when a better one arrives. It stays when that tile
 * is dropped again, because nobody looks at the vehicle from close by.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import { PHYSICS } from '../config/physics';
import { Byway } from '../map/Byway';
import { tileKey } from '../map/MapSection';
import type { WorldContext } from '../world/context';
import type { PhysicsWorld } from './PhysicsWorld';
import { roadClosures } from '../world/structures/RoadsideClosures';
import { addBuilding, addClosure, addRail, addRoadPiece, addTerrainSquare, allRails, deckLimits, type DeckLimits } from './solidGround';
import { trailFixtures } from './solidTrail';

/** Milliseconds per frame spent on new shapes: normally, and while the car waits for solid ground. */
const WORK_MS = 1.5;
const WAITING_WORK_MS = 8;
/** Shapes this close are made at once whatever it costs, because the car could touch them any moment. */
const URGENT = 30;
/** The list of needed shapes is made again after the car has moved this far. */
const REPLAN = 8;
/** Shapes are kept until they are this much further away than the radius they are made at. */
const KEEP = 80;
const ROAD_PIECE = 64;
/** Terrain coarser than this level is not shaped to fit the road and would stick up through it. */
const COARSEST_NEAR_ROAD = 3;
/** Stop waiting for better terrain after this long, in case a download has failed. */
const PATIENCE_MS = 12000;

/** A road piece, a few metres of a trail, a rail or a building: always in the same place. `r` is the radius around (x, z) it fits in. */
export interface Fixture {
  x: number; z: number; r: number; make: () => RAPIER.RigidBody; body: RAPIER.RigidBody | null;
  /** Metres from which on it is wanted, from which on it cannot wait any longer, and how much further away it is let go, if that is not as for all the others. */
  within?: { reach: number; urgent: number; keep: number };
  /** What it was made from has changed since, and it has to be made again. */
  outdated?: () => boolean;
}
interface Square { i: number; j: number; level: number; body: RAPIER.RigidBody }
/** `wait`: metres that the vehicle may still come nearer before it has to be done. */
interface Job { wait: number; run: () => void }

export class StaticColliders {
  private readonly fixtures: Fixture[] = [];
  private readonly squares = new Map<string, Square>();
  private readonly limits: DeckLimits;
  private readonly size: number;
  private jobs: Job[] = [];
  private plannedX = Infinity;
  private plannedZ = Infinity;
  private replan = true;
  /** Distance to the nearest terrain square that is still waiting for a better tile. */
  private waitingAt = Infinity;
  private waitingSince = 0;

  constructor(readonly physics: PhysicsWorld, readonly ctx: Pick<WorldContext, 'section'>) {
    const { road, features, manifest, events } = ctx.section;
    this.size = manifest.terrain.cells;
    this.limits = deckLimits(road, features.bridges);
    const along = (s0: number, s1: number, make: () => RAPIER.RigidBody, on = road) => {
      const p = on.at((s0 + s1) / 2);
      this.fixtures.push({ x: p.x, z: p.z, r: (s1 - s0) / 2 + 20, make, body: null });
    };
    for (const one of [road, ...ctx.section.byways]) {
      if (one instanceof Byway && one.net) {
        this.fixtures.push(...trailFixtures(physics, one.net));
        continue;
      }
      for (let s0 = 0; s0 < one.length - 1; s0 += ROAD_PIECE) {
        const s1 = Math.min(s0 + ROAD_PIECE, one.length);
        along(s0, s1, () => addRoadPiece(physics, one, s0, s1), one);
      }
    }
    for (const rail of allRails(road, features)) along(rail.s0, rail.s1, () => addRail(physics, rail));
    for (const { barrier } of roadClosures(road)) along(barrier, barrier, () => addClosure(physics, road, barrier));
    for (const b of [...features.buildings, ...(features.solids ?? [])]) {
      this.fixtures.push({ x: b.x, z: b.z, r: Math.hypot(b.w, b.l) / 2, make: () => addBuilding(physics, b), body: null });
    }
    const changed = () => { this.replan = true; };
    events.on('add', changed);
    events.on('remove', changed);
  }

  /** Keeps colliders around a MAP position. Returns true when everything there is solid. */
  update(x: number, z: number): boolean {
    if (this.replan || Math.hypot(x - this.plannedX, z - this.plannedZ) > REPLAN) this.plan(x, z);
    const near = PHYSICS.scenery.settleRadius;
    const start = performance.now();
    const wait = (): number => this.jobs.at(-1)?.wait ?? Infinity;
    const until = start + (wait() < near - URGENT ? WAITING_WORK_MS : WORK_MS);
    while (this.jobs.length && (wait() < 0 || performance.now() < until)) this.jobs.pop()!.run();
    if (wait() < near - URGENT) return false;
    return this.waitingAt > near || start - this.waitingSince > PATIENCE_MS;
  }

  /** Lists what has to be made around (x, z), furthest first, and lets go of what is far behind. */
  private plan(x: number, z: number): void {
    const reach = PHYSICS.scenery.colliderRadius;
    if (Math.hypot(x - this.plannedX, z - this.plannedZ) > reach) this.waitingSince = performance.now();
    this.replan = false;
    this.plannedX = x;
    this.plannedZ = z;
    this.jobs = [];
    for (const f of this.fixtures) {
      const distance = Math.hypot(f.x - x, f.z - z) - f.r;
      const within = f.within?.reach ?? reach;
      if (distance < within && (!f.body || f.outdated?.())) {
        this.jobs.push({ wait: distance - (f.within?.urgent ?? URGENT), run: () => {
          if (f.body) this.physics.removeAtNextStep(f.body);
          f.body = f.make();
        } });
      } else if (f.body && distance > within + (f.within?.keep ?? KEEP)) {
        this.physics.removeAtNextStep(f.body);
        f.body = null;
      }
    }
    this.planTerrain(x, z, reach);
    this.jobs.sort((a, b) => b.wait - a.wait);
  }

  private planTerrain(x: number, z: number, reach: number): void {
    const { size } = this;
    this.waitingAt = Infinity;
    const cell = (v: number) => Math.floor(v / size);
    for (let i = cell(x - reach); i <= cell(x + reach); i++) {
      for (let j = cell(z - reach); j <= cell(z + reach); j++) {
        const distance = this.distance(i, j, x, z);
        const best = distance < reach ? this.bestLevel(i, j) : -1;
        if (best < 0) continue;
        const tile = this.ctx.section.finestTile((i + 0.5) * size, (j + 0.5) * size);
        if (tile?.level !== best) this.waitingAt = Math.min(this.waitingAt, distance);
        if (!tile || (tile.level > COARSEST_NEAR_ROAD && tile.level !== best)) continue;
        const key = `${i}/${j}`;
        if ((this.squares.get(key)?.level ?? Infinity) <= tile.level) continue; // already as good or better
        this.jobs.push({ wait: distance - URGENT, run: () => {
          const body = addTerrainSquare(this.physics, tile, size, i * size, j * size, this.limits);
          const old = this.squares.get(key);
          if (old) this.physics.removeAtNextStep(old.body);
          this.squares.set(key, { i, j, level: tile.level, body });
        } });
      }
    }
    for (const [key, q] of this.squares) {
      if (this.distance(q.i, q.j, x, z) < reach + KEEP) continue;
      this.physics.removeAtNextStep(q.body);
      this.squares.delete(key);
    }
  }

  private distance(i: number, j: number, x: number, z: number): number {
    const { size } = this;
    return Math.hypot(Math.max(i * size - x, 0, x - (i + 1) * size), Math.max(j * size - z, 0, z - (j + 1) * size));
  }

  /** Level of the finest tile the map has for a square, downloaded or not. -1 off the map. */
  private bestLevel(i: number, j: number): number {
    const { section } = this.ctx;
    for (let l = 0; l < section.manifest.terrain.levels; l++) if (section.refs.has(tileKey(l, i >> l, j >> l))) return l;
    return -1;
  }
}
