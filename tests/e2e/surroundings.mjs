// Everything that sounds apart from engines and traffic, in a real browser: whether the recordings arrive, and not too early; whether loops close; a file that is missing, and one of somebody's own; and on
// drives with everything in them whether each thing is heard when it happens, in the driver's seat and outside. Nobody listens here: listen.mjs writes files for that.
//   node tests/e2e/surroundings.mjs            all of it
//   node tests/e2e/surroundings.mjs files      only a part: files, car, truck, rain or trail
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';
import { hear } from './listening.mjs';

const only = process.argv[2];
const wanted = (part) => !only || only === part;
const server = await serve();
const START = { width: 640, height: 360 };
const FOLDER = new URL('../../public/sounds/', import.meta.url);
const listed = JSON.parse(readFileSync(new URL('sounds.json', FOLDER), 'utf8'));
/** Files that somebody has put in: they need not have the length that the list says. */
const own = Object.keys(listed).filter((name) => createHash('sha256').update(readFileSync(new URL(`${name}.mp3`, FOLDER))).digest('hex').slice(0, 16) !== listed[name].made);
const most = (course, from, to) => Math.max(...course.slice(Math.round(from * 10), Math.round(to * 10)));

if (wanted('files')) { // --------------------------------------------------- the recordings
  const asked = [];
  const { browser, page, problems } = await open(server.url, { ...START, query: 'manual&sound&quality=low', before: async (p) => {
    p.on('request', (r) => { if (r.url().includes('/sounds/')) asked.push(r.url().split('/').pop()); });
    await p.route('**/sounds/scrape.mp3', (route) => route.fulfill({ status: 404, body: '' }));
    // somebody's own: another sound, of another length, under the name of one of the game
    await p.route('**/sounds/gravel.mp3', async (route) => route.fulfill({ response: await route.fetch({ url: `${server.url}sounds/rain-truck.mp3` }) }));
  } });
  check('no recording is asked for before the game is there', asked.length === 0, asked);
  const result = await page.evaluate(async () => {
    const { NOISES } = await import('/src/config/voices.ts');
    const { MADE } = await import('/src/sound/made.ts');
    const { seam } = await import('/tools/sounds/levels.ts');
    const g = window.pch;
    g.ui.playing();
    g.goTo(4600, 1);
    await window.inPage.arrive();
    g.frame(1 / 60);
    const { recordings } = g.sound;
    await recordings.load();
    const list = await (await fetch('sounds/sounds.json')).json();
    const names = [...Object.keys(list), ...Object.keys(NOISES), ...Object.keys(MADE)];
    const loops = {};
    let seconds = 0;
    for (const name of names) {
      const b = recordings.get(name);
      if (!b) continue;
      seconds += (b.duration * b.numberOfChannels * b.sampleRate) / 48000;
      if (list[name]?.loop) loops[name] = { seam: seam(b.getChannelData(0)), seconds: b.duration, listed: list[name].loop };
    }
    // rubber that slides evenly has no gaps: how far the quietest twentieths of a second of the loops lie below the middle, dB
    const gaps = Object.fromEntries(['tire-skid', 'tire-squeal'].map((name) => {
      const b = recordings.get(name);
      const x = b.getChannelData(0);
      const n = b.sampleRate / 20;
      const levels = Array.from({ length: Math.floor(x.length / n) }, (_, k) => 10 * Math.log10(x.subarray(k * n, (k + 1) * n).reduce((sum, v) => sum + v * v, 1e-9) / n)).sort((a, c) => a - c);
      return [name, levels[levels.length >> 1] - levels[Math.floor(levels.length * 0.03)]];
    }));
    return { gaps, missing: names.filter((n) => !recordings.get(n)), loops, megabytes: (seconds * 48000 * 4) / 1e6, state: g.state };
  });
  check('they come once the first picture is there', asked.length > 30, asked.length);
  check('a file that is missing is missing alone, and the game goes on', String(result.missing) === 'scrape' && result.state !== 'loading', result);
  check('and the console says so once', problems.filter((p) => p.includes('The sound "scrape" is missing')).length === 1, problems);
  const { gravel, ...ours } = result.loops;
  for (const name of own) delete ours[name];
  check('every loop closes as smoothly as it goes on', Object.values(ours).every((l) => l.seam < 1 && Math.abs(l.seconds - l.listed) < 0.001), ours);
  check('tires that slide do not stutter', Object.entries(result.gaps).every(([name, dB]) => own.includes(name) || dB < 12), result.gaps);
  check('and so does one of somebody\'s own that is not as long as the list says', gravel.seam < 1 && Math.abs(gravel.seconds - 16.6) < 0.5, gravel);
  check('unpacked they take no more than 62 MB', result.megabytes < 62, result.megabytes);
  console.log(`     ${asked.length} files, ${result.megabytes.toFixed(0)} MB unpacked`);
  checkConsole(problems, /scrape|404/);
  await browser.close();
}

