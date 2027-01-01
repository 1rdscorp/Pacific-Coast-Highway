/** The voices around the driver, without a browser: what they start, when, and how loud they say they are. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { SHELL, STORED } from '../../src/config/sound';
import { CRASHES, HORNS, JOINTS, LOUDEST, STRIP } from '../../src/config/voices';
import { Desk } from '../../src/sound/Desk';
import { Ear, heard as played, insideTyres, together, used } from '../../src/sound/hearing';
import type { Heard, Voice, VoiceContext } from '../../src/sound/types';
import { AirBrakeSounds } from '../../src/sound/voices/AirBrakeSounds';
import { Animals } from '../../src/sound/voices/Animals';
import { Bumps } from '../../src/sound/voices/Bumps';
import { blowLevel, blowPlayed, CrashSounds } from '../../src/sound/voices/CrashSounds';
import { Horns } from '../../src/sound/voices/Horns';
import { Levers } from '../../src/sound/voices/Levers';
import { Rain } from '../../src/sound/voices/Rain';
import { Sea } from '../../src/sound/voices/Sea';
import { Signals } from '../../src/sound/voices/Signals';
import { Tyres } from '../../src/sound/voices/Tyres';
import { Wind } from '../../src/sound/voices/Wind';
import { WiperBlades } from '../../src/sound/voices/WiperBlades';
import type { RoadPath } from '../../src/map/RoadPath';
import type { Noise, TyreContact } from '../../src/vehicles/Vehicle';
import { LOOK } from '../../src/world/road/roadLook';
import { features, loadRoad } from './helpers';
import { everyRecording, pretendAudio, PretendedContext, type Started } from './pretendedAudio';

const MPH = 0.44704;
let road: RoadPath;
beforeAll(async () => {
  pretendAudio();
  road = await loadRoad();
});

type Changing<T> = { -readonly [K in keyof T]: T[K] };
interface Stage { heard: Changing<Heard>; context: PretendedContext; started: Started[]; tyres: TyreContact[]; voice: Voice; ear: Ear; frame(dt?: number): number; run(seconds: number, each?: (t: number) => void): number; /** Everything else that is heard, dBA. */ total: number }

/** A vehicle in the lane at `s`, with somebody in the driver's seat, and one voice that listens to it. */
function stage(make: (context: VoiceContext) => Voice, { truck = false, s = 4600, mph = 0 } = {}): Stage {
  const context = new PretendedContext();
  const desk = new Desk(context as unknown as BaseAudioContext, {} as AudioNode);
  const axles = truck ? [3.5, -1.9, -3.2, -14, -15.2] : [1.4, -1.4];
  const tyres: TyreContact[] = axles.flatMap(() => [-0.8, 0.8].map(() => ({ touching: true, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, surface: 'asphalt' as const, width: 0.22, load: 4000, speed: 0, slide: 0, wet: 0, water: 0 })));
  desk.show(true);
  const vehicle = {
    speed: mph * MPH, tyres, rolling: tyres, noises: [], glass: null, engineNote: { rpm: 700, load: 0, brake: 0, boost: 0 }, object: { quaternion: { x: 0, y: 0, z: 0, w: 1 } },
    outside: { headlights: 'off', wipers: 0, signal: 'off', flash: false, horn: false }, dash: { selector: 'D', lamps: { lowAir: false }, ...(truck ? { truck: { trailer: 'on' } } : {}) },
  };
  const now = { rain: 0, wind: [0, 0], sea: 1 };
  const heard = {
    view: 'seat', enclosed: 1, away: 1, section: { road, features: features(), shoreDistance: () => -150 }, conditions: { now, lux: () => 50000 }, vehicle, traffic: [], crashes: [], otherBlows: [], scraping: { force: 0, speed: 0 },
    ear: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rightX: 1, rightZ: 0 }, body: { x: 0, y: 0, z: 0, aheadX: 0, aheadY: 0, aheadZ: 1, vx: 0, vy: 0, vz: 0 },
  } as unknown as Changing<Heard>;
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
      Object.assign(tyres[k * 2 + i]!, { x: q.x, y: q.y, z: q.z, speed: vehicle.speed });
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
const shots = (started: Started[]): Started[] => started.filter((q) => !q.loop);
/** Gain behind a source, at the moment, or the most that it ever was. */
const loudness = ({ node }: Started, when: 'to' | 'most' = 'to'): number => {
  let gain = 1;
  for (let n: { outs: unknown[]; gain?: { to: number; most: number }; frequency?: unknown } | undefined = node; n; n = n.outs?.[0] as typeof n) if (n.gain && !n.frequency) gain *= n.gain[when];
  return gain;
};

