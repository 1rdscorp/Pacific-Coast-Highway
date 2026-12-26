/**
 * Shapes the rock near the camera off the main thread: see crag.ts. The first message brings the picture with the heights of the scans, every further one a piece of land,
 * whose rock is wanted either for the picture or, if it is `solid`, cut up for the physics.
 */
import { kindAt, type KindStop } from '../terrain/rockKinds';
import { buildCrag, type CragMesh, type CragPlot } from './crag';
import { cutUp, type CragPieces } from './pieces';
import { Relief } from './relief';

export type CragRequest = { relief: ImageBitmap; kinds: KindStop[] } | { key: string; plot: CragPlot; solid: boolean };
/** Null where there is no steep rock. */
export type CragReply = { key: string; mesh: CragMesh | null } | { key: string; solid: CragPieces | null };

let relief: Relief | null = null;
let kinds: KindStop[] = [];

self.onmessage = ({ data }: MessageEvent<CragRequest>) => {
  if ('relief' in data) {
    const { width, height } = data.relief;
    const pen = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
    pen.drawImage(data.relief, 0, 0);
    data.relief.close();
    relief = Relief.of(pen.getImageData(0, 0, width, height).data, width);
    kinds = data.kinds;
    return;
  }
  const { key, plot, solid } = data;
  const mesh = relief && buildCrag(plot, relief, (_, z) => kindAt(kinds, z));
  if (!solid) return reply({ key, mesh }, mesh ? [mesh.base.buffer, mesh.face.buffer, mesh.normal.buffer, mesh.coarse.buffer, mesh.index.buffer] : []);
  const cut = mesh && cutUp(mesh);
  reply({ key, solid: cut }, cut ? [cut.pieces[0]!.place.buffer, cut.pieces[0]!.index.buffer] : []);
};

const reply = (answer: CragReply, moved: ArrayBufferLike[]): void => (self as unknown as Worker).postMessage(answer, moved as ArrayBuffer[]);
