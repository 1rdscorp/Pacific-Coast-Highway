/**
 * How auto-drive keeps its distance: it never goes faster than it can stop behind whoever is ahead, with gentle braking and the time gap that it likes. When the one ahead brakes hard, or somebody comes into
 * its lane, gentle braking is not enough. Then it brakes as hard as it has to.
 */
import { PHYSICS } from '../config/physics';
import { clamp, lerp } from '../core/math';
import type { Ahead } from '../traffic/types';
import type { Manner } from './Autopilot';

const G = PHYSICS.world.gravity;
/** Somebody who brakes harder than this is going to stop, m/s^2. */
const BRAKES = 1;
/** When it has to brake hard it may come closer: to this share of the gap that it likes to keep standing. */
const CLOSER = 0.5;
/** The one ahead is taken to be as slow as it will be in so many seconds if it goes on braking like this. */
const FORESEES = 0.7;
/** From standing it sets off again when it may go this fast, m/s, and not for every foot that a queue creeps on. */
const SETS_OFF = 1.1;
/** Slower than this it stands, m/s. */
const STANDS = 0.4;
/** Braking counts as firm from so many times what it likes on; and to be sure it brakes so many times as hard as it has to. */
const FIRM = 1.4;
const SURE = 1.25;

export class Following {
  /** It stands behind somebody and waits. */
  waiting = false;
  /** It is there, or as good as there: time to stop. */
  private stops = false;

  constructor(private readonly n: Pick<Manner, 'follows'>) {}

  /** The most that it may go, m/s. `wet`: how slippery the road is, 0 to 1. Call it before `brake`. */
  most(ahead: Ahead | null, speed: number, wet: number): number {
    this.waiting = this.stops = false;
    if (!ahead) return Infinity;
    const { gap, speed: theirs, acceleration } = ahead;
    const { seconds, stands, brakes, rain } = this.n.follows;
    const time = seconds * lerp(1, rain, wet);
    const soon = Math.max(0, theirs + Math.min(0, acceleration) * FORESEES);
    const calm = brakes * time;
    const most = Math.sqrt(calm * calm + soon * soon + 2 * brakes * Math.max(0, gap - stands)) - calm;
    this.stops = most < SETS_OFF;
    this.waiting = this.stops && speed < STANDS;
    return this.waiting ? 0 : Math.max(0, most);
  }

  /**
   * How far the brake pedal goes down, 0 to 1. `wish` is how far it would go down to come to the speed that `most` has given, and `downhill` the slope in the direction of travel, as a fall per metre. It
   * brakes no harder than it has to, and also without such a wish as hard as it must.
   */
  brake({ gap, speed: theirs, acceleration }: Ahead, speed: number, wish: number, downhill: number): number {
    const { brakes, hardest, stands } = this.n.follows;
    const pedal = (slows: number) => clamp((slows + G * Math.max(0, downhill)) / hardest, 0, 1);
    const firm = brakes * FIRM;
    // an automatic gearbox pulls a little even at idle: a foot that hardly touches the brake would never stop it, nor hold it
    const holds = this.stops ? pedal(firm) : 0;
    if (this.waiting) return holds;
    const room = Math.max(gap - stands * CLOSER, 0.3);
    const closing = Math.max(0, speed - theirs);
    let needed = (closing * closing) / (2 * room);
    // whoever brakes hard will stop
    if (acceleration < -BRAKES) needed = Math.max(needed, (speed * speed) / (2 * (room + Math.max(theirs, 0) ** 2 / (-2 * acceleration))));
    return Math.max(Math.min(wish, pedal(Math.max(needed * SURE, firm))), needed > firm ? pedal(needed) : 0, holds);
  }
}
