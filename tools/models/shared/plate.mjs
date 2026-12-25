// The license plate: an invented one of the US size, dark characters on cream over a small picture of the coast.
import { Font } from '../font.mjs';
import { THREE } from '../lib.mjs';
import { ease, lerp } from './curves.mjs';

/** 12 by 6 inches, in meters, and the size of its picture. */
export const PLATE = { width: 0.305, height: 0.1525, pixels: [384, 192] };

const COLOUR = {
  ground: [238, 234, 220], sky: [214, 226, 228], ink: [28, 52, 60], sea: [58, 116, 138], foam: [240, 243, 240], sun: [226, 132, 52],
};
const bold = new Font(700);

/** Outlines with the box round each of them, which rules out most places quickly. */
const boxed = (loops) => loops.map((points) => {
  const [xs, ys] = [0, 1].map((k) => points.map((p) => p[k]));
  return { points, box: [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] };
});
/** True inside the outlines: an odd number of them lies to the right. */
function inside(loops, x, y) {
  let odd = false;
  for (const { points, box } of loops) {
    if (x < box[0] || x > box[1] || y < box[2] || y > box[3]) continue;
    for (let k = 0, j = points.length - 1; k < points.length; j = k++) {
      const [a, b] = [points[k], points[j]];
      if ((a[1] > y) !== (b[1] > y) && x < a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])) odd = !odd;
    }
  }
  return odd;
}

/**
 * A setting sun and two waves along the bottom, `text` of at most 7 characters and a small line above it. Returns pixel(u, v) for
 * picture(); lengths are in plate heights.
 */
export function platePicture(text, slogan) {
  // the characters are squeezed until they fit, as on real plates
  const wide = bold.outlines(text, 0.46, { gap: 0.16, smooth: 5 });
  const squeeze = Math.min(1, 0.86 / Math.max(...wide.flat().map(([x]) => x)));
  const main = boxed(wide.map((l) => l.map(([x, y]) => [x * squeeze + 1, y + 0.26])));
  const small = boxed(bold.outlines(slogan, 0.092, { gap: 0.3, smooth: 4 }).map((l) => l.map(([x, y]) => [x + 1, y + 0.80])));
  const colour = (x, y) => {
    if (Math.min(x, y, 2 - x, 1 - y) < 0.022) return COLOUR.ink;
    if (inside(main, x, y) || inside(small, x, y)) return COLOUR.ink;
    const swell = (phase, high) => high + 0.017 * Math.sin(x * 14 + phase);
    if (y < swell(0, 0.105)) return COLOUR.sea;
    if (y < swell(0, 0.105) + 0.012) return COLOUR.foam;
    if (y < swell(1.9, 0.165)) return COLOUR.sea.map((c) => lerp(c, 235, 0.45));
    if (Math.hypot(x - 1.72, y - 0.165) < 0.085) return COLOUR.sun;
    return COLOUR.ground.map((c, k) => lerp(COLOUR.sky[k], c, ease(0.95, 0.4, y)));
  };
  const SUB = 3; // samples along and across each pixel, for smooth edges
  return (u, v) => {
    const sum = [0, 0, 0];
    for (let i = 0; i < SUB; i++) {
      for (let j = 0; j < SUB; j++) {
        const c = colour(2 * u + ((i + 0.5) / SUB - 0.5) * (2 / PLATE.pixels[0]), 1 - v + ((j + 0.5) / SUB - 0.5) / PLATE.pixels[1]);
        for (let k = 0; k < 3; k++) sum[k] += c[k] / SUB ** 2;
      }
    }
    return sum;
  };
}

/** The plate itself, facing +z round the origin. */
export function plate() {
  const g = new THREE.PlaneGeometry(PLATE.width, PLATE.height);
  const { uv } = g.attributes;
  for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - uv.getY(k)); // pictures in GLB files run downwards
  return g;
}
