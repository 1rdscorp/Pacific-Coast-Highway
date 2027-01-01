// The trails as somebody meets them: chosen in the mode Off-Road and driven against the clock, with the keys of a player; the result, the best time and the trail after it; a run that starts by itself in Free Drive;
// how one gets back on the trail; what auto-drive says; and what the browser still remembers from an older version. That real drivers get through the hard places is shown by tests/unit/trailsDriven.test.ts.
//   node tests/e2e/offroad.mjs [folder for the pictures] [low|medium|high]
import { mkdirSync } from 'node:fs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';

const out = process.argv[2] ?? 'tests/output/offroad';
const quality = process.argv[3] ?? 'low';
mkdirSync(out, { recursive: true });
const server = await serve();
const { browser, page, problems } = await open(server.url, {
  ui: true, query: `manual&quality=${quality}&traffic=none&weather=clear&time=11`,
  // what version 1.3.1 has left behind: a vehicle, a mode, scores, and a key that is now one of the 4x4s as well
  before: (p) => p.addInitScript(() => {
    if (localStorage.getItem('pch.test')) return; // only at the first visit
    for (const [what, value] of Object.entries({
      test: '1', vehicle: 'supercar', mode: 'delivery', quality: 'low', view: 'chase', records: '{"big-sur/school/lanes":92,"big-sur/delivery/pallets":71}', controls: '{"format":1,"boards":{"keys":{"horn":["KeyV"]}},"dials":{"mouseLook":1.5},"devices":{}}',
    })) localStorage.setItem(`pch.${what}`, value);
  }),
});
const shot = async (name) => {
  await page.waitForTimeout(900); // the menus and the picture behind them fade
  await page.screenshot({ path: `${out}/${name}.png` });
};
const inGame = (body, arg) => page.evaluate(({ body, arg }) => new Function('g', 'arg', `return (async () => { ${body} })()`)(window.pch, arg), { body, arg });
/** So many seconds of the game without painting, which is slow here. */
const go = (seconds) => inGame('await window.inPage.unpainted(async () => { for (let k = 0; k < arg * 60; k++) { g.frame(1 / 60); if (k % 20 === 0) await window.inPage.wait(); } });', seconds);
const draw = () => inGame('for (let k = 0; k < 400; k++) { g.frame(1 / 240); if (k > 3 && !g.renderer.waiting) return; await window.inPage.wait(30); }');
const text = (q) => page.evaluate((q) => { const n = document.querySelector(q); return n?.checkVisibility() ? n.innerText.replace(/\s+/g, ' ').trim() : null; }, q);
const arrive = () => inGame('await window.inPage.arrive();');
const now = () => inGame(`const { session } = g.modes, v = g.vehicle, { here } = g.whereabouts; return {
  state: g.state, there: g.there, mode: session?.mode ?? null, id: session?.id ?? null, joined: !!session?.joined, live: session?.live ?? null, over: session?.over ?? null, road: here.byway?.id ?? 'highway', s: here.s, d: here.d, way: here.way,
  drive: v.dash.offroad?.drive ?? null, psi: v.dash.offroad?.tires.psi ?? 0, upset: v.upset, wheels: v.wheelsDown, mph: v.speed * 2.23694, hint: g.hint ?? '', autodrive: g.autodrive, screen: g.ui.screen, panel: g.ui.panel,
  up: v.object.up.clone().applyQuaternion(v.object.quaternion).y, said: window.told.at(-1) ?? '' };`);
/** Somebody holds the keys and steers along the trail, as well as one can with keys, until he is at \`to\` metres. */
const driveTo = (to, mph) => inGame(`await window.inPage.unpainted(async () => {
  const trail = g.whereabouts.here.byway, { input } = g, real = input.update.bind(input);
  input.update = () => {
    real();
    const { x, z } = g.vehicle.object.position, [mx, mz] = [g.origin.toMapX(x), g.origin.toMapZ(z)], at = trail.nearest(mx, mz), ahead = trail.offset(Math.min(trail.length, at.s + 4 + g.vehicle.speed * 0.6), 0);
    const f = g.vehicle.object.getWorldDirection(g.vehicle.object.position.clone()), off = Math.atan2(ahead.x - mx, -(ahead.z - mz)) - Math.atan2(f.x, -f.z), turn = Math.atan2(Math.sin(off), Math.cos(off)), v = g.vehicle.speed * 2.23694;
    Object.assign(input.drive, { steering: 'auto', steer: Math.max(-1, Math.min(1, g.vehicle.handling.steerFor((2 * Math.sin(turn)) / (4 + g.vehicle.speed * 0.6), 0))), throttle: Math.max(0, Math.min(1, 0.15 + (arg.mph - v) * 0.12)), brake: v > arg.mph + 2 ? 0.25 : 0, pedals: 'real' });
  };
  for (let k = 0; k < 60 * 600 && !g.modes.session?.over && g.whereabouts.here.s < arg.to; k++) { g.frame(1 / 60); if (k % 20 === 0) await window.inPage.wait(); }
  input.update = real;
});`, { to, mph });

