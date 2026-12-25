// What happens when things go wrong: downloads that fail, files that are missing, models that nobody can use, a graphics card that stops.
//   node tests/e2e/trouble.mjs
import { setTimeout as sleep } from 'node:timers/promises';
import { open, serve } from './harness.mjs';

const server = await serve();
let failed = 0;
const check = (what, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : `: ${JSON.stringify(detail)}`}`);
};

/** Starts at a landmark if asked to, and runs the game without drawing until the fog has lifted. Tells what is there. */
const settle = (page, start) => page.evaluate(async (start) => {
  const g = window.pch;
  const pause = () => new Promise((r) => setTimeout(r, 5));
  if (start) g.start(start, 1);
  g.renderer.render = () => {}; // drawing is slow without a graphics card
  const t = performance.now();
  do { g.frame(1 / 30); await pause(); } while (performance.now() - t < 180000 && (g.state !== 'driving' || g.ui.blocking || g.section.stats.loading || g.section.stats.failed));
  for (let k = 0; k < 40; k++) { g.frame(1 / 30); await pause(); }
  delete g.renderer.render;
  g.frame(1 / 60);
  const drawn = [];
  g.scene.traverse((o) => { if (o.isMesh && o.visible) drawn.push(o.name); });
  const has = (name) => drawn.some((n) => n.startsWith(name));
  const px = new Uint8Array(4 * 100);
  const gl = g.renderer.gl.getContext();
  gl.readPixels(gl.drawingBufferWidth / 4, 20, 100, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return {
    state: g.state, fog: g.ui.fog.up, failed: g.section.stats.failed, bridge: has('structure'), rails: has('guardrail-panel'), signs: has('signs face'),
    said: document.querySelector('.toast').textContent, ground: Math.round(px.reduce((a, b) => a + b, 0) / 300 - 85),
  };
}, start);

{
  const seen = new Set();
  const { browser, page, problems } = await open(server.url, { query: 'manual&quality=low', before: (p) => p.route(
    (u) => /^\/(maps|models|textures|signs)\//.test(u.pathname),
    (r) => { const u = r.request().url(); if (seen.has(u)) return r.continue(); seen.add(u); return r.abort('connectionreset'); },
  ) });
  const now = await settle(page, 'bixby');
  check(`every one of ${seen.size} downloads fails once, and nothing is missing`, seen.size > 60 && !now.failed && !now.fog && now.bridge && now.rails && now.signs, now);
  check('without a crash', !problems.some((p) => p.startsWith('uncaught')), problems.slice(0, 3));
  await browser.close();
}
{
  const gone = (path) => (p) => p.route(`**/${path}`, (r) => r.fulfill({ status: 404, body: '' }));
  const { browser, page } = await open(server.url, { query: 'manual&quality=low', before: async (p) => {
    for (const path of ['roadside/guardrail-panel-far.glb', 'vehicles/sedan.glb', 'textures/concrete_c.webp']) await gone(path)(p);
    await p.route('**/signs/index.json', async (r) => {
      const j = await (await r.fetch()).json();
      delete j.plates['W1-4R'];
      await r.fulfill({ json: j });
    });
  } });
  await page.evaluate(() => {
    const g = window.pch;
    g.start('hurricane-point', 1);
    g.frame(1 / 30);
    g.section.workers[0]?.dispatchEvent(new ErrorEvent('error', { message: 'test' }));
  });
  const now = await settle(page, 'bixby');
  check('missing files cost only themselves: the bridge, rails and signs are there', now.bridge && now.rails && now.signs, now);
  check('the player is told about a missing model', now.said.includes('Could not load') || now.said.includes('could not be read'), now);
  check('the map goes on loading after one of its workers has died', !now.failed && !now.fog && now.state === 'driving', now);
  await browser.close();
}
{
  // Models with something about them that nobody has thought of: that of the car breaks when it is put together, those of the truck when their mirrors are made.
  const spoil = (p, file, where, odd) => p.route(`**/src/${file}*`, async (r) => {
    const response = await r.fetch();
    await r.fulfill({ response, body: (await response.text()).replace(where, (code) => `${code} if (${odd}) throw new Error('how odd');`) });
  });
  const has = (name) => `arguments[0].getObjectByName('${name}')`;
  const { browser, page, problems } = await open(server.url, { query: 'manual&quality=low&vehicle=car', before: async (p) => {
    await spoil(p, 'vehicles/CarModel.ts', /constructor\([^)]*\) \{/, `${has('cabin')} && !${has('wheel_ml')}`); // only the truck has a middle axle
    await spoil(p, 'render/MirrorGlass.ts', /static find\([^)]*\) \{/, has('cabin'));
  } });
  const tell = () => page.evaluate(() => {
    const { vehicle } = window.pch;
    vehicle.object.updateWorldMatrix(true, true);
    return { said: document.querySelector('.toast').textContent, own: !!vehicle.object.getObjectByName('cabin'), wheels: !!vehicle.object.getObjectByName('wheel_fl'), bodies: vehicle.bodies.length };
  });
  let now = await tell();
  check('a car that cannot be put together is a plain one, and the player is told which file is to blame', now.said.startsWith('The game cannot use your sedan.glb') && !now.own && now.wheels, now);
  await page.evaluate(() => window.pch.setVehicle('truck-full'));
  now = { ...await tell(), ...await settle(page, 'bixby') };
  check('so is a truck that the mirrors cannot cope with, and the game goes on',
    now.said.startsWith('The game cannot use your tractor.glb or trailer.glb') && !now.own && now.wheels && now.bodies === 2 && now.state === 'driving' && !now.fog, now);
  check('without a crash', !problems.some((p) => p.startsWith('uncaught')), problems.slice(0, 3));
  await browser.close();
}
{
  let refused = false;
  const { browser, page } = await open(server.url, { query: 'manual&quality=low', before: (p) => p.route('**/packs/**', async (r) => {
    if (!refused) return r.continue();
    await sleep(1500); // the browser needs a while to give up, and the game tries again a little later
    return r.abort('internetdisconnected');
  }) });
  await settle(page, 'garrapata');
  refused = true;
  const lifted = await page.evaluate(async () => {
    const g = window.pch;
    g.renderer.render = () => {};
    g.start('point-sur', 1);
    const t = performance.now();
    const hint = () => document.querySelector('.hint').textContent;
    let [told, silent] = [false, 0]; // frames without the message after it has come
    while (g.ui.fog.up && performance.now() - t < 50000) {
      g.frame(1 / 10);
      await new Promise((r) => setTimeout(r, 50));
      told ||= /internet/.test(hint());
      if (told && !/internet/.test(hint())) silent++;
    }
    g.frame(1 / 10);
    return { seconds: Math.round((performance.now() - t) / 1000), up: g.ui.fog.up, hint: hint(), silent };
  });
  check('without any connection the fog lifts after a while', !lifted.up && lifted.seconds > 20 && lifted.seconds < 40, lifted);
  check('and the player is told, without a break', /internet/.test(lifted.hint) && lifted.silent === 0, lifted);
  refused = false;
  const now = await settle(page, null);
  check('and the land arrives once the connection is back', !now.failed && now.state === 'driving', now);
  const stays = await page.evaluate(async () => {
    const t = performance.now();
    while (/internet/.test(document.querySelector('.hint').textContent) && performance.now() - t < 20000) {
      window.pch.frame(1 / 10);
      await new Promise((r) => setTimeout(r, 50));
    }
    return Math.round((performance.now() - t) / 1000);
  });
  check('and the message goes', stays < 10, `it stays for ${stays} s`);
  await browser.close();
}
for (const quality of ['low', 'high']) {
  const { browser, page } = await open(server.url, { query: `manual&quality=${quality}`, width: 480, height: 270 });
  const before = await settle(page, 'bixby');
  const during = await page.evaluate(async () => {
    const g = window.pch;
    window.stopper = g.renderer.gl.getContext().getExtension('WEBGL_lose_context');
    window.stopper.loseContext();
    await new Promise((r) => setTimeout(r, 300));
    for (let k = 0; k < 8; k++) g.frame(1 / 30);
    const fog = g.ui.fog.up;
    window.stopper.restoreContext();
    await new Promise((r) => setTimeout(r, 300));
    return { fog, page: document.body.dataset.state };
  });
  const after = await settle(page, null);
  check(`${quality}: the picture comes back after the graphics card stopped`, during.fog && during.page === 'loaded' && !after.fog && after.bridge && before.ground > 20 && Math.abs(after.ground - before.ground) < 4, { before, during, after });
  await browser.close();
}
console.log(failed ? `${failed} failed` : 'all passed');
server.stop();
process.exit(failed ? 1 : 0);
