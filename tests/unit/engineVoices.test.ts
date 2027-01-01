/** The voices of the player's engine and of the traffic, without a browser: whom they let sound, how loud, how high and from where. */
import { Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { TRAFFIC } from '../../src/config/sound';
import type { TrafficModelId } from '../../src/config/trafficModels';
import { Desk } from '../../src/sound/Desk';
import { Ear, together } from '../../src/sound/hearing';
import type { Heard, Voice, VoiceContext } from '../../src/sound/types';
import { OwnEngine } from '../../src/sound/voices/OwnEngine';
import { PassingTraffic } from '../../src/sound/voices/PassingTraffic';
import type { TrafficVehicle } from '../../src/traffic/types';
import { everyRecording, Param, pretendAudio, PretendedContext } from './pretendedAudio';

/** Every engine that was made in the audio thread. */
const engines: { spec: { topRpm: number }; seed: number; parameters: Map<string, Param>; stopped: boolean }[] = [];
beforeAll(() => {
  pretendAudio();
  Object.assign(globalThis, {
    AudioWorkletNode: class {
      parameters = new Map(['rpm', 'load', 'brake', 'inside', 'boost', 'cut'].map((name) => [name, new Param(0)]));
      stopped = false;
      port = { postMessage: () => { this.stopped = true; } };
      spec: { topRpm: number };
      seed: number;
      constructor(_: unknown, __: string, { processorOptions: { spec, seed } }: { processorOptions: { spec: { topRpm: number }; seed: number } }) { this.spec = spec; this.seed = seed; engines.push(this); }
      connect(): void {}
      disconnect(): void {}
    },
  });
});

type Changing<T> = { -readonly [K in keyof T]: T[K] };
interface Rider extends Changing<TrafficVehicle> { z: number }
const MPH = 0.44704;

/** A car at `z` metres ahead of the ears on a straight road, `x` metres to their left, that drives with so many mph: below 0 toward them. */
function rider(id: number, model: TrafficModelId, z: number, mph: number, x = 3.6): Rider {
  const away = mph >= 0;
  return {
    id, model, paint: 0, plate: id, pulledBy: null, occupied: true, position: new Vector3(x, 0, z), quaternion: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), away ? 0 : Math.PI), velocity: new Vector3(0, 0, mph * MPH),
    speed: Math.abs(mph) * MPH, spin: 0, steer: 0, roll: 0, pitch: 0, twist: 0, brake: false, reverse: false, signal: 'off', flash: false, lights: 'day', horn: false, rpm: 1800, load: 0.3, presence: 1, z,
  };
}

async function stage(make: (context: VoiceContext) => Voice, truck = false) {
  engines.length = 0;
  const context = new PretendedContext();
  Object.assign(context, { audioWorklet: { addModule: async () => {} } });
  const desk = new Desk(context as unknown as BaseAudioContext, {} as AudioNode);
  const vehicle = { speed: 0, engineName: truck ? 'truck' : 'sedan', engineNote: { rpm: 2000, load: 0.5, brake: 0, boost: 0.4, cut: false }, dash: truck ? { truck: {} } : {} };
  const heard = {
    view: 'seat', enclosed: 1, /** the same in a closed car */ get aboard(): number { return (this as unknown as Heard).enclosed; }, away: 1, vehicle, traffic: [], conditions: { wet: 0 },
    ear: { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, rightX: -1, rightZ: 0 }, body: { x: 0, y: 0.5, z: 0, aheadX: 0, aheadY: 0, aheadZ: 1, vx: 0, vy: 0, vz: 0 },
  } as unknown as Changing<Heard>;
  const voice = make({ desk, recordings: everyRecording });
  await voice.ready;
  const ear = new Ear();
  const frame = (total = 50): number => {
    context.currentTime += 1 / 60;
    const level = voice.listen(heard, 1 / 60);
    expect(level).not.toBeNaN();
    voice.sound(ear, total);
    return level;
  };
  return { heard, voice, context, vehicle: vehicle as unknown as { speed: number; engineNote: Changing<Heard['vehicle']['engineNote']>; dash: object }, frame };
}
const knob = (engine: { parameters: Map<string, Param> }, name: string): number => engine.parameters.get(name)!.to;

