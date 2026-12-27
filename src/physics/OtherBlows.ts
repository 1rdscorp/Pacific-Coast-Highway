/**
 * Blows among the others, for the sound: a car that was struck runs into a guardrail or into the next one, or lands on its side. What the player's own vehicle has hit is told by Crashes.ts, and is no
 * blow here. Once per frame one reads `blows`, and at the end of the frame the game calls `clear`.
 */
import { Vector3 } from 'three';
import type { VehicleBody } from '../vehicles/Vehicle';
import type { Struck } from './Crashes';
import { COLLIDES, type PhysicsWorld } from './PhysicsWorld';
import type { SolidVehicle } from './SolidVehicle';
import { TrafficBody } from './TrafficBody';

export interface OtherBlow {
  what: Struck;
  /** What went into bending metal, joules. */
  energy: number;
  /** Where, MAP coordinates. */
  at: Vector3;
}

/** Weaker than this in one tick it is no blow, m/s, but leaning on something. */
const LEAST = 0.3;
/** As in Crashes.ts: contacts of so many ticks are one blow, and after it only a much harder one counts for a moment, or grinding along a rail would be a drum roll. */
const TICKS = 3;
const AGAIN = { times: 2, fades: 0.35 };

/** What is known about a body that has had a blow. */
interface Struggle { what: Struck; readonly change: Vector3; ticks: number; last: number; since: number }

export class OtherBlows {
  readonly blows: OtherBlow[] = [];
  private readonly known = new Map<TrafficBody, Struggle>();

  constructor(private readonly physics: PhysicsWorld) {}

  /** After the physics step, when the bodies know what has happened to them. */
  afterStep(vehicles: Iterable<SolidVehicle>, player: readonly VehicleBody[], dt: number): void {
    for (const one of this.known.values()) one.since += dt;
    for (const { bodies } of vehicles) {
      for (const body of bodies) {
        const { blow } = body;
        let one = this.known.get(body);
        if (!one?.ticks) {
          if (!blow || blow.deltaV < LEAST) continue;
          const what = this.touches(body, player);
          if (!what) continue;
          if (!one) this.known.set(body, (one = { what, change: new Vector3(), ticks: 0, last: 0, since: Infinity }));
          one.what = what;
          one.change.set(0, 0, 0);
        }
        if (blow) one.change.add(blow.change);
        if (++one.ticks === TICKS) this.report(body, one);
      }
    }
  }

  private report({ shape: { mass }, at }: TrafficBody, one: Struggle): void {
    const deltaV = one.change.length();
    one.ticks = 0;
    if (deltaV < one.last * AGAIN.times * Math.exp(-one.since / AGAIN.fades)) return;
    one.last = deltaV;
    one.since = 0;
    this.blows.push({ what: one.what, energy: (mass * deltaV * deltaV) / 2, at: at.clone() });
  }

  /** What a body has run into. Null if that is the player, or nothing at all: then it was the jerk of a hitch. */
  private touches(body: TrafficBody, player: readonly VehicleBody[]): Struck | null {
    const { world } = this.physics;
    let what: Struck | null = null;
    let mine = false;
    for (let k = 0; k < body.rigid.numColliders(); k++) {
      const own = body.rigid.collider(k);
      world.contactPairsWith(own, (other) => {
        let touch = false;
        world.contactPair(own, other, (contact) => { touch ||= contact.numContacts() > 0; });
        if (!touch) return;
        const its = other.parent();
        mine ||= player.some(({ rigid }) => rigid.handle === its?.handle);
        const who = its?.userData;
        const groups = other.collisionGroups();
        if (who instanceof TrafficBody) {
          if (!body.mates.includes(who)) what = 'traffic';
        } else if (groups === COLLIDES.barrier || groups === COLLIDES.railEdge) what = 'barrier';
        else what ??= groups === COLLIDES.ground ? 'ground' : 'other';
      });
    }
    return mine ? null : what;
  }

  /** They have been heard, or the player is somewhere else. */
  clear(): void {
    this.blows.length = 0;
  }
}
