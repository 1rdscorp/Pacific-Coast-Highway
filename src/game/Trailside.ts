/**
 * What the game does for somebody on a trail: it remembers where the vehicle has stood well and where it has left the trail, notices when it gets no further, and says what helps.
 *
 * Whoever has been on a trail belongs to it until he is on another road, and during a run against the clock even then. However far he has fallen, he comes back to a place a little before the one where he was on it last.
 */
import { TRAIL } from '../config/modes';
import type { FloatingOrigin } from '../core/origin';
import { wades } from '../effects/tyreRules';
import type { Byway } from '../map/Byway';
import type { Vehicle } from '../vehicles/Vehicle';
import { LastGood, standsWell, type Place } from './LastGood';
import { Stuck, type Trouble } from './Stuck';
import { LEVEL, type Here } from './Whereabouts';

/** Nobody gets so many metres further along the trail between two looks: he has fallen to one of its other bends, or has gone around a piece of it. Once he has driven so far there, that is where he belongs. After a
 * fall a vehicle may roll on for a while by itself. */
const JUMP = 12;
const SETTLED = 30;
/** Faster than this he drives the way that the vehicle faces, m/s. */
const DRIVES = 1;
/** Further beside the edge of the trail than this he has left it, metres. But whoever has driven along close beside it for so far, where the checkpoints still count, has not fallen. */
const ASIDE = 1;
const ALONG = 25;
/** What he is told who has fallen to another bend. */
const FALLEN = 'Press {reset} to get back to where you left the trail';
/** What he is told. A winch gets a 4x4 out of most places, and turns it back onto its wheels: whoever has one that reaches something may want to help himself. */
const BACK = '{reset} to get back on the trail';
const SAYS: Record<Trouble, string> = { upset: `Press ${BACK}`, beside: `Press ${BACK}`, stuck: `Stuck? Press ${BACK}` };
const WINCH: Record<Trouble, string> = { upset: `Press {winch} for the winch, or ${BACK}`, beside: SAYS.beside, stuck: `Stuck? Press {winch} for the winch, or ${BACK}` };
const HOOKED: Record<Trouble, string> = { upset: `Hold {cableIn} to pull it over, or press ${BACK}`, beside: SAYS.beside, stuck: `Stuck? Hold {cableIn} to pull, or press ${BACK}` };
const HELD: Record<Trouble, string> = { ...HOOKED, stuck: 'Stuck? The cable of the winch holds it back: press {winch} to let go' };

export class Trailside {
  /** The trail that the player is on, or has left last. */
  trail: Byway | null = null;
  /** Where he has been on it last, metres along it, and which way he was driving. */
  private left = 0;
  private way: 1 | -1 = 1;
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

  /** The vehicle is put down for a new drive: on a trail, `s` metres along it, or on another road. */
  begin(trail: Byway | null = null, s = 0, way: 1 | -1 = 1): void {
    this.again();
    this.trail = trail;
    this.settle(s);
    this.way = way;
    this.good.forget();
    this.goodThere.forget();
  }

  /** It is put back on its trail, or down again where it has stood. */
  again(): void {
    this.stuck.begin();
    this.told = null;
  }

  /** A few times a second while somebody drives. `braked`: the parking brake is on. `run`: the trail on which the clock of a run goes. */
  look(dt: number, v: Vehicle, origin: FloatingOrigin, here: Pick<Here, 'byway' | 's' | 'way' | 'onRoad'>, throttle: number, braked: boolean, run: Byway | null = null): void {
    if (here.onRoad && here.byway !== this.trail && !(run && run === this.trail)) this.begin(here.byway?.level ? here.byway : null, here.s, here.way);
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
    const winch = v.dash.offroad?.winch;
    this.stuck.update(dt, { x, z, throttle, spins, speed: v.speed, upset: v.upset, held: braked || !!winch?.turns, offTrail: !level || beyond > ASIDE || this.fallen });
    const { why } = this.stuck;
    if (winch?.hooked) this.says = v.winchHolds?.() ? HELD : HOOKED;
    else if (why !== this.told || this.says === HOOKED || this.says === HELD) this.says = why && winch && v.winchReaches?.() ? WINCH : SAYS;
    this.told = why;
    if (here.byway !== trail) return;
    if (v.speed > DRIVES && !v.upset) this.way = here.way;
    if (level && beyond < 0 && !wet && standsWell(quaternion, v.wheelsDown, v.tyres.length)) (this.fallen ? this.goodThere : this.good).note(x, y, z, quaternion, s, here.way);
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
    const { why } = this.stuck;
    return !this.trail || !why ? null : why === 'beside' && this.fallen ? FALLEN : this.says[why];
  }

  /** The player asks to be put back: the trail, the place on it and the way to face, or null if he has not been on one. */
  back(): (Place & { trail: Byway }) | null {
    const { trail } = this;
    if (!trail) return null;
    const place = this.good.take(this.left, this.way);
    this.settle(place.s);
    return { trail, ...place };
  }
}
