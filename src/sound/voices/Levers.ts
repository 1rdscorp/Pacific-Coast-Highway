/** What hands and gears do: the selector, the parking brake of the car, the gears of the truck, and the jaws that hold its trailer. */
import { LEVERS } from '../../config/voices';
import { lerp, random } from '../../core/math';
import type { Vehicle } from '../../vehicles/Vehicle';
import type { Ear } from '../hearing';
import { shoot, type Shot } from '../shot';
import type { Heard, Voice, VoiceContext } from '../types';
import { own, suddenly } from './own';

type Lever = keyof typeof LEVERS;
const KINDS = Object.keys(LEVERS) as Lever[];
/** Never so quiet that one would not notice it at all: so many dB below everything else, at the least. */
const LEAST = 9;
/** While the legs of the trailer move a ratchet clicks so often, seconds, so much quieter than a gear, dB. */
const RATCHET = { every: 0.19, less: 16 };

export class Levers implements Voice {
  private readonly any = random(31);
  private vehicle: Vehicle | null = null;
  private enclosed = 0;
  private readonly level = {} as Record<Lever, number>;
  private untilClick = 0;
  private clicks = false;

  constructor(private readonly context: VoiceContext) {}

  listen(heard: Heard, dt: number): number {
    this.vehicle = heard.vehicle;
    this.enclosed = heard.enclosed;
    for (const kind of KINDS) this.level[kind] = own(heard, LEVERS[kind][0], LEVERS[kind][1]);
    const busy = heard.vehicle.dash.truck?.trailer === 'busy';
    this.untilClick = busy ? this.untilClick - dt : 0;
    this.clicks = busy && this.untilClick <= 0;
    if (this.clicks) this.untilClick += RATCHET.every;
    return -Infinity;
  }

  sound(ear: Ear, total: number): void {
    const { vehicle, any } = this;
    if (!vehicle) return;
    const truck = !!vehicle.dash.truck;
    const rate = lerp(0.94, 1.06, any());
    for (const { what, strength } of vehicle.noises) {
      if (what === 'lever') this.play(truck ? 'truck' : 'car', truck ? 'lever-truck' : vehicle.dash.selector === 'P' ? 'lever-car-2' : 'lever-car-1', ear, total, { rate });
      else if (what === 'gear') this.play('gear', 'lever-truck', ear, total, { rate: rate * 0.72, lowpass: lerp(500, 1400, strength), hold: 0.1, fades: 0.1 }, 10 * (1 - strength));
      else if (what === 'coupled') this.play('jaws', 'coupling-latch', ear, total, { rate: rate * 0.85 });
      else if (what === 'uncoupled') this.play('jaws', 'coupling-latch', ear, total, { rate: rate * 0.95 }, 5);
      else if (!truck && what === 'parkingBrakeOn') this.play('handbrake', 'lever-car-1', ear, total, { rate: rate * 1.25 });
      else if (!truck && what === 'parkingBrakeOff') this.play('handbrake', 'lever-car-1', ear, total, { rate: rate * 0.9 }, 3);
    }
    if (this.clicks) this.play('gear', 'lever-car-1', ear, total, { rate: rate * 0.8, lowpass: 2500, hold: 0.05, fades: 0.03 }, RATCHET.less);
  }

  /** `less`: dB quieter than the settings say. */
  private play(kind: Lever, name: string, ear: Ear, total: number, how: Omit<Shot, 'gain'>, less = 0): void {
    const { desk, recordings } = this.context;
    const level = Math.max(this.level[kind] - less, this.enclosed > 0.5 ? total - LEAST - less : -Infinity);
    shoot(desk.context, desk.buses.signals, recordings.get(name), { gain: suddenly(ear, level), ...how });
  }

  dispose(): void { /* nothing of it goes on */ }
}