describe('tires', () => {
  const at = (mph: number, change?: (t: TyreContact) => void, options = {}): number => {
    const s = stage((c) => new Tyres(c), { mph, ...options });
    s.tyres.forEach((t) => change?.(t));
    return s.run(0.2);
  };
  it('are louder the faster they roll, by 10 dB for twice the speed', () => {
    expect(at(60) - at(30)).toBeGreaterThan(8);
    expect(at(60) - at(30)).toBeLessThan(13);
    expect(at(55)).toBeGreaterThan(58);
    expect(at(55)).toBeLessThan(65);
    expect(at(0)).toBeLessThan(10);
    expect(at(55, undefined, { truck: true })).toBeGreaterThan(at(55) + 4);
  });
  it('tell gravel, a bridge and a wet road from dry asphalt', () => {
    const dry = at(40);
    expect(at(40, (t) => { t.surface = 'gravel'; }) - dry).toBeGreaterThan(6);
    expect(at(40, (t) => { t.surface = 'concrete'; }) - dry).toBeGreaterThan(1);
    const wet = at(40, (t) => { t.wet = 1; });
    expect(wet - dry).toBeGreaterThan(2);
    expect(wet - dry).toBeLessThan(5);
    expect(at(40, (t) => { t.wet = 1; t.water = 4; })).toBeGreaterThan(wet + 2);
  });
  it('of a trailer that was left on gravel are not heard any more, on whatever the tractor drives', () => {
    const s = stage((c) => new Tyres(c), { mph: 40, truck: true });
    const bumps = stage((c) => new Bumps(c), { mph: 40, truck: true });
    for (const { tyres } of [s, bumps]) for (const t of tyres.slice(6)) t.surface = 'gravel';
    s.run(0.5);
    bumps.run(3);
    const gravel = s.started.find((q) => q.name === 'gravel')!;
    expect(loudness(gravel)).toBeGreaterThan(0);
    expect(bumps.started.length).toBeGreaterThan(0);
    for (const { heard, tyres } of [s, bumps]) Object.assign(heard.vehicle, { rolling: tyres.slice(0, 6) }); // as Truck.ts does when it lets go of its trailer
    bumps.started.length = 0;
    s.run(0.1);
    bumps.run(5);
    expect(loudness(gravel)).toBe(0);
    expect(bumps.started).toEqual([]);
  });
  it('squeal when they slide on a dry road, and not when they only work hard, nor in the wet', () => {
    const names = (slide: number, wet = 0): string[] => {
      const s = stage((c) => new Tyres(c), { mph: 40 });
      s.tyres.forEach((t) => Object.assign(t, { slide, wet }));
      s.run(0.3);
      return s.started.map((q) => q.name);
    };
    expect(names(0.4)).not.toContain('tire-squeal');
    expect(names(3)).toContain('tire-squeal');
    expect(names(3)).not.toContain('tire-skid');
    expect(names(40 * MPH)).toContain('tire-skid');
    expect(names(3, 1)).not.toContain('tire-squeal');
  });
});

describe('wind, rain and the sea', () => {
  it('the wind grows faster than anything else, and head wind makes it louder', () => {
    const at = (mph: number, south = 0): number => {
      const s = stage((c) => new Wind(c), { mph });
      const p = road.at(4600);
      Object.assign(s.heard.conditions.now, { wind: [-p.tx * south, -p.tz * south] });
      let sum = 0;
      s.run(8, () => { sum += s.frame(); });
      return sum / 481;
    };
    expect(at(60) - at(30)).toBeGreaterThan(14);
    expect(at(45, 8) - at(45, -8)).toBeGreaterThan(4);
  });
  it('rain is louder the more of it falls and the faster one drives into it, and stops without rain', () => {
    const at = (rain: number, mph: number): number => {
      const s = stage((c) => new Rain(c), { mph });
      s.heard.conditions.now.rain = rain;
      return s.run(0.1);
    };
    expect(at(0, 50)).toBe(-Infinity);
    expect(at(6, 0)).toBeGreaterThan(50);
    expect(at(12, 0)).toBeGreaterThan(at(6, 0) + 3);
    expect(at(6, 55)).toBeGreaterThan(at(6, 0) + 3);
  });
  it('the sea is heard in the cabin, and much better outside', () => {
    const s = stage((c) => new Sea(c));
    Object.assign(s.heard.section, { shoreDistance: (x: number) => s.heard.body.x - 120 - x });
    const inside = s.run(1);
    s.heard.enclosed = 0;
    const outside = s.run(1);
    expect(inside).toBeGreaterThan(40);
    expect(outside - inside).toBeGreaterThan(7);
    const fast = stage((c) => new Sea(c), { mph: 45 });
    Object.assign(fast.heard.section, { shoreDistance: (x: number) => fast.heard.body.x - 120 - x });
    expect(fast.run(1), 'the vehicle must not drown it').toBeGreaterThan(inside + 4);
  });
});

