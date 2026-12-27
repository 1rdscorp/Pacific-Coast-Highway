/**
 * Who comes and goes. Traffic lives on some miles of the road around the player, much further than one sees. At the ends of that stretch vehicles come in and leave, and nobody notices. Those who are near
 * enough can be seen: Shown.ts.
 */
import { LEVELS, TRAFFIC, type TrafficLevel } from '../config/traffic';
import type { TrafficModelId } from '../config/trafficModels';
import { clamp, lerp } from '../core/math';
import type { Place } from '../map/Ground';
import type { RoadPoint } from '../map/RoadPath';
import { Arrivals, joins } from './arrive';
import { Chance } from './Chance';
import type { Driver } from './Driver';
import { WAYS } from './Highway';
import { MIDDLE, type Lane } from './Lane';
import type { Setting } from './Setting';
import { Shown } from './Shown';
import { CLOSED, type SideRoad } from './SideRoads';
import { startOut, waitInside } from './tasks/turnOff';
import { wish } from './think';
import { unseen } from './unseen';

const { hours, least, soften, south, reach, platoons, visits, blocked } = TRAFFIC;
/** The average speed on this road, m/s: so many vehicles an hour make so many on every metre. */
const AVERAGE = 17.5;
/** Seconds between two looks at who is there. */
const EVERY = 0.2;
/** Whoever has left the stretch by so much is gone, metres. */
const GONE = 300;
/** At the start nobody is so close to the player: ahead and behind in his lane, and in the other one, metres. */
const SPACE = { ahead: 45, behind: 400, oncoming: 60 };
/** At the first moment somebody is no faster than this compared with the one in front, m/s, and leaves so many more metres for every m/s of that. */
const FASTER = 1;
const SETTLES = 1.5;
/** As long as the camera is no further than this from the player's vehicle, traffic lives around that; else around the place of the road that is closest to the camera. Metres. */
const AWAY = 500;
/** A camera that moves further than this between two frames has jumped, metres. */
const JUMP = 150;
/** Whoever stands before the barrier at the closed end of the highway, no further from it than this, goes as soon as nobody sees that, metres. */
const AT_END = 200;
/** Without a side road there nobody is put on the road closer than this to the beginning of the map, metres. */
const BEGINS = 60;
/** Nobody is put on the road so close before the last corner at which one can leave it, metres: he has to be able to slow down. */
const SLOWS = 200;
/** So many seconds without getting any further count as waiting in a queue. */
const WAITS = 15;
/** Whoever has not got any further for so many seconds, for whatever reason, turns around as soon as nobody sees that. */
const STUCK = 120;
/** Whoever has turned off is gone at the earliest when he is so many metres into the side road. */
const INSIDE = 30;
/** The last side road before the closed end lets out so many times less than would drive on an open road: the rest has turned off earlier. */
const SOURCE = 2.5;
/** Somebody stands in a side road before that could be seen: so many metres sooner. He starts when the camera comes nearer than a place between these two, metres. */
const COMES = { sooner: 100, starts: [355, 530] as const };

export class Population {
  readonly shown: Shown;
  private readonly arrivals: Arrivals;
  /** The road is empty only because none of those who would come can be drawn yet. */
  private waits = false;
  private due = 0;
  /** How the dice have fallen for the next gap between two groups, for both directions, at the far end and at the near end of the stretch: 1 is an average one. */
  private readonly dice: Record<1 | -1, [front: number, rear: number]> = { [1]: [0, 0], [-1]: [0, 0] };
  /** The stretch for which that holds. */
  private readonly filled: Record<1 | -1, [from: number, to: number]> = { [1]: [0, 0], [-1]: [0, 0] };
  /** Where the camera was. */
  private readonly eye = { x: 0, z: 0 };
  private readonly group: Driver[] = [];
  private readonly extra: Driver[] = [];
  /** For when somebody comes out of a side road. With dice of its own the same seed goes on giving the same people. */
  private readonly when = new Chance(1);

  constructor(private readonly setting: Setting) {
    this.arrivals = new Arrivals(setting.chance);
    this.shown = new Shown(setting.road);
  }

  /** From now on only those come for whom this is true. */
  only(shows: (model: TrafficModelId) => boolean): void {
    this.arrivals.shows = shows;
  }

  /** Everybody goes, and the road is filled anew. */
  begin(wanted: TrafficLevel): void {
    this.fill(this.middle(), this.possible(wanted));
  }

  /** So much traffic there can be: none before the first vehicle can be drawn. */
  private possible(wanted: TrafficLevel): TrafficLevel {
    this.arrivals.mix(this.setting.around);
    const some = LEVELS[wanted].perHour > 0;
    this.waits = some && !this.arrivals.any;
    return some && !this.waits ? wanted : 'none';
  }

