/** Turns map data into solid shapes: terrain squares, road pieces, rails and buildings. Map coordinates. */
import RAPIER from '@dimforge/rapier3d-compat';
import { PHYSICS } from '../config/physics';
import { clamp, lerp } from '../core/math';
import type { TileData } from '../map/MapSection';
import type { RoadPath } from '../map/RoadPath';
import type { BridgeInfo, BuildingInfo, Features } from '../map/types';
import { buildRoadStrip } from '../world/road/RoadMesher';
import { railLine, railSpans, type RailPoint } from '../world/structures/RoadsideRail';
import { COLLIDES, type PhysicsWorld } from './PhysicsWorld';

/**
 * Every shape gets a fixed body of its own, so moving the physics zero point carries it along.
 * The density must be 0: Rapier's wheels would otherwise count the road as a loose object weighing a
 * few kilograms, and the brakes would hardly hold at walking pace.
 */
export function addFixed(physics: PhysicsWorld, x: number, y: number, z: number, shape: RAPIER.ColliderDesc, collides: number, friction: number): RAPIER.RigidBody {
  const body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(physics.toLocalX(x), y, physics.toLocalZ(z)));
  physics.world.createCollider(shape.setDensity(0).setFriction(friction).setCollisionGroups(collides), body);
  return body;
}

/** Ground heights that must not be exceeded, so nothing sticks up through a bridge deck. */
export interface DeckLimits { x: Int32Array; z: Int32Array; y: Float32Array }

/**
 * Terrain is only lowered under the road up to where a bridge starts. The first metres of a deck still
 * lie over the bank, which can be a little higher than the deck. This lists the ground samples there.
 */
export function deckLimits(road: RoadPath, bridges: BridgeInfo[]): DeckLimits {
  const reach = 14;
  const sink = 0.4;
  const found: [number, number, number][] = [];
  for (const b of bridges) {
    for (const end of [b.s0, b.s1]) {
      const p = road.at(end);
      for (let x = Math.floor(p.x) - reach; x <= p.x + reach; x++) {
        for (let z = Math.floor(p.z) - reach; z <= p.z + reach; z++) {
          const at = road.locate(x, z);
          if (!at || !road.isBridge(at.s) || Math.abs(at.d) > road.edge(at.s, at.d) + 0.8) continue;
          found.push([x, z, road.height(at.s, at.d) - sink]);
        }
      }
    }
  }
  return { x: Int32Array.from(found, (f) => f[0]), z: Int32Array.from(found, (f) => f[1]), y: Float32Array.from(found, (f) => f[2]) };
}

/**
 * Heights for the part of `tile` that covers one finest-level square, in the order Rapier wants:
 * column by column (x), north to south (z) within each. Tile data runs row by row with a one-sample border.
 */
function squareHeights(tile: TileData, cells: number, x0: number, z0: number, limits: DeckLimits): { cells: number; heights: Float32Array } {
  const n = cells / tile.spacing;
  const c0 = (x0 - tile.x0) / tile.spacing + 1;
  const r0 = (z0 - tile.z0) / tile.spacing + 1;
  const width = cells + 3;
  const heights = new Float32Array((n + 1) * (n + 1));
  for (let ix = 0, k = 0; ix <= n; ix++) {
    for (let iz = 0; iz <= n; iz++, k++) heights[k] = tile.heights[(r0 + iz) * width + c0 + ix]!;
  }
  for (let q = 0; q < limits.x.length; q++) {
    const ix = (limits.x[q]! - x0) / tile.spacing;
    const iz = (limits.z[q]! - z0) / tile.spacing;
    if (ix < 0 || iz < 0 || ix > n || iz > n || !Number.isInteger(ix) || !Number.isInteger(iz)) continue;
    const k = ix * (n + 1) + iz;
    heights[k] = Math.min(heights[k]!, limits.y[q]!);
  }
  return { cells: n, heights };
}

export function addTerrainSquare(physics: PhysicsWorld, tile: TileData, cells: number, x0: number, z0: number, limits: DeckLimits): RAPIER.RigidBody {
  const square = squareHeights(tile, cells, x0, z0, limits);
  const shape = RAPIER.ColliderDesc.heightfield(square.cells, square.cells, square.heights, { x: cells, y: 1, z: cells }, RAPIER.HeightFieldFlags.FIX_INTERNAL_EDGES);
  return addFixed(physics, x0 + cells / 2, 0, z0 + cells / 2, shape, COLLIDES.ground, PHYSICS.scenery.groundFriction);
}

