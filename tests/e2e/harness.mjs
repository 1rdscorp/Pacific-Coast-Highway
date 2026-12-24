// Starts (or reuses) a Vite dev server and a headless Chromium with WebGL, and opens the game.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = (await import('playwright')).default; }

export async function serve(port = Number(process.env.PORT ?? 5199), command = 'dev') {
  const url = `http://localhost:${port}/`;
  const alive = async () => { try { return (await fetch(url)).ok; } catch { return false; } };
  if (await alive()) return { url, stop: () => {} };
  const args = command === 'dev' ? ['vite', '--port', port, '--strictPort'] : ['vite', 'preview', '--port', port, '--strictPort'];
  const child = spawn('npx', args.map(String), { stdio: 'ignore', detached: true });
  for (let k = 0; k < 100; k++) { if (await alive()) break; await sleep(200); }
  if (!(await alive())) throw new Error('The dev server did not start');
  return { url, stop: () => { try { process.kill(-child.pid); } catch { /* already gone */ } } };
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
  page.on('requestfailed', (r) => problems.push(`request failed: ${r.url()} ${r.failure()?.errorText}`));
  await before?.(page);
  await page.goto(`${url}?${query}`);
  await page.waitForFunction(() => document.body.dataset.state === 'loaded', null, { timeout: 120000 }).catch((e) => {
    throw new Error(`Game did not load: ${e.message}\n${problems.join('\n')}`);
  });
  if (!ui) await page.addStyleTag({ content: '#ui { display: none }' });
  return { browser, page, problems };
}
