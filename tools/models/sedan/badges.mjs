// Names on the car: brand and model in metal letters, the badge, and the license plates.
import { extrude, put, THREE } from '../lib.mjs';
import { Font } from '../font.mjs';
import { ease, evenly, lerp } from './curves.mjs';
import { onNose, onTail } from './fittings.mjs';
import { STYLES } from './zones.mjs';

/** Invented names. Change them here and run `npm run models -- sedan`. The plate has room for 7 characters. */
const NAMES = { brand: 'DOVEMONT', model: 'WHIMBREL', plate: 'PCH1937', slogan: 'THE COAST ROAD' };

/** US size license plates, 12 by 6 inches, and where they hang: middle, and how far they lean back (radians). */
const PLATE = { width: 0.305, height: 0.1525, rear: [[0, 0.7935, -2.394], 0.04], front: [[0, 0.437, 2.362], 0.02] };

const [bold, heavy] = [new Font(700), new Font(800)];

/** Flat metal letters, standing on y = 0 and facing +z. */
function letters(text, height, gap) {
  const path = new THREE.ShapePath();
  const loops = heavy.outlines(text, height, { gap, smooth: 2 });
  path.subPaths = loops.map((loop) => new THREE.Path(loop.map(([x, y]) => new THREE.Vector2(x, y))));
  return new THREE.ShapeGeometry(path.toShapes(false), 1);
}

/**
 * The badge of the brand, `width` meters wide and facing +z: a long bar (the road) with a half-disc standing on its left half
 * (the hill, "mont") and another hanging from its right half (the bay). The three do not touch.
 */
export function badge(width, thick = 0.003) {
  const [RADIUS, OUT, GAP, BAR] = [0.22, 0.26, 0.04, 0.08]; // shares of the width; OUT is from the middle to that of a half-disc
  const arc = (from) => evenly(from, from + Math.PI, 12).map((a) => [Math.cos(a) * RADIUS, Math.sin(a) * RADIUS]);
  const hill = arc(0).map(([x, y]) => [x - OUT, y + GAP + BAR / 2]);
  const bay = arc(Math.PI).map(([x, y]) => [x + OUT, y - GAP - BAR / 2]);
  const road = [[-0.5, -BAR / 2], [0.5, -BAR / 2], [0.5, BAR / 2], [-0.5, BAR / 2]];
  return [hill, bay, road].map((shape) => extrude(shape.map(([x, y]) => [x * width, y * width]), thick));
}

/**
 * Lays flat shapes on the bodywork round (x, y), `off` meters clear of it. `place` is onNose or onTail. Every point follows the
 * curve of the sheet, or half the badge would sink into the trunk lid.
 */
function laid(shapes, place, x, y, off) {
  const { n } = place(x, y);
  const side = Math.sign(n[2]); // seen from behind, the car's left is on the left
  return shapes.map((g) => {
    const flat = g.getAttribute('position').clone();
    const spots = put(g, 0, 0, 0, Math.asin(-n[1]), Math.atan2(n[0], n[2]), 0, 1).getAttribute('position'); // turns the normals
    for (let k = 0; k < flat.count; k++) {
      const { p, n: up } = place(x + side * flat.getX(k), y + flat.getY(k));
      spots.setXYZ(k, ...p.map((v, i) => v + up[i] * (off + flat.getZ(k))));
    }
    return g;
  });
}

/** Badge on nose and trunk lid, brand in the black band between the tail lamps, model name low on the right. */
export const lettering = () => [
  ...laid(badge(0.11), onTail, 0, 0.983, 0),
  ...laid(badge(0.095), onNose, 0, 0.625, 0),
  ...laid([letters(NAMES.brand, 0.0135, 0.75)], onTail, 0, 0.8908, 0.0015 - STYLES.lampback.depth),
  ...laid([letters(NAMES.model, 0.0205, 0.12)], onTail, -0.43, 0.738, 0.0015),
];

// ---------------------------------------------------------------- license plate
const COLOUR = {
  ground: [238, 234, 220], sky: [214, 226, 228], ink: [28, 52, 60], sea: [58, 116, 138], foam: [240, 243, 240], sun: [226, 132, 52],
};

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
 * An invented plate: dark characters on cream, a setting sun and two waves along the bottom. Returns pixel(u, v) for
 * picture(); lengths are in plate heights.
 */
export function platePicture() {
  // the characters are squeezed until they fit, as on real plates
  const wide = bold.outlines(NAMES.plate, 0.46, { gap: 0.16, smooth: 5 });
  const squeeze = Math.min(1, 0.86 / Math.max(...wide.flat().map(([x]) => x)));
  const main = boxed(wide.map((l) => l.map(([x, y]) => [x * squeeze + 1, y + 0.26])));
  const small = boxed(bold.outlines(NAMES.slogan, 0.092, { gap: 0.3, smooth: 4 }).map((l) => l.map(([x, y]) => [x + 1, y + 0.80])));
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
        const c = colour(2 * u + ((i + 0.5) / SUB - 0.5) * (2 / PIXELS[0]), 1 - v + ((j + 0.5) / SUB - 0.5) / PIXELS[1]);
        for (let k = 0; k < 3; k++) sum[k] += c[k] / SUB ** 2;
      }
    }
    return sum;
  };
}
export const PIXELS = [384, 192];

export function plates() {
  const { width, height, rear, front } = PLATE;
  const plate = () => {
    const g = new THREE.PlaneGeometry(width, height);
    const { uv } = g.attributes;
    for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - uv.getY(k)); // pictures in GLB files run downwards
    return g;
  };
  return [put(plate(), ...front[0], -front[1]), put(plate(), ...rear[0], rear[1], Math.PI)];
}
