// Simple solid shapes for everything that is bolted to the car or stands inside it.
import { THREE } from '../lib.mjs';
import { vec } from './skin.mjs';

const { cross, dot, minus, unit } = vec;

/** Geometry from loose triangles, each corner { p, n }. */
function fromCorners(corners) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(corners.flatMap((c) => c.p)), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(corners.flatMap((c) => c.n)), 3));
  g.setIndex([...corners.keys()]);
  return g;
}

/**
 * A sheet through rows of points, rows[i][j]. Reflections run on across an edge between rows or columns only where the sheet
 * bends by less than `crease` radians. It faces the way that `facing(point, normal)` is mostly positive.
 */
export function sheet(rows, facing, crease = 0.6) {
  const faces = [];
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < rows[0].length - 1; j++) {
      for (const t of [[[i, j], [i, j + 1], [i + 1, j + 1]], [[i, j], [i + 1, j + 1], [i + 1, j]]]) {
        const [p, q, r] = t.map(([k, l]) => rows[k][l]);
        const face = cross(minus(q, p), minus(r, p));
        if (dot(face, face) > 1e-16) faces.push({ t, face, p });
      }
    }
  }
  const flip = faces.reduce((s, { p, face }) => s + facing(p, face), 0) < 0;
  if (flip) for (const f of faces) f.face = f.face.map((v) => -v);
  const meeting = new Map(); // faces that share a place
  const key = ([i, j]) => rows[i][j].map((v) => Math.round(v * 1e5)).join();
  for (const f of faces) {
    for (const c of f.t) {
      if (!meeting.has(key(c))) meeting.set(key(c), []);
      meeting.get(key(c)).push(f.face);
    }
  }
  const steady = Math.cos(crease);
  return fromCorners(faces.flatMap(({ t, face }) => {
    const own = unit(face);
    const corners = t.map((c) => {
      const alike = meeting.get(key(c)).filter((f) => dot(unit(f), own) > steady);
      return { p: rows[c[0]][c[1]], n: unit([0, 1, 2].map((k) => alike.reduce((s, f) => s + f[k], 0))) };
    });
    return flip ? [corners[0], corners[2], corners[1]] : corners;
  }));
}

/** Which way a sheet should look: along a direction, or away from (1) or towards (-1) the x axis. */
export const towards = (x, y, z) => (_, n) => n[0] * x + n[1] * y + n[2] * z;
export const outwards = (sign = 1) => (p, n) => sign * (n[1] * p[1] + n[2] * p[2]);

/** Turns a profile of [radius, x] points round the x axis, wholly or from one angle to another. */
export function turned(profile, segments, { from = 0, to = 2 * Math.PI, facing = outwards(), crease } = {}) {
  return sheet(Array.from({ length: segments + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / segments;
    return profile.map(([r, x]) => [x, r * Math.cos(a), r * Math.sin(a)]);
  }), facing, crease);
}

/** A cushion: a box with all its edges rounded off. `plump` is 2 for a ball, 4 for a headrest, 8 for a crate. */
export function cushion(w, h, d, plump = 4, cells = [5, 4, 3]) {
  const g = new THREE.BoxGeometry(2, 2, 2, ...cells);
  const { position: p, normal: n } = g.attributes;
  const size = [w / 2, h / 2, d / 2];
  for (let k = 0; k < p.count; k++) {
    const q = [p.getX(k), p.getY(k), p.getZ(k)].map((v) => Math.sign(v) * Math.abs(v) ** 0.8);
    const r = q.reduce((s, v) => s + Math.abs(v) ** plump, 0) ** (1 / plump);
    p.setXYZ(k, ...q.map((v, i) => (v / r) * size[i]));
    n.setXYZ(k, ...unit(q.map((v, i) => (Math.sign(v) * Math.abs(v / r) ** (plump - 1)) / size[i])));
  }
  g.deleteAttribute('uv');
  return g;
}
