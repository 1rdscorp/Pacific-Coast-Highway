// Takes flat pictures of a finished plant, for the cheap version drawn far away.
// A tiny software renderer: no perspective, and a sun that shines from all sides at once.
import { unit } from './shapes.mjs';

/** Directions to look from: which way is right and up in the picture, and which way is nearer. */
const VIEWS = {
  front: (p) => [p[0], p[1], p[2]],
  side: (p) => [-p[2], p[1], p[0]],
  above: (p) => [p[0], -p[2], p[1]],
};

/** Soft daylight on a surface facing `n`: the sky, plus a sun 40 degrees up, averaged over all directions. */
function daylight(n) {
  let sun = 0;
  for (let k = 0; k < 8; k++) sun += Math.max(0, n[1] * 0.64 + (n[0] * Math.cos(k * 0.785) + n[2] * Math.sin(k * 0.785)) * 0.77);
  return 0.3 + 0.1 * n[1] + (sun / 8) * 0.9;
}

/**
 * Draws `shape` as seen from `view`, W * H pixels covering `width` metres across, centred on the plant, and
 * `bottom` to `top` metres up. Calls `put(pixel, texel, shade, normal, petal)` for everything visible. `without` leaves out the petals.
 */
function draw(shape, texels, view, { width, bottom, top }, W, H, put, without = false) {
  const pic = shape.picture;
  const [lo, hi] = view === 'above' ? [-width / 2, width / 2] : [bottom, top];
  const { position: P, normal: N, uv: T, color: C, petal, index } = shape;
  const project = (i) => {
    const [x, y, z] = VIEWS[view]([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
    return { x: ((x + width / 2) / width) * W, y: ((hi - y) / (hi - lo)) * H, z, u: T[i * 2] * pic.width, v: T[i * 2 + 1] * pic.height, shade: C[i * 3], n: [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]] };
  };
  const depth = new Float32Array(W * H).fill(-Infinity);
  const seen = new Array(W * H);
  for (let t = 0; t < index.length; t += 3) {
    if (without && petal[index[t]]) continue;
    const [a, b, c] = [project(index[t]), project(index[t + 1]), project(index[t + 2])];
    const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
    if (Math.abs(area) < 1e-6) continue;
    const x1 = Math.min(W - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
    const y1 = Math.min(H - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
    for (let y = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))); y <= y1; y++) {
      for (let x = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))); x <= x1; x++) {
        const [px, py] = [x + 0.5, y + 0.5];
        const wb = ((px - a.x) * (c.y - a.y) - (c.x - a.x) * (py - a.y)) / area;
        const wc = ((b.x - a.x) * (py - a.y) - (px - a.x) * (b.y - a.y)) / area;
        const wa = 1 - wb - wc;
        if (wa < 0 || wb < 0 || wc < 0) continue;
        const z = a.z * wa + b.z * wb + c.z * wc;
        if (z <= depth[y * W + x]) continue;
        const u = Math.min(pic.width - 1, Math.floor(a.u * wa + b.u * wb + c.u * wc));
        const v = Math.min(pic.height - 1, Math.floor(a.v * wa + b.v * wb + c.v * wc));
        const texel = (v * pic.width + u) * 4;
        if (texels[texel + 3] < 0.5) continue;
        depth[y * W + x] = z;
        seen[y * W + x] = [texel, a.shade * wa + b.shade * wb + c.shade * wc, [0, 1, 2].map((k) => a.n[k] * wa + b.n[k] * wb + c.n[k] * wc), petal[index[t]]];
      }
    }
  }
  seen.forEach((s, pixel) => put(pixel, ...s));
}

/** How bright a plant looks on average from `view`, in linear light. */
function brightness(shape, view, frame) {
  const texels = shape.picture.data;
  let sum = 0;
  let count = 0;
  draw(shape, texels, view, frame, 96, 96, (_, t, shade, n) => {
    const light = 0.2126 * texels[t] ** 2.2 + 0.7152 * texels[t + 1] ** 2.2 + 0.0722 * texels[t + 2] ** 2.2;
    sum += light * shade * daylight(unit(n));
    count++;
  }, true);
  return count ? sum / count : 0;
}

/** Looks at every pixel of a photograph in so many places, across and up. */
const LOOKS = 4;

/**
 * Paints `shape` into `box` of its own picture, seen from `view`, with light tops and dark undersides to its clumps: without its petals, or, if `petals` is true, only those
 * of them that no leaf hides.
 */
export function photograph(shape, box, view, frame, petals = false) {
  const pic = shape.picture;
  const texels = pic.data.slice(); // the leaves without the photographs that are taken now
  const W = box.w * LOOKS;
  const sums = new Float32Array(box.w * box.h * 4);
  draw(shape, texels, view, frame, W, box.h * LOOKS, (pixel, t, shade, n, petal) => {
    if (petals && !petal) return;
    const x = pixel % W;
    const o = (Math.floor((pixel - x) / W / LOOKS) * box.w + Math.floor(x / LOOKS)) * 4;
    const light = (shade * daylight(unit(n))) ** 0.45; // light adds up evenly, the numbers in a picture do not
    for (let k = 0; k < 3; k++) sums[o + k] += texels[t + k] * light;
    sums[o + 3]++;
  }, !petals);
  for (let q = 0; q < sums.length; q += 4) {
    const x = (q / 4) % box.w;
    const o = ((box.y + (q / 4 - x) / box.w) * pic.width + box.x + x) * 4;
    const seen = sums[q + 3];
    for (let k = 0; k < 3; k++) pic.data[o + k] = seen ? sums[q + k] / seen : 0;
    pic.data[o + 3] = seen / LOOKS ** 2;
  }
}

/**
 * Shades `shape` until it looks as bright as `near`, seen from the front and from above. `extra` darkens it
 * further, for models that leave out the shaded inside of the crown.
 */
export function matchShade(shape, near, frame, extra = 1) {
  const both = (s) => brightness(s, 'front', frame) + brightness(s, 'above', frame);
  const gain = (both(near) / both(shape)) * extra;
  shape.color = shape.color.map((v) => Math.min(1, v * gain));
}

/** Brightens or darkens the photographs in `views` until `far`, which shows them, looks as bright as `near`, or so many times as bright. */
export function matchBrightness(far, near, views, frame, extra = 1) {
  const pic = near.picture;
  for (const [view, box] of Object.entries(views)) {
    const gain = ((extra * brightness(near, view, frame)) / brightness(far, view, frame)) ** 0.45;
    for (let y = box.y; y < box.y + box.h; y++) {
      for (let x = box.x; x < box.x + box.w; x++) for (let k = 0; k < 3; k++) pic.data[(y * pic.width + x) * 4 + k] *= gain;
    }
  }
}
