/** How bright it is and how far one sees, and what headlights and wipers make of it. */
import { describe, expect, it } from 'vitest';
import { daylight, moonlight, sensitivity, under } from '../../src/conditions/brightness';
import { Conditions } from '../../src/conditions/Conditions';
import { moonStrength } from '../../src/conditions/sunPath';
import { WEATHERS, type WeatherName } from '../../src/config/conditions';
import { WIPERS } from '../../src/config/wipers';
import { MPS_TO_MPH } from '../../src/core/math';
import { Outdoors } from '../../src/game/Outdoors';
import type { MapSection } from '../../src/map/MapSection';
import type { CabGlass } from '../../src/vehicles/CabGlass';
import { pours } from '../../src/vehicles/glassWater';
import type { Outside, Vehicle } from '../../src/vehicles/Vehicle';
import { FogBank } from '../../src/world/atmosphere/FogBank';
import { Hills } from '../../src/world/atmosphere/Hills';
import { coarsestTerrain, hasMap, loadRoad } from './helpers';

const rad = (degrees: number) => (degrees * Math.PI) / 180;

describe('brightness', () => {
  it('goes from noon to the stars without a step', () => {
    let before = daylight(rad(90));
    expect(before).toBeCloseTo(124_000, -3);
    for (let h = 89.75; h >= -18; h -= 0.25) {
      const now = daylight(rad(h));
      expect(now, `${h}`).toBeLessThanOrEqual(before);
      expect(now, `${h}`).toBeGreaterThan(before / 2);
      before = now;
    }
    expect(daylight(0)).toBeCloseTo(984, 0);
  });

  it('a full moon gives a third of a lux, a half moon a fifteenth of that, and none but the stars when it is down', () => {
    const at = (height: number, age: number) => moonlight(rad(height), moonStrength(age));
    const [full, half] = [29.53 / 2, 29.53 / 4];
    expect(at(60, full)).toBeCloseTo(0.32, 2);
    expect(at(30, full)).toBeCloseTo(0.16, 1);
    expect(at(60, half) / at(60, full)).toBeCloseTo(0.065, 2);
    expect(at(-5, full)).toBeLessThan(0.001);
  });

  it('a layer of fog takes little light away, a rain cloud most of it', () => {
    // from following rays of light through such layers: depth, height of the sun, share that arrives
    for (const [depth, height, share] of [[1.5, 38, 0.85], [3, 38, 0.74], [6, 38, 0.59], [13.5, 38, 0.41], [30, 60, 0.3], [60, 10, 0.08]] as const) {
      expect(Math.abs(under(depth, Math.sin(rad(height))) - share), `${depth}`).toBeLessThan(0.05);
    }
    const at = (weather: WeatherName) => new Conditions(weather, 13).lux();
    expect(at('clear')).toBeGreaterThan(95_000);
    expect(at('fog') / at('clear')).toBeGreaterThan(0.7);
    expect(at('rain')).toBeGreaterThan(10_000);
    expect(at('rain')).toBeLessThan(35_000);
  });

  it('eyes open up in the dark, but never all the way', () => {
    expect(sensitivity(67_000)).toBeCloseTo(1, 2);
    expect(sensitivity(new Conditions('clear', 17).luxShown())).toBeCloseTo(1, 1);
    for (const hidden of [0, 0.5, 1]) {
      let [before, seen] = [0, Infinity];
      for (let lux = 120_000; lux > 1e-4; lux /= 1.1) {
        const now = sensitivity(lux, hidden);
        expect(now, `${lux}`).toBeGreaterThan(before);
        expect(now * lux, `${lux}`).toBeLessThan(seen); // what is darker looks darker
        [before, seen] = [now, now * lux];
      }
      expect(before).toBeLessThan(hidden ? 200_000 : 60_000); // under clouds even the last light of the night counts
    }
    // on a dull evening, with no glow in the sky, one sees more
    expect(sensitivity(400, 1) / sensitivity(400)).toBeGreaterThan(1.2);
    // how light the land is on a night with the moon behind rain clouds, in fog, and under a clear sky; and the same when the moon is down
    const land = (weather: WeatherName, clock: number) => { const c = new Conditions(weather, clock); return c.luxShown(20) * sensitivity(c.luxShown(20), c.hidden(20)); };
    const nights = (['clear', 'fog', 'rain'] as const).map((weather) => [22.75, 4].map((clock) => land(weather, clock)));
    expect(nights[2]![0]! / nights[0]![0]!, 'under rain clouds nearly as light as in moonlight').toBeGreaterThan(0.8);
    expect(nights[2]![0]).toBeLessThan(nights[0]![0]!);
    for (const [moon, stars] of nights) expect(stars).toBeLessThan(0.25 * moon!);
    // one's own high beams in fog are light that eyes get used to, too
    expect(sensitivity(0.12, 0.8, 0.3) / sensitivity(0.12, 0.8)).toBeCloseTo(0.42, 1);
    const rain = new Conditions('rain', 20);
    expect([rain.hidden(20), rain.hidden(500), new Conditions('clear', 20).hidden(20)]).toEqual([1, 1, 0]);
    const fog = new Conditions('fog', 20);
    expect(fog.hidden(5)).toBeGreaterThan(0.8);
    expect(fog.hidden(140)).toBe(0);
  });

  it('one sees far on a clear day and from above the fog, but not in it', () => {
    const sight = (weather: WeatherName, height: number) => new Conditions(weather).sight(height);
    expect(sight('clear', 60)).toBeGreaterThan(50_000);
    expect(sight('fog', 60)).toBeLessThan(250);
    expect(sight('fog', 170), 'at Hurricane Point').toBeGreaterThan(20_000);
    expect(sight('rain', 60)).toBeGreaterThan(1000);
    expect(sight('rain', 60)).toBeLessThan(4000);
  });
});