await inGame('g.conditions.pace = 0; window.told = []; const { toast } = g.ui; g.ui.toast = (text, view) => { window.told.push(text); toast.call(g.ui, text, view); };');

// ---------------------------------------------------------------- what an older version has left behind
await go(0.1);
const kept = await inGame(`const { controls } = g.input; return { vehicle: document.querySelector('input[name=vehicle]:checked').value, mode: document.querySelector('input[name=mode]:checked').value, horn: controls.of('keys').horn, engineBrake: controls.of('keys').engineBrake,
  driveMode: controls.of('keys').driveMode, look: controls.dial('mouseLook'), best: [g.modes.best('school', 'lanes'), g.modes.best('delivery', 'pallets')] };`);
check('vehicle, mode, scores and sliders of an older version are still there', kept.vehicle === 'supercar' && kept.mode === 'delivery' && kept.best.join() === '92,71' && kept.look === 1.5, kept);
check('and so is a key that the player has given to something else: what is new on it has none', kept.horn.join() === 'KeyV' && kept.engineBrake.length === 0 && kept.driveMode.length === 0, kept);
await inGame(`g.input.controls.reset('keys');`);

// ---------------------------------------------------------------- the start screen
await page.locator('.modes label', { hasText: 'Off-Road' }).click();
await page.waitForFunction(() => { window.pch.frame(1 / 60); return window.pch.there === 'suv'; }, null, { polling: 100 });
check('whoever turns to Off-Road with a supercar gets the SUV', await page.evaluate(() => document.querySelector('input[name=vehicle]:checked').value) === 'suv');
const list = await text('.trails');
check('three trails, how long they are and what they are like, and no time yet', /Fog Meadow Trail 1\.5 miles\. Smooth dirt/.test(list) && /Steelhead Crossing Trail 1\.3 miles/.test(list) && /Condor Ladder Trail 0\.8 miles/.test(list) && (list.match(/New/g) ?? []).length === 3, list);
check('with advice that names the keys', /4H is enough: V\. Go through water at a walk/.test(list), list);
await page.locator('.task:visible', { hasText: 'Condor Ladder' }).click();
check('another trail, other advice', /without 4L, V, and lockers, G/.test(await text('.trails .advice')), await text('.trails .advice'));
await draw();
await shot('choose');
await page.locator('.task:visible', { hasText: 'Fog Meadow' }).click();
check('the button says what it does', (await text('.start .go .button')) === 'Start the trail', await text('.start .go .button'));

// ---------------------------------------------------------------- against the clock
await page.locator('.start .go .button').first().click();
await arrive();
await go(0.5);
let q = await now();
check('it stands beside the beginning of the trail on all wheels, in 4H, and the clock waits', q.road === 'fog-meadow' && Math.abs(q.s - 34) < 1 && q.d < -4 && q.wheels === 4 && q.drive === '4H' && q.mode === 'offroad' && !q.joined && q.live.trail.seconds === 0 && q.hint === 'The clock starts at the sign.', q);
await draw();
await shot('trailhead');
await page.keyboard.press('KeyP');
await go(0.1);
q = await now();
check('auto-drive does not do it', !q.autodrive && q.said === 'Against the clock you do the driving', q);
await driveTo(100, 14);
q = await now();
check('past the sign the clock runs', q.live.trail.seconds > 1 && q.s > 99 && await inGame('return window.told.includes("Go!");'), q);
await draw();
let sign = await text('.sign.next');
check('the sign at the top has the trail, the checkpoint, how far it is and the time, and no points', /Fog Meadow Trail/.test(sign) && /Checkpoint 1 of 8/.test(sign) && /\d+ ft/.test(sign) && /0:\d\d/.test(sign) && !/points|Best/.test(sign), sign);
check('the plate shows 4H and both angles', /4H/.test(await text('.display .offroad')) && /\d+°.*\d+°/.test(await text('.display .offroad')), await text('.display .offroad'));
await shot('run');
await page.keyboard.press('KeyM');
await page.waitForTimeout(400);
const flag = await inGame(`const { map } = g.ui.built; const r = (q) => document.querySelector(q).style.translate.split(' ').map(parseFloat); const trail = g.whereabouts.here.byway, p = trail.at(229), { view } = map;
  return { flag: r('.map-goal'), car: r('.map-car'), is: [(p.x - view.x0) * view.scale, (p.z - view.z0) * view.scale] };`);
