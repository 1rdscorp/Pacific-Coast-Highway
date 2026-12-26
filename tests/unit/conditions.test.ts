/** Where the sun and the moon stand, how the weather changes, and how the road gets wet and dries. */
import { describe, expect, it } from 'vitest';
import { Conditions } from '../../src/conditions/Conditions';
import { moonAt, sunAt, sunTimes, type Direction } from '../../src/conditions/sunPath';
import { CHANGES, DATE, WEATHERS } from '../../src/config/conditions';
import { manifest, SPOT } from './helpers';

const degrees = (radians: number) => (radians * 180) / Math.PI;
const height = ({ y }: Direction) => degrees(Math.asin(y));
/** Compass direction, degrees clockwise from north. */
const heading = ({ x, z }: Direction) => (degrees(Math.atan2(x, -z)) + 360) % 360;
const clock = (hours: number) => `${Math.floor(hours)}:${String(Math.round((hours % 1) * 60)).padStart(2, '0')}`;

describe('the sun over Big Sur', () => {
  it('rises and sets when the tables say', () => {
    // US Naval Observatory, 2024, for 36.4 N, 121.9 W: day of the year, hours behind Greenwich, sunrise, sunset
    for (const [day, clocks, rise, set] of [[80, -7, '7:10', '19:20'], [156, -7, '5:50', '20:22'], [266, -7, '6:56', '19:03'], [356, -8, '7:16', '16:56']] as const) {
      const found = sunTimes({ ...SPOT, day, clocks });
      const late = (hours: number, table: string) => Math.abs(hours * 60 - Number(table.split(':')[0]) * 60 - Number(table.split(':')[1]));
      expect(late(found.rise, rise), `${day}: ${clock(found.rise)}`).toBeLessThan(2.5);
      expect(late(found.set, set), `${day}: ${clock(found.set)}`).toBeLessThan(2.5);
    }
  });

  it('stands highest in the south, and goes down over the sea', () => {
    const { set } = sunTimes(SPOT);
    expect(height(sunAt(SPOT, 13.1))).toBeCloseTo(76.2, 0);
    expect(Math.abs(heading(sunAt(SPOT, 13.1)) - 180)).toBeLessThan(3);
    expect(height(sunAt(SPOT, 17))).toBeCloseTo(38, 0);
    expect(heading(sunAt(SPOT, set))).toBeCloseTo(299.2, 0);
    for (let h = 0; h < 24; h += 0.5) {
      const { x, y, z } = sunAt(SPOT, h);
      expect(Math.hypot(x, y, z)).toBeCloseTo(1, 9);
    }
  });
});

it('on the coast of another map the sun sets at another time', () => {
  const c = new Conditions('clear', 20.2);
  c.moveTo(manifest().place);
  expect(c.sun.y).toBeGreaterThan(0);
  const { jumps } = c;
  c.moveTo({ latitude: 34.03, longitude: -118.78 }); // Malibu, where that is at 20:02 on this day
  expect(c.sun.y).toBeLessThan(0);
  expect(c.jumps).toBe(jumps + 1);
  expect(clock(sunTimes(c.spot).set)).toMatch(/^20:0[0-4]$/);
});

describe('the moon', () => {
  it('is nearly round, stands in the south at nightfall, and goes down over the sea', () => {
    const lit = (1 - Math.cos((2 * Math.PI * DATE.moon) / 29.53)) / 2; // share of its face, so many days after a new moon
    expect(lit).toBeGreaterThan(0.75);
    expect(lit).toBeLessThan(0.95);
    const [early, late] = [22, 25].map((hours) => moonAt(SPOT, hours, DATE.moon));
    expect(height(early!)).toBeGreaterThan(35);
    expect(Math.abs(heading(early!) - 185)).toBeLessThan(15);
    expect(height(late!)).toBeGreaterThan(15);
    expect(heading(late!)).toBeGreaterThan(225);
  });

  it('is opposite the sun when it is full, and beside it when it is new', () => {
    const dot = (a: Direction, b: Direction) => a.x * b.x + a.y * b.y + a.z * b.z;
    expect(dot(moonAt(SPOT, 12, 29.53 / 2), sunAt(SPOT, 12))).toBeLessThan(-0.95);
    expect(dot(moonAt(SPOT, 12, 0), sunAt(SPOT, 12))).toBeGreaterThan(0.999);
  });
});

