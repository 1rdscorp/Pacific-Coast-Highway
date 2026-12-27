// Makes a vehicle of traffic out of a finished model that is much too fine for that: the truck of the player. It takes the left half, sorts everything by what it is
// made of and thins it out.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { THREE } from '../lib.mjs';
import { thin } from '../shared/thin.mjs';
import { isColored } from './finish.mjs';
import { simpler } from './simpler.mjs';

/** How far the second side of a sheet lies behind the first one, metres. */
const THICK = 0.012;

/** The part of a triangle on the left side, as triangles. A corner is a list of numbers that starts with x. */
function leftPart(corners) {
  const kept = corners.flatMap((a, k) => {
    const b = corners[(k + 1) % 3];
    const own = a[0] >= 0 ? [a] : [];
    if (a[0] >= 0 === b[0] >= 0) return own;
    const t = a[0] / (a[0] - b[0]);
    return [...own, a.map((v, i) => (i ? v + (b[i] - v) * t : 0))];
  });
  return kept.length < 3 ? [] : kept.slice(2).map((c, k) => [kept[0], kept[k + 1], c]);
}

/**
 * The left half of the body of a model: a list [[shape, finish], ...] with colors at the corners. `finishOf(name of a material, [x, y, z])` says what becomes of a
 * triangle, or null if it is left out, as are the objects whose names fit `leave`. `ahead` moves everything forward, metres; the place is the one after that.
 * Triangles for which `isThin(name, place)` is true get a second side.
 */
export async function leftHalf(file, { finishOf, isThin = () => false, leave, ahead }) {
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(file);
  const bins = new Map();
  const walk = (node) => {
    if (leave.test(node.getName())) return;
    const place = new THREE.Matrix4().fromArray(node.getWorldMatrix());
    const turn = new THREE.Matrix3().getNormalMatrix(place);
    for (const p of node.getMesh()?.listPrimitives() ?? []) {
      const material = p.getMaterial();
      const [at, normal, color, index] = [p.getAttribute('POSITION'), p.getAttribute('NORMAL'), p.getAttribute('COLOR_0'), p.getIndices()];
      const base = material.getBaseColorFactor();
      const corner = (k, finish) => [
        ...new THREE.Vector3().fromArray(at.getElement(k, [])).applyMatrix4(place),
        ...new THREE.Vector3().fromArray(normal.getElement(k, [])).applyMatrix3(turn).normalize(),
        ...(finish === 'paint' ? color.getElement(k, []) : [0, 1, 2].map((c) => base[c] * (color ? color.getElement(k, [])[c] : 1))).slice(0, 3)];
      for (let k = 0; k < index.getCount(); k += 3) {
        const spot = new THREE.Vector3().fromArray(at.getElement(index.getScalar(k), [])).applyMatrix4(place).add(new THREE.Vector3(0, 0, ahead)).toArray();
        const finish = finishOf(material.getName(), spot);
        if (!finish) continue;
        if (!bins.has(finish)) bins.set(finish, []);
        const own = [0, 1, 2].map((i) => corner(index.getScalar(k + i), finish));
        bins.get(finish).push(...leftPart(own));
        if (!isThin(material.getName(), spot)) continue;
        const behind = [...own].reverse().map((c) => c.map((v, i) => (i < 3 ? v - c[i + 3] * THICK : i < 6 ? -v : v)));
        bins.get(finish).push(...leftPart(behind));
      }
    }
    node.listChildren().forEach(walk);
  };
  doc.getRoot().listScenes()[0].listChildren().forEach(walk);
  return [...bins].map(([finish, triangles]) => {
    const g = new THREE.BufferGeometry();
    ['position', 'normal', ...(isColored(finish) ? ['color'] : [])].forEach((name) => {
      const from = { position: 0, normal: 3, color: 6 }[name];
      g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(triangles.flat().flatMap((c) => c.slice(from, from + 3))), 3));
    });
    return [mergeVertices(g.translate(0, 0, ahead), 1e-4), finish];
  });
}

/**
 * A sheet of paint with fewer triangles that reflects like the one before: it keeps the ways in which its corners face. `off` metres and `bend` radians are
 * how much may change.
 */
function paintwork(g, { off, bend }) {
  const { position, normal, color } = g.attributes;
  const triple = (a) => Array.from({ length: a.count }, (_, k) => [a.getX(k), a.getY(k), a.getZ(k)]);
  const skin = { p: triple(position), n: triple(normal), t: [], bent: new Map(), shade: new Map(triple(color).map(([r], k) => [k, r])) };
  const index = g.index.array;
  for (let k = 0; k < index.length; k += 3) if (new Set([index[k], index[k + 1], index[k + 2]]).size === 3) skin.t.push([index[k], index[k + 1], index[k + 2]]);
  thin(skin, skin.t.map(() => 'paint'), { off, line: off, bend: () => bend, depth: () => 0 });
  const plainer = g.clone().setIndex(skin.t.flat());
  return mergeVertices(plainer, 1e-5);
}

/**
 * Such a half with far fewer triangles. `off` metres is how much its surfaces may move, `paint` { off, bend } the same for paint. What is smaller than that
 * vanishes.
 */
export function thinned(list, { off, paint }) {
  const others = list.filter(([, finish]) => finish !== 'paint');
  return [
    ...list.filter(([, finish]) => finish === 'paint').map(([g]) => [paintwork(g, paint), 'paint']),
    ...simpler(others, { off, crease: 0.7, middle: true, colored: isColored }),
  ];
}