if (wanted('car')) { // ----------------------------------------------------- the car, inside and outside
  const { browser, page, problems } = await open(server.url, { ...START, query: 'manual&quality=low&vehicle=car&weather=clear' });
  const { voices, whole } = await hear(page, { drive: 'around', view: 'seat' });
  const at = (voice, from, to) => most(voices[voice].course, from, to);
  check('standing by the sea one hears it, in the driver\'s seat', at('sea', 1, 6) > most(whole.course, 1, 6) - 8, [at('sea', 1, 6), most(whole.course, 1, 6)]);
  check('and outside', at('sea', 7, 12) > most(whole.course, 7, 12) - 6, [at('sea', 7, 12), most(whole.course, 7, 12)]);
  check('the turn signal clicks inside, and softer from behind', at('signals', 2, 6) > most(whole.course, 2, 6) - 16 && at('signals', 8, 11) > -55 && at('signals', 8, 11) < at('signals', 2, 6), [at('signals', 2, 6), at('signals', 8, 11)]);
  check('a switch clicks when it is pressed', at('signals', 12.4, 13.2) > -60 && at('signals', 13.3, 14) < -70, [at('signals', 12.4, 13.2), at('signals', 13.3, 14)]);
  check('the horn stands out', at('horns', 14, 15) > most(voices.engine.course, 14, 15) + 5 && at('horns', 12, 13.5) < -90, [at('horns', 14, 15), at('horns', 12, 13.5)]);
  check('tires and wind come with the speed', at('tires', 18, 20) < at('tires', 30, 33) - 6 && at('wind', 30, 33) > most(whole.course, 30, 33) - 14, [at('tires', 18, 20), at('tires', 30, 33), at('wind', 30, 33), most(whole.course, 30, 33)]);
  check('the joints at the end of a bridge thump', at('bumps', 20, 40) > most(whole.course, 30, 33) - 6, at('bumps', 20, 40));
  check('nothing is louder than loudspeakers can play', whole.peak < -0.5, whole.peak);
  checkConsole(problems);
  await browser.close();
}

if (wanted('truck')) { // --------------------------------------------------- the air of the truck
  const { browser, page, problems } = await open(server.url, { ...START, query: 'manual&quality=low&vehicle=truck-full&weather=clear' });
  const { voices, whole } = await hear(page, { drive: 'air', view: 'seat' });
  const at = (voice, from, to) => most(voices[voice].course, from, to);
  check('the parking brake lets its air go', at('air', 2.9, 4.5) > most(whole.course, 0.5, 2.5) - 6, [at('air', 2.9, 4.5), most(whole.course, 0.5, 2.5)]);
  check('the foot brake is heard when it is let go, and not while it is pressed', at('air', 26, 27.5) > most(whole.course, 26, 27.5) - 9 && at('air', 23, 25.4) < at('air', 26, 27.5) - 8, [at('air', 26, 27.5), at('air', 23, 25.4), most(whole.course, 26, 27.5)]);
  check('and from behind', at('air', 36, 38) > most(whole.course, 36, 38) - 9, [at('air', 36, 38), most(whole.course, 36, 38)]);
  check('every gear that goes in is heard', at('levers', 6, 18) > most(whole.course, 6, 18) - 22, [at('levers', 6, 18), most(whole.course, 6, 18)]);
  checkConsole(problems);
  await browser.close();
}

