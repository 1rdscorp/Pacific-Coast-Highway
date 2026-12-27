// The sound in a real browser: when it starts and when it is silent, the volume, what happens where a browser has no sound or no audio thread, whether the engine has the pitch that belongs to its speed,
// how loud a drive is, and what the sound costs. Nobody listens here: listen.mjs writes files for that.
//   node tests/e2e/sound.mjs            all of it
//   node tests/e2e/sound.mjs drives     only a part: runs, loops, none, drives or cost
import { move, pads, plug, XBOX } from './fakePads.mjs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';
import { hear } from './listening.mjs';

const only = process.argv[2];
const wanted = (part) => !only || only === part;
const server = await serve();
const START = { width: 960, height: 540, ui: true };
/** A page with sound, and helpers in it. The game runs by itself, or `manual` when the test calls for its frames. */
const begin = async (query, before) => {
  const opened = await open(server.url, { ...START, query: `quality=low&${query}`, before });
  await opened.page.evaluate(() => {
    const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
    /** Loudest sample within so many milliseconds, just before the limiter, dBFS; nothing if the sound stands still. */
    const level = async (ms = 400) => {
      const { mix, wake } = window.pch.sound;
      if (!mix || wake.context.state !== 'running') return -Infinity;
      const desk = mix.desks[0];
      const ear = desk.ear ??= desk.volume.connect(new AnalyserNode(desk.context, { fftSize: 16384 }));
      const samples = new Float32Array(16384);
      let most = 0;
      for (let t = 0; t < ms; t += 50) {
        await wait(50);
        ear.getFloatTimeDomainData(samples);
        for (const v of samples) most = Math.max(most, Math.abs(v));
      }
      return 20 * Math.log10(most);
    };
    /** Runs frames as the game would, for as long as something is not so yet, and tells whether it came. */
    const until = async (what, ms = 30000) => {
      const { game } = { game: window.pch };
      const since = performance.now();
      while (!what() && performance.now() - since < ms) {
        if (location.search.includes('manual')) game.frame(1 / 60);
        await wait(5);
      }
      return !!what();
    };
    window.sounds = { wait, level, until, state: () => window.pch.sound.wake.context?.state ?? 'none' };
  });
  return opened;
};
/** Nothing is painted, or a second of the game would take a minute here. */
const drive = (page) => page.evaluate(async () => {
  const g = window.pch;
  g.renderer.render = () => {};
  g.ui.playing();
  g.goTo(4600, 1);
  await window.inPage.arrive();
  return window.sounds.until(() => g.sound.mix?.complete && window.sounds.state() === 'running');
});

