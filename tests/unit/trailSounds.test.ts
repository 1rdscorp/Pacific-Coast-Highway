/** What is heard of the 4x4s and on the trails, without a browser: what starts, when, how loud it says it is, and that nothing of it is there for the other vehicles. */
import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../../src/config/physics';
import { ENCLOSED, LEANING, OPEN_TOP } from '../../src/config/sound';
import { CREEK, LOW_RANGE, ROCK, WADING } from '../../src/config/trailSounds';
import { Listener } from '../../src/game/Listener';
import type { Game } from '../../src/game/Game';
import { Creek } from '../../src/map/trail/Creeks';
import type { Surface } from '../../src/map/types';
import { heard, together, used } from '../../src/sound/hearing';
import { MADE } from '../../src/sound/made';
import { Bumps } from '../../src/sound/voices/Bumps';
import { CrashSounds } from '../../src/sound/voices/CrashSounds';
import { Creaks } from '../../src/sound/voices/Creaks';
import { CreekSounds } from '../../src/sound/voices/CreekSounds';
import { listenToCreeks, type Brook } from '../../src/sound/voices/creekside';
import { Levers } from '../../src/sound/voices/Levers';
import { Machines, winchSpeed } from '../../src/sound/voices/Machines';
import { OwnEngine } from '../../src/sound/voices/OwnEngine';
import { Rain } from '../../src/sound/voices/Rain';
import { TrailTyres } from '../../src/sound/voices/TrailTyres';
import { Tyres } from '../../src/sound/voices/Tyres';
import { Wind } from '../../src/sound/voices/Wind';
import type { Noise, OffroadDash, TyreContact } from '../../src/vehicles/Vehicle';
import { bandLevel, seam } from '../../tools/sounds/levels';
import { loudness, MPH, shots, stage, type Stage } from './voiceStage';

const names = ({ started }: Stage): string[] => started.map((q) => q.name);
const loopOf = ({ started }: Stage, name: string) => started.find((q) => q.name === name && q.loop)!;
const dash = ({ heard }: Stage): OffroadDash => heard.vehicle.dash.offroad!;
const happens = ({ heard }: Stage, what: Noise, strength = 1): void => { (heard.vehicle.noises as { what: Noise; strength: number }[]).push({ what, strength }); };
/** Loudness of a voice, averaged over the gusts of ten seconds, dBA. */
const mean = (s: Stage, seconds = 10): number => {
  let [sum, n] = [0, 0];
  s.run(0.5);
  for (let t = 0; t < seconds; t += 1 / 60, n++) sum += 10 ** (s.frame() / 10);
  return 10 * Math.log10(sum / n);
};