describe('bumps', () => {
  const thumps = (truck: boolean, fps: number): number[] => {
    const bridge = features().bridges[0]!;
    const s = stage((c) => new Bumps(c), { truck, s: bridge.s0 - 6, mph: 40 });
    for (let t = 0; t < 0.6; t += 1 / fps) s.frame(1 / fps);
    return shots(s.started).filter((q) => q.stopped === Infinity && q.name !== 'tire-knock').map((q) => q.at);
  };
  it('one for each axle at the end of a bridge, as far apart in time as the axles are on the road, whatever the frame rate', () => {
    for (const fps of [60, 15]) {
      const [front, rear, ...more] = thumps(false, fps);
      expect(more).toEqual([]);
      expect(rear! - front!, `${fps} frames a second`).toBeCloseTo(2.8 / (40 * MPH), 2);
    }
    expect(thumps(true, 60).length).toBeGreaterThanOrEqual(3);
  });
  it('the slabs between them are softer, and off the bridge there is nothing', () => {
    expect(JOINTS.slabs.inside).toBeLessThan(JOINTS.ends.inside);
    const s = stage((c) => new Bumps(c), { s: 4600, mph: 50 });
    s.run(3);
    expect(s.started).toEqual([]);
  });
  it('grass throws the wheels about, and asphalt does not', () => {
    const s = stage((c) => new Bumps(c), { mph: 25 });
    s.run(2);
    expect(s.started).toEqual([]);
    for (const t of s.tyres) t.surface = 'grass';
    s.run(3);
    const bass = s.started.filter((q) => q.name.startsWith('bump'));
    expect(bass.length).toBeGreaterThan(3);
    expect(bass.length).toBeLessThan(20);
    // what small loudspeakers do not play of it has a knock with it, at the same moment
    expect(s.started.filter((q) => q.name === 'tire-knock').map((q) => q.at)).toEqual(bass.map((q) => q.at));
  });
  /** Rolls along at 50 mph with the middle of the first tyre so far from the middle of the road, metres, and gives how loud the strip is, dB compared with the tyres. */
  const strip = (d: number, truck = false): { over: number; started: Started[] } => {
    const s = stage((c) => new Bumps(c), { mph: 50, truck });
    let first = true; // of the tyres that are looked at in a frame, after the vehicle itself
    const locate = (x: number, z: number, reach?: number) => {
      const at = road.locate(x, z, reach)!;
      if (reach === undefined) { first = true; return { ...at, d: 1 }; }
      if (!first) return at;
      first = false;
      return { ...at, d };
    };
    Object.assign(s.heard.section, { road: Object.assign(Object.create(road), { locate }) });
    return { over: s.run(0.1) - insideTyres(truck ? 'truck' : 'car', 50), started: s.started };
  };
  it('the strip in the middle of the road hums under a tyre that drifts across it, where one sees the dents and not beside them', () => {
    const touches = LOOK.rumble.wide / 2 + 0.22 / 2;
    expect(strip(0.1).over).toBeGreaterThan(5);
    expect(strip(0.1).started.map((q) => q.name)).toEqual(['rumble-strip']);
    for (const side of [-1, 1]) {
      expect(strip(side * (touches - 0.02)).over).toBeGreaterThan(5);
      expect(strip(side * (touches + 0.02)).over).toBe(-Infinity);
    }
    expect(STRIP.every, 'one hears as many dents as one sees').toBe(LOOK.rumble.every);
  });
  it('that is softer in the cab of the truck, whose left wheels often run there in bends', () => {
    // two of four tyres of the car would be on it, and one of ten of the truck
    const share = 10 * Math.log10(4 / 10);
    expect(strip(0, true).over - share).toBeLessThan(strip(0).over - 4);
    expect(strip(0, true).over).toBeGreaterThan(-6);
  });
});

