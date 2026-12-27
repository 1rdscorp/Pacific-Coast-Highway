/**
 * What a blow does to the view: the head is thrown forward or to the side and swings back, twice or three times within half a second. A light bump is felt too, and a heavy crash does not turn the picture
 * over: strength grows with the square root of the blow, up to a limit. Views from outside shake with it, though less.
 */
import { MathUtils, Quaternion, Vector3, type Camera } from 'three';

/** Swings per second, and share of critical damping. */
const SWINGS = 4.2;
const DAMPING = 0.24;
/** How far it swings, degrees: after a blow that changes the speed by 1 m/s, and at most. Weaker ones than `least`, m/s, are not felt at all. */
const REACH = { first: 1.1, most: 4, least: 0.25 };
/** The first swing gets about this far of what its speed alone would make of it. */
const FIRST = 0.72;
/** Leaning to the side is seen more easily than nodding. */
const ASIDE = 0.7;

const PACE = 2 * Math.PI * SWINGS;
const FALLS = DAMPING * PACE;
const TURNS = PACE * Math.sqrt(1 - DAMPING ** 2);

/** One swing: an angle, radians, and how fast it changes. */
class Swing {
  angle = 0;
  rate = 0;

  /** The same at any frame rate. */
  update(dt: number): number {
    const left = Math.exp(-FALLS * dt);
    const [cos, sin] = [Math.cos(TURNS * dt), Math.sin(TURNS * dt) / TURNS];
    const { angle, rate } = this;
    this.angle = left * (angle * (cos + FALLS * sin) + rate * sin);
    this.rate = left * (rate * (cos - FALLS * sin) - PACE * PACE * angle * sin);
    return this.angle;
  }
}

export class Jolt {
  private readonly nod = new Swing();
  private readonly lean = new Swing();

  /** The vehicle has been pushed that way, one metre long, and its speed changed by so much, m/s. */
  hit(push: Vector3, deltaV: number, camera: Camera): void {
    if (deltaV < REACH.least) return;
    const far = MathUtils.degToRad(Math.min(REACH.most, REACH.first * Math.sqrt(deltaV)));
    const rate = (far * PACE) / FIRST;
    way.copy(push).applyQuaternion(turn.copy(camera.quaternion).invert());
    // whoever is stopped from ahead looks down for a moment; whoever is pushed to the left falls to the right
    this.nod.rate -= way.z * rate;
    this.lean.rate += way.x * rate * ASIDE;
  }

  /** Once per frame, after the camera has been turned to where it looks. `share` of all this, 0 to 1. */
  update(dt: number, camera: Camera, share: number): void {
    const [nod, lean] = [this.nod.update(dt), this.lean.update(dt)];
    if (Math.abs(nod) + Math.abs(lean) < 1e-5) return;
    camera.quaternion.multiply(turn.setFromAxisAngle(way.set(1, 0, 0), nod * share)).multiply(turn.setFromAxisAngle(way.set(0, 0, 1), lean * share));
  }

  stop(): void {
    this.nod.angle = this.nod.rate = this.lean.angle = this.lean.rate = 0;
  }
}

const way = new Vector3();
const turn = new Quaternion();