/** Somebody who drives in this weather, as far as lamps and wipers are concerned: in the car, unless `glass` and `truck` say otherwise. */
class Drive {
  readonly outdoors = new Outdoors();
  readonly outside: Outside = { headlights: 'off', wipers: 0 };
  height = 60;
  alone = true;
  /** Every change since the beginning: after how many seconds, and what there is from then on. */
  readonly changes: { at: number; headlights: Outside['headlights']; wipers: Outside['wipers'] }[] = [];
  seconds = 0;

  constructor(readonly conditions: Conditions, public mph = 0, private readonly glass: CabGlass | null = null, private readonly truck = false) {
    conditions.pace = 0;
    this.pass(0);
  }

  /** Lets some seconds pass, frame by frame, and gives what is on then. */
  pass(seconds: number, dt = 1 / 30, each: (seconds: number) => void = () => {}): string {
    const { outdoors, conditions, outside, glass } = this;
    for (let k = 0; k < Math.max(1, Math.round(seconds / dt)); k++) {
      const step = seconds ? dt : 0;
      each(this.seconds);
      conditions.update(step);
      const [headlights, wipers] = [outside.headlights, outside.wipers];
      const dash = (this.truck ? { truck: {} } : {}) as Vehicle['dash'];
      outdoors.update(step, conditions, { object: { position: { y: this.height } }, speed: this.mph / MPS_TO_MPH, glass, dash, outside }, this.alone);
      this.seconds += step;
      if (outside.headlights !== headlights || outside.wipers !== wipers) this.changes.push({ at: this.seconds, ...outside });
    }
    return this.now;
  }
  get now(): string { return `${this.outside.headlights} ${this.outside.wipers}`; }

  /** It is another hour or another weather all of a sudden, as in the menus. */
  jump(weather: WeatherName, clock: number): string {
    this.conditions.setWeather(weather, true);
    this.conditions.setTime(clock);
    return this.pass(0);
  }
}
const drive = (weather: WeatherName, clock: number): Drive => new Drive(new Conditions(weather, clock));

