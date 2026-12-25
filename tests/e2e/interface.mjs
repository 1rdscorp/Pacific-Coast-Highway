// Works the menus, the choice of a vehicle, the map and the pause screen with real keys and clicks, and checks what the game was
// told. Then lets the dashboards of the car and the truck follow made-up readings.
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
/** Whatever sticks out of the window or lies on something else. `names` are selectors. */
const crowded = (...names) => page.evaluate((names) => {
  const boxes = names.flatMap((q) => [...document.querySelectorAll(q)]).filter((n) => n.checkVisibility({ visibilityProperty: true }))
    .map((n) => ({ what: n.className || n.title || n.textContent, r: n.getBoundingClientRect() }));
  const apart = (p, q) => p.right <= q.left + 0.5 || q.right <= p.left + 0.5 || p.bottom <= q.top + 0.5 || q.bottom <= p.top + 0.5;
  return [
    ...boxes.filter(({ r }) => r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight).map((b) => `${b.what} outside`),
    ...boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => !apart(a.r, b.r)).map((b) => `${a.what} on ${b.what}`)),
  ];
}, names);
/** Text that is wider than its box by more than anybody could see. */
const cutOff = (where) => page.evaluate((where) => {
  const written = [...document.querySelectorAll(`${where} :is(b, span, dt, dd, p, li, label, button)`)].filter((n) => n.checkVisibility() && !n.closest('.visually-hidden'));
  return written.filter((n) => n.scrollWidth > n.clientWidth * 1.03 + 1 && getComputedStyle(n).display !== 'inline').map((n) => n.textContent);
}, where);
/** The sizes of window that the interface was drawn for. */
const WINDOWS = [[1920, 1080], [1024, 640], [480, 800], [1280, 720]];
/** Some people make the text of their browser larger, up to twice as large. */
const LARGE = [[1280, 720, 24], [1280, 720, 32], [1024, 768, 32], [390, 844, 32]];
const largeText = (size) => (size === 16 ? '' : ` with text of ${(size / 16) * 100} percent`);
const devtools = await page.context().newCDPSession(page); // stays open, because the browser forgets the size when it is closed
const textSize = async (size) => {
  await devtools.send('Page.setFontSizes', { fontSizes: { standard: size, fixed: Math.round(size * 0.8) } });
  await page.waitForTimeout(100);
  const is = await page.evaluate(() => {
    const word = document.body.appendChild(document.createElement('i'));
    word.style.fontSize = 'medium'; // whatever the browser is set to
    const { fontSize } = getComputedStyle(word);
    word.remove();
    return fontSize;
  });
  if (is !== `${size}px`) check(`the text of the browser is ${size} pixels large`, false, is);
};
/** Checks the start screen or the pause menu in each of them. A narrow one shows a single column, which scrolls. */
const menuFits = async (what, name) => {
  for (const [width, height] of [...WINDOWS, [1366, 590]]) { // the last one is what a page inside another one leaves on a laptop
    await page.setViewportSize({ width, height });
    await picture(`${name}-${width}`);
    const narrow = width <= 680;
    const scrolls = await page.evaluate(() => { const { root } = window.pch.ui.built.start; return root.scrollHeight - root.clientHeight; });
    const seen = { scrolls, crowded: await crowded('.journey', '.setup', '.start footer'), cutOff: await cutOff('.start') };
    const fits = narrow ? scrolls > 0 : scrolls === 0 && seen.crowded.length === 0;
    check(`${what} fits a window of ${width} by ${height}${narrow ? ', where it scrolls' : ''}`, fits && seen.cutOff.length === 0, seen);
  }
};
await page.evaluate(() => {
  window.orders = [];
  const { callbacks } = window.pch.ui;
  for (const name of ['start', 'resume', 'jump', 'setQuality', 'setVehicle']) {
    const real = callbacks[name];
    callbacks[name] = (...args) => { window.orders.push([name, ...args]); return real(...args); };
  }
});

// ---------------------------------------------------------------- start screen
const noted = [];
for (const [width, height] of [...WINDOWS, [700, 420]]) {
  await page.setViewportSize({ width, height });
  for (const text of ['Downloading the land ahead: 56%', 'The map is not downloading. Check your internet connection.']) {
    await page.evaluate((text) => { document.querySelector('.fog-note').textContent = text; }, text);
    const seen = await page.locator('.fog-note').evaluate((n) => n.checkVisibility());
    noted.push(...(await crowded('.fog-note', '.journey', '.setup')).filter((what) => what.includes('fog-note')).map((what) => [width, what]), ...(seen === width > 960 ? [] : [[width, seen]]));
  }
}
check('what the land is waiting for stands between the two signs, and nowhere if there is no room for it', noted.length === 0, noted);
await clear();
await picture('start');
let u = await now();
check('the Drive button has the focus', u.focus.startsWith('BUTTON Drive'), u.focus);
check('driving is off behind the start screen', u.blocking && u.screen === 'start');
check('the driving display is hidden behind it', await page.locator('.display').isHidden());
check('the map credit is on it', await page.getByRole('link', { name: 'OpenStreetMap contributors' }).first().isVisible());
await menuFits('the start screen', 'start');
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

