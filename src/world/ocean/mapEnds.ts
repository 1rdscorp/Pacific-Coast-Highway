/**
 * Where the maps of the sea end. Beyond its rim a texture answers with the last value that it has, however far away one asks: every piece of shore there would
 * go on as a straight line to the horizon. So the maps fade into open sea before they end, and the land hides that where there is any. Only on the side where
 * the land goes on inland no sea begins.
 */
import { shoreMetres } from '../../map/decode';
import type { MapFrame } from '../../map/types';

/** The maps fade over so many metres before they end. */
const FADES = 50;
/** An end that nobody ever comes to, metres. */
const NEVER = 1e9;

/** Positions of the western, northern, eastern and southern end of a map, metres. */
export type Ends = [west: number, north: number, east: number, south: number];
type Frame = Omit<MapFrame, 'file'>;

export const endsOf = ({ x0, z0, step, w, h }: Frame): Ends => [x0, z0, x0 + (w - 1) * step, z0 + (h - 1) * step];

/** The same for the distances to the mainland (shore.bin). The side that has more land than the others is inland, and no end. */
export function endsOfShore(shore: Uint8Array, frame: Frame): Ends {
  const { w, h } = frame;
  /** Share of the cells along a side that are land. */
  const land = (cells: number, first: number, next: number): number => {
    let sum = 0;
    for (let k = 0; k < cells; k++) sum += Number(shoreMetres(shore[first + k * next]!) < 0);
    return sum / cells;
  };
  const share = [land(h, 0, w), land(w, 0, 1), land(h, w - 1, w), land(w, (h - 1) * w, 1)];
  const inland = share.indexOf(Math.max(...share));
  return endsOf(frame).map((end, side) => (side === inland ? (side < 2 ? -NEVER : NEVER) : end)) as Ends;
}

/** `onMap(place, ends)`: 1 on a map, 0 from its ends on, and something between on the last metres before that. */
export const ON_MAP_GLSL = /* glsl */ `
float onMap(vec2 p, vec4 ends) {
  vec2 inside = min(p - ends.xy, ends.zw - p);
  return smoothstep(0.0, ${FADES.toFixed(1)}, min(inside.x, inside.y));
}`;
