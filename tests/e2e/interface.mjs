// Works the menus, the map and the pause screen with real keys and clicks, and checks what the game was told.
//   node tests/e2e/interface.mjs [folder for pictures]
import { mkdirSync } from 'node:fs';
import { open, serve } from './harness.mjs';

const pictures = process.argv[2];
if (pictures) mkdirSync(pictures, { recursive: true });
const server = await serve();
const { browser, page, problems } = await open(server.url, { query: 'manual&quality=low', ui: true });
page.setDefaultTimeout(30000);

let failed = 0;
const check = (what, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok || detail === '' ? '' : `: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
};
const press = async (...keys) => { for (const k of keys) await page.keyboard.press(k); };
const picture = (name) => (pictures ? page.screenshot({ path: `${pictures}/${name}.png` }) : null);
const frames = (count = 1) => page.evaluate(async (n) => {
  for (let k = 0; k < n; k++) { window.pch.frame(0.11); await new Promise((r) => setTimeout(r)); }
}, count);
/** Runs frames until the land has arrived and the fog lifts. */
const clear = () => page.evaluate(async () => {
  for (let t = performance.now(); window.pch.ui.fog.up && performance.now() - t < 45000;) { window.pch.frame(0.11); await new Promise((r) => setTimeout(r, 15)); }
});
/** What the interface asked the game to do since the last call. */
const orders = () => page.evaluate(() => window.orders.splice(0));
const now = () => page.evaluate(() => {
  const { ui, state } = window.pch;
  const a = document.activeElement;
  const focus = `${a.tagName}${a.type === 'radio' ? `:${a.value}` : ''} ${(a.textContent || '').slice(0, 24)}`.trim();
  return { screen: ui.screen, panel: ui.panel, blocking: ui.blocking, fog: ui.fog.up, state, focus, s: Math.round(window.pch.where().s) };
});
const landmark = (id) => page.evaluate((q) => window.pch.landmarks.find((l) => l.id === q), id);
await page.evaluate(() => {
  window.orders = [];
  const { callbacks } = window.pch.ui;
  for (const name of ['start', 'resume', 'jump', 'setQuality']) {
    const real = callbacks[name];
    callbacks[name] = (...args) => { window.orders.push([name, ...args]); return real(...args); };
  }
});

// ---------------------------------------------------------------- start screen
await clear();
await picture('start');
let u = await now();
check('the Drive button has the focus', u.focus.startsWith('BUTTON Drive'), u.focus);
check('driving is off behind the start screen', u.blocking && u.screen === 'start');
check('the driving display is hidden behind it', await page.locator('.display').isHidden());
check('the map credit is on it', await page.getByRole('link', { name: 'OpenStreetMap contributors' }).first().isVisible());
await press('Escape');
check('Escape does nothing before the first drive', (await now()).screen === 'start');
await page.keyboard.down('KeyW');
await frames(2);
check('W gives no throttle behind the menu', await page.evaluate(() => window.pch.input.drive.throttle === 0));
await page.keyboard.up('KeyW');

await press('Shift+Tab');
check('Shift+Tab reaches the direction', (await now()).focus === 'INPUT:south', (await now()).focus);
const south = await page.locator('.place-miles').allTextContents();
await press('ArrowRight');
const north = await page.locator('.place-miles').allTextContents();
check('the direction changes the miles ahead', south.join() !== north.join());
await press('ArrowLeft', 'Shift+Tab', 'ArrowDown', 'ArrowDown', 'ArrowDown');
check('arrow keys pick a landmark', (await now()).focus === 'INPUT:bixby', (await now()).focus);
await press('Enter');
let told = await orders();
check('Enter drives from there', JSON.stringify(told) === '[["start",{"landmark":"bixby","direction":1}]]', told);
const bixby = await landmark('bixby');
await clear();
await frames(2);
u = await now();
check('the car stands before Bixby and driving is on', !u.blocking && u.state === 'driving' && Math.abs(u.s - bixby.start) < 4, u);
check('the view has the keyboard', u.focus.startsWith('CANVAS'), u.focus);
await picture('driving');

// ---------------------------------------------------------------- pause
await page.keyboard.down('KeyW');
await frames(1);
check('W gives throttle', await page.evaluate(() => window.pch.input.drive.throttle === 1));
await press('Escape');
await frames(1);
u = await now();
check('Escape pauses and offers Resume', u.screen === 'paused' && u.focus.startsWith('BUTTON Resume'), u);
await picture('paused');
await page.keyboard.up('KeyW');
await page.keyboard.down('Space');
check('Space on a button leaves the handbrake alone', await page.evaluate(() => !window.pch.input.isHeld('handbrake')));
await page.keyboard.up('Space');
await frames(1);
told = await orders();
check('Space on Resume resumes', told.length === 1 && told[0][0] === 'resume' && (await now()).screen === 'driving', told);
check('no key is stuck afterwards', await page.evaluate(() => {
  window.pch.input.update();
  const d = window.pch.input.drive;
  return d.throttle === 0 && !d.handbrake;
}));
await press('Escape', 'Escape');
check('Escape twice goes back to driving', (await now()).screen === 'driving');
await orders();

// ---------------------------------------------------------------- route map
await press('KeyM');
check('M opens the map', (await now()).panel === 'map');
await press('KeyM');
check('M closes it', (await now()).panel === null);
await press('KeyM');
const from = (await now()).s;
for (let k = 0; k < 10; k++) await press('ArrowRight');
await picture('map');
await press('Enter');
told = await orders();
check('ten arrow presses and Enter jump a mile', told[0]?.[0] === 'jump' && Math.abs(told[0][1] - from - 1609) < 170, told);
await clear();
await press('KeyM');
await page.waitForTimeout(150);
const spot = await page.evaluate(() => {
  const { map } = window.pch.ui.built;
  const { view } = map;
  const q = window.pch.section.road.at(20000);
  const r = map.canvas.getBoundingClientRect();
  return { x: r.left + (q.x - view.x0) * view.scale, y: r.top + (q.z - view.z0) * view.scale };
});
await page.mouse.click(spot.x, spot.y);
told = await orders();
check('a click on the road jumps there', told[0]?.[0] === 'jump' && Math.abs(told[0][1] - 20000) < 30, told);
await frames(3);
await press('KeyM');
await page.waitForTimeout(100);
await page.mouse.click(300, 250);
told = await orders();
check('a click on the open sea does nothing', told.length === 0 && (await now()).panel === 'map', told);
await page.getByRole('button', { name: 'Rocky Creek Bridge' }).click();
told = await orders();
check('a name on the map drives there', told[0]?.[0] === 'start' && told[0][1].landmark === 'rocky-creek', told);
await clear();

// ---------------------------------------------------------------- controls panel and quality
await press('Escape', 'Tab');
const before = (await now()).focus;
await press('KeyH');
u = await now();
check('H opens the controls over the menu', u.panel === 'help' && u.focus.startsWith('BUTTON Close'), u);
await picture('controls');
await press('Escape');
u = await now();
check('Escape closes them and gives the focus back', u.panel === null && u.screen === 'paused' && u.focus === before, u);
await page.locator('input[name=quality]:checked').focus();
await press('ArrowRight', 'ArrowRight', 'ArrowLeft');
await page.waitForTimeout(700);
told = await orders();
check('running through the qualities rebuilds once', JSON.stringify(told) === '[["setQuality","medium"]]', told);
check('the choice is remembered', await page.evaluate(() => localStorage.getItem('pch.quality') === 'medium'));
await press('ArrowLeft');
await page.waitForTimeout(700);

// ---------------------------------------------------------------- trouble with the map
await press('Escape');
await clear();
await page.evaluate(() => Object.defineProperty(window.pch.section, 'stats', { configurable: true, get: () => ({ packs: 1, loading: 0, failed: 1, tiles: 1 }) }));
await page.waitForTimeout(2100);
await frames(2);
check('a failed map download is explained', /internet/.test(await page.locator('.hint').textContent()));
await page.evaluate(() => { delete window.pch.section.stats; });
await page.waitForTimeout(2100);
await frames(2);
check('and the warning goes away', await page.locator('.hint').isHidden());

// ---------------------------------------------------------------- jumping while auto-drive is on
const jumps = await page.evaluate(async () => {
  const g = window.pch;
  g.renderer.render = () => {}; // drawing is slow without a graphics card, and not needed here
  const arrive = async () => {
    for (let t = performance.now(); (g.state !== 'driving' || g.ui.blocking) && performance.now() - t < 40000;) { g.frame(1 / 30); await new Promise((r) => setTimeout(r, 5)); }
  };
  const drive = () => {
    let widest = 0;
    for (let k = 0; k < 240; k++) { g.frame(1 / 30); widest = Math.max(widest, Math.abs(Math.abs(g.where().d) - 1.8)); }
    return { widest: +widest.toFixed(2), way: g.where().direction, s: Math.round(g.where().s), mph: Math.round(g.vehicle.speed * 2.237) };
  };
  g.start('point-sur', -1);
  await arrive();
  g.setAutodrive(true);
  const north = drive();
  g.start('bixby', 1);
  await arrive();
  const south = drive();
  g.start('hurricane-point', -1);
  await arrive();
  g.input.events.emit('press', 'nextLandmark');
  await arrive();
  const hopped = drive();
  g.setAutodrive(false);
  delete g.renderer.render;
  return { north, south, hopped, bixby: g.landmarks.find((l) => l.id === 'bixby').s };
});
check('auto-drive keeps its lane after starting again the other way', jumps.north.way === -1 && jumps.south.way === 1 && jumps.south.widest < 0.5 && jumps.south.mph > 20, jumps);
check('N goes to the next landmark ahead, northbound too', jumps.hopped.way === -1 && jumps.hopped.widest < 0.5 && jumps.hopped.s > jumps.bixby && jumps.hopped.s < 14398, jumps);

// ---------------------------------------------------------------- far from the road
const far = await page.evaluate(async () => {
  const g = window.pch;
  const { road } = g.section;
  // the flats below the lighthouse, about 600 m from the highway
  const side = [500, 550, 600, 650, 700].map((d) => ({ d, ...road.offset(21700, d) })).find((q) => g.world.ctx.ground.terrain(q.x, q.z)?.height > 3);
  const drop = () => {
    const y = g.world.ctx.ground.terrain(side.x, side.z).height + 0.5;
    g.origin.focus(side.x, side.z);
    g.vehicle.place(side.x, y, side.z, road.at(21700).heading);
  };
  g.renderer.render = () => {}; // drawing is slow without a graphics card, and not needed here
  for (let t = performance.now(); g.state !== 'driving' && performance.now() - t < 40000;) { g.frame(1 / 30); await new Promise((r) => setTimeout(r, 5)); }
  drop();
  let solid = false;
  for (let t = performance.now(), k = 0; performance.now() - t < 40000 && !(solid && !g.ui.fog.up && k > 60); k++) {
    if (!solid) { solid = g.colliders.update(side.x, side.z); drop(); }
    g.frame(1 / 30);
    await new Promise((r) => setTimeout(r, 5));
  }
  delete g.renderer.render;
  const p = g.vehicle.object.position;
  const near = road.nearest(g.origin.toMapX(p.x), g.origin.toMapZ(p.z));
  return { away: near.distance, s: near.s, where: g.where().s, blocking: g.ui.blocking };
});
check('driving goes on far from the road', far.away > 420 && !far.blocking && Math.abs(far.where - far.s) < 1, far);
await press('KeyR');
await frames(3);
await clear();
u = await now();
check('R goes to the nearest road from there', Math.abs(u.s - far.s) < 30 && u.state === 'driving', { ...u, far });

const errors = [...new Set(problems)].filter((p) => !/ReadPixels|GL Driver/.test(p));
check('no errors or warnings in the console', errors.length === 0, errors.slice(0, 10).join('\n'));
console.log(failed ? `${failed} failed` : 'all passed');
await browser.close();
server.stop();
process.exit(failed ? 1 : 0);
