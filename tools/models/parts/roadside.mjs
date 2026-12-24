// Small roadside hardware: marker posts, boulders, and what closes the road at both ends of the map.
// The drawing helpers at the top (paint, stripes, pictures, letters) are shared with the other roadside models.
import { crc32, deflateSync } from 'node:zlib';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { box, cylinder, extrude, put, THREE } from '../lib.mjs';

const lerp = (a, b, t) => a + (b - a) * t;

/** Colours whole shapes, so parts of different colours can share one material and one draw call. */
export function paint(hex, ...shapes) {
  const c = new THREE.Color(hex);
  return shapes.flat().map((g) => {
    const n = g.attributes.position.count;
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, k) => [c.r, c.g, c.b][k % 3]), 3));
    return g;
  });
}

/** The material that goes with paint(). */
export const paintwork = (m, options = {}) => m.material('painted', 0xffffff, { vertexColors: true, roughness: 0.75, ...options });

/** Drops the faces of a box that nobody sees. `keep` lists the ones that stay: any of +x -x +y -y +z -z. */
export function boxFaces(g, ...keep) {
  const index = [...g.index.array];
  g.setIndex(['+x', '-x', '+y', '-y', '+z', '-z'].flatMap((f, k) => (keep.includes(f) ? index.slice(k * 6, k * 6 + 6) : [])));
  return g;
}

/** Smooth repeating noise, 0..1. The pattern repeats after `nx` by `ny` cells. */
export function noise(x, y, nx, ny, seed = 0) {
  const wrap = (v, n) => ((v % n) + n) % n;
  const at = (i, j) => {
    const h = Math.sin(wrap(i, nx) * 127.1 + wrap(j, ny) * 311.7 + seed * 74.7) * 43758.5453;
    return h - Math.floor(h);
  };
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const ease = (t) => t * t * (3 - 2 * t);
  const [u, v] = [ease(x - i), ease(y - j)];
  return lerp(lerp(at(i, j), at(i + 1, j), u), lerp(at(i, j + 1), at(i + 1, j + 1), u), v);
}

/** Gives a material a small picture stored inside the GLB. `pixel(u, v)` returns [r, g, b] in 0..255; v runs downwards. */
export function picture(m, material, name, width, height, pixel) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0, o = 0; y < height; y++) {
    o++; // each row starts with a zero: "no filter"
    for (let x = 0; x < width; x++) for (const c of pixel((x + 0.5) / width, (y + 0.5) / height)) raw[o++] = Math.min(255, Math.max(0, Math.round(c)));
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2, 0, 0, 0], 8); // 8 bits per channel, RGB
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
  material.setBaseColorTexture(m.doc.createTexture(name).setImage(png).setMimeType('image/png'));
}

/** Keeps the part of a convex outline where a*x + b*y <= c. */
function clip(points, a, b, c) {
  return points.flatMap((p, i) => {
    const q = points[(i + 1) % points.length];
    const [dp, dq] = [a * p[0] + b * p[1] - c, a * q[0] + b * q[1] - c];
    const cross = () => [lerp(p[0], q[0], dp / (dp - dq)), lerp(p[1], q[1], dp / (dp - dq))];
    return dp <= 0 ? (dq <= 0 ? [p] : [p, cross()]) : dq <= 0 ? [cross()] : [];
  });
}

/**
 * A flat board facing +Z with 45 degree stripes in two colours. The stripes run down towards the middle ("pass
 * nowhere", for closed roads) or down and `outwards` from it ("pass either side", for things standing beside traffic).
 */
export function stripedBoard(w, h, band, colours, outwards = false) {
  const out = [];
  for (const [x0, x1, side] of [[-w / 2, 0, -1], [0, w / 2, 1]]) {
    const dir = outwards ? side : -side;
    const reach = Math.ceil((w + h) / band);
    for (let k = -reach; k <= reach; k++) {
      // a stripe is the set of points with k * band <= (dir * x + y) / sqrt(2) < (k + 1) * band
      let p = [[x0, -h / 2], [x1, -h / 2], [x1, h / 2], [x0, h / 2]];
      p = clip(p, dir * Math.SQRT1_2, Math.SQRT1_2, (k + 1) * band);
      if (p.length > 2) p = clip(p, -dir * Math.SQRT1_2, -Math.SQRT1_2, -k * band);
      if (p.length > 2) out.push(...paint(colours[k & 1], new THREE.ShapeGeometry(new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x, y))))));
    }
  }
  return out;
}

