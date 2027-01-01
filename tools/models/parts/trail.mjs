// What stands beside the trails: the board at a trailhead, the posts that count the checkpoints, and the post that a winch can pull at.
// The printed faces of the first two are drawn by src/world/trails/trailFaces.ts and stretched over the "face" meshes.
import { box, cylinder, put, THREE } from '../lib.mjs';
import { paint, paintwork } from './roadside.mjs';

const TIMBER = 0x7b6751;
const TIMBER_DARK = 0x655340;
const STEEL = 0x3c3e40;
const YELLOW = 0xd9a520;
/** Size of the board in the game, meters: the model is 1 x 1 m and is stretched to that. */
const BOARD = { width: 1.524, height: 1.067 };

const blank = (m) => m.material('face', 0xffffff, { roughness: 0.55 });
/** A beam with its long edges cut off, standing on y = 0. */
function beam(wide, deep, high, cut) {
  const [a, b] = [wide / 2, deep / 2];
  const outline = [[-a + cut, -b], [a - cut, -b], [a, -b + cut], [a, b - cut], [a - cut, b], [-a + cut, b], [-a, b - cut], [-a, -b + cut]].map(([x, y]) => new THREE.Vector2(x, y));
  return put(new THREE.ExtrudeGeometry(new THREE.Shape(outline), { depth: high, bevelEnabled: false }), 0, high, 0, Math.PI / 2, 0, 0);
}

export default [
  {
    id: 'trail-board', file: 'trails/board.glb', nodes: ['face', 'board'],
    about: `Board at a trailhead, 1 x 1 m, centered, front faces +Z; "face" receives its words. The game stretches it to ${BOARD.width} x ${BOARD.height} m, so its frame is drawn narrower and lower by that much here. It hangs on two trails/post.glb.`,
    build(m) {
      const wood = paintwork(m, { roughness: 0.9 });
      const [x, y] = [1 / BOARD.width, 1 / BOARD.height]; // one meter in the game
      const face = new THREE.PlaneGeometry(1 - 0.1 * x, 1 - 0.1 * y);
      m.mesh('face', [[face, blank(m)]]);
      const planks = Array.from({ length: 5 }, (_, k) => paint(k % 2 ? TIMBER : TIMBER_DARK, box(1, 0.2 - 0.008 * y, 0.034, 0, -0.4 + 0.2 * k, -0.019)));
      const rail = (w, h, cx, cy) => paint(TIMBER, box(w, h, 0.075, cx, cy, -0.0005));
      m.mesh('board', [[[
        ...planks.flat(),
        ...rail(1, 0.05 * y, 0, 0.5 - 0.025 * y), ...rail(1, 0.05 * y, 0, 0.025 * y - 0.5),
        ...rail(0.05 * x, 1 - 0.1 * y, 0.5 - 0.025 * x, 0), ...rail(0.05 * x, 1 - 0.1 * y, 0.025 * x - 0.5, 0),
        // a plank on top keeps the rain off
        ...paint(TIMBER_DARK, put(box(1 + 0.16 * x, 0.03 * y, 0.2), 0, 0.5 + 0.02 * y, 0.012, 0.09, 0, 0)),
      ], wood]]);
    },
  },
  {
    id: 'trail-post', file: 'trails/post.glb', nodes: ['post'],
    about: 'Timber post of the board at a trailhead, 140 mm square and 1 m tall from y = 0. Stretched to the height needed.',
    build(m) {
      m.mesh('post', [[paint(TIMBER, beam(0.14, 0.14, 1, 0.012)), paintwork(m, { roughness: 0.9 })]]);
    },
  },
  {
    id: 'trail-marker', file: 'trails/marker.glb', nodes: ['face', 'blade'],
    about: 'Flexible marker post for a checkpoint on a trail: a slightly bent blade, 152 mm wide and 1.25 m tall, ground at y = 0, front faces +Z. "face" is the upper 0.45 m of its front and its back, made of reflecting sheet, and receives the number.',
    build(m) {
      // three strips side by side, the outer ones turned back a little, as such posts are
      const [wide, high, thick, back, sheet] = [0.152, 1.25, 0.008, 0.014, 0.45];
      const across = [-0.5, -0.2, 0.2, 0.5];
      const at = (u) => (Math.abs(u) > 0.3 ? -back : 0);
      const front = [];
      const blade = [];
      const quad = (out, a, b, c, d, uv) => out.push([a, b, c, uv && [uv[0], uv[1], uv[2]]], [a, c, d, uv && [uv[0], uv[2], uv[3]]]);
      for (let k = 0; k < 3; k++) {
        const [u, v] = [across[k], across[k + 1]];
        const [p, q] = [[u * wide, at(u)], [v * wide, at(v)]];
        for (const [side, z] of [[1, thick / 2], [-1, -thick / 2]]) {
          const [left, right] = side > 0 ? [p, q] : [q, p];
          const strip = (from, to) => [[left[0], from, left[1] + z], [right[0], from, right[1] + z], [right[0], to, right[1] + z], [left[0], to, left[1] + z]];
          const across = side > 0 ? [u + 0.5, v + 0.5] : [0.5 - v, 0.5 - u];
          quad(front, ...strip(high - sheet, high), [[across[0], 0], [across[1], 0], [across[1], 1], [across[0], 1]]);
          quad(blade, ...strip(0, high - sheet));
        }
        quad(blade, [p[0], high, p[1] + thick / 2], [q[0], high, q[1] + thick / 2], [q[0], high, q[1] - thick / 2], [p[0], high, p[1] - thick / 2]);
      }
      for (const side of [1, -1]) {
        const [x, z] = [(side * wide) / 2, -back];
        const c = [[x, 0, z + thick / 2], [x, 0, z - thick / 2], [x, high, z - thick / 2], [x, high, z + thick / 2]];
        quad(blade, ...(side > 0 ? c : [c[1], c[0], c[3], c[2]]));
      }
      const shape = (list) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(([a, b, c]) => [...a, ...b, ...c]), 3));
        if (list[0][3]) g.setAttribute('uv', new THREE.Float32BufferAttribute(list.flatMap(([, , , uv]) => uv.flat()), 2));
        g.computeVertexNormals();
        return g;
      };
      m.mesh('face', [[shape(front), blank(m)]]);
      m.mesh('blade', [[paint(0x5d3a20, shape(blade)), paintwork(m)]]);
    },
  },
  {
    id: 'trail-winch-post', file: 'trails/winch-post.glb', nodes: ['post'],
    about: 'Post that the hook of a winch can hold on to, where neither a tree nor a boulder is near a hard place of a trail. A log of 0.28 m, 1.05 m above the ground at y = 0 and 0.6 m in it, with two steel rings and a yellow band. The strap goes around it between the rings.',
    build(m) {
      const r = 0.14;
      const log = [
        ...paint(TIMBER, cylinder(r + 0.006, r, 1.6, 14, 0, 0.2, 0)),
        ...paint(0x8a6b4c, cylinder(r, r * 0.72, 0.05, 14, 0, 1.025, 0)),
        ...paint(YELLOW, cylinder(r + 0.004, r + 0.004, 0.14, 14, 0, 0.9, 0)),
        ...paint(STEEL, cylinder(r + 0.01, r + 0.01, 0.045, 14, 0, 0.79, 0), cylinder(r + 0.012, r + 0.012, 0.045, 14, 0, 0.41, 0)),
      ];
      m.mesh('post', [[log, paintwork(m, { roughness: 0.85 })]]);
    },
  },
];
