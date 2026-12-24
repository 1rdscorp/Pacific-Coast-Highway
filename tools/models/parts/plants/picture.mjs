// A small picture to paint leaves on, saved as a PNG. Needs nothing but Node.
import { deflateSync } from 'node:zlib';

/** Repeatable random numbers, so every build makes the same plants. */
export function dice(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const mix = (a, b, t) => a + (b - a) * t;
export const mixColour = (a, b, t) => a.map((v, k) => mix(v, b[k], t));
export const colour = (hex) => [(hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];

export class Picture {
  /** Painted `fine` times larger than it is saved, which gives leaves smooth edges. */
  constructor(width, height, fine = 3) {
    this.width = width;
    this.height = height;
    this.fine = fine;
    this.data = new Float32Array(width * fine * height * fine * 4);
  }

  /**
   * Calls `shade(x, y)` for every fine pixel within `r` of (cx, cy) inside `box`. It returns a colour
   * [r, g, b] to paint or null to leave the pixel alone. Positions are in saved pixels.
   */
  paint(box, cx, cy, r, shade) {
    const f = this.fine;
    const w = this.width * f;
    const x0 = Math.max(Math.floor((cx - r) * f), box.x * f);
    const x1 = Math.min(Math.ceil((cx + r) * f), (box.x + box.w) * f - 1);
    const y0 = Math.max(Math.floor((cy - r) * f), box.y * f);
    const y1 = Math.min(Math.ceil((cy + r) * f), (box.y + box.h) * f - 1);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const c = shade((x + 0.5) / f, (y + 0.5) / f);
        if (!c) continue;
        const k = (y * w + x) * 4;
        this.data[k] = c[0];
        this.data[k + 1] = c[1];
        this.data[k + 2] = c[2];
        this.data[k + 3] = 1;
      }
    }
  }

  /** Averages down to the saved size: RGBA floats, colour not multiplied by alpha. */
  small() {
    const { width: w, height: h, fine: f, data } = this;
    const out = new Float32Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let [r, g, b, a] = [0, 0, 0, 0];
        for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) {
          const k = ((y * f + j) * w * f + x * f + i) * 4;
          const q = data[k + 3];
          r += data[k] * q;
          g += data[k + 1] * q;
          b += data[k + 2] * q;
          a += q;
        }
        const o = (y * w + x) * 4;
        if (a > 0) out.set([r / a, g / a, b / a, a / (f * f)], o);
      }
    }
    return out;
  }

  png() {
    const rgba = this.small();
    bleed(rgba, this.width, this.height);
    return encodePng(rgba, this.width, this.height);
  }
}

/** Spreads leaf colour into the empty pixels around it, or distant leaves would get dark outlines. */
function bleed(p, w, h) {
  let edge = [];
  const done = new Uint8Array(w * h);
  for (let k = 0; k < w * h; k++) if (p[k * 4 + 3] > 0) { done[k] = 1; edge.push(k); }
  while (edge.length) {
    const next = [];
    for (const k of edge) {
      const x = k % w;
      const y = (k - x) / w;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const [i, j] = [x + dx, y + dy];
        if (i < 0 || j < 0 || i >= w || j >= h || done[j * w + i]) continue;
        const o = j * w + i;
        done[o] = 1;
        for (let c = 0; c < 3; c++) p[o * 4 + c] = p[k * 4 + c];
        next.push(o);
      }
    }
    edge = next;
  }
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function chunk(type, body) {
  const out = Buffer.alloc(body.length + 12);
  out.writeUInt32BE(body.length, 0);
  out.write(type, 4, 'ascii');
  body.copy(out, 8);
  let c = 0xffffffff;
  for (const b of out.subarray(4, body.length + 8)) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  out.writeUInt32BE((c ^ 0xffffffff) >>> 0, body.length + 8);
  return out;
}

function encodePng(rgba, w, h) {
  const rows = Buffer.alloc(h * (w * 4 + 1));
  const at = (x, y, c) => (x < 0 || y < 0 ? 0 : level(rgba[(y * w + x) * 4 + c], c));
  let k = 0;
  for (let y = 0; y < h; y++) {
    rows[k++] = 4; // "Paeth" filter: store the difference from the best of three neighbours
    for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) {
      const [a, b, d] = [at(x - 1, y, c), at(x, y - 1, c), y ? at(x - 1, y - 1, c) : 0];
      const [pa, pb, pd] = [Math.abs(b - d), Math.abs(a - d), Math.abs(a + b - 2 * d)];
      rows[k++] = (at(x, y, c) - (pa <= pb && pa <= pd ? a : pb <= pd ? b : d)) & 255;
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 6, 0, 0, 0], 8); // 8 bits, RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Colours are kept to 64 steps and alpha to 32: invisible on leaves, and the file is half the size. */
const level = (v, channel) => {
  const n = channel === 3 ? 31 : 63;
  return Math.round((Math.round(Math.min(1, Math.max(0, v)) * n) * 255) / n);
};
