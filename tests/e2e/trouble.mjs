// What happens when things go wrong: downloads that fail, files that are missing, models that nobody can use, a graphics card that stops, or one that takes its time.
//   node tests/e2e/trouble.mjs
import { setTimeout as sleep } from 'node:timers/promises';
import { check, finish, open, serve } from './harness.mjs';

const server = await serve();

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
  const gl = g.renderer.gl.getContext();
  /** How bright the road is in front of the camera. */
  const ground = () => {
    const px = new Uint8Array(4 * 100);
    gl.readPixels(gl.drawingBufferWidth / 4, 20, 100, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return Math.round(px.reduce((a, b) => a + b, 0) / 300 - 85);
  };
  g.frame(1 / 60);
  const first = ground();
  for (let k = 0; k < 4; k++) g.frame(1 / 60);
  const drawn = [];
  g.scene.traverse((o) => { if (o.isMesh && o.visible) drawn.push(o.name); });
  const has = (name) => drawn.some((n) => n.startsWith(name));
  return {
    state: g.state, fog: g.ui.fog.up, failed: g.section.stats.failed, bridge: has('structure'), rails: has('guardrail-panel'), signs: has('signs face'),
    said: document.querySelector('.toast').textContent, first, ground: ground(),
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
  const { browser, page, problems } = await open(server.url, { query: `manual&quality=${quality}`, width: 480, height: 270 });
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
  check(`${quality}: the very first picture is as bright as the next ones, after the start and after the graphics card stopped`, [before, after].every((p) => Math.abs(p.first - p.ground) < 4), { before, after });
  check(`${quality}: the picture comes back after the graphics card stopped`, during.fog && during.page === 'loaded' && !after.fog && after.bridge && before.ground > 20 && Math.abs(after.ground - before.ground) < 4, { before, during, after });
  // whatever was on the card has to be given up while it is gone, or the browser complains about each piece and then says nothing any more. That of the old vehicle comes last
  await page.evaluate(() => window.pch.setVehicle('truck-empty'));
  await settle(page, null);
  const said = problems.filter((p) => !/ReadPixels|GPU stall|CONTEXT_LOST|Context Lost|Context Restored/i.test(p));
  check(`${quality}: and the browser has nothing to complain about`, !said.length && !await page.evaluate(() => window.pch.renderer.gl.getContext().getError()), { count: said.length, first: said.slice(0, 3) });
  await browser.close();
}
{
  // A graphics driver that needs two seconds for the shaders of another vehicle, and a player who does not wait for it
  const { browser, page } = await open(server.url, { query: 'manual&quality=low&vehicle=car', width: 480, height: 270 });
  await settle(page, 'bixby');
  const seen = await page.evaluate(async () => {
    const g = window.pch;
    const { renderer } = g;
    renderer.patient = true;
    const own = renderer.shadersReady.bind(renderer);
    let asked = 0;
    renderer.shadersReady = () => ++asked > 120 && own();
    renderer.finalPass.draw = () => {}; // only the order of events counts here
    g.ui.showMenu();
    g.frame(1 / 60);
    await g.setVehicle('truck-empty');
    g.ui.playing();
    g.setAutodrive(true);
    const from = g.where().s;
    const counts = { waited: 0, blind: 0, uncovered: 0, covered: 0, moved: 0 };
    for (let k = 0; k < 900 && counts.moved < 1; k++) {
      const before = g.where().s;
      g.frame(1 / 60);
      const moves = Math.abs(g.where().s - before) > 1e-4;
      if (renderer.waiting) {
        counts.waited++;
        if (moves) counts.blind++;
        if (!g.ui.fog.up) counts.uncovered++;
      } else if (g.ui.fog.up) counts.covered++;
      counts.moved = Math.abs(g.where().s - from);
      await new Promise((r) => { setTimeout(r, 2); });
    }
    return counts;
  });
  check('while the shaders of another vehicle are being made the game stands still behind fog, and then goes on', seen.waited > 100 && !seen.blind && !seen.uncovered && seen.covered < 90 && seen.moved >= 1, seen);
  await browser.close();
}
{
  // A browser that makes shaders only while the page waits, as Firefox does. How many of them does the page wait for at a time, and are there any that nobody has thought of before they are needed?
  const { browser, page, problems } = await open(server.url, { query: 'quality=low&vehicle=car', width: 480, height: 270, ui: true, before: (p) => p.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype;
    const { getExtension, shaderSource, attachShader, linkProgram, getProgramParameter } = proto;
    const card = (window.card = { open: 0, most: 0, waits: 0, steps: [], there: 0, late: [] });
    const names = new WeakMap();
    let painting = 0;
    proto.getExtension = function (name) { return name === 'KHR_parallel_shader_compile' ? null : getExtension.call(this, name); };
    proto.shaderSource = function (shader, text) { names.set(shader, /#define SHADER_NAME (.*)/.exec(text)?.[1]); return shaderSource.call(this, shader, text); };
    proto.attachShader = function (program, shader) { names.set(program, names.get(shader)); return attachShader.call(this, program, shader); };
    proto.linkProgram = function (program) {
      card.open++;
      if (painting) card.late.push(names.get(program) || 'without a name');
      return linkProgram.call(this, program);
    };
    Object.defineProperty(window, 'pch', { configurable: true, set(game) {
      Object.defineProperty(window, 'pch', { value: game });
      const { gl } = game.renderer;
      const { render } = gl;
      gl.render = (...what) => { painting++; render.apply(gl, what); painting--; };
    } });
    proto.getProgramParameter = function (...what) {
      if (card.open) card.waits++;
      card.most = Math.max(card.most, card.open);
      card.open = 0;
      return getProgramParameter.apply(this, what);
    };
    const look = setInterval(() => {
      const step = document.querySelector('.loading-step')?.textContent;
      if (step && card.steps.at(-1) !== step) card.steps.push(step);
      if (!window.pch?.ui?.built) return;
      card.there = window.pch.renderer.gl.info.programs.length; // now the start screen is there
      clearInterval(look);
    }, 5);
  }) });
  await page.waitForFunction(() => { const g = window.pch; return g.world?.built && !g.renderer.waiting && !g.renderer.fresh && !g.renderer.growing; });
  await page.evaluate(() => { for (let k = 0; k < 3; k++) window.pch.frame(1 / 60); });
  const seen = await page.evaluate(() => ({ ...window.card, shaders: window.pch.renderer.gl.info.programs.length }));
  check(`the page never waits for more than two of its ${seen.shaders} shaders at a time (it did so ${seen.waits} times)`, seen.most <= 2 && seen.waits > 30, seen);
  check('and the start screen comes when they are there, after a loading screen that says what is going on', seen.there > 0.9 * seen.shaders && seen.steps.includes('Painting the scenery'), seen); // what the land brings along later has some of its own
  const own = seen.late.filter((name) => !/^PMREM/.test(name)); // three.js keeps those for the photo of the sky to itself
  check(`none of the others is made in the middle of painting (${seen.late.length} of three.js are)`, !own.length && seen.late.length <= 3, own);
  check('without a crash', !problems.some((p) => p.startsWith('uncaught')), problems.slice(0, 3));
  await browser.close();
}
{
  // A picture that is too much for the graphics card: it stops and does not come back, on the road and then every time that the game loads.
  const soon = () => { const { setTimeout } = window; window.setTimeout = (run, ms, ...more) => setTimeout(run, ms === 10000 ? 100 : ms, ...more); }; // or everybody waits
  const { browser, page } = await open(server.url, { query: 'manual&quality=medium', width: 480, height: 270, ui: true, before: (p) => p.addInitScript(soon) });
  const stop = () => page.evaluate(() => window.pch.renderer.gl.getContext().getExtension('WEBGL_lose_context').loseContext());
  const failure = async () => {
    await page.waitForFunction(() => document.body.dataset.state === 'failed');
    return page.evaluate(() => ({ title: document.querySelector('.failure h1').textContent, ways: [...document.querySelectorAll('.failure button')].map((b) => b.textContent), kept: localStorage.getItem('pch.quality') }));
  };
  await stop();
  const stopped = await failure();
  check('a graphics card that has stopped for good on Medium leaves two ways, one of them with less to draw', stopped.title === 'The graphics card stopped' && stopped.ways.join() === 'Try again,Try again on Low', stopped);
  /** Presses a button and tells with which quality the game begins to load. */
  const again = async (name) => {
    await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), page.getByRole('button', { name, exact: true }).click()]);
    await page.waitForFunction(() => window.pch?.renderer);
    return page.evaluate(() => ({ quality: window.pch.quality, address: location.search, kept: localStorage.getItem('pch.quality') }));
  };
  const same = await again('Try again');
  await stop();
  await failure();
  const lower = await again('Try again on Low');
  check('the first one tries the same again, the second one starts on Low whatever the address says, and that is remembered',
    same.quality === 'medium' && lower.quality === 'low' && lower.kept === 'low' && lower.address === '?manual=', { same, lower });
  await page.waitForFunction(() => document.body.dataset.state === 'loaded', null, { timeout: 180000 });
  await stop();
  const low = await failure();
  check('on Low there is nothing lower to offer', low.ways.join() === 'Try again', low);
  await browser.close();
}
{
  // a computer that cannot manage. The game is told how long each frame has taken, as if that were so
  const { browser, page } = await open(server.url, { query: 'manual&quality=low' });
  await settle(page, 'bixby');
  const seen = await page.evaluate(async () => {
    const g = window.pch;
    g.renderer.render = () => {};
    const run = async (ready) => { for (let k = 0; k < 4000 && !ready(); k++) { g.frame(1 / 30); await new Promise((r) => setTimeout(r, 5)); } };
    const { toast } = g.ui;
    let said = [];
    g.ui.toast = (text, ...more) => { said.push(text); toast.call(g.ui, text, ...more); };
    const drive = (seconds, gap) => {
      said = [];
      g.pacer.reset(); // what it has found out about one computer says nothing about the next
      g.renderer.share = 1;
      g.scriptMs = 5; // here everything takes longer, and the game would see that it is not the graphics card that is slow
      for (let t = 0, ms; t < seconds * 1000; t += ms) g.pace(ms = gap(g.renderer.share));
      return said;
    };
    const slow = (share) => 25 + 60 * share ** 2; // milliseconds: 12 frames a second, and with the smallest picture 21
    await run(() => !g.world.settling);
    const seen = { held: drive(40, () => 1000 / 30) }; // as much as some laptops allow on battery
    g.pause();
    seen.menu = drive(40, slow);
    g.resume();
    await run(() => !g.ui.blocking);
    Object.assign(seen, { low: drive(20, slow), share: g.renderer.share, again: drive(40, slow) });
    for (const quality of ['medium', 'high']) { g.quality = quality; seen[quality] = drive(40, slow); } // only the words depend on that
    g.quality = 'low';
    return { ...seen, shown: document.querySelector('.toast.shown')?.textContent };
  });
  check('a game that crawls although the picture is as small as it gets says once what to do', seen.share <= 0.6 && seen.low.join() === 'This is slow even on Low. Close other programs or make the window smaller. A laptop should be plugged in.'
    && seen.medium.join() === 'This is slow on Medium. Choose Low in the menu.' && seen.high.join() === 'This is slow on High. Choose Medium or Low in the menu.' && seen.shown === seen.high[0], seen);
  check('but not twice, not in the menu, and not at 30 frames a second', !seen.again.length && !seen.menu.length && !seen.held.length, seen);
  await browser.close();
}
{
  const { browser, page } = await open(server.url, { query: 'manual&quality=low&map=monterey', width: 1280, height: 720, ui: true });
  const now = await page.evaluate(() => ({ map: window.pch.section.manifest.id, screen: window.pch.ui.screen, said: document.querySelector('.toast.shown')?.textContent }));
  check('whoever asks for a map that is still to come gets the one that there is, and is told', now.map === 'big-sur' && now.screen === 'start' && now.said === 'Monterey is coming later. This is Big Sur.', now);
  await browser.close();
}
finish(server);
