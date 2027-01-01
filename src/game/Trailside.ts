/** What the game does for somebody on a trail: it remembers where the vehicle has stood well, notices when it gets no further, and says what helps. */
import type { FloatingOrigin } from '../core/origin';
import type { Byway } from '../map/Byway';
import type { Vehicle } from '../vehicles/Vehicle';
import { LastGood, standsWell, type Pose } from './LastGood';
import { Stuck, type Trouble } from './Stuck';

/** Whoever is no further from the trail than this is brought back to it, and not to another road that is nearer, metres. */
const BELONGS = 60;
/** Standing well is also: on the trail itself, and not in water. */
const ON = 0;
const SAYS: Record<Trouble, string> = { upset: 'Press {reset} to get back on the trail', beside: 'Press {reset} to get back on the trail', stuck: 'Stuck? Press {reset} to get back on the trail' };

/** Where the vehicle is: on which road, where on it, how far outside its edge, and whether it faces along it or back. */
export interface Here { byway: Byway | null; s: number; beyond: number; way: 1 | -1 }

export class Trailside {
  private readonly good = new LastGood();
  private readonly stuck = new Stuck();
  /** The trail that the player is on, or has just left. */
  private trail: Byway | null = null;

  /** The vehicle is put down for a new drive, or `again` on the same trail. */
  begin(again = false): void {
    this.stuck.begin();
    if (again) return;
    this.good.forget();
    this.trail = null;
  }

  /** A few times a second while somebody drives. `held`: the parking brake is on, or the winch works. */
  look(dt: number, v: Vehicle, origin: FloatingOrigin, here: Here, throttle: number, held: boolean): void {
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
      wet ||= t.surface === 'water';
    }
    this.stuck.update(dt, { x: at, z, throttle, spins, speed: v.speed, upset: v.upset, held, offTrail: !where || where.beyond > 1 });
    if (where && where.beyond < ON && !wet && standsWell(v.object.quaternion, v.wheelsDown, v.tyres.length)) this.good.note(at, v.object.position.y, z, v.object.quaternion, where.s, where.way);
  }

  /** What helps now, or null. It may name {reset}. */
  get hint(): string | null {
    return this.trail && this.stuck.why ? SAYS[this.stuck.why] : null;
  }

  /** The trail to go back to and the place on it, or null if the player is not on one. */
  back(x: number, z: number): { trail: Byway; s: number; pose: Pose | null } | null {
    const { trail } = this;
    if (!trail) return null;
    const { s } = trail.nearest(x, z);
    return { trail, s, pose: this.good.take(s) };
  }
}
