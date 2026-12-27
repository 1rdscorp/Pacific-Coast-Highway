// How a file that some web hosts refuse goes into the page for sharing: as JSON text that holds its bytes in base64. Such hosts send every file as it is, so models are packed with gzip first, which makes most of
// them less than half as large. The game knows by the first two bytes whether it has to unpack a model (src/core/files.ts), so one that has been put into public/models by hand works in both versions of the game.
import { gzipSync } from 'node:zlib';

/** Map data is packed already, and a model full of pictures nearly so: whatever does not get smaller stays as it is. */
export function asJson(name, bytes) {
  const packed = name.endsWith('.glb') ? gzipSync(bytes, { level: 9 }) : bytes;
  return JSON.stringify({ encoding: 'base64', base64: Buffer.from(packed.length < bytes.length ? packed : bytes).toString('base64') });
}
