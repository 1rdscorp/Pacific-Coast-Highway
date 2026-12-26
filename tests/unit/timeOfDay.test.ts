/** The clock in the menu: its figures, what it calls each part of the day, and the colours of the band under it. */
import { describe, expect, it } from 'vitest';
import { Conditions } from '../../src/conditions/Conditions';
import { sunAt } from '../../src/conditions/sunPath';
import type { WeatherName } from '../../src/config/conditions';
import { dimming } from '../../src/ui/dimming';
import { skyAt, skyBand } from '../../src/ui/skyColours';
import { clockTime, DayParts } from '../../src/ui/timeWords';
import { SPOT } from './helpers';

const MINUTE = 1 / 60;
const day = new DayParts(SPOT);
const partOfDay = (hours: number) => day.at(hours);
const SUN = day.sun;
const sunHeight = (hours: number) => (Math.asin(sunAt(SPOT, hours).y) * 180) / Math.PI;

describe('the time in words', () => {
  it('is written as in America', () => {
    const said = [0, 0.5, 5.83, 11.99, 12, 12.75, 17, 19.97, 23.98, 23.999].map(clockTime);
    expect(said).toEqual(['12:00 AM', '12:30 AM', '5:50 AM', '11:59 AM', '12:00 PM', '12:45 PM', '5:00 PM', '7:58 PM', '11:59 PM', '12:00 AM']);
  });

  it('every part of the day has its name, one after the other', () => {
    const names: string[] = [];
    for (let h = 0; h < 24; h += MINUTE) if (partOfDay(h) !== names.at(-1)) names.push(partOfDay(h));
    expect(names).toEqual(['Midnight', 'Night', 'Dawn', 'Sunrise', 'Morning', 'Noon', 'Afternoon', 'Evening', 'Sunset', 'Dusk', 'Night', 'Midnight']);
    expect([5.84, 7.97 + 12, SUN.rise, SUN.set, 17, 20.8, 22.75].map(partOfDay)).toEqual(['Sunrise', 'Sunset', 'Sunrise', 'Sunset', 'Afternoon', 'Dusk', 'Night']);
  });

  it('and the light is what the name says', () => {
    const lux = (h: number) => new Conditions('clear', h).lux();
    for (let h = 0; h < 24; h += MINUTE) {
      const [name, up] = [partOfDay(h), sunHeight(h)];
      if (name === 'Night' || name === 'Midnight') expect(lux(h), clockTime(h)).toBeLessThan(0.5);
      else if (name === 'Dawn' || name === 'Dusk') expect(up > -12.1 && up < 0.5, clockTime(h)).toBe(true);
      else if (name === 'Sunrise' || name === 'Sunset') expect(Math.abs(up + 0.8), clockTime(h)).toBeLessThan(9);
      else expect(lux(h), clockTime(h)).toBeGreaterThan(5000);
    }
  });
});

it('the signs on the screen dim bit by bit from shortly before sunset until it is dark, in rain a little sooner', () => {
  const dark = (hours: number, weather: WeatherName = 'clear') => dimming(new Conditions(weather, hours).lux());
  expect([13, 17, 19.8].map((h) => dark(h))).toEqual([0, 0, 0]);
  expect(dark(SUN.set)).toBeGreaterThan(0.3);
  expect(dark(SUN.set)).toBeLessThan(0.7);
  expect(dark(SUN.set, 'rain')).toBeGreaterThan(dark(SUN.set));
  expect([20.6, 23, 3].map((h) => dark(h))).toEqual([1, 1, 1]);
  for (let h = 19; h < 21.5; h += MINUTE) expect(Math.abs(dark(h) - dark(h - MINUTE)), clockTime(h)).toBeLessThanOrEqual(0.1001);
});

describe('the band under the clock', () => {
  it('is blue by day, warm at the horizon when the sun goes down, and dark at night', () => {
    const bright = ([r, g, b]: readonly number[]) => (r! + g! + b!) / 3;
    const [noon, sunset, night] = [13, SUN.set, 23].map((h) => skyAt(SPOT, h));
    expect(noon!.high[2]).toBeGreaterThan(noon!.high[0] + 60);
    expect(sunset!.low[0]).toBeGreaterThan(sunset!.low[2] + 60);
    expect(sunset!.high[2]).toBeGreaterThan(sunset!.high[0]);
    expect(bright(night!.low)).toBeLessThan(60);
    expect(bright(noon!.low)).toBeGreaterThan(150);
  });

  it('goes through the day without a step, and is the same at both ends', () => {
    for (const part of ['high', 'low'] as const) {
      for (let h = 0.25; h < 24; h += 0.25) {
        const [a, b] = [skyAt(SPOT, h - 0.25)[part], skyAt(SPOT, h)[part]];
        for (const c of [0, 1, 2]) expect(Math.abs(a[c]! - b[c]!), `${part} ${clockTime(h)}`).toBeLessThan(110); // the glow comes quickly
      }
      expect(skyAt(SPOT, 23.9)[part]).toEqual(skyAt(SPOT, 0)[part]);
      expect(skyBand(SPOT, part).match(/rgb/g)).toHaveLength(97);
    }
  });
});