  /** Once per frame, before everybody moves on. */
  update(dt: number, wanted: TrafficLevel): void {
    const { eye } = this.setting.around;
    const jumped = Math.hypot(eye.x - this.eye.x, eye.z - this.eye.z) > JUMP;
    this.eye.x = eye.x;
    this.eye.z = eye.z;
    this.due -= dt;
    if (this.due <= 0 || jumped) {
      this.due = EVERY;
      const s = this.middle();
      const far = Math.abs(s - this.setting.middle);
      this.setting.middle = s;
      const waited = this.waits;
      const level = this.possible(wanted);
      if (jumped && far > reach.lives) this.fill(s, level);
      else if (waited && level !== 'none') this.join(s, level);
      else {
        for (const way of WAYS) this.ends(this.setting.road.lane(way), s, level);
        if (level !== 'none') for (const sideRoad of this.setting.sideRoads.all) this.aside(sideRoad, level, false);
        this.show(level, jumped);
      }
    }
    this.shown.fade(dt);
  }

  /** One vehicle of this kind, driving along. */
  send(model: TrafficModelId, s: number, way: 1 | -1): Driver {
    const { road, around } = this.setting;
    const lane = road.lane(way);
    this.arrivals.mix(around);
    const driver = this.arrivals.one(lane, model);
    this.place([driver], lane.s(s) + driver.kind.ahead);
    this.shown.add(driver, true);
    return driver;
  }

  /** It is gone, wherever it is. */
  remove(driver: Driver): void {
    this.setting.pullouts.leave(driver);
    this.setting.sideRoads.leave(driver);
    this.setting.road.remove(driver);
    this.shown.hide(driver);
  }

  /** Around which place of the route traffic lives. */
  private middle(): number {
    const { road: { south: { road } }, around: { player, eye } } = this.setting;
    const { x, z } = road.at(player.s, here);
    return Math.hypot(eye.x - x, eye.z - z) < AWAY ? player.s : road.nearest(eye.x, eye.z).s;
  }

  private show(level: TrafficLevel, atOnce: boolean): void {
    for (const driver of this.shown.update(this.setting.around, level, atOnce, this.extra)) this.remove(driver);
  }

  private fill(s: number, level: TrafficLevel): void {
    const { road, pullouts, sideRoads, chance, around } = this.setting;
    pullouts.clear();
    sideRoads.clear();
    road.clear();
    this.shown.clear();
    if (level === 'none') return;
    this.arrivals.mix(around);
    const { player } = around;
    for (const way of WAYS) {
      const lane = road.lane(way);
      const [from, to] = this.stretch(lane, s);
      this.draw(lane, 0);
      this.draw(lane, 1);
      const begins = Math.max(from, this.firstCorner(lane));
      for (let x = Math.min(to, this.lastCorner(lane)) - chance.next() * this.gap(lane, 0, level); x > begins; x -= this.gap(lane, 0, level)) {
        x = this.place(this.arrivals.platoon(lane, perHour(level, around.hour, way), closes(lane, x), this.group), x);
        this.draw(lane, 0);
      }
      this.park(lane, from, to, level);
      const here = lane.s(player.s);
      const [ahead, behind] = way === player.way ? [SPACE.ahead, SPACE.behind] : [SPACE.oncoming, SPACE.oncoming];
      for (const driver of [...road.on(way)]) if (driver.rear < here + ahead && driver.x > here - behind) this.remove(driver);
    }
    for (const sideRoad of sideRoads.all) {
      sideRoad.asked = false;
      this.aside(sideRoad, level, true);
    }
    this.show(level, true);
    this.setting.middle = s;
    this.due = EVERY;
  }

  /** Fills a road on which nobody has been so far while the player looks at it: in sight there is nobody at first. */
  private join(s: number, level: TrafficLevel): void {
    this.fill(s, level);
    for (const way of WAYS) for (const driver of [...this.setting.road.on(way)]) if (!this.unseen(driver.lane.road.at(driver.lane.s(driver.x), here))) this.remove(driver);
  }

