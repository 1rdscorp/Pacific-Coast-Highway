/** Those of the traffic who can be seen, trailers too: the nearest ones, from so far away on that a car is no more than a dot when it appears. */
import { LEVELS, TRAFFIC, type TrafficLevel } from '../config/traffic';
import { clamp } from '../core/math';
import type { RoadPoint } from '../map/RoadPath';
import type { Driven } from './Driven';
import { Driver } from './Driver';
import { run } from './engine';
import { WAYS, type Highway } from './Highway';
import type { Surroundings } from './Surroundings';
import { MOST_VEHICLES } from './types';

const { reach } = TRAFFIC;
/** Somebody comes and goes within this time, seconds. */
const FADES = 1.5;
/** They go only when they are so much further away than those who come. */
const STAYS = 1.08;
/** By night, when lamps are seen from afar, nobody appears later than at this share of the usual distance. */
const LATE = 0.9;

export class Shown {
  readonly vehicles: Driven[] = [];
  private readonly near: Driver[] = [];

  constructor(private readonly road: Highway) {}

  clear(): void {
    this.vehicles.length = 0;
  }

  /**
   * Who is near enough by now, and who is not any more. Gives those for whom there is no room in the picture, though they are close: nobody has seen them so far, and they have to go. `atOnce`: the camera has
   * jumped to another place, where everybody is there already.
   */
  update({ eye, dark }: Surroundings, level: TrafficLevel, atOnce: boolean, out: Driver[]): Driver[] {
    const { vehicles, road, near } = this;
    const far = Math.max(dark ? reach.atNight : reach.seen, reach.open); // whoever is nearer than that must not drive around unseen
    const open = dark ? far * LATE : reach.open;
    out.length = near.length = 0;
    for (const way of WAYS) {
      for (const driver of road.on(way)) {
        const { track, x } = driver;
        const p = driver.lane.road.at(driver.lane.s(track ? track.at : x), here);
        if (track?.has(x)) track.point(x, p);
        driver.away = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z);
        if (driver.shown) driver.leaves = driver.away > far * STAYS;
        else if (driver.away < far) near.push(driver);
      }
    }
    if (atOnce) for (let k = vehicles.length - 1; k >= 0; k--) {
      const it = vehicles[k];
      if (it instanceof Driver && it.leaves) this.hide(it);
    }
    const most = Math.min(LEVELS[level].most, MOST_VEHICLES);
    near.sort(nearest);
    for (const driver of near) {
      if (vehicles.length + (driver.trailer ? 2 : 1) <= most) this.add(driver, atOnce);
      else if (driver.away < open) out.push(driver);
    }
    return out;
  }

  /** Once per frame: they come and go softly. */
  fade(dt: number): void {
    const { vehicles } = this;
    for (let k = vehicles.length - 1; k >= 0; k--) {
      const it = vehicles[k];
      if (!(it instanceof Driver)) continue;
      it.presence = clamp(it.presence + (it.leaves ? -dt : dt) / FADES, 0, 1);
      if (it.trailer) it.trailer.presence = it.presence;
      if (it.leaves && it.presence === 0) this.hide(it);
    }
  }

  /** From here on it can be seen: softly, or `atOnce`. */
  add(driver: Driver, atOnce: boolean): void {
    driver.shown = true;
    driver.leaves = false;
    driver.presence = atOnce ? 1 : 0;
    driver.rig.settle();
    run(driver);
    this.vehicles.push(driver);
    if (!driver.trailer) return;
    driver.trailer.presence = driver.presence;
    this.vehicles.push(driver.trailer);
  }

  hide(driver: Driver): void {
    if (!driver.shown) return;
    driver.shown = false;
    this.drop(driver);
    if (driver.trailer) this.drop(driver.trailer);
  }

  private drop(it: Driven): void {
    const k = this.vehicles.indexOf(it);
    if (k >= 0) this.vehicles.splice(k, 1);
  }
}

const nearest = (a: Driver, b: Driver): number => a.away - b.away;
const here = {} as RoadPoint;
