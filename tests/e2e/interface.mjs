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
  for (let t = performance.now(); window.pch.ui.fog.up; await new Promise((r) => setTimeout(r, 15))) {
    if (performance.now() - t > 180000) throw new Error('The land has not arrived after three minutes. This computer may be busy with something else.');
    window.pch.frame(0.11);
  }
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

// ---------------------------------------------------------------- instruments
/** Lets the display follow made-up readings for a while and tells what it then shows. Boxes are [left, top, right, bottom]. */
const gauges = (mph, selector, gear, rpm, { lit = [], seconds = 1 } = {}) => page.evaluate(([mph, selector, gear, rpm, lit, seconds]) => {
  const lamps = Object.fromEntries(['parkingBrake', 'abs', 'stability', 'stabilityOff'].map((name) => [name, lit.includes(name)]));
  for (let k = 0; k < seconds * 60; k++) window.pch.ui.gauges(1 / 60, mph, { selector, gear, rpm, redline: 6500, maxRpm: 7000, lamps });
  const box = (node) => { const r = node.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map((v) => Math.round(v * 10) / 10); };
  const at = (q) => document.querySelector(`.dials ${q}`);
  const size = (q) => parseFloat(getComputedStyle(at(q)).fontSize);
  const stretch = (q) => new DOMMatrix(getComputedStyle(at(q)).transform).a;
  return {
    speed: at('.mph').textContent, selector: at('.selector').textContent, gear: at('.number').textContent,
    gearIsLarger: size('.number') > size('.selector'), shift: getComputedStyle(at('.gear')).backgroundColor !== 'rgba(0, 0, 0, 0)',
    revs: stretch('.revs span i'), redRevs: stretch('.revs .red i'),
    plate: box(document.querySelector('.dials')), limit: box(document.querySelector('.limit')), unit: box(at('.unit')),
    lamps: [...document.querySelectorAll('.lamps li')].filter((li) => li.checkVisibility()).map((li) => ({
      says: li.querySelector('.visually-hidden').textContent, title: li.title, box: box(li),
      blinks: getComputedStyle(li.querySelector('svg')).animationName !== 'none',
    })),
  };
}, [mph, selector, gear, rpm, lit, seconds]);

let g = await page.evaluate(async () => {
  const g = window.pch;
  g.renderer.render = () => {}; // drawing is slow without a graphics card, and not needed here
  g.input.isHeld = (a) => a === 'throttle';
  const seen = new Set();
  for (let k = 0; k < 150; k++) { g.frame(1 / 60); seen.add(document.querySelector('.revs i').style.transform); }
  delete g.input.isHeld;
  delete g.renderer.render;
  const { speed, dash } = g.vehicle;
  const shown = document.querySelector('.dials').textContent;
  return { seen: seen.size, mph: speed * 2.23694, shown, expected: `mph${dash.selector}${dash.gear || ''}` };
});
check('the rev counter follows the engine more often than ten times a second', g.seen > 35, g);
check('speed, selector and gear are those of the car', g.mph > 5 && Math.abs(parseInt(g.shown, 10) - g.mph) <= 0.61 && g.shown.endsWith(g.expected), g);

const looks = [];
for (const [mph, selector, gear] of [[0, 'P', 0], [4, 'R', 0], [0, 'N', 0], [9, 'D', 1], [10, 'D', 2], [99, 'M', 7], [100, 'M', 8], [111, 'M', 1]]) looks.push(await gauges(mph, selector, gear, 2000));
check('nothing on the plate jumps when figures and letters change', looks.every((l) => String([l.plate, l.limit, l.unit]) === String([looks[0].plate, looks[0].limit, looks[0].unit])), looks);
check('the gear is small beside a large D and large beside a small M', looks.map((l) => `${l.selector}${l.gear}`).join() === 'P,R,N,D1,D2,M7,M8,M1' && !looks[3].gearIsLarger && looks[5].gearIsLarger, looks);
g = await gauges(50, 'D', 4, 6750);
check('the rev counter runs into the red zone', g.revs === 1 && Math.abs(g.redRevs - 0.5) < 0.02 && !g.shift, g);
g = await gauges(50, 'M', 4, 3250);
check('half way to the red line it is half full', Math.abs(g.revs - 0.5) < 0.01 && g.redRevs === 0 && !g.shift, g);
const lights = [];
for (const rpm of [5700, 5900, 5700, 5500, 5700]) lights.push((await gauges(50, 'M', 4, rpm)).shift);
check('shifting by hand, the gear lights up near the red line without flickering', lights.join() === 'false,true,true,false,false', lights);

