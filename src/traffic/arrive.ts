/** Who comes along: which vehicle, in which colour, pulled by whom, driven by whom, and in whose company. */
import { MANNERS, MIX, MIX_AT_NIGHT, MIX_IN_RAIN, PULLS_TRAILER, TRAFFIC } from '../config/traffic';
import { CAR_PAINTS, TRAFFIC_MODELS, type TrafficModelId } from '../config/trafficModels';
import { Chance } from './Chance';
import { Driver, LONG, Trailer } from './Driver';
import type { Lane } from './Lane';
import { LIMITS, person, within } from './person';
import type { Surroundings } from './Surroundings';

const { platoons } = TRAFFIC;
/** From this hour of the evening to that one of the morning the mix is that of the night. */
const NIGHT = { from: 21, to: 5 };
/** Numbers of license plates. */
const PLATES = 1e7;
/** Somebody for whom no colour is listed drives a white vehicle. */
const WHITE = 0xd9dbdb;
/** Somebody who fits on a side road is found by chance among all that come. After so many who do not fit, one is chosen only among those who do. */
const TRIES = 20;
/** Friends on motorcycles stay together: the others would like to go so many times as fast as the first one, and he holds them up. */
const CATCHES_UP = 1.05;

export class Arrivals {
  /** Whether such a vehicle can be drawn. Nobody comes whom one would not see. */
  shows: (model: TrafficModelId) => boolean = () => true;
  private shares: [TrafficModelId, number][] = [];
  private parties = 0;
  private night = false;
  private wet = 0;
  /** Everybody has the headlights on by now. */
  private lamps = false;
  /** For what does not change how anybody drives, see person(). */
  private readonly aside = new Chance(1);

  constructor(private readonly chance: Chance) {}

  /** What comes along at this hour and in this weather. */
  mix({ hour, wet, lamps }: Pick<Surroundings, 'hour' | 'wet' | 'lamps'>): void {
    this.lamps = lamps;
    const night = hour >= NIGHT.from || hour < NIGHT.to;
    if (this.shares.length && night === this.night && Math.abs(wet - this.wet) < 0.1) return;
    this.night = night;
    this.wet = wet;
    this.shares = (Object.entries(MIX) as [TrafficModelId, number][]).map(([model, share]): [TrafficModelId, number] => (
      [model, share * (night ? MIX_AT_NIGHT[model] ?? 1 : 1) * (1 - wet * (1 - (MIX_IN_RAIN[model] ?? 1)))])).filter(([model, share]) => share > 0 && TRAFFIC_MODELS[model].drives); // a trailer never comes alone
  }

  /** Somebody can come. */
  get any(): boolean {
    return this.coming.length > 0;
  }

  /** What comes along at the moment, with the shares: whatever can be drawn, a tractor only with its trailer. */
  private get coming(): [TrafficModelId, number][] {
    return this.shares.filter(([model]) => {
      const { drives, tows } = TRAFFIC_MODELS[model];
      return this.shows(model) && (drives !== 'semi' || !tows || this.shows(tows));
    });
  }

  /** Any vehicle, or one of this kind. `alone`: without a trailer. */
  one(lane: Lane, model = this.chance.pick(this.coming), alone = false): Driver {
    const { chance } = this;
    const paintOf = (id: TrafficModelId): number => {
      const { paints } = TRAFFIC_MODELS[id];
      const colours = paints?.length ? paints : CAR_PAINTS;
      return colours.length ? chance.pick(colours) : WHITE;
    };
    const plate = () => Math.floor(chance.next() * PLATES);
    const { drives, tows } = TRAFFIC_MODELS[model];
    const trailer = tows && !alone && (drives === 'semi' || (chance.next() < PULLS_TRAILER && this.shows(tows))) ? new Trailer(tows, paintOf(tows), plate()) : null;
    const long = TRAFFIC_MODELS[model].length > LONG || !!trailer;
    const driver = new Driver(model, paintOf(model), plate(), person(MANNERS[drives!], long, chance, this.aside), lane, trailer);
    if (trailer && drives !== 'semi') slower(driver);
    driver.speedWave = chance.normal();
    driver.gapWave = chance.normal();
    driver.sideWave = chance.normal();
    if (this.lamps) driver.lampsFor = driver.me.lampsAfter;
    driver.getsOut = chance.next() < TRAFFIC.visits.getsOut;
    driver.thinks = chance.next() * TRAFFIC.think;
    return driver;
  }

  /** Somebody who fits on a side road, or null if nobody like that comes along. */
  small(lane: Lane): Driver | null {
    const fit = this.coming.filter(([model]) => TRAFFIC_MODELS[model].length <= LONG);
    if (!fit.length) return null;
    for (let k = 0; k < TRIES; k++) {
      const driver = this.one(lane);
      if (driver.long <= LONG) return driver;
    }
    return this.one(lane, this.chance.pick(fit), true);
  }

  /**
   * Those who come close behind each other, the first one ahead: behind somebody slow a queue has formed, and motorcycles ride in company. `perHour` is how many drive there: the more, the longer the queues.
   * `small`: all of them fit on a side road, so it may be that nobody comes.
   */
  platoon(lane: Lane, perHour: number, small: boolean, out: Driver[]): Driver[] {
    const { chance } = this;
    out.length = 0;
    do {
      const next = small ? this.small(lane) : this.one(lane);
      if (!next) return out;
      if (next.kind.drives === 'motorcycle') this.company(next, lane, out);
      else out.push(next);
    } while (out.length < platoons.longest && chance.next() < joins(perHour));
    let slowest = 0;
    for (let k = 1; k < out.length; k++) if (!out[k]!.party && out[k]!.me.straight < out[slowest]!.me.straight) slowest = k;
    if (!out[0]!.party) [out[0], out[slowest]] = [out[slowest]!, out[0]!];
    return out;
  }

  /** Two or three friends on motorcycles, one on the left in the lane, the next one on the right. */
  private company(first: Driver, lane: Lane, out: Driver[]): void {
    const { chance } = this;
    const others = platoons.friends.length ? chance.pick(platoons.friends) : 0;
    first.party = ++this.parties;
    first.flank = others ? -platoons.beside : chance.between([-platoons.beside, platoons.beside]);
    out.push(first);
    for (let k = 1; k <= others; k++) {
      const next = this.one(lane, first.model);
      next.party = first.party;
      next.flank = k % 2 ? platoons.beside : -platoons.beside;
      next.me.gap = chance.between(platoons.close);
      next.me.straight = first.me.straight * CATCHES_UP;
      next.me.bends = first.me.bends * CATCHES_UP;
      out.push(next);
    }
  }
}

/** The chance that somebody has another one close behind him, when so many drive there in an hour. If it were 1 the queue would have no end. */
export const joins = (perHour: number): number => Math.min(0.95, platoons.most, platoons.least + perHour / platoons.perHour);

/** With a trailer behind the car people drive more slowly and keep further away. */
function slower({ me }: Driver): void {
  const { pulling } = TRAFFIC;
  me.accel = within(me.accel * pulling.accel, LIMITS.accel);
  me.brake = within(me.brake * pulling.brake, LIMITS.brake);
  me.straight = within(me.straight * pulling.speed, LIMITS.speed);
  me.bends = within(me.bends * pulling.speed, LIMITS.speed);
  me.gap = within(me.gap * pulling.gap, LIMITS.gap);
}
