/**
 * The engine of the player's vehicle. From the driver's seat it is all around. From outside it comes from two places, the engine in front and the end of the exhaust, so a camera behind the car hears another
 * sound than one in front of it.
 */
import { Vector3 } from 'three';
import { ENGINE_LOUDNESS } from '../../config/engineLoudness';
import { ENGINES } from '../../config/engineSounds';
import { OVER_ROAD, OWN, SMOOTH } from '../../config/sound';
import type { Vehicle } from '../../vehicles/Vehicle';
import { coarse, glide } from '../Desk';
import type { EngineState } from '../engine/EngineSpec';
import { loadEngines, type Engines, type EngineSound } from '../engine/EngineSound';
import { As, loudness } from '../engine/loudness';
import { airLets, blend, gainOf, insideEngine, insideRoad, locate, lost, outsideTyres, overRoad, pan, type Ear, type Place } from '../hearing';
import type { Heard, Voice, VoiceContext } from '../types';
import { back, mph } from './own';

/** One of the two places from which it is heard. */
class Mouth {
  readonly place: Place = { metres: OWN.near, side: 0, pitch: 1 };
  private readonly level: GainNode;
  private readonly side: StereoPannerNode;

  constructor(private readonly context: BaseAudioContext, into: AudioNode) {
    this.level = new GainNode(context, { gain: 0 });
    this.side = new StereoPannerNode(context);
    this.level.connect(this.side).connect(into);
  }

  /** From here on it is this sound that comes out. */
  take(sound: AudioNode): void {
    sound.connect(this.level);
  }

  set(gain: number, enclosed: number): void {
    const now = this.context.currentTime;
    glide(this.level.gain, gain, now, SMOOTH.gain);
    glide(this.side.pan, pan(this.place.side, enclosed) * (1 - enclosed), now, SMOOTH.pan);
  }
}

export class OwnEngine implements Voice {
  readonly ready: Promise<unknown>;
  private engines: Engines | null = null;
  private engine: EngineSound | null = null;
  private vehicle: Vehicle | null = null;
  private kind: 'car' | 'truck' = 'car';
  private readonly state: EngineState = { rpm: 0, load: 0, brake: 0, inside: 1, boost: -1, cut: 0 };
  private readonly front: Mouth;
  private readonly rear: Mouth;
  private readonly air: BiquadFilterNode;
  private readonly context: BaseAudioContext;
  private level = 0;
  /** Loudness of what the engine gives out as it is, LUFS. */
  private raw = 0;
  /** dB that the way to the ears takes off each of the two. */
  private frontWay = 0;
  private rearWay = 0;
  private dt = 0;

  constructor({ desk }: VoiceContext) {
    this.context = desk.context;
    this.air = coarse(new BiquadFilterNode(desk.context, { type: 'lowpass', frequency: 18000, Q: -3 }));
    this.air.connect(desk.buses.engine);
    this.front = new Mouth(desk.context, this.air);
    this.rear = new Mouth(desk.context, this.air);
    this.ready = loadEngines(desk.context).then((engines) => { this.engines = engines; });
  }

  listen(heard: Heard, dt: number): number {
    const { vehicle, enclosed, view } = heard;
    if (vehicle !== this.vehicle) this.change(vehicle);
    if (!this.engine) this.start();
    const { state, front, rear, kind } = this;
    this.dt = dt;
    const { rpm, load, brake, boost, cut } = vehicle.engineNote;
    this.find(heard, OWN[kind].engine, front.place);
    this.find(heard, OWN[kind].exhaust, rear.place);
    this.frontWay = lost(front.place.metres, view);
    this.rearWay = lost(rear.place.metres, view);
    state.rpm = rpm * (enclosed < 1 ? rear.place.pitch : 1);
    state.load = load;
    state.brake = brake;
    state.inside = enclosed;
    state.boost = vehicle.dash.truck ? boost : -1;
    state.cut = cut ? 1 : 0;

    const measured = ENGINE_LOUDNESS[KINDS[kind]];
    const real = loudness(measured, As.dBA, rpm, load, brake, 0);
    const speed = mph(heard);
    const work = Math.max(load, brake);
    const inside = overRoad(insideEngine(kind, rpm, load, brake), insideRoad(kind, speed), OVER_ROAD.seat[kind], work);
    // the free camera stands somewhere in the real world. Whoever follows the vehicle wants to hear its engine
    const outside = view === 'fly' ? real : overRoad(real + OWN[kind].louder, outsideTyres(kind, speed), OVER_ROAD.behind[kind], work);
    this.level = blend(inside, outside - (this.frontWay + this.rearWay) / 2 - back(heard), enclosed);
    this.raw = blend(loudness(measured, As.lufs, rpm, load, brake, 1), loudness(measured, As.lufs, rpm, load, brake, 0), enclosed);
    return this.level;
  }

  sound(ear: Ear): void {
    const { state, front, rear, vehicle } = this;
    if (!this.engine || !vehicle) return;
    this.engine.set(state, this.dt);
    // `level` holds the loss on the way already, as a mean of the two: each gets what it differs from that
    const even = this.level + ear.gain - this.raw;
    const mean = (this.frontWay + this.rearWay) / 2;
    const open = 1 - state.inside;
    front.set(gainOf(even + (mean - this.frontWay) * open), state.inside);
    rear.set(gainOf(even + (mean - this.rearWay) * open), state.inside);
    glide(this.air.frequency, state.inside > 0 ? 18000 : airLets(front.place.metres), this.context.currentTime, SMOOTH.filter);
  }

  dispose(): void {
    this.engine?.stop();
    this.engine = null;
    this.air.disconnect();
  }

  private change(vehicle: Vehicle): void {
    this.engine?.stop();
    this.engine = null;
    this.vehicle = vehicle;
    this.kind = vehicle.dash.truck ? 'truck' : 'car';
  }

  private start(): void {
    this.engine = this.engines?.make(ENGINES[KINDS[this.kind]], SEED) ?? null;
    if (!this.engine) return;
    this.front.take(this.engine.front);
    this.rear.take(this.engine.rear);
  }

  /** Where a point is for the ears that lies so far in front of the vehicle's centre of mass, metres. */
  private find({ ear, body }: Heard, ahead: number, out: Place): void {
    point.set(body.x + body.aheadX * ahead, body.y + body.aheadY * ahead, body.z + body.aheadZ * ahead);
    locate(ear, point, moves.set(body.vx, body.vy, body.vz), out);
  }
}

/** Which of the engines each vehicle has. */
const KINDS = { car: 'sedan', truck: 'truck' } as const;
const point = new Vector3();
const moves = new Vector3();
/** Any number: it only decides how the cylinders differ from one turn to the next. */
const SEED = 1;