if (wanted('runs')) { // --------------------------------------------------- when it is heard
  const { browser, page, problems } = await begin('manual&sound', (p) => pads(p));
  check('the start screen is silent', await page.evaluate(() => !window.pch.sound.mix || window.sounds.state() !== 'running' || window.pch.sound.wake.wanted === false));
  check('the sound runs once the drive begins', await drive(page));
  const frames = (n) => page.evaluate(async (n) => { for (let k = 0; k < n; k++) { window.pch.frame(1 / 60); await window.sounds.wait(16); } }, n);
  await frames(30);
  const idle = await page.evaluate(() => window.sounds.level());
  check('and the engine is heard', idle > -45 && idle < -5, idle);
  await page.keyboard.press('Escape');
  await frames(40);
  check('the menu silences it, and then it costs nothing', await page.evaluate(() => window.sounds.state()) === 'suspended');
  await page.evaluate(() => window.pch.resume());
  await frames(40);
  check('it comes back with the drive', await page.evaluate(() => window.sounds.state()) === 'running' && (await page.evaluate(() => window.sounds.level())) > -45);
  await page.keyboard.press('0');
  await frames(40);
  check('0 switches it off, and that is remembered', await page.evaluate(() => window.sounds.state()) === 'suspended' && await page.evaluate(() => localStorage.getItem('pch.sound')) === 'off');
  await page.keyboard.press('0');
  await frames(40);
  check('and on again', await page.evaluate(() => window.sounds.state()) === 'running' && await page.evaluate(() => localStorage.getItem('pch.sound')) === 'on');

  // a phone call takes the sound away, and nobody has to press anything to get it back
  await page.evaluate(() => window.pch.sound.wake.context.suspend());
  await frames(20);
  check('it comes back when something else has interrupted it', await page.evaluate(() => window.sounds.state()) === 'running');
  const hide = (hidden) => page.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await hide(true);
  await frames(40);
  check('it is silent while nobody sees the page', await page.evaluate(() => window.sounds.state()) === 'suspended');
  await hide(false);
  await frames(5);
  check('and stays so when they come back, because the game has opened its menu meanwhile', await page.evaluate(() => [window.sounds.state(), window.pch.ui.blocking].join()) === 'suspended,true');
  await page.evaluate(() => window.pch.resume());
  await frames(30);
  check('and goes on with the drive', await page.evaluate(() => window.sounds.state()) === 'running');

  await page.keyboard.press('Escape');
  await frames(40);
  const slider = page.locator('.sound [type=range]');
  await slider.focus();
  await page.keyboard.press('ArrowLeft');
  await frames(20);
  check('while the slider is moved in the menu one hears how loud it gets', await page.evaluate(() => window.sounds.state()) === 'running');
  await frames(130);
  check('and then it is silent again', await page.evaluate(() => window.sounds.state()) === 'suspended');
  check('the slider moves in steps of 5 percent and is remembered', await page.evaluate(() => localStorage.getItem('pch.volume')) === '0.75', await page.evaluate(() => localStorage.getItem('pch.volume')));
  await page.keyboard.press('0');
  check('0 works in the menu as well, also on the slider', await page.evaluate(() => window.pch.muted && !document.querySelector('#sound-on').checked) || await page.evaluate(async () => { window.pch.frame(0.2); return window.pch.muted && !document.querySelector('#sound-on').checked; }));
  await page.keyboard.press('ArrowRight');
  check('moving the slider switches the sound on', await page.evaluate(() => !window.pch.muted && document.querySelector('#sound-on').checked && window.pch.sound.volume === 0.8));

  await plug(page, 0, XBOX);
  await frames(3);
  const press = async (button) => {
    await move(page, 0, { [button]: 1 });
    await frames(3);
    await move(page, 0, { [button]: 0 });
    await frames(3);
  };
  await slider.focus();
  await press('b14');
  const down = await page.evaluate(() => window.pch.sound.volume);
  await press('b13');
  await press('b12');
  const back = await page.evaluate(() => document.activeElement.closest('.sound') !== null);
  await page.locator('#sound-on').focus();
  await press('b0');
  const off = await page.evaluate(() => window.pch.muted);
  await press('b0');
  check('a gamepad moves the slider and the switch', down === 0.75 && back && off && await page.evaluate(() => !window.pch.muted), { down, back, off });

  // both levels are taken with the ear held still, or it would go on getting used to the engine
  const [loud, quiet] = await page.evaluate(async () => {
    const g = window.pch;
    g.resume();
    await window.sounds.until(() => window.sounds.state() === 'running');
    const at = async (volume) => { g.sound.volume = volume; await window.sounds.wait(700); return window.sounds.level(); };
    return [await at(0.8), await at(0.5)];
  });
  check('at 50 percent it is 9 dB quieter than at 80', Math.abs(loud - quiet - 9) < 2.5, [loud, quiet]);
  await page.evaluate(() => { window.pch.sound.volume = 0.8; });

  // with traffic around the ears, in a place with surf, and in the rain
  await page.evaluate(async () => {
    const g = window.pch;
    g.conditions.setWeather('rain', true);
    g.traffic.level = 'busy';
    g.traffic.begin(g.where().s, 1);
    for (let k = 0; k < 60; k++) { g.frame(1 / 60); await window.sounds.wait(5); }
    g.cameras.mode = 'chase';
    g.frame(1 / 60);
  });
  const cost = await page.evaluate(async () => {
    const g = window.pch;
    const heard = g.listener.heard;
    // the best of many short rounds: on a busy computer longer ones are interrupted
    let best = Infinity;
    for (let round = 0; round < 400; round++) {
      const t = performance.now();
      for (let k = 0; k < 5; k++) g.sound.update(1 / 60, heard, true);
      best = Math.min(best, (performance.now() - t) / 5);
      if (round % 20 === 0) await window.sounds.wait(5);
    }
    return { best, vehicles: heard.traffic.length, voices: g.sound.mix.voices[1].loudest.length };
  });
  check('the page needs at most 0.2 ms per frame for it', cost.best < 0.2 && cost.vehicles > 10, cost);
  console.log(`     ${cost.best.toFixed(3)} ms per frame with ${cost.vehicles} vehicles, of which ${cost.voices} are heard`);
  const tools = await page.context().newCDPSession(page);
  const heap = async () => (await tools.send('Runtime.getHeapUsage')).usedSize;
  await tools.send('HeapProfiler.collectGarbage');
  const before = await heap();
  await page.evaluate(() => { for (let k = 0; k < 2000; k++) window.pch.sound.update(1 / 60, window.pch.listener.heard, true); });
  const left = ((await heap()) - before) / 2000;
  check('and leaves next to nothing for the browser to clean up', left < 1500, left);
  console.log(`     ${left.toFixed(0)} bytes per frame`);
  const broken = await page.evaluate(async () => {
    const g = window.pch;
    const { mix } = g.sound;
    mix.voices[1].listen = () => { throw new Error('made up by the test'); };
    for (let k = 0; k < 5; k++) { g.frame(1 / 60); await window.sounds.wait(16); }
    return { gone: mix.voices[1] === null, others: mix.voices[0] !== null, state: g.state, level: await window.sounds.level() };
  });
  check('a voice that fails falls silent, and the rest goes on', broken.gone && broken.others && broken.state === 'driving' && broken.level > -45, broken);
  checkConsole(problems, /made up by the test/);
  await browser.close();
}

