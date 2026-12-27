/** The air of the truck: the foot brake that lets it go, the parking brake, the dryer when the compressor has filled the tanks, and what runs into the trailer. Physics tells when (vehicle.noises). */
import { SHOTS } from '../../config/sound';
import { AIR_BRAKES, LEVERS } from '../../config/voices';
import { lerp, random } from '../../core/math';
import type { Vehicle } from '../../vehicles/Vehicle';
import { airLets, type Ear } from '../hearing';
import { shoot, type Shot } from '../shot';
import type { Heard, Voice, VoiceContext } from '../types';
import { briefly, own, suddenly } from './own';

const KINDS = ['airBrakes', 'parkingBrake', 'dryer'] as const;
type Loud = (typeof KINDS)[number];
/** The brakes are behind the driver, and the dryer sits on the left of the frame. */
const SIDE = { airBrakes: 0.1, parkingBrake: 0, dryer: -0.3 };
/** The walls and the floor of the cab take the edge off the hiss, hertz. */
const CAB = 7000;

export class AirBrakeSounds implements Voice {
  private readonly any = random(13);
  private heard: Heard | null = null;
  private noises: Vehicle['noises'] = [];
  private truck = false;
  private enclosed = 0;
  /** dBA at the ear for each of them. */
  private readonly level = { airBrakes: 0, parkingBrake: 0, dryer: 0, knob: 0 };

  constructor(private readonly context: VoiceContext) {}

  listen(heard: Heard): number {
    this.heard = heard;
    this.noises = heard.vehicle.noises;
    this.truck = !!heard.vehicle.dash.truck;
    this.enclosed = heard.enclosed;
    for (const kind of KINDS) this.level[kind] = own(heard, SHOTS[kind].level, SHOTS[kind].out);
    this.level.knob = own(heard, LEVERS.knob[0], LEVERS.knob[1]);
    return -Infinity;
  }

  sound(ear: Ear, total: number): void {
    if (!this.truck) return;
    const { any } = this;
    const rate = lerp(0.92, 1.06, any());
    for (const { what, strength } of this.noises) {
      if (what === 'brakeAir') {
        const { hold, fades, range, gentle } = AIR_BRAKES;
        const long = { hold: lerp(hold[0], hold[1], strength), fades: lerp(fades[0], fades[1], strength) };
        const [which, from] = strength < gentle ? ['air-hiss', 0.12] : [any() < 0.5 ? 'air-burst-1' : 'air-burst-2', 0.05]; // where each is on its way to its loudest
        this.blow('airBrakes', which, ear, total, { rate: rate * lerp(1.15, 1, strength), from, ...long }, range * (1 - Math.sqrt(strength)));
      } else if (what === 'parkingBrakeOn') {
        this.knob(ear);
        this.blow('parkingBrake', any() < 0.5 ? 'air-burst-1' : 'air-burst-2', ear, total, { rate, after: 0.05 }, 8 * (1 - strength));
      } else if (what === 'parkingBrakeOff') {
        this.knob(ear);
        this.blow('parkingBrake', 'coupling-air', ear, total, { rate: rate * 0.9, after: 0.08 }, 9); // it runs into the brakes, and not out into the open
      } else if (what === 'airDryer') {
        this.blow('dryer', 'air-burst-2', ear, total, { rate: rate * 1.1, from: 0.04 }, 0);
        this.blow('dryer', 'rain-outside', ear, total, { after: 0.25, hold: 0.2, fades: AIR_BRAKES.dryer.fades }, -AIR_BRAKES.dryer.hiss);
      } else if (what === 'coupled') this.blow('parkingBrake', 'coupling-air', ear, total, { rate, after: 1.1 }, 3);
      else if (what === 'uncoupled') this.blow('parkingBrake', 'air-hiss', ear, total, { rate }, 3);
    }
  }

  /** `less`: dB quieter than the settings say, for a weak one. */
  private blow(kind: Loud, name: string, ear: Ear, total: number, how: Omit<Shot, 'gain'>, less: number): void {
    const { desk, recordings } = this.context;
    const { least, most } = SHOTS[kind];
    const heard = this.heard!;
    const loud = briefly(heard, { level: this.level[kind], least, most }, total) - less;
    shoot(desk.context, desk.buses.signals, recordings.get(name), { gain: suddenly(ear, loud), pan: SIDE[kind] * this.enclosed, lowpass: this.enclosed > 0.5 ? CAB : airLets(heard.away), ...how });
  }

  /** The button on the dashboard. */
  private knob(ear: Ear): void {
    const { desk, recordings } = this.context;
    shoot(desk.context, desk.buses.signals, recordings.get('signal-lever'), { gain: ear.loop(this.level.knob), rate: 0.7, pan: 0.2 * this.enclosed });
  }

  dispose(): void { /* nothing of it goes on */ }
}
