/** The winch in the front bumper: a hook that goes to a tree, a boulder or a post, and a cable that pulls the vehicle towards it. */
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../../physics/PhysicsWorld';
import type { CarNumbers } from '../carSpec';
import type { OffroadDash, VehicleContext, WinchAnchor } from '../Vehicle';

export class Winch {
  readonly dash: OffroadDash['winch'] = { hooked: false, feet: 0, turns: null };
  /** What the hook is on, or null. */
  anchor: WinchAnchor | null = null;
  /** Pull in the cable, newtons. */
  pull = 0;

  constructor(readonly physics: PhysicsWorld, readonly body: RAPIER.RigidBody, readonly ctx: VehicleContext, readonly n: CarNumbers) {}

  /** Hooks it onto the nearest thing ahead that holds, or lets go. Returns what the player is told. */
  hook(): string {
    return 'Nothing to hook on to';
  }

  letGo(): void {
    this.anchor = null;
    this.pull = 0;
    Object.assign(this.dash, { hooked: false, feet: 0, turns: null });
  }

  /** Once per tick. `cable`: 1 pulls in, -1 lets out. */
  tick(_dt: number, _cable: number): void {}
}
