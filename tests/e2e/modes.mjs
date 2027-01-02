// Free Drive, Delivery and Driving School, as somebody meets them: chosen on the start screen, driven, scored, repeated, left. The trails are in offroad.mjs. That real vehicles can do every delivery and every lesson is
// shown by tests/unit/deliveries.test.ts and lessons.test.ts; here the vehicle is put into its bay, so that the end comes soon.
//   node tests/e2e/modes.mjs [folder for the pictures]
import { mkdirSync } from 'node:fs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';

const out = process.argv[2] ?? 'tests/output/modes';
mkdirSync(out, { recursive: true });
const server = await serve();
const { browser, page, problems } = await open(server.url, { ui: true, query: 'manual&quality=low&traffic=light&weather=rain&time=16' });
const shot = async (name) => {
  await page.waitForTimeout(900); // the menus and the picture behind them fade
  await page.screenshot({ path: `${out}/${name}.png` });
};

/** Lets the game go on without drawing, which is slow here. */
const go = (seconds) => page.evaluate((seconds) => {
  const g = window.pch;
  g.renderer.render = () => {};
  for (let k = 0; k < seconds * 60; k++) g.frame(1 / 60);
  delete g.renderer.render;
}, seconds);
const draw = () => page.evaluate(() => { for (let k = 0; k < 3; k++) window.pch.frame(1 / 60); });
const pick = (mode) => page.locator('.modes label', { hasText: mode }).click();
const task = (title) => page.locator('.task:visible', { hasText: title }).click();
const text = (q) => page.evaluate((q) => { const n = document.querySelector(q); return n?.checkVisibility() ? (n.closest('.sign') ? n.innerText : n.textContent) : null; }, q);
/** Presses the button that sets off, and waits until the vehicle is there and stands. */
const setOff = async (button = '.start .go .button') => {
  await page.locator(button).first().click();
  return arrival();
};
/** The land has been loaded, and the vehicle stands on it. */
const arrival = async () => {
  for (let k = 0; k < 600; k++) {
    await go(0.1);
    if (await page.evaluate(() => window.pch.state === 'driving' && !window.pch.ui.blocking)) return go(1.5);
    await page.waitForTimeout(100);
  }
  throw new Error('It never set off');
};
const now = () => page.evaluate(() => {
  const g = window.pch, { session } = g.modes, w = g.where();
  return {
    state: g.state, vehicle: g.there, mode: session?.mode ?? null, id: session?.id ?? null, over: session?.over ?? null, live: session?.live ?? null, s: w.s, d: w.d, direction: w.direction,
    clock: g.conditions.clock, weather: g.conditions.weather, pace: g.conditions.pace, traffic: g.trafficLevel, autodrive: g.autodrive, cones: session?.cones.length ?? 0, mph: g.vehicle.speed * 2.23694,
  };
});
/** Puts the vehicle into the bay of the job, or of the step of a lesson, and lets it stand there. */
const intoBay = async (step) => {
  await page.evaluate((step) => {
    const g = window.pch, { session, jobs, lessons } = g.modes;
    const bay = session.mode === 'delivery' ? jobs.find(({ id }) => id === session.id).bay : lessons.find(({ id }) => id === session.id).steps[step].bay;
    const { tail, handling: { nose } } = g.vehicle; // with the trailer
    const way = session.start.direction;
    g.goTo(bay.s - (way * (nose - tail)) / 2, way, false, bay.d);
  }, step);
  await arrival();
};

// ---- the start screen ----
check('it begins with Free Drive', (await text('.journey .vehicles')) !== null && (await text('.start .go .button'))?.startsWith('Drive'));
await pick('Delivery');
check('Delivery lists five jobs', (await page.locator('.jobs .task:visible').count()) === 5);
check('time, weather and traffic can be chosen for it', (await text('.conditions')) !== null);
check('nothing for Free Drive is in the way', (await text('.journey .vehicles')) === null && (await text('.places')) === null);
await shot('choose-delivery');
await pick('School');
check('Driving School lists five lessons', (await page.locator('.lessons .task:visible').count()) === 5);
for (const [title, word] of [['Lane control', 'With the car'], ['Mountain curves', 'With the car'], ['Downhill braking', 'With the full truck'], ['Backing a trailer', 'With the empty truck'], ['Parking', 'With the car']]) {
  await task(title);
  const brief = await text('.brief');
  check(`${title}: says what to do`, !!brief && brief.includes(title) && brief.includes(word) && !/[{}]/.test(brief), brief);
}
await shot('choose-lesson');

