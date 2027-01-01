/**
 * Whether a player notices the engine: on the loudspeakers of a laptop, which play little below 200 Hz, and above its own tires and wind; and whether it leaves room for these, for the sea and for others who
 * pass. Nobody can listen to that here, so it is counted: how many dB each stands above the others in the third of an octave where it does so most. Above about 0 one notices it when one listens for it, and from
 * 6 on everybody does.
 */
import { describe, expect, it } from 'vitest';
import { ENGINE_LOUDNESS } from '../../src/config/engineLoudness';
import { ENGINES } from '../../src/config/engineSounds';
import { INSIDE, OPEN_TOP, OVER_ROAD, OWN, SHELL, STORED, TRAFFIC } from '../../src/config/sound';
import { CRACK, NOISES, SEA, TIRES, WIND } from '../../src/config/voices';
import { lerp, smoothstep } from '../../src/core/math';
import { EngineVoice } from '../../src/sound/engine/EngineVoice';
import { As, loudness, type Loudness } from '../../src/sound/engine/loudness';
import { blend, gainOf, insideEngine, insideRoad, insideTyres, insideWind, outsideTyres, overRoad, passingTyres } from '../../src/sound/hearing';
import { noiseSamples } from '../../src/sound/noise';
import { bandLevel } from '../../tools/sounds/levels';

const RATE = 48000;
/** Thirds of an octave in which a laptop plays, up to where an engine has notes and no longer only hiss, hertz. */
const THIRDS = Array.from({ length: 10 }, (_, k) => 200 * 2 ** (k / 3));
/** Levels of a noise in them as it is stored, dB. */
const inThirds = (name: keyof typeof NOISES): number[] => {
  const [samples] = noiseSamples(RATE, NOISES[name].spectrum, { ...NOISES[name], channels: 1, seconds: 1 });
  return THIRDS.map((hertz) => bandLevel(samples!, RATE, hertz));
};
const NOISE = { tires: inThirds('tires-inside'), wind: inThirds('wind-inside'), outside: inThirds('tires-outside'), sea: inThirds('sea-roar'), comes: inThirds('traffic-coming'), open: inThirds('wind-open') };
const together = (levels: number[]): number => 10 * Math.log10(levels.reduce((sum, l) => sum + 10 ** (l / 10), 0));

interface Doing { mph: number; rpm: number; load: number; brake?: number }
type Kind = keyof typeof INSIDE;
/** How much of a cabin the driver has around the ears. */
const roof = (kind: Kind): number => (kind === 'open4x4' ? OPEN_TOP.seat : 1);
const enginesRaw = (table: Loudness, { rpm, load, brake = 0 }: Doing, inside: number): number => blend(table.inside ? loudness(table, As.lufs, rpm, load, brake, 1) : 0, loudness(table, As.lufs, rpm, load, brake, 0), inside);
/** What tires and wind make in each of them together, dB, at the driver's ears or behind the vehicle. */
const roadAt = (kind: Kind, from: 'seat' | 'behind', mph: number): number[] => THIRDS.map((_, k) => {
  if (from === 'behind') return NOISE.outside[k]! + outsideTyres(kind, mph) + TIRES.tread[kind].louder - STORED;
  const [tires, wind] = kind === 'open4x4' ? [NOISE.outside, NOISE.open] : [NOISE.tires, NOISE.wind];
  return together([tires[k]! + insideTyres(kind, mph), wind[k]! + insideWind(kind, mph)]) - STORED;
});
/** The engine in each of those bands, dB. */
function engineAt(kind: Kind, from: 'seat' | 'behind', doing: Doing): number[] {
  const { mph, rpm, load, brake = 0 } = doing;
  const inside = from === 'seat' ? roof(kind) : 0;
  const name = kind === 'car' ? 'sedan' : kind;
  const n = 1.5 * RATE;
  const [front, rear] = [new Float32Array(n), new Float32Array(n)];
  const voice = new EngineVoice({ ...ENGINES[name], hunt: 0 }, RATE);
  for (let i = 0; i < n; i += 128) voice.render(front, rear, i, Math.min(n, i + 128), { rpm, load, brake, inside, boost: -1, cut: 0 });
  const table = ENGINE_LOUDNESS[name];
  const own = from === 'seat' ? insideEngine(kind, rpm, load, brake) : loudness(table, As.dBA, rpm, load, brake, 0) + OWN[kind].louder;
  const level = overRoad(own, from === 'seat' ? insideRoad(kind, mph) : outsideTyres(kind, mph), OVER_ROAD[from][kind], Math.max(load, brake));
  const gain = gainOf(level - enginesRaw(table, doing, inside));
  const engine = front.map((v, i) => (v + rear[i]!) * gain).slice(RATE / 2);
  return THIRDS.map((hertz) => bandLevel(engine, RATE, hertz));
}
/** How loud the engine is in all of them together, dB; and how far it stands out where it does most. */
function hear(kind: Kind, from: 'seat' | 'behind', doing: Doing): { small: number; over: number } {
  const heard = engineAt(kind, from, doing);
  const road = roadAt(kind, from, doing.mph);
  return { small: together(heard), over: Math.max(...heard.map((level, k) => level - road[k]!)) };
}
/** What the walls of the cabin take off at each of these pitches, dB. */
const WALLS = THIRDS.map((hertz) => {
  const at = Math.log2(hertz / SHELL.octaves[0]!);
  return lerp(SHELL.loss[Math.floor(at)]!, SHELL.loss[Math.floor(at) + 1]!, at % 1);
});
/**
 * How far everything that is heard from the driver's seat stands out of all the rest, dB, where the sea is as near as south of Bixby Bridge (58 dBA in the open), and while a car comes the other way, 4 metres from
 * the ears. Only the even roar of the sea is counted: waves that break are heard better.
 */