describe('what the driver switches', () => {
  it('the turn signal clicks with its lamps: once when they come on, once when they go out', () => {
    const s = stage((c) => new Signals(c));
    const { outside } = s.heard.vehicle;
    s.run(0.5);
    expect(s.started).toEqual([]);
    outside.signal = 'left';
    for (let k = 0; k < 3; k++) {
      outside.flash = true;
      s.run(0.3);
      outside.flash = false;
      s.run(0.3);
    }
    expect(s.started.map((q) => q.name)).toEqual(['signal-on', 'signal-lever', 'signal-off', 'signal-on', 'signal-off', 'signal-on', 'signal-off']);
  });
  it('from behind the clicks are there too, softer, and without the lever, however long the vehicle is; the free camera hears them only close by', () => {
    const s = stage((c) => new Signals(c));
    const { outside } = s.heard.vehicle;
    s.run(0.1);
    outside.flash = true;
    s.frame();
    Object.assign(s.heard, { view: 'chase', enclosed: 0, away: 30 });
    outside.flash = false;
    outside.signal = 'right';
    s.frame();
    expect(s.started.map((q) => q.name)).toEqual(['signal-on', 'signal-off']);
    expect(loudness(s.started[1]!)).toBeLessThan(loudness(s.started[0]!));
    Object.assign(s.heard, { view: 'fly', away: 60 });
    outside.flash = true;
    s.frame();
    expect(s.started).toHaveLength(2);
    s.heard.away = 10;
    outside.flash = false;
    s.frame();
    expect(s.started).toHaveLength(3);
  });
  it('a switch clicks when the driver presses it, and not when lamps and wipers look after themselves', () => {
    const s = stage((c) => new Signals(c));
    const { outside } = s.heard.vehicle;
    s.run(0.1);
    for (const lamps of ['low', 'high', 'low', 'off'] as const) {
      outside.headlights = lamps;
      outside.wipers = lamps === 'high' ? 2 : 0;
      s.run(0.3);
    }
    expect(s.started).toEqual([]);
    (s.heard.vehicle.noises as { what: Noise; strength: number }[]).push({ what: 'switch', strength: 1 });
    s.run(0.3);
    expect(s.started.map((q) => q.name)).toEqual(['signal-lever']);
  });
  it('the buzzer warns of low air only in the cab', () => {
    const s = stage((c) => new Signals(c), { truck: true });
    s.heard.vehicle.dash.lamps.lowAir = true;
    s.frame();
    expect(s.started.map((q) => q.name)).toEqual(['buzzer']);
    expect(loudness(s.started[0]!)).toBeGreaterThan(0);
    s.heard.enclosed = 0;
    s.frame();
    expect(loudness(s.started[0]!)).toBe(0);
  });
  it('the horn blows for as long as it is held, with two notes, and the truck has another one', () => {
    for (const truck of [false, true]) {
      const s = stage((c) => new Horns(c), { truck });
      s.run(0.1);
      expect(s.started).toEqual([]);
      s.heard.vehicle.outside.horn = true;
      s.run(1);
      expect(s.started).toHaveLength(2);
      expect(s.started.every((q) => q.stopped === Infinity)).toBe(true);
      s.heard.vehicle.outside.horn = false;
      s.frame();
      expect(s.started.every((q) => q.stopped < s.context.currentTime + 0.5)).toBe(true);
    }
  });
  it('others have horns of their own, no more than three at once', () => {
    const s = stage((c) => new Horns(c));
    const others = Array.from({ length: 5 }, (_, k) => ({ id: k, model: k % 2 ? 'semi' : 'hatch', plate: k * 7919, horn: true, position: { x: s.heard.body.x + 20, y: 0, z: s.heard.body.z }, velocity: { x: 0, y: 0, z: 0 } }));
    Object.assign(s.heard, { traffic: others });
    s.run(0.5);
    expect(s.started).toHaveLength(6);
    for (const v of others) v.horn = false;
    s.frame();
    expect(s.started.every((q) => q.stopped < Infinity)).toBe(true);
  });
  it('somebody who honks close by is heard from the driver\'s seat as well as from outside, and nobody hurts the ears', () => {
    /** How far a horn stands above everything else at the ear, dB, and its loudness there, LUFS. */
    const heard = (model: string, metres: number, enclosed: number, total: number): [over: number, lufs: number] => {
      const s = stage((c) => new Horns(c));
      s.total = total;
      const { x, y, z, aheadX, aheadZ } = s.heard.body;
      Object.assign(s.heard, { enclosed, traffic: [{ id: 1, model, plate: 0, horn: true, position: { x: x - aheadX * metres, y, z: z - aheadZ * metres }, velocity: { x: 0, y: 0, z: 0 } }] });
      const ear = new Ear();
      ear.jump(total, 0);
      s.frame();
      s.voice.sound(ear, total);
      // most of a horn lies between 500 and 1,000 Hz: that is what the walls of the cabin (Desk.ts) take off on its way
      const walls = ((SHELL.loss[3]! + SHELL.loss[4]!) / 2) * enclosed;
      const lufs = STORED + 20 * Math.log10(loudness(s.started[0]!)) - walls;
      return [lufs - (total + ear.gain), lufs];
    };
    for (const enclosed of [0, 1]) {
      expect(heard('suv', 10, enclosed, 48)[0], 'behind a car that stands').toBeGreaterThan(7);
      expect(heard('suv', 10, enclosed, 48)[0]).toBeLessThan(HORNS.over + 3);
      expect(heard('suv', 15, enclosed, 62)[0], 'at 45 mph').toBeGreaterThan(4);
      expect(heard('suv', 250, enclosed, 62)[0], 'far away').toBeLessThan(0);
      expect(heard('semi', 3, enclosed, 95)[1]).toBeLessThan(LOUDEST + 1.5);
    }
  });
  it('the wipers knock twice for every wipe, at both ends', () => {
    const s = stage((c) => new WiperBlades(c));
    const wipers = { share: 0 };
    Object.assign(s.heard.vehicle, { glass: { wipers } });
    s.heard.conditions.now.rain = 6;
    s.run(4, (t) => { wipers.share = 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / 1.33); });
    expect(shots(s.started).map((q) => q.name)).toEqual(['wiper-1', 'wiper-2', 'wiper-1', 'wiper-2', 'wiper-1', 'wiper-2']);
  });
});