describe('ears in a car without a roof', () => {
  const at = (open: boolean, mode: 'seat' | 'hood' | 'chase', leaning = false) => {
    const game = {
      cameras: { mode, leaning }, camera: { position: { x: 0, y: 1, z: 0, distanceTo: () => 1 }, matrixWorld: { elements: [1, 0, 0] } }, origin: { toMapX: (x: number) => x, toMapZ: (z: number) => z }, section: {}, conditions: {},
      vehicle: { open, speed: 0, object: { position: { x: 0, y: 0, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 1 } } }, ui: { choosing: false },
    } as unknown as Game;
    const listener = new Listener();
    for (let k = 0; k < 120; k++) listener.update(1 / 60, game);
    const { enclosed, aboard } = listener.update(1 / 60, game)!;
    return { enclosed, aboard };
  };
  it('have next to no walls around them, and hear the vehicle as the driver does', () => {
    expect(at(true, 'seat')).toEqual({ enclosed: OPEN_TOP.seat, aboard: 1 });
    expect(at(true, 'hood')).toEqual({ enclosed: OPEN_TOP.hood, aboard: ENCLOSED.hood });
    expect(at(true, 'chase')).toEqual({ enclosed: 0, aboard: 0 });
    expect(at(true, 'seat', true), 'there is no window to lean out of').toEqual(at(true, 'seat'));
  });
  it('in a closed car both are the same, also with the head out of the window', () => {
    expect(at(false, 'seat')).toEqual({ enclosed: 1, aboard: 1 });
    const out = at(false, 'seat', true);
    expect(out.enclosed).toBeCloseTo(LEANING.enclosed, 2);
    expect(out.aboard).toBe(out.enclosed);
  });
  it('need not get used to all of that noise', () => {
    expect(used('seat', 'open')).toBeGreaterThan(used('seat', 'car') + 3);
    expect(used('chase', 'open'), 'behind it one hears no more than behind any other car').toBe(used('chase', 'car'));
  });
  it('hear all of it about as loud in every view, on the highway and on a trail, as in a closed car', () => {
    for (const trail of ['suv', 'open4x4'] as const) for (const mph of [15, 65]) {
      const played = (['seat', 'hood', 'chase'] as const).map((view) => {
        const levels = [Wind, Tyres, OwnEngine].map((Voice) => {
          const s = stage((c) => new Voice(c), { trail, mph });
          Object.assign(s.heard, { view, enclosed: (trail === 'suv' ? ENCLOSED : OPEN_TOP)[view], away: view === 'chase' ? 7 : 1.5 });
          Object.assign(s.heard.vehicle.engineNote, { rpm: 1900, load: 0.4 });
          return mean(s, 5);
        });
        return heard(together(levels), used(view, trail === 'suv' ? 'car' : 'open'));
      });
      expect(Math.max(...played) - Math.min(...played), `${trail}, ${mph} mph: ${played.map((v) => v.toFixed(1)).join(', ')} LUFS`).toBeLessThan(3);
    }
  });
  it('are in the wind, which is 6 dB softer than the 90 dB that were measured in convertibles at 75 mph, and far louder than behind windows', () => {
    const wind = (trail: 'suv' | 'open4x4' | null, mph: number): number => mean(stage((c) => new Wind(c), { trail, mph }), 30);
    const [at55, at75] = [wind('open4x4', 55), wind('open4x4', 75)];
    expect(at55).toBeGreaterThan(76);
    expect(at55).toBeLessThan(80);
    expect(Math.abs(at75 - 84)).toBeLessThan(1.5);
    expect(at55 - wind('suv', 55)).toBeGreaterThan(12);
    // and on a trail there is next to none of it
    const tires = stage((c) => new Tyres(c), { trail: 'open4x4', mph: 10 });
    for (const t of tires.tyres) t.surface = 'dirt';
    expect(tires.run(0.3)).toBeGreaterThan(wind('open4x4', 10) + 5);
  });
  it('hear it as it sounds in the open, and not as it does behind a window', () => {
    const s = stage((c) => new Wind(c), { trail: 'open4x4', mph: 50 });
    s.run(1);
    expect(loudness(loopOf(s, 'wind-open'))).toBeGreaterThan(5 * loudness(loopOf(s, 'wind-inside')));
    const closed = stage((c) => new Wind(c), { trail: 'suv', mph: 50 });
    closed.run(1);
    expect(names(closed)).not.toContain('wind-open');
  });
  it('have rain on the windshield and all around, and not on a roof', () => {
    const at = (trail: 'suv' | 'open4x4') => {
      const s = stage((c) => new Rain(c), { trail });
      s.heard.conditions.now.rain = 6;
      s.run(0.3);
      return { roof: loudness(loopOf(s, 'rain-car')), open: loudness(loopOf(s, 'rain-outside')) };
    };
    expect(at('open4x4').roof / at('open4x4').open).toBeLessThan(0.6 * (at('suv').roof / at('suv').open));
  });
});