// ---------------------------------------------------------------- choosing a vehicle
// The models of the vehicles pass a gate, so the test decides how long one is on its way.
await page.evaluate(() => {
  const { garage } = window.pch;
  const get = garage.get.bind(garage);
  let gate = Promise.resolve();
  window.closeGate = () => { gate = new Promise((open) => { window.openGate = open; }); };
  garage.get = async (id) => { await gate; return get(id); };
});
const closeGate = () => page.evaluate(() => window.closeGate());
const openGate = () => page.evaluate(() => window.openGate());
/** What the menu says about the vehicles, and what is really there. */
const garage = () => page.evaluate(() => {
  const g = window.pch;
  const text = (q) => document.querySelector(q).textContent;
  return {
    chosen: document.querySelector('input[name=vehicle]:checked').value,
    loading: [...document.querySelectorAll('.vehicles .coming')].map((label) => label.textContent).join(),
    drive: text('.go .button'), resume: text('.journey > .button'), keys: [...document.querySelectorAll('.setup dt')].map((dt) => dt.textContent),
    there: [g.vehicle.name, g.vehicle.load].join(' ').trim(),
    parked: g.scene.children.map((o) => o.name).filter((name) => ['sedan', 'tractor', 'trailer'].includes(name)).join(),
  };
});
await press('Shift+Tab');
check('the vehicles come first, before the landmarks', (await now()).focus === 'INPUT:car', (await now()).focus);
let v = await garage();
check('the keys on the start screen are those of the car', v.keys.includes('Stability control') && !v.keys.includes('Engine brake'), v);
await closeGate();
await press('ArrowRight');
v = await garage();
check('choosing the truck takes effect at once', JSON.stringify(await orders()) === '[["setVehicle","truck-empty"]]' && v.chosen === 'truck-empty', v);
check('its card says that it is loading while the car is still there', v.loading === 'Truck, emptyLoading' && v.parked === 'sedan', v);
check('and the keys are those of the truck', ['Engine brake', 'Uncouple the trailer', 'Mirrors'].every((k) => v.keys.includes(k)) && !v.keys.includes('Stability control'), v);
await press('Enter');
await frames(3);
v = await garage();
check('Drive waits for it', v.drive === 'Waiting for the truck' && (await now()).screen === 'start' && (await orders()).length === 0, v);
await picture('waiting');
await press('KeyM');
await press('KeyM');
check('opening the map takes that back', (await garage()).drive === 'Drive');
await press('Enter', 'ArrowRight');
v = await garage();
check('the other truck can be chosen while waiting', v.loading === 'Truck, fullLoading' && v.drive === 'Waiting for the truck', v);
await page.locator('.place', { hasText: 'Hurricane Point' }).click();
await orders();
await openGate();
await page.waitForFunction(() => window.pch.ui.screen === 'driving');
let told = await orders();
v = await garage();
check('when it is there the drive begins by itself, from the landmark chosen last', JSON.stringify(told) === '[["start",{"landmark":"hurricane-point","direction":1}]]', told);
check('in the full truck, and nothing else is left standing', v.there === 'Harraven Homeward full' && v.parked === 'tractor,trailer' && v.loading === '' && v.drive === 'Drive', v);
check('the choice is remembered', await page.evaluate(() => localStorage.getItem('pch.vehicle') === 'truck-full'));
await clear();
await frames(2);
await picture('truck');