describe('noises of the vehicles', () => {
  const after = (make: (context: VoiceContext) => Voice, truck: boolean, what: string, strength = 1): Started[] => {
    const s = stage(make, { truck });
    s.frame();
    (s.heard.vehicle.noises as { what: string; strength: number }[]).push({ what, strength });
    s.frame();
    return s.started;
  };
  it('air: a hard stop blows longer and louder than a soft one, and the car has none', () => {
    const [soft, hard] = [0.1, 1].map((strength) => after((c) => new AirBrakeSounds(c), true, 'brakeAir', strength)[0]!);
    expect(loudness(hard!, 'most')).toBeGreaterThan(loudness(soft!, 'most') * 1.8);
    expect(hard!.stopped).toBeGreaterThan(soft!.stopped + 0.3);
    expect(after((c) => new AirBrakeSounds(c), true, 'parkingBrakeOn').map((q) => q.name)).toContain('signal-lever');
    expect(after((c) => new AirBrakeSounds(c), true, 'airDryer')).toHaveLength(2);
    expect(after((c) => new AirBrakeSounds(c), false, 'parkingBrakeOn')).toEqual([]);
  });
  it('air: a light touch of the brake only hisses', () => {
    expect(after((c) => new AirBrakeSounds(c), true, 'brakeAir', 0.2)[0]!.name).toBe('air-hiss');
    expect(after((c) => new AirBrakeSounds(c), true, 'brakeAir', 0.8)[0]!.name).toMatch(/^air-burst/);
  });
  it('levers, gears and jaws', () => {
    expect(after((c) => new Levers(c), false, 'lever').map((q) => q.name)).toEqual(['lever-car-1']);
    expect(after((c) => new Levers(c), true, 'lever').map((q) => q.name)).toEqual(['lever-truck']);
    expect(after((c) => new Levers(c), true, 'coupled').map((q) => q.name)).toEqual(['coupling-latch']);
    expect(after((c) => new Levers(c), false, 'parkingBrakeOn')).toHaveLength(1);
    expect(after((c) => new Levers(c), true, 'parkingBrakeOn')).toEqual([]); // that is air
  });
});

