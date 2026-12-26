// Loose rocks: boulders at the foot of cliffs, scree and stones in the surf. Their shapes come from scans of real ones by Kless Gyzen (Poly Haven, CC0). Only the shape
// is taken: the game paints them like the cliff they have fallen from. A scan has 5,000 to 16,000 triangles, so it is thinned out to three levels of detail.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MeshoptSimplifier } from 'meshoptimizer';
import { THREE } from '../lib.mjs';

const SCAN = 'rock_moss_set_01';
const CACHE = fileURLToPath(new URL('../.cache', import.meta.url));
/** Most triangles of each level of detail. */
const LEVELS = [900, 240, 64];

async function fetched(file) {
  const path = resolve(CACHE, file);
  if (!existsSync(path)) {
    const answer = await fetch(`https://dl.polyhaven.org/file/ph-assets/Models/gltf/1k/${SCAN}/${file}`).catch(() => ({ ok: false, status: 'no connection' }));
    if (!answer.ok) throw new Error(`the scan of the rocks could not be downloaded (${answer.status})`);
    mkdirSync(CACHE, { recursive: true });
    writeFileSync(path, Buffer.from(await answer.arrayBuffer()));
  }
  return readFileSync(path);
}

/** Points and triangles of one rock of the scan, with points that lie in one place made one: along seams of its picture they are there twice. */
async function rock(number) {
  const gltf = JSON.parse(await fetched(`${SCAN}_1k.gltf`));
  const bin = await fetched(`${SCAN}.bin`);
  const node = gltf.nodes.find((n) => n.name === `${SCAN}_rock0${number}`);
  const [part] = gltf.meshes[node.mesh].primitives;
  const numbers = (index) => {
    const { bufferView, byteOffset = 0, count, type, componentType } = gltf.accessors[index];
    const from = bin.byteOffset + (gltf.bufferViews[bufferView].byteOffset ?? 0) + byteOffset;
    const Kind = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[componentType];
    const size = count * { SCALAR: 1, VEC3: 3 }[type] * Kind.BYTES_PER_ELEMENT;
    return new Kind(bin.buffer.slice(from, from + size));
  };
  const at = numbers(part.attributes.POSITION);
  const known = new Map();
  const points = [];
  const same = Array.from({ length: at.length / 3 }, (_, k) => {
    const p = [...at.subarray(k * 3, k * 3 + 3)];
    const key = p.map((v) => Math.round(v * 2000)).join();
    if (!known.has(key)) {
      known.set(key, points.length / 3);
      points.push(...p);
    }
    return known.get(key);
  });
  const triangles = [...numbers(part.indices)].map((k) => same[k]);
  return { points: new Float32Array(points), triangles: new Uint32Array(triangles) };
}

/** About 2 m across, with its middle on the origin. */
function centred(points) {
  const box = new THREE.Box3().setFromArray(points);
  const middle = box.getCenter(new THREE.Vector3());
  const { x, z } = box.getSize(new THREE.Vector3());
  const scale = 4 / (x + z);
  return points.map((v, k) => (v - middle.getComponent(k % 3)) * scale);
}

function thinned(points, triangles, most) {
  const [kept] = MeshoptSimplifier.simplify(triangles, points, 3, most * 3, 1);
  const number = new Map();
  for (const k of kept) if (!number.has(k)) number.set(k, number.size);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from([...number.keys()].flatMap((k) => [...points.subarray(k * 3, k * 3 + 3)])), 3));
  g.setIndex([...kept].map((k) => number.get(k)));
  g.computeVertexNormals();
  return g;
}

export default [1, 2, 3, 4, 5, 6].map((number) => ({
  id: `rock-${number}`,
  file: `rocks/rock-${number}.glb`,
  about: 'Loose rock, about 2 m across, with its middle on the origin. The game turns it any way it likes, makes it larger or smaller, and buries a part of it, and paints it like the cliff behind it, whatever its material is. `lod2` is also its solid shape.',
  nodes: ['lod0', 'lod1', 'lod2'],
  scan: true,
  async build(m) {
    await MeshoptSimplifier.ready;
    const { points, triangles } = await rock(number);
    const material = m.material('rock', 0x9c8f7e, { roughness: 0.95, compact: true });
    LEVELS.forEach((most, level) => m.mesh(`lod${level}`, [[thinned(centred(points), triangles, most), material]], { packed: true }));
  },
}));
