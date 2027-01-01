/**
 * Where the vehicle has stood well on a trail a short while ago. Whoever is stuck there is put back to such a place exactly as he stood in it, because in the middle of the trail there may be a rock, and nobody
 * knows better than the vehicle itself that it fits in between.
 */
import { Quaternion, Vector3 } from 'three';

/** So many places are remembered, one every so many metres: that is further than anybody wants to go back. */
const PLACES = 24;
const EVERY = 2.5;
/** Nobody is put back right in front of what has stopped him, metres; and whoever asks again soon goes further back by so much every time. */
export const BEFORE = 6;
const FURTHER = 10;
/** He asks again, and has not got further in between than this, metres. */
const SAME = 12;

export interface Pose { x: number; y: number; z: number; turn: Quaternion; s: number; way: 1 | -1 }

export class LastGood {
  private readonly ring: Pose[] = Array.from({ length: PLACES }, () => ({ x: 0, y: 0, z: 0, turn: new Quaternion(), s: 0, way: 1 }));
  /** How many there are, and where the next one goes. */
  private count = 0;
  private next = 0;
  private asked: { s: number; times: number } | null = null;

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

  /** Where to go back to from `s`, or null if nothing is known. What lies after that place is forgotten. */
  take(s: number): Pose | null {
    const again = this.asked && Math.abs(s - this.asked.s) < SAME + this.asked.times * FURTHER;
    const times = again ? this.asked!.times + 1 : 0;
    this.asked = { s: again ? this.asked!.s : s, times };
    const from = this.asked.s;
    while (this.count) {
      const pose = this.ring[(this.next + PLACES - 1) % PLACES]!;
      if ((from - pose.s) * pose.way >= BEFORE + times * FURTHER || this.count === 1) return pose;
      this.next = (this.next + PLACES - 1) % PLACES;
      this.count--;
    }
    return null;
  }
}

/** Level enough to be put down there, as the cosine of the angle between the vehicle's own up and up: 30 degrees. The difficult trail climbs at 24 for long stretches, and its brakes hold a 4x4 there. */
const LEVEL = 0.866;
const up = new Vector3();
export const standsWell = (turn: Quaternion, wheelsDown: number, wheels: number): boolean => wheelsDown === wheels && up.set(0, 1, 0).applyQuaternion(turn).y > LEVEL;
