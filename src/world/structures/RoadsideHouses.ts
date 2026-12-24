/**
 * Turns a building's footprint into something believable: a few house wings of natural size that together fill the
 * rectangle, look out over the slope and step down it. Plain maths, no Three.js.
 */
import { clamp, random } from '../../core/math';
import type { BuildingInfo } from '../../map/types';

/** Natural size of each model in tools/models/parts/buildings.mjs, metres: along X and along Z. */
export const HOUSE_MODELS = {
  'house-long': [12, 7], 'house-view': [9, 8], cabin: [6, 5.5], barn: [12, 8], 'water-tank': [7.6, 7.6],
} as const;
export type HouseModel = keyof typeof HOUSE_MODELS;

export interface Wing {
  model: HouseModel;
  /** Centre, map coordinates. */
  x: number; z: number;
  /** three.js rotation.y; the view side (+Z of the model) looks along (sin, cos) of it. */
  turn: number;
  /** Size along the model's X and Z. */
  w: number; l: number;
  /** Height of the floor, and of the lowest point the foundation has to reach. */
  floor: number; foot: number;
}

export const MOST_WINGS = 5;
/** A house is dug this far into the slope: 0 = floor level with the lowest corner, 1 = with the highest. */
const DUG_IN = 0.72;
const FLOOR_ABOVE_GROUND = 0.2;
const FOUNDATION_BELOW_GROUND = 0.8;

type Plan = { model: HouseModel; u: number; v: number; w: number; l: number };

/** `height` returns the ground height at a map position. The same building always gives the same house. */
export function houseWings(b: BuildingInfo, height: (x: number, z: number) => number): Wing[] {
  // u runs along the longer side of the footprint, v across it towards the view
  const long = Math.max(b.w, b.l);
  const deep = Math.min(b.w, b.l);
  let turn = b.w >= b.l ? b.yaw : b.yaw + Math.PI / 2;
  const at = (u: number, v: number): [number, number] => [b.x + u * Math.cos(turn) + v * Math.sin(turn), b.z - u * Math.sin(turn) + v * Math.cos(turn)];
  if (height(...at(0, deep / 2 + 5)) > height(...at(0, -deep / 2 - 5))) turn += Math.PI;

  return plan(b, long, deep).map(({ model, u, v, w, l }) => {
    const [x, z] = at(u, v);
    let low = Infinity;
    let high = -Infinity;
    for (const a of [-0.5, 0, 0.5]) for (const c of [-0.5, 0, 0.5]) {
      const h = height(...at(u + a * w, v + c * l));
      low = Math.min(low, h);
      high = Math.max(high, h);
    }
    return { model, x, z, turn, w, l, floor: low + (high - low) * DUG_IN + FLOOR_ABOVE_GROUND, foot: low - FOUNDATION_BELOW_GROUND };
  });
}

/** Which wings go where inside a `long` by `deep` rectangle centred on (0, 0). The view is towards +v. */
function plan(b: BuildingInfo, long: number, deep: number): Plan[] {
  const whole = (model: HouseModel): Plan[] => [{ model, u: 0, v: 0, w: long, l: deep }];
  if (b.kind === 'water_tower') return whole('water-tank');
  if (long < 9.5 && deep < 9.5) return whole('cabin');
  if (['barn', 'stable', 'garage'].includes(b.kind) || b.name === 'Barn') return whole('barn');

  const rnd = random(Math.round(b.x * 7 + b.z * 13));
  const hand = rnd() < 0.5 ? -1 : 1;
  // long and narrow: a row of equal wings under one roof line, like the old naval station's quarters
  if (long / deep > 2.2 || (deep <= 11.5 && long > 14)) {
    const n = Math.max(1, Math.round(long / 13));
    return Array.from({ length: n }, (_, k) => ({ model: 'house-long' as const, u: ((k + 0.5) / n - 0.5) * long, v: 0, w: long / n, l: Math.min(deep, 11.5) }));
  }
  if (deep <= 11.5) return whole(rnd() < 0.5 ? 'house-view' : 'house-long');

  // deep: a main wing along the uphill side and one or two that reach forward from it
  const back = clamp(deep * 0.42, 7, 10);
  const wing = clamp(long * 0.4, 7, 11);
  const reach = Math.min(deep - back, 14);
  const out: Plan[] = [];
  const parts = long > 22 ? 2 : 1;
  for (let k = 0; k < parts; k++) {
    const w = Math.min(long / parts, 17);
    out.push({ model: 'house-long', u: parts > 1 ? (k - 0.5) * w * 0.98 : 0, v: -deep / 2 + back / 2 + (k ? 0.8 : 0), w, l: back });
  }
  const front = -deep / 2 + back + reach / 2 - 0.4;
  const side = Math.min((long - wing) / 2, out.length * 8.5);
  out.push({ model: 'house-view', u: hand * side, v: front, w: wing, l: reach });
  if (long > 24) out.push({ model: rnd() < 0.5 ? 'house-view' : 'cabin', u: -hand * side, v: front, w: wing * 0.85, l: Math.min(reach, 8) });
  return out;
}
