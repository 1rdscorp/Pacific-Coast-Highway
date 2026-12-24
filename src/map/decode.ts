/** Decoders for the map files. No DOM or Three.js here, so workers and tests can share them. */
import type { RoadChannel, SectionManifest } from './types';

export async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export interface TileBlock {
  l: number; i: number; j: number;
  base: number;
  step: number;
  h: [offset: number, length: number]; // heights
  m: [offset: number, length: number]; // ground materials
  c?: [offset: number, length: number]; // photo (WebP). Absent at level 0, which uses its parent's
}

export interface PackFile { tiles: TileBlock[]; payload: Uint8Array }

export function openPack(buffer: ArrayBuffer): PackFile {
  const head = new DataView(buffer, 0, 12);
  if (head.getUint32(0, false) !== 0x50434854) throw new Error('Not a map pack (bad magic)');
  if (head.getUint32(4, true) !== 1) throw new Error(`Unsupported map pack version ${head.getUint32(4, true)}`);
  const size = head.getUint32(8, true);
  const json = new TextDecoder().decode(new Uint8Array(buffer, 12, size));
  return { tiles: (JSON.parse(json) as { tiles: TileBlock[] }).tiles, payload: new Uint8Array(buffer, 12 + size) };
}

export const blockBytes = (p: PackFile, b: [number, number]): Uint8Array => p.payload.subarray(b[0], b[0] + b[1]);

/**
 * Heights of one tile with a one-sample border: (cells + 3)^2 values, row by row from the north-west.
 * Sample [r][c] sits at x = i*size + (c - 1)*spacing, z = j*size + (r - 1)*spacing.
 */
export async function decodeHeights(p: PackFile, t: TileBlock, cells: number): Promise<Float32Array> {
  const n = cells + 3;
  const raw = await inflate(blockBytes(p, t.h));
  const count = n * n;
  if (raw.length !== count * 2) throw new Error('Height block has the wrong size');
  const q = new Int32Array(count);
  const out = new Float32Array(count);
  for (let r = 0, k = 0; r < n; r++) {
    for (let c = 0; c < n; c++, k++) {
      const zz = raw[k]! | (raw[k + count]! << 8);
      const d = zz & 1 ? -((zz + 1) >> 1) : zz >> 1;
      const left = c > 0 ? q[k - 1]! : 0;
      const up = r > 0 ? q[k - n]! : 0;
      const diag = r > 0 && c > 0 ? q[k - n - 1]! : 0;
      q[k] = d + (r > 0 && c > 0 ? left + up - diag : left + up);
      out[k] = t.base + q[k]! * t.step;
    }
  }
  return out;
}

/** Ground materials: four planes of (cells + 1)^2 bytes, 0..15 each: rock, sand, bare earth, green cover. */
export async function decodeMaterials(p: PackFile, t: TileBlock, cells: number): Promise<Uint8Array> {
  const raw = await inflate(blockBytes(p, t.m));
  if (raw.length !== 4 * (cells + 1) ** 2) throw new Error('Material block has the wrong size');
  return raw;
}

/** Bytes were split by significance before compression; put the floats back together. */
export async function decodeRoad(file: Uint8Array, road: SectionManifest['road']): Promise<Record<RoadChannel, Float32Array>> {
  const raw = await inflate(file);
  const total = road.stations * road.channels.length;
  if (raw.length !== total * 4) throw new Error('road.bin has the wrong size');
  const bytes = new Uint8Array(total * 4);
  for (let k = 0; k < total; k++) for (let b = 0; b < 4; b++) bytes[k * 4 + b] = raw[b * total + k]!;
  const all = new Float32Array(bytes.buffer);
  const out = {} as Record<RoadChannel, Float32Array>;
  road.channels.forEach((name, i) => (out[name] = all.slice(i * road.stations, (i + 1) * road.stations)));
  return out;
}

export async function decodeShore(file: Uint8Array, shore: SectionManifest['shore']): Promise<Uint8Array> {
  const d = await inflate(file);
  if (d.length !== shore.w * shore.h) throw new Error('shore.bin has the wrong size');
  for (let r = 0; r < shore.h; r++) {
    let v = 0;
    for (let c = 0, k = r * shore.w; c < shore.w; c++, k++) d[k] = v = (v + d[k]!) & 255;
  }
  return d;
}

/** Signed metres from the shoreline for a shore.bin byte; positive over water. */
export const shoreMetres = (byte: number): number => Math.sign(byte - 90) * ((byte - 90) / 5) ** 2;
