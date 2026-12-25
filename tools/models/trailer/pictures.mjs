// Three small pictures. The computer shows a smaller, smoother copy of a picture the further away it is, so rivets and streaks
// drawn this way melt into the wall with distance; made of triangles they would sparkle.
import { noise } from '../parts/roadside.mjs';
import { png, slopeToRgb } from '../shared/pictures.mjs';
import { chance, RIVETS } from './kit.mjs';
import { POST, WALL } from './plan.mjs';

/** Averages `sample(x, y)`, places in pixels, over a grid inside each pixel, for smooth edges. */
function smooth(width, height, channels, sample, sub = 3) {
  const out = new Uint8Array(width * height * channels);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sum = new Array(channels).fill(0);
      for (let i = 0; i < sub; i++) for (let j = 0; j < sub; j++) sample(x + (i + 0.5) / sub, y + (j + 0.5) / sub).forEach((v, k) => { sum[k] += v; });
      sum.forEach((v, k) => { out[(y * width + x) * channels + k] = Math.round(v / sub ** 2); });
    }
  }
  return out;
}

// ---------------------------------------------------------------- rivets
/** Radius and height of a rivet's head and the distance between rivets, metres. */
const HEAD = { radius: 0.0058, height: 0.0026, apart: RIVETS.size / 4 };

/**
 * The rivets along one post inside the wall, as slopes: two columns, and between them and the next post plain sheet. The left
 * column is also used for the rows of rivets on the rails.
 */
export function rivets() {
  const pixels = 256;
  const pixel = RIVETS.size / pixels;
  const ball = (HEAD.radius ** 2 + HEAD.height ** 2) / (2 * HEAD.height);
  return png(pixels, pixels, 3, smooth(pixels, pixels, 3, (x, y) => {
    const [px, py] = [x * pixel, y * pixel];
    let [dx, dy] = [0, 0];
    for (const column of [RIVETS.column, 1 - RIVETS.column]) {
      const [u, v] = [px - column * RIVETS.size, ((py / HEAD.apart) % 1 - 0.5) * HEAD.apart];
      const d = Math.hypot(u, v) || 1e-9;
      // the head falls away from its middle like a ball; round it the sheet is drawn in a little
      const rise = d < HEAD.radius ? -d / Math.sqrt(ball ** 2 - d ** 2) : d < 2.6 * HEAD.radius ? 0.07 * (1 - (d / HEAD.radius - 1) / 1.6) : 0;
      dx += (rise * u) / d;
      dy -= (rise * v) / d; // the rows of a picture run downwards
    }
    // the edges of the post show through the thin sheet
    const edge = Math.abs(px - RIVETS.middle * RIVETS.size) - 0.036;
    if (Math.abs(edge) < 0.004) dx += Math.sign(px - RIVETS.middle * RIVETS.size) * -0.03 * (1 - Math.abs(edge) / 0.004);
    return slopeToRgb(dx, dy);
  }));
}

// ---------------------------------------------------------------- dirt
/**
 * The picture of the dirt is as wide as twelve posts of the wall and starts again after that. It has three strips, one above the
 * other: a wall from rail to rail with its rivets and the joints of its sheets, a plain sheet for doors, skirts and metal, and the
 * roof from its edge to its middle. Each strip has { from, rows } in pixels and the height that it shows, metres.
 */
export const DIRT = {
  width: 12 * POST, pixels: 1024,
  wall: { from: 0, rows: 512, height: WALL.high - WALL.low }, plain: { from: 512, rows: 256, height: 2.5 }, roof: { from: 768, rows: 256, height: 1.26 },
};
/** Row of the picture, 0 to 1, for a place `down` metres below the upper edge of a strip. */
export const inStrip = ({ from, rows, height }, down) => (from + 1 + ((rows - 2) * down) / height) / DIRT.pixels;

/** How much of the light every place throws back, 0 to 1, row by row. Drawn on like dirt on a wall: every stroke makes it darker. */
class Grime {
  value = new Float32Array(DIRT.pixels ** 2).fill(1);
  across = DIRT.pixels / DIRT.width;

  /** Darkens a pixel of a strip by a share. x may run over the edge. */
  dot({ from }, x, row, share) {
    this.value[(from + row) * DIRT.pixels + ((x % DIRT.pixels) + DIRT.pixels) % DIRT.pixels] *= 1 - share;
  }