describe('headlights and wipers', () => {
  it('look after themselves, and are right at once when time and weather jump', () => {
    const d = drive('clear', 13);
    expect(d.now).toBe('off 0');
    expect(d.jump('clear', 20.8)).toBe('low 0');
    expect(d.jump('clear', 9)).toBe('off 0');
    expect(d.jump('fog', 13)).toBe('low 0');
    expect(d.jump('rain', 13)).toBe('low 1');
    expect(d.jump('clear', 13)).toBe('off 0');
  });

  it('do not flicker at sunset', () => {
    const d = drive('clear', 19.8);
    d.conditions.pace = 1;
    d.pass(3600, 1);
    expect(d.changes.map(({ headlights }) => headlights)).toEqual(['low']);
  });

  it('take the high beams on a dark and empty road, but not in fog, in rain, in town traffic or while there is light in the west', () => {
    const at = (weather: WeatherName, clock: number, mph: number, alone = true) => {
      const d = drive(weather, clock);
      Object.assign(d, { mph, alone });
      d.pass(12);
      return d.outside.headlights;
    };
    expect(at('clear', 23, 45)).toBe('high');
    const low = [at('clear', 23, 20), at('clear', 23, 45, false), at('fog', 23, 45), at('rain', 23, 45), at('clear', 20.4, 45)];
    expect(new Set(low)).toEqual(new Set(['low']));
    expect(at('clear', 13, 45)).toBe('off');
  });

  it('do not change between low and high beams all the time, and stay low if the driver says no', () => {
    const d = drive('clear', 23);
    const at = (mph: number) => { d.mph = mph; d.pass(1); return d.outside.headlights; };
    expect([20, 26, 24, 16, 14, 24, 26].map(at)).toEqual(['low', 'high', 'high', 'high', 'low', 'low', 'high']);
    expect(d.outdoors.press('highBeams')).toBe('High beams off');
    expect([40, 10, 50, 60].map(at)).toEqual(['low', 'low', 'low', 'low']);
    expect(d.outdoors.press('highBeams')).toBe('High beams on');
    expect([60, 10, 40].map(at), 'and look after themselves again').toEqual(['high', 'low', 'high']);
    d.outdoors.press('highBeams');
    at(10);
    expect(d.outdoors.press('highBeams'), 'by hand also when standing').toBe('High beams on');
    expect(at(0)).toBe('high');
    expect([40, 10].map(at), 'until they would be on anyway').toEqual(['high', 'low']);
    d.outdoors.press('highBeams');
    d.jump('clear', 13);
    expect(d.outside.headlights, 'never by day by themselves').toBe('off');
    d.jump('clear', 23);
    expect(at(0), 'and by the next evening that is forgotten').toBe('low');
  });

  it('do what the driver says, until that is what they would do anyway', () => {
    const d = drive('clear', 13);
    const { outdoors } = d;
    expect(outdoors.press('headlights')).toBe('Headlights on');
    expect(d.pass(60)).toBe('low 0');
    expect(outdoors.press('headlights')).toBe('Headlights off');
    expect(d.pass(1)).toBe('off 0');
    outdoors.press('headlights');
    expect(d.jump('clear', 23)).toBe('low 0');
    expect(d.jump('clear', 13), 'switched on by day, they went on by themselves at night, and go off in the morning').toBe('off 0');
    d.jump('clear', 23);
    expect(outdoors.press('highBeams')).toBe('High beams on');
    expect(d.pass(1)).toBe('high 0');
    expect(outdoors.press('highBeams')).toBe('High beams off');
    expect(outdoors.press('headlights')).toBe('Headlights off');
    expect(d.pass(60)).toBe('off 0');
    expect(outdoors.press('highBeams'), 'high beams need the lamps').toBe('High beams on');
    expect(d.pass(1)).toBe('high 0');
  });

  it('that were switched off in the fog come on in the next night, and wipers that were switched off in the next rain', () => {
    const d = drive('fog', 13);
    d.outdoors.press('headlights');
    expect(d.pass(30)).toBe('off 0');
    d.jump('clear', 13);
    expect(d.jump('clear', 23)).toBe('low 0');

    d.jump('rain', 13);
    expect(d.outdoors.press('wipers')).toBe('Wipers off');
    expect(d.pass(30)).toBe('low 0');
    d.conditions.setWeather('clear');
    d.pass(60);
    d.conditions.setWeather('rain');
    expect(d.pass(60)).toBe('low 1');
  });

  it('forget what the driver has switched when a new drive begins', () => {
    const d = drive('rain', 23);
    for (const key of ['headlights', 'wipers'] as const) d.outdoors.press(key);
    expect(d.pass(10)).toBe('off 0');
    d.outdoors.begin();
    expect(d.pass(0)).toBe('low 1');
    d.conditions.setWeather('clear', true);
    d.mph = 50;
    d.pass(1);
    d.outdoors.press('highBeams');
    expect(d.pass(10)).toBe('low 0');
    d.outdoors.begin();
    expect(d.pass(0.1)).toBe('high 0');
  });

  it('never rub on dry glass for long', () => {
    const d = drive('clear', 13);
    expect(d.outdoors.press('wipers')).toBe('No rain: just three wipes');
    expect(d.pass(1)).toBe('off 2');
    expect(d.pass(5)).toBe('off 0');
    d.outdoors.press('wipers');
    d.pass(1);
    expect(d.outdoors.press('wipers'), 'or shorter').toBe('Wipers off');
    expect(d.pass(1)).toBe('off 0');
    // switched off in the rain, and pressed again after it
    d.jump('rain', 13);
    d.outdoors.press('wipers');
    d.pass(5);
    d.conditions.setWeather('clear');
    d.pass(60);
    d.outdoors.press('wipers');
    expect(d.pass(10)).toBe('off 0');
    expect(d.jump('rain', 13)).toBe('low 1');
    // and if it begins to rain while they rub, they go on
    d.jump('clear', 13);
    d.outdoors.press('wipers');
    d.conditions.setWeather('rain');
    d.pass(10);
    expect(d.outside.wipers).toBe(1);
  });

  it('come one after the other when it begins to rain, and go when it is over', () => {
    const d = drive('clear', 13);
    d.conditions.setWeather('rain');
    d.pass(60);
    expect(d.outside).toEqual({ headlights: 'low', wipers: 1 });
    const [wipers, lamps] = [d.changes.find((c) => c.wipers)!.at, d.changes.find((c) => c.headlights === 'low')!.at];
    expect(wipers).toBeGreaterThan(0.5);
    expect(wipers).toBeLessThan(4);
    expect(lamps).toBeGreaterThan(wipers);
    expect(lamps).toBeLessThan(6);
    d.conditions.setWeather('clear');
    d.pass(60);
    expect(d.now).toBe('off 0');
    expect(d.changes).toHaveLength(4);
  });
});

