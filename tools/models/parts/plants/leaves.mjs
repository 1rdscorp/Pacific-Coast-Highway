// Paints foliage: leafy sprays, grass blades, bark and flowers. All drawn from scratch, no photographs.
// A `box` is the part of the picture to paint in: { x, y, w, h } in pixels, y down.
import { mix, mixColour } from './picture.mjs';

const { PI, sin, cos, abs, hypot, min, max } = Math;

/** One leaf from (x, y) pointing along `angle`. Lighter on one half, with a pale midrib. */
export function leaf(pic, box, x, y, angle, length, width, rgb, { rib = 0.12, blunt = 0.75 } = {}) {
  const [c, s] = [cos(angle), sin(angle)];
  pic.paint(box, x + (c * length) / 2, y + (s * length) / 2, length / 2 + width, (px, py) => {
    const u = ((px - x) * c + (py - y) * s) / length;
    const v = (py - y) * c - (px - x) * s;
    if (u < 0 || u > 1) return null;
    const half = (width / 2) * sin(PI * u ** blunt) ** 0.7;
    if (abs(v) > half) return null;
    const light = 0.8 + 0.3 * u + (v < 0 ? 0.1 : -0.08) + (abs(v) < width * 0.07 ? rib : 0);
    return rgb.map((q) => q * light);
  });
}

/** A tapering curved stroke: a blade of grass, a needle or a twig. `bend` pushes the middle sideways. */
export function blade(pic, box, x0, y0, x1, y1, bend, w0, w1, rgb0, rgb1) {
  const len = hypot(x1 - x0, y1 - y0);
  const mx = (x0 + x1) / 2 - ((y1 - y0) / len) * bend;
  const my = (y0 + y1) / 2 + ((x1 - x0) / len) * bend;
  const steps = max(4, Math.ceil(len / 1.2));
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    const x = (1 - t) ** 2 * x0 + 2 * t * (1 - t) * mx + t * t * x1;
    const y = (1 - t) ** 2 * y0 + 2 * t * (1 - t) * my + t * t * y1;
    const r = mix(w0, w1, t) / 2;
    const rgb = mixColour(rgb0, rgb1, t);
    pic.paint(box, x, y, r + 0.4, (px, py) => (hypot(px - x, py - y) < max(r, 0.25) ? rgb.map((q) => q * (px < x ? 1.1 : 0.92)) : null));
  }
}

/** An uneven round outline: radius multiplier for a direction. */
export function outline(rnd, rough = 0.16) {
  const waves = [3, 5, 7, 11].map((n) => [n, rnd() * 6.28, rough / Math.sqrt(n / 3)]);
  return (a) => 1 - rough + waves.reduce((q, [n, p, k]) => q + k * sin(a * n + p) * 0.6, 0);
}

/**
 * A clump of leafy twigs seen from outside the bush. Twigs point away from `root`. Dark ones are
 * painted first and light ones last, which gives depth without any extra triangles.
 */
export function spray(pic, box, rnd, { twigs, leaves, length, width, dark, light, root = [0.5, 0.8], open = 0.5, round = 0.47, rough = 0.16, stem = null, blunt }) {
  const edge = outline(rnd, rough);
  const [cx, cy] = [box.x + box.w / 2, box.y + box.h / 2];
  const layers = 4;
  for (let q = 0; q < layers; q++) {
    const depth = q / (layers - 1);
    for (let k = 0; k < twigs / layers; k++) {
      const a = rnd() * 2 * PI;
      const reach = Math.sqrt(rnd()) * edge(a) * round;
      const [ex, ey] = [cx + cos(a) * reach * box.w, cy + sin(a) * reach * box.h];
      const dir = Math.atan2(ey - (box.y + root[1] * box.h), ex - (box.x + root[0] * box.w)) + (rnd() - 0.5) * 0.9;
      const size = length * mix(0.75, 1.2, rnd());
      const span = size * (0.55 + leaves * 0.16);
      const [bx, by] = [ex - cos(dir) * span, ey - sin(dir) * span];
      const tone = mix(0.34, 1, depth ** 1.2) * mix(0.8, 1.15, rnd());
      if (stem) blade(pic, box, bx, by, ex, ey, 0, 2, 1.2, stem.map((v) => v * tone), stem.map((v) => v * tone));
      for (let n = 0; n < leaves; n++) {
        const t = (n + 0.5) / leaves;
        const side = n % 2 ? 1 : -1;
        const tip = n === leaves - 1;
        const rgb = mixColour(dark, light, min(1, t * 0.6 + rnd() * 0.5)).map((v) => v * tone);
        leaf(pic, box, mix(bx, ex, t), mix(by, ey, t), dir + (tip ? 0 : side * open * mix(0.7, 1.3, rnd())), size * mix(1, 0.7, t), width * mix(0.8, 1.15, rnd()), rgb, { blunt });
      }
    }
  }
}