// ---------------------------------------------------------------- the truck's own keys
const quickly = (seconds) => page.evaluate(async (seconds) => {
  const g = window.pch;
  g.renderer.render = () => {}; // drawing is slow without a graphics card, and not needed here
  for (let k = 0; k < seconds * 30; k++) { g.frame(1 / 30); if (k % 30 === 29) await new Promise((r) => setTimeout(r)); }
  delete g.renderer.render;
}, seconds);
const row = (name) => page.locator(`.display .truck .${name} b`).textContent();
const psi = await page.evaluate(() => { const { air } = window.pch.vehicle.dash.truck; return Math.min(air.front, air.rear); });
check('the truck has its own gauges, and they show its readings', await page.locator('.display .truck').isVisible() && Math.abs(await row('air') - psi) <= 0.61, { shown: await row('air'), psi });
const engineBrake = [];
for (let k = 0; k < 4; k++) {
  await press('KeyV');
  await quickly(0.1);
  engineBrake.push(`${await row('engine')} ${await page.locator('.display .steps .on').count()}`);
}
check('V goes through the steps of the engine brake', engineBrake.join() === 'On 1,On 2,On 3,Off 0', engineBrake);
await press('KeyX');
await quickly(0.1);
check('X lights the lamp for anti-lock brakes and traction control', await page.locator('.lamps').getByTitle('Anti-lock and traction control off').isVisible());
await press('KeyX', 'KeyG');
await quickly(0.2);
const letGo = [await row('coupling')];
await quickly(4);
letGo.push(await row('coupling'));
check('G lets the trailer go, and the gauge says when to wait', letGo.join() === 'Wait,Off', letGo);

// ---------------------------------------------------------------- changing the vehicle in the pause menu
await press('Escape');
await frames(1);
await menuFits('the pause menu', 'paused');
const stood = (await now()).s;
await closeGate();
await press('Shift+Tab', 'ArrowRight');
v = await garage();
check('the car can be chosen there', v.chosen === 'car' && v.loading === 'CarLoading' && v.parked === 'tractor,trailer', v);
await press('Enter');
await frames(2);
const waiting = [(await garage()).resume];
for (const key of ['ArrowRight', 'ArrowLeft']) {
  await press(key);
  waiting.push((await garage()).resume);
}
check('Enter goes on with the drive, but waits for the vehicle that is chosen', waiting.join() === 'Waiting for the car,Waiting for the truck,Waiting for the car' && (await now()).screen === 'paused', waiting);
await openGate();
await page.waitForFunction(() => window.pch.ui.screen === 'driving');
await clear();
await frames(2);
v = await garage();
u = await now();
const same = u.state === 'driving' && Math.abs(u.s - stood) < 12;
check('and then the drive goes on with it, where the truck was', v.there === 'Dovemont Whimbrel' && v.parked === 'sedan' && same, { ...v, ...u, stood });
check('the gauges of the truck are gone', await page.locator('.display .truck').isHidden());
await orders();
await press('Escape', 'Shift+Tab');
await closeGate();
await press('ArrowRight', 'ArrowLeft', 'Escape');
v = await garage();
u = await now();
check('whoever takes the car after all has nothing to wait for', v.chosen === 'car' && v.loading === '' && u.screen === 'driving' && u.state === 'driving', { ...v, ...u });
await openGate();
await page.waitForTimeout(300);
v = await garage();
check('and the truck that arrives too late is sent away', v.parked === 'sedan', v);
// the connection is gone: every attempt to download the truck is cut off
const LOST = '**/models/vehicles/{tractor,trailer}.glb';
await page.route(LOST, (route) => route.abort());
await page.evaluate(() => {
  window.pch.garage.cache.clear();
  const { setTimeout } = window;
  window.setTimeout = (run, ms, ...more) => setTimeout(run, ms / 100, ...more); // the game waits longer and longer between its attempts
  window.patience = () => { window.setTimeout = setTimeout; };
});
await press('Escape', 'Shift+Tab', 'ArrowRight', 'Escape');
await page.waitForFunction(() => !document.querySelector('.vehicles .coming'));
v = await garage();
const apology = await page.locator('.toast').textContent();
check('a vehicle that cannot be loaded leaves the car, the menu and a message',
  v.chosen === 'car' && v.keys.includes('Stability control') && (await now()).screen === 'paused' && apology === 'The truck could not be loaded. Check your internet connection.', { ...v, apology });
await page.evaluate(() => window.patience());
await page.unroute(LOST);
await orders();

await page.locator('.place', { hasText: 'Bixby Creek Bridge' }).click();
await press('Enter');
told = await orders();
check('Enter drives from there', JSON.stringify(told) === '[["start",{"landmark":"bixby","direction":1}]]', told);
const bixby = await landmark('bixby');
await clear();
await frames(2);
u = await now();
check('the car stands before Bixby and driving is on', !u.blocking && u.state === 'driving' && Math.abs(u.s - bixby.start) < 4, u);
check('the view has the keyboard', u.focus.startsWith('CANVAS'), u.focus);
await picture('driving');