describe('crashes', () => {
  const blow = (energy: number, what = 'traffic'): Started[] => {
    const s = stage((c) => new CrashSounds(c), { mph: 20 });
    s.frame();
    Object.assign(s.heard, { crashes: [{ what, energy, closing: 5, deltaV: 3, impulse: 1000, at: { ...s.heard.body }, other: null }] });
    s.frame();
    return s.started;
  };
  it('harder blows are louder and sound different, and a rail rings', () => {
    expect(blowLevel(100000)).toBeGreaterThan(blowLevel(1000) + 15);
    expect(blow(500)[0]!.name).toMatch(/^crash-light/);
    expect(blow(20000)[0]!.name).toMatch(/^crash-middle/);
    expect(blow(200000)[0]!.name).toMatch(/^crash-heavy/);
    expect(blow(20000, 'barrier').map((q) => q.name)).toContain('rail');
    expect(blow(20000).map((q) => q.name)).not.toContain('rail');
    expect(blow(60), 'something that only rocks').toEqual([]);
  });
  it('a crash at 40 mph is much louder than a bump at 5, and that is louder than the drive', () => {
    const energy = (mph: number): number => (1600 * (mph * MPH) ** 2) / 2;
    for (const total of [50, 62, 67]) {
      const [road, bump, crash] = [played(total), blowPlayed(energy(5), played(total)), blowPlayed(energy(40), played(total))];
      expect(crash - bump, `with ${total} dBA around`).toBeGreaterThan(5.5); // 9 as it is set, and there is room for whoever wants bumps to be louder
      expect(bump).toBeGreaterThan(road + 0.5);
      expect(crash).toBe(LOUDEST);
    }
    // and so it is with the sounds that are started
    const ratio = 20 * Math.log10(loudness(blow(energy(40))[0]!) / loudness(blow(energy(5))[0]!));
    expect(ratio).toBeGreaterThan(5.5);
  });
  it('after a heavy crash one hears everything else softer for a second or two, and after a bump hardly', () => {
    const softer = (energy: number, seconds: number): number => {
      const s = stage((c) => new CrashSounds(c));
      s.ear.jump(s.total, 0);
      const before = s.ear.gain;
      Object.assign(s.heard, { crashes: [{ what: 'traffic', energy, at: { ...s.heard.body } }] });
      s.frame();
      for (let t = 0; t < seconds; t += 1 / 60) s.ear.follow(s.total, 0, 1 / 60);
      return before - s.ear.gain;
    };
    expect(softer(400000, 0)).toBeCloseTo(CRASHES.dulls, 5);
    expect(softer(400000, 0.5)).toBeGreaterThan(4);
    expect(softer(400000, 5)).toBeLessThan(0.5);
    expect(softer(4000, 0)).toBeLessThan(3);
  });
  it('the second blow of a crash is softer than the first, unless it is much harder', () => {
    const second = (energy: number): number => {
      const s = stage((c) => new CrashSounds(c));
      for (const e of [20000, energy]) {
        Object.assign(s.heard, { crashes: [{ what: 'traffic', energy: e, at: { ...s.heard.body } }] });
        s.frame();
      }
      const [first, , next] = s.started;
      return 20 * Math.log10(loudness(next!) / loudness(first!));
    };
    expect(second(20000)).toBeLessThan(-6);
    expect(second(400000)).toBeGreaterThan(3);
  });
  it('those of others are heard from where they are: softer and later the farther away, through the walls of the cabin, and not at all behind the hills', () => {
    const hears = (metres: number, enclosed: number, what = 'traffic', energy = 5000, total = 70): Started[] => {
      const s = stage((c) => new CrashSounds(c));
      const { x, y, z, aheadX, aheadZ } = s.heard.body;
      s.heard.enclosed = enclosed;
      s.frame();
      Object.assign(s.heard, { otherBlows: [{ what, energy, at: { x: x + aheadX * metres, y, z: z + aheadZ * metres } }] });
      s.total = total;
      s.frame();
      return s.started;
    };
    const [near, far] = [hears(60, 0), hears(120, 0)];
    expect(near[0]!.name).toMatch(/^crash-middle/);
    expect(hears(60, 0, 'traffic', 90000)[0]!.name).toMatch(/^crash-heavy/);
    expect(loudness(near[0]!)).toBeGreaterThan(loudness(far[0]!) * 1.7);
    expect(far[0]!.at - near[0]!.at).toBeCloseTo(60 / 340, 2);
    // the walls take 28 dB off it later on, so in the cabin it sets out much louder, and is softer at the ear all the same
    const inside = 20 * Math.log10(loudness(hears(60, 1, 'traffic', 5000, 55)[0]!) / loudness(near[0]!));
    expect(inside).toBeGreaterThan(0);
    expect(inside).toBeLessThan(SHELL.whole - 10);
    expect(hears(20, 1, 'barrier', 5000, 55).map((q) => q.name)).toContain('rail');
    expect(hears(200, 1, 'traffic', 800)).toEqual([]);
  });
  it('a sign that is run over rattles, and falls down a moment later; a post only slaps', () => {
    const broken = (what: string): Started[] => {
      const s = stage((c) => new CrashSounds(c), { mph: 30 });
      s.frame();
      (s.heard.vehicle.noises as { what: string; strength: number }[]).push({ what, strength: 0.7 });
      s.frame();
      return s.started;
    };
    const sign = broken('sign');
    expect(Math.max(...sign.map((q) => q.at)) - sign[0]!.at).toBeGreaterThan(0.4);
    expect(broken('post').some((q) => q.name.startsWith('crash'))).toBe(false);
  });
  /**
   * How loud scraping comes out of the loudspeakers, LUFS, and how far above everything else at that moment, frame by frame. `drive` is how loud everything else is, dBA in the seat of the car; in the truck and
   * from behind it is as much louder as one is used to there. The ear and the sum of all as in Mix.ts.
   */
  const slides = (force: number, speed: number, { drive = 63, truck = false, view = 'seat' as Heard['view'] } = {}): { lufs: number; over: number }[] => {
    const s = stage((c) => new CrashSounds(c), { truck });
    Object.assign(s.heard, { view, enclosed: view === 'seat' ? 1 : 0, away: 12 });
    const usual = used(view, truck);
    s.total = drive + usual;
    s.ear.jump(s.total, usual);
    s.frame();
    s.heard.scraping = { force, speed };
    return Array.from({ length: 90 }, () => {
      s.ear.follow(together([s.total, s.frame()]), usual, 1 / 60);
      const lufs = STORED + 20 * Math.log10(loudness(s.started[0]!));
      return { lufs, over: lufs - (s.total + s.ear.gain) };
    });
  };
  it('a light touch of a guardrail stays far below a crash, also where bodywork slides along it, and that is clearly heard all the same', () => {
    for (const truck of [false, true]) for (const view of ['seat', 'chase'] as const) for (const drive of [50, 63, 69]) {
      const course = slides(6000, 40 * MPH, { truck, view, drive });
      const what = `${truck ? 'truck' : 'car'}, ${view}, ${drive} dBA`;
      expect(Math.max(...course.map(({ lufs }) => lufs)), what).toBeLessThan(blowPlayed(200000, played(drive)) - 6);
      expect(course[5]!.over, `${what}: the blow comes first`).toBeLessThan(course.at(-1)!.over - 8);
      expect(course.at(-1)!.over, what).toBeGreaterThan(1.9);
      expect(course.at(-1)!.over, what).toBeLessThan(8);
    }
    expect(slides(6000, 40 * MPH).at(-1)!.over).toBeGreaterThan(4.5);
  });
  it('scraping is louder the faster and the harder bodywork slides', () => {
    const over = (force: number, speed: number): number => slides(force, speed).at(-1)!.over;
    expect(over(6000, 18)).toBeGreaterThan(over(6000, 6) + 0.8);
    expect(over(60000, 18)).toBeGreaterThan(over(6000, 18) + 1);
    expect(over(200, 2), 'the softest is not drowned').toBeGreaterThan(1.5);
  });
  it('scraping lasts as long as the bodywork slides', () => {
    const s = stage((c) => new CrashSounds(c), { mph: 20 });
    expect(s.run(0.2)).toBe(-Infinity);
    s.heard.scraping = { force: 3000, speed: 9 };
    s.run(0.5);
    expect(s.started.map((q) => q.name)).toEqual(['scrape']);
    expect(loudness(s.started[0]!)).toBeGreaterThan(0);
    s.heard.scraping = { force: 0, speed: 0 };
    s.run(0.3);
    expect(loudness(s.started[0]!)).toBe(0);
  });
});

