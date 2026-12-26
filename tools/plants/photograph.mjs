// Photographs twigs and tufts of scanned plants from Poly Haven (CC0), for the leaves of the plants in the game:  node tools/plants/photograph.mjs [name]
// It needs Playwright, like the browser tests, and downloads about 100 MB the first time. The pictures go to tools/plants/.cache/shots: for each one its colours, and how
// much of the sky each spot sees. build.py puts them together.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCANS = resolve(HERE, '.cache/scans');
const SHOTS = resolve(HERE, '.cache/shots');
const THREE = resolve(HERE, '../../node_modules/three');

/** An egg-shaped part of a bush, 60 cm wide. */
const part = (names, at, r = [0.32, 0.34, 0.26]) => ({ names, region: { at, r } });
/** name: [scan, what to photograph of it]. See shoot() in camera.html. */
const PICTURES = {
  dense1: ['searsia_burchellii', part(['Cube015'], [-1.89, 1.52, 0.45])],
  dense2: ['searsia_burchellii', { ...part(['Cube015'], [-0.16, 1.65, -0.55]), turn: -60 }],
  dense3: ['searsia_burchellii', { ...part(['Cube016'], [-2.73, 1.2, -0.19]), turn: 40 }],
  dense4: ['searsia_burchellii', { ...part(['Cube015'], [-1.82, 1.11, -0.5]), turn: 150 }],
  dense5: ['searsia_burchellii', part(['Cube015'], [-0.48, 1.2, 0.78])],
  round1: ['searsia_lucida', part(['Cube069'], [1.61, 0.85, 0.56], [0.33, 0.4, 0.28])],
  round2: ['searsia_lucida', { ...part(['Cube068'], [-1.75, 0.9, -0.96], [0.33, 0.4, 0.28]), turn: 180 }],
  round3: ['searsia_lucida', part(['Cube070'], [2.03, 1.8, -0.3], [0.33, 0.4, 0.28])],
  round4: ['searsia_lucida', { ...part(['Cube070'], [1.03, 1.3, -0.77], [0.33, 0.4, 0.28]), turn: 90 }],
  round5: ['searsia_lucida', { names: ['Cube065'] }],
  fine1: ['wild_rooibos_bush', { names: ['Plane012'], px: 640 }],
  fine2: ['wild_rooibos_bush', { names: ['Plane001'] }],
  fine3: ['wild_rooibos_bush', { names: ['Plane050'] }],
  fine4: ['wild_rooibos_bush', { names: ['Plane003'] }],
  fine5: ['wild_rooibos_bush', { names: ['Plane014'] }],
  shoot1: ['othonna_cerarioides', { names: ['Plane040'] }],
  shoot2: ['othonna_cerarioides', { names: ['Plane165'] }],
  shoot3: ['othonna_cerarioides', { names: ['Plane050'] }],
  blades1: ['grass_medium_02', { names: ['grass_medium_02_c'], px: 448 }],
  blades2: ['grass_medium_02', { names: ['grass_medium_02_d'] }],
  blades3: ['grass_medium_02', { names: ['grass_medium_02_e'], px: 640 }],
  blades2dry: ['grass_medium_02', { names: ['grass_medium_02_d'], dry: true }],
  blades3dry: ['grass_medium_02', { names: ['grass_medium_02_e'], px: 640, dry: true }],
  tuft1: ['grass_medium_01', { names: ['grass_medium_01_mid_a'] }],
  tuft2: ['grass_medium_01', { names: ['grass_medium_01_mid_b'] }],
  tuft1dry: ['grass_medium_01', { names: ['grass_medium_01_mid_a'], dry: true }],
  lawn: ['grass_medium_01', { names: ['grass_medium_01_large_a'], px: 640 }],
  stalk: ['grass_medium_01', { names: ['grass_medium_01_tall_b'] }],
  stalkdry: ['grass_medium_01', { names: ['grass_medium_01_tall_a'], dry: true }],
  weed1: ['flower_gazania', { names: ['flower_gazania_h'] }],
  weed2: ['flower_gazania', { names: ['flower_gazania_g'] }],
  feathery: ['flower_ursinia', { names: ['flower_ursinia_a'], px: 640 }],
};

async function download(address, path) {
  if (existsSync(path)) return;
  const answer = await fetch(address, { headers: { 'user-agent': 'model-tool/1.0' } });
  if (!answer.ok) throw new Error(`Could not download ${address}: ${answer.status}`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, Buffer.from(await answer.arrayBuffer()));
}

/** The model with its pictures, the outlines of its leaves, which the model leaves out, and its colours in summer if it has some. */
async function fetchScan(scan) {
  const folder = join(SCANS, scan);
  if (existsSync(join(folder, 'complete'))) return;
  console.log(`downloading ${scan}`);
  const files = await (await fetch(`https://api.polyhaven.com/files/${scan}`, { headers: { 'user-agent': 'model-tool/1.0' } })).json();
  const { gltf } = files.gltf['1k'];
  await download(gltf.url, join(folder, `${scan}.gltf`));
  for (const [name, { url }] of Object.entries(gltf.include)) await download(url, join(folder, normalize(name).replace(/^(\.\.[/\\])+/, '')));
  if (files.Alpha) await download(files.Alpha['1k'].png.url, join(folder, 'alpha.png'));
  if (files.dry_diff) await download(files.dry_diff['1k'].jpg.url, join(folder, 'dry.jpg'));
  writeFileSync(join(folder, 'complete'), '');
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.gltf': 'model/gltf+json', '.jpg': 'image/jpeg', '.png': 'image/png' };
const server = http.createServer((ask, answer) => {
  const path = decodeURIComponent(ask.url.split('?')[0]);
  const [base, rest] = path.startsWith('/three/') ? [THREE, path.slice(7)] : path.startsWith('/scans/') ? [SCANS, path.slice(7)] : [HERE, 'camera.html'];
  const file = join(base, rest);
  if (!file.startsWith(base) || !existsSync(file)) return void answer.writeHead(404).end();
  answer.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});

const wanted = Object.entries(PICTURES).filter(([name]) => !process.argv[2] || name.startsWith(process.argv[2]));
for (const scan of new Set(wanted.map(([, [scan]]) => scan))) await fetchScan(scan);
await new Promise((ready) => { server.listen(0, '127.0.0.1', ready); });
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
page.setDefaultTimeout(300000);
await page.goto(`http://127.0.0.1:${server.address().port}/camera.html`);
await page.waitForFunction(() => window.ready);
mkdirSync(SHOTS, { recursive: true });
for (const [name, [scan, { dry, ...options }]] of wanted) {
  const at = `/scans/${scan}/`;
  const seen = await page.evaluate(([model, how]) => window.shoot(model, how), [`${at}${scan}.gltf`, {
    ...options, alpha: existsSync(join(SCANS, scan, 'alpha.png')) ? `${at}alpha.png` : null, dry: dry ? `${at}dry.jpg` : null,
  }]);
  for (const [kind, key] of [['col', 'colour'], ['sky', 'sky']]) writeFileSync(join(SHOTS, `${name}_${kind}.png`), Buffer.from(seen[key].split(',')[1], 'base64'));
  console.log(name);
}
await browser.close();
server.close();
