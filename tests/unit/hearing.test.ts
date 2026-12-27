import { describe, expect, it } from 'vitest';
import { AIR, EAR, INSIDE, OVER_ROAD, SHELL, SHOTS, STORED, TRAFFIC, VIEWS } from '../../src/config/sound';
import { airLets, choose, Ear, gainOf, heard, insideEngine, insideRoad, insideTyres, insideWind, locate, overRoad, passingTyres, shot, together, type Place, used } from '../../src/sound/hearing';

/** An ear that stands at the origin and looks south: west is on its right. */
const EARS = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rightX: -1, rightZ: 0 };
const place = (): Place => ({ metres: 0, side: 0, pitch: 1 });
const at = (x: number, y: number, z: number) => ({ x, y, z });

describe('decibels', () => {
  it('add up as powers', () => {
    expect(together([60, 60])).toBeCloseTo(63.01, 2);
    expect(together([60, -Infinity])).toBeCloseTo(60, 5);
    expect(gainOf(20)).toBeCloseTo(10, 5);
  });
  it('become half as many between a quiet world and a loud one, within limits', () => {
    expect(heard(EAR.at)).toBe(EAR.gives);
    expect(heard(EAR.at + 10) - heard(EAR.at)).toBeCloseTo(10 * EAR.share, 5);
    expect(heard(0)).toBe(EAR.least);
    expect(heard(140)).toBe(EAR.most);
    expect(heard(EAR.at + VIEWS.chase, used('chase', false))).toBeCloseTo(EAR.gives, 5);
  });
});

describe('the ear', () => {
  it('follows a louder world quickly and a quieter one slowly', () => {
    const ear = new Ear();
    ear.jump(45, 0);
    const quiet = ear.gain;
    ear.follow(75, 0, EAR.louder);
    const down = quiet - ear.gain;
    ear.jump(75, 0);
    const loud = ear.gain;
    ear.follow(45, 0, EAR.louder);
    expect(down).toBeGreaterThan(3 * (ear.gain - loud));
  });
  it('plays a loop so that all together have the loudness that was meant', () => {
    const ear = new Ear();
    ear.jump(70, 0);
    // a loop stored at STORED that is all there is to hear
    expect(STORED + 20 * Math.log10(ear.loop(70))).toBeCloseTo(heard(70), 5);
  });
  it('keeps short sounds between a floor and a ceiling', () => {
    const click = { level: 50, least: -3, most: 6 };
    expect([shot(click, 40), shot(click, 50), shot(click, 70)]).toEqual([46, 50, 67]);
  });
});

it('a short sound gets 3 dB louder with 3 more in all of its numbers, as docs/SOUNDS.md says, and hardly with its level alone', () => {
  for (const [name, { level, least, most }] of Object.entries(SHOTS)) for (const total of [50, 62, 75]) {
    expect(shot({ level: level + 3, least: least + 3, most: most + 3 }, total) - shot({ level, least, most }, total), name).toBeCloseTo(3, 5);
  }
  const held = { level: 82, least: 6, most: 9 };
  expect(shot({ ...held, level: 85 }, 62)).toBe(shot(held, 62));
});

describe('the walls of the cabin', () => {
  /** What a high shelf of Web Audio does at a frequency, dB, at 48,000 samples a second. */
  const shelf = (hertz: number, corner: number, gain: number): number => {
    const a = 10 ** (gain / 40);
    const w = (2 * Math.PI * corner) / 48000;
    const [c, s] = [Math.cos(w), Math.sin(w) * Math.SQRT2 * Math.sqrt(a)];
    const top = [a * (a + 1 + (a - 1) * c + s), -2 * a * (a - 1 + (a + 1) * c), a * (a + 1 + (a - 1) * c - s)];
    const bottom = [a + 1 - (a - 1) * c + s, 2 * (a - 1 - (a + 1) * c), a + 1 - (a - 1) * c - s];
    const z = (2 * Math.PI * hertz) / 48000;
    const size = (k: number[]): number => Math.hypot(k[0]! + k[1]! * Math.cos(z) + k[2]! * Math.cos(2 * z), k[1]! * Math.sin(z) + k[2]! * Math.sin(2 * z));
    return 20 * Math.log10(size(top) / size(bottom));
  };
  it('take away as much in every octave as was measured', () => {
    SHELL.octaves.forEach((hertz, k) => {
      const filters = SHELL.gain + SHELL.shelves.reduce((sum, [corner, gain]) => sum + shelf(hertz, corner, gain), 0);
      expect(Math.abs(filters + SHELL.loss[k]!), `${hertz} Hz`).toBeLessThan(1.5);
    });
  });
});