if (wanted('rain')) { // ---------------------------------------------------- rain
  const { browser, page, problems } = await open(server.url, { ...START, query: 'manual&quality=low&vehicle=car&weather=rain' });
  const { voices, whole } = await hear(page, { drive: 'around', view: 'seat', seconds: 34 });
  const at = (voice, from, to) => most(voices[voice].course, from, to);
  check('rain drums on the roof', at('rain', 1, 6) > most(whole.course, 1, 6) - 6, [at('rain', 1, 6), most(whole.course, 1, 6)]);
  check('and is heard outside', at('rain', 8, 12) > most(whole.course, 8, 12) - 10, [at('rain', 8, 12), most(whole.course, 8, 12)]);
  check('the wipers knock', at('wipers', 28, 33) > -45, at('wipers', 28, 33));
  checkConsole(problems);
  await browser.close();
}

if (wanted('trail')) { // --------------------------------------------------- a 4x4 on the trails
  const { browser, page, problems } = await open(server.url, { ...START, query: 'manual&quality=low&vehicle=suv&weather=clear' });
  const ford = await hear(page, { drive: 'ford', view: 'seat', seconds: 28 });
  const at = (voice, from, to) => most(ford.voices[voice].course, from, to);
  const wades = ford.log.findIndex(({ water }) => water > 100) / 10;
  check('the vehicle drives through the creek', wades > 6 && wades < 26, wades);
  check('the creek is heard before one is in it, and louder there', at('creeks', 1, 3) > -60 && at('creeks', wades, wades + 2) > at('creeks', 1, 3) + 5, [at('creeks', 1, 3), at('creeks', wades, wades + 2)]);
  check('the front wheels splash as they drive in', at('trail', wades - 0.3, wades + 0.8) > at('trail', wades - 2, wades - 0.5) + 6, [at('trail', wades - 0.3, wades + 0.8), at('trail', wades - 2, wades - 0.5)]);
  check('the transfer case is heard when it changes over', at('levers', 2, 5) > most(ford.whole.course, 2, 5) - 14, [at('levers', 2, 5), most(ford.whole.course, 2, 5)]);
  check('nothing is louder than loudspeakers can play', ford.whole.peak < -0.5, ford.whole.peak);
  const switches = await hear(page, { drive: 'switches', view: 'seat' });
  const machines = (from, to) => most(switches.voices.machines.course, from, to);
  const engine = most(switches.voices.engine.course, 1, 9);
  const clunk = (from, to) => most(switches.voices.levers.course, from, to);
  check('so are four-wheel drive, the low range and the locker', clunk(2, 4.5) > engine - 20 && clunk(5, 8.5) > engine - 20 && clunk(9, 13) > engine - 20, [clunk(2, 4.5), clunk(5, 8.5), clunk(9, 13), engine]);
  check('nothing hums while all of it rests', machines(1, 9) < -80, machines(1, 9));
  check('air hisses out of the tires, and a compressor pumps it back', machines(15, 18) > engine - 16 && machines(31, 36) > engine - 8, [machines(15, 18), machines(31, 36), engine]);
  check('the winch is heard while it turns, and then no more', machines(47, 53) > engine - 6 && machines(55, 59) < -70, [machines(47, 53), machines(55, 59), engine]);
  checkConsole(problems);
  await browser.close();
}
finish(server);
