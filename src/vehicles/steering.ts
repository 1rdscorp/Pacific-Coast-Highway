/** How the test car's steering wheel answers. Shared with auto-drive, which has to know what a given input does. */
import { PHYSICS } from '../config/physics';
import { clamp, lerp } from '../core/math';

/**
 * Front-wheel angle at full lock, radians. It shrinks with speed so that full lock always asks for the
 * same sideways pull: tight U-turns when crawling, small gentle movements at highway speed.
 */
export function fullLock(speed: number): number {
  const { axleFront, axleRear, steering } = PHYSICS.testCar;
  return Math.min(steering.maxAngle, Math.atan(((axleFront + axleRear) * steering.corneringLimit) / Math.max(speed * speed, 1)));
}

/** What auto-drive has to know about a vehicle to steer it. */
export interface Handling {
  /** Curvature (1 / radius) of its path with full steering, by speed in m/s. */
  sharpestTurn(speed: number): number;
  /** Metres from the middle of the vehicle back to its rear axle. */
  rearAxle: number;
}

export const TEST_CAR_HANDLING: Handling = {
  sharpestTurn: (speed) => Math.tan(fullLock(speed)) / (PHYSICS.testCar.axleFront + PHYSICS.testCar.axleRear),
  rearAxle: PHYSICS.testCar.axleRear,
};

/** Moves the steering (-1..1) towards what the driver asks for, at a hand-like rate. */
export function easeSteering(now: number, wanted: number, speed: number, dt: number): number {
  const { turnTime, returnTime } = PHYSICS.testCar.steering;
  const fast = clamp(Math.abs(speed) / 30, 0, 1);
  const returning = Math.abs(wanted) < Math.abs(now) || wanted * now < 0;
  const time = returning ? returnTime : turnTime;
  const step = dt / lerp(time.slow, time.fast, fast);
  return now + clamp(wanted - now, -step, step);
}
