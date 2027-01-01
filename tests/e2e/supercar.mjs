// The supercar in a real browser: chosen on the start screen, driven with the keys, looked at from all views, faster along the coast than the land is usually loaded for, and into a guardrail.
//   node tests/e2e/supercar.mjs [folder for pictures] [low|medium|high]
import { mkdirSync } from 'node:fs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';

const [pictures, quality = 'low'] = process.argv.slice(2);
if (pictures) mkdirSync(pictures, { recursive: true });
const server = await serve();
const { browser, page, problems } = await open(server.url, { query: `manual&quality=${quality}&vehicle=car&traffic=none&weather=clear&time=11`, ui: true });
const MPH = 0.44704;
/** So far round the car the land has to be there while one drives: as far as the start screen waits for (CLEAR_VIEW in src/ui/Fog.ts). */
const NEAR = { near: 350, mid: 1500 };

const inGame = (body, arg) => page.evaluate(({ body, arg }) => new Function('g', 'arg', `return (async () => { ${body} })()`)(window.pch, arg), { body, arg });
/** So many seconds of the game without painting. */
const run = (seconds) => inGame('await window.inPage.unpainted(async () => { for (let k = 0; k < arg * 60; k++) g.frame(1 / 60); });', seconds);
const picture = async (name) => {
  if (!pictures) return;
  await inGame('g.hudAt = 0; g.frame(1e-4);');
  await page.screenshot({ path: `${pictures}/${name}.png` });
};
const now = () => inGame(`const { vehicle: v } = g; const { x, y, z } = v.object.position; return {
  ...g.where(), name: v.name, engine: v.engineName, mph: v.speed / arg, rpm: v.dash.rpm, gear: v.dash.gear, view: g.cameras.mode, up: v.object.up.clone().applyQuaternion(v.object.quaternion).y, there: Number.isFinite(x + y + z),
  land: g.world.isReady(g.origin.toMapX(x), g.origin.toMapZ(z)), said: document.querySelector('.toast.shown')?.textContent ?? '' };`, MPH);

// ---------------------------------------------------------------- the start screen
await inGame('for (let k = 0; k < 3; k++) g.frame(1 / 60);');
const cards = await page.$$eval('.vehicles label', (all) => all.map((card) => ({ says: card.innerText.replace(/\s+/g, ' ').trim(), wide: card.scrollWidth <= card.clientWidth, top: card.offsetTop })));
check('the start screen offers six vehicles on two lines, the supercar beside the car', cards.length === 6 && cards.map((c) => cards.filter((q) => q.top === c.top).length).join('') === '333333' && cards.every((c) => c.wide) && cards[1].says.startsWith('Supercar'), cards);
await page.locator('.vehicles label', { hasText: 'Supercar' }).click();
await page.waitForFunction(() => { window.pch.frame(1 / 60); return window.pch.there === 'supercar'; }, null, { polling: 100 });
await page.locator('.go .button').first().click();
await inGame('await window.inPage.arrive();');
let q = await now();
check('it stands on the road, with its own engine', q.name === 'Lindenmoor Pratincole' && q.engine === 'supercar' && q.onRoad && Math.abs(q.mph) < 0.1, q);
const parts = await inGame(`const names = []; g.vehicle.object.traverse((o) => names.push(o.name)); return { says: g.vehicle.cockpit.says, names };`);
check('the game has found its dials and its display', parts.says.includes('needle_speed') && parts.says.includes('display') && ['needle_revs', 'needle_oil', 'steering_wheel'].every((n) => parts.names.includes(n)), parts.says);
await picture('behind');

// ---------------------------------------------------------------- the keys
await page.keyboard.down('KeyW');
let seconds = 0;
while ((q = await now()).mph < 60 && seconds < 10) { await run(0.25); seconds += 0.25; }
await page.keyboard.up('KeyW');
check(`W takes it to 60 mph in ${seconds} seconds`, seconds >= 3 && seconds <= 5 && q.onRoad && Math.abs(q.d) < 4, q);
await page.keyboard.down('KeyS');
seconds = 0;
while ((q = await now()).mph > 1 && seconds < 10) { await run(0.25); seconds += 0.25; }
await page.keyboard.up('KeyS');
check(`and S stops it in ${seconds} more`, seconds <= 5 && q.onRoad, q);
await page.keyboard.press('KeyX');
await run(0.1);
const off = (await now()).said;
await page.keyboard.press('KeyX');
await run(0.1);
check('X switches stability control off and on', /off/.test(off) && /on$/.test((await now()).said), off);

// ---------------------------------------------------------------- the views
await page.keyboard.press('KeyP');
await run(8);
for (const [key, view] of [['Digit1', 'seat'], ['Digit2', 'hood'], ['Digit4', 'orbit'], ['Digit3', 'chase']]) {
  await page.keyboard.press(key);
  await run(1);
  q = await now();
  check(`${view}: auto-drive goes on at ${q.mph.toFixed(0)} mph in its lane`, q.view === view && q.mph > 30 && q.onRoad && Math.abs(q.d - 1.8) < 0.5, q);
  await picture(view);
}
await page.keyboard.press('KeyP');