if (wanted('loops')) { // -------------------------------------------------- browsers that cannot do all of it
  const { browser, page, problems } = await begin('manual&sound&vehicle=car', (p) => p.addInitScript(() => { AudioWorklet.prototype.addModule = async () => { throw new DOMException('The download has failed', 'AbortError'); }; }));
  await drive(page);
  const loops = await page.evaluate(async () => {
    const g = window.pch;
    const engine = () => g.sound.mix.voices[0].engine;
    await window.sounds.until(() => engine()?.ready);
    await engine().ready;
    for (let k = 0; k < 20; k++) { g.frame(1 / 60); await window.sounds.wait(16); }
    return { players: engine().players.length, level: await window.sounds.level() };
  });
  check('without the audio thread the engine is played from loops', loops.players > 20 && loops.level > -45, loops);
  checkConsole(problems);
  await browser.close();
}
if (wanted('none')) {
  const { browser, page, problems } = await begin('manual&sound', (p) => p.addInitScript(() => { window.AudioContext = class { constructor() { throw new Error('nothing to play it with'); } }; }));
  const state = await page.evaluate(async () => {
    const g = window.pch;
    g.renderer.render = () => {};
    g.ui.playing();
    g.goTo(4600, 1);
    await window.inPage.arrive();
    return [g.state, g.sound.mix];
  });
  check('a computer that cannot play sound plays the game', state[0] === 'driving' && state[1] === null, state);
  checkConsole(problems);
  await browser.close();
}

