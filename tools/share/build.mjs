// Builds a copy of the game for web hosts that refuse raw binary files:  npm run build:share
//
// The result in dist-share/ is the normal build with every .bin and .glb rewritten as JSON text (pack.mjs). An ordinary web server needs none of that: use `npm run build` for it.
import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { asJson } from './pack.mjs';

process.env.VITE_BINARY = 'json';
const { build } = await import('vite');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const out = resolve(root, 'dist-share');
await build({ root, logLevel: 'warn', build: { outDir: out, emptyOutDir: true } });

// lets people find the hosted page by searching for what it is
const ABOUT = 'A driving game on California\'s Highway 1 at Big Sur, built from real map data. Drive freely, haul deliveries on time for points and stars, or take lessons in a driving school: lane control, mountain curves, downhill braking, backing a trailer and parking. Drive a mid-size sedan with realistic tires, '
  + 'suspension, brakes and gearbox, a 1990s-style V12 supercar with the driver in the middle, or a semi truck: a sleeper-cab tractor with a 53 ft trailer, empty or 80,000 lb, with a 10-speed gearbox, air brakes that fade, an engine brake, mirrors, jackknifing, rollover and coupling. '
  + 'Share the road with cars, pickups, RVs, motorcycles, trucks and buses that keep their lane and a safe distance, brake for you and use turn signals, from an empty road to holiday traffic. '
  + 'Hear engines that follow every change of speed, tires, wind, ocean, rain, air brakes, engine brake, horn and turn signals. '
  + 'Choose any hour from sunrise to night, with working headlights, and clear weather, coastal fog, or rain that makes the road slippery. '
  + 'Sit in the driver\'s seat with working gauges and mirrors, or look from the hood, from behind or from all around. Play with the keyboard, an Xbox-style gamepad, or a steering wheel with pedals; all keys and buttons can be changed. '
  + '14.7 miles of coast road past Garrapata, Rocky Creek Bridge, Bixby Bridge, Hurricane Point, the Little Sur River and Point Sur Lighthouse, or let auto-drive take you along. '
  + 'Realistic 3D hills, cliffs, plants and bridges, and an ocean with waves that break on the rocks, with menus styled like road signs and a route map. Also called a Pacific Coast Highway or PCH driving simulator.';
const page = resolve(out, 'index.html');
writeFileSync(page, readFileSync(page, 'utf8').replace('</title>', `</title>\n    <meta name="claude:search" content="${ABOUT}" />`));

let files = 0;
let total = 0;
for (const entry of readdirSync(out, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const path = join(entry.parentPath, entry.name);
  if (/\.(bin|glb)$/.test(entry.name)) {
    writeFileSync(`${path}.json`, asJson(entry.name, readFileSync(path)));
    rmSync(path);
    total += statSync(`${path}.json`).size;
  } else total += statSync(path).size;
  files++;
}
console.log(`dist-share: ${files} files, ${(total / 1e6).toFixed(1)} MB`);