/** Asphalt, shoulders, pullouts and the verge that drapes onto the ground, from the mesher that also draws them. */
export function addRoadPiece(physics: PhysicsWorld, road: RoadPath, s0: number, s1: number): RAPIER.RigidBody {
  const strip = buildRoadStrip(road, s0, s1, road.spacing);
  const shape = RAPIER.ColliderDesc.trimesh(strip.position, Uint32Array.from(strip.index), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES);
  return addFixed(physics, strip.origin.x, strip.origin.y, strip.origin.z, shape, COLLIDES.ground, PHYSICS.scenery.groundFriction);
}

export interface Rail {
  side: -1 | 1;
  s0: number; s1: number;
  height: number;
  /** Points at the foot of its face, in order of increasing s. */
  line: RailPoint[];
  /** Whether it ends in the open at its first and at its last point, where a car can run into it head-on. */
  open: [boolean, boolean];
}

/** The crash terminal at the free end of a guardrail sticks out this far past the last panel. */
const TERMINAL = 1.6;
/** Its solid part: width and length, and how far behind the face of the rail: whoever slides along presses into that by some centimetres, and must not catch on it in passing. Metres. */
const END_BLOCK = { width: 0.45, length: 1.2, behind: 0.06 };

/** Every guardrail and bridge railing on the route. Guardrails follow the very line they are drawn on. */
export function allRails(road: RoadPath, features: Pick<Features, 'guardrails' | 'bridges'>): Rail[] {
  const { guardrailHeight, bridgeRailGap, bridgeRailHeight } = PHYSICS.scenery;
  const rails = railSpans(features).map((span): Rail => {
    const line = railLine(road, span);
    if (span.ends[0] === 'terminal') line.unshift(carryOn(line[1]!, line[0]!, TERMINAL));
    if (span.ends[1] === 'terminal') line.push(carryOn(line.at(-2)!, line.at(-1)!, TERMINAL));
    const open: Rail['open'] = [span.ends[0] === 'terminal', span.ends[1] === 'terminal'];
    return { side: span.side === 'l' ? -1 : 1, s0: line[0]!.s, s1: line.at(-1)!.s, height: guardrailHeight, line, open };
  });
  // railings start a little before the deck and follow the narrowing shoulder, so there is no gap to hit
  const lead = 6;
  for (const b of features.bridges) {
    for (const side of [-1, 1] as const) {
      rails.push(parallelRail(road, side, Math.max(0, b.s0 - lead), Math.min(road.length, b.s1 + lead), bridgeRailGap, bridgeRailHeight));
    }
  }
  return rails;
}

/** A rail that keeps `gap` metres outside the edge of the gravel or deck. */
export function parallelRail(road: RoadPath, side: -1 | 1, s0: number, s1: number, gap: number, height: number): Rail {
  const steps = Math.max(1, Math.ceil((s1 - s0) / road.spacing));
  const line = Array.from({ length: steps + 1 }, (_, k) => {
    const s = s0 + ((s1 - s0) * k) / steps;
    const d = road.edge(s, side) + gap;
    return { ...road.offset(s, side * d), s, d };
  });
  return { side, s0, s1, height, line, open: [false, false] };
}

/** The point `far` metres beyond `b` on the line from `a`. */
function carryOn(a: RailPoint, b: RailPoint, far: number): RailPoint {
  const k = far / Math.hypot(b.x - a.x, b.z - a.z);
  const on = (u: number, v: number) => v + (v - u) * k;
  return { x: on(a.x, b.x), y: b.y, z: on(a.z, b.z), s: on(a.s, b.s), d: on(a.d, b.d) };
}

/** Distance from the centreline to the face of a rail. */
export function railDistance(rail: Rail, s: number): number {
  const { line } = rail;
  let k = 0;
  while (k < line.length - 2 && line[k + 1]!.s < s) k++;
  const [a, b] = [line[k]!, line[k + 1]!];
  return lerp(a.d, b.d, clamp((s - a.s) / (b.s - a.s), 0, 1));
}

/**
 * The strip along the upper edge of a rail: how far behind the face it begins and ends, metres. It ends at the height of the rail and rises as much as it is wide. Whoever
 * stands upright against the face does not reach it: it would lift him.
 */
const EDGE = { from: 0.07, to: 0.12 };

/**
 * Rows of points along a rail, and triangles between them. Of each row one says how high it runs above the foot of the face, and how far behind it, metres. If they are given
 * from the bottom to the top, the triangles are solid from the side of the road.
 */
