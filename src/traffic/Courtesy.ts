/**
 * The player waits beside the road, with the turn signal on, for a gap that does not come. After a while a driver who can stop without a fright does so and lets him in: one in his lane, and one who comes from the
 * front if he has to get across the other lane as well. That goes for auto-drive and for a player who steers himself.
 */
import { TRAFFIC } from '../config/traffic';
import type { Driver } from './Driver';
import { WAYS, type Highway } from './Highway';
import { MIDDLE } from './Lane';
import type { Surroundings } from './Surroundings';

const { after, brakes, behind, ahead, lengths, patience, rests } = TRAFFIC.letsIn;
/** Whoever has his middle further than this from the middle of his lane wants to get into it, metres, as long as he is not faster than this, m/s. */
const BESIDE = 0.9;
const SLOW = 11;
/** Slower than this somebody stands, m/s. */
const STANDS = 0.3;
/** Nobody thinks of it who is still further away than this, metres. */
const FAR = 160;
/** Whoever has begun to stop for the player brakes harder for that if he has to, so many times, and may come to a stop so many metres too far on. */
const SURE = 1.6;
const NEARLY = 1.5;
/** Nobody backs up for less than this, metres. */
const ROOM = 2;
/** Whoever stands in the player's way looks at that for so many seconds before he backs up. */
const LOOKS = 2;
/** A driver thinks ten times a second. If he has not done so for this long he is not there any more, seconds. */
const GONE = 0.3;

/** The one who does it in one of the lanes, where he stops, and seconds since he has thought about it last. */
interface Kind { driver: Driver | null; place: number; ago: number }

export class Courtesy {
  private readonly kind: Record<1 | -1, Kind> = { [1]: { driver: null, place: 0, ago: 0 }, [-1]: { driver: null, place: 0, ago: 0 } };
  /** Seconds since the player has begun to wait, and since somebody stands there for him while he does not set off. */
  private waits = 0;
  private stands = 0;
  /** Seconds until somebody tries it again. */
  private pause = 0;
  private way: 1 | -1 = 1;
  private crosses = false;
  private stood = true;

  /** Once per frame. */
  look(dt: number, { d, way, speed, signal }: Surroundings['player']): void {
    const { kind } = this;
    const y = d * way - MIDDLE;
    const wants = Math.abs(speed) < SLOW && (y > BESIDE ? signal === 'left' : y < -BESIDE && signal === 'right');
    this.waits = wants ? this.waits + dt : 0;
    this.way = way;
    this.crosses = y < 0;
    this.stood = Math.abs(speed) < STANDS;
    let stands = false;
    for (const lane of WAYS) {
      const one = kind[lane];
      if ((one.ago += dt) > GONE) one.driver = null;
      stands ||= !!one.driver && one.driver.speed < STANDS;
    }
    this.stands = wants && stands && this.stood ? this.stands + dt : 0;
    this.pause = this.stands > patience * (this.crosses ? 2 : 1) ? rests : Math.max(0, this.pause - dt);
  }

  /** The place where this driver stops to let the player in, or infinity if he does not. */
  place(c: Driver, road: Highway): number {
    const one = this.kind[c.way];
    const his = one.driver === c;
    if (!this.asks(c)) {
      if (his) one.driver = null;
      return Infinity;
    }
    if (!his && one.driver && one.driver.x > c.x) return Infinity;
    const next = before(c, road);
    const place = next ? c.x // he stands right in front of the player, or behind him, and need only stay there
      : his && c.way !== this.way && !this.stood ? one.place : this.keeps(c, road); // whoever waits until the player has got across stays where he is
    const needs = (c.speed * c.speed) / (2 * brakes * (his ? SURE : 1));
    const hidden = !next && c.leader && c.leader.speed < STANDS && c.leader.rear > place; // somebody else stands between them
    if (hidden || place - c.x > FAR || c.x + needs > place + (his ? NEARLY : 0)) {
      if (his) one.driver = null;
      return Infinity;
    }
    one.driver = c;
    one.place = place;
    one.ago = 0;
    return Math.max(place, c.x);
  }

  /** Metres that this driver has to back up, because he already stands right in front of the player, who has to get out of his lane. 0 if he need not. */
  gives(c: Driver, road: Highway): number {
    if (!this.asks(c) || c.way === this.way || c.stood < LOOKS || !before(c, road)) return 0;
    const metres = c.x - this.keeps(c, road);
    return metres > ROOM ? metres : 0;
  }

  /** The player has waited for long in this driver's way, or for him; or he is on the way already, and this driver stands there: then he stays where he is until the player has got through. */
  private asks(c: Driver): boolean {
    if (c.way !== this.way && !this.crosses) return false;
    return (this.waits > after && this.pause === 0) || (this.waits > 0 && !this.stood && c.speed < STANDS);
  }

  /** The place in his lane before which the player needs it. */
  private keeps(c: Driver, road: Highway): number {
    let [near, far] = [Infinity, -Infinity];
    for (const { own, south, north } of road.things) {
      if (!own) continue;
      const it = c.way > 0 ? south : north;
      near = Math.min(near, it.rear);
      far = Math.max(far, it.front);
    }
    return near - (c.way === this.way ? behind : ahead + lengths * (far - near));
  }
}

/** This driver stands, and the next one in front of him is the player. */
const before = (c: Driver, road: Highway): boolean => c.speed < STANDS && road.things.some(({ own, south, north }) => own && (c.leader === south || c.leader === north));
