// Metal letters and badges, flat or following the curve of the bodywork they sit on.
import { Font } from '../font.mjs';
import { put, THREE } from '../lib.mjs';

const heavy = new Font(800);

/** Flat letters `height` meters tall, standing on y = 0 round the middle x = 0 and facing +z. `gap` is extra space between them. */
export function letters(text, height, gap) {
  const path = new THREE.ShapePath();
  const loops = heavy.outlines(text, height, { gap, smooth: 2 });
  path.subPaths = loops.map((loop) => new THREE.Path(loop.map(([x, y]) => new THREE.Vector2(x, y))));
  return new THREE.ShapeGeometry(path.toShapes(false), 1);
}

/**
 * Lays flat shapes on the bodywork round (x, y), `off` meters clear of it. `place(x, y)` gives the point { p, n } of the bodywork
 * there, seen from the front or from behind. Every point follows the curve of the sheet, or half the badge would sink into it.
 */
export function laid(shapes, place, x, y, off) {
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