describe('tires of a 4x4', () => {
  it('hum lower and louder on asphalt than those of a car', () => {
    const at = (trail: 'suv' | 'open4x4' | null, away = false): number => {
      const s = stage((c) => new Tyres(c), { trail, mph: 45 });
      if (away) Object.assign(s.heard, { view: 'chase', enclosed: 0, away: 8 });
      return s.run(0.3);
    };
    expect(at('suv')).toBeGreaterThan(at(null) + 1);
    expect(at('open4x4')).toBeGreaterThan(at('suv') + 4);
    expect(at('open4x4', true)).toBeGreaterThan(at(null, true) + 2);
  });
  it.each<[Surface, boolean]>([['gravel', true], ['rock', true], ['dirt', true], ['asphalt', false], ['grass', false], ['sand', false]])('on %s one hears single stones at walking pace: %s', (surface, stones) => {
    const s = stage((c) => new TrailTyres(c), { trail: 'suv', mph: 4 });
    for (const t of s.tyres) t.surface = surface;
    const level = s.run(0.5);
    expect(names(s).includes('gravel-crunch')).toBe(stones);
    if (stones) expect(level).toBeGreaterThan(40);
    else expect(level).toBeLessThan(0);
  });
  it('the single stones run together when it gets faster, and are not there when nothing rolls', () => {
    const crunch = (mph: number): number => {
      const s = stage((c) => new TrailTyres(c), { trail: 'suv', mph });
      for (const t of s.tyres) t.surface = 'gravel';
      return s.run(0.5);
    };
    expect(crunch(0)).toBeLessThan(0);
    expect(crunch(8)).toBeGreaterThan(crunch(2) + 5);
    expect(crunch(30)).toBeLessThan(0);
  });
  it('that spin while the vehicle stands throw gravel about, and grab on bare rock, but not when it is wet', () => {
    const spins = (surface: Surface, change: Partial<TyreContact> = {}) => {
      const both = [stage((c) => new TrailTyres(c), { trail: 'open4x4' }), stage((c) => new Tyres(c), { trail: 'open4x4' })] as const;
      for (const s of both) for (const t of s.tyres) Object.assign(t, { surface, slide: 2.5, ...change });
      const [trail, rolling] = both.map((s) => s.run(2));
      return { trail: trail!, rolling: rolling!, heard: names(both[0]) };
    };
    const gravel = spins('gravel');
    expect(gravel.trail).toBeGreaterThan(60);
    expect(gravel.rolling).toBeGreaterThan(55);
    expect(gravel.heard).toContain('stones-roll');
    expect(gravel.heard.some((n) => n.startsWith('stone-'))).toBe(true);
    expect(gravel.heard).not.toContain('tire-skid');
    const chirps = spins('rock').heard.filter((n) => n === 'tire-skid').length;
    expect(chirps).toBeGreaterThan(8);
    expect(chirps).toBeLessThan(40);
    expect(spins('rock', { slide: 0.1 }).heard).not.toContain('tire-skid');
    expect(spins('rock', { wet: 1 }).heard).not.toContain('tire-skid');
  });
});

describe('the wheels of a 4x4 on rough ground', () => {
  /** How often it thumps in two seconds in which the left front wheel comes down `times` times with so many newtons more than it carries. */
  const thumps = (surface: Surface, newtons: number, times = 4, trail: 'suv' | null = 'suv') => {
    const s = stage((c) => new Bumps(c), { trail, mph: trail ? 3 : 1.9 });
    for (const t of s.tyres) t.surface = surface;
    s.run(1);
    expect(names(s).filter((n) => trail && n.startsWith('bump')), 'nobody hears that it stands there').toEqual([]);
    s.started.length = 0;
    s.run(2, (t) => { s.tyres[0]!.load = 4000 + (t % (2 / times) < 0.05 ? newtons : 0); });
    return s.started.filter((q) => q.name.startsWith('bump')).map((q) => 20 * Math.log10(loudness(q)));
  };
  it('thump when one comes down, louder the harder it does, and only then', () => {
    expect(thumps('rock', 3000)).toHaveLength(4);
    expect(Math.max(...thumps('rock', 5000))).toBeGreaterThan(Math.max(...thumps('rock', 2000)) + 4);
    expect(thumps('rock', 400)).toEqual([]);
    expect(thumps('asphalt', 3000), 'a road is even').toEqual([]);
    expect(thumps('rock', 3000, 4, null), 'a car thumps by the way it makes').toEqual([]);
  });
});

