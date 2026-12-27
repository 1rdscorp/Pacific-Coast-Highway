/** Horns: that of the player's vehicle, and those of the traffic, each with notes of its own. The hills throw them back. */
import { Vector3 } from 'three';
import { SHOTS, SMOOTH } from '../../config/sound';
import { HORNS } from '../../config/voices';
import { TRAFFIC_MODELS } from '../../config/trafficModels';
import { lerp } from '../../core/math';
import type { TrafficVehicle } from '../../traffic/types';
import { audible, airLets, gainOf, locate, overGround, pan, type Ear, type Place } from '../hearing';
import type { Heard, Voice, VoiceContext } from '../types';
import { Horn, type HornKind } from './horn';
import { briefly, own, suddenly } from './own';

type Blower = keyof typeof HORNS.loud;

/** What kind of horn a vehicle of the traffic has. */
export function blowerOf({ model }: Pick<TrafficVehicle, 'model'>): Blower {
  const { drives } = TRAFFIC_MODELS[model];
  if (drives === 'motorcycle') return 'motorcycle';
  if (model === 'semi' || model === 'dump-truck') return 'truck';
  return model === 'bus' || model === 'box-truck' || model === 'rv-a' ? 'large' : 'car';
}

/** One of the few horns of others that are heard at once. */
class Other {
  id = -1;
  level = -Infinity;
  readonly place: Place = { metres: 1, side: 0, pitch: 1 };
  held = false;
  /** It has just been pressed. */
  begins = false;

  constructor(readonly horn: Horn) {}
}

export class Horns implements Voice {
  private readonly mine: Horn;
  private readonly others: Other[];
  private readonly echo: AudioNode[];
  private heard: Heard | null = null;
  private held = false;
  private truck = false;
  private enclosed = 0;
  private level = 0;
  private wish: { kind: HornKind; notes: readonly number[] } = { kind: 'electric', notes: HORNS.own.car };

  constructor({ desk }: VoiceContext) {
    const { context, buses: { signals, traffic, nature } } = desk;
    this.echo = HORNS.echoes.map(([seconds, dB, frequency]) => {
      const delay = new DelayNode(context, { delayTime: seconds, maxDelayTime: seconds });
      delay.connect(new BiquadFilterNode(context, { type: 'lowpass', frequency, Q: -3 })).connect(new GainNode(context, { gain: gainOf(dB) })).connect(nature);
      return delay;
    });
    this.mine = new Horn(context, [signals, ...this.echo]);
    this.others = Array.from({ length: HORNS.voices }, () => new Other(new Horn(context, [traffic, ...this.echo])));
  }

  listen(heard: Heard): number {
    const { vehicle, enclosed, traffic, ear } = heard;
    this.heard = heard;
    const truck = this.truck = !!vehicle.dash.truck;
    this.held = vehicle.outside.horn;
    this.enclosed = enclosed;
    const { level, out } = SHOTS[truck ? 'airHorn' : 'carHorn'];
    this.level = own(heard, level, out);
    this.wish.kind = truck ? 'air' : 'electric';
    this.wish.notes = HORNS.own[truck ? 'truck' : 'car'];

    for (const other of this.others) other.held = false;
    for (const v of traffic) {
      if (!v.horn || !audible(v)) continue;
      let other = this.others.find((o) => o.id === v.id && o.horn.blowing);
      if (!other) {
        other = this.others.find((o) => o.horn.silent);
        if (!other) continue; // enough of them are blowing already
        other.id = v.id;
        other.begins = true;
        const blower = blowerOf(v);
        const notes = HORNS[blower];
        other.horn.blow(blower === 'truck' ? 'air' : 'electric', notes[Math.abs(v.plate) % notes.length]!);
      }
      const { place } = other;
      mouth.copy(v.position).y += 1;
      locate(ear, mouth, v.velocity, place);
      other.level = HORNS.loud[blowerOf(v)] - 20 * Math.log10(Math.max(place.metres, 2.5) / 7.5) - overGround(place.metres);
      other.held = true;
    }
    return -Infinity;
  }

  sound(ear: Ear, total: number): void {
    const { mine, enclosed } = this;
    const begins = this.held && !mine.blowing;
    if (begins) mine.blow(this.wish.kind, this.wish.notes);
    else if (!this.held && mine.blowing) mine.stop();
    if (mine.blowing) {
      const heard = this.heard!;
      const loud = briefly(heard, { ...SHOTS[this.truck ? 'airHorn' : 'carHorn'], level: this.level }, total);
      mine.set(suddenly(ear, loud), 0, lerp(airLets(heard.away), HORNS.cabin, enclosed), 1, begins ? 0 : SMOOTH.gain);
    }
    for (const other of this.others) {
      const { horn, place, held } = other;
      if (!horn.blowing) continue;
      if (held) {
        // what counts is how loud it is at the ear. The walls take their part of it on the way there, so it sets out louder by that much
        const walls = HORNS.walls * enclosed;
        const level = Math.min(other.level - walls + HORNS.spared * enclosed, total + HORNS.over);
        horn.set(suddenly(ear, level) * gainOf(walls), pan(place.side, enclosed), airLets(place.metres), place.pitch, other.begins ? 0 : SMOOTH.gain);
      } else horn.stop();
      other.begins = false;
    }
  }

  dispose(): void {
    for (const horn of [this.mine, ...this.others.map((o) => o.horn)]) horn.dispose();
    for (const node of this.echo) node.disconnect();
  }
}
const mouth = new Vector3();