// ---- a delivery ----
await pick('Delivery');
await task('Empty pallets');
check('the button says what it does', (await text('.start .go .button')) === 'Start the delivery', await text('.start .go .button'));
await setOff();
let is = await now();
check('the delivery goes on, with its truck', is.state === 'driving' && is.id === 'pallets' && is.vehicle === 'truck-empty', is);
check('it stands where the job begins', Math.abs(is.s - 6762) < 25 && is.d > 0.5 && is.d < 3.5, is);
check('in the weather, at the time, and with the traffic of the player', is.weather === 'rain' && Math.abs(is.clock - 16) < 0.2 && is.traffic === 'light', is);
await draw();
const sign = await text('.sign.next');
check('the sign shows where to, how far, the time and the points', /Bixby Creek Bridge/.test(sign) && /\d\.\d mi/.test(sign) && /\d+:\d\d/.test(sign) && /100\s*points/.test(sign), sign);
check('there are cones around the bay', is.cones > 5, is.cones);
await shot('delivery');
await page.keyboard.press('KeyM');
await page.waitForTimeout(300);
check('the map marks where the load goes', await page.evaluate(() => { const goal = document.querySelector('.map-goal'); return goal.checkVisibility() && parseFloat(goal.style.translate) > 0; }));
await shot('map');
await page.keyboard.press('KeyM');
await page.keyboard.press('KeyP');
await go(0.2);
check('auto-drive does not do the job', !(await now()).autodrive && /you do the driving/.test(await page.evaluate(() => document.querySelector('.toast').textContent)));
const left = is.live.left;
await page.keyboard.down('KeyW'); await go(9); await page.keyboard.up('KeyW');
is = await now();
check('the player drives, and the time runs', is.mph > 8 && left - is.live.left > 7.5 && left - is.live.left < 11, { left, is });
await page.keyboard.press('Escape');
await go(0.1);
const paused = (await now()).live.left;
await go(3);
check('in the menu the time stands still', Math.abs((await now()).live.left - paused) < 0.01);
check('and the menu offers to go on', (await text('.journey'))?.includes('Resume'));
await pick('Off-Road');
await go(1);
is = await now();
const offers = () => text('.start .button.primary');
check('a look at the trails and their 4x4 leaves the truck and its load where they are, and the menu says so', is.vehicle === 'truck-empty' && is.id === 'pallets' && /^Resume in the truck/.test(await offers()), { is, offers: await offers() });
await pick('Delivery');
check('and back at the deliveries all is as before', /^Resume$/.test((await offers()).trim()) && await page.evaluate(() => document.querySelector('input[name=vehicle]:checked').value) === 'truck-empty', await offers());
await pick('Off-Road');
await page.keyboard.press('Escape');
await go(0.2);
await page.keyboard.press('Escape');
await go(0.2);
const menu = await page.evaluate(() => Object.fromEntries(['mode', 'vehicle'].map((name) => [name, document.querySelector(`.start input[name=${name}]:checked`).value])));
check('whoever drives on after a look at the trails finds his delivery and his truck when the menu opens again', menu.mode === 'delivery' && menu.vehicle === 'truck-empty' && /^Resume$/.test((await offers()).trim()), { menu, offers: await offers() });
await page.keyboard.press('Escape');
await go(0.2);
await page.keyboard.press('KeyR');
await go(2);
is = await now();
check('being put back on the road costs points', is.live.score <= 90 && is.id === 'pallets', is.live);
await intoBay();
await draw();
await shot('bay');
await go(4);
is = await now();
check('standing in the bay ends the delivery', !!is.over && is.over.passed, is);
const result = await text('.result');
check('the result shows', !!result && /Delivered/.test(result) && /of 100 points/.test(result) && /Speeding/.test(result) && /Braking/.test(result) && /Damage/.test(result) && /Time/.test(result), result);
await shot('result');
check('the points on it are those of the drive', (await text('.points b')) === String(is.over.score), await text('.points b'));
check('Escape or a click leads on: the first button is the next job', /^Next: /.test(await text('.ways .button')), await text('.ways'));