// Letter outlines from the Overpass Bold typeface (SIL Open Font License 1.1): [advance width, outline], 1400 units tall.
const CAPITAL = 1400;
const LETTERS = {
  A: [1434, 'M60 0 593 1400H839L1374 0H1095L984 296H449L340 0ZM533 533H898L758 908Q751 925 743 946Q735 967 728 988Q721 1010 716 1026Q711 1010 704 988Q697 967 689 946Q681 925 674 908Z'],
  C: [1277, 'M699 -22Q536 -22 424 41Q311 104 242 208Q174 313 143 441Q112 569 112 700Q112 824 144 952Q175 1079 244 1186Q314 1294 426 1359Q538 1424 699 1424Q832 1424 930 1380Q1028 1335 1092 1264Q1157 1194 1191 1117L959 1009Q925 1061 889 1098Q853 1136 808 1156Q762 1177 699 1177Q609 1177 548 1134Q487 1090 450 1019Q413 948 397 864Q381 780 381 700Q381 615 399 531Q417 447 456 378Q495 309 555 268Q615 226 699 226Q789 226 850 276Q912 327 960 406L1197 317Q1152 220 1084 143Q1016 66 921 22Q826 -22 699 -22Z'],
  D: [1420, 'M166 0V1400H638Q820 1400 948 1340Q1076 1281 1156 1180Q1235 1080 1272 956Q1308 831 1308 700Q1308 580 1274 457Q1239 334 1161 230Q1083 127 952 64Q822 0 630 0ZM425 246H657Q764 246 837 286Q910 327 954 394Q999 460 1020 540Q1040 621 1040 700Q1040 784 1019 865Q998 946 954 1012Q910 1078 842 1117Q774 1156 679 1156H425Z'],
  E: [1248, 'M166 0V1400H1112V1154H425V846H832V600H425V248H1154V0Z'],
  H: [1442, 'M166 0V1400H425V845H1017V1400H1276V0H1017V598H425V0Z'],
  L: [1132, 'M166 0V1400H425V251H1102V0Z'],
  O: [1444, 'M723 -24Q555 -24 438 40Q321 103 250 208Q178 314 145 442Q112 570 112 700Q112 830 145 958Q178 1086 250 1192Q321 1297 438 1360Q555 1424 723 1424Q891 1424 1008 1360Q1124 1297 1196 1192Q1267 1086 1300 958Q1332 830 1332 700Q1332 570 1300 442Q1267 314 1196 208Q1124 103 1008 40Q891 -24 723 -24ZM723 225Q817 225 882 269Q948 313 988 384Q1028 455 1046 538Q1064 622 1064 700Q1064 784 1046 868Q1029 953 990 1022Q950 1092 884 1134Q819 1177 723 1177Q626 1177 560 1133Q495 1089 456 1018Q416 946 398 862Q381 779 381 700Q381 617 398 533Q416 449 456 379Q497 309 562 267Q628 225 723 225Z'],
  R: [1379, 'M166 0V1400H803Q978 1400 1080 1340Q1181 1279 1224 1180Q1268 1081 1268 967Q1268 888 1238 807Q1207 726 1145 661Q1083 596 989 565L1265 0H974L709 530H425V0ZM425 774H807Q880 774 922 802Q965 829 983 873Q1001 917 1001 966Q1001 1010 984 1054Q967 1098 925 1127Q883 1156 807 1156H425Z'],
  S: [1227, 'M622 -24Q491 -24 384 22Q277 68 200 152Q124 237 86 352L321 439Q366 343 446 282Q527 220 628 220Q735 220 798 265Q862 310 862 396Q862 455 824 494Q787 534 724 562Q660 591 580 618Q503 644 425 676Q347 708 282 754Q217 801 178 872Q138 943 138 1046Q138 1149 193 1235Q248 1321 352 1372Q457 1424 606 1424Q728 1424 822 1382Q917 1341 979 1270Q1041 1199 1065 1109L833 1032Q805 1095 748 1138Q690 1180 592 1180Q500 1180 449 1144Q398 1108 398 1042Q398 997 432 966Q467 934 526 909Q584 884 658 858Q741 830 824 794Q906 759 974 708Q1041 657 1082 582Q1123 506 1123 397Q1123 263 1056 169Q990 75 877 26Q764 -24 622 -24Z'],
};

