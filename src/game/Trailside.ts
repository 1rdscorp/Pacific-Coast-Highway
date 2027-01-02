/**
 * What the game does for somebody on a trail: it remembers where the vehicle has stood well and where it has left the trail, notices when it gets no further, and says what helps.
 *
 * Whoever has been on a trail belongs to it until he is on another road, and during a run against the clock even then. However far he has fallen, he comes back to a place a little before the one where he was on it last.
 */
import { TRAIL } from '../config/modes';
import { PHYSICS } from '../config/physics';
import { clamp, M_TO_FT } from '../core/math';
import type { FloatingOrigin } from '../core/origin';
import { wades } from '../effects/tyreRules';
import type { Byway } from '../map/Byway';
import type { OffroadDash, Vehicle } from '../vehicles/Vehicle';
import { LastGood, standsWell, type Place } from './LastGood';
import { Stuck, type Trouble } from './Stuck';
import { ahead, LEVEL, type Here } from './Whereabouts';

/** Nobody gets so many metres further along the trail between two looks: he has fallen to one of its other bends, or has gone around a piece of it. Once he has driven so far there, that is where he belongs. After a
 * fall a vehicle may roll on for a while by itself. */
const JUMP = 12;
const SETTLED = 30;
/** Faster than this he drives the way that the vehicle faces, m/s. Whoever has driven the other way along the trail for so many metres has turned around: a slide or a spin does not get so far. */
const DRIVES = 1;
const TURNED = 15;
/** He faces along the trail, and not across it: the cosine of the angle between the two. */
const ALONG_IT = 0.8;
/** Further beside the edge of the trail than this he has left it, metres. But whoever has driven along close beside it for so far, where the checkpoints still count, has not fallen. */
const ASIDE = 1;
const ALONG = 25;
/** What he is told who has fallen to another bend. */
const FALLEN = 'Press {reset} to get back to where you left the trail';
/** What he is told. A winch gets a 4x4 out of most places, and turns it back onto its wheels: whoever has one that reaches something may want to help himself. */
const BACK = '{reset} to get back on the trail';
const SAYS: Record<Trouble, string> = { upset: `Press ${BACK}`, beside: `Press ${BACK}`, stuck: `Stuck? Back up and try again, or press ${BACK}` };
const WINCH: Record<Trouble, string> = { upset: `Press {winch} for the winch, or ${BACK}`, beside: SAYS.beside, stuck: `Stuck? Back up, press {winch} for the winch, or ${BACK}` };
const HOOKED: Record<Trouble, string> = { upset: `Hold {cableIn} to pull it over, or press ${BACK}`, beside: SAYS.beside, stuck: `Stuck? Hold {cableIn} to pull, or press ${BACK}` };
const HELD: Record<Trouble, string> = { ...HOOKED, stuck: 'Stuck? The cable of the winch holds it back: press {winch} to let go' };
/** All of the cable is in, and there is nothing left to pull: fewer feet are out than this. */
const NO_MORE = PHYSICS.winch.nearest * M_TO_FT + 0.3;
const AGAIN = `All of the cable is in. Press {winch} twice to hook on again, or ${BACK}`;
const ALL_IN: Record<Trouble, string> = { upset: AGAIN, beside: SAYS.beside, stuck: AGAIN };
/** But what helps a 4x4 before all that is what has not been switched on yet: the next range, then the lockers, one axle after the other. The teeth of a locker do not find each other while a wheel spins. */
const SWITCH = {
  high: `Stuck? Press {driveMode} for 4H, or ${BACK}`, low: `Stuck? Stop, then press {driveMode} for 4L, or ${BACK}`,
  rear: `Stuck? Press {lockers} to lock the rear axle, or ${BACK}`, front: `Stuck? Press {lockers} to lock the front axle too, or ${BACK}`, locking: 'Stuck? Let go of the gas until the locker is on',
};
const toSwitch = ({ drive, rearLocked, frontLocked, locking }: OffroadDash): string | null =>
  (drive === '2H' ? SWITCH.high : drive === '4H' ? SWITCH.low : locking ? SWITCH.locking : !rearLocked ? SWITCH.rear : frontLocked === false ? SWITCH.front : null);

export class Trailside {
  /** The trail that the player is on, or has left last. */
  trail: Byway | null = null;
  /** Where he has been on it last, metres along it, and which way he was driving: the last so many metres, less those that he has driven back since. Below 0 he has turned around. */
  private left = 0;
  private way: 1 | -1 = 1;
  private driven = TURNED;
  private good = new LastGood();
  /** Where he is close beside it since then, and whether he has driven along there. */
  private beside = 0;
  private along = false;
  /** On another bend of it: where he has come there, and where he is now. Not a number if he is not. */
  private there = { from: NaN, s: NaN };
  private goodThere = new LastGood();
  private readonly stuck = new Stuck();
  /** What he has been told about, and what has to do with the winch then. */
  private told: Trouble | null = null;
  private says = SAYS;
  /** The switch of a 4x4 that would help next. */
  private next: string | null = null;
  /** The winch is on its way to put it back onto its wheels. */
  private rights = false;

  /** The vehicle is put down for a new drive: on a trail, `s` metres along it, or on another road. */
  begin(trail: Byway | null = null, s = 0, way: 1 | -1 = 1): void {
    this.again();
    this.trail = trail;
    this.settle(s);
    this.way = way;
    this.driven = TURNED;
    this.good.forget();
    this.goodThere.forget();
  }

