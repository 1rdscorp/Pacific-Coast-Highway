/** The shape of the last few metres between the gravel and the landscape. */
import { LIFT, vergeCurve, vergeHeight } from '../../map/vergeShape';
import type { Column, Grid, Rim, VergeFit } from './RoadMesher';

/** Terrain height at a map position, or null where it is not loaded. */
export type GroundHeight = (x: number, z: number) => number | null;

/** Without ground to lie on, the outer edge stays just under the terrain, so no rim stands proud. */
const DEFAULT_DIVE = 0.03;
/** At a bridge the verge plunges this far below the ground, which closes its end. */
const PLUNGE = 0.5;

/** Height of the verge `out` metres past the gravel, at map position (x, z). */
export function vergeSurface(rim: Rim, out: number, reach: number, onDeck: boolean, fit: VergeFit, x: number, z: number): number {
  const ground = fit.ground?.(x, z) ?? null;
  if (onDeck) return Math.min(rim.edge, ground ?? rim.outer) - PLUNGE;
  if (ground === null) return vergeCurve(rim.edge, rim.outer, out, reach) - (fit.dive ?? DEFAULT_DIVE) * (out / reach);
  return vergeHeight(rim.edge, rim.outer, out, reach, ground);
}

/**
 * The verge touches the ground at its corners, but ground that bulges between them would still poke
 * through as jagged teeth. So look halfway along every edge and raise both ends where the ground is higher.
 */
export function layOnGround(grid: Grid, cols: Column[], ground: GroundHeight): void {
  const across = cols.length;
  const { x, y, z, deck } = grid;
  const raise = new Float64Array(y.length);
  const check = (a: number, b: number) => {
    const h = ground((x[a]! + x[b]!) / 2, (z[a]! + z[b]!) / 2);
    const short = h === null ? 0 : h + LIFT / 2 - (y[a]! + y[b]!) / 2;
    if (short > raise[a]!) raise[a] = short;
    if (short > raise[b]!) raise[b] = short;
  };
  for (let r = 0; r < grid.rows; r++) {
    if (deck[r]! > 0) continue;
    const next = r + 1 < grid.rows && deck[r + 1]! <= 0;
    for (let c = 0; c < across; c++) {
      if (cols[c]!.part !== 'verge') continue;
      const a = r * across + c;
      const beside = c + 1 < across && cols[c + 1]!.part === 'verge';
      if (beside) check(a, a + 1);
      if (next) check(a, a + across);
      if (beside && next) check(a + 1, a + across); // the diagonal the triangles are split along
    }
  }
  for (let k = 0; k < y.length; k++) y[k]! += raise[k]!;
}
