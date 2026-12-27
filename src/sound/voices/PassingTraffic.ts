/**
 * Everybody else on the road: the engines and the tyres of those that are the loudest at the ear. How loud somebody is, how high it sounds and from which side it comes follows from where it is and how it
 * moves; the walls of the cabin are up to the desk.
 */
import { Vector3 } from 'three';
import { ENGINE_LOUDNESS } from '../../config/engineLoudness';
import { OWN, SHELL, TRAFFIC, TRAFFIC_SOUNDS, TRAFFIC_TIRES, type TyreKind } from '../../config/sound';
import { TRAFFIC_MODELS } from '../../config/trafficModels';
import { clamp, MPS_TO_MPH } from '../../core/math';
import type { TrafficVehicle } from '../../traffic/types';
import { loadEngines } from '../engine/EngineSound';
import { As, loudness } from '../engine/loudness';
import { audible, choose, locate, overGround, pan, passingTyres, together, type Ear, type Place } from '../hearing';
import { Layer } from '../Layer';
import type { Heard, Voice, VoiceContext } from '../types';
import { kindOf } from './own';
import { EngineShed, Passer, type Passing } from './Passer';

/** While some fall silent others are heard already: so many voices more than vehicles. */
const SPARE = 2;
const NOTHING = -200;
/** More engines than this at once are too much for any computer, whatever the settings say. */
const MOST = 16;

export class PassingTraffic implements Voice {
  readonly ready: Promise<unknown>;
  private shed: EngineShed | null = null;
  private readonly passers: Passer[] = [];
  /** How many are heard at the same time. */
  private most: number = TRAFFIC.voices;
  private readonly known = new Map<number, Passing>();
  private readonly near: Passing[] = [];
  private readonly loudest: Passing[] = [];
  private readonly levels: number[] = [];
  private frame = 0;
  private enclosed = 0;
  /** dB of the walls that all of them are spared (TRAFFIC.inside). */
  private spared = 0;
  private dt = 0;
  /** The air that tall vehicles push aside, all of them together: dBA in the open, and from which side most of it comes. */
  private readonly gust: Layer;
  private gustLevel = NOTHING;
  private gustSide = 0;
  /** All that was heard in the last frame, dBA at the ear. */
  private background = 0;

  constructor({ desk: { context, buses }, recordings }: VoiceContext) {
    this.gust = new Layer(context, buses.traffic, () => recordings.get('traffic-gust'), { pan: true });
    this.ready = loadEngines(context).then((engines) => {
      this.shed = new EngineShed(engines);
      this.most = Math.min(MOST, engines.loops ? TRAFFIC.voicesOfLoops : TRAFFIC.voices);
      for (let k = 0; k < this.most + SPARE; k++) this.passers.push(new Passer(context, buses.traffic, this.shed, recordings));
    });
  }

  listen(heard: Heard, dt: number): number {
    const { near, loudest, levels, known } = this;
    this.frame++;
    this.dt = dt;
    this.enclosed = heard.enclosed;
    this.spared = TRAFFIC.inside[kindOf(heard)] * heard.enclosed;
    near.length = levels.length = 0;
    this.gustLevel = NOTHING;
    for (const vehicle of heard.traffic) {
      if (!audible(vehicle)) continue;
      const passing = known.get(vehicle.id) ?? this.meet(vehicle);
      passing.seen = this.frame;
      this.judge(passing, vehicle, heard);
      near.push(passing);
    }
    for (const passing of known.values()) {
      if (passing.seen === this.frame) continue;
      passing.voice?.leave();
      known.delete(passing.id);
    }
    // what is as loud out there as all of the rest in here
    const wall = SHELL.whole * heard.enclosed - this.spared;
    choose(near, this.background + wall, this.most, loudest);
    for (const passer of this.passers) if (passer.of && !loudest.includes(passer.of)) passer.leave();
    for (const passing of loudest) {
      if (!passing.voice) this.free()?.follow(passing);
      if (passing.voice) levels.push(passing.level - wall);
    }
    levels.push(this.gustLevel - TRAFFIC.gust.wall * heard.enclosed + this.spared);
    return together(levels);
  }