const lamps = async (...lit) => (await gauges(50, 'D', 5, 2000, { lit })).lamps;
check('no lamp is lit without a reason', (await lamps()).length === 0);
for (const [name, says] of [['parkingBrake', 'Parking brake on'], ['abs', 'Anti-lock brakes working'], ['stability', 'Stability control working'], ['stabilityOff', 'Stability control off']]) {
  const list = await lamps(name);
  check(`${name} has a lamp that says so${name === 'stability' ? ' and blinks' : ''}`, list.length === 1 && list[0].says === says && list[0].title === says && list[0].blinks === (name === 'stability'), list);
}
await lamps();
g = await gauges(50, 'D', 5, 2000, { lit: ['parkingBrake', 'abs', 'stability', 'stabilityOff'], seconds: 1 });
check('all four lamps fit beside the plates', g.lamps.length === 4 && g.lamps.every(({ box }) => box[0] > g.limit[2] && box[1] >= g.limit[1] - 0.2 && box[3] <= g.limit[3] + 0.2), g);
await picture('lamps');
const places = (list) => Object.fromEntries(list.map((l) => [l.says, String(l.box)]));
const all = places(g.lamps);
const fewer = places(await lamps('stability', 'stabilityOff'));
check('a lamp that goes out does not move the others', Object.keys(fewer).length === 2 && Object.entries(fewer).every(([k, box]) => all[k] === box), { all, fewer });
await lamps();
g = await gauges(50, 'D', 5, 2000, { lit: ['parkingBrake', 'abs'], seconds: 1 / 60 });
const flash = [g.lamps.length];
for (const seconds of [0.5, 0.5]) flash.push((await gauges(50, 'D', 5, 2000, { seconds })).lamps.map((l) => l.says).join());
check('ABS that works for one frame can be seen, the parking brake goes out at once', flash.join('/') === '2/Anti-lock brakes working/', flash);

for (const [width, height] of [[1080, 720], [760, 560], [400, 800], [320, 568]]) {
  await page.setViewportSize({ width, height });
  await frames(1); // the picture follows the window
  await gauges(104, 'M', 8, 6700, { lit: ['parkingBrake', 'abs', 'stability', 'stabilityOff'] });
  const touching = await page.evaluate(() => {
    const boxes = [...document.querySelectorAll('.display :is(.next, .tools, .dials, .limit, .lamps li, .paddle, .spot)')].map((n) => ({ what: n.className || n.title, r: n.getBoundingClientRect() }));
    const apart = (p, q) => p.right <= q.left + 0.5 || q.right <= p.left + 0.5 || p.bottom <= q.top + 0.5 || q.bottom <= p.top + 0.5;
    return [
      ...boxes.filter(({ r }) => r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight).map((b) => `${b.what} outside`),
      ...boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => !apart(a.r, b.r)).map((b) => `${a.what} on ${b.what}`)),
    ];
  });
  check(`everything has its own place in a window of ${width} by ${height}`, touching.length === 0, touching);
  await picture(`lamps-${width}`);
}
await page.setViewportSize({ width: 1280, height: 720 });
await frames(1);

const cdp = await page.context().newCDPSession(page);
await cdp.send('Performance.enable');
/** How often the browser works out a layout while 60 frames are shown. */
const layouts = async (faster) => {
  const count = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'LayoutCount').value;
  await gauges(50, 'D', 5, 1000);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const before = await count();
  await page.evaluate(async (faster) => {
    const lamps = { parkingBrake: false, abs: false, stability: false, stabilityOff: false };
    for (let k = 0; k < 60; k++) {
      window.pch.ui.gauges(1 / 60, 50 + k * faster, { selector: 'D', gear: 5, rpm: 1000 + 90 * k, redline: 6500, maxRpm: 7000, lamps });
      await new Promise(requestAnimationFrame);
    }
  }, faster);
  return (await count()) - before;
};
const still = await layouts(0);
const rising = await layouts(1);
check('the moving rev counter gives the browser no layout work', still <= 1 && rising > 40, { still, rising });
await press('KeyF');
await frames(2);
check('the instruments are away while the camera flies', await page.locator('.dials').isHidden() && await page.locator('.limit').isHidden());
await press('KeyF');
await clear();
await frames(2);
check('and back with the car', await page.locator('.dials').isVisible());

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
await page.waitForFunction(() => window.pch.ui.built.map.view); // drawn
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
