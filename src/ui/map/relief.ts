/** Asks a worker for the picture under the route map: shaded hills, tinted sea and the coastline. */
import type { MapSection } from '../../map/MapSection';
import type { SectionManifest } from '../../map/types';

/** Detail of the picture, metres per pixel. The finest wide-area terrain is 32 m, the shoreline 8 m. */
const METRES_PER_PIXEL = 16;

export interface ReliefRequest {
  /** Map position of the north-west corner, size in pixels and metres per pixel. */
  x0: number; z0: number; width: number; height: number; step: number;
  cells: number;
  /** The two coarsest terrain levels, which are always loaded for the whole section. */
  tiles: { level: number; i: number; j: number; heights: Float32Array }[];
  shore: SectionManifest['shore'];
  shoreBytes: Uint8Array;
}

/** A picture and the map rectangle it covers. */
export interface Relief { image: ImageBitmap; x0: number; z0: number; x1: number; z1: number }

/** Paints the whole width of the terrain between two map z values. */
export function paintRelief(section: MapSection, north: number, south: number): Promise<Relief> {
  const { cells, levels } = section.manifest.terrain;
  const tiles = [...section.loadedTiles].filter((t) => t.level >= levels - 2);
  const x0 = Math.min(...tiles.map((t) => t.x0));
  const x1 = Math.max(...tiles.map((t) => t.x0 + t.size));
  const step = METRES_PER_PIXEL;
  const width = Math.round((x1 - x0) / step);
  const height = Math.round((south - north) / step);
  const request: ReliefRequest = {
    x0, z0: north, width, height, step, cells, shore: section.manifest.shore, shoreBytes: section.shore,
    tiles: tiles.map(({ level, i, j, heights }) => ({ level, i, j, heights })),
  };
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./relief.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<ImageBitmap>) => {
      worker.terminate();
      resolve({ image: e.data, x0, z0: north, x1, z1: north + height * step });
    };
    worker.onerror = (e) => {
      worker.terminate();
      reject(new Error(e.message || 'The map picture could not be painted'));
    };
    worker.postMessage(request);
  });
}