/** One word in capitals `height` metres tall, facing +Z and centred on x = 0, y = 0. */
export function lettering(word, height) {
  const width = [...word].reduce((sum, c) => sum + LETTERS[c][0], 0);
  let x = -width / 2;
  const shapes = [...word].flatMap((c) => {
    const path = new THREE.ShapePath();
    let [px, py] = [0, 0];
    for (const [, op, rest] of LETTERS[c][1].matchAll(/([MLHVQ])([^MLHVQZ]*)/g)) {
      const v = rest.match(/-?\d+/g).map(Number);
      if (op === 'H') px = v[0];
      else if (op === 'V') py = v[0];
      else [px, py] = v.slice(-2);
      if (op === 'M') path.moveTo(v[0] + x, v[1]);
      if (op === 'Q') path.quadraticCurveTo(v[0] + x, v[1], px + x, py);
      else if (op !== 'M' || v.length > 2) path.lineTo(px + x, py);
    }
    x += LETTERS[c][0];
    return path.toShapes();
  });
  const g = new THREE.ShapeGeometry(shapes, 2);
  const s = height / CAPITAL;
  return put(g, 0, -height / 2, 0, 0, 0, 0, [s, s, 1]);
}

/** A lump of rock about 2 m across, broken along random planes. `detail` sets the number of triangles. */
function boulder(detail) {
  const random = (k) => { const h = Math.sin(k * 91.7 + 4.1) * 43758.5453; return h - Math.floor(h); };
  const cuts = Array.from({ length: 11 }, (_, k) => ({
    n: new THREE.Vector3(random(k) - 0.5, random(k + 40) - 0.42, random(k + 80) - 0.5).normalize(), d: 0.62 + 0.3 * random(k + 120),
  }));
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g, 1e-4);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let k = 0; k < p.count; k++) {
    v.fromBufferAttribute(p, k).normalize();
    let r = 1;
    for (const c of cuts) { const dot = v.dot(c.n); if (dot > 0.05) r = Math.min(r, c.d / dot); }
    r += 0.09 * (noise(v.x * 3 + 9, v.y * 3 + v.z * 4 + 9, 64, 64, 3) - 0.5);
    p.setXYZ(k, v.x * r * 1.12, v.y * r * 0.82, v.z * r * 0.95);
  }
  g = toCreasedNormals(g, 0.6);
  // lay the shared rock texture on from whichever side each face looks
  const q = g.attributes.position;
  const uv = new Float32Array(q.count * 2);
  for (let t = 0; t < q.count; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(q, t + k));
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    const [ax, ay, az] = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
    [a, b, c].forEach((w, k) => {
      const [s, h] = ax > ay && ax > az ? [w.z, w.y] : ay > az ? [w.x, w.z] : [w.x, w.y];
      uv.set([s * 0.32, h * 0.32], (t + k) * 2);
    });
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return mergeVertices(g);
}

const WHITE = 0xe9e9e4;
const RED = 0xa81f1a;
const STEEL = 0x8d9192;

/** Two sign posts, the plate and its lettering. `y` is the height of the middle of the plate. */
function signOnPosts(face, plate, y, words, size, gap) {
  return [
    ...paint(STEEL, box(0.05, y + 1, 0.05, -0.32, (y - 1) / 2, -0.05), box(0.05, y + 1, 0.05, 0.32, (y - 1) / 2, -0.05)),
    ...paint(0x101010, put(plate(0), 0, y, 0)),
    ...paint(face, put(plate(0.025), 0, y, 0.004)),
    ...paint(0x101010, words.map((w, k) => put(lettering(w, size), 0, y + ((words.length - 1) / 2 - k) * gap, 0.012))),
  ];
}

