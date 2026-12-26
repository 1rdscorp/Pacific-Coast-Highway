/** What a piece of road knows besides its shape, the same for every point of a row: how much rain water gathers there, and what the land beside it is like. */
import type { MapSection } from '../../map/MapSection';
import { Puddles, type Fill } from '../../map/puddles';
import { bareBeside } from '../../map/roadEdge';
import type { PhotoReader } from '../plants/GroundCover';
import type { RoadStrip } from './RoadMesher';

export interface RowDress {
  /** The first four numbers of Puddles.at, and the last two with, in the third place, how bare the ground beside the asphalt is on this side, see map/roadEdge.ts. */
  hard: Float32Array;
  soft: Float32Array;
  /** Colour of the land beside the road on the aerial photo, and how green it is there according to the map, 0 to 255. */
  land: Uint8Array;
}

/** The land is looked at so many metres past the gravel, where the photo shows no road any more, and averaged over so many rows to either side. */
const ASIDE = 4;
const EVEN = 2;
/** Where there is no photo yet: dry grass. */
const UNKNOWN = [118, 108, 78, 90] as const;

type Section = Pick<MapSection, 'road' | 'finestTile' | 'manifest'>;

export function dressRows(section: Section, strip: RoadStrip, s0: number, s1: number, photo: PhotoReader | null): RowDress {
  const { road } = section;
  const { across, position } = strip;
  const rows = position.length / 3 / across;
  const out: RowDress = { hard: new Float32Array(rows * across * 4), soft: new Float32Array(rows * across * 3), land: new Uint8Array(rows * across * 4) };
  const puddles = Puddles.on(road);
  const beside = [-1, 1].map((side) => landBeside(section, rows, (r) => s0 + ((s1 - s0) * r) / (rows - 1), side, photo));
  const fill: Fill = [0, 0, 0, 0, 0, 0];
  for (let r = 0; r < rows; r++) {
    const s = s0 + ((s1 - s0) * r) / (rows - 1);
    puddles.at(s, fill);
    const [left, right] = [bareBeside(road, s, -1), bareBeside(road, s, 1)];
    // plain loops: this runs while the car drives
    for (let v = r * across, end = v + across; v < end; v++) {
      const side = strip.road[v * 4]! < 0 ? 0 : 1;
      const land = beside[side]!;
      for (let k = 0; k < 4; k++) {
        out.hard[v * 4 + k] = fill[k]!;
        out.land[v * 4 + k] = land[r * 4 + k]!;
      }
      out.soft[v * 3] = fill[4];
      out.soft[v * 3 + 1] = fill[5];
      out.soft[v * 3 + 2] = side ? right : left;
    }
  }
  return out;
}

/** Four bytes for every row. */
function landBeside(section: Section, rows: number, at: (row: number) => number, side: number, photo: PhotoReader | null): Uint8Array {
  const { road } = section;
  const places = Array.from({ length: rows }, (_, r) => road.offset(at(r), side * (road.edge(at(r), side) + ASIDE)));
  const found = new Uint8Array(rows * 4);
  const [x0, z0] = [Math.floor(Math.min(...places.map((p) => p.x))) - 1, Math.floor(Math.min(...places.map((p) => p.z))) - 1];
  const size = Math.ceil(Math.max(...places.map((p) => Math.max(p.x - x0, p.z - z0)))) + 2;
  const { x, z } = places[rows >> 1]!;
  const tile = section.finestTile(x, z);
  const picture = tile && photo ? photo(x0, z0, size, tile).rgba : null;
  places.forEach((p, r) => {
    const k = (Math.floor(p.z - z0) * size + Math.floor(p.x - x0)) * 4;
    const seen = picture && picture[k + 3]! > 0;
    for (let c = 0; c < 3; c++) found[r * 4 + c] = seen ? picture[k + c]! : UNKNOWN[c]!;
    found[r * 4 + 3] = greenAt(section, p.x, p.z) ?? UNKNOWN[3];
  });
  return found.map((_, i) => {
    const [r, c] = [i >> 2, i & 3];
    let sum = 0;
    for (let k = -EVEN; k <= EVEN; k++) sum += found[Math.min(rows - 1, Math.max(0, r + k)) * 4 + c]!;
    return sum / (2 * EVEN + 1);
  });
}

/** Share of green plants according to the map, 0 to 255, or null where nothing is loaded. */
function greenAt(section: Section, x: number, z: number): number | null {
  const t = section.finestTile(x, z);
  if (!t) return null;
  const { cells } = section.manifest.terrain;
  const [c, r] = [Math.round((x - t.x0) / t.spacing), Math.round((z - t.z0) / t.spacing)];
  return t.attributes.ground[(Math.min(cells, Math.max(0, r)) * (cells + 1) + Math.min(cells, Math.max(0, c))) * 4 + 3]!;
}
