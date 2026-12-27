/** One vehicle of the traffic that is heard: its engine, its tyres, and the water that they throw up. The same nodes serve one vehicle after the other. */
import { ENGINES, type EngineName } from '../../config/engineSounds';
import { SMOOTH, TRAFFIC, TRAFFIC_TIRES, type TyreKind } from '../../config/sound';
import { coarse, glide } from '../Desk';
import type { EngineState } from '../engine/EngineSpec';
import type { Engines, EngineSound } from '../engine/EngineSound';
import { airLets, gainOf, pan, type Ear, type Place } from '../hearing';
import { Layer } from '../Layer';
import type { Recordings } from '../types';

/** What there is to hear of a vehicle: levels in the open at the ear, dBA. */
export interface Passing {
  readonly id: number;
  readonly engine: EngineName | null;
  readonly tyres: TyreKind;
  level: number;
  tyreLevel: number;
  /** How much of the bright sound of tyres that come is in it, 0 to 1. The rest is the dull one of tyres that go away. */
  bright: number;
  wetLevel: number;
  engineLevel: number;
  /** Loudness of the engine as it is worked out, LUFS. */
  raw: number;
  readonly state: EngineState;
  readonly place: Place;
  voice: Passer | null;
  /** The frame in which it was last there. */
  seen: number;
}

/** Seconds after which nothing of a sound is left that has been turned down. */
const GONE = SMOOTH.gain * 7;

const OFF: EngineState = { rpm: 0, load: 0, brake: 0, inside: 0, boost: 0, cut: 0 };

/** Engines that nobody needs at the moment. Making one takes longer than keeping it, and one that is switched off costs nothing. */
export class EngineShed {
  private readonly idle = new Map<EngineName, EngineSound[]>();
  private made = 0;

  constructor(private readonly engines: Engines) {}

  take(name: EngineName): EngineSound {
    return this.idle.get(name)?.pop() ?? this.engines.make(ENGINES[name], ++this.made + 1); // no two of them turn alike
  }

  bring(name: EngineName, engine: EngineSound): void {
    engine.set(OFF, 0);
    engine.front.disconnect();
    engine.rear.disconnect();
    const list = this.idle.get(name);
    if (list) list.push(engine);
    else this.idle.set(name, [engine]);
  }

  dispose(): void {
    for (const list of this.idle.values()) for (const engine of list) engine.stop();
    this.idle.clear();
  }
}

export class Passer {
  /** Whom it follows, or null: then it falls silent, and after a moment it is free. */
  of: Passing | null = null;
  private free = 0;
  private name: EngineName | null = null;
  private engine: EngineSound | null = null;
  private readonly level: GainNode;
  private readonly air: BiquadFilterNode;
  private readonly side: StereoPannerNode;
  /** The noises of tyres: of vehicles that come, of those that go away, and the hiss of a wet road. */
  private readonly coming: Layer;
  private readonly going: Layer;
  private readonly wet: Layer;

  constructor(private readonly context: BaseAudioContext, into: AudioNode, private readonly shed: EngineShed, recordings: Recordings) {
    this.level = new GainNode(context, { gain: 0 });
    this.air = coarse(new BiquadFilterNode(context, { type: 'lowpass', frequency: 18000, Q: -3 }));
    this.side = new StereoPannerNode(context);
    this.air.connect(this.side).connect(into);
    this.level.connect(this.air);
    const layer = (name: string) => new Layer(context, this.air, () => recordings.get(name), { raw: true });
    this.coming = layer('traffic-coming');
    this.going = layer('traffic-going');
    this.wet = layer('traffic-wet');
  }

  /** Nothing of the last one can be heard any more. */
  get ready(): boolean {
    return !this.of && this.context.currentTime >= this.free;
  }

  follow(vehicle: Passing): void {
    this.putBack(); // the engine of the last one may still be here: who is free is asked before `sound` gives it back
    this.of = vehicle;
    vehicle.voice = this;
    this.name = vehicle.engine;
    if (!this.name) return;
    this.engine = this.shed.take(this.name);
    this.engine.front.connect(this.level);
    this.engine.rear.connect(this.level);
  }

  leave(): void {
    if (this.of) this.of.voice = null;
    this.of = null;
    this.free = this.context.currentTime + GONE;
    glide(this.level.gain, 0, this.context.currentTime, SMOOTH.gain);
  }

  /** `spared`: dB of the walls that traffic does not have to go through. */
  sound(ear: Ear, enclosed: number, spared: number, dt: number): void {
    const { of, context } = this;
    if (!of) {
      this.coming.set(0);
      this.going.set(0);
      this.wet.set(0);
      if (this.engine && this.ready) this.putBack();
      return;
    }
    const now = context.currentTime;
    const { place, state } = of;
    const pitch = TRAFFIC_TIRES.pitch[of.tyres] * place.pitch;
    const dry = ear.loop(of.tyreLevel + spared);
    this.engine?.set(state, dt);
    glide(this.level.gain, this.engine ? gainOf(of.engineLevel + spared - TRAFFIC.boom * enclosed + ear.gain - of.raw) : 0, now, SMOOTH.gain);
    this.coming.set(dry * Math.sqrt(of.bright), pitch);
    this.going.set(dry * Math.sqrt(1 - of.bright), pitch);
    this.wet.set(ear.loop(of.wetLevel + spared), pitch);
    glide(this.air.frequency, airLets(place.metres), now, SMOOTH.filter);
    glide(this.side.pan, pan(place.side, enclosed), now, SMOOTH.pan);
  }

  private putBack(): void {
    if (this.engine && this.name) this.shed.bring(this.name, this.engine);
    this.engine = null;
  }

  dispose(): void {
    this.leave();
    this.putBack();
    for (const layer of [this.coming, this.going, this.wet]) layer.dispose();
    this.side.disconnect();
  }
}