describe('where something is', () => {
  it('tells the distance, the side and the pitch of what comes and goes', () => {
    const car = locate(EARS, at(-3, 0, 40), at(0, 0, -20), place());
    expect(car.metres).toBeCloseTo(40.11, 1);
    expect(car.side).toBeGreaterThan(0); // west, on the right
    expect(car.pitch).toBeCloseTo(AIR.sound / (AIR.sound - 20), 2);
    expect(locate(EARS, at(-3, 0, -40), at(0, 0, -20), place()).pitch).toBeCloseTo(AIR.sound / (AIR.sound + 20), 2);
  });
  it('hears nothing special of a car that drives along', () => {
    const rides = { ...EARS, vz: 20 };
    expect(locate(rides, at(0, 0, 30), at(0, 0, 20), place()).pitch).toBeCloseTo(1, 6);
    // and somebody who comes toward it sounds higher than for ears that stand
    expect(locate(rides, at(0, 0, 30), at(0, 0, -20), place()).pitch).toBeGreaterThan(locate(EARS, at(0, 0, 30), at(0, 0, -20), place()).pitch);
  });
  it('survives a car that is just where the ears are, and one from a fairy tale', () => {
    for (const p of [locate(EARS, at(0, 0, 0), at(0, 0, 20), place()), locate(EARS, at(0, 0, 5), at(0, 0, -400), place())]) {
      for (const v of Object.values(p)) expect(Number.isFinite(v)).toBe(true);
      expect(p.pitch).toBeLessThanOrEqual(AIR.pitch[1]);
    }
  });
  it('lets less of the high notes through from far away', () => {
    expect(airLets(5)).toBeGreaterThan(airLets(100));
    expect(airLets(10000)).toBe(AIR.dull);
  });
});

/** Speeds in mph and what was measured in real cabins at the driver's ears, dBA (docs/notes/sound.md says where that comes from). */
describe('a drive', () => {
  const all = (vehicle: keyof typeof INSIDE, mph: number, rpm: number, load: number): number => together([insideEngine(vehicle, rpm, load, 0), insideTyres(vehicle, mph), insideWind(vehicle, mph)]);
  it.each([[25, 1500, 0.2, 56.3], [37, 1500, 0.2, 56.6], [50, 1700, 0.25, 61.3], [62, 2000, 0.3, 66.4]])('at %i mph is as loud as in a real sedan', (mph, rpm, load, dBA) => {
    expect(Math.abs(all('car', mph, rpm, load) - dBA)).toBeLessThan(3.5);
  });
  it('is louder in a truck, and there between 74 and 80 dBA on the highway', () => {
    expect(all('truck', 60, 1400, 0.4)).toBeGreaterThan(72);
    expect(all('truck', 60, 1400, 0.4)).toBeLessThan(80);
  });
  it('has the engine above everything while one pulls away, and the tires above it on the highway', () => {
    expect(insideEngine('car', 5500, 1, 0)).toBeGreaterThan(insideTyres('car', 40) + 8);
    expect(insideTyres('car', 60)).toBeGreaterThan(insideEngine('car', 2000, 0.3, 0) + 3);
  });
  it('never drowns the engine further than was meant, however fast it is, and leaves an idling engine as it is', () => {
    for (const vehicle of ['car', 'truck'] as const) {
      const meant = OVER_ROAD.seat[vehicle];
      const rolls = (mph: number): number => overRoad(insideEngine(vehicle, 1100, -1, 0), insideRoad(vehicle, mph), meant, -1);
      for (const mph of [30, 50, 70, 90]) expect(rolls(mph) - insideRoad(vehicle, mph)).toBeGreaterThanOrEqual(meant.rolls);
      expect(rolls(0) - insideEngine(vehicle, 1100, -1, 0)).toBeLessThan(0.1);
      // the pedal is heard at any speed, although the road holds the engine up
      const pulls = overRoad(insideEngine(vehicle, 1100, 1, 0), insideRoad(vehicle, 70), meant, 1);
      expect(pulls - rolls(70)).toBeGreaterThan(5);
    }
  });
  it('gets louder with every step of the engine brake', () => {
    const steps = [0, 1 / 3, 2 / 3, 1].map((brake) => insideEngine('truck', 1900, -1, brake));
    for (const k of [1, 2, 3]) expect(steps[k]!).toBeGreaterThan(steps[k - 1]! + 1);
  });
});

describe('traffic', () => {
  it('is as loud as the Traffic Noise Model says: 74 dBA for a car at 55 mph, 15 m away', () => {
    expect(passingTyres('car', 55, 15)).toBeCloseTo(73.8, 1);
    expect(passingTyres('car', 55, 30)).toBeCloseTo(67.8, 1);
  });
  const some = (...levels: number[]) => levels.map((level, id) => ({ id, level, voice: null as unknown }));
  it('gives its voices to the loudest, in their order', () => {
    expect(choose(some(50, 70, 60, 65, 40), 45, 3, []).map(({ id }) => id)).toEqual([1, 3, 2]);
  });
  it('leaves out what nobody would hear', () => {
    expect(choose(some(50, 70), 70 + TRAFFIC.below, 6, []).map(({ id }) => id)).toEqual([1]);
    expect(choose(some(50, 70), 200, 6, [])).toEqual([]);
  });
  it('does not take the voice from somebody on the edge, who would get it back a moment later', () => {
    const cars = some(70 - TRAFFIC.below - 1, 70 - TRAFFIC.below - 1, 70 - TRAFFIC.below - TRAFFIC.keeps - 1);
    cars[1]!.voice = cars[2]!.voice = 'mine';
    expect(choose(cars, 70, 6, []).map(({ id }) => id)).toEqual([1]);
  });
  it('does not take the voice from somebody for a little more', () => {
    const cars = some(60, 60 + TRAFFIC.keeps - 1, 30);
    cars[0]!.voice = 'mine';
    expect(choose(cars, 40, 1, []).map(({ id }) => id)).toEqual([0]);
    cars[1]!.level = 60 + TRAFFIC.keeps + 1;
    expect(choose(cars, 40, 1, []).map(({ id }) => id)).toEqual([1]);
  });
});
