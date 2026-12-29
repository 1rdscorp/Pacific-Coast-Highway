/**
 * The traffic around the player: who is there, and who comes and goes. In every physics tick it moves everybody on, and once per frame it says where they are.
 *
 * Along the road a vehicle is known by `s`, metres along the route, `d`, metres to the right of the centreline as seen along the route, and `way`, +1 with the route and -1 against it.
 * Its driver thinks of the road as Lane.ts tells it.
 */
import type { Quaternion, Vector3 } from 'three';
import { TRAFFIC, type TrafficLevel } from '../config/traffic';
import type { TrafficModelId } from '../config/trafficModels';
import type { Ground, Place } from '../map/Ground';
import type { RoadPath } from '../map/RoadPath';
import type { Obstacle } from '../physics/obstacle';
import { Chance } from './Chance';
import { Courtesy } from './Courtesy';
import type { Driven } from './Driven';
import { Driver } from './Driver';
import { revs } from './engine';
import { decide } from './decide';
import { Highway, WAYS } from './Highway';
import { headlights, noticed, signals } from './lamps';
import { lean, move } from './move';
import { Population } from './Population';
import { Pullouts } from './Pullouts';
import { room } from './room';
import type { Setting } from './Setting';
import { SideRoads } from './SideRoads';
import { Sight } from './Sight';
import { standing } from './standing';
import type { Surroundings } from './Surroundings';
import { goOn } from './tasks/goOn';
import { think } from './think';
import type { Ahead, Plan, Room } from './types';
import { unseen } from './unseen';

export type { Driven } from './Driven';
export type { Surroundings } from './Surroundings';

/** Those who cannot be seen move on only so often, seconds. */
const LAZY = 0.032;

export class Traffic {
  /** Everybody who can be seen, trailers too. */
  readonly vehicles: Driven[];
  /** Whatever stands or moves on the road without being driven by this class: the player's vehicle with its trailer, and wrecks. The game fills it once per frame. */
  readonly things: Obstacle[] = [];
  level: TrafficLevel = 'normal';
  private readonly highway: Highway;
  private readonly people: Population;
  private readonly setting: Setting;

  /** Without the `ground` there are no side roads, and drivers believe that nothing hides the road from them. */
  constructor(private readonly road: RoadPath, seed = 1, ground: Ground | null = null) {
    const highway = (this.highway = new Highway(road));
    const sideRoads = new SideRoads(highway, ground);
    const around = { hour: 12, sight: Infinity, wet: 0, dark: false, murky: false, lamps: false, fresh: false, player: { s: 0, d: 0, way: 1 as const, speed: 0, dazzles: false, signal: 'off' as const }, eye: { x: 0, y: 0, z: 0 } };
    this.setting = { road: highway, pullouts: new Pullouts(highway, sideRoads), sideRoads, ground, sight: new Sight(ground), chance: new Chance(seed), courtesy: new Courtesy(), around, middle: 0 };
    this.people = new Population(this.setting);
    this.vehicles = this.people.shown.vehicles;
  }

  /** The player has been put down somewhere else: everybody goes, and others are there already. */
  begin(s: number, way: 1 | -1): void {
    const { setting } = this;
    const { around } = setting;
    this.things.length = 0;
    setting.around = { ...around, player: { ...around.player, s, way }, eye: this.road.at(s) }; // the camera is on its way there
    this.people.begin(this.level);
    this.present(1);
  }

  /** From now on only such vehicles come for which this is true: nobody can meet one that cannot be drawn. */
  only(shows: (model: TrafficModelId) => boolean): void {
    this.people.only(shows);
  }

  /** Sends one more vehicle onto the road, in the middle of its lane and as fast as it likes to go there. For tests and scripts. */
  place(model: TrafficModelId, s: number, way: 1 | -1): Driver {
    return this.people.send(model, s, way);
  }

  /** Once per frame, before the ticks. */
  look(dt: number, around: Surroundings): void {
    this.setting.around = around;
    this.setting.courtesy.look(dt, around.player);
    this.highway.see(dt, this.things);
    this.people.update(dt, this.level);
    if (around.fresh) for (const way of WAYS) for (const c of this.highway.on(way)) noticed(c, around);
    for (const v of this.vehicles) if (v instanceof Driver && v.held === 'driver') signals(v, dt);
  }