describe('the engine of the player', () => {
  it('is told what the engine does, and is another one in the truck', async () => {
    const { heard, frame, vehicle } = await stage((c) => new OwnEngine(c));
    frame();
    expect(engines).toHaveLength(1);
    expect([knob(engines[0]!, 'rpm'), knob(engines[0]!, 'load'), knob(engines[0]!, 'inside'), knob(engines[0]!, 'boost')]).toEqual([2000, 0.5, 1, -1]);
    vehicle.engineNote.rpm = 3000;
    frame();
    expect(knob(engines[0]!, 'rpm')).toBe(3000);
    heard.vehicle = { speed: 0, engineName: 'truck', engineNote: { rpm: 1200, load: -1, brake: 1, boost: 0.7, cut: false }, dash: { truck: {} } } as unknown as Heard['vehicle'];
    frame();
    expect(engines[0]!.stopped).toBe(true);
    expect(engines[1]!.spec.topRpm).toBe(2100);
    expect([knob(engines[1]!, 'brake'), knob(engines[1]!, 'boost')]).toEqual([1, 0.7]);
  });
  it('gets louder with the pedal, and quieter with the distance: a little for whoever follows it, and much for somebody who stands somewhere', async () => {
    const { heard, frame, vehicle } = await stage((c) => new OwnEngine(c));
    const [half, full] = [0.5, 1].map((load) => { vehicle.engineNote.load = load; return frame(); });
    expect(full!).toBeGreaterThan(half! + 3);
    const from = (view: 'chase' | 'fly', z: number): number => { Object.assign(heard, { view, enclosed: 0 }); heard.ear.z = z; return frame(); };
    expect(from('chase', -8) - from('chase', -30)).toBeLessThan(4);
    expect(from('fly', -8) - from('fly', -30)).toBeGreaterThan(9);
  });
  it('is not drowned by tires and wind on the highway, unless the camera stands beside the road', async () => {
    const { heard, frame, vehicle } = await stage((c) => new OwnEngine(c));
    Object.assign(vehicle.engineNote, { rpm: 1600, load: -1 });
    const stands = frame();
    vehicle.speed = 60 * MPH;
    expect(frame()).toBeGreaterThan(stands + 5);
    Object.assign(heard, { view: 'chase', enclosed: 0 });
    heard.ear.z = -8;
    const follows = frame();
    Object.assign(heard, { view: 'fly' });
    expect(frame()).toBeLessThan(follows - 20);
  });
  it('is told when its limiter is at work, and beats by itself then', async () => {
    const { frame, vehicle } = await stage((c) => new OwnEngine(c));
    Object.assign(vehicle.engineNote, { rpm: 6700, load: 1 });
    const pulls = frame();
    expect(knob(engines[0]!, 'cut')).toBe(0);
    vehicle.engineNote.cut = true;
    expect(frame()).toBeCloseTo(pulls, 5);
    expect([knob(engines[0]!, 'load'), knob(engines[0]!, 'cut')]).toEqual([1, 1]);
  });
  it('is not counted twice while the engine brake lets go and the gearbox already gives fuel for the next gear', async () => {
    const { frame, vehicle } = await stage((c) => new OwnEngine(c), true);
    const at = (load: number, brake: number): number => { Object.assign(vehicle.engineNote, { rpm: 1900, load, brake }); return frame(); };
    expect(at(1, 2 / 3)).toBeLessThan(Math.max(at(1, 0), at(-1, 2 / 3)) + 1);
  });
  it('sounds higher when it comes to a camera beside the road than when it goes away', async () => {
    const { heard, frame } = await stage((c) => new OwnEngine(c));
    Object.assign(heard, { view: 'fly', enclosed: 0 });
    heard.body.vz = 25;
    heard.ear.z = 60;
    frame();
    const comes = knob(engines[0]!, 'rpm');
    heard.ear.z = -60;
    frame();
    expect(comes).toBeGreaterThan(2000 * 1.05);
    expect(knob(engines[0]!, 'rpm')).toBeLessThan(2000 * 0.95);
  });
});

