// Writes every placeholder model to public/models and lists them in models.json.
//   npm run models                       all of them
//   npm run models -- traffic-suv        only the one that is called so
//   npm run models -- guardrail          there is none of that name, so all whose names contain it (chosen.mjs)
//
// Each file in tools/models/parts exports an array of { id, file, about, nodes?, light?, scan?, build(model) },
// or a function that returns one, given a map section (bridges are built to fit their canyons). `light` is for models with a
// cabin: settings for shadeCabin(), which works out how much daylight gets in. `scan` marks models made from scans that have to be
// downloaded: they are only made again if they are missing or asked for by name.
// Your own models are safe: a file that is not the one this script wrote last time, which it knows by the fingerprint in
// models.json, is left alone, and so are entries marked "custom": true. Delete a file to get the placeholder back.
// Where one cannot be made, for example because there is no internet connection, the others still are.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runnerImport } from 'vite';
import { chosen } from './chosen.mjs';
import { make } from './make.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const out = resolve(root, 'public/models');
const word = process.argv[2];

/** The real road and features of every finished map section, for models that must fit the terrain (bridges). */
async function loadMaps() {
  const { sections } = JSON.parse(readFileSync(resolve(root, 'public/maps/index.json'), 'utf8'));
  return Promise.all(sections.filter((s) => s.status === 'ready').map((s) => loadMap(dirname(resolve(root, 'public/maps', s.path)))));
}

async function loadMap(dir) {
  const { module: decode } = await runnerImport(resolve(root, 'src/map/decode.ts'), { configFile: false, logLevel: 'error' });
  const { module: path } = await runnerImport(resolve(root, 'src/map/RoadPath.ts'), { configFile: false, logLevel: 'error' });
  const section = JSON.parse(readFileSync(resolve(dir, 'section.json'), 'utf8'));
  const channels = await decode.decodeRoad(new Uint8Array(readFileSync(resolve(dir, section.road.file))), section.road);
  return { section, features: JSON.parse(readFileSync(resolve(dir, section.features), 'utf8')), road: new path.RoadPath(channels, section.road.spacing, section.road.verge) };
}

const fingerprint = (path) => createHash('sha256').update(readFileSync(path)).digest('hex').slice(0, 16);

const manifestPath = resolve(out, 'models.json');
const old = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')).models : {};
const models = {};
const missed = [];
const save = (list) => writeFileSync(manifestPath, JSON.stringify({ format: 1, models: list }, null, 2) + '\n');
const maps = await loadMaps();
mkdirSync(out, { recursive: true });
const entries = [];
for (const f of readdirSync(resolve(here, 'parts')).filter((n) => n.endsWith('.mjs')).sort()) {
  const { default: part } = await import(pathToFileURL(resolve(here, 'parts', f)).href);
  entries.push(...(typeof part === 'function' ? maps.flatMap((map) => part(map)) : part));
}
const only = word && chosen(entries.map((e) => e.id), word);
for (const e of entries) {
  const before = old[e.id];
  const path = resolve(out, e.file);
  const custom = existsSync(path) && (before?.custom === true || before?.made !== fingerprint(path));
  models[e.id] = { file: e.file, about: e.about, ...(e.nodes ? { nodes: e.nodes } : {}), ...(custom ? { custom: true } : { made: before?.made }) };
  if (custom) {
    console.log(`${e.id.padEnd(24)} kept: this is your own model`);
    continue;
  }
  if (only ? !only.includes(e.id) : e.scan && existsSync(path)) continue;
  const m = await make(e).catch((error) => {
    missed.push(e.id);
    console.error(`${e.id.padEnd(24)} could not be made: ${error.constructor === Error ? error.message : error.stack}`); // a mistake in a script shows where it is
  });
  if (!m) continue;
  // Finished files only, each with its fingerprint at once: if this script is stopped halfway, the next run must not
  // take what it left behind for your work.
  mkdirSync(dirname(path), { recursive: true });
  const draft = path.replace(/\.glb$/, '.part.glb');
  await m.write(draft);
  models[e.id].made = fingerprint(draft);
  save({ ...old, ...models });
  renameSync(draft, path);
  console.log(`${e.id.padEnd(24)} ${String(m.triangles).padStart(7)} triangles${m.copies ? ` + ${m.copies} copies` : ''} ${String(Math.ceil(statSync(path).size / 1024)).padStart(6)} KB  ${e.file}`);
}
// entries you added yourself stay in the list
for (const [id, entry] of Object.entries(old)) if (entry.custom && !models[id]) models[id] = entry;
save(models);

// keep the table in docs/MODELS.md in step
const guide = resolve(root, 'docs/MODELS.md');
const rows = Object.values(models).map((m) => `| \`${m.file}\` | ${m.about ?? 'Your own model.'} | ${m.nodes ? m.nodes.map((n) => `\`${n}\``).join(', ') : ''} |`);
const table = ['| File | What it is | Objects the game looks for |', '|---|---|---|', ...rows].join('\n');
writeFileSync(guide, readFileSync(guide, 'utf8').replace(/(<!-- models:start -->)[\s\S]*(<!-- models:end -->)/, (_, a, b) => `${a}\n${table}\n${b}`));

if (missed.length) {
  console.error(`\nNot made: ${missed.join(', ')}. The lines above say why.`);
  process.exitCode = 1;
}