  /** One tick of the physics: everybody drives on. */
  tick(dt: number): void {
    const { highway, setting } = this;
    const { around, chance } = setting;
    for (const way of WAYS) {
      const list = highway.on(way);
      for (let k = 0; k < list.length; k++) {
        const c = list[k]!;
        if ((c.thinks -= dt) > 0) continue;
        c.thinks += TRAFFIC.think;
        think(c, k, highway, around, chance, TRAFFIC.think);
        decide(c, k, setting);
        headlights(c, highway, around, TRAFFIC.think);
        c.memory.add(c);
      }
    }
    for (const way of WAYS) {
      for (const c of highway.on(way)) {
        if (c.shown) {
          move(c, dt);
          lean(c, dt);
          revs(c, dt);
        } else if ((c.waited += dt) > LAZY) { // nobody sees whether that is smooth
          move(c, c.waited);
          c.waited = 0;
        }
      }
    }
    highway.sort();
  }

  /** Where a vehicle is at the end of the last tick, on the road: the origin of its model, MAP coordinates. */
  aim(v: Driven, at: Vector3, turn: Quaternion): void {
    this.put(v, 1, at, turn);
  }

  /** After the ticks of a frame: fills in where everybody is, `alpha` (0 to 1) of the way between the last two ticks. */
  present(alpha: number): void {
    for (const v of this.vehicles) {
      if (v.held !== 'driver') continue;
      this.put(v, alpha, v.position, v.quaternion);
      const { pulledBy } = v;
      if (pulledBy) {
        v.speed = pulledBy.speed;
        v.spin = (pulledBy.spin * pulledBy.radius) / v.radius;
        v.brake = pulledBy.brake;
        v.signal = pulledBy.signal;
        v.flash = pulledBy.flash;
        v.lights = pulledBy.lights;
      }
      v.velocity.set(0, 0, v.speed).applyQuaternion(v.quaternion);
    }
  }

  private put(v: Driven, alpha: number, at: Vector3, turn: Quaternion): void {
    if (v instanceof Driver) v.rig.pose(alpha, at, turn);
    else (v.pulledBy as Driver).rig.poseTrailer(alpha, at, turn);
  }

  /**
   * The nearest that is in the way of somebody whose front bumper is at `s`, for auto-drive. What begins behind that place, like the vehicle that asks, does not count, nor does
   * somebody who crosses its lane and is gone before it gets there at this `speed`, m/s. The answer is good until the next question.
   */
  ahead(s: number, d: number, way: 1 | -1, reach: number, speed?: number): Ahead | null {
    return this.highway.nearest(s, d, way, reach, speed);
  }

  /** Whether auto-drive can steer the player's vehicle into its lane like this now. `room.ts` says what the last two mean. */
  room(plan: Plan, way: 1 | -1, crosses: boolean, bold: number): Room {
    return room(this.highway, plan, way, crosses, bold);
  }

  /** It has been hit: from here on its driver does not move it any more, nor its trailer. It has to be among `things` until `resume`. */
  lose(v: Driven): void {
    const driver = (v.pulledBy ?? v) as Driver;
    if (driver.held === 'physics') return;
    driver.held = 'physics';
    driver.twist = 0;
    if (driver.trailer) driver.trailer.held = 'physics';
    this.setting.pullouts.leave(driver);
    this.setting.sideRoads.leave(driver);
    this.highway.remove(driver);
  }

  /**
   * Its driver has it under control again, here on the road and at this speed; a trailer stands straight behind it. `bumped`: it was more than a brush, so he wants to stop somewhere soon. Gives false if it
   * cannot go on from there, because it is not in its lane or beside it, or because somebody else is there.
   */
  resume(v: Driven, s: number, d: number, speed: number, bumped: boolean): boolean {
    const driver = (v.pulledBy ?? v) as Driver;
    if (!goOn(driver, s, d, speed, bumped, this.setting)) return false;
    driver.held = 'driver';
    if (driver.trailer) driver.trailer.held = 'driver';
    return true;
  }

  /** Whether something at this place, MAP coordinates, can go without the player seeing that. */
  unseen(at: Place): boolean {
    return unseen(at, this.setting.around, this.setting.ground);
  }

  /** Nobody stops in the pullout at this place: the player wants to. It has to be told before `begin`. With null that is over. */
  keepFree(at: { s: number; d: number } | null): void {
    this.setting.pullouts.keepFree(at);
  }

  /** The queue that stands in this lane ahead of a place along the route goes at once. Gives how far it has reached, metres. */
  clearQueue(s: number, way: 1 | -1): number {
    const metres = standing(this.highway, s, way, queue);
    for (const driver of queue) this.people.remove(driver);
    return metres;
  }

  /** It goes at once, with its trailer or with whoever pulls it. */
  remove(v: Driven): void {
    this.people.remove((v.pulledBy ?? v) as Driver);
  }
}

const queue: Driver[] = [];
