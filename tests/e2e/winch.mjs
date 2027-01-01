// The winch, the creeks and the signs of the trails in a real browser, with the keys of a player: hooked on to a post beside the worst place of the difficult trail, into the river, and over a marker post.
//   node tests/e2e/winch.mjs [folder for pictures] [low|medium|high] [suv|open4x4]
import { mkdirSync } from 'node:fs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';

const [pictures, quality = 'low', vehicle = 'suv'] = process.argv.slice(2);
if (pictures) mkdirSync(pictures, { recursive: true });
const server = await serve();
const { browser, page, problems } = await open(server.url, { query: `manual&quality=${quality}&vehicle=${vehicle}&traffic=none&weather=clear&time=11`, ui: true });

const inGame = (body, arg) => page.evaluate(({ body, arg }) => new Function('g', 'arg', `return (async () => { ${body} })()`)(window.pch, arg), { body, arg });
/** So many seconds of the game without painting. */
const run = (seconds) => inGame('await window.inPage.unpainted(async () => { for (let k = 0; k < arg * 60; k++) g.frame(1 / 60); });', seconds);
/** Paints until all shaders are there. */
const paint = () => inGame('for (let k = 0; k < 400; k++) { g.frame(1 / 240); if (k > 3 && !g.renderer.waiting) return; await new Promise((r) => setTimeout(r, 30)); }');
const picture = async (name) => {
  if (!pictures) return;
  await paint();
  await page.screenshot({ path: `${pictures}/${name}.png` });
};
const held = async (key, seconds) => {
  await page.keyboard.down(key);
  await run(seconds);
  await page.keyboard.up(key);
};
const go = (id, s, speed = 0) => inGame(`
  const trail = g.section.byways.find((b) => b.id === arg.id);
  g.goTo(arg.s, 1, false, 0, trail);
  await window.inPage.arrive();
  if (arg.speed) { const p = trail.offset(arg.s, 0); g.vehicle.place(p.x, g.world.ctx.ground.height(p.x, p.z, p.y + 2), p.z, trail.at(arg.s).heading, arg.speed); }`, { id, s, speed });
const now = () => inGame(`const { vehicle: v } = g; const { winch } = v.dash.offroad; const at = g.section.byways.filter((b) => b.net).map((b) => ({ b, at: b.locate(g.origin.toMapX(v.object.position.x), g.origin.toMapZ(v.object.position.z), 20) })).find(({ at }) => at);
  return { ...winch, s: at?.at.s, speed: v.speed, upset: v.upset, water: Math.max(...v.tyres.map((t) => t.water ?? 0)), brakes: v.offroad.wading.brakes, said: window.told.at(-1) ?? '', hint: g.hint ?? '',
    rope: g.scene.getObjectByName('winch rope')?.visible ?? false, programs: g.renderer.gl.info.programs.length, selector: v.dash.selector };`);

// messages are gone again after some seconds, and a slow computer needs longer than that for a picture
await inGame('g.conditions.pace = 0; g.ui.show("driving", null); window.told = []; const { toast } = g.ui; g.ui.toast = (text, view) => { window.told.push(text); toast.call(g.ui, text, view); };');

// ---------------------------------------------------------------- the winch
await go('condor-ladder', 686);
await run(1);
await paint();
const before = await now();
check('the vehicle stands on the trail, and nothing is hooked on', !before.hooked && !before.rope && Math.abs(before.speed) < 0.05, before);
await page.keyboard.press('Backslash');
await run(0.1);
let q = await now();
check('the winch key hooks it on and says to what', q.hooked && /^Hooked on to (the|a) winch post, \d+ ft/.test(q.said), q);
await paint();
q = await now();
check('the cable can be seen, and no shader had to be prepared for it', q.rope && q.programs === before.programs, { before: before.programs, after: q.programs });
await picture('hooked');
await held('BracketRight', 12);
const pulled = await now();
check(`held down, its key pulls the vehicle up ${(pulled.s - before.s).toFixed(1)} m in 12 seconds, out of P`, pulled.s - before.s > 0.4 && pulled.s - before.s < 3 && pulled.feet < q.feet - 1, { before: before.s, after: pulled });
await run(3);
q = await now();
check('let go, it stays where it is', Math.abs(q.s - pulled.s) < 0.15 && q.turns === null, { s: q.s, was: pulled.s });
await picture('pulled');
await held('BracketLeft', 3);
check('and the other key lets cable out', (await now()).feet > q.feet + 1);
await page.keyboard.press('Backslash');
await run(0.1);
q = await now();
check('the winch key once more lets go', !q.hooked && !q.rope, q);
await page.keyboard.press('Backslash');
await run(0.5);
await page.keyboard.press('KeyR');
await inGame('await window.inPage.arrive();');
check('and so does being put back on the trail', !(await now()).hooked);

// ---------------------------------------------------------------- the river
await go('steelhead-crossing', 476, 3);
await page.keyboard.down('KeyW');
await run(0.6);
q = await now();
check(`the river is ${(q.water / 1000).toFixed(2)} m deep, and the water flies`, q.water > 400 && q.water < 700 && await inGame('return g.effects.sheets.mesh.visible;'), q);
await picture('river');
await run(3);
await page.keyboard.up('KeyW');
q = await now();
check('the brakes are wet, and the driver has been told', q.brakes < 0.95 && /Deep water/.test(q.said), q);

// ---------------------------------------------------------------- the signs
const signs = await inGame(`
  const trail = g.section.byways.find((b) => b.id === 'fog-meadow');
  g.goTo(40, 1, false, 0, trail);
  await window.inPage.arrive();
  const near = g.world.breakables.filter((t) => Math.hypot(t.x - g.origin.toMapX(g.camera.position.x), t.z - g.origin.toMapZ(g.camera.position.z)) < 60 && trail.locate(t.x, t.z, 12));
  return near.map((t) => ({ kind: t.kind, off: t.y - g.world.ctx.ground.height(t.x, t.z, t.y + 2), plates: t.plates.length }));`);
check('the board and both signs of START stand on the ground at the trailhead', signs.length >= 3 && signs.every((t) => Math.abs(t.off) < 0.05), signs);
await run(1);
const waits = await now();
check('whoever stands there is not told that he is stuck', !/Stuck/.test(waits.hint), waits);
await picture('trailhead');
const over = await inGame(`
  const trail = g.section.byways.find((b) => b.id === 'fog-meadow');
  g.goTo(222, 1, false, 0, trail);
  await window.inPage.arrive();
  const post = g.world.breakables.filter((t) => t.kind === 'marker').sort((a, b) => Math.hypot(a.x - trail.at(229).x, a.z - trail.at(229).z) - Math.hypot(b.x - trail.at(229).x, b.z - trail.at(229).z))[0];
  let lean = 0;
  const move = post.move.bind(post);
  post.move = (motion) => { lean = Math.max(lean, Math.acos(Math.min(1, motion.elements[5]))); move(motion); };
  const h = trail.at(229).heading;
  g.vehicle.place(post.x - Math.sin(h) * 5, post.y + 0.1, post.z + Math.cos(h) * 5, h, 5);
  await window.inPage.unpainted(async () => { for (let k = 0; k < 420; k++) g.frame(1 / 60); });
  return { lean: lean * 57.3, upset: g.vehicle.upset };`);
check(`the post of a checkpoint lies down under the vehicle, ${over.lean.toFixed(0)} degrees`, over.lean > 45 && !over.upset, over);

checkConsole(problems);
await browser.close();
finish(server);
