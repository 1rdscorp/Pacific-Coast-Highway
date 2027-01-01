/** What a 4x4 has beyond a car: a choice of driven wheels, lockers, hill descent control, tires whose pressure changes, a winch, and a body that wades. Car.ts asks it once per tick, and for every key that only a 4x4 understands. */
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../../physics/PhysicsWorld';
import type { CarNumbers } from '../carSpec';
import type { Chassis } from '../parts/Chassis';
import type { Driveline } from '../parts/Driveline';
import type { Drive, OffroadCommand, OffroadDash, VehicleContext } from '../Vehicle';
import { Wading } from './Wading';
import { Winch } from './Winch';

export class FourByFour {
  readonly dash: OffroadDash;
  readonly winch: Winch;
  readonly wading: Wading;

  constructor(physics: PhysicsWorld, body: RAPIER.RigidBody, ctx: VehicleContext, CAR: CarNumbers, private readonly chassis: Chassis, private readonly driveline: Driveline) {
    const n = CAR.offroad!;
    this.winch = new Winch(physics, body, ctx, CAR);
    this.wading = new Wading(physics, body, ctx, CAR, chassis);
    this.dash = {
      shape: n.shape, drive: '2H', shifting: false, rearLocked: false, frontLocked: n.lockers > 1 ? false : null, locking: false, descent: { on: false, holds: false, mph: 0 },
      tires: { set: 'road', psi: n.psi.road, changing: false }, swayBar: n.swayBar ? true : null, winch: this.winch.dash, pitch: 0, roll: 0, marks: n.marks,
    };
  }

  /** What the player is told when he has pressed one of its keys. */
  command(what: OffroadCommand, _speed: number): string | null {
    if (what === 'winch') return this.winch.hook();
    return null;
  }

  /** Once per tick, before the wheels are turned. `cable` is 1 while the winch shall pull in and -1 while it shall let out. */
  tick(dt: number, _speed: number, cable: number): void {
    this.winch.tick(dt, cable);
    this.wading.tick(dt);
    this.dash.drive = this.driveline.range;
    void this.chassis;
  }

  /** For a drive that begins: everything as it leaves the garage, in this drive mode. */
  setUp(drive: Drive): void {
    this.driveline.range = drive;
    this.dash.drive = drive;
  }

  /** It has been put down somewhere. Drive mode, lockers and tire pressure stay: whoever is put back in the middle of a field of rocks still needs them. */
  putDown(): void {
    this.winch.letGo();
    this.wading.dry();
  }
}