if (wanted('drives')) { // ------------------------------------------------- what is heard
  const { browser, page, problems } = await open(server.url, { width: 640, height: 360, query: 'manual&quality=low&vehicle=car' });
  const fast = await hear(page, { drive: 'launch', seconds: 22 });
  check('a drive is as loud as games should be', fast.whole.lufs > -23 && fast.whole.lufs < -15, fast.whole.lufs);
  check('nothing gets louder than loudspeakers can play', fast.whole.peak < -1, fast.whole.peak);
  check('pulling away is much louder than idling', Math.max(...fast.whole.course.slice(60, 180)) - fast.whole.course[35] > 8, fast.whole.course.filter((_, k) => k % 10 === 0));
  check('nothing clicks in the engine', fast.voices.engine.clicks.length === 0, fast.voices.engine.clicks);
  const slow = await hear(page, { drive: 'launch', seconds: 22, fps: 15 });
  check('and nothing does at 15 frames a second either', slow.voices.engine.clicks.length === 0, slow.voices.engine.clicks);
  // the four cylinders fire twice in every turn: that note is the strongest, and it goes up and down with the speed of the engine
  const notes = await page.evaluate(async () => {
    const { listen } = await import('/tools/sounds/listen.ts');
    const { tone } = await import('/tools/sounds/levels.ts');
    const { rate, voices, log } = await listen(window.pch, { drive: 'launch', seconds: 16 });
    const [left, right] = voices.engine;
    // short enough that the engine keeps its speed meanwhile, and long enough to tell one low note from another
    return [[3, 0.5], [7, 0.1], [9.5, 0.1], [14, 0.1]].map(([t, long]) => {
      const piece = left.slice(t * rate, (t + long) * rate).map((v, i) => v + right[Math.round(t * rate) + i]);
      const { rpm } = log[Math.round((t + long / 2) * 60)];
      const note = rpm / 30;
      return { t, rpm: Math.round(rpm), above: tone(piece, rate, note) - Math.max(...[0.6, 0.8, 1.2, 1.4].map((x) => tone(piece, rate, note * x))) };
    });
  });
  check('the engine has the note of its firings, standing and at any speed', notes.every(({ above }) => above > 3) && notes[2].rpm !== notes[1].rpm, notes);
  checkConsole(problems);
  await browser.close();
}
/** Seconds of sound for which the cost is measured. */
const LONG = 30;
if (wanted('cost')) { // --------------------------------------------------- what it costs in the audio thread
  const { browser, page, problems } = await open(server.url, { width: 640, height: 360, query: 'manual&quality=low&vehicle=car&weather=rain' });
  await page.evaluate(async () => { window.pch.ui.playing(); window.pch.goTo(4600, 1); await window.inPage.arrive(); });
  // six vehicles close by, the engine and everything else
  const near = await page.evaluate(async (seconds) => {
    const g = window.pch;
    const { vehicles } = g.traffic;
    vehicles.length = 0;
    g.traffic.level = 'busy';
    g.traffic.begin(g.where().s, 1);
    const near = vehicles.slice(0, 6);
    const context = new OfflineAudioContext(2, seconds * 48000, 48000);
    const mix = await g.sound.record(context);
    const { heard } = g.listener;
    Object.assign(heard, { view: 'chase', enclosed: 0 });
    near.forEach((v, k) => { v.speed = 20; v.position.set(heard.ear.x + 4, heard.ear.y, heard.ear.z + 12 * (k - 2.5)); v.rpm = 1800; v.load = 0.3; });
    heard.traffic = near;
    const traffic = mix.voices[mix.names.indexOf('traffic')];
    for (let k = 0; k < 3; k++) {
      traffic.background = 0; // the own vehicle drowns none of them
      mix.update(heard, 1 / 60);
    }
    window.render = () => context.startRendering().then(() => {});
    return traffic.passers.filter((p) => p.of).length;
  }, LONG);
  // seconds that the processor has worked for the page: the clock on the wall says nothing on a computer that is busy with something else
  const system = await browser.newBrowserCDPSession();
  const worked = async () => Math.max(...(await system.send('SystemInfo.getProcessInfo')).processInfo.filter(({ type }) => type === 'renderer').map(({ cpuTime }) => cpuTime));
  const before = await worked();
  await page.evaluate(() => window.render());
  const share = ((await worked()) - before) / LONG;
  check('the sound of six vehicles close by and of everything else costs at most 15 percent of a core', near === 6 && share < 0.15, { near, share });
  console.log(`     ${(share * 100).toFixed(1)} percent`);
  checkConsole(problems);
  await browser.close();
}
finish(server);