// ---------------------------------------------------------------- instruments
const LAMPS = {
  parkingBrake: 'Parking brake on', abs: 'Anti-lock brakes working', stability: 'Stability or traction control working',
  stabilityOff: 'Stability control off', antiLockOff: 'Anti-lock and traction control off', lowAir: 'Air for the brakes is low', hotBrakes: 'Brakes are hot and hold less',
};
/** What can be lit at once in the car, and in the truck. */
const LIT = { car: ['parkingBrake', 'abs', 'stability', 'stabilityOff'], truck: ['parkingBrake', 'abs', 'stability', 'antiLockOff', 'lowAir', 'hotBrakes'] };
/** The dashboard of a truck that rolls along with nothing amiss. */
const ROLLING = { air: { front: 121, rear: 112, applied: 0 }, lowAir: 60, mostAir: 150, drum: 203, fades: 500, half: 800, engineBrake: 0, engineBrakeSteps: 3, retarding: false, trailer: 'on' };
/** Readings for the display. `lit` names the lamps, `truck` holds what only a truck has. */
const readings = (selector, gear, rpm, lit = [], truck) => ({
  selector, gear, rpm, redline: 6500, maxRpm: 7000, lamps: Object.fromEntries(Object.keys(LAMPS).map((name) => [name, lit.includes(name)])), truck,
});
/** Lets the display follow made-up readings for a while and tells what it then shows. Boxes are [left, top, right, bottom]. */
const gauges = (mph, selector, gear, rpm, { lit, seconds = 1, truck } = {}) => page.evaluate(([mph, dash, seconds]) => {
  for (let k = 0; k < seconds * 60; k++) window.pch.ui.gauges(1 / 60, mph, dash);
  const display = document.querySelector('.display');
  const box = (node) => { const r = node.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map((v) => Math.round(v * 10) / 10); };
  const at = (q) => display.querySelector(`.dials ${q}`);
  const size = (q) => parseFloat(getComputedStyle(at(q)).fontSize);
  const stretch = (node) => new DOMMatrix(getComputedStyle(node).transform).a;
  const truck = display.querySelector('.truck');
  return {
    speed: at('.mph').textContent, selector: at('.selector').textContent, gear: at('.number').textContent,
    gearIsLarger: size('.number') > size('.selector'), shift: getComputedStyle(at('.gear')).backgroundColor !== 'rgba(0, 0, 0, 0)',
    revs: stretch(at('.revs span i')), redRevs: stretch(at('.revs .red i')),
    plate: box(display.querySelector('.dials')), limit: box(display.querySelector('.limit')), unit: box(at('.unit')), number: box(at('.gear')),
    figures: Math.round(at('.number').getBoundingClientRect().right - at('.selector').getBoundingClientRect().left),
    lamps: [...display.querySelectorAll('.lamps li:not(:empty)')].map((li) => ({
      says: li.querySelector('.visually-hidden').textContent, title: li.firstChild.title, box: box(li), blinks: getComputedStyle(li.querySelector('svg')).animationName !== 'none',
    })),
    truck: !truck.checkVisibility() ? null : {
      plate: box(truck),
      ...Object.fromEntries([...truck.children].map((row) => {
        const reading = row.querySelector('b');
        const look = { says: reading.textContent, colour: getComputedStyle(reading).color, name: box(row.firstChild), reading: box(reading) };
        if (reading.scrollWidth > reading.clientWidth) look.cutOff = true;
        const bars = [...row.querySelectorAll('.bar')];
        if (bars.length) Object.assign(look, { full: bars.map((bar) => Math.round(stretch(bar.firstChild) * 1000) / 1000), colour: getComputedStyle(bars[0].firstChild).backgroundColor });
        return [row.className, { ...look, steps: row.querySelectorAll('.on').length }];
      })),
    },
  };
}, [mph, readings(selector, gear, rpm, lit, truck), seconds]);

await page.keyboard.down('KeyW');
let g = await page.evaluate(async () => {
  const g = window.pch;
  g.renderer.render = () => {}; // drawing is slow without a graphics card, and not needed here
  const seen = new Set();
  for (let k = 0; k < 150; k++) { g.frame(1 / 60); seen.add(document.querySelector('.revs i').style.transform); }
  delete g.renderer.render;
  const { speed, dash } = g.vehicle;
  const shown = document.querySelector('.dials').textContent;
  return { seen: seen.size, mph: speed * 2.23694, shown, expected: `mph${dash.selector}${dash.gear || ''}` };
});
await page.keyboard.up('KeyW');
check('the rev counter follows the engine more often than ten times a second', g.seen > 35, g);
check('speed, selector and gear are those of the car', g.mph > 5 && Math.abs(parseInt(g.shown, 10) - g.mph) <= 0.61 && g.shown.endsWith(g.expected), g);