/** Fine thread-like foliage (sagebrush, cypress) or pine needles: fans of thin strokes. */
export function fans(pic, box, rnd, { count, needles, length, width, dark, light, fan = 1.2, root = [0.5, 0.8], round = 0.46, rough = 0.18 }) {
  const edge = outline(rnd, rough);
  const [cx, cy] = [box.x + box.w / 2, box.y + box.h / 2];
  for (let k = 0; k < count; k++) {
    const depth = k / count;
    const a = rnd() * 2 * PI;
    const reach = Math.sqrt(rnd()) * edge(a) * round;
    const [ex, ey] = [cx + cos(a) * reach * box.w, cy + sin(a) * reach * box.h];
    const dir = Math.atan2(ey - (box.y + root[1] * box.h), ex - (box.x + root[0] * box.w)) + (rnd() - 0.5) * 0.8;
    const size = length * mix(0.7, 1.25, rnd());
    const [bx, by] = [ex - cos(dir) * size * 0.8, ey - sin(dir) * size * 0.8];
    const tone = mix(0.32, 1, depth ** 1.1) * mix(0.8, 1.15, rnd());
    for (let n = 0; n < needles; n++) {
      const t = needles > 1 ? n / (needles - 1) - 0.5 : 0;
      const d = dir + t * fan + (rnd() - 0.5) * 0.15;
      const l = size * (1 - abs(t) * 0.5) * mix(0.8, 1.1, rnd());
      const rgb = mixColour(dark, light, rnd()).map((v) => v * tone);
      blade(pic, box, bx, by, bx + cos(d) * l, by + sin(d) * l, (rnd() - 0.5) * l * 0.2, width, width * 0.5, rgb.map((v) => v * 0.75), rgb.map((v) => v * 1.1));
    }
  }
}

/**
 * Branch tips that fan out from the bottom of the box, with thin leaves or needles all along them. The sky shows
 * between the tips, so a bush or crown made of these has a feathery outline.
 */
export function sprigs(pic, box, rnd, { branches, needles, length, width, dark, light, stem, spread = 1.3, from = 0.2, angle = 0.75, tuft = 0, root = [0.5, 0.94] }) {
  const [rx, ry] = [box.x + root[0] * box.w, box.y + root[1] * box.h];
  for (let k = 0; k < branches; k++) {
    const depth = k / (branches - 1);
    // evenly spaced directions in a mixed order, each a little off
    const lean = (((k * 7) % branches) + 0.5 + (rnd() - 0.5) * 0.9) / branches * 2 - 1;
    const a = -PI / 2 + lean * spread;
    const reach = box.h * mix(0.62, 0.86, rnd()) * (1 - 0.32 * abs(lean) ** 1.6);
    const bend = (rnd() - 0.5) * reach * 0.3;
    const [ex, ey] = [rx + cos(a) * reach, ry + sin(a) * reach];
    const [mx, my] = [(rx + ex) / 2 - sin(a) * bend, (ry + ey) / 2 + cos(a) * bend];
    const tone = mix(0.42, 1, depth ** 0.9) * mix(0.85, 1.12, rnd());
    blade(pic, box, rx, ry, ex, ey, bend, 3, 1.4, stem.map((v) => v * tone), stem.map((v) => v * tone));
    const stroke = (x, y, d, l) => {
      const rgb = mixColour(dark, light, rnd()).map((v) => v * tone);
      blade(pic, box, x, y, x + cos(d) * l, y + sin(d) * l, (rnd() - 0.5) * l * 0.2, width, width * 0.5, rgb.map((v) => v * 0.75), rgb.map((v) => v * 1.1));
    };
    for (let n = 0; n < needles; n++) {
      const t = mix(from, 1, n / (needles - 1));
      const x = (1 - t) ** 2 * rx + 2 * t * (1 - t) * mx + t * t * ex;
      const y = (1 - t) ** 2 * ry + 2 * t * (1 - t) * my + t * t * ey;
      stroke(x, y, a + (n % 2 ? 1 : -1) * angle * mix(0.5, 1.35, rnd()), length * mix(0.7, 1.15, rnd()) * (1 - 0.35 * t));
    }
    for (let n = 0; n < tuft; n++) stroke(ex, ey, a + (rnd() - 0.5) * 3.6, length * mix(0.6, 1, rnd()));
  }
}

