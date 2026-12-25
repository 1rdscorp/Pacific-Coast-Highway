// Cuts a skin of sheet metal along lines that were drawn on it, and makes the gaps between panels look like gaps.
import { slope, vec } from './skin.mjs';

/** Lines are cut in steps of this length, metres; those with small round corners in shorter ones. */
const [STEP, FINE_STEP] = [0.03, 0.015];

/**
 * Cuts along a line drawn in one of the views, at several distances from it. A view turns a point and its normal into a place on
 * the drawing, or null where it cannot be seen from there.
 */
export function across(skin, view, line, levels, where = () => true, step = line.closed ? FINE_STEP : STEP) {
  for (const level of levels) {
    skin.cut((p, n) => {
      const q = view(p, n);
      return q && where(q) ? line(...q) - level : null;
    }, step);
  }
}

/**
 * Cuts a gap between two panels, rolls the edges of both over a little and darkens the paint towards it. `gap` is its width and
 * `lip` that of the strip on either side in which the paint gets darker, metres; `shade` is the brightness at the gap and `roll`
 * how far the sheet is rolled over. With `leftOnly` the right side of the car stays whole.
 */
export function seam(skin, { view, line, leftOnly = false }, { gap, lip, shade: dark, roll }) {
  const [a, b, c, d] = line.box;
  const REACH = 0.2; // metres round the line, more than the longest side of a triangle
  const place = (p, n) => {
    const q = view(p, n);
    return q && q[0] > a - REACH && q[0] < b + REACH && q[1] > c - REACH && q[1] < d + REACH ? q : null;
  };
  /** Distance from a parallel on both sides of the line. */
  const beside = (off) => (p, n) => {
    const q = place(p, n);
    return q && Math.abs(line(...q)) - off;
  };
  skin.cut((p, n) => {
    const q = place(p, n);
    return q && line(...q, true);
  }, FINE_STEP);
  skin.cut(beside(gap / 2), FINE_STEP);
  skin.cut(beside(gap / 2 + lip), FINE_STEP);
  skin.p.forEach((p, k) => {
    const n = skin.n[k];
    const far = beside(gap / 2)(p, n);
    if (far === null || far > lip) return;
    const near = 1 - Math.max(0, far) / lip; // 1 at the edge of the gap and in it
    const shade = 1 - (1 - dark) * near;
    if (shade > (skin.shade.get(k) ?? 1)) return; // another gap is closer
    skin.shade.set(k, shade);
    if (leftOnly) skin.leftOnly.add(k);
    if (far < -1e-4) return;
    const away = slope((x, y, z) => beside(0)([x, y, z], n) ?? 0, p);
    const flat = vec.unit(away.map((v, i) => v - n[i] * vec.dot(away, n)));
    skin.bent.set(k, vec.unit(n.map((v, i) => v - roll * near * flat[i])));
  });
}