const looks = [];
for (const [mph, selector, gear] of [[0, 'P', 0], [4, 'R', 0], [0, 'N', 0], [9, 'D', 1], [10, 'D', 2], [99, 'M', 7], [100, 'M', 8], [111, 'M', 1], [62, 'D', 10], [62, 'M', 10]]) {
  looks.push(await gauges(mph, selector, gear, 2000));
}
check('nothing on the plate jumps when figures and letters change', new Set(looks.map((l) => String([l.plate, l.limit, l.unit, l.number]))).size === 1, looks);
const gears = looks.map((l) => `${l.selector}${l.gear}`).join();
check('the gear is small beside a large D and large beside a small M', gears === 'P,R,N,D1,D2,M7,M8,M1,D10,M10' && !looks[3].gearIsLarger && looks[5].gearIsLarger, looks);
check('there is room for the tenth gear of a truck', looks.slice(-2).every((l) => l.gear === '10' && l.figures < l.number[2] - l.number[0]), looks.slice(-2));
g = await gauges(50, 'D', 4, 6750);
check('the rev counter runs into the red zone', g.revs === 1 && Math.abs(g.redRevs - 0.5) < 0.02 && !g.shift, g);
g = await gauges(50, 'M', 4, 3250);
check('half way to the red line it is half full', Math.abs(g.revs - 0.5) < 0.01 && g.redRevs === 0 && !g.shift, g);
const lights = [];
for (const rpm of [5700, 5900, 5700, 5500, 5700]) lights.push((await gauges(50, 'M', 4, rpm)).shift);
check('shifting by hand, the gear lights up near the red line without flickering', lights.join() === 'false,true,true,false,false', lights);

const lamps = async (...lit) => (await gauges(50, 'D', 5, 2000, { lit })).lamps;
check('no lamp is lit without a reason', (await lamps()).length === 0);
for (const [name, says] of Object.entries(LAMPS)) {
  const list = await lamps(name);
  check(`${name} has a lamp that says so${name === 'stability' ? ' and blinks' : ''}`, list.length === 1 && list[0].says === says && list[0].title === says && list[0].blinks === (name === 'stability'), list);
}
await lamps();
g = await gauges(50, 'D', 5, 2000, { lit: LIT.truck });
check('all six lamps of the truck fit beside the plates', g.lamps.length === 6 && g.lamps.every(({ box }) => box[0] > g.limit[2] && box[1] >= g.limit[1] - 0.2 && box[3] <= g.limit[3] + 0.2), g);
await picture('lamps');
const places = (list) => Object.fromEntries(list.map((l) => [l.says, String(l.box)]));
const all = places(g.lamps);
const fewer = places(await lamps('stability', 'antiLockOff', 'hotBrakes'));
check('a lamp that goes out does not move the others', Object.keys(fewer).length === 3 && Object.entries(fewer).every(([k, box]) => all[k] === box), { all, fewer });
await lamps();
g = await gauges(50, 'D', 5, 2000, { lit: ['parkingBrake', 'abs'], seconds: 1 / 60 });
const flash = [g.lamps.length];
for (const seconds of [0.5, 0.5]) flash.push((await gauges(50, 'D', 5, 2000, { seconds })).lamps.map((l) => l.says).join());
check('ABS that works for one frame can be seen, the parking brake goes out at once', flash.join('/') === '2/Anti-lock brakes working/', flash);