check('on the map the flag stands at the next checkpoint, and the car on the trail', Math.hypot(flag.flag[0] - flag.is[0], flag.flag[1] - flag.is[1]) < 1 && Math.hypot(flag.car[0] - flag.flag[0], flag.car[1] - flag.flag[1]) < 20, flag);
await shot('map');
await page.keyboard.press('KeyM');
await driveTo(300, 16);
q = await now();
check('the first checkpoint counts, and the time there is told', q.live.trail.at === 1 && await inGame('return window.told.some((t) => /^Old grade: 0:\\d\\d$/.test(t));'), { q, told: await inGame('return window.told.slice(-5);') });

// ---------------------------------------------------------------- back on the trail
const before = q.live.trail.seconds;
await page.keyboard.press('KeyR');
await arrive();
await go(1);
q = await now();
check('R puts it back to where it has stood before, and the clock knows', q.s < 297 && q.s > 275 && q.wheels === 4 && q.up > 0.9 && q.drive === '4H' && q.live.trail.seconds - before > 19.9 && q.live.trail.seconds - before < 24, { before, q });
await inGame('const v = g.vehicle.object.position; const b = g.vehicle.bodies[0].rigid; b.setRotation({ x: 0, y: 0, z: 1, w: 0 }, true); b.setTranslation({ x: v.x, y: v.y + 1.2, z: v.z }, true);');
await go(4);
q = await now();
check('on its roof the game offers that, and the winch only if it reaches something', q.upset && /^Press (the winch|\{winch\} for the winch, or )?\{reset\} to get back on the trail$/.test(q.hint), q);
await page.keyboard.press('KeyR');
await arrive();
await go(1);
q = await now();
check('and then it stands on its wheels again, on the trail', !q.upset && q.wheels === 4 && q.up > 0.9 && Math.abs(q.d) < 2.2 && q.road === 'fog-meadow', q);

// ---------------------------------------------------------------- the rest of it, and the result
// from checkpoint to checkpoint: driving all of it takes long here, and trailsDriven.test.ts does it
for (const gate of await inGame('const t = g.modes.trails[0]; return [...t.checkpoints.map((c) => c.s), t.to].slice(1);')) {
  await inGame('const { byway } = g.whereabouts.here; g.goTo(arg - 9, 1, false, 0, byway); await window.inPage.arrive();', gate);
  await driveTo(gate + 1.5, 12);
}
await go(0.1);
await draw();
q = await now();
check('behind the last sign it is over', !!q.over && q.over.passed && q.panel === 'result', q);
const result = await text('.result');
check('the result has the time, that it is the first, how often he was put back, and the next trail', /Finished/.test(result) && /\d:\d\d minutes/.test(result) && /your first time through/.test(result) && /Back on the trail 2 times \+0:40/.test(result) && /Steepest \d+°/.test(result)
  && /Next: Steelhead Crossing Trail/.test(result) && !/of 100/.test(result), result);
await shot('result');
const stored = () => page.evaluate(() => [localStorage.getItem('pch.trails'), localStorage.getItem('pch.records')]);
let [times, records] = await stored();
check('the best time is kept with the vehicle, and the scores are as they were', /^\{"big-sur\/offroad\/fog-meadow\/suv":\d+(\.\d)?\}$/.test(times) && records === '{"big-sur/school/lanes":92,"big-sur/delivery/pallets":71}', { times, records });
await page.locator('.result .button', { hasText: 'Next:' }).click();
await arrive();
await go(0.5);
q = await now();
check('the next one begins beside its own trail', q.id === 'steelhead-crossing' && q.road === 'steelhead-crossing' && Math.abs(q.s - 40) < 1 && q.wheels === 4 && q.drive === '4H', q);
await draw();
await shot('steelhead');
await page.keyboard.press('Escape');
await go(0.1);
await page.locator('.task:visible', { hasText: 'Fog Meadow' }).click();
check('in the menu the best time stands beside the trail', /Fog Meadow Trail[^]*\d:\d\d Best/.test(await text('.trails')), await text('.trails'));
await page.locator('.vehicles label', { hasText: 'Open 4x4' }).click();
await page.waitForFunction(() => { window.pch.frame(1 / 60); return window.pch.there === 'open4x4'; }, null, { polling: 100 });
check('with the other 4x4 it is another one', (((await text('.trails')) ?? '').match(/New/g) ?? []).length === 3, await text('.trails'));
await draw();
await shot('paused');