function balance(kind: Kind, doing: Doing): Record<'engine' | 'tires' | 'wind' | 'sea' | 'comes', number> {
  const { mph } = doing;
  const heavy = kind === 'truck' ? 'truck' : 'car';
  const closed = roof(kind);
  const lift = lerp(SEA.lifted.outside, SEA.lifted[heavy], closed) * smoothstep(SEA.lifted.from, SEA.lifted.to[heavy], mph);
  const [tires, wind] = kind === 'open4x4' ? [NOISE.outside, NOISE.open] : [NOISE.tires, NOISE.wind];
  const sounds = {
    engine: engineAt(kind, 'seat', doing).map((level) => level + STORED),
    tires: tires.map((level) => level + insideTyres(kind, mph)),
    wind: wind.map((level) => level + insideWind(kind, mph) + WIND.louder[kind]),
    sea: NOISE.sea.map((level, k) => level + 58 + lift + closed * (CRACK.loss + (THIRDS[k]! > CRACK.shelf[0] ? CRACK.shelf[1] : 0))),
    comes: NOISE.comes.map((level, k) => level + passingTyres('car', 40, 4) + TRAFFIC.horn[0] + closed * (TRAFFIC.inside[heavy] - WALLS[k]!)),
  };
  const names = Object.keys(sounds) as (keyof typeof sounds)[];
  return Object.fromEntries(names.map((name) => {
    const others = names.filter((other) => other !== name && other !== 'comes');
    return [name, Math.max(...sounds[name].map((level, k) => level - together(others.map((other) => sounds[other][k]!))))];
  })) as Record<keyof typeof sounds, number>;
}

