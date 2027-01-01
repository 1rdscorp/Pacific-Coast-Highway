/** The creeks that cross the trails: water that runs quietly between stones, and the rush where it is steep. It comes from where the creek is. */
import { CREEK } from '../../config/trailSounds';
import { damp } from '../../core/math';
import { airLets, pan, type Ear } from '../hearing';
import { Layer } from '../Layer';
import type { Heard, Voice, VoiceContext } from '../types';
import { listenToCreeks, type Brook } from './creekside';
import { through, Window } from './Window';

/** What has been worked out for one place goes over into the next with this half-life, seconds. */
const SMOOTHLY = 0.25;
/** Nobody hears less than this, dBA. */
const QUIET = 5;

export class CreekSounds implements Voice {
  private readonly window: Window;
  private readonly calm: Layer;
  private readonly fast: Layer;
  private readonly wished: Brook = { level: -Infinity, steep: 0, east: 0, south: 0, nearest: CREEK.reach };
  /** The same for the ears, as a power, so that it can come out of nothing. */
  private power = 0;
  private steep = 0;
  private side = 0;
  private enclosed = 0;
  private readonly looked = { x: Infinity, z: 0, since: 0 };

  constructor({ desk, recordings }: VoiceContext) {
    this.window = new Window(desk);
    const layer = (name: string) => new Layer(desk.context, this.window.outside, () => recordings.get(name), { pan: true, filter: true });
    this.calm = layer('creek-calm');
    this.fast = layer('creek-fast');
  }

  listen({ ear, section: { creeks }, enclosed }: Heard, dt: number): number {
    const { looked, wished } = this;
    this.enclosed = enclosed;
    if (!creeks.length) this.power = 0;
    else {
      looked.since += dt;
      const moved = Math.hypot(ear.x - looked.x, ear.z - looked.z);
      if (moved > CREEK.again.meters || looked.since > CREEK.again.seconds) {
        listenToCreeks(creeks, ear.x, ear.y, ear.z, wished);
        looked.x = ear.x;
        looked.z = ear.z;
        looked.since = 0;
      }
      const go = moved > CREEK.reach / 4 ? 1 : damp(SMOOTHLY, dt); // somebody who has been put down elsewhere hears it at once
      this.power += (10 ** (wished.level / 10) - this.power) * go;
      this.steep += (wished.steep - this.steep) * go;
      this.side += (wished.east * ear.rightX + wished.south * ear.rightZ - this.side) * go;
    }
    const level = 10 * Math.log10(Math.max(this.power, 1e-9));
    return level > QUIET ? through(level, enclosed) : -Infinity;
  }

  sound(ear: Ear): void {
    const { window, calm, fast, power, steep, side, enclosed, wished } = this;
    window.set(enclosed);
    const level = 10 * Math.log10(Math.max(power, 1e-9));
    const loud = level > QUIET ? ear.loop(level) : 0;
    const top = airLets(wished.nearest);
    calm.set(loud * Math.sqrt(1 - steep), 1, pan(side, enclosed), top);
    fast.set(loud * Math.sqrt(steep), 1, pan(side, enclosed), top);
  }

  dispose(): void {
    this.calm.dispose();
    this.fast.dispose();
    this.window.dispose();
  }
}