// ---- and the next one, which needs another truck ----
await setOff('.ways .button');
is = await now();
check('the next job begins, with the full truck', is.id === 'drinks' && is.vehicle === 'truck-full' && is.live.score === 100, is);
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
check('the menu shows the stars of the first one', (await page.locator('.jobs .task').first().locator('.earned').count()) > 0, await page.locator('.jobs .task').first().textContent());
await shot('paused');

// ---- a lesson ----
await pick('School');
await task('Backing');
await setOff('.start .go .button >> text=Start the lesson');
is = await now();
check('the lesson goes on with the empty truck beside the road', is.id === 'backing' && is.vehicle === 'truck-empty' && Math.abs(is.d - 6.6) < 0.6, is);
check('in clear weather, at half past ten, on an empty road', is.weather === 'clear' && Math.abs(is.clock - 10.5) < 0.01 && is.traffic === 'none' && is.pace === 0, is);
await draw();
await shot('lesson');
await page.keyboard.press('KeyC'); await page.keyboard.press('KeyC');
await go(1);
await draw();
await shot('lesson-2');
check('the hint says what to do', /Back up into the bay/.test(await page.evaluate(() => document.querySelector('#ui').textContent)));
await page.evaluate(() => window.pch.setQuality('medium'));
await arrival();
is = await now();
check('another picture quality in the middle of it leaves the truck and the cones where they are', is.id === 'backing' && Math.abs(is.d - 6.6) < 0.6 && is.live.score === 100
  && (await page.evaluate(() => window.pch.world.cones.mine.length)) === is.cones, is);
await page.evaluate(() => window.pch.setQuality('low'));
await arrival();
await intoBay(0);
await go(4);
is = await now();
check('the truck in the bay passes the lesson', !!is.over?.passed && /Passed/.test(await text('.result')), is);
await page.locator('.ways .button', { hasText: 'Drive on' }).click();
await go(0.5);
is = await now();
check('afterward the weather, the time and the traffic are as before', is.mode === null && is.weather === 'rain' && is.clock > 15.9 && is.clock < 16.6 && is.traffic === 'light', is);
check('and the player drives on', is.state === 'driving' && (await text('.result')) === null);

// ---- a cone ----
await page.keyboard.press('Escape');
await task('Parking');
await setOff('.start .go .button >> text=Start the lesson');
const cone = await page.evaluate(() => {
  const g = window.pch;
  const { x, z } = g.modes.session.cones[0];
  const { s, d } = g.section.road.nearest(x, z);
  g.goTo(s + 9, -1, false, d);
  return { s, d };
});
await arrival();
await page.keyboard.down('KeyW'); await go(1.6); await page.keyboard.up('KeyW');
await draw();
await shot('cone');
await page.keyboard.down('Space'); await go(3); await page.keyboard.up('Space');
is = await now();
check('a cone falls over and costs points', is.id === 'parking' && is.live.score <= 92 && is.live.score >= 60, { cone, is });

// ---- a lesson that is left ----
await page.keyboard.press('Escape');
await task('Lane control');
await setOff('.start .go .button >> text=Start the lesson');
is = await now();
check('the lesson with the car', is.id === 'lanes' && is.vehicle === 'car', is);
await page.keyboard.down('KeyW'); await go(6); await page.keyboard.up('KeyW');
await page.keyboard.press('Escape');
await pick('Free');
await setOff('.start .go .button >> text=Drive');
is = await now();
check('Free Drive ends it', is.mode === null && is.weather === 'rain' && is.traffic === 'light', is);
await draw();
check('and the sign shows the next landmark again', !/points/.test(await text('.sign.next')), await text('.sign.next'));
await page.keyboard.press('KeyP');
await go(0.3);
check('auto-drive works again', (await now()).autodrive);

// ---- another day ----
await page.keyboard.press('Escape');
await pick('Delivery');
await page.reload();
await page.waitForFunction(() => document.body.dataset.state === 'loaded');
check('the browser remembers the mode and the best result', (await page.locator('.modes input:checked').getAttribute('value')) === 'delivery' && (await page.locator('.jobs .task').first().locator('.earned').count()) > 0);
checkConsole(problems);
await browser.close();
finish(server);