describe('time and weather', () => {
  const minutes = (c: Conditions, n: number) => { for (let k = 0; k < n * 60; k++) c.update(1); };

  it('the clock runs at its pace, over midnight too, and can stand still', () => {
    const c = new Conditions('clear', 23.9);
    c.pace = 60;
    minutes(c, 0.25);
    expect(c.clock).toBeCloseTo(0.15, 5);
    c.pace = 0;
    minutes(c, 5);
    expect(c.clock).toBeCloseTo(0.15, 5);
  });

  it('rain comes bit by bit, wets the road and fills its hollows, and leaves them wet for a while', () => {
    const c = new Conditions('clear');
    expect([c.wet, c.puddles, c.raining]).toEqual([0, 0, 0]);
    c.setWeather('rain');
    c.update(1);
    expect(c.now.rain).toBeGreaterThan(0);
    expect(c.now.rain).toBeLessThan(1);
    minutes(c, 1);
    expect(c.now).toEqual({ ...WEATHERS.rain });
    expect(c.wet).toBeGreaterThan(0.8);
    expect(c.puddles).toBeLessThan(0.3);
    minutes(c, 3);
    expect(c.wet).toBe(1);
    expect(c.puddles).toBeCloseTo(WEATHERS.rain.rain / CHANGES.puddles.rain, 5);
    c.setWeather('clear');
    minutes(c, 2);
    expect(c.raining).toBe(0);
    expect(c.wet).toBeGreaterThan(0.4);
    minutes(c, 8);
    expect([c.wet, c.puddles]).toEqual([0, 0]);
  });

  it('fog leaves the road a little damp, and never dry', () => {
    const c = new Conditions('clear');
    c.setWeather('fog');
    let before = 0;
    for (let k = 0; k < 90 * 60; k++) {
      c.update(1 / 60);
      expect(c.wet).toBeGreaterThanOrEqual(before);
      before = c.wet;
    }
    expect(c.wet).toBe(WEATHERS.fog.damp);
    expect(c.wet).toBeGreaterThan(0.05);
    expect(c.wet).toBeLessThan(0.25);
    expect(c.puddles).toBe(0);
    c.setWeather('rain');
    minutes(c, 3);
    c.setWeather('fog');
    minutes(c, 8);
    expect(c.wet).toBe(WEATHERS.fog.damp);
  });

  it('can be there at once, and tells that something has jumped', () => {
    const c = new Conditions('rain', 12);
    expect([c.wet, c.now.rain]).toEqual([1, WEATHERS.rain.rain]);
    const { jumps } = c;
    c.setWeather('fog', true);
    expect([c.wet, c.puddles, c.now.fog, c.jumps]).toEqual([WEATHERS.fog.damp, 0, WEATHERS.fog.fog, jumps + 1]);
    c.setTime(25);
    expect([c.clock, c.jumps]).toEqual([1, jumps + 2]);
  });

  it('a change of mind goes on from what there is', () => {
    const c = new Conditions('clear');
    c.setWeather('rain');
    minutes(c, 0.2);
    const { rain } = c.now;
    c.setWeather('fog');
    c.update(0.001);
    expect(c.now.rain).toBeCloseTo(rain, 2);
    c.setWeather('clear');
    expect(c.coming).toBe(true);
    minutes(c, 1);
    expect([c.coming, c.now]).toEqual([false, { ...WEATHERS.clear }]);
  });

  it('says whether the chosen weather is still on its way', () => {
    const c = new Conditions('clear');
    expect(c.coming).toBe(false);
    c.setWeather('fog');
    expect(c.coming).toBe(true);
    c.setWeather('clear');
    expect(c.coming, 'nothing has happened yet, so nothing has to go back').toBe(false);
    c.setWeather('fog');
    for (let t = 0; t < CHANGES.weather - 1; t++) c.update(1);
    expect(c.coming).toBe(true);
    c.update(1.5);
    expect(c.coming).toBe(false);
    c.setWeather('rain', true);
    expect(c.coming).toBe(false);
  });

  it('is there at once when a new drive begins, and nothing jumps if it is there already', () => {
    const c = new Conditions('clear');
    let { jumps } = c;
    c.begin();
    expect(c.jumps).toBe(jumps);
    c.setWeather('rain');
    c.update(3);
    c.begin();
    expect([c.coming, c.now.rain, c.wet, c.jumps]).toEqual([false, WEATHERS.rain.rain, 1, jumps + 1]);
    c.setWeather('clear');
    minutes(c, 1);
    expect(c.coming).toBe(false);
    expect(c.wet, 'the road is still wet').toBeGreaterThan(0.5);
    ({ jumps } = c);
    c.begin();
    expect([c.wet, c.puddles, c.jumps]).toEqual([0, 0, jumps + 1]);
    c.begin();
    expect(c.jumps).toBe(jumps + 1);
  });

  it('shows itself within a few seconds, and never goes back or jumps on the way', () => {
    for (const [from, to] of [['clear', 'rain'], ['clear', 'fog'], ['rain', 'clear'], ['fog', 'clear'], ['fog', 'rain'], ['rain', 'fog']] as const) {
      const c = new Conditions(from, 13);
      c.setWeather(to);
      const way = () => (['fog', 'rain'] as const).map((key) => (WEATHERS[from][key] === WEATHERS[to][key] ? 1 : (c.now[key] - WEATHERS[from][key]) / (WEATHERS[to][key] - WEATHERS[from][key])));
      let before = [0, 0];
      for (let k = 1; k <= CHANGES.weather * 60 + 1; k++) {
        c.update(1 / 60);
        const now = way();
        now.forEach((share, i) => {
          if (before[i] === 0 && share === 1 && k === 1) return; // this number is the same in both
          expect(share).toBeGreaterThanOrEqual(before[i]!);
          expect(share - before[i]!, `${from} to ${to}, frame ${k}`).toBeLessThan(2.1 / (CHANGES.weather * 60));
        });
        if (k === 4 * 60) expect(Math.min(...now), `${from} to ${to} after four seconds`).toBeGreaterThan(0.25);
        before = now;
      }
      expect(before).toEqual([1, 1]);
    }
  });
});
