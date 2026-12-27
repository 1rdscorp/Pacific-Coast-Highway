/** Who sits at the wheel. No two people drive alike, but each stays the same in everything: whoever is brisk speeds up harder, brakes later, and keeps closer to the one in front. */
import { TRAFFIC, type Manner } from '../config/traffic';
import { clamp } from '../core/math';
import type { Chance } from './Chance';
import type { Taste } from './follow';

const { reaction, sway, yields, blocked, merge, signal, people } = TRAFFIC;
const { complains } = people;

/**
 * Whatever the settings say, nobody is further from other people than this. With a brake of 0, or a speed below 0, nobody could work out any more where he is: he would be gone, or the game would look for his
 * place for ever.
 */
export const LIMITS = { accel: [0.2, 10], brake: [0.5, 10], stands: [0.5, 20], gap: [0.3, 10], speed: [0.2, 3] } as const;
export const within = (value: number, [least, most]: readonly [number, number]): number => (value > least ? Math.min(value, most) : least);

export interface Person extends Taste {
  /** Speed on a straight as a share of the limit, and in bends as a share of that of an average driver. */
  straight: number;
  bends: number;
  /** Seconds until they react to the one in front. */
  reacts: number;
  /** The place in the lane that they like, metres to the right of its middle, and how far they cut bends. */
  habit: number;
  cuts: number;
  /** Seconds that they wait behind something in their lane before they drive around it, and in seconds the gap that they need for pulling out onto the road. */
  patience: number;
  room: number;
  /** With so many behind them they let them pass at the next pullout. Infinite for those who never do. */
  yieldsTo: number;
  /** They drive faster in fog than they should: as if they saw so many times as far. */
  sees: number;
  /** Flashes a minute of the vehicle's turn signals, and whether it has lamps that are lit by day. */
  flashes: number;
  dayLamps: boolean;
  /** At night they use the high beams on an empty road, and it takes them so many seconds to notice that lamps are needed. */
  highBeams: boolean;
  lampsAfter: number;
  /** Somebody comes towards them with high beams: when he is no further away than this, metres, they flash their own so many times. Null for those who let it pass. */
  complains: { at: number; flashes: number } | null;
}

/** `aside` is chance, too, for what does not change how somebody drives: the same seed goes on giving the same traffic, whatever is added there. */
export function person(manner: Manner, long: boolean, chance: Chance, aside: Chance): Person {
  const brisk = 1 + people.spread * clamp(chance.normal(), -2, 2);
  const gap = within(Math.max(people.closest * manner.gap, manner.gap * (2 - brisk) * (1 + people.gap * chance.normal())), LIMITS.gap);
  return {
    accel: within(manner.accel * brisk, LIMITS.accel), brake: within(manner.brake * brisk, LIMITS.brake), stands: within(manner.stands * chance.between(people.stands), LIMITS.stands), gap,
    straight: within(chance.around(manner.straight), LIMITS.speed), bends: within(chance.around(manner.bends), LIMITS.speed),
    // whoever drives close is awake
    reacts: Math.max(reaction.least, Math.min(reaction.mean + reaction.spread * chance.normal(), reaction.ofGap * gap)),
    habit: sway.habit * clamp(chance.normal(), -2, 2), cuts: chance.between(sway.cut),
    patience: chance.between(blocked.patience), room: Math.max(merge.least, chance.around([merge.gap, merge.spread])) + (long ? merge.long : 0),
    yieldsTo: chance.next() < yields.share ? Math.floor(chance.between([yields.behind[0], yields.behind[1] + 1])) : Infinity,
    sees: chance.between(people.sees), flashes: chance.between(signal.perMinute), dayLamps: chance.next() < people.dayLamps, highBeams: chance.next() < people.highBeams,
    lampsAfter: people.lampsAfter * chance.next(),
    complains: aside.next() < complains.share ? { at: aside.between(complains.at), flashes: aside.pick(complains.flashes) } : null,
  };
}
