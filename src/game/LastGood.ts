/**
 * Where the vehicle has stood well on a trail a short while ago. Whoever is stuck there is put back to such a place exactly as he stood in it, because in the middle of the trail there may be a rock, and nobody
 * knows better than the vehicle itself that it fits in between.
 */
import { Quaternion, Vector3 } from 'three';

/** So many places are remembered, one every so many metres: that is further than most want to go back. And at least so much further back he gets every time. */
const PLACES = 24;
const EVERY = 2.5;
/** Nobody is put back right in front of what has stopped him, metres; and whoever asks again soon goes further back by so much every time. */
const BEFORE = 6;
const FURTHER = 10;
/** He asks again, and has not got further past the place where he asked first than this, metres. */
const SAME = 12;

export interface Pose { x: number; y: number; z: number; turn: Quaternion; s: number; way: 1 | -1 }
/** A place along the trail, which way to face there, and how the vehicle has stood in it. Without that, it is the middle of the trail. */
export interface Place { s: number; way: 1 | -1; pose?: Pose }

export class LastGood {
  private readonly ring: Pose[] = Array.from({ length: PLACES }, () => ({ x: 0, y: 0, z: 0, turn: new Quaternion(), s: 0, way: 1 }));
  /** How many there are, and where the next one goes. */
  private count = 0;
  private next = 0;
  /** Where and on which way he has asked first, how often since then, and where he has been put last, metres along the trail. */
  private asked: { s: number; way: 1 | -1; times: number; given: number } | null = null;

  /** Another road, or a new drive. */
  forget(): void {
    this.count = 0;
    this.asked = null;
  }

  /** Call it a few times a second while the vehicle stands well: on all its wheels, not too steep, on the trail, and facing along it. Map coordinates of its middle. */
  note(x: number, y: number, z: number, turn: Quaternion, s: number, way: 1 | -1): void {
    const last = this.count ? this.ring[(this.next + PLACES - 1) % PLACES]! : null;
    if (last && Math.hypot(x - last.x, z - last.z) < EVERY) return;
    const pose = this.ring[this.next]!;
    Object.assign(pose, { x, y, z, s, way });
    pose.turn.copy(turn);
    this.next = (this.next + 1) % PLACES;
    this.count = Math.min(PLACES, this.count + 1);
  }

  /**
   * Where to go back to from `s`, for whoever was on his way along the trail or back, `way`. A place where he has faced the other way is none, and what lies after the one that he gets is forgotten. The oldest
   * place may be closer than it should be, if only it is further back than the last one that he got. Where none is left the middle of the trail has to do. So whoever asks goes back every time, and nobody
   * stays where he cannot get away.
   */
  take(s: number, way: 1 | -1): Place {
    const { asked } = this;
    const past = asked?.way === way ? (s - asked.s) * way : NaN;
    const again = past < SAME && past > -SAME - asked!.times * FURTHER;
    const now = (this.asked = again ? { ...asked!, times: asked!.times + 1 } : { s, way, times: 0, given: s });
    const back = BEFORE + now.times * FURTHER;
    while (this.count) {
      const pose = this.ring[(this.next + PLACES - 1) % PLACES]!;
      if (pose.way === way && ((now.s - pose.s) * way >= back || (this.count === 1 && (now.given - pose.s) * way >= EVERY))) {
        now.given = pose.s;
        return { s: pose.s, way, pose };
      }
      this.next = (this.next + PLACES - 1) % PLACES;
      this.count--;
    }
    now.given = now.s - way * back;
    return { s: now.given, way };
  }
}

/** Level enough to be put down there, as the cosine of the angle between the vehicle's own up and up: 30 degrees. The difficult trail climbs at 24 for long stretches, and its brakes hold a 4x4 there. */
const LEVEL = 0.866;
const up = new Vector3();
export const standsWell = (turn: Quaternion, wheelsDown: number, wheels: number): boolean => wheelsDown === wheels && up.set(0, 1, 0).applyQuaternion(turn).y > LEVEL;