  /**
   * The two ends of the stretch in this lane: whoever has left it is gone, and where it is empty others come in. They come in at its ends only: with nobody behind the player the gap reaches past him, and
   * whoever is put down in the middle of it may stand in his trailer.
   */
  private ends(lane: Lane, s: number, level: TrafficLevel): void {
    const { road, around } = this.setting;
    const { way } = lane;
    const list = road.on(way);
    const known = this.filled[way];
    const [before, after] = known;
    const [from, to] = this.stretch(lane, s);
    for (let k = list.length - 1; k >= 0; k--) {
      const driver = list[k]!;
      const idle = driver.stuck > STUCK || this.setting.sideRoads.trapped(driver) || (driver.x > lane.length - AT_END && driver.stood > 1);
      if (driver.rear > to + GONE || driver.x < from - GONE || (idle && this.mayGo(driver))) this.remove(driver);
    }
    if (level === 'none') return;
    this.arrivals.mix(around);
    if (to > after) this.park(lane, after, to, level);
    if (from < before) this.park(lane, from, before, level);
    const rate = perHour(level, around.hour, way);
    while (to < this.lastCorner(lane) && to - firstOf(list, from) > this.gap(lane, 0, level)) {
      const group = this.arrivals.platoon(lane, rate, closes(lane, to), this.group);
      if (!group.length) break;
      this.place(group, Math.max(to, firstOf(list, from) + this.gap(lane, 0, level) + lengthOf(group)));
      this.draw(lane, 0);
    }
    if (closes(lane, lane.s(s)) || this.crowded(lane)) return;
    while (from > this.firstCorner(lane) && lastOf(list, to) - from > this.gap(lane, 1, level)) {
      this.place(this.arrivals.platoon(lane, rate, false, this.group), Math.min(from, lastOf(list, to) - this.gap(lane, 1, level)));
      this.draw(lane, 1);
    }
  }

  /** Where the first ones can come from: before that the highway is closed. */
  private firstCorner(lane: Lane): number {
    return this.setting.sideRoads.all.find(({ source }) => source === lane.way)?.tracks[lane.way].on.at ?? BEGINS;
  }

  /** The last place of the lane where somebody new may be put on the road. */
  private lastCorner(lane: Lane): number {
    return (this.setting.sideRoads.last[lane.way]?.tracks[lane.way].off.at ?? lane.length) - SLOWS;
  }

  /** So many wait behind something that stands in this lane that nobody else should come: those who are still on the way there, and whom nobody sees, turn around. */
  private crowded({ way }: Lane): boolean {
    const { road } = this.setting;
    const list = road.on(way);
    let waits = 0;
    const end = list.findIndex((driver) => {
      if (flows(driver)) waits = driver.stuck > WAITS ? waits + 1 : 0;
      return driver.inQueue >= blocked.queue || waits >= blocked.queue;
    });
    if (end < 0) return false;
    for (let k = list.length - 1; k > end; k--) {
      const driver = list[k]!;
      if (!flows(driver)) continue;
      if (this.mayGo(driver)) this.remove(driver);
    }
    return true;
  }

  /**
   * A side road: whoever has turned off is gone when nobody sees that. And when the camera comes near, somebody may stand there who comes out a little later. `atOnce`: the camera has only just arrived, and
   * whoever is there has been there before.
   */
  private aside(sideRoad: SideRoad, level: TrafficLevel, atOnce: boolean): void {
    const { road, chance, around: { eye, dark, hour } } = this.setting;
    const { leaving, coming, tracks: { [1]: { on } } } = sideRoad;
    for (let k = leaving.length - 1; k >= 0; k--) {
      const driver = leaving[k]!;
      if (driver.x > driver.track!.at + INSIDE && this.mayGo(driver)) this.remove(driver);
    }
    on.point(on.far, place);
    place.y = road.south.road.at(on.at, here).y;
    const away = Math.hypot(place.x - eye.x, place.z - eye.z);
    const waits = coming[0];
    if (waits?.task === 'stand') {
      if (away < sideRoad.startsAt) startOut(waits);
      return;
    }
    const near = (dark ? reach.atNight : reach.open) + COMES.sooner;
    // where the highway is closed all who come have to come from the last side road, one after the other
    const { source } = sideRoad;
    if (source && (sideRoad.rests -= EVERY) < 0 && !leaving.length && !coming.length && sideRoad.asked && this.unseen(place)) {
      sideRoad.rests = -Math.log(1 - chance.next()) * SOURCE * (3600 / Math.max(1, perHour(level, hour, source)));
      const driver = this.arrivals.small(road.lane(source));
      if (!driver) return;
      waitInside(driver, sideRoad);
      startOut(driver);
      road.add(driver);
    }
    if (away > near) sideRoad.asked = false;
    if (sideRoad.asked || away > near) return;
    if (!atOnce && !this.unseen(place)) return;
    sideRoad.asked = true;
    if (source) return; // whoever stood there and waited for the camera would keep all others from turning off, and they would have to stop before the barrier
    const lane = road.lane(chance.next() < 0.5 ? 1 : -1);
    if (chance.next() >= TRAFFIC.sideRoads.comesOut || leaving.length || coming.length || !sideRoad.opens(lane)) return;
    const driver = this.arrivals.small(lane);
    if (!driver) return;
    sideRoad.startsAt = this.when.between(COMES.starts);
    waitInside(driver, sideRoad);
    road.add(driver);
  }