describe('the free camera, far from the vehicle', () => {
  it('hears air, horn and blows as far away as they are, and whoever follows the vehicle hears them all the same', () => {
    const loud = (make: (context: VoiceContext) => Voice, view: 'fly' | 'chase', away: number, happens: (s: Stage) => void): number => {
      const s = stage(make, { truck: true });
      const { x, y, z } = s.heard.body;
      Object.assign(s.heard, { view, enclosed: 0, away });
      s.total = 45;
      s.ear.jump(s.total, 0);
      Object.assign(s.heard.ear, { x: x + away, y, z });
      happens(s);
      s.voice.listen(s.heard, 1 / 60); // without frame(), which would put the ears back into the cab
      s.voice.sound(s.ear, s.total);
      return s.started.length ? 20 * Math.log10(loudness(s.started[0]!, 'most')) : -Infinity;
    };
    const brakes = (s: Stage): void => { (s.heard.vehicle.noises as { what: Noise; strength: number }[]).push({ what: 'brakeAir', strength: 1 }); };
    const blow = (s: Stage): void => { Object.assign(s.heard, { crashes: [{ what: 'traffic', energy: 5000, at: { ...s.heard.body } }] }); };
    const horn = (s: Stage): void => { s.heard.vehicle.outside.horn = true; };
    for (const [make, happens, far] of [[(c: VoiceContext) => new AirBrakeSounds(c), brakes, 600], [(c: VoiceContext) => new CrashSounds(c), blow, 600], [(c: VoiceContext) => new Horns(c), horn, 900]] as const) {
      const near = loud(make, 'fly', 14, happens);
      expect(near).toBeGreaterThan(-25);
      expect(near - loud(make, 'fly', far, happens), happens.name).toBeGreaterThan(9);
      expect(loud(make, 'chase', 14, happens) - loud(make, 'chase', 60, happens), happens.name).toBeLessThan(3);
    }
  });
});