// ---------------------------------------------------------------- the truck's gauges
const WHITE = 'rgb(252, 253, 251)';
const YELLOW = 'rgb(252, 204, 45)';
const RED = 'rgb(255, 95, 76)';
const GREEN = 'rgb(111, 224, 172)';
const near = (list, ...wanted) => list.length === wanted.length && list.every((v, i) => Math.abs(v - wanted[i]) < 0.002);
/** What the gauges show with these readings instead of the usual ones, after so many seconds. */
const truck = async (other = {}, seconds = 1) => (await gauges(50, 'D', 5, 1500, { seconds, truck: { ...ROLLING, ...other } })).truck;
check('a car has none of them', (await gauges(50, 'D', 5, 1500)).truck === null);
let t = await truck();
check('both air tanks have a bar, and the figure is that of the emptier one', near(t.air.full, 121 / 150, 112 / 150) && t.air.says === '112' && t.air.colour === WHITE, t.air);
check('at rest the brakes get no air and are cool', near(t.braking.full, 0) && t.braking.says === '0' && t.heat.says === '200' && t.heat.colour === WHITE, t);
check('the engine brake is off and the trailer on', t.engine.says === 'Off' && t.engine.steps === 0 && t.coupling.says === 'On', t);
await picture('gauges');
/** The help page that can be seen: its tab and its headings. */
const helpPage = () => page.evaluate(() => {
  const open = [...document.querySelectorAll('.page')].filter((n) => n.checkVisibility({ visibilityProperty: true }));
  return { pages: open.length, tab: document.querySelector('.tabs [aria-selected=true]').textContent, parts: [...open[0].querySelectorAll('h3')].map((n) => n.textContent).join() };
});
await press('KeyH');
check('the first H in the truck opens the page about the truck', (await now()).panel === 'help' && (await helpPage()).tab === 'Truck', await helpPage());
await page.getByRole('tab', { name: 'Controls' }).click();
await press('Escape', 'KeyH');
check('the next one opens the page that was open last', (await helpPage()).tab === 'Controls', await helpPage());
await press('Escape');
t = await truck({ air: { front: 119, rear: 110, applied: 24.4 }, drum: 560 });
check('the pedal fills its bar on the same scale as the tanks', near(t.braking.full, 24.4 / 150) && t.braking.says === '24', t.braking);
check('brakes that hold less turn yellow', t.heat.says === '560' && t.heat.colour === YELLOW && t.heat.full[0] > 0.5 && t.heat.full[0] < 0.65, t.heat);
t = await truck({ air: { front: 52, rear: 71, applied: 0 }, drum: 1190, trailer: 'busy' });
check('brakes that have lost half turn red', t.heat.says === '1190' && t.heat.colour === RED && t.heat.full[0] === 1 && !t.heat.cutOff, t.heat);
check('low air turns red', t.air.says === '52' && t.air.colour === RED, t.air);
check('while the legs move the driver is told to wait', t.coupling.says === 'Wait' && t.coupling.colour === YELLOW, t.coupling);
await picture('gauges-trouble');
const engine = [];
for (const [engineBrake, retarding, seconds] of [[2, false, 1], [2, true, 0.1], [2, false, 0.6], [2, false, 0.6], [0, true, 0.1], [0, false, 1]]) {
  const { says, steps, colour, cutOff } = (await truck({ engineBrake, retarding }, seconds)).engine;
  engine.push(`${says} ${steps}${colour === GREEN ? ' green' : ''}${cutOff ? ' cut off' : ''}`);
}
check('the engine brake shows its step, turns green while it holds, and does not blink at a change of gear',
  engine.join() === 'On 2,Holding 2 green,Holding 2 green,On 2,Holding 1 green,Off 0', engine);
t = await truck({ trailer: 'off' });
check('without the trailer it says so', t.coupling.says === 'Off', t.coupling);

const shapes = [];
const wild = { air: { front: 9, rear: 8, applied: 7 }, drum: 1230, engineBrake: 3, retarding: true, trailer: 'off' };
for (const other of [{}, wild, { air: { front: 131, rear: 128, applied: 108 }, drum: 90, trailer: 'busy' }]) {
  const { plate, limit, truck: t } = await gauges(50, 'D', 5, 1500, { truck: { ...ROLLING, ...other } });
  shapes.push(String([plate, limit, t.plate, ...['air', 'braking', 'heat', 'engine', 'coupling'].flatMap((name) => [t[name].name, t[name].reading])]));
}
check('nothing on their plate jumps when the readings change', new Set(shapes).size === 1, shapes);
const touched = await page.evaluate((dash) => {
  const watcher = new MutationObserver(() => {});
  const { ui } = window.pch;
  for (let k = 0; k < 60; k++) ui.gauges(1 / 60, 50, dash);
  watcher.observe(document.querySelector('.display'), { subtree: true, childList: true, characterData: true, attributes: true });
  for (let k = 0; k < 600; k++) { // air and heat tremble a little, as they always do
    const { air, drum } = dash.truck;
    ui.gauges(1 / 60, 50, { ...dash, truck: { ...dash.truck, drum: drum + 0.4 * Math.sin(k), air: { ...air, front: air.front + 0.05 * Math.cos(k) } } });
  }
  return watcher.takeRecords().length;
}, readings('D', 5, 1500, [], ROLLING));
check('readings that tremble leave the page alone', touched === 0, touched);

/** The colours of the speed and of the speed limit sign. */
const fast = (tooFast) => page.evaluate((tooFast) => {
  const { ui } = window.pch;
  ui.hud({ ...ui.last, tooFast });
  const [speed, limit] = ['.dials .mph', '.limit'].map((q) => document.querySelector(q));
  for (const node of [speed, limit]) for (const change of node.getAnimations()) change.finish();
  return [getComputedStyle(speed).color, getComputedStyle(limit).backgroundColor];
}, tooFast);
const paint = [await fast(false), await fast(true), await fast(false)];
check('faster than allowed, the speed and the sign with the limit turn yellow together',
  paint[1].every((c) => c === YELLOW) && paint[0].every((c) => c !== YELLOW) && String(paint[2]) === String(paint[0]), paint);