  sound(ear: Ear, total: number): void {
    this.background = total;
    const { spared } = this;
    for (const passer of this.passers) passer.sound(ear, this.enclosed, spared, this.dt);
    this.gust.set(ear.loop(this.gustLevel + spared), 1, pan(this.gustSide, this.enclosed));
  }

  dispose(): void {
    for (const passer of this.passers) passer.dispose();
    this.passers.length = 0;
    this.gust.dispose();
    this.shed?.dispose();
  }

  private free(): Passer | undefined {
    for (const passer of this.passers) if (passer.ready) return passer;
    return undefined;
  }

  /** Somebody has come. */
  private meet({ id, model }: TrafficVehicle): Passing {
    const { engine, tires } = TRAFFIC_SOUNDS[model];
    const passing: Passing = {
      id, engine, tyres: tires, level: NOTHING, tyreLevel: NOTHING, bright: 0, wetLevel: NOTHING, engineLevel: NOTHING, raw: 0,
      state: { rpm: 0, load: 0, brake: 0, inside: 0, boost: -1, cut: 0 }, place: { metres: 1000, side: 0, pitch: 1 }, voice: null, seen: 0,
    };
    this.known.set(id, passing);
    return passing;
  }

  /** How loud somebody is, and from where that comes. */
  private judge(out: Passing, vehicle: TrafficVehicle, { ear, conditions }: Heard): void {
    const { model, position, quaternion, velocity, speed, rpm, load, presence } = vehicle;
    const { length, ahead } = TRAFFIC_MODELS[model];
    const { engine, tires, louder = 0 } = TRAFFIC_SOUNDS[model];
    // a long vehicle is as near as the part of it that is nearest
    along.set(0, 0, 1).applyQuaternion(quaternion);
    const part = clamp(toEar.copy(ear).sub(position).dot(along), ahead - length, ahead);
    nearest.copy(position).addScaledVector(along, part);
    // 1 for somebody straight in front of it, -1 behind it
    const front = toEar.copy(ear).sub(nearest).normalize().dot(along);
    nearest.y += UP;
    const { metres } = locate(ear, nearest, velocity, out.place);
    const way = overGround(metres) - (presence < 1 ? 20 * Math.log10(Math.max(presence, 1e-3)) : 0);
    const mph = Math.abs(speed) * MPS_TO_MPH;
    out.bright = (0.5 + 0.5 * front) * TRAFFIC_TIRES.bright[tires];
    const horn = front > 0 ? TRAFFIC.horn[0] * front : -TRAFFIC.horn[1] * front;
    out.tyreLevel = mph < STANDS ? NOTHING : passingTyres(tires, mph, metres) + horn - way;
    out.wetLevel = out.tyreLevel + (conditions.wet > 0 ? TRAFFIC.wet + 20 * Math.log10(conditions.wet) : NOTHING);
    this.blow(tires, mph, out.place);
    out.engineLevel = NOTHING;
    if (engine && rpm > 0) {
      out.engineLevel = loudness(ENGINE_LOUDNESS[engine], As.dBA, rpm, load, 0, 0) + louder - way - 20 * Math.log10(Math.max(metres, TRAFFIC.nearest) / OWN.near);
      out.raw = loudness(ENGINE_LOUDNESS[engine], As.lufs, rpm, load, 0, 0);
    }
    out.state.rpm = rpm * out.place.pitch;
    out.state.load = load;
    out.level = 10 * Math.log10(10 ** (out.tyreLevel / 10) + 10 ** (out.wetLevel / 10) + 10 ** (out.engineLevel / 10));
  }

  /** Adds the air that somebody pushes aside. */
  private blow(tires: TyreKind, mph: number, { metres, side }: Place): void {
    const { at, meters, fades, perTen } = TRAFFIC.gust;
    if (!at[tires] || mph < STANDS) return;
    const level = at[tires] + perTen * Math.log10(mph / 55) - fades * Math.max(0, Math.log2(metres / meters));
    if (level > this.gustLevel) this.gustSide = side;
    this.gustLevel = 10 * Math.log10(10 ** (level / 10) + 10 ** (this.gustLevel / 10));
  }
}

/** Height above the road from which the sound comes, metres; and slower than this, mph, tyres are silent. */
const UP = 0.5;
const STANDS = 1;
const along = new Vector3();
const toEar = new Vector3();
const nearest = new Vector3();
