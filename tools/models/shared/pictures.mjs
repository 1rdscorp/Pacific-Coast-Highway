// Small pictures for models, written as PNG files that are stored inside the GLB. picture() in parts/roadside.mjs is for a plain
// coloured one; this is for grey ones and for the slopes of small relief ("normal maps"), and it packs smooth pictures tighter.
// readPng() reads pictures that other scripts of the game have written.
import { crc32, deflateSync, inflateSync } from 'node:zlib';

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

/** Ways to store a row as differences from its neighbours, by their number in the PNG standard. a is to the left, b above, c above left. */
const FILTERS = [
  () => 0, (a) => a, (a, b) => b, (a, b) => (a + b) >> 1,
  (a, b, c) => {
    const [pa, pb, pc] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)];
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  },
];

/** `channels` is 1 for grey and 3 for red, green, blue; `values` holds width x height x channels numbers from 0 to 255, row by row. */
export function png(width, height, channels, values) {
  const size = width * channels;
  const raw = Buffer.alloc((size + 1) * height);
  const at = (row, k) => (row < 0 || k < 0 ? 0 : values[row * size + k]);
  for (let row = 0; row < height; row++) {
    // the usual rule of thumb: the filter that leaves the smallest numbers packs best
    let best = { sum: Infinity };
    FILTERS.forEach((guess, number) => {
      const line = Buffer.alloc(size);
      let sum = 0;
      for (let k = 0; k < size; k++) {
        const left = k - channels;
        const d = (at(row, k) - guess(at(row, left), at(row - 1, k), at(row - 1, left))) & 255;
        line[k] = d;
        sum += d < 128 ? d : 256 - d;
      }
      if (sum < best.sum) best = { sum, number, line };
    });
    raw[row * (size + 1)] = best.number;
    best.line.copy(raw, row * (size + 1) + 1);
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, channels === 1 ? 0 : 2, 0, 0, 0], 8); // 8 bits per channel
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Reads a PNG with 8 bits for each channel and without interlacing: { width, height, values }, with the channels of each pixel one after the other, row by row. */
export function readPng(file) {
  const [width, height, channels] = [file.readUInt32BE(16), file.readUInt32BE(20), { 0: 1, 2: 3, 6: 4 }[file[25]]];
  const packed = [];
  for (let k = 8; k < file.length; k += file.readUInt32BE(k) + 12) {
    if (file.toString('latin1', k + 4, k + 8) === 'IDAT') packed.push(file.subarray(k + 8, k + 8 + file.readUInt32BE(k)));
  }
  const raw = inflateSync(Buffer.concat(packed));
  const size = width * channels;
  const values = new Uint8Array(size * height);
  const at = (row, k) => (row < 0 || k < 0 ? 0 : values[row * size + k]);
  for (let row = 0; row < height; row++) {
    const from = row * (size + 1);
    const guess = FILTERS[raw[from]];
    for (let k = 0; k < size; k++) {
      const left = k - channels;
      values[row * size + k] = raw[from + 1 + k] + guess(at(row, left), at(row - 1, k), at(row - 1, left)); // a byte: 256 is 0 again
    }
  }
  return { width, height, values };
}

/** Stores a PNG in a model, for setBaseColorTexture() or setNormalTexture() of a material. */
export const texture = (m, name, image) => m.doc.createTexture(name).setImage(image).setMimeType('image/png');

/** A slope as the three numbers of a normal map: x to the right and y up in the picture, for a surface that rises by dx and dy. */
export function slopeToRgb(dx, dy) {
  const l = Math.hypot(dx, dy, 1);
  return [-dx / l, -dy / l, 1 / l].map((v) => Math.round((v * 0.5 + 0.5) * 255));
}