  /** It is put back on its trail, or down again where it has stood. */
  again(): void {
    this.stuck.begin();
    this.told = null;
    this.rights = false;
  }

  /** A few times a second while somebody drives. `braked`: the parking brake is on. `run`: the trail on which the clock of a run goes. */
  look(dt: number, v: Vehicle, origin: FloatingOrigin, here: Pick<Here, 'byway' | 's' | 'way' | 'onRoad'>, throttle: number, braked: boolean, run: Byway | null = null): void {
    if (here.onRoad && here.byway !== this.trail && !(run && run === this.trail)) {
      this.begin(here.byway?.level ? here.byway : null, here.s, here.way);
      this.driven = 0; // he may have come around the corner at any angle
    }
    const { trail } = this;
    if (!trail) return;
    const { position: { x: px, y, z: pz }, quaternion } = v.object;
    const x = origin.toMapX(px);
    const z = origin.toMapZ(pz);
    const { s, d, distance } = trail.nearest(x, z);
    const level = Math.abs(y - trail.height(s, d)) < LEVEL;
    const beyond = distance - trail.edge(s, d);
    if (level && !v.upset) {
      if (beyond < ASIDE) this.follow(s);
      else if (beyond < TRAIL.beside) this.alongside(s);
    }
    let spins = 0;
    let wet = false;
    for (const t of v.tyres) {
      if (!t.touching) continue;
      spins = Math.max(spins, t.slide);
      wet ||= wades(t);
    }
    const { offroad } = v.dash;
    const winch = offroad?.winch;
    const next = offroad ? toSwitch(offroad) : null;
    if (next !== this.next) this.stuck.tryAgain();
    this.next = next;
    this.rights = v.winchRights?.() ?? false;
    this.stuck.update(dt, { x, z, throttle, spins, speed: v.speed, upset: v.upset, held: braked || !!winch?.turns || this.rights, offTrail: !level || beyond > ASIDE || this.fallen });
    const { why } = this.stuck;
    if (winch?.hooked) this.says = !this.rights && v.winchHolds?.() ? HELD : winch.feet < NO_MORE ? ALL_IN : HOOKED;
    else if (why !== this.told || this.says === HOOKED || this.says === HELD || this.says === ALL_IN) this.says = why && winch && v.winchReaches?.() ? WINCH : SAYS;
    this.told = why;
    if (here.byway !== trail || !level || v.upset || beyond > ASIDE) return;
    const faces = ahead(trail, s, quaternion);
    if (v.speed > DRIVES) this.drives(v.speed * dt * faces, s, trail.length);
    if (beyond < 0 && !wet && Math.abs(faces) > ALONG_IT && standsWell(quaternion, v.wheelsDown, v.tyres.length)) {
      (this.fallen ? this.goodThere : this.good).note(x, y, z, quaternion, s, faces > 0 ? 1 : -1);
    }
  }

  /** On the trail he has driven so many metres further along it, or back if that is below 0. Close to its end less is enough: whoever drives back there has nowhere else to go. */
  private drives(metres: number, s: number, length: number): void {
    const left = this.way > 0 ? length - s : s;
    this.driven = clamp(Math.min(this.driven, left) + metres * this.way, -TURNED, TURNED);
    if (this.driven >= 0 || this.fallen) return;
    this.way = this.way > 0 ? -1 : 1;
    this.driven = TURNED;
  }

  /** He is close beside it there. Whoever drives on like that belongs to where he is. Where he has stood well before is too far back then, and the middle of the trail will do. */
  private alongside(s: number): void {
    if (Math.abs(s - this.beside) > JUMP) return;
    this.beside = s;
    this.along ||= Math.abs(s - this.left) > ALONG;
    if (!this.along) return;
    this.left = s;
    this.good.forget();
  }

  /** That is where he belongs. */
  private settle(s: number): void {
    this.left = this.beside = s;
    this.along = false;
    this.there.from = this.there.s = NaN;
  }

  /** He is on the trail there. */
  private follow(s: number): void {
    const { there } = this;
    if (Math.min(Math.abs(s - this.left), Math.abs(s - this.beside)) < JUMP) return this.settle(s);
    if (!(Math.abs(s - there.s) < JUMP)) { // also at first, when it is not a number
      there.from = s;
      this.goodThere.forget();
    }
    there.s = s;
    if (Math.abs(s - there.from) < SETTLED) return;
    this.settle(s);
    [this.good, this.goodThere] = [this.goodThere, this.good];
  }

  /** He is on another bend of the trail than the one that he has left, and has not driven on from there. */
  private get fallen(): boolean {
    return !Number.isNaN(this.there.s);
  }

  /** What helps now, or null. It may name {actions}. */
  get hint(): string | null {
    const { stuck: { why }, says } = this;
    if (!this.trail) return null;
    if (this.rights) return says.upset; // also when it is nearly up: if he lets go of the key then, it hangs in the cable
    if (why === 'stuck' && this.next && (says === SAYS || says === WINCH)) return this.next;
    return !why ? null : why === 'beside' && this.fallen ? FALLEN : says[why];
  }

  /** The player asks to be put back: the trail, the place on it and the way to face, or null if he has not been on one. */
  back(): (Place & { trail: Byway }) | null {
    const { trail } = this;
    if (!trail) return null;
    const place = this.good.take(this.left, this.way);
    this.settle(clamp(place.s, 0, trail.length));
    this.driven = TURNED;
    return { trail, ...place };
  }
}
