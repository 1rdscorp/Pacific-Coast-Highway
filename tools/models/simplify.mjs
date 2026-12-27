// Makes the two plainer versions of a vehicle of traffic, `lod1` and `lod2`, for a model of your own that has only one, and writes them into its file.
//   npm run traffic -- suv      (or a GLB file that is somewhere else)
// What is there under these two names is made anew. docs/MODELS.md says more, under "Traffic".
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { THREE } from './lib.mjs';
import { simpler } from './traffic/simpler.mjs';

/** For each level: so many triangles are good, and how far a surface may move at first and how much it may bend, metres of a vehicle 4.6 m long and radians. */
const LEVELS = [{ name: 'lod1', most: 2600, off: 0.012, crease: 0.5 }, { name: 'lod2', most: 800, off: 0.045, crease: 0.8 }];
const NEAR = { name: 'lod0', most: 13_000 };
const LONG = 4.6;
/** Wheels have to stay round: their surface may only move by this share of that. */
const ROUND = 0.4;

const folder = resolve(dirname(fileURLToPath(import.meta.url)), '../../public/models');
const stop = (why) => {
  console.error(why);
  process.exit(1);
};
const [id = ''] = process.argv.slice(2);
const path = resolve(id.endsWith('.glb') ? id : resolve(folder, `traffic/${id}.glb`));
const known = JSON.parse(readFileSync(resolve(folder, 'models.json'), 'utf8')).models;
const vehicles = Object.keys(known).filter((k) => k.startsWith('traffic-')).map((k) => k.slice('traffic-'.length));
if (!id.endsWith('.glb') && !vehicles.includes(id)) stop(`Which vehicle? One of ${vehicles.join(', ')}. For example: npm run traffic -- suv`);
const name = basename(path);
if (!existsSync(path)) stop(`There is no file ${path}`);
const fingerprint = createHash('sha256').update(readFileSync(path)).digest('hex').slice(0, 16); // see build.mjs
if (Object.values(known).some(({ made }) => made === fingerprint)) stop(`${name} is the one that came with the game. It has all three versions already.`);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const file = await io.readAsJSON(path).catch(({ message }) => stop(`${name} could not be read: ${message}`));
if (/draco|meshopt/.test(file.json.extensionsRequired)) stop(`${name} is compressed. Export it again with compression off.`);
const doc = await io.readJSON(file);
const [scene] = doc.getRoot().listScenes();

/** Names as the game reads them: `Wheel FL.001` is wheel_fl. */
const plain = (node) => node.getName().trim().replace(/\.\d{3,}$/, '').replace(/[\s.-]+/g, '_').toLowerCase();
const under = (node) => [node, ...node.listChildren().flatMap(under)];
const everything = () => scene.listChildren().flatMap(under);

for (const old of everything().filter((node) => LEVELS.some((level) => level.name === plain(node)))) {
  for (const node of under(old).reverse()) node.dispose();
}
let near = everything().find((node) => plain(node) === NEAR.name);
if (!near) {
  near = doc.createNode(NEAR.name);
  for (const node of scene.listChildren()) near.addChild(node);
  scene.addChild(near);
}

/** The shapes of an object where they are in the vehicle, with their materials. */
function shapesOf(node) {
  const place = new THREE.Matrix4().fromArray(node.getWorldMatrix());
  return (node.getMesh()?.listPrimitives() ?? []).map((p) => {
    const [at, colors] = [p.getAttribute('POSITION'), p.getAttribute('COLOR_0')];
    const threes = (list) => new THREE.Float32BufferAttribute(Array.from({ length: list.getCount() }, (_, k) => list.getElement(k, []).slice(0, 3)).flat(), 3);
    const g = new THREE.BufferGeometry().setAttribute('position', threes(at)).applyMatrix4(place);
    if (colors) g.setAttribute('color', threes(colors));
    const index = p.getIndices() ? [...p.getIndices().getArray()] : [...Array(at.getCount()).keys()];
    if (place.determinant() < 0) { // a mirror image has its triangles turned over
      for (let k = 0; k < index.length; k += 3) [index[k + 1], index[k + 2]] = [index[k + 2], index[k + 1]];
    }
    g.setIndex(index);
    return [g, p.getMaterial()];
  });
}
/** Wheels turn, people get out and the kickstand of a motorcycle comes down, so each of them stays an object of its own. The rest becomes one. */
const PIECES = /^(wheel_.*|kickstand|people|person.*|driver.*|passenger.*|rider.*)$/;
const pieces = new Map([['body', []]]);
const collect = (node, piece) => {
  const own = PIECES.test(plain(node)) ? plain(node) : piece;
  if (!pieces.has(own)) pieces.set(own, []);
  pieces.get(own).push(...shapesOf(node));
  for (const child of node.listChildren()) collect(child, own);
};
collect(near, 'body');

