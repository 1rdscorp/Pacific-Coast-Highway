// Works out how much daylight gets into the cabin of a model of your own, and writes that into its file. The placeholders have it already.
//   npm run cabin -- sedan      (or tractor)
// Everything inside must have a material called `interior` or `interior_something`; docs/MODELS.md says more. Doing it twice does no harm.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { shadeCabin } from './shared/bake.mjs';

const folder = resolve(dirname(fileURLToPath(import.meta.url)), '../../public/models');
const stop = (why) => {
  console.error(why);
  process.exit(1);
};
const [id] = process.argv.slice(2);
const entry = JSON.parse(readFileSync(resolve(folder, 'models.json'), 'utf8')).models[id];
if (!entry) stop('Which model? For example: npm run cabin -- sedan');
const path = resolve(folder, entry.file);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const file = await io.readAsJSON(path).catch(({ message }) => stop(`${entry.file} could not be read: ${message}`));
if (/draco|meshopt/.test(file.json.extensionsRequired)) stop(`${entry.file} is compressed. Export it again with Compression off.`);
const doc = await io.readJSON(file);
const inside = doc.getRoot().listMaterials().some((m) => /^interior(_|$)/.test(m.getName()));
if (!inside) stop(`Nothing in ${entry.file} has a material called "interior", so there is no cabin to light.`);
console.log(`Following the light into ${entry.file}. That takes about a minute.`);
const added = shadeCabin(doc);
await io.write(path, doc);
console.log(`Done. ${added} triangles were added where light and shade needed them.`);
