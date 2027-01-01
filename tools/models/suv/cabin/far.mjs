// The plain inside of the SUV, which one sees through the windows from some way off: the game shows it while the camera is too far away for the fine one (index.mjs). It is made out of that one, so that
// nobody notices when the two change places: the same shapes in the same colours, but only what is large enough to be made out from there, without pictures and in one draw call.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { THREE } from '../../lib.mjs';
import { paint } from '../../parts/roadside.mjs';
import { coarser, surface } from '../../shared/coarse.mjs';
import { mirrored, slope, vec } from '../../shared/skin.mjs';
import { outside } from '../shape.mjs';

const { cross, dot, minus } = vec;

/** Shapes with less surface than this are left out, square metres: buttons, cords, letters. */
const LEAST = 0.012;
/** Low down one sees only what is as large as a seat: so much surface and more, where it ends below this height. */
const LOW = { least: 0.15, high: 1.02 };
/** So far may the surface of a plain shape lie from that of the fine one, on average, metres. Bends of less than so many radians look round. */
const [OFF, ROUND] = [0.0040, 1];

const colourOf = ({ attributes: { color } }) => new THREE.Color(...[0, 1, 2].map((i) => Array.from({ length: color.count }, (_, k) => color.getComponent(k, i)).reduce((a, b) => a + b, 0) / color.count));

/** Whether a shape of the fine cabin can be made out from outside. */
function seen(g) {
  const { color, position } = g.attributes;
  if (color.getX(0) + color.getY(0) + color.getZ(0) === 3) return false; // a seam: its colours are on a picture
  return surface(g) > (new THREE.Box3().setFromBufferAttribute(position).max.y < LOW.high ? LOW.least : LEAST);
}

/** Only the triangles that face into the cabin. */
function inwards(g) {
  const { position } = g.attributes;
  const corner = (k) => [position.getX(k), position.getY(k), position.getZ(k)];
  const kept = Array.from({ length: position.count / 3 }, (_, k) => [3 * k, 3 * k + 1, 3 * k + 2]).filter((t) => {
    const [a, b, c] = t.map(corner);
    return dot(cross(minus(b, a), minus(c, a)), slope(outside, a.map((v, i) => (v + b[i] + c[i]) / 3))) < 0;
  });
  return g.setIndex(kept.flat()).toNonIndexed();
}

/** The plain lining, from the left side of the fine one. It is made in one piece, with a group for every colour, or gaps would open between its parts and the sky would show through. */
function plainLining(lining) {
  const byColour = new Map();
  for (const g of lining) {
    const hex = colourOf(g).getHex();
    byColour.set(hex, [...(byColour.get(hex) ?? []), new THREE.BufferGeometry().setAttribute('position', g.attributes.position).setIndex(g.index)]);
  }
  const fine = mergeGeometries([...byColour.values()].map((list) => mergeGeometries(list)), true);
  const { groups, attributes } = coarser(fine, OFF, ROUND, fine.groups);
  return [...byColour.keys()].flatMap((colour, k) => {
    const part = new THREE.BufferGeometry();
    const [from, to] = [groups[k].start, groups[k].start + groups[k].count];
    for (const name of ['position', 'normal']) part.setAttribute(name, new THREE.BufferAttribute(attributes[name].array.slice(3 * from, 3 * to), 3));
    return paint(colour, inwards(part));
  });
}

/** Keeps a corner at least `least` metres below the skin: a plain shape cuts its corners, and would come out of the bodywork otherwise. */
function within(g, least = 0.012) {
  const { position: p } = g.attributes;
  for (let k = 0; k < p.count; k++) for (let turn = 0; turn < 3; turn++) {
    const q = [p.getX(k), p.getY(k), p.getZ(k)];
    const far = outside(...q);
    if (far < -least) break;
    const up = slope(outside, q);
    p.setXYZ(k, ...q.map((v, c) => v - (up[c] * (far + least + 0.0005)) / dot(up, up)));
  }
  return g;
}

/** Geometries for the one material of the plain cabin, from the `shapes` of the fine one and the left side of its `lining`. */
export function farCabin(shapes, lining) {
  const left = plainLining(lining);
  return [...shapes.filter(seen).flatMap((g) => paint(colourOf(g), within(coarser(g, OFF, ROUND)))), ...left, ...left.map((g) => mirrored(g).toNonIndexed())];
}