const count = (parts) => parts.reduce((sum, [list]) => sum + [list].flat().reduce((t, g) => t + (g.index ?? g.attributes.position).count / 3, 0), 0);
const all = [...pieces.values()].flat();
if (!all.length) stop(`There is nothing in ${name}.`);
const box = new THREE.Box3();
for (const [g] of all) box.union(new THREE.Box3().setFromBufferAttribute(g.attributes.position));
const scale = Math.max(...box.getSize(new THREE.Vector3()).toArray()) / LONG;
const tooMany = `. Below ${NEAR.most} would be better: in Blender the Decimate modifier takes some away.`;
console.log(`${NEAR.name}: ${count(all)} triangles${count(all) > NEAR.most ? tooMany : ''}`);

const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
const store = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
/** From far away nobody looks into a window. */
const solid = (material) => {
  if (!material || (material.getAlpha() === 1 && !material.getExtension('KHR_materials_transmission'))) return material;
  const dark = doc.getRoot().listMaterials().find((m) => m.getName() === 'window') ?? doc.createMaterial('window').setBaseColorFactor([0.004, 0.0056, 0.0065, 1]).setMetallicFactor(0).setRoughnessFactor(0.08);
  return material.getDoubleSided() ? dark.setDoubleSided(true) : dark;
};

for (const [k, { name: level, most, off, crease }] of LEVELS.entries()) {
  // a model with many small things keeps too many triangles at first: then its surface may move a little more
  const made = new Map();
  const total = () => [...made.values()].reduce((sum, parts) => sum + count(parts), 0);
  for (let more = 1; more === 1 || (total() > most && more < 12); more *= 1.4) {
    for (const [piece, list] of pieces) {
      const wheel = piece.startsWith('wheel_');
      if (k && !wheel && piece !== 'body') continue; // nobody sees who sits in it
      const colored = () => list.some(([g]) => g.attributes.color);
      made.set(piece, simpler(list.map(([g, m]) => [g, k ? solid(m) : m]), { off: off * scale * more * (wheel ? ROUND : 1), crease, colored }));
    }
  }
  const node = doc.createNode(level);
  scene.addChild(node);
  for (const [piece, parts] of made) {
    if (!parts.length) continue;
    const whole = new THREE.Box3();
    for (const [[g]] of parts) whole.union(new THREE.Box3().setFromBufferAttribute(g.attributes.position));
    const middle = piece === 'body' ? new THREE.Vector3() : whole.getCenter(new THREE.Vector3());
    const mesh = doc.createMesh(piece);
    for (const [[loose], material] of parts) {
      const g = mergeVertices(loose.translate(-middle.x, -middle.y, -middle.z), 1e-5);
      const p = doc.createPrimitive().setMaterial(material).setIndices(store('SCALAR', new Uint32Array(g.index.array)));
      p.setAttribute('POSITION', store('VEC3', new Float32Array(g.attributes.position.array))).setAttribute('NORMAL', store('VEC3', new Float32Array(g.attributes.normal.array)));
      if (g.attributes.color) p.setAttribute('COLOR_0', store('VEC3', new Float32Array(g.attributes.color.array)));
      mesh.addPrimitive(p);
    }
    node.addChild(doc.createNode(piece).setTranslation(middle.toArray()).setMesh(mesh));
  }
  console.log(`${level}: ${total()} triangles`);
}
// what only the old versions used goes, too
const root = doc.getRoot();
const unused = (thing) => thing.listParents().every((parent) => parent === root);
for (const mesh of root.listMeshes().filter(unused)) {
  for (const p of mesh.listPrimitives()) p.dispose();
  mesh.dispose();
}
for (const numbers of root.listAccessors().filter(unused)) numbers.dispose();
await io.write(path, doc);
console.log(`Done: ${name} has three versions now.`);
