// Road sign hardware. The printed faces are drawn by src/world/signs and stretched over the "face" meshes.
import { box, extrude, put, THREE } from '../lib.mjs';

const aluminium = (m) => m.material('aluminium', 0x9a9d9f, { metallic: 0.7, roughness: 0.5 });
const blank = (m) => m.material('face', 0xffffff, { roughness: 0.45 });

/** Flat outline as a printed front (u, v run 0..1 across its bounding box) and a plain back 3 mm behind. */
function panel(m, outline) {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  const front = new THREE.ShapeGeometry(shape, 6);
  const p = front.attributes.position;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = p.getX(i) + 0.5;
    uv[i * 2 + 1] = p.getY(i) + 0.5;
  }
  front.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  m.mesh('face', [[front, blank(m)]]);
  m.mesh('back', [[put(front.clone(), 0, 0, -0.003, 0, Math.PI, 0), aluminium(m)]]);
}

/** Unit rectangle with rounded corners, r as a fraction of the shorter side. */
function rounded(r) {
  const out = [];
  for (const [cx, cy, a0] of [[0.5 - r, 0.5 - r, 0], [r - 0.5, 0.5 - r, 90], [r - 0.5, r - 0.5, 180], [0.5 - r, r - 0.5, 270]]) {
    for (let k = 0; k <= 4; k++) {
      const a = ((a0 + (k * 90) / 4) * Math.PI) / 180;
      out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  }
  return out;
}

export default [
  {
    id: 'sign-panel', file: 'signs/panel.glb', nodes: ['face', 'back'],
    about: 'Rectangular sign blank, 1 x 1 m, centered, front faces +Z. Stretched to each sign size; "face" receives the printed legend.',
    build: (m) => panel(m, rounded(0.06)),
  },
  {
    id: 'sign-diamond', file: 'signs/diamond.glb', nodes: ['face', 'back'],
    about: 'Diamond warning sign blank, 1 m corner to corner, centered, front faces +Z.',
    build: (m) => panel(m, [[0.5, 0.012], [0.012, 0.5], [-0.012, 0.5], [-0.5, 0.012], [-0.5, -0.012], [-0.012, -0.5], [0.012, -0.5], [0.5, -0.012]]),
  },
  {
    id: 'sign-post', file: 'signs/post.glb', nodes: ['post'],
    about: 'Timber sign post, 89 mm square and 1 m tall from y = 0. Stretched to the height needed.',
    build(m) {
      const wood = m.material('timber', 0x8d7a62, { roughness: 0.95 });
      m.mesh('post', [[box(0.089, 1, 0.089, 0, 0.5, 0), wood]]);
    },
  },
  {
    id: 'postmile-paddle', file: 'signs/postmile.glb', nodes: ['face', 'post'],
    about: 'Caltrans-style postmile paddle: narrow plate on a slim steel post. The plate is 1 x 1 m and is stretched; the post is 1 m tall.',
    build(m) {
      panel(m, rounded(0.08));
      const steel = m.material('steel', 0x6f7376, { metallic: 0.6, roughness: 0.6 });
      m.mesh('post', [[put(extrude([[-0.03, 0], [0.03, 0], [0.03, 0.006], [0.012, 0.03], [-0.012, 0.03], [-0.03, 0.006]], 1), 0, 0.5, -0.02, -Math.PI / 2, 0, 0), steel]]);
    },
  },
];