describe('animals', () => {
  const heard = (lux: number, seconds: number, change?: (s: Stage) => void): Set<string> => {
    const s = stage((c) => new Animals(c));
    Object.assign(s.heard.conditions, { lux: () => lux });
    change?.(s);
    s.run(seconds);
    return new Set(s.started.map((q) => q.name));
  };
  it('birds by day, crickets at night, and nobody in the rain', () => {
    const day = heard(50000, 400);
    expect([...day].some((n) => n.startsWith('gull'))).toBe(true);
    expect(day).toContain('sparrow');
    expect(day).not.toContain('cricket');
    const night = heard(0.1, 20);
    expect(night).toContain('cricket');
    expect([...night].some((n) => n.startsWith('gull'))).toBe(false);
    expect(heard(50000, 200, (s) => { s.heard.conditions.now.rain = 6; }).size).toBe(0);
  });
});

describe('the table in docs/SOUNDS.md', () => {
  const said = JSON.parse(readFileSync(resolve(__dirname, '../../tools/sounds/recipes.json'), 'utf8')) as Record<string, { about: string }>;
  /** What a player would call each noise of a vehicle. */
  const words: Record<Exclude<Noise, 'switch'>, RegExp> = {
    brakeAir: /foot brake/, parkingBrakeOn: /parking brake/, parkingBrakeOff: /parking brake/, airDryer: /air dryer/, lever: /gear lever/i, gear: /every gear/, coupled: /coupled|lock/,
    uncoupled: /uncoupled|open/, sign: /road sign/, post: /marker post/, meshes: /coupled|lock/, rimHit: /rock|rim/,
  };
  it('names everything for which a file is used, so that nobody replaces one and hears the change somewhere else', () => {
    const wrong = new Set<string>();
    for (const truck of [true, false]) for (const [what, word] of Object.entries(words)) for (const make of [AirBrakeSounds, Levers, CrashSounds]) {
      const s = stage((c) => new make(c), { truck });
      for (const strength of [0.1, 0.2, 0.5, 0.8, 1, 1, 1, 1]) {
        (s.heard.vehicle.noises as { what: string; strength: number }[]).push({ what, strength });
        s.frame();
      }
      for (const { name } of s.started) {
        const names = [name, name.replace(/2$/, '1')]; // "The same, another one"
        if (name in said && !names.some((n) => word.test(said[n]!.about))) wrong.add(`${name}: ${what}`);
      }
    }
    expect([...wrong]).toEqual([]);
  });
});
