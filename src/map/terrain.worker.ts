/** Downloads and unpacks terrain packs off the main thread, so driving never stutters while the map streams in. */
import { loadBytes } from '../core/files';
import { blockBytes, decodeHeights, decodeMaterials, openPack } from './decode';
import type { Storey } from './openness';
import { buildTileAttributes, type ParentHeights, type TileAttributes } from './tileMesh';

export interface WorkerRequest {
  id: number;
  /** Full address of the pack, and its size in bytes. */
  url: string;
  size: number;
  cells: number;
  /** Heights of the tiles above those of this pack, up to the coarsest: its own coarsest tiles blend into them, and all of them tell what stands around a place. */
  above: { key: string; heights: Float32Array }[];
  /** How often to try the download before giving up. */
  attempts: number;
}

export interface WorkerTile {
  l: number; i: number; j: number;
  heights: Float32Array;
  attributes: TileAttributes;
  photo: ImageBitmap | null;
}

/** `share` says how much of the file has arrived so far, 0 to 1. */
export type WorkerReply = { id: number; tiles: WorkerTile[] } | { id: number; error: string } | { id: number; share: number };

/** Time between two reports on a download, milliseconds. */
const REPORT_EVERY = 250;

async function unpack(req: WorkerRequest, report: (share: number) => void): Promise<WorkerTile[]> {
  const pack = openPack((await loadBytes(req.url, req.attempts, report, req.size)).buffer);
  const known = new Map(req.above.map((p) => [p.key, p.heights]));
  const heights = await Promise.all(pack.tiles.map((t) => decodeHeights(pack, t, req.cells)));
  pack.tiles.forEach((t, k) => known.set(`${t.l}/${t.i}/${t.j}`, heights[k]!));
  return Promise.all(pack.tiles.map(async (t, k) => {
    const [materials, photo] = await Promise.all([
      decodeMaterials(pack, t, req.cells),
      t.c ? createImageBitmap(new Blob([blockBytes(pack, t.c) as Uint8Array<ArrayBuffer>], { type: 'image/webp' }),
        { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }) : null,
    ]);
    const storeys: Storey[] = [];
    for (let level = t.l, [i, j] = [t.i, t.j]; known.has(`${level}/${i}/${j}`); level++, i >>= 1, j >>= 1) storeys.push({ heights: known.get(`${level}/${i}/${j}`)!, level, i, j });
    const parent: ParentHeights | null = storeys[1]
      ? { heights: storeys[1].heights, spacing: 2 << t.l, east: (t.i & 1) as 0 | 1, south: (t.j & 1) as 0 | 1 } : null;
    return {
      l: t.l, i: t.i, j: t.j, heights: heights[k]!, photo,
      attributes: buildTileAttributes(req.cells, 1 << t.l, heights[k]!, materials, t.base, t.step, parent, storeys),
    };
  }));
}

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const post = (m: WorkerReply, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);
  try {
    let reported = 0;
    const tiles = await unpack(e.data, (share) => {
      const now = performance.now();
      if (now - reported < REPORT_EVERY) return;
      reported = now;
      post({ id: e.data.id, share });
    });
    const move: Transferable[] = [];
    for (const t of tiles) {
      const { height, normal, ground, sky, skyline } = t.attributes;
      move.push(t.heights.buffer, height.buffer, normal.buffer, ground.buffer, sky.buffer, skyline.buffer);
      if (t.photo) move.push(t.photo);
    }
    post({ id: e.data.id, tiles }, move);
  } catch (err) {
    post({ id: e.data.id, error: err instanceof Error ? err.message : String(err) });
  }
};