function alongRail({ line, side }: Rail, x0: number, z0: number, rows: readonly { up: number; behind: number }[]): RAPIER.ColliderDesc {
  const n = rows.length;
  const position = new Float32Array(line.length * n * 3);
  const index: number[] = [];
  line.forEach((p, k) => {
    const [before, after] = [line[Math.max(0, k - 1)]!, line[Math.min(line.length - 1, k + 1)]!];
    const far = Math.hypot(after.x - before.x, after.z - before.z);
    rows.forEach(({ up, behind }, r) => {
      const a = k * n + r;
      const away = (side * behind) / far;
      position.set([p.x - x0 - (after.z - before.z) * away, p.y + up, p.z - z0 + (after.x - before.x) * away], a * 3);
      if (k === line.length - 1 || r === n - 1) return;
      const b = a + n;
      // the order of the corners decides which side is solid
      index.push(...(side < 0 ? [a, b, a + 1, a + 1, b, b + 1] : [a, a + 1, b, a + 1, b + 1, b]));
    });
  });
  return RAPIER.ColliderDesc.trimesh(position, Uint32Array.from(index), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
}

/**
 * A rail is a thin upright ribbon that is only solid from the road side. A car slides along it without
 * catching on posts or joints, and one that got behind it can still drive back.
 *
 * A ribbon only pushes to its side. That does not hold a tall vehicle of the traffic that leans over it by more than 45 degrees. So there is a narrow strip along the upper
 * edge that faces upward and to the road and carries it. The player's vehicles do not feel that one.
 */
export function addRail(physics: PhysicsWorld, rail: Rail): RAPIER.RigidBody {
  const below = 0.4;
  const { line, side, height } = rail;
  const middle = line[line.length >> 1]!;
  const x0 = Math.round(middle.x);
  const z0 = Math.round(middle.z);
  const { guardrailFriction } = PHYSICS.scenery;
  const body = addFixed(physics, x0, 0, z0, alongRail(rail, x0, z0, [{ up: -below, behind: 0 }, { up: height, behind: 0 }]), COLLIDES.barrier, guardrailFriction);
  const edge = alongRail(rail, x0, z0, [{ up: height - (EDGE.to - EDGE.from), behind: EDGE.from }, { up: height, behind: EDGE.to }]);
  physics.world.createCollider(edge.setDensity(0).setFriction(guardrailFriction).setCollisionGroups(COLLIDES.railEdge), body);
  // a ribbon has no thickness: a car that meets its open end head-on would drive along inside it
  const ends: [RailPoint, RailPoint, 1 | -1][] = [[line[0]!, line[1]!, 1], [line.at(-1)!, line.at(-2)!, -1]];
  ends.forEach(([end, next, way], k) => {
    if (!rail.open[k]) return;
    const { width, length, behind } = END_BLOCK;
    const far = Math.hypot(next.x - end.x, next.z - end.z);
    const [tx, tz] = [(next.x - end.x) / far, (next.z - end.z) / far]; // along the rail, away from its open end
    const aside = side * way * (width / 2 + behind); // to the side that is turned away from the road
    const turn = Math.atan2(tx, tz);
    physics.world.createCollider(RAPIER.ColliderDesc.cuboid(width / 2, (height + below) / 2, length / 2)
      .setTranslation(end.x + (tx * length) / 2 - tz * aside - x0, end.y + (height - below) / 2, end.z + (tz * length) / 2 + tx * aside - z0)
      .setRotation({ x: 0, y: Math.sin(turn / 2), z: 0, w: Math.cos(turn / 2) }).setDensity(0)
      .setFriction(guardrailFriction).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min).setCollisionGroups(COLLIDES.barrier), body);
  });
  return body;
}

export function addBuilding(physics: PhysicsWorld, b: Omit<BuildingInfo, 'kind'>): RAPIER.RigidBody {
  const top = b.y + b.h;
  const shape = RAPIER.ColliderDesc.cuboid(b.w / 2, (top - b.foot) / 2, b.l / 2).setRotation({ x: 0, y: Math.sin(b.yaw / 2), z: 0, w: Math.cos(b.yaw / 2) }).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
  return addFixed(physics, b.x, (b.foot + top) / 2, b.z, shape, COLLIDES.barrier, PHYSICS.scenery.guardrailFriction);
}

/** The row of concrete barriers across each end of the road. */
export function addClosure(physics: PhysicsWorld, road: RoadPath, s: number): RAPIER.RigidBody {
  const [left, right] = [-road.edge(s, -1), road.edge(s, 1)];
  const p = road.offset(s, (left + right) / 2);
  const turn = Math.PI - road.at(s).heading;
  const { width, height, thickness } = PHYSICS.scenery.closure;
  const shape = RAPIER.ColliderDesc.cuboid(width / 2, height / 2, thickness / 2).setRotation({ x: 0, y: Math.sin(turn / 2), z: 0, w: Math.cos(turn / 2) }).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
  return addFixed(physics, p.x, p.y + height / 2, p.z, shape, COLLIDES.barrier, PHYSICS.scenery.guardrailFriction);
}
