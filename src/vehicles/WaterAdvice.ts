/** Tells a driver whose front tyres float on deep water what helps. Once is enough: whoever has floated knows it then. */
import type { Wheel } from './parts/Wheel';

/** It is worth a word when this share of the steered tyres has been lifted off the road for so many seconds. A splash through a small puddle is not. */
const FLOATS = { share: 0.5, seconds: 0.2 };

export class WaterAdvice {
  private floating = 0;
  private told = false;
  private readonly steered: readonly Wheel[];

  constructor(wheels: readonly Wheel[], private readonly say: (message: string) => void) {
    this.steered = wheels.filter((w) => w.spec.steered);
  }

  /** Once per tick. `byHand`: somebody drives, and not auto-drive. */
  tick(dt: number, byHand: boolean): void {
    if (this.told) return;
    const lifted = this.steered.reduce((sum, w) => sum + (w.load > 0 ? w.water.lifted : 0), 0) / this.steered.length;
    this.floating = lifted > FLOATS.share && byHand ? this.floating + dt : 0;
    if (this.floating < FLOATS.seconds) return;
    this.told = true;
    this.say('The tires are floating on water. Let go of {throttle} and steer straight.');
  }
}
