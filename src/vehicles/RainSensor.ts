/**
 * Finds the right speed for the wipers, as the sensor behind the windshield of a real car does: by the water that hits the glass (`pours` in glassWater.ts). It
 * takes its time, so that they do not change their pace with every bend of the road.
 */
import type { WiperSettings } from '../config/wipers';
import type { Outside } from './Vehicle';

/** Less water than this is none, mm per hour. */
const DRY = 0.05;
/** They go slower when there is only this share of the water that has made them go faster. */
const SLACK = 0.8;
/** Seconds that it must have been more, or less, before they change. When the rain has stopped, that is time for one more wipe. */
const WAITS = { more: 1.5, less: 10 };

export class RainSensor {
  speed: Outside['wipers'] = 0;
  private waited = 0;

  /** Once per frame, with the `water` on the glass, mm per hour. With `atOnce` it does not wait, because everything is different all of a sudden. */
  update(dt: number, water: number, { steady, hard }: WiperSettings['water'], atOnce = false): Outside['wipers'] {
    const now = atOnce ? 0 : this.speed;
    const from = (level: number, limit: number): number => (now >= level ? limit * SLACK : limit);
    const right = water > from(3, hard) ? 3 : water > from(2, steady) ? 2 : water > DRY ? 1 : 0;
    this.waited = right === this.speed ? 0 : this.waited + dt;
    if (atOnce || this.waited >= (right > this.speed ? WAITS.more : WAITS.less)) {
      this.speed = right;
      this.waited = 0;
    }
    return this.speed;
  }
}
