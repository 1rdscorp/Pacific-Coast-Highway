// Plainer copies of the parts of a vehicle, for the view from further away.
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { THREE } from '../lib.mjs';
import { coarser } from '../shared/coarse.mjs';

/** One shape or a list of them. */
export const shapes = (list) => (Array.isArray(list) ? list : [list]);

/** A list of [shape or shapes, name] without sharp edges: corners that are shared take a third less room. For what stands in the dark behind glass, or is seen from further away. */
export const softened = (list) => list.map(([shape, name]) => [shapes(shape).map((sharp) => {
  const g = sharp.clone();
  for (const attribute of ['normal', 'uv']) g.deleteAttribute(attribute);
  const soft = mergeVertices(g, 1e-5);
  soft.computeVertexNormals();
  return soft;
}), name]);

/** The color that a triangle has on average, as shares of red, green and blue light. */
function shadeOf({ attributes: { color } }, corners) {
  return color ? [0, 1, 2].map((k) => corners.reduce((sum, i) => sum + color.array[i * color.itemSize + k], 0) / 3) : [1, 1, 1];
}
/** Triangles of nearly the same color come together, so that those of one thing do. */
const alike = (color) => color?.map((v) => Math.round(Math.sqrt(v) * 24)).join();

/**
 * `parts` is [[shape or shapes, name], ...]; what has the same name, which may be anything, comes out as one shape of that name. Corners are drawn together as long as the surface moves by less than
 * `off` metres on average, and it stays smooth where it bends by less than `crease` radians. Nothing opens between the parts, and small things vanish. Colors of corners are
 * lost, but where `colored` says so of a name, each color is kept apart from the others; it may also give a function that turns the color of a triangle into the one to keep. `middle` says that x = 0 is where a mirror image begins. What is `soft` has no
 * sharp edges at all: on dull things nobody sees that from there, and corners that are shared take less room. `offOf` gives another `off` for names that shall keep their shape better.
 */
export function simpler(parts, { off, crease, middle = false, colored = () => false, soft = () => false, offOf = () => off }) {
  const names = [...new Set(parts.map(([, name]) => name))];
  const bins = new Map();
  for (const [list, name] of parts) {
    const keeps = colored(name);
    for (const g of shapes(list)) {
      const { array: at } = g.attributes.position;
      const index = g.index?.array ?? [...Array(at.length / 3).keys()];
      for (let k = 0; k < index.length; k += 3) {
        const corners = [index[k], index[k + 1], index[k + 2]];
        const color = keeps ? (typeof keeps === 'function' ? keeps : (own) => own)(shadeOf(g, corners)) : null;
        const key = `${names.indexOf(name)} ${alike(color)}`;
        if (!bins.has(key)) bins.set(key, { name, color, at: [] });
        bins.get(key).at.push(...corners.flatMap((i) => [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]]));
      }
    }
  }
  if (!bins.size) return [];
  const loose = ({ at }) => new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(at), 3)).setIndex([...Array(at.length / 3).keys()]);
  const all = mergeGeometries([...bins.values()].map(loose), true);
  const plainer = coarser(all, off, crease, all.groups.map((group, k) => ({ ...group, off: offOf([...bins.values()][k].name) })));
  const { array: at } = plainer.attributes.position;
  if (middle) for (let k = 0; k < at.length; k += 3) if (Math.abs(at[k]) < off * 1.5) at[k] = 0; // the halves meet, however far corners have moved
  return [...bins.values()].flatMap(({ name, color }, i) => {
    const { start, count } = plainer.groups[i];
    if (!count) return [];
    const own = (a) => new THREE.BufferAttribute(plainer.attributes[a].array.slice(start * 3, (start + count) * 3), 3);
    let g = new THREE.BufferGeometry().setAttribute('position', own('position'));
    if (soft(name)) {
      g = mergeVertices(g, 1e-5);
      g.computeVertexNormals();
    } else g.setAttribute('normal', own('normal'));
    const many = g.attributes.position.count * 3;
    if (color) g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: many }, (_, k) => color[k % 3]), 3));
    return [[[g], name]];
  });
}