describe.each(['seat', 'behind'] as const)('on small loudspeakers, from the %s', (from) => {
  it('one notices the engine at a steady 45 mph, and on a highway with the foot off the pedal', () => {
    expect(hear('car', from, { mph: 45, rpm: 1110, load: 0.12 }).over).toBeGreaterThan(0);
    expect(hear('truck', from, { mph: 45, rpm: 1350, load: 0.3 }).over).toBeGreaterThan(0);
    expect(hear('suv', from, { mph: 45, rpm: 1310, load: 0.14 }).over).toBeGreaterThan(-0.5);
    expect(hear('open4x4', from, { mph: 45, rpm: 1310, load: 0.15 }).over).toBeGreaterThan(-0.5);
    expect(hear('car', from, { mph: 65, rpm: 1600, load: -1 }).over).toBeGreaterThan(-3.5);
    for (const kind of ['suv', 'open4x4'] as const) expect(hear(kind, from, { mph: 65, rpm: 1900, load: -1 }).over, kind).toBeGreaterThan(-3.5);
    expect(hear('truck', from, { mph: 55, rpm: 1500, load: -1 }).over).toBeGreaterThan(-3.5);
  });
  it('but it does not drown everything else then', () => {
    expect(hear('car', from, { mph: 45, rpm: 1110, load: 0.12 }).over).toBeLessThan(9);
    expect(hear('truck', from, { mph: 45, rpm: 1350, load: 0.3 }).over).toBeLessThan(9);
    for (const kind of ['suv', 'open4x4'] as const) expect(hear(kind, from, { mph: 45, rpm: 1310, load: 0.15 }).over, kind).toBeLessThan(9);
  });
  it('one hears the pedal at the same engine speed, and much more when the gearbox changes down', () => {
    for (const [kind, rpm, pulls] of [['car', 1500, 4800], ['suv', 1500, 4200], ['open4x4', 1500, 4500], ['truck', 1350, 1700]] as const) {
      const cruises = hear(kind, from, { mph: 45, rpm, load: 0.12 });
      expect(hear(kind, from, { mph: 45, rpm, load: 1 }).small - cruises.small, kind).toBeGreaterThan(3.5);
      expect(hear(kind, from, { mph: 45, rpm: pulls, load: 1 }).small - cruises.small, kind).toBeGreaterThan(4);
    }
  });
  it('one hears every step of the engine brake, above all in the cab', () => {
    const [each, all] = from === 'seat' ? [3, 12] : [1.5, 6];
    for (const rpm of [1300, 1800]) {
      const steps = [0, 1 / 3, 2 / 3, 1].map((brake) => hear('truck', from, { mph: 35, rpm, load: -1, brake }));
      for (const k of [1, 2, 3]) expect(steps[k]!.small - steps[k - 1]!.small, `step ${k} at ${rpm} rpm`).toBeGreaterThan(each);
      expect(steps[3]!.small - steps[0]!.small, `all of it at ${rpm} rpm`).toBeGreaterThan(all);
      expect(steps[3]!.over).toBeGreaterThan(all / 2);
    }
  });
});

describe("in the driver's seat the engine is not all that one hears", () => {
  const cases: [kind: Kind, doing: string, Doing, least: { engine: number; road: number; sea: number; comes: number }][] = [
    ['car', 'at a steady 45 mph', { mph: 45, rpm: 1110, load: 0.12 }, { engine: 0, road: -4, sea: -5, comes: 4 }],
    ['suv', 'at a steady 45 mph', { mph: 45, rpm: 1310, load: 0.14 }, { engine: 0, road: -4, sea: -5.5, comes: 4 }],
    ['open4x4', 'at a steady 45 mph', { mph: 45, rpm: 1310, load: 0.15 }, { engine: -4, road: 0, sea: -8, comes: 4 }],
    ['truck', 'at a steady 45 mph', { mph: 45, rpm: 1350, load: 0.3 }, { engine: -3, road: -4, sea: -5, comes: 4 }],
    ['truck', 'at 32 mph on a gentle hill', { mph: 32, rpm: 1320, load: 0.5 }, { engine: 0, road: -7, sea: -4, comes: 5 }],
    ['truck', 'at 35 mph with the foot off the pedal', { mph: 35, rpm: 1480, load: -1 }, { engine: -3, road: -5, sea: -2, comes: 5 }],
    ['truck', 'up a hill at 28 mph with the pedal on the floor', { mph: 28, rpm: 1690, load: 1 }, { engine: 6, road: -13, sea: -9, comes: 2 }],
  ];
  it.each(cases)('of the %s, %s: tires and wind, the sea, and whoever comes the other way', (kind, _doing, doing, least) => {
    const over = balance(kind, doing);
    expect(over.engine, 'engine').toBeGreaterThan(least.engine);
    expect(Math.max(over.tires, over.wind), 'tires and wind').toBeGreaterThan(least.road);
    expect(over.sea, 'sea').toBeGreaterThan(least.sea);
    expect(over.comes, 'whoever comes').toBeGreaterThan(least.comes);
  });
});