describe('water', () => {
  /** Drives at this speed from dry ground into water of such a depth, metres, and gives how loud wading is at the end. */
  const ford = (mph: number, depth: number, trail: 'suv' | 'open4x4' = 'suv') => {
    const s = stage((c) => new TrailTyres(c), { trail, mph });
    for (const t of s.tyres) t.surface = 'gravel';
    s.run(1);
    s.tyres.slice(0, 2).forEach((t) => { t.water = depth * 1000; t.wet = 1; });
    s.run(0.6);
    for (const t of s.tyres) Object.assign(t, { water: depth * 1000, wet: 1 });
    const level = s.run(1.5);
    return { level, splashes: names(s).filter((n) => n.startsWith('splash')), s };
  };
  it('splashes once for each axle that drives in, with the large splash when that is fast, and not at a crawl', () => {
    expect(ford(5, 0.2).splashes).toEqual(['splash-1', 'splash-1']);
    expect(ford(10, 0.2).splashes).toEqual(['splash-2', 'splash-2']);
    expect(ford(1, 0.2).splashes).toEqual([]);
    expect(ford(5, 0.02).splashes, 'a puddle is no creek').toEqual([]);
  });
  it('is louder the faster and the deeper the wheels wade, and drowns the stones on its ground', () => {
    const usual = ford(5, WADING.depth).level;
    expect(usual).toBeGreaterThan(54);
    expect(usual).toBeLessThan(62);
    expect(ford(10, 0.2).level).toBeGreaterThan(usual + 4);
    expect(ford(5, 0.5).level).toBeGreaterThan(usual + 2);
    expect(ford(5, 0.2, 'open4x4').level).toBeGreaterThan(usual + 7);
  });
  it('leaves wet tread that slaps behind it', () => {
    const { s, level } = ford(5, 0.2);
    for (const t of s.tyres) Object.assign(t, { water: 0, wet: 1, surface: 'packed' });
    s.run(0.5);
    expect(loudness(loopOf(s, 'tires-wading'))).toBeGreaterThan(0);
    expect(s.run(0.5)).toBeLessThan(level - 3);
  });

  /** A creek from north to south along x = 0 whose water falls by so much for each metre. */
  const creek = (falls: number, wide = 3, deep = 0.3, from = -150, to = 150): Creek => new Creek({ id: 'made-up', points: Array.from({ length: to - from + 1 }, (_, k) => [0, from + k, 10 - falls * (from + k), wide, deep]) });
  const heardAt = (creeks: Creek[], x: number, z = 0): Brook => listenToCreeks(creeks, x, 10 + 1.5, z, { level: 0, steep: 0, east: 0, south: 0, nearest: 0 });
  it('of a creek is as loud beside it as quiet creeks are, louder where it is steep or wide, and comes from its side', () => {
    const calm = heardAt([creek(0)], -6.5);
    expect(calm.level).toBeGreaterThan(43);
    expect(calm.level).toBeLessThan(49);
    expect(calm.steep).toBe(0);
    expect(calm.east).toBeGreaterThan(0.5);
    expect(Math.abs(calm.south)).toBeLessThan(0.05);
    const steep = heardAt([creek(0.1)], -6.5);
    expect(steep.level).toBeGreaterThan(calm.level + 6);
    expect(steep.steep).toBeGreaterThan(0.5);
    expect(heardAt([creek(0, 9)], -6.5).level).toBeGreaterThan(calm.level + 4);
    expect(heardAt([creek(0, 3, 0.1)], -6.5).level, 'there is less water in it').toBeLessThan(calm.level - 3);
  });
  it('fades away with the distance without a jump, and ends', () => {
    const levels = Array.from({ length: 300 }, (_, k) => heardAt([creek(0.03)], -0.5 * k).level);
    for (let k = 1; k < levels.length; k++) {
      if (levels[k]! === -Infinity) continue;
      expect(levels[k]!).toBeLessThanOrEqual(levels[k - 1]! + 1e-6);
      if (levels[k]! > 10) expect(levels[k - 1]! - levels[k]!, `${k / 2} m`).toBeLessThan(2.5);
    }
    expect(heardAt([creek(0)], -CREEK.reach).level, 'next to nothing is left where it ends').toBeLessThan(12);
    expect(heardAt([creek(0)], -CREEK.reach - 3).level).toBe(-Infinity);
    expect(heardAt([], 0).level).toBe(-Infinity);
  });
  it('is played from where it is, as the quiet kind or the steep one, and costs nothing where there is no creek', () => {
    const s = stage((c) => new CreekSounds(c));
    s.run(1);
    expect(s.started).toEqual([]);
    const { x, y, z } = s.heard.ear;
    const near = (falls: number): Creek => new Creek({ id: 'made-up', points: Array.from({ length: 101 }, (_, k) => [x + 6, z - 50 + k, y - 1 - falls * (k - 50), 3, 0.3]) });
    Object.assign(s.heard.section, { creeks: [near(0)] });
    expect(s.run(1)).toBeGreaterThan(30);
    expect(loudness(loopOf(s, 'creek-calm'))).toBeGreaterThan(0);
    expect(names(s)).not.toContain('creek-fast');
    Object.assign(s.heard.section, { creeks: [near(0.15)] });
    s.run(2);
    expect(loudness(loopOf(s, 'creek-fast'))).toBeGreaterThan(loudness(loopOf(s, 'creek-calm')));
  });
});