/** Grass standing on the bottom edge of the box, blades leaning out to both sides. */
export function grass(pic, box, rnd, { blades, height, width, base, green, dry, dryness, heads = 0, lean = 0.35 }) {
  for (let k = 0; k < blades; k++) {
    const depth = k / blades;
    const u = rnd() * 2 - 1;
    const x0 = box.x + box.w * (0.5 + u * 0.24);
    const h = box.h * height * mix(0.5, 1, rnd()) * (1 - abs(u) * 0.25);
    const x1 = x0 + (u * 0.8 + (rnd() - 0.5) * 0.9) * lean * box.w;
    const y0 = box.y + box.h;
    const tip = rnd() < dryness ? dry : green;
    const tone = mix(0.55, 1.05, depth) * mix(0.85, 1.12, rnd());
    const head = k > blades * (1 - heads);
    blade(pic, box, x0, y0, x1, y0 - h, (x1 - x0) * -0.35, head ? width * 0.5 : width * mix(0.7, 1.2, rnd()), head ? width * 0.4 : width * 0.25,
      mixColour(base, tip, 0.25).map((v) => v * tone * 0.7), tip.map((v) => v * tone));
    if (!head) continue;
    const dir = Math.atan2(-h, x1 - x0);
    for (let n = 0; n < 7; n++) leaf(pic, box, x1 - cos(dir) * n * 2.2, y0 - h - sin(dir) * n * 2.2, dir + (n % 2 ? 0.45 : -0.45), 7, 2.4, dry.map((v) => v * tone * 1.05));
  }
}

/** A solid wall of foliage for the inside of a bush, dark enough to read as shade. */
export function thicket(pic, box, rnd, draw, shade) {
  pic.paint(box, box.x + box.w / 2, box.y + box.h / 2, max(box.w, box.h), () => shade);
  draw(pic, box, rnd);
}

/** Vertical bark ridges. */
export function bark(pic, box, rnd, dark, light) {
  pic.paint(box, box.x + box.w / 2, box.y + box.h / 2, max(box.w, box.h), () => dark);
  for (let k = 0; k < box.w * 1.6; k++) {
    const x = box.x + rnd() * box.w;
    const y = box.y + rnd() * box.h * 1.2 - box.h * 0.1;
    const l = box.h * mix(0.12, 0.4, rnd());
    const rgb = mixColour(dark, light, rnd() ** 1.3);
    blade(pic, box, x, y, x + (rnd() - 0.5) * 3, y + l, (rnd() - 0.5) * 3, mix(1, 2.6, rnd()), 0.8, rgb, rgb);
  }
}

/** Ice plant from above: fat finger leaves radiating from many shoots, with some open flowers. */
export function succulentMat(pic, box, rnd, { shoots, dark, light, red, flowers, petals }) {
  const edge = outline(rnd, 0.2);
  const [cx, cy] = [box.x + box.w / 2, box.y + box.h / 2];
  const spot = (r) => {
    const a = rnd() * 2 * PI;
    const d = Math.sqrt(rnd()) * edge(a) * r;
    return [cx + cos(a) * d * box.w, cy + sin(a) * d * box.h];
  };
  for (let k = 0; k < shoots; k++) {
    const [x, y] = spot(0.46);
    const tone = mix(0.4, 1.05, (k / shoots) ** 0.9);
    const n = 5 + Math.floor(rnd() * 4);
    const turn = rnd() * PI;
    for (let q = 0; q < n; q++) {
      const a = turn + (q / n) * 2 * PI + (rnd() - 0.5) * 0.4;
      const l = mix(7, 12, rnd());
      const base = mixColour(dark, light, rnd());
      const tip = rnd() < 0.3 ? mixColour(base, red, 0.55) : base;
      blade(pic, box, x, y, x + cos(a) * l, y + sin(a) * l, (rnd() - 0.5) * 4, 3.4, 2.2, base.map((v) => v * tone * 0.75), tip.map((v) => v * tone * 1.1));
    }
  }
  for (let k = 0; k < flowers; k++) {
    const [x, y] = spot(0.4);
    const r = mix(5, 7.5, rnd());
    const n = 16;
    for (let q = 0; q < n; q++) leaf(pic, box, x, y, (q / n) * 2 * PI + rnd() * 0.2, r, 2.2, petals.map((v) => v * mix(0.85, 1.12, rnd())), { rib: 0 });
    pic.paint(box, x, y, r * 0.3, (px, py) => (hypot(px - x, py - y) < r * 0.28 ? [0.92, 0.8, 0.35] : null));
  }
}
