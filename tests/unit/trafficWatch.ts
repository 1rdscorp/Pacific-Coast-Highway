/** Traffic on the real road, with a test that watches all of it: whoever touches somebody else, leaves the road, or comes and goes where that can be seen is written down. */
import { LEVELS, TRAFFIC, type TrafficLevel } from '../../src/config/traffic';
import { Ground } from '../../src/map/Ground';
import type { MapSection } from '../../src/map/MapSection';
import type { RoadPath } from '../../src/map/RoadPath';
import type { Obstacle } from '../../src/physics/obstacle';
import { LONG, type Driver } from '../../src/traffic/Driver';
import { Traffic, type Driven, type Surroundings } from '../../src/traffic/Traffic';
import { features, loadByways, finestTerrain } from './helpers';
import { between, boxAt, boxOf, reaches, type Box } from './onTheGround';
import { DT, noon } from './platoon';

/** The player's vehicle, as far as traffic is concerned: a box that a test moves along the road. */
export interface Player { s: number; d: number; way: 1 | -1; speed: number; length: number; width: number }

const FRAME = 1 / 60;

/** The land beside the road. With it traffic uses side roads, and hills hide it. */
export async function landBeside(road: RoadPath): Promise<Ground> {
  const land = await finestTerrain();
  const { cells } = land.manifest.terrain;
  const finestTile = (x: number, z: number) => {
    const tile = land.tile(0, Math.floor(x / cells), Math.floor(z / cells));
    return tile && Object.assign(tile, { size: cells });
  };
  return new Ground({ manifest: land.manifest, road, byways: await loadByways(), features: features(), creeks: [], finestTile } as unknown as MapSection);
}

/** Something that stands on the road for good, such as a wreck: from where to where along the route and across it. */
export const wreck = (from: number, to: number, left: number, right: number): Obstacle => ({ from, to, left, right, along: 0, across: 0 });

/** With this everybody is shown who is on the road, and not only those near the camera. */
export function showAll(): void {
  TRAFFIC.reach.seen = TRAFFIC.reach.atNight = 1e5;
  for (const level of Object.values(LEVELS)) level.most = 1e5;
}

export class Watch {
  readonly traffic: Traffic;
  readonly around: Surroundings;
  readonly player: Player;
  /** What went wrong, each thing once. */
  readonly contacts = new Map<string, string>();
  readonly astray = new Map<number, string>();
  /** The hardest braking of all, m/s^2. */
  hardest = 0;
  time = 0;
  /** What stands on the road besides the player. */
  readonly wrecks: Obstacle[] = [];
  private checks = 0;
  private readonly boxes: Box[] = [];
  private readonly block: Obstacle = { from: 0, to: 0, left: 0, right: 0, along: 0, across: 0, own: true };

  /** `player` null: nobody but the traffic is on the road, and the camera stands at `s`. */
  constructor(private readonly road: RoadPath, level: TrafficLevel, s: number, { seed = 1, changes = {}, ground = null as Ground | null, player = null as Partial<Player> | null } = {}) {
    this.traffic = new Traffic(road, seed, ground);
    this.traffic.level = level;
    this.around = noon(changes);
    this.player = { s, d: 1.8, way: 1, speed: 0, length: 4.9, width: 1.86, ...player };
    this.there = !!player;
    this.see(0);
    this.traffic.look(0, this.around);
    this.traffic.begin(s, this.player.way);
  }

  private readonly there: boolean;

  /** Everybody with somebody at the wheel. */
  get drivers(): Driver[] {
    return this.traffic.vehicles.filter((v) => !v.pulledBy) as Driver[];
  }

  private see(across: number): void {
    const { player: { s, d, way, speed, length, width }, around, block, traffic, road } = this;
    const p = road.at(s);
    Object.assign(around.player, { s, d, way, speed });
    Object.assign(around.eye, { x: p.x, y: p.y + 2, z: p.z });
    traffic.things.length = 0;
    traffic.things.push(...this.wrecks);
    if (!this.there) return;
    Object.assign(block, { from: s - length / 2, to: s + length / 2, left: d - width / 2, right: d + width / 2, along: speed * way, across });
    traffic.things.push(block);
  }

  /** One frame of the game. `lead` moves the player: it changes speed and place across the road, the rest happens by itself. */
  frame(lead?: (player: Player, watch: Watch) => void): void {
    const { player, traffic } = this;
    const { d } = player;
    lead?.(player, this);
    player.s += player.way * player.speed * FRAME;
    this.see((player.d - d) / FRAME);
    traffic.look(FRAME, this.around);
    traffic.tick(DT);
    traffic.tick(DT);
    traffic.present(1);
    this.time += FRAME;
  }

  run(seconds: number, lead?: (player: Player, watch: Watch) => void, checks = 6): void {
    const until = this.time + seconds;
    for (let k = 0; this.time < until - 1e-6; k++) {
      this.frame(lead);
      if (k % checks === 0) this.check();
    }
  }

  private check(): void {
    this.checks++;
    const { traffic: { vehicles }, boxes, road, player, time } = this;
    const told = (v: Driven): string => `${v.model} ${((v.pulledBy ?? v) as Driver).task} at ${Math.round(v.s)} m, ${v.speed.toFixed(1)} m/s`;
    vehicles.forEach((v, k) => { boxes[k] = boxOf(v); });
    const mine = this.there ? boxAt(road, player.s, player.d, player.length, player.width) : null;
    for (let k = 0; k < vehicles.length; k++) {
      const v = vehicles[k]!;
      const driver = (v.pulledBy ?? v) as Driver;
      this.hardest = Math.max(this.hardest, -driver.accel);
      if (!Number.isFinite(v.position.x + v.position.y + v.position.z + v.quaternion.x + v.roll + v.pitch + v.steer + v.rpm + v.load)) this.astray.set(v.id, `${told(v)}: not a number`);
      if (mine && between(mine, boxes[k]!) < 0) this.contacts.set(`player ${v.id}`, `${time.toFixed(1)} s: the player and ${told(v)}`);
      for (let j = 0; j < k; j++) {
        const other = vehicles[j]!;
        if (Math.abs(boxes[j]!.x - boxes[k]!.x) + Math.abs(boxes[j]!.z - boxes[k]!.z) > 40 || other.pulledBy === v || v.pulledBy === other) continue;
        if (between(boxes[j]!, boxes[k]!) < 0) this.contacts.set(`${other.id} ${v.id}`, `${time.toFixed(1)} s: ${told(other)} and ${told(v)}`);
      }
      if (driver.track || this.checks % 5 !== k % 5) continue; // on a side road, or his turn comes later: looking for four corners on the road takes long
      const { out, over } = reaches(road, boxes[k]!, v.way);
      // the nose of a bus swings out in front of its wheels
      if (out > (driver.long > LONG ? 0.12 : 0.05)) this.astray.set(v.id, `${time.toFixed(1)} s: ${told(v)} is ${out.toFixed(2)} m beside the road`);
      // the tail of something long may come over the line in a tight bend
      if (driver.task !== 'round' && over > (driver.sweep > 10 ? 0.7 : 0.02)) this.astray.set(v.id, `${time.toFixed(1)} s: ${told(v)} is ${over.toFixed(2)} m over the centreline`);
    }
  }
}