  /** A streak that water has left: from (x, y) metres it runs `long` metres down. */
  streak(strip, x, y, long, wide, strength, k) {
    const down = strip.rows / strip.height;
    const first = Math.round(y * down);
    const last = Math.min(strip.rows, first + Math.round(long * down));
    const w = Math.max(0.55, wide * this.across);
    for (let row = first; row < last; row++) {
      const t = (row - first) / (long * down);
      const middle = x * this.across + Math.sin(t * 5 + k) * w * 0.35;
      const s = strength * Math.min(1, t * 12 + 0.25) * (1 - t) ** 1.3;
      for (let q = Math.floor(middle - 2.2 * w); q <= middle + 2.2 * w; q++) this.dot(strip, q, row, s * Math.exp(-(((q + 0.5 - middle) / w) ** 2)));
    }
  }

  /** Darkens every pixel of a strip by share(x, y), metres from its left and upper edge. */
  wash(strip, share) {
    for (let row = 0; row < strip.rows; row++) {
      for (let q = 0; q < DIRT.pixels; q++) this.dot(strip, q, row, share((q + 0.5) / this.across, ((row + 0.5) * strip.height) / strip.rows));
    }
  }
}

export function dirt() {
  const g = new Grime();
  sheets(g);
  posts(g);
  roof(g);
  const srgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
  return png(DIRT.pixels, DIRT.pixels, 1, Uint8Array.from(g.value, (v) => Math.round(255 * srgb(v))));
}

/** Clouds of dust, spray from the road that has dried on the lowest half metre, and rain that ran over the upper rail. */
function sheets(g) {
  const { width } = DIRT;
  [DIRT.wall, DIRT.plain].forEach((strip, n) => {
    g.wash(strip, (x, y) => {
      const cloud = 0.05 * noise((x / width) * 8, y * 2.3, 8, 64, 3 + n) + 0.03 * noise((x / width) * 40, y * 5, 40, 64, 5 + n);
      const low = Math.max(0, 1 - (strip.height - y) / 0.85);
      return cloud + low ** 1.8 * (0.05 + 0.2 * noise((x / width) * 90, y * 3.2, 90, 64, 7 + n));
    });
    for (let k = 0; k < 90; k++) {
      const c = (q) => chance(k * 7 + q + n * 911);
      g.streak(strip, c(1) * width, 0, 0.25 + 1.9 * c(2) ** 2, 0.006 + 0.03 * c(3) ** 3, 0.04 + 0.16 * c(4) ** 2, k);
    }
  });
}

/** Rivets with the rust and dirt below them, and at every third post the edge of one sheet over the next. */
function posts(g) {
  const { height } = DIRT.wall;
  for (let post = 0; post < 12; post++) {
    for (const column of [RIVETS.column, 1 - RIVETS.column]) {
      const x = (post + column) * POST;
      // counted from the bottom like the rows in the picture of the rivets, see `riveting` in walls.mjs
      for (let row = 0; (row + 0.5) * HEAD.apart < height; row++) {
        const y = height - (row + 0.5) * HEAD.apart;
        head(g, x, y);
        const c = (n) => chance(post * 131 + row * 17 + n + (column > 0.5 ? 57 : 0));
        if (c(1) < 0.4) g.streak(DIRT.wall, x, y, 0.04 + 0.4 * c(2) ** 2, 0.004 + 0.003 * c(3), 0.05 + 0.13 * c(4) ** 2, row);
      }
    }
    if (post % 3 === 0) joint(g, (post + RIVETS.middle) * POST + 0.036);
  }
}

/** The bows that carry the roof show through it every two feet. Dirt stays along them and beside the rails, and the bare metal is stained. */
export const BOWS = 0.6096;
function roof(g) {
  const { width, roof: strip } = DIRT;
  g.wash(strip, (x, y) => {
    const [u, v] = [x / width, y * 4];
    const stains = 0.10 * noise(u * 14, v * 1.4, 14, 64, 21) + 0.09 * Math.max(0, noise(u * 46, v * 3.1, 46, 64, 22) - 0.45) + 0.05 * noise(u * 190, v * 9, 190, 64, 23);
    const bow = Math.abs((x / BOWS) % 1 - 0.5) * BOWS;
    const line = 0.17 * Math.exp(-((bow / 0.007) ** 2)) + 0.07 * Math.exp(-((bow / 0.05) ** 2));
    const edge = 0.24 * Math.exp(-y / 0.05) + 0.1 * Math.exp(-y / 0.28) * (0.4 + noise(u * 70, 1.5, 70, 64, 24));
    return stains + line * (0.6 + 0.6 * noise(u * 8, v * 2.7, 8, 64, 25)) + edge;
  });
  for (let k = 0; k < 90; k++) {
    const c = (n) => chance(k * 11 + n + 4000);
    g.streak(strip, c(1) * width, 0, 0.15 + 0.9 * c(2) ** 2, 0.008 + 0.03 * c(3) ** 3, 0.04 + 0.14 * c(4) ** 2, k);
  }
}

