/** Height of the terrain exactly as it is drawn close to the camera, so the road's verge can lie on it. */
import type { MapSection, TileData } from '../../map/MapSection';

/** Returns a height lookup in map coordinates, or null where the finest terrain is not loaded. */
export function drawnGround(section: Pick<MapSection, 'manifest' | 'tile'>): (x: number, z: number) => number | null {
  const { cells } = section.manifest.terrain;
  const stride = cells + 3; // the stored grid has a one-sample border
  let tile: TileData | undefined;
  return (x, z) => {
    const i = Math.floor(x / cells);
    const j = Math.floor(z / cells);
    if (tile?.i !== i || tile.j !== j) tile = section.tile(0, i, j);
    if (!tile) return null;
    const u = x - tile.x0;
    const v = z - tile.z0;
    const c = Math.floor(u);
    const r = Math.floor(v);
    const fu = u - c;
    const fv = v - r;
    const h = tile.heights;
    const nw = (r + 1) * stride + c + 1;
    const ne = h[nw + 1]!;
    const sw = h[nw + stride]!;
    // each cell is two triangles split from north-east to south-west (see tileMesh.ts)
    if (fu + fv <= 1) return h[nw]! + (ne - h[nw]!) * fu + (sw - h[nw]!) * fv;
    const se = h[nw + stride + 1]!;
    return se + (sw - se) * (1 - fu) + (ne - se) * (1 - fv);
  };
}