describe('the traffic', () => {
  const open = async () => {
    const s = await stage((c) => new PassingTraffic(c));
    Object.assign(s.heard, { view: 'chase', enclosed: 0 });
    return s;
  };
  const running = (): number => engines.filter((engine) => knob(engine, 'rpm') > 0).length;

  it('gives a voice to the loudest, and never to more than there are', async () => {
    const { heard, frame } = await open();
    heard.traffic = Array.from({ length: 20 }, (_, k) => rider(k, 'suv', 10 + 8 * k, 40));
    frame();
    expect(running()).toBe(TRAFFIC.voices);
    expect(new Set(engines.map(({ seed }) => seed)).size, 'no two of them turn alike').toBe(TRAFFIC.voices);
  });
  it('is silent when nobody is there, and falls silent when everybody has gone', async () => {
    const { heard, frame } = await open();
    expect(frame()).toBeLessThan(-20);
    heard.traffic = [rider(1, 'pickup', 5, 40)];
    expect(frame()).toBeGreaterThan(60);
    heard.traffic = [];
    expect(frame()).toBeLessThan(-20);
  });
  it('goes on for all others when one of them has no place', async () => {
    const { heard, frame } = await open();
    const [lost, other] = [rider(1, 'suv-large', 5, 40), rider(2, 'pickup', 6, 40)];
    lost.position.x = lost.velocity.x = NaN;
    lost.quaternion.w = NaN;
    heard.traffic = [lost];
    expect(frame()).toBeLessThan(-20);
    heard.traffic = [lost, other];
    expect(frame()).toBeGreaterThan(60);
    expect(running()).toBe(1);
  });
  it('uses the engine of one who has gone for the next one of its kind, and lets it rest in between', async () => {
    const { heard, frame, context } = await open();
    for (let id = 1; id < 12; id++) {
      heard.traffic = [rider(id, 'suv', 5, 40)];
      frame();
      expect(running()).toBe(1);
      heard.traffic = [];
      frame();
      context.currentTime += 1;
      frame();
      expect(running()).toBe(0);
    }
    expect(engines).toHaveLength(1);
  });
  it('loses no engine in minutes of dense traffic: one that nobody turns off would drone on for ever', async () => {
    const { heard, voice, context } = await open();
    const ear = new Ear();
    const models: TrafficModelId[] = ['hatch', 'suv', 'pickup', 'motorcycle', 'camper', 'box-truck', 'semi'];
    const cars: Rider[] = [];
    const step = 1 / 30;
    let met = 0;
    for (let k = 0; k < 300 / step; k++) {
      context.currentTime += step;
      if (k % 55 === 0) cars.push(rider(k, models[met++ % models.length]!, -220, 36 + (met % 5) * 3));
      if (k % 70 === 0) cars.push(rider(k + 0.5, models[(met * 3) % models.length]!, 220, -45));
      for (const v of cars) v.position.z += v.velocity.z * step;
      heard.traffic = cars.filter(({ position }) => Math.abs(position.z) <= 220);
      heard.enclosed = Math.floor(k / 200) % 2; // the player looks from inside and from outside
      voice.sound(ear, together([55, voice.listen(heard, step)]));
    }
    expect(met).toBeGreaterThan(150);
    heard.traffic = [];
    for (let k = 0; k < 60; k++) { context.currentTime += step; voice.listen(heard, step); voice.sound(ear, 55); }
    expect(running()).toBe(0);
    expect(engines.length, 'one that has become free serves the next one').toBeLessThan(models.length * 6);
  });
  it('sounds higher and brighter while it comes than when it goes, and louder', async () => {
    const { heard, frame } = await open();
    heard.traffic = [rider(1, 'suv', 40, -50)];
    const comes = [frame(), knob(engines[0]!, 'rpm')] as const;
    heard.traffic = [rider(1, 'suv', -40, -50)];
    const goes = [frame(), knob(engines[0]!, 'rpm')] as const;
    expect(comes[1]).toBeGreaterThan(1800 * 1.05);
    expect(goes[1]).toBeLessThan(1800 * 0.96);
    expect(comes[0] - goes[0]).toBeGreaterThan(4);
  });
  it('is loudest beside the ears, and a truck is louder than a car', async () => {
    const at = async (model: TrafficModelId, z: number): Promise<number> => {
      const { heard, frame } = await open();
      heard.traffic = [rider(1, model, z, -50)];
      return frame();
    };
    const [far, near, gone, truck] = [await at('suv', 80), await at('suv', 0), await at('suv', -80), await at('semi', 0)];
    expect(near).toBeGreaterThan(Math.max(far, gone) + 15);
    expect(truck).toBeGreaterThan(near + 6);
  });
  it('stays outside of a closed cabin', async () => {
    const { heard, frame } = await open();
    heard.traffic = [rider(1, 'suv', 0, -50)];
    const outside = frame();
    heard.enclosed = 1;
    expect(outside - frame()).toBeGreaterThan(18);
  });
  it('makes no sound where somebody has parked and switched the engine off', async () => {
    const { heard, frame } = await open();
    const parked = rider(1, 'van', 5, 0);
    parked.rpm = 0;
    heard.traffic = [parked];
    expect(frame()).toBeLessThan(-20);
    parked.rpm = 700;
    expect(frame()).toBeGreaterThan(35);
  });
  it('comes up out of nothing where somebody appears bit by bit', async () => {
    const { heard, frame } = await open();
    const ghost = rider(1, 'suv', 30, 40);
    heard.traffic = [ghost];
    const there = frame();
    ghost.presence = 0.1;
    expect(there - frame()).toBeCloseTo(20, 0);
  });
});
