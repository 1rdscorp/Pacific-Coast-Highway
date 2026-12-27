/** The wipers: rubber that sweeps over the glass, and the knock with which they turn round, in time with what one sees. */
import { WIPING } from '../../config/voices';
import { type Ear } from '../hearing';
import { Layer } from '../Layer';
import { shoot } from '../shot';
import type { Heard, Voice, VoiceContext } from '../types';
import { own } from './own';

/** They turn round when they are this near the end of their way, 0 to 1: the recording begins a moment before the knock. */
const ENDS = 0.03;
/** Wipes a second for which the sweep is as loud as the settings say: twice their way in 1.4 seconds. */
const SWEEPS = 1.4;
/** Rubber on glass: a hiss without its highest notes, hertz. */
const DULL = 2600;

export class WiperBlades implements Voice {
  private readonly sweep: Layer;
  private share = 0;
  /** Where they are on their way: going up or down, or waiting at the end. */
  private at: 'bottom' | 'top' | 'between' = 'bottom';
  private turns: 'wiper-1' | 'wiper-2' | null = null;
  private level = -Infinity;
  private knock = -Infinity;

  constructor(private readonly context: VoiceContext) {
    const { desk, recordings } = context;
    this.sweep = new Layer(desk.context, desk.buses.road, () => recordings.get('tires-wet'), { filter: true });
  }

  listen(heard: Heard, dt: number): number {
    const { vehicle, conditions } = heard;
    const share = vehicle.glass?.wipers?.share ?? 0;
    const speed = dt > 0 ? Math.abs(share - this.share) / dt : 0;
    this.turns = null;
    const at = share > 1 - ENDS ? 'top' : share < ENDS ? 'bottom' : 'between';
    if (at !== this.at && at !== 'between') this.turns = at === 'top' ? 'wiper-1' : 'wiper-2';
    this.at = at;
    this.share = share;
    const dry = conditions.now.rain > 0 ? 0 : WIPING.dry;
    const inside = WIPING.sweeps + dry + 20 * Math.log10(Math.min((speed * SWEEPS) / 2, 3));
    this.level = speed > 0 ? own(heard, inside, inside + WIPING.outside) : -Infinity;
    this.knock = own(heard, WIPING.turns, WIPING.turns + WIPING.outside);
    return this.level;
  }

  sound(ear: Ear): void {
    const { context: { desk, recordings }, turns } = this;
    this.sweep.set(ear.loop(this.level), 0.8, 0, DULL);
    if (turns) shoot(desk.context, desk.buses.road, recordings.get(turns), { gain: ear.loop(this.knock) });
  }

  dispose(): void {
    this.sweep.dispose();
  }
}
