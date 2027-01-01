/** One voice of the sound, without a browser: a vehicle that drives along the real road, somebody who listens to it, and a list of everything that the voice has started. */
import { beforeAll, expect } from 'vitest';
import { ENCLOSED, OPEN_TOP } from '../../src/config/sound';
import type { RoadPath } from '../../src/map/RoadPath';
import { Desk } from '../../src/sound/Desk';
import { Ear, together } from '../../src/sound/hearing';
import type { Heard, Voice, VoiceContext } from '../../src/sound/types';
import type { TyreContact } from '../../src/vehicles/Vehicle';
import { features, loadRoad } from './helpers';
import { everyRecording, pretendAudio, PretendedContext, type Started } from './pretendedAudio';

export const MPH = 0.44704;
export let road: RoadPath;
beforeAll(async () => {
  pretendAudio();
  road = await loadRoad();
});

export type Changing<T> = { -readonly [K in keyof T]: T[K] };
export interface Stage { heard: Changing<Heard>; context: PretendedContext; started: Started[]; tyres: TyreContact[]; voice: Voice; ear: Ear; frame(dt?: number): number; run(seconds: number, each?: (t: number) => void): number; /** Everything else that is heard, dBA. */ total: number }

/** A vehicle in the lane at `s`, with somebody in the driver's seat, and one voice that listens to it. `trail`: it is one of the 4x4s. */
export function stage(make: (context: VoiceContext) => Voice, { truck = false, trail = null as 'suv' | 'open4x4' | null, s = 4600, mph = 0 } = {}): Stage {
  const context = new PretendedContext();
  const desk = new Desk(context as unknown as BaseAudioContext, {} as AudioNode);
  const axles = truck ? [3.5, -1.9, -3.2, -14, -15.2] : [1.4, -1.4];
  const tyres: TyreContact[] = axles.flatMap(() => [-0.8, 0.8].map(() => ({ touching: true, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, surface: 'asphalt' as const, width: 0.22, load: 4000, speed: 0, slide: 0, wet: 0, water: 0 })));
  desk.show(true);
  const offroad = {
    drive: '2H', shifting: false, descent: { on: false, holds: false, mph: 0 }, tires: { set: 'road', psi: 32, changing: false }, winch: { hooked: false, feet: 0, turns: null, load: 0 }, pitch: 0, roll: 0,
  };
  const open = trail === 'open4x4';
  const vehicle = {
    engineName: trail ?? (truck ? 'truck' : 'sedan'), open, upset: false, speed: mph * MPH, tyres, rolling: tyres, noises: [], glass: null, engineNote: { rpm: 700, load: 0, brake: 0, boost: 0 }, object: { quaternion: { x: 0, y: 0, z: 0, w: 1 } },
    outside: { headlights: 'off', wipers: 0, signal: 'off', flash: false, horn: false }, dash: { selector: 'D', lamps: { lowAir: false }, ...(truck ? { truck: { trailer: 'on' } } : {}), ...(trail ? { offroad } : {}) },
  };
  const now = { rain: 0, wind: [0, 0], sea: 1 };
  const heard = {
    view: 'seat', enclosed: open ? OPEN_TOP.seat : 1, away: 1, section: { road, features: features(), creeks: [], shoreDistance: () => -150 }, conditions: { now, lux: () => 50000 }, vehicle, traffic: [], crashes: [], otherBlows: [], scraping: { force: 0, speed: 0, what: 'other' },
    ear: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rightX: 1, rightZ: 0 }, body: { x: 0, y: 0, z: 0, aheadX: 0, aheadY: 0, aheadZ: 1, vx: 0, vy: 0, vz: 0 },
  } as unknown as Changing<Heard>;
  // in a closed car that is the same as `enclosed`
  Object.defineProperty(heard, 'aboard', { get: () => (open ? ENCLOSED[heard.view] : heard.enclosed) });
  const voice = make({ desk, recordings: everyRecording });
  const ear = new Ear();
  let at = s;
  const place = (): void => {
    const p = road.at(at);
    const { x, y, z } = road.offset(at, 1.8);
    Object.assign(heard.body, { x, y, z, aheadX: p.tx, aheadZ: p.tz });
    Object.assign(heard.ear, { x, y: y + 1.2, z, rightX: -p.tz, rightZ: p.tx });
    axles.forEach((ahead, k) => [-0.8, 0.8].forEach((side, i) => {
      const q = road.offset(at + ahead, 1.8 + side);
      Object.assign(tyres[k * 2 + i]!, { x: q.x, y: q.y, z: q.z, speed: Math.abs(vehicle.speed) });
    }));
  };
  place();
  const all: Stage = {
    heard, context, started: context.started, tyres, voice, ear, total: 55,
    frame(dt = 1 / 60) {
      context.currentTime += dt;
      at += vehicle.speed * dt;
      place();
      const level = voice.listen(heard, dt);
      expect(level, 'a loudness').not.toBeNaN();
      voice.sound(ear, together([all.total, level])); // as in Mix.ts
      vehicle.noises.length = 0;
      (heard.crashes as unknown[]).length = (heard.otherBlows as unknown[]).length = 0;
      return level;
    },
    run(seconds, each) {
      let level = -Infinity;
      for (let t = 0; t < seconds; t += 1 / 60) {
        each?.(t);
        level = all.frame();
      }
      return level;
    },
  };
  return all;
}
export const shots = (started: Started[]): Started[] => started.filter((q) => !q.loop);
/** Gain behind a source, at the moment, or the most that it ever was. */
export const loudness = ({ node }: Started, when: 'to' | 'most' = 'to'): number => {
  let gain = 1;
  for (let n: { outs: unknown[]; gain?: { to: number; most: number }; frequency?: unknown } | undefined = node; n; n = n.outs?.[0] as typeof n) if (n.gain && !n.frequency) gain *= n.gain[when];
  return gain;
};
