/**
 * Where the sun and the moon stand. The formulas for the sun are those of the NOAA solar calculator (Spencer 1971), good to about a quarter of a degree.
 * The moon goes along the path of the sun, so many days behind it: near enough for a night drive.
 */
import { clamp, lerp } from '../core/math';

const RAD = Math.PI / 180;
/** Days from one new moon to the next. */
const MONTH = 29.53;
/** Bent light lets us see the sun when its middle is this far below the horizon, and it is up while its upper edge is, radians. */
const RISES = -0.833 * RAD;

/**
 * Moon and stars come a little later every day. The hours after midnight belong to the evening before, so that nothing jumps in the middle of the night. It does at noon, when
 * nobody sees either of them.
 */
const sinceNoon = (hours: number): number => (hours < 12 ? hours + 12 : hours - 12);

export interface Spot { latitude: number; longitude: number; day: number; clocks: number }
/** A direction, one unit long: x east, y up, z south. */
export interface Direction { x: number; y: number; z: number }

/** Of a body that stands `behind` the sun on its yearly path, as a share of that whole circle. */
function bodyAt({ latitude, longitude, day, clocks }: Spot, hours: number, behind: number, out: Direction): Direction {
  const date = (behind ? sinceNoon(hours) : hours - 12) / 24;
  const year = (at: number) => (2 * Math.PI * (at - 1 + date)) / 365;
  const g = year(day);
  const late = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g)); // minutes
  const p = year(day + 365 * behind);
  const tilt = 0.006918 - 0.399912 * Math.cos(p) + 0.070257 * Math.sin(p) - 0.006758 * Math.cos(2 * p) + 0.000907 * Math.sin(2 * p) - 0.002697 * Math.cos(3 * p) + 0.00148 * Math.sin(3 * p);
  const turn = ((hours * 60 + late + 4 * longitude - 60 * clocks) / 4 - 180) * RAD - 2 * Math.PI * behind;
  const north = latitude * RAD;
  out.x = -Math.cos(tilt) * Math.sin(turn);
  out.y = Math.sin(north) * Math.sin(tilt) + Math.cos(north) * Math.cos(tilt) * Math.cos(turn);
  out.z = Math.sin(north) * Math.cos(tilt) * Math.cos(turn) - Math.cos(north) * Math.sin(tilt);
  return out;
}

export const sunAt = (spot: Spot, hours: number, out: Direction = { x: 0, y: 0, z: 0 }): Direction => bodyAt(spot, hours, 0, out);

/**
 * The air bends light, most of all at the horizon: there one sees sun and moon half a degree higher than they stand, and the sun is still in sight when it has set.
 * Formula by T. Saemundsson (1986). Below the horizon, where nobody sees them, the lift fades away.
 */
export function seen(at: Direction, out: Direction = { x: 0, y: 0, z: 0 }): Direction {
  const height = Math.asin(clamp(at.y, -1, 1)) / RAD; // degrees
  const h = Math.max(height, -1.2);
  const lift = (1.02 / 60 / Math.tan((h + 10.3 / (h + 5.11)) * RAD)) * clamp(1 + (height + 1.2) / 2, 0, 1);
  const up = Math.sin(Math.min(90, height + lift) * RAD);
  const flat = Math.sqrt((1 - up * up) / Math.max(1e-12, 1 - at.y * at.y));
  out.x = at.x * flat;
  out.y = up;
  out.z = at.z * flat;
  return out;
}

/** From noon on January 1, 2000 to the beginning of 2024, both in Greenwich: days. In another year the stars are off by up to a degree. */
const DAYS_TO_2024 = 8765.5;

/**
 * Turns a place among the stars into a direction: three rows for east, up and south. Places among the stars have x towards the first point of Aries, where right ascension
 * begins, and z towards the pole.
 */
export function starsTurn({ latitude, longitude, day, clocks }: Spot, hours: number): [number, number, number][] {
  const days = DAYS_TO_2024 + day - 1 + (12 + sinceNoon(hours) - clocks) / 24;
  const angle = (280.4606 + 360.9856474 * days + longitude) * RAD; // sidereal time
  const [c, s, up, flat] = [Math.cos(angle), Math.sin(angle), Math.sin(latitude * RAD), Math.cos(latitude * RAD)];
  return [[-s, c, 0], [flat * c, flat * s, up], [up * c, up * s, -flat]];
}

/** `age` is the age of the moon in days at noon of that day. */
export const moonAt = (spot: Spot, hours: number, age: number, out: Direction = { x: 0, y: 0, z: 0 }): Direction => bodyAt(spot, hours, (age + sinceNoon(hours) / 24) / MONTH, out);

/**
 * Light of the moon compared with that of a full one. It falls much faster than the share of its face that is lit, because its rough ground throws light back to where it comes
 * from: a half moon gives a fifteenth (Krisciunas and Schaefer 1991; the first ten degrees are brighter still).
 */
export function moonStrength(age: number): number {
  const away = Math.abs(180 - (360 * age) / MONTH); // degrees from full
  return lerp(1, 0.64, Math.min(1, away / 10) ** 0.7) * 10 ** (-0.4 * (0.026 * away + 4e-9 * away ** 4));
}

/** The clock at sunrise and sunset, hours. */
export function sunTimes(spot: Spot, height = RISES): { rise: number; set: number } {
  const find = (from: number, to: number): number => {
    let [a, b] = [from, to]; // it is down at `a` and up at `b`
    for (let k = 0; k < 40; k++) {
      const m = (a + b) / 2;
      if (sunAt(spot, m).y > Math.sin(height)) b = m;
      else a = m;
    }
    return (a + b) / 2;
  };
  let noon = 12;
  for (let h = 10; h < 15; h += 1 / 60) if (sunAt(spot, h).y > sunAt(spot, noon).y) noon = h;
  return { rise: find(noon - 12, noon), set: find(noon + 12, noon) };
}