// ---------------------------------------------------------------- fast along the coast
/** Hands that take the lane as fast as the bends allow at 0.45 g, in the time that it really takes, so that the land has no longer to arrive than it would for a player. */
const ride = await inGame(`
  const { road } = g.section; const { drive } = g.input; const G = 9.81;
  g.input.update = () => {
    const { s, d } = g.where(); const v = Math.max(5, g.vehicle.speed);
    const f = g.vehicle.object.getWorldDirection(new g.vehicle.object.position.constructor());
    let wish = arg.most;
    for (let k = 0; k < 500; k += 5) { // what the bends ahead allow, with half a g for the brakes
      const bend = Math.abs(road.at(Math.min(s + k, road.length)).curvature);
      wish = Math.min(wish, Math.sqrt((0.45 * G) / Math.max(bend, 1e-5) + 2 * 0.5 * G * Math.max(0, k - 0.3 * v)));
    }
    const far = 8 + 0.45 * v;
    const { x, z } = g.vehicle.object.position;
    const [mx, mz] = [g.origin.toMapX(x), g.origin.toMapZ(z)]; const at = road.offset(Math.min(s + far, road.length), 1.8);
    const turn = Math.atan2(at.x - mx, -(at.z - mz)) - Math.atan2(f.x, -f.z);
    const off = Math.atan2(Math.sin(turn), Math.cos(turn));
    const pull = (2 * v * v * Math.sin(off)) / far; // what it takes to get there on a circle
    Object.assign(drive, { steer: Math.max(-1, Math.min(1, pull / (0.8 * G))), throttle: v < wish - 1 ? 1 : 0.3, brake: v > wish + 1 ? Math.min(1, (v - wish) / 3) : 0, handbrake: false });
    if (drive.brake) drive.throttle = 0;
  };
  g.goTo(arg.from, 1); await window.inPage.arrive();
  const seen = { most: 0, off: 0, late: 0, gone: 0, frames: 0, upset: false, drift: 0, at: 0 };
  const begun = performance.now(); let time = 0;
  await window.inPage.unpainted(async () => {
    while (time < arg.seconds) {
      g.frame(1 / 60); time += 1 / 60; seen.frames++;
      const { x, z } = g.vehicle.object.position; const w = g.where();
      seen.most = Math.max(seen.most, g.vehicle.speed / ${MPH}); seen.off = Math.max(seen.off, Math.abs(w.d - 1.8)); seen.upset ||= g.vehicle.upset; seen.at = w.s;
      const [mx, mz] = [g.origin.toMapX(x), g.origin.toMapZ(z)];
      if (!g.section.isReady(mx, mz, arg.near) || !g.world.ctx.ground.sample(mx, mz)) seen.gone++;
      if (!g.world.isReady(mx, mz)) seen.late++;
      const early = time * 1000 - (performance.now() - begun);
      if (early > 4) await window.inPage.wait(early);
    }
  });
  return { ...seen, miles: (seen.at - arg.from) / 1609.3 };`, { from: 200, seconds: 75, most: 170 * MPH, near: NEAR });
check(`as fast as the bends allow, up to ${ride.most.toFixed(0)} mph, it stays on the road`, ride.most > 90 && !ride.upset && ride.off < 2.4 && ride.miles > 1, ride);
check(`and the land and the road round it are always there before it, all of it as fine as it gets for ${(100 - (100 * ride.late) / ride.frames).toFixed(0)}% of the time`, ride.gone === 0 && ride.late < 0.05 * ride.frames, ride);
await picture('fast');

// ---------------------------------------------------------------- into the guardrail
const crash = await inGame(`
  g.input.update = () => { Object.assign(g.input.drive, { steer: 0.35, throttle: 1, brake: 0, handbrake: false }); };
  g.goTo(arg, 1); await window.inPage.arrive();
  await window.inPage.unpainted(async () => { for (let k = 0; k < 60 * 14; k++) g.frame(1 / 60); });
  const { x, y, z } = g.vehicle.object.position;
  const under = g.world.ctx.ground.sample(g.origin.toMapX(x), g.origin.toMapZ(z), y + 0.5);
  return { finite: Number.isFinite(x + y + z), above: y - under.height };`, 9300);
check('flooring it off the road ends somewhere on the ground, and nothing breaks', crash.finite && crash.above > -1 && crash.above < 3, crash);
await inGame('delete g.input.update;');

// ---------------------------------------------------------------- and back
for (const id of ['truck-full', 'supercar', 'car', 'supercar']) await inGame('await g.setVehicle(arg);', id);
await inGame('g.goTo(5000, -1); await window.inPage.arrive();');
q = await now();
check('one can change to the truck and the car and back again', q.engine === 'supercar' && q.onRoad, q);
checkConsole(problems);
await browser.close();
finish(server);