/** The windshields of the two vehicles lean back by so many degrees from upright. */
const LEANS = { car: 63, truck: 28 };

describe.each(['car', 'truck'] as const)('the wipers of the %s', (kind) => {
  const pane = { out: { y: Math.sin(rad(LEANS[kind])), z: Math.cos(rad(LEANS[kind])) } };
  const start = (): Drive => new Drive(new Conditions('rain', 13), 0, { pane: () => pane } as unknown as CabGlass, kind === 'truck');

  it('go now and then standing in ordinary rain, all the time in town, and fast on the highway', () => {
    const d = start();
    const at = (mph: number) => { d.mph = mph; d.pass(20); return d.outside.wipers; };
    expect([0, 25, 35, 55, 25, 0].map(at)).toEqual([1, 2, 2, 3, 2, 1]);
  });

  it('go fast in a downpour, also while the vehicle stands, and now and then in a drizzle at any speed', () => {
    const d = start();
    const { rain } = WEATHERS.rain;
    const downpour = (1.1 * rain * WIPERS[kind].water.hard) / pours(pane, rain, 0);
    d.pass(15, 1 / 30, () => { d.conditions.now.rain = downpour; });
    expect(d.outside.wipers, `${downpour.toFixed(0)} mm per hour`).toBe(3);
    d.mph = 55;
    d.pass(15, 1 / 30, () => { d.conditions.now.rain = 0.8; });
    expect(d.outside.wipers).toBe(1);
  });

  it('do not hunt between two speeds, whatever the vehicle does', () => {
    for (const middle of [10, 28, 45]) {
      const d = start();
      // it goes faster and slower by 7 mph all the time, as on a road with bends
      d.pass(600, 1 / 30, (t) => { d.mph = middle + 7 * Math.sin((2 * Math.PI * t) / 25); });
      expect(d.changes.length, `around ${middle} mph`).toBeLessThanOrEqual(3); // from one speed to the next until it has found the right one
    }
  });
});

describe.skipIf(!hasMap)('on a ride through the real fog', async () => {
  const [road, hills] = hasMap ? [await loadRoad(), Hills.of(await coarsestTerrain() as unknown as MapSection)] : [];

  /** Along the whole route at 45 mph, at an hour that has its own patches of fog, one way or the other. */
  function ride(hour: number, way: 1 | -1): Drive {
    const conditions = new Conditions('fog', hour);
    const bank = new FogBank(hills!);
    conditions.bank = bank;
    bank.jump(conditions.now.wind, hour);
    bank.follow(conditions.now, 0);
    const place = (s: number) => { const p = road!.offset(s, 1.8 * way); conditions.here = { x: p.x, z: p.z }; return p.y + 0.5; };
    const length = road!.length - 120;
    const at = (t: number) => (way > 0 ? 60 + t * (45 / MPS_TO_MPH) : 60 + length - t * (45 / MPS_TO_MPH));
    place(at(0));
    const d = new Drive(conditions, 45);
    d.pass(length / (45 / MPS_TO_MPH), 1 / 30, (t) => { bank.follow(conditions.now, 1 / 30); d.height = place(at(t)); });
    return d;
  }

  it.each([9, 11, 13, 15, 17, 19, 22.75, 1])('at %d hours the lamps change only a few times, and never for a moment', (hour) => {
    for (const way of [1, -1] as const) {
      const { changes } = ride(hour, way);
      expect(changes.length, JSON.stringify(changes)).toBeLessThanOrEqual(5);
      expect(changes.length, 'but above the fog they are different').toBeGreaterThanOrEqual(3);
      changes.forEach(({ at }, k) => { if (k) expect(at - changes[k - 1]!.at, JSON.stringify(changes)).toBeGreaterThan(5); });
    }
  });
});
