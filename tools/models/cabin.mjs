// Works out how much daylight gets into the cabin of a model of your own, and writes that into its file. The placeholders have it already.
//   npm run cabin -- sedan      (or tractor, or a GLB file that is somewhere else)
// What hangs under an object called `cabin`, or has a material called `interior` or `interior_something`, is inside; docs/MODELS.md says more. Doing it twice
// does no harm.
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { runnerImport } from 'vite';
import { THREE } from './lib.mjs';
import { hasCabin, shadeCabin } from './shared/bake.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const folder = resolve(root, 'public/models');
const stop = (why) => {
  console.error(why);
  process.exit(1);
};
const [id = ''] = process.argv.slice(2);
const path = id.endsWith('.glb') ? resolve(id) : resolve(folder, JSON.parse(readFileSync(resolve(folder, 'models.json'), 'utf8')).models[id]?.file ?? '');
if (!path.endsWith('.glb')) stop('Which model? For example: npm run cabin -- sedan');
const name = basename(path);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const file = await io.readAsJSON(path).catch(({ message }) => stop(`${name} could not be read: ${message}`));
if (/draco|meshopt/.test(file.json.extensionsRequired)) stop(`${name} is compressed. Export it again with compression off.`);
const doc = await io.readJSON(file);
if (!hasCabin(doc)) stop(`Nothing in ${name} is inside: it has neither an object called "cabin" nor a material called "interior".`);
console.log(`Following the light into ${name}. That takes a minute or a few.`);

// the game finds out from its shape about which line the steering wheel turns, wherever its origin is
const { module: { axisOfWheel } } = await runnerImport(resolve(root, 'src/vehicles/axes.ts'), { configFile: false, logLevel: 'error' });
const model = new THREE.Group();
const objects = new Map();
const add = (node, parent) => {
  const o = new THREE.Group();
  o.applyMatrix4(new THREE.Matrix4().fromArray(node.getMatrix()));
  for (const p of node.getMesh()?.listPrimitives() ?? []) {
    const at = p.getAttribute('POSITION');
    const places = Array.from({ length: at.getCount() }, (_, k) => at.getElement(k, [])).flat();
    o.add(new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(places, 3))));
  }
  objects.set(node, o);
  parent.add(o);
  for (const child of node.listChildren()) add(child, o);
};
for (const node of doc.getRoot().listScenes()[0].listChildren()) add(node, model);
model.updateMatrixWorld(true);
const axisOf = (node) => {
  const { parent } = objects.get(node);
  const { at, along } = axisOfWheel(objects.get(node), model);
  return { at: at.applyMatrix4(parent.matrixWorld), along: along.transformDirection(parent.matrixWorld) };
};
// a plain cabin for the view from further away needs no fine edges between light and shade
const added = shadeCabin(doc, { axisOf, far: { step: 0.12, shortest: 0.08 } });
await io.write(path, doc);
console.log(`Done. ${added} triangles were added where light and shade needed them.`);
