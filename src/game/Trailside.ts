/** What the game does for somebody on a trail: it remembers where the vehicle has stood well, notices when it gets no further, and says what helps. */
import type { FloatingOrigin } from '../core/origin';
import type { Byway } from '../map/Byway';
import { wades } from '../effects/tyreRules';
import type { Vehicle } from '../vehicles/Vehicle';
import { BEFORE, LastGood, standsWell, type Pose } from './LastGood';
import { Stuck, type Trouble } from './Stuck';

/** Whoever is no further from the trail than this is brought back to it, and not to another road that is nearer, metres. */
const BELONGS = 60;
/** What he is told. A winch gets a 4x4 out of most places, and turns it back onto its wheels: whoever has one that reaches something may want to help himself. */
const BACK = '{reset} to get back on the trail';
const SAYS: Record<Trouble, string> = { upset: `Press ${BACK}`, beside: `Press ${BACK}`, stuck: `Stuck? Press ${BACK}` };
const WINCH: Record<Trouble, string> = { upset: `Press {winch} for the winch, or ${BACK}`, beside: SAYS.beside, stuck: `Stuck? Press {winch} for the winch, or ${BACK}` };
const HOOKED: Record<Trouble, string> = { upset: `Hold {cableIn} to pull it over, or press ${BACK}`, beside: SAYS.beside, stuck: `Stuck? Hold {cableIn} to pull, or press ${BACK}` };

/** Where the vehicle is: on which road, where on it, how far outside its edge, and whether it faces along it or back. */
export interface Here { byway: Byway | null; s: number; beyond: number; way: 1 | -1 }

export class Trailside {
  private readonly good = new LastGood();
  private readonly stuck = new Stuck();
  /** The trail that the player is on, or has just left. */
  private trail: Byway | null = null;
  /** What he has been told about, and what has to do with the winch then. */
  private told: Trouble | null = null;
  private says = SAYS;

  /** The vehicle is put down for a new drive, or `again` on the same trail. */
  begin(again = false): void {
    this.stuck.begin();
    this.told = null;
    if (again) return;
    this.good.forget();
    this.trail = null;
  }

  /** A few times a second while somebody drives. `braked`: the parking brake is on. */
  look(dt: number, v: Vehicle, origin: FloatingOrigin, here: Here, throttle: number, braked: boolean): void {
    if (here.byway?.level && here.byway !== this.trail) {
      this.begin();
      this.trail = here.byway;
    }
    if (!this.trail) return;
    const at = origin.toMapX(v.object.position.x);
    const z = origin.toMapZ(v.object.position.z);
    const { trail } = this;
    const where = here.byway === trail ? here : null;
    if (!where && trail.nearest(at, z).distance > BELONGS) return this.begin();
    let spins = 0;
    let wet = false;
    for (const t of v.tyres) {
      if (!t.touching) continue;
      spins = Math.max(spins, t.slide);
      wet ||= wades(t);
    }
    const winch = v.dash.offroad?.winch;
    this.stuck.update(dt, { x: at, z, throttle, spins, speed: v.speed, upset: v.upset, held: braked || !!winch?.turns, offTrail: !where || where.beyond > 1 });
    const { why } = this.stuck;
    if (winch?.hooked) this.says = HOOKED;
    else if (why !== this.told || this.says === HOOKED) this.says = why && winch && v.winchReaches?.() ? WINCH : SAYS;
    this.told = why;
    if (where && where.beyond < 0 && !wet && standsWell(v.object.quaternion, v.wheelsDown, v.tyres.length)) this.good.note(at, v.object.position.y, z, v.object.quaternion, where.s, where.way);
  }

  /** What helps now, or null. It may name {actions}. */
  get hint(): string | null {
    return this.trail && this.stuck.why ? this.says[this.stuck.why] : null;
  }

  /** The trail to go back to, the place on it and the way to face, or null if the player is not on one. If he has not stood well anywhere yet, that is the middle of the trail a little before. */
  back(x: number, z: number): { trail: Byway; s: number; way: 1 | -1; pose?: Pose } | null {
    const { trail } = this;
    if (!trail) return null;
    const { s } = trail.nearest(x, z);
    const pose = this.good.take(s);
    return pose ? { trail, s: pose.s, way: pose.way, pose } : { trail, s: s - BEFORE, way: 1 };
  }
}
