/** How loud an engine is while it does this or that, read from what has been measured (config/engineLoudness.ts). */
import { clamp } from '../../core/math';

/** What the pairs in a row stand for. */
export const STATES = [
  { load: -1, brake: 0 }, { load: 0, brake: 0 }, { load: 0.3, brake: 0 }, { load: 1, brake: 0 }, { load: -1, brake: 1 / 3 }, { load: -1, brake: 2 / 3 }, { load: -1, brake: 1 },
] as const;
const LOADS = STATES.filter(({ brake }) => !brake).map(({ load }) => load);
type Row = readonly (readonly [dBA: number, lufs: number])[];
export interface Loudness { rpm: readonly number[]; outside: readonly Row[]; inside?: readonly Row[] }

/** Which of the two numbers of a pair. */
export const enum As { dBA, lufs }

/** Between the points of a row that rises: the number of the point below, and how far it is to the next one, as one number. */
function placeIn(points: readonly number[], x: number): number {
  let k = 0;
  while (k < points.length - 2 && x > points[k + 1]!) k++;
  return k + clamp((x - points[k]!) / (points[k + 1]! - points[k]!), 0, 1);
}
/** Value of a row at such a place. */
function at(row: Row, place: number, as: As): number {
  const k = Math.min(Math.floor(place), row.length - 2);
  return row[k]![as] + (row[k + 1]![as] - row[k]![as]) * (place - k);
}

/** `load` and `brake` as in EngineState. Give `inside` 1 only for an engine that has been measured there. */
export function loudness(of: Loudness, as: As, rpm: number, load: number, brake: number, inside: 0 | 1): number {
  const rows = inside ? of.inside! : of.outside;
  const speed = placeIn(of.rpm, rpm);
  const low = Math.min(Math.floor(speed), rows.length - 2);
  const pull = placeIn(LOADS, load);
  let sum = 0;
  for (let k = low; k <= low + 1; k++) {
    const row = rows[k]!;
    let level = at(row, pull, as);
    // the steps of the engine brake lie behind the loads, and before the first one of them is the engine that only rolls
    if (brake > 0 && row.length > LOADS.length) {
      const step = brake * 3;
      const rolls = row[0]![as];
      level = Math.max(level, step < 1 ? rolls + (row[LOADS.length]![as] - rolls) * step : at(row, LOADS.length - 1 + Math.min(step, 3), as));
    }
    sum += level * (1 - Math.abs(speed - k));
  }
  return sum;
}
