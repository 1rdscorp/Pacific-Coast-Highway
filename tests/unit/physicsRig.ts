/**
 * Runs the real physics, car, colliders and auto-drive on the real map in Node, without a browser.
 * `Rig.frame()` makes the same calls in the same order as Game.simulate().
 */
import { resolve } from 'node:path';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Conditions } from '../../src/conditions/Conditions';
import { WetRoad } from '../../src/conditions/Wetness';
import { PHYSICS } from '../../src/config/physics';
import { Emitter } from '../../src/core/events';
import { FloatingOrigin } from '../../src/core/origin';
import { Outdoors } from '../../src/game/Outdoors';
import type { DriveInput } from '../../src/input/Input';
import { decodeHeights, decodeMaterials, openPack } from '../../src/map/decode';
import { Ground } from '../../src/map/Ground';
import { tileKey, type MapSection, type TileData } from '../../src/map/MapSection';
import type { RoadPath } from '../../src/map/RoadPath';
import { Creek } from '../../src/map/trail/Creeks';
import { layNets } from '../../src/map/trail/layNets';
import type { PackInfo, TileRef } from '../../src/map/types';
import { COLLIDES, PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { RockColliders } from '../../src/physics/RockColliders';
import { StaticColliders } from '../../src/physics/StaticColliders';
import { Autopilot } from '../../src/vehicles/Autopilot';
import { createSedan } from '../../src/vehicles/Sedan';
import type { Vehicle } from '../../src/vehicles/Vehicle';
import type { WorldContext } from '../../src/world/context';
import { rockShape } from '../../src/world/rocks/rockShape';
import { SHAPES, type Rock } from '../../src/world/rocks/scatter';
import { trailRocks } from '../../src/world/trails/trailRocks';
import type { Byway } from '../../src/map/Byway';
import { features, loadByways, loadRoad, manifest, readBuffer, SECTION_DIR, trailShapes } from './helpers';

export const LANE = PHYSICS.autopilot.laneCenter;
export const MPH = 0.44704;
/** Setting up reads the whole map: about a second, but far more on a busy machine. */
export const SETUP_MS = 180000;
/** For tests that drive for a long time. They need 5 to 70 seconds on an idle machine. */
export const LONG_MS = 600000;
/** They are made solid a few at a time: after so many updates all of them are. */
const ROCKS_IN = 30;
/** Prints a result even when the test passes. */
export const report = (text: string): void => { process.stdout.write(`\n${text}\n`); };
export const idle = (): DriveInput => ({ throttle: 0, brake: 0, steer: 0, handbrake: false });

async function readTiles(info: PackInfo, cells: number): Promise<TileData[]> {
  const pack = openPack(readBuffer(resolve(SECTION_DIR, info.file)));
  return Promise.all(pack.tiles.map(async (t) => {
    const [heights, planes] = await Promise.all([decodeHeights(pack, t, cells), decodeMaterials(pack, t, cells)]);
    const count = (cells + 1) ** 2;
    const ground = new Uint8Array(count * 4);
    for (let k = 0; k < count; k++) for (let m = 0; m < 4; m++) ground[k * 4 + m] = planes[m * count + k]! * 17;
    const size = cells << t.l;
    return {
      key: tileKey(t.l, t.i, t.j), level: t.l, i: t.i, j: t.j, x0: t.i * size, z0: t.j * size, size, spacing: 1 << t.l,
      min: 0, max: 0, heights, attributes: { ground } as unknown as TileData['attributes'], photo: null,
    };
  }));
}

/** Corners of the solid shape of each rock model. */
export const rockOutlines = (): Promise<Float32Array[]> => Promise.all(Array.from({ length: SHAPES }, async (_, k) => {
  const { scene } = await new GLTFLoader().parseAsync(readBuffer(resolve(__dirname, `../../public/models/rocks/rock-${k + 1}.glb`)), '');
  return Float32Array.from(rockShape(scene, 2).attributes.position!.array);
}));

/** Stands in for MapSection: the same questions and events, with packs read from disk. */
export class TestSection {
  readonly events = new Emitter<{ add: TileData; remove: TileData }>();
  readonly manifest = manifest();
  readonly features = features();
  readonly trails = trailShapes();
  readonly creeks = (this.features.creeks ?? []).map((info) => new Creek(info));
  readonly refs = new Map<string, TileRef>();
  readonly loaded = new Set<PackInfo>();
  private readonly tiles = new Map<string, TileData>();
  private readonly contents = new Map<PackInfo, TileData[]>();

  /** The rocks that wheels climb over on the trails. */
  private stones: Rock[] | null = null;

  private constructor(readonly road: RoadPath, readonly byways: readonly Byway[], private readonly outlines: readonly Float32Array[]) {
    for (const p of this.manifest.terrain.packs) for (const t of p.tiles) this.refs.set(tileKey(t[0], t[1], t[2]), t);
    layNets(this);
  }

  /** Reads every pack into memory. `load()` and `stream()` then decide which ones the game can see. */
  static async read(): Promise<TestSection> {
    const s = new TestSection(await loadRoad(), await loadByways(), await rockOutlines());
    for (const p of s.manifest.terrain.packs) s.contents.set(p, await readTiles(p, s.manifest.terrain.cells));
    return s;
  }

  /** The same rocks on trails that lie there in the game, for RockColliders.ts. The loose ones beside the roads are missing. */
  *near(x: number, z: number, reach: number): Iterable<Rock> {
    this.stones ??= this.byways.flatMap(({ id, net }) => (net ? this.trails[id]!.obstacles.flatMap((o) => trailRocks(net, o, this.corners, 0)).filter(({ climb }) => climb) : []));
    for (const r of this.stones) if (Math.hypot(r.x - x, r.z - z) < reach) yield r;
  }
  readonly corners = (shape: number): Float32Array => this.outlines[shape]!;

  load(...packs: PackInfo[]): this {
    for (const p of packs) {
      if (this.loaded.has(p)) continue;
      this.loaded.add(p);
      for (const t of this.contents.get(p)!) {
        this.tiles.set(t.key, t);
        this.events.emit('add', t);
      }
    }
    return this;
  }

  loadAll(): this {
    return this.load(...this.manifest.terrain.packs);
  }

  drop(p: PackInfo): void {
    this.loaded.delete(p);
    for (const t of this.contents.get(p)!) {
      this.tiles.delete(t.key);
      this.events.emit('remove', t);
    }
  }

  /** Loads and drops packs around a position like the game does on Low, but at once. */
  stream(x: number, z: number, radius = { near: 1500, mid: 5000 }): void {
    for (const p of this.manifest.terrain.packs) {
      const [x0, z0, size] = p.cell ?? [x, z, 0];
      const d = p.cell ? Math.hypot(Math.max(x0 - x, 0, x - x0 - size), Math.max(z0 - z, 0, z - z0 - size)) : 0;
      const reach = p.ring === 'base' ? Infinity : radius[p.ring];
      if (d < reach) this.load(p);
      else if (d > reach + 900 && this.loaded.has(p)) this.drop(p);
    }
  }

  tile(l: number, i: number, j: number): TileData | undefined {
    return this.tiles.get(tileKey(l, i, j));
  }

  finestTile(x: number, z: number): TileData | undefined {
    const { cells, levels } = this.manifest.terrain;
    for (let l = 0; l < levels; l++) {
      const t = this.tile(l, Math.floor(x / (cells << l)), Math.floor(z / (cells << l)));
      if (t) return t;
    }
    return undefined;
  }
}

function placeholderModel(): THREE.Group {
  const g = new THREE.Group();
  for (const name of ['body', 'wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr']) {
    const o = new THREE.Object3D();
    o.name = name;
    g.add(o);
  }
  return g;
}

export class Rig {
  colliders!: StaticColliders;
  rocks!: RockColliders;
  car!: Vehicle;
  autopilot!: Autopilot;
  /** Called after every physics tick. */
  onTick: (() => void) | null = null;
  private spare = 0;
  /** Nobody is ahead whom the high beams would dazzle, so they come on by themselves at night. */
  alone = true;
  private readonly outdoors = new Outdoors();

  private constructor(readonly section: TestSection, readonly origin: FloatingOrigin, readonly physics: PhysicsWorld, readonly ctx: WorldContext) {}

  /** Without `conditions` the road is dry and the day is clear. */
  static async create(
    section: TestSection, make: (physics: PhysicsWorld, ctx: WorldContext) => Promise<Vehicle> | Vehicle = createSedan, conditions?: Conditions,
  ): Promise<Rig> {
    const origin = new FloatingOrigin();
    const physics = await PhysicsWorld.create(origin);
    const map = section as unknown as MapSection;
    const ctx = {
      scene: new THREE.Scene(), origin, section: map, ground: new Ground(map), models: { get: async () => placeholderModel(), complain: () => {} },
      ...(conditions ? { conditions, wetness: new WetRoad(conditions, section.road) } : {}),
    } as unknown as WorldContext;
    const rig = new Rig(section, origin, physics, ctx);
    rig.colliders = new StaticColliders(physics, ctx);
    rig.rocks = new RockColliders(physics, section);
    rig.car = await make(physics, ctx);
    rig.autopilot = new Autopilot(section.road, rig.car.handling, section.features.guardrails);
    return rig;
  }

  /** How far the picture is between the last two physics ticks, 0..1. */
  get alpha(): number { return this.spare / this.physics.dt; }
  get road(): RoadPath { return this.section.road; }
  get x(): number { return this.origin.toMapX(this.car.object.position.x); }
  get y(): number { return this.car.object.position.y; }
  get z(): number { return this.origin.toMapZ(this.car.object.position.z); }

  get heading(): number {
    const f = new THREE.Vector3(0, 0, 1).applyQuaternion(this.car.object.quaternion);
    return Math.atan2(f.x, -f.z);
  }

  /** The Rapier body of the car or tractor, for measurements the game itself has no use for. */
  get body(): RAPIER.RigidBody { return this.car.bodies[0]!.rigid; }

  /** Height of the solid ground under a map position, looking down from `from`, or null if there is none. */
  solidHeight(x: number, z: number, from: number): number | null {
    const ray = new RAPIER.Ray({ x: this.physics.toLocalX(x), y: from, z: this.physics.toLocalZ(z) }, { x: 0, y: -1, z: 0 });
    const hit = this.physics.world.castRay(ray, 1000, true, undefined, COLLIDES.wheels);
    return hit ? from - hit.timeOfImpact : null;
  }

  /** Teleports, like Game.goTo(): the car is held until everything around it is solid. */
  put(s: number, d: number, turn = 0, speed = 0): this {
    const p = this.road.offset(s, d);
    const way = Math.sign(Math.cos(turn));
    return this.putAt(p.x, p.y, p.z, this.road.at(s).heading + turn, speed, (m) => this.road.offset(Math.min(Math.max(s - way * m, 0), this.road.length), d));
  }

  putAt(x: number, y: number, z: number, heading: number, speed = 0, behind?: (metres: number) => { x: number; y: number; z: number }): this {
    this.origin.focus(x, z);
    this.car.place(x, y, z, heading, speed, behind);
    for (let k = 0; k < ROCKS_IN; k++) this.rocks.update(x, z);
    for (let k = 0; k < 2000; k++) {
      const solid = this.colliders.update(x, z);
      this.physics.step();
      this.car.place(x, y, z, heading, speed, behind);
      if (solid) {
        this.spare = 0;
        this.car.afterStep();
        this.car.present(1, 0);
        return this;
      }
    }
    throw new Error('The ground never became solid');
  }

  frame(dt: number, input: DriveInput): void {
    const { physics, car } = this;
    this.colliders.update(this.x, this.z);
    this.rocks.update(this.x, this.z);
    this.spare = Math.min(this.spare + dt, PHYSICS.world.maxFrameSeconds);
    while (this.spare >= physics.dt) {
      this.spare -= physics.dt;
      car.tick(physics.dt, input);
      physics.step();
      car.afterStep();
      this.onTick?.();
    }
    car.present(this.alpha, dt);
    if (this.origin.focus(this.x, this.z)) car.present(this.alpha, 0);
  }

  /** One frame of auto-drive. */
  autodrive(dt: number, input: DriveInput): void {
    this.plan(dt, input);
    this.frame(dt, input);
  }

  /** What auto-drive wants in this frame. */
  plan(dt: number, input: DriveInput): void {
    const { car, ctx: { conditions } } = this;
    if (conditions) {
      conditions.update(dt);
      this.outdoors.update(dt, conditions, car, this.alone);
      this.autopilot.look(dt, conditions, this.y, car.speed, car.outside.headlights);
    }
    this.autopilot.drive(this.x, this.z, this.heading, this.car.speed, input);
  }

  run(seconds: number, input: DriveInput, dt = 1 / 60): void {
    for (let t = 0; t < seconds; t += dt) this.frame(dt, input);
  }
}