/** A rivet as it looks in the shade, where slopes show nothing: light above, dark below, with a rim of dirt. */
function head(g, x, y) {
  const reach = Math.ceil(2 * HEAD.radius * g.across) + 1;
  const down = DIRT.wall.rows / DIRT.wall.height;
  const [cx, cy] = [x * g.across, y * down];
  for (let row = Math.floor(cy) - reach; row <= cy + reach; row++) {
    if (row < 0 || row >= DIRT.wall.rows) continue;
    for (let q = Math.floor(cx) - reach; q <= cx + reach; q++) {
      let share = 0;
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
          const [u, v] = [((q + (i + 0.5) / 4 - cx) / g.across) / HEAD.radius, ((row + (j + 0.5) / 4 - cy) / down) / HEAD.radius];
          const d = Math.hypot(u, v);
          share += (d < 1 ? 0.2 + 0.2 * v : d < 1.7 ? 0.16 * (1.7 - d) * (1 + v / d) : 0) / 16;
        }
      }
      if (share) g.dot(DIRT.wall, q, row, share);
    }
  }
}

/** The edge of one sheet over the next: a fine dark line with a little shade beside it. */
function joint(g, x) {
  const middle = x * g.across;
  for (let row = 0; row < DIRT.wall.rows; row++) {
    for (let q = Math.floor(middle) - 5; q <= middle + 5; q++) {
      const d = (q + 0.5 - middle) / g.across;
      g.dot(DIRT.wall, q, row, 0.34 * Math.exp(-((d / 0.003) ** 2)) + (d > 0 ? 0.06 * Math.exp(-d / 0.008) : 0));
    }
  }
}

// ---------------------------------------------------------------- tyres
/**
 * The rubber: once round the tyre is `repeats` pictures side by side; from top to bottom it goes from one edge of the rim over the
 * tread to the other. `reach` is half that way, metres; see the profile in wheel.mjs.
 */
export const TREAD = { repeats: 40, reach: 0.347, width: 0.104, pixels: [96, 256] };

const GROOVES = [-0.066, -0.022, 0.022, 0.066];
/** Height of the rubber at `s` metres from the middle of the tread and `t` (0 to 1) of the way through the picture, metres. */
function rubber(s, t) {
  const far = Math.abs(s);
  const dip = (d, half, deep) => (d < half ? -deep * Math.min(1, (half - d) / 0.0012) : 0);
  if (far < TREAD.width) {
    const groove = Math.min(...GROOVES.map((g) => Math.abs(s - g)));
    const zigzag = Math.abs(((t * 3 + 0.08 * Math.sin(s * 420)) % 1) - 0.5) * 0.027; // fine cuts across the ribs
    return Math.min(dip(groove, 0.0048, 0.009), zigzag < 0.0007 ? -0.002 : 0);
  }
  if (far < 0.142) return dip(Math.abs(t - 0.5) * 0.08, 0.006, 0.003 * Math.max(0, 1 - (far - TREAD.width) / 0.03)); // notches in the shoulder
  const ring = [0.165, 0.182, 0.268, 0.312].reduce((h, r) => Math.max(h, 0.0011 * Math.max(0, 1 - Math.abs(far - r) / 0.0025)), 0);
  const ribbed = far > 0.2 && far < 0.246 ? 0.0004 * Math.sin(t * Math.PI * 2 * 12) : 0; // where makers put their names: only fine ribs here
  return ring + ribbed;
}

/** Slopes of the rubber, and how light it is: dust lies on the tread, and no light reaches the bottom of the grooves. */
export function tread() {
  const [w, h] = TREAD.pixels;
  const place = (x, y) => [(y / h - 0.5) * 2 * TREAD.reach, x / w];
  const round = 0.08; // length of one picture along the tyre, metres
  const e = 0.0009;
  const slopes = smooth(w, h, 3, (x, y) => {
    const [s, t] = place(x, y);
    return slopeToRgb((rubber(s, t + e / round) - rubber(s, t - e / round)) / (2 * e), -(rubber(s + e, t) - rubber(s - e, t)) / (2 * e));
  });
  const grey = smooth(w, h, 1, (x, y) => {
    const [s, t] = place(x, y);
    const depth = Math.min(0, rubber(s, t));
    const far = Math.abs(s);
    const ring = rubber(s, t) > 0.0006 ? 1.1 : 1; // raised rings are rubbed and dusty
    const worn = far < TREAD.width ? 0.72 : far < 0.15 ? 0.76 : (0.84 - 0.1 * Math.abs(Math.sin(far * 90))) * ring;
    return [Math.min(255, 255 * worn * (1 + Math.max(-0.75, depth * 85)) * (1 - 0.06 * noise(t * 8, s * 60, 8, 64, 2)))];
  });
  return { slopes: png(w, h, 3, slopes), grey: png(w, h, 1, grey) };
}