describe('machines of a 4x4', () => {
  it('nothing of them is ever there in another vehicle', () => {
    for (const truck of [false, true]) for (const make of [Machines, Creaks]) {
      const s = stage((c) => new make(c), { truck, mph: 5 });
      expect(s.run(1)).toBeLessThan(0);
      expect(s.started).toEqual([]);
    }
  });
  const winch = (load: number, turns: 'in' | 'out' = 'in', trail: 'suv' | 'open4x4' = 'suv') => {
    const s = stage((c) => new Machines(c), { trail });
    s.run(0.1);
    Object.assign(dash(s).winch, { hooked: true, turns, load });
    const level = s.run(1.5);
    const { node } = loopOf(s, 'winch-motor');
    return { s, level, pitch: node.playbackRate.to };
  };
  it('the winch gets louder and deeper the harder it pulls, and is quieter when it lets the cable out', () => {
    const [light, half, hard] = [winch(0.05), winch(0.5), winch(1)];
    expect(half.level).toBeGreaterThan(light.level + 2);
    expect(hard.level).toBeGreaterThan(half.level + 2);
    expect(half.pitch).toBeLessThan(0.75 * light.pitch);
    expect(hard.pitch).toBeLessThan(0.85 * half.pitch);
    expect(hard.pitch, 'a recording cannot be slowed down for ever').toBeGreaterThan(0.45);
    expect(winch(0, 'out').level).toBeLessThan(light.level - 3);
    expect(winch(0.5, 'in', 'open4x4').level).toBeGreaterThan(half.level + 7);
  });
  it('its motor is as slow under load as a real one, 14, 10, 8, 6.5 and 5 feet a minute of 27, and as the cable that it pulls in', () => {
    [13.9, 9.9, 8.2, 6.5, 5.2].forEach((feet, k) => expect(winchSpeed((k + 1) * 0.2)).toBeCloseTo(feet / 27.1, 1));
    const { speed } = PHYSICS.winch;
    for (const [pull, runs] of speed) expect(winchSpeed(pull / speed.at(-1)![0])).toBeCloseTo(runs / speed[0]![1], 9);
  });
  it('it is switched by a relay, once when it starts and once when it stops, and is silent then', () => {
    const { s } = winch(0.3);
    dash(s).winch.turns = null;
    s.run(0.5);
    expect(shots(s.started).map((q) => q.name)).toEqual(['lever-car-1', 'lever-car-1']);
    expect(loudness(loopOf(s, 'winch-motor'))).toBe(0);
  });
  it('tires hiss while air leaves them, and a compressor works while they are pumped up', () => {
    const air = (psi: number): string[] => {
      const s = stage((c) => new Machines(c), { trail: 'open4x4' });
      s.run(0.2);
      const { tires } = dash(s);
      tires.changing = true;
      s.run(1, () => { tires.psi += psi / 60; });
      const heard = names(s).filter((name) => loudness(loopOf(s, name)) > 0);
      tires.changing = false;
      s.run(0.5);
      for (const q of s.started) expect(loudness(q)).toBe(0);
      return heard;
    };
    expect(air(-1)).toEqual(['tire-hiss']);
    expect(air(0.5)).toEqual(['air-compressor']);
  });
  it('the low range whines with the speed, louder under load, and only in 4L', () => {
    const whine = (drive: '4H' | '4L', mph: number, load = 0) => {
      const s = stage((c) => new Machines(c), { trail: 'suv', mph });
      dash(s).drive = drive;
      (s.heard.vehicle.engineNote as { load: number }).load = load;
      const level = s.run(0.5);
      return { level, pitch: loopOf(s, 'gear-whine')?.node.playbackRate.to ?? 0 };
    };
    expect(whine('4H', 10).level).toBeLessThan(0);
    expect(whine('4L', 0).level).toBeLessThan(0);
    const [slow, fast] = [whine('4L', 5), whine('4L', 10)];
    expect(slow.pitch * LOW_RANGE.made).toBeCloseTo(5 * MPH * LOW_RANGE.perMeter.suv, 0);
    expect(fast.pitch).toBeCloseTo(2 * slow.pitch, 5);
    expect(whine('4L', 5, 1).level).toBeCloseTo(slow.level + LOW_RANGE.pulls, 5);
  });
  it('hill descent control ticks only while it holds the vehicle back', () => {
    const s = stage((c) => new Machines(c), { trail: 'suv', mph: 3 });
    dash(s).descent.on = true;
    s.run(0.5);
    expect(names(s)).toEqual([]);
    dash(s).descent.holds = true;
    s.run(0.5);
    expect(names(s)).toEqual(['descent-valves']);
    Object.assign(s.heard.vehicle, { speed: 0 });
    expect(s.run(0.5), 'nothing has to be let go and pressed again while it stands').toBeLessThan(0);
  });
  it('springs and body creak when it twists at walking pace, and not on the highway', () => {
    const creaks = (mph: number, sways: number, trail: 'suv' | 'open4x4' = 'suv'): number => {
      const s = stage((c) => new Creaks(c), { trail, mph });
      s.run(10, (t) => { dash(s).roll = sways * Math.sin(2 * t); });
      return s.started.length;
    };
    expect(creaks(3, 0.15)).toBeGreaterThan(4);
    expect(creaks(3, 0.15)).toBeLessThan(40);
    expect(creaks(3, 0.01)).toBe(0);
    expect(creaks(50, 0.15)).toBe(0);
  });
  it('the cable creaks under a heavy load', () => {
    const s = stage((c) => new Creaks(c), { trail: 'suv' });
    Object.assign(dash(s).winch, { turns: 'in', load: 0.2 });
    s.run(8);
    expect(s.started).toEqual([]);
    dash(s).winch.load = 0.8;
    s.run(8);
    expect(s.started.length).toBeGreaterThan(3);
  });
  it('one hears the transfer case and the lockers, and the hook that is put on', () => {
    for (const trail of ['suv', 'open4x4'] as const) {
      const s = stage((c) => new Levers(c), { trail });
      s.frame();
      happens(s, 'meshes');
      s.frame();
      expect(names(s)).toEqual(['coupling-latch', 'lever-truck']);
      happens(s, 'hook');
      s.frame();
      expect(names(s).slice(2)).toEqual(['winch-hook']);
      for (const q of s.started) expect(loudness(q, 'most')).toBeGreaterThan(0);
    }
  });
  it('the sounds that are made for them close to loops, and lie where small loudspeakers play', () => {
    for (const [name, from, to] of [['gear-whine', 380, 420], ['descent-valves', 500, 2000]] as const) {
      const x = MADE[name]!(48000);
      expect(seam(x), name).toBeLessThan(1.1);
      const mine = Math.max(...[from, Math.sqrt(from * to), to].map((hertz) => bandLevel(x, 48000, hertz)));
      expect(mine - bandLevel(x, 48000, 63), name).toBeGreaterThan(5);
    }
  });
});

