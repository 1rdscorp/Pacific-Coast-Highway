// Starts (or reuses) a Vite dev server and a headless Chromium with WebGL, and opens the game. Counts what the test finds wrong, and ends it.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { inPage } from './inPage.mjs';

const PROJECT = fileURLToPath(new URL('../..', import.meta.url));
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = (await import('playwright').catch(() => null))?.default; }
if (!playwright) {
  console.error('These tests drive the game in a browser and need Playwright. Install it once:\n  npm install --no-save playwright\n  npx playwright install chromium');
  process.exit(1);
}

/**
 * A server that answers at this port already is used as it is. One that has been running while files were changed hands out some of them twice, under two addresses: a test that
 * imports code of the game (fog, road, cockpit) then works with a second copy of it. Start such a server anew.
 */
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

/** For one step of a test, a picture of the page for example, milliseconds: without a graphics card that takes long, and longer still while the computer is busy with something else. */
const PATIENCE = 300_000;

/**
 * Firefox, if Playwright has one (`npx playwright install firefox`). Without a window it has no WebGL. On a computer without a screen the window opens on a pretended one, for which the program Xvfb
 * is needed, and Mesa paints there in software. Otherwise this answers why not.
 */
export async function firefox() {
  if (!existsSync(playwright.firefox.executablePath())) return 'Playwright has no Firefox here';
  let { DISPLAY } = process.env;
  if (process.platform === 'linux' && !DISPLAY) {
    DISPLAY = `:${70 + (Number(process.env.PORT ?? 5199) % 100)}`;
    const screen = spawn('Xvfb', [DISPLAY, '-screen', '0', '1280x800x24', '+extension', 'GLX', '+render', '-noreset'], { stdio: 'ignore' });
    process.once('exit', () => screen.kill());
    if (!(await Promise.race([new Promise((done) => { screen.once('error', () => done(false)); screen.once('exit', () => done(false)); }), sleep(1500, true)]))) return 'Firefox needs a screen here';
  }
  const software = DISPLAY && !process.env.DISPLAY;
  return playwright.firefox.launch({
    headless: false, env: { ...process.env, ...(software && { DISPLAY, MOZ_X11_EGL: '0', LIBGL_ALWAYS_SOFTWARE: '1' }) },
    firefoxUserPrefs: software ? { 'webgl.force-enabled': true, 'gfx.x11-egl.force-disabled': true } : {},
  });
}

const chromium = () => playwright.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

/**
 * `before(page)` runs ahead of loading, for example to intercept downloads. The menus are hidden for pictures of
 * the world; tests of the interface pass `ui: true`. `browser` is one that has been started already, and `locale` is what it speaks.
 * A test that drives the game by itself (`manual`) finds everybody on the road at once, as plain boxes if need be. With `patient` they come when there are models to draw them with, as in the game.
 */
export async function open(url, { width = 1280, height = 720, query = 'manual&quality=high', scale = 1, ui = false, patient = false, before, browser: own, locale } = {}) {
  const browser = own ?? await chromium();
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale, locale });
  page.setDefaultTimeout(PATIENCE);
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`uncaught: ${e.stack ?? e.message}`));
  // on a very busy computer the game itself breaks off a download that has gone silent, and starts it again
  page.on('requestfailed', (r) => { if (r.failure()?.errorText !== 'net::ERR_ABORTED') problems.push(`request failed: ${r.url()} ${r.failure()?.errorText}`); });
  await page.addInitScript(inPage);
  await before?.(page);
  await page.goto(`${url}?${query}`);
  await page.waitForFunction(() => document.body.dataset.state === 'loaded', null, { timeout: PATIENCE }).catch((e) => {
    throw new Error(`Game did not load: ${e.message}\n${problems.join('\n')}`);
  });
  if (!ui) await page.addStyleTag({ content: '#ui { display: none }' });
  if (!patient && query.includes('manual')) await page.evaluate(() => window.pch?.traffic?.only(() => true));
  return { browser, page, problems };
}

let failed = 0;
/** Writes down whether something is as it should be. `detail` is for whoever has to find out why not. */
export function check(what, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok || detail === '' ? '' : `: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
}

/** What browsers remark on when a test reads the picture that was painted. Nobody else does. */
const USUAL = /ReadPixels|GPU stall|GL Driver/;
/** The browser had nothing to complain about, except perhaps something that is `expected`. */
export function checkConsole(problems, expected = null, where = '') {
  const real = [...new Set(problems)].filter((p) => !USUAL.test(p) && !expected?.test(p));
  check(`${where}no errors or warnings in the console`, real.length === 0, `\n  ${real.slice(0, 10).join('\n  ')}`);
}

/** The last line of a test. */
export function finish(server) {
  server.stop();
  console.log(failed ? `\n${failed} checks failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
}