// ---------------------------------------------------------------- Free Drive
await page.locator('.modes label', { hasText: 'Free Drive' }).click();
await page.locator('.side-roads label', { hasText: 'Condor Ladder' }).click();
await page.locator('.start .go .button').first().click();
await arrive();
await go(0.3);
q = await now();
check('a trail can be chosen in Free Drive as well. The same clock waits at its sign', q.road === 'condor-ladder' && q.drive === '4H' && q.wheels === 4 && q.joined && q.id === 'condor-ladder' && q.live.trail.seconds === 0, q);
await page.keyboard.press('KeyP');
await go(0.1);
q = await now();
check('auto-drive says that it does not know this one, and the clock goes on waiting', !q.autodrive && q.said === 'Auto-drive does not know this trail. Here you drive.' && q.joined, q);
await inGame('const trail = g.section.byways.find((b) => b.id === "fog-meadow"); g.goTo(75, 1, false, 0, trail); await window.inPage.arrive();');
await page.keyboard.press('KeyV');
await go(1.5);
const was = (await now()).drive;
await page.keyboard.press('KeyP');
await go(6);
q = await now();
check('on the easy one it drives, and shifts from 4L to 4H for that', was === '4L' && q.autodrive && q.mph > 7 && q.drive === '4H' && q.mode === null, { was, q });
await page.keyboard.press('KeyP');
await go(0.1);

// turning in from the highway
await inGame('const trail = g.section.byways.find((b) => b.id === "fog-meadow"); g.goTo(9, 1, false, 0, trail); await window.inPage.arrive();');
await driveTo(75, 10);
q = await now();
check('whoever drives in from the highway has the clock from the first sign on', q.joined && q.id === 'fog-meadow' && q.live.trail.seconds > 0.5 && q.live.trail.seconds < 6, q);
await inGame('const { byway } = g.whereabouts.here; g.goTo(200, -1, false, 0, byway); await window.inPage.arrive();');
await go(0.3);
await inGame('const { byway } = g.whereabouts.here; g.goTo(50, -1, false, 0, byway); await window.inPage.arrive();');
await go(0.5);
q = await now();
check('and whoever drives out again is rid of it without a word', q.mode === null && q.panel === null, q);

// another picture quality, and another vehicle, in the middle of a trail
await inGame('const trail = g.section.byways.find((b) => b.id === "condor-ladder"); g.goTo(300, 1, false, 0.4, trail); await window.inPage.arrive();');
await go(1);
const stood = await now();
await inGame(`g.setQuality('${quality === 'low' ? 'medium' : 'low'}'); await window.inPage.arrive();`);
await go(0.5);
q = await now();
check('with another picture quality it stands where it stood', q.road === 'condor-ladder' && Math.hypot(q.s - stood.s, q.d - stood.d) < 0.3 && q.wheels === stood.wheels, { stood, q });
await inGame(`g.setQuality('${quality}'); await window.inPage.arrive(); await g.setVehicle('suv'); await window.inPage.arrive();`);
await go(0.5);
q = await now();
check('and another vehicle comes to the same place on the trail, in 4H', q.there === 'suv' && q.road === 'condor-ladder' && Math.abs(q.s - stood.s) < 1.5 && q.drive === '4H', q);

// ---------------------------------------------------------------- help, and after a reload
await page.keyboard.press('KeyH');
check('the first H in a 4x4 opens the page about them', await page.evaluate(() => document.querySelector('.help .tabs [aria-selected=true]').textContent) === 'Off-Road');
await page.waitForTimeout(300);
await shot('help');
await page.keyboard.press('KeyH');
[times] = await stored();
await page.reload();
await page.waitForFunction(() => document.body.dataset.state === 'loaded');
await page.evaluate(() => window.pch.frame(1 / 60));
await page.locator('.modes label', { hasText: 'Off-Road' }).click();
await page.locator('.vehicles label', { hasText: 'SUV' }).click();
await page.waitForFunction(() => { window.pch.frame(1 / 60); return window.pch.there === 'suv'; }, null, { polling: 100 });
check('the next day the best time is still there', /Fog Meadow Trail[^]*\d:\d\d Best/.test(await text('.trails')) && (await stored())[0] === times, await text('.trails'));

checkConsole(problems);
await browser.close();
finish(server);