export default [{
  id: 'delineator',
  file: 'roadside/delineator.glb',
  about: 'Flexible white marker post for the outside of bends. 1.2 m tall, front faces +Z, ground at y = 0. The material called "reflector" is the part that shines in headlights.',
  build(m) {
    const arc = (back) => Array.from({ length: 5 }, (_, k) => [(k - 2) * 0.024, back + 0.012 * (1 - ((k - 2) / 2) ** 2)]);
    const post = put(extrude([...arc(0), ...arc(0.005).reverse()], 1.5), 0, 0.45, 0, -Math.PI / 2);
    const reflector = m.material('reflector', 0xffffff, { roughness: 0.25 });
    m.mesh('delineator', [
      [post, m.material('post', 0xdcdcd6, { roughness: 0.6 })],
      [[boxFaces(box(0.076, 0.24, 0.004, 0, 1.0, -0.004), '+z', '+y'), boxFaces(box(0.076, 0.24, 0.004, 0, 1.0, -0.018), '-z')], reflector],
    ]);
  },
}, ...[['boulder', 4, 'near'], ['boulder-far', 1, 'distant']].map(([id, detail, which]) => ({
  id,
  file: `roadside/${id}.glb`,
  about: `Boulder, ${which} version. About 2 m across and centered on the origin; the game turns, shrinks and half-buries copies of it. The material name "shared:rock" makes the game use the cliff texture.`,
  build(m) {
    m.mesh(id, [[boulder(detail), m.material('shared:rock', 0xffffff, { roughness: 0.95 })]]);
  },
})), {
  id: 'barricade',
  file: 'roadside/barricade.glb',
  about: 'Type III road closure barricade. 2.44 m wide, 1.52 m tall, front faces +Z, ground at y = 0. The material called "lamp" flashes.',
  build(m) {
    const boards = [0.44, 0.93, 1.42].flatMap((y) => [
      ...stripedBoard(2.44, 0.203, 0.152, [RED, WHITE]).map((g) => put(g, 0, y, 0.013)),
      ...stripedBoard(2.44, 0.203, 0.152, [RED, WHITE]).map((g) => put(g, 0, y, -0.013, 0, Math.PI, 0)),
      ...paint(WHITE, boxFaces(box(2.44, 0.203, 0.024, 0, y, 0), '+x', '-x', '+y', '-y')),
    ]);
    const frame = [-0.92, 0.92].flatMap((x) => [box(0.05, 1.5, 0.05, x, 0.77, -0.04), box(0.06, 0.05, 1.5, x, 0.035, -0.04)]);
    const bags = [-0.92, 0.92].flatMap((x) => [-0.62, 0.52].map((z) => put(new THREE.SphereGeometry(1, 8, 5), x, 0.11, z, 0, 0, 0, [0.24, 0.085, 0.15])));
    const lampBody = [-0.92, 0.92].map((x) => box(0.13, 0.13, 0.09, x, 1.585, -0.02));
    const lens = [-0.92, 0.92].map((x) => put(cylinder(0.09, 0.09, 0.1, 14), x, 1.72, -0.02, Math.PI / 2));
    m.mesh('barricade', [
      [[...boards, ...paint(STEEL, frame), ...paint(0x8c7f63, bags), ...paint(0xd8a21a, lampBody)], paintwork(m)],
      [lens, m.material('lamp', 0xffa51f, { roughness: 0.3, emissive: 0xff8a00, emissiveStrength: 0.4 })],
    ]);
  },
}, {
  id: 'concrete-barrier',
  file: 'roadside/concrete-barrier.glb',
  about: 'Movable concrete barrier. 3.05 m long along X, 0.81 m tall, ground at y = 0. The material name "shared:concrete" makes the game use the concrete texture.',
  build(m) {
    const shape = [[-0.305, 0], [0.305, 0], [0.305, 0.075], [0.18, 0.33], [0.115, 0.81], [-0.115, 0.81], [-0.18, 0.33], [-0.305, 0.075]];
    const g = put(extrude(shape, 3.03), 0, 0, 0, 0, Math.PI / 2, 0);
    const p = g.attributes.position;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(Array.from({ length: p.count }, (_, k) => [p.getX(k) / 3, (p.getY(k) + p.getZ(k)) / 3]).flat()), 2));
    m.mesh('barrier', [[g, m.material('shared:concrete', 0xffffff, { roughness: 0.92 })]]);
  },
}, {
  id: 'sign-road-closed',
  file: 'roadside/sign-road-closed.glb',
  about: 'White ROAD CLOSED sign on two posts, 1.52 x 0.76 m plate. Front faces +Z, ground at y = 0.',
  build(m) {
    const plate = (inset) => box(1.52 - inset * 2, 0.76 - inset * 2, 0.012);
    m.mesh('sign', [[signOnPosts(WHITE, plate, 2.15, ['ROAD', 'CLOSED'], 0.225, 0.32), paintwork(m, { roughness: 0.5 })]]);
  },
}, {
  id: 'sign-road-closed-ahead',
  file: 'roadside/sign-road-closed-ahead.glb',
  about: 'Orange ROAD CLOSED AHEAD diamond on two posts, 1.22 m along each edge. Front faces +Z, ground at y = 0.',
  build(m) {
    const plate = (inset) => put(box(1.22 - inset * 2, 1.22 - inset * 2, 0.012), 0, 0, 0, 0, 0, Math.PI / 4);
    m.mesh('sign', [[signOnPosts(0xe8731a, plate, 2.4, ['ROAD', 'CLOSED', 'AHEAD'], 0.16, 0.27), paintwork(m, { roughness: 0.5 })]]);
  },
}];