  /** Nobody sees what comes and goes there. */
  private unseen(at: Place): boolean {
    return unseen(at, this.setting.around, this.setting.ground);
  }

  /** Nobody sees this one go. Whoever is not in the picture has no place yet. */
  private mayGo(driver: Driver): boolean {
    return !driver.shown || this.unseen(driver.position);
  }

  /** Those who already stand in the pullouts between these two places of a lane. */
  private park(lane: Lane, from: number, to: number, level: TrafficLevel): void {
    const { road, pullouts, sideRoads, chance } = this.setting;
    const { parked, guests } = LEVELS[level];
    for (const place of pullouts.all[lane.way]) {
      // nobody is put down in front of somebody who is already steering into the place
      if (place.to < from || place.to >= to || chance.next() >= parked || place.guests.length) continue;
      for (let k = Math.min(guests, Math.floor(chance.between([1, guests + 1]))); k > 0; k--) {
        const driver = this.arrivals.one(lane);
        if (!pullouts.park(place, driver, chance)) break;
        driver.settle();
        driver.begin('stand');
        const seconds = chance.next() * visits.seconds[1];
        driver.stays = sideRoads.trapped(driver) ? Infinity : seconds; // whoever could only drive up to the barrier stays where he is
        road.add(driver);
      }
    }
  }

  /** From where to where on this lane traffic lives. */
  private stretch(lane: Lane, s: number): [from: number, to: number] {
    const x = lane.s(s);
    const stretch = this.filled[lane.way];
    stretch[0] = Math.max(0, x - reach.lives);
    stretch[1] = Math.min(lane.length, x + reach.lives);
    return stretch;
  }

  /** Throws the dice for the next gap between two groups. */
  private draw({ way }: Lane, end: 0 | 1): void {
    this.dice[way][end] = -Math.log(1 - this.setting.chance.next());
  }

  /** Metres that are free before the next group comes in, at this hour. */
  private gap({ way }: Lane, end: 0 | 1, level: TrafficLevel): number {
    const rate = perHour(level, this.setting.around.hour, way);
    const apart = platoons.apart * AVERAGE;
    const mean = ((AVERAGE * 3600) / rate) / (1 - joins(rate)) - apart;
    return apart + this.dice[way][end] * Math.max(apart, mean);
  }

  /**
   * Puts a group on the road, the front bumper of the first one at `x`, or as many of it as have the place where one can come from behind them. Gives where the last one ends, or `x` if there is nobody in the
   * group.
   */
  private place(group: readonly Driver[], x: number): number {
    let before: Driver | null = null;
    for (const driver of group) {
      driver.speed = wish(driver, x);
      if (before) {
        driver.speed = Math.min(driver.speed, before.speed + FASTER);
        x = before.rear - driver.me.stands - driver.speed * driver.me.gap * 1.1 - SETTLES * Math.max(0, driver.speed - before.speed);
        if (x - driver.long < this.firstCorner(driver.lane)) break;
      }
      driver.x = x;
      driver.y = MIDDLE + driver.flank + driver.me.habit / 2;
      driver.settle();
      this.setting.road.add(driver);
      before = driver;
    }
    return before?.rear ?? x;
  }
}

/** Vehicles an hour in this direction. */
export function perHour(level: TrafficLevel, hour: number, way: 1 | -1): number {
  const k = Math.floor(hour) % 24;
  const share = lerp(hours[k]!, hours[(k + 1) % 24]!, hour % 1);
  let i = 0;
  while (i < south.length - 2 && south[i + 1]![0] <= hour) i++;
  const [[from, first], [to, last]] = [south[i]!, south[i + 1]!];
  const goesSouth = lerp(first, last, clamp((hour - from) / (to - from), 0, 1));
  return LEVELS[level].perHour * Math.max(least, share ** soften) * 2 * (way > 0 ? goesSouth : 1 - goesSouth);
}

/** From this place on the lane only leads to the closed end of the highway. */
const closes = (lane: Lane, x: number): boolean => lane.length - x < CLOSED;
/** What a group takes from the road, about, metres. */
const lengthOf = (group: readonly Driver[]): number => group.reduce((sum, { long, me }) => sum + long + me.stands + AVERAGE * me.gap, 0);
/** Somebody who stands in a pullout, or comes out of a side road, is not part of the traffic that flows. */
const flows = ({ task }: Driver): boolean => task !== 'stand' && task !== 'wait' && task !== 'comeOut';
/** Where the traffic on a lane begins and where it ends, or `none` if there is nobody. */
const firstOf = (list: readonly Driver[], none: number): number => list.find(flows)?.x ?? none;
const lastOf = (list: readonly Driver[], none: number): number => list.findLast(flows)?.rear ?? none;
const here = {} as RoadPoint;
const place = { x: 0, y: 0, z: 0 };