for (const [width, height, text = 16] of [...WINDOWS, [1080, 720], [760, 560], [681, 600], [400, 800], [320, 568], ...LARGE, [640, 360]]) {
  await page.setViewportSize({ width, height });
  await textSize(text);
  await frames(1); // the picture follows the window
  for (const [vehicle, own] of [['car', undefined], ['truck', { ...ROLLING, engineBrake: 3, retarding: true, drum: 1230 }]]) {
    await gauges(104, 'M', 8, 6700, { lit: LIT[vehicle], truck: own });
    const said = await page.evaluate(() => {
      const { ui } = window.pch;
      ui.hud({ ...ui.last, autodrive: true, place: 'Near Garrapata State Park', hint: 'Kingpin 28 in back, 11 in to the right. Slower!' });
      ui.toast('Manual shifting: {shiftUp} up, {shiftDown} down');
      for (const change of document.querySelector('.toast').getAnimations()) change.finish();
      return document.querySelector('.hint').textContent;
    });
    const signs = ['.next', '.tools', '.hint', '.auto', '.truck', '.dials', '.limit', '.lamps li', '.paddle', '.spot'];
    const full = await crowded('.toast', ...signs.map((q) => `.display ${q}`));
    const cut = await cutOff('.display');
    check(`${vehicle}: everything has its own place in a window of ${width} by ${height}${largeText(text)}`, said.length > 20 && full.length === 0 && cut.length === 0, { full, cut });
    await picture(`${vehicle}-${width}-${text}`);
  }
}
await textSize(16);
await page.setViewportSize({ width: 1280, height: 720 });
await frames(1);

const cdp = await page.context().newCDPSession(page);
await cdp.send('Performance.enable');
/** How often the browser works out a layout while 60 frames are shown: the engine revs up, and `faster` lets the speed rise too. */
const layouts = async (faster, truck) => {
  const count = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'LayoutCount').value;
  await gauges(50, 'D', 5, 1000, { truck });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const before = await count();
  await page.evaluate(async ([faster, dash]) => {
    const { truck } = dash;
    for (let k = 0; k < 60; k++) { // the bars of the truck move by less than would change a figure
      const own = truck && { truck: { ...truck, drum: truck.drum + k / 40, air: { ...truck.air, front: truck.air.front - k / 5 } } };
      window.pch.ui.gauges(1 / 60, 50 + k * faster, { ...dash, rpm: 1000 + 90 * k, ...own });
      await new Promise(requestAnimationFrame);
    }
  }, [faster, readings('D', 5, 1000, [], truck)]);
  return (await count()) - before;
};
const work = { still: await layouts(0), truck: await layouts(0, { ...ROLLING, air: { front: 130, rear: 110, applied: 0 } }), rising: await layouts(1) };
check('moving bars give the browser no layout work', work.still <= 1 && work.truck <= 1 && work.rising > 40, work);

// ---------------------------------------------------------------- the line that says what to do
/** Passes hints from the vehicle to the display, as fast as they come, and tells what the box did. */
const hinted = (...hints) => page.evaluate((hints) => {
  const g = window.pch;
  const line = document.querySelector('.hint');
  const boxes = [];
  for (const hint of hints) {
    Object.defineProperty(g.vehicle, 'hint', { configurable: true, get: () => hint });
    for (let k = 0; k < 3; k++) { g.hudAt = 0; g.report(0.1); }
    const { left, width, height } = line.getBoundingClientRect();
    boxes.push({ says: line.textContent, shown: line.checkVisibility(), box: [left, width, height].map(Math.round).join(), width, centred: getComputedStyle(line).textAlign === 'center' });
  }
  delete g.vehicle.hint;
  return boxes;
}, hints);
const backing = (from, to) => Array.from({ length: from - to + 1 }, (_, k) => `Kingpin ${from - k} ft back, ${(k * 7) % 12} in to the left`);
let h = await hinted(...backing(31, 4));
const [first, last] = [h[0].says, h.at(-1).says];
check('the hint of the vehicle counts down', h.every(({ shown }) => shown) && first === 'Kingpin 31 ft back, 0 in to the left' && last === 'Kingpin 4 ft back, 9 in to the left', h);
check('and its box stays where it is', new Set(h.map(({ box }) => box)).size === 1, h);
await picture('hint');
h = await hinted('Kingpin 9 ft back, 7 in to the left', 'Kingpin 8 ft back, 7 in to the left. Slower!', 'Kingpin 7 ft back, straight behind you', 'Turn around', null);
check('for more words it grows once', h[1].width > h[0].width && h[2].box === h[1].box, h);
check('another hint gets a box of its own, and none hides it', h[3].width < h[2].width && h[3].centred && !h[4].shown, h);
const readable = await page.evaluate(() => {
  const { ui } = window.pch;
  const seen = [];
  for (let k = 0; k < 30; k++) { ui.hud({ ...ui.last, hint: `Kingpin ${60 - k} ft back` }); seen.push(document.querySelector('.hint').textContent); }
  ui.hud({ ...ui.last, hint: null });
  return new Set(seen).size;
});
check('its figures change about three times a second and not ten', readable >= 9 && readable <= 11, readable);