describe('steel on rock', () => {
  const blow = (trail: 'suv' | 'open4x4' | null, energy: number, change: (s: Stage) => void = () => {}): string[] => {
    const s = stage((c) => new CrashSounds(c), { trail, mph: 3 });
    s.run(0.5);
    change(s);
    Object.assign(s.heard, { crashes: [{ what: 'ground', energy, at: { ...s.heard.body } }] });
    s.frame();
    return names(s);
  };
  it('a 4x4 that comes down on its skid plates has not crashed', () => {
    expect(blow('suv', 3000).some((n) => n.startsWith('rock-hit'))).toBe(true);
    expect(blow('suv', 3000).some((n) => n.startsWith('crash'))).toBe(false);
    expect(blow(null, 3000).some((n) => n.startsWith('crash')), 'a car has none').toBe(true);
    expect(blow('suv', 3000, (s) => { Object.assign(s.heard.vehicle, { upset: true }); }).some((n) => n.startsWith('crash')), 'on its roof').toBe(true);
    expect(blow('open4x4', 3 * ROCK.wrecks).some((n) => n.startsWith('crash')), 'down a cliff').toBe(true);
  });
  it('is louder the harder it comes down, and a row of blows is no drum', () => {
    const strong = (strength: number, what: Noise = 'bellyHit'): number => {
      const s = stage((c) => new CrashSounds(c), { trail: 'suv', mph: 3 });
      s.run(0.5);
      happens(s, what, strength);
      s.frame();
      return 20 * Math.log10(loudness(s.started[0]!, 'most'));
    };
    expect(strong(1)).toBeGreaterThan(strong(0.5) + 3);
    expect(strong(0.5)).toBeGreaterThan(strong(0.1) + 1);
    expect(strong(1, 'rimHit')).toBeGreaterThan(strong(0.2, 'rimHit') + 4);
    const s = stage((c) => new CrashSounds(c), { trail: 'suv', mph: 3 });
    s.run(1, () => happens(s, 'bellyHit', 0.5));
    expect(names(s).filter((n) => n.startsWith('rock-hit')).length).toBeLessThan(1 / ROCK.again + 2);
  });
  it('skid plates grind over rock, and a door along a guardrail sounds like a door', () => {
    const slides = (trail: 'suv' | null, what: 'ground' | 'barrier'): string[] => {
      const s = stage((c) => new CrashSounds(c), { trail, mph: 3 });
      s.heard.scraping = { force: 5000, speed: 1.2, what };
      s.run(0.6);
      return names(s);
    };
    expect(slides('suv', 'ground')).toEqual(['scrape-rock']);
    expect(slides('suv', 'barrier')).toEqual(['scrape']);
    expect(slides(null, 'ground')).toEqual(['scrape']);
  });
});
