// Starts (or reuses) a Vite dev server and a headless Chromium with WebGL, and opens the game.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const PROJECT = fileURLToPath(new URL('../..', import.meta.url));
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = (await import('playwright').catch(() => null))?.default; }
if (!playwright) {
  console.error('These tests drive the game in a browser and need Playwright. Install it once:\n  npm install --no-save playwright\n  npx playwright install chromium');
  process.exit(1);
}

export async function serve(port = Number(process.env.PORT ?? 5199), command = 'dev') {
  const url = `http://localhost:${port}/`;
  const alive = async () => { try { return (await fetch(url)).ok; } catch { return false; } };
  if (await alive()) return { url, stop: () => {} };
  // a server of its own, with its own cache, so that `npm run dev` may go on running in another window
  const args = ['node_modules/vite/bin/vite.js', ...(command === 'dev' ? ['--bypass-lock'] : ['preview']), '--port', String(port), '--strictPort'];
  const env = { VITE_CACHE: 'node_modules/.vite-tests', ...process.env };
  const child = spawn(process.execPath, args, { cwd: PROJECT, env, stdio: ['ignore', 'ignore', 'pipe'] });
  // it ends with the test, also when that breaks off: the next one would find a server with somebody else's files
  process.once('exit', () => child.kill());
  process.once('SIGTERM', () => process.exit(143));
  let said = '';
  child.stderr.on('data', (text) => { said += text; });
  for (let k = 0; k < 100 && child.exitCode === null; k++) { if (await alive()) break; await sleep(200); }
  if (!(await alive())) { child.kill(); throw new Error(`The dev server did not start\n${said}`); }
  return { url, stop: () => { child.kill(); } };
}

/**
 * `before(page)` runs ahead of loading, for example to intercept downloads. The menus are hidden for pictures of
 * the world; tests of the interface pass `ui: true`.
 */
export async function open(url, { width = 1280, height = 720, query = 'manual&quality=high', scale = 1, ui = false, before } = {}) {
  const browser = await playwright.chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`uncaught: ${e.stack ?? e.message}`));
  // on a very busy computer the game itself breaks off a download that has gone silent, and starts it again
  page.on('requestfailed', (r) => { if (r.failure()?.errorText !== 'net::ERR_ABORTED') problems.push(`request failed: ${r.url()} ${r.failure()?.errorText}`); });
  await before?.(page);
  await page.goto(`${url}?${query}`);
  await page.waitForFunction(() => document.body.dataset.state === 'loaded', null, { timeout: 120000 }).catch((e) => {
    throw new Error(`Game did not load: ${e.message}\n${problems.join('\n')}`);
  });
  if (!ui) await page.addStyleTag({ content: '#ui { display: none }' });
  return { browser, page, problems };
}