await press('KeyF');
await frames(2);
check('the instruments are away while the camera flies', await page.locator('.display .dials').isHidden() && await page.locator('.limit').isHidden());
await press('KeyF');
await clear();
await frames(2);
check('and back with the car', await page.locator('.display .dials').isVisible());

// ---------------------------------------------------------------- pause
await page.keyboard.down('KeyW');
await frames(1);
check('W gives throttle', await page.evaluate(() => window.pch.input.drive.throttle === 1));
await press('Escape');
await frames(1);
u = await now();
check('Escape pauses and offers Resume', u.screen === 'paused' && u.focus.startsWith('BUTTON Resume'), u);
await page.mouse.click(700, 300);
u = await now();
check('a click into the picture beside the menu leaves the keyboard with the menu', u.screen === 'paused' && u.focus.startsWith('BUTTON Resume'), u);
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
const help = [await helpPage()];
for (const [width, height, text = 16] of [...WINDOWS, [320, 568], ...LARGE]) {
  await page.setViewportSize({ width, height });
  await textSize(text);
  const seen = [];
  for (let k = 0; k < 3; k++) {
    await picture(`help-${k}-${width}-${text}`);
    const { sideways, down } = await page.evaluate(() => {
      const sheet = document.querySelector('.pages');
      return { sideways: sheet.scrollWidth - sheet.clientWidth, down: sheet.scrollHeight - sheet.clientHeight };
    });
    seen.push({ sideways, down, outside: await crowded('.help'), cutOff: await cutOff('.help') });
    await press('ArrowRight');
  }
  if (width === 1280 && text === 16) help.push(await helpPage());
  await press('ArrowLeft', 'ArrowLeft', 'ArrowLeft');
  const narrow = width <= 680 || text > 16;
  const fits = seen.every((q) => q.sideways === 0 && (narrow || q.down === 0) && q.outside.length === 0 && q.cutOff.length === 0);
  check(`the help pages fit a window of ${width} by ${height}${largeText(text)}${narrow ? ', where they scroll' : ''}`, fits, seen);
}
await textSize(16);
await page.setViewportSize({ width: 1280, height: 720 });
await page.getByRole('tab', { name: 'Dashboard' }).click();
const tab = await page.getByRole('tab', { name: 'Dashboard' }).evaluate((n) => { const { color, backgroundColor } = getComputedStyle(n); return `${color} on ${backgroundColor}`; });
check('the name of the chosen page can be read while the mouse is on it', tab === 'rgb(252, 253, 251) on rgb(20, 25, 27)', tab);
help.splice(1, 0, await helpPage());
check('it has three pages, for arrow keys and for the mouse', help.map((p) => `${p.pages} ${p.tab}`).join() === '1 Controls,1 Dashboard,1 Truck', help);
check('they explain the gauges, also those in the cabin, bends, going downhill, coupling and backing up',
  /In the driver's seat.*Truck gauges/.test(help[1].parts) && help[2].parts === 'Taking bends,Going downhill,Uncoupling the trailer,Backing up,Coupling the trailer', help);
await press('Escape', 'KeyH');
check('the page that was open is still open the next time', (await helpPage()).tab === 'Dashboard' && (await now()).focus.startsWith('BUTTON Close'), await helpPage());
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

// apart from what the graphics driver of this test says, and the downloads that it has cut off itself
const expected = /ReadPixels|GL Driver|vehicles\/(tractor|trailer)\.glb|ERR_FAILED/;
const errors = [...new Set(problems)].filter((p) => !expected.test(p));
check('no errors or warnings in the console', errors.length === 0, errors.slice(0, 10).join('\n'));
console.log(failed ? `${failed} failed` : 'all passed');
await browser.close();
server.stop();
process.exit(failed ? 1 : 0);
