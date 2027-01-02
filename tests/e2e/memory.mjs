// Whether anything is left behind: changes picture quality and vehicle twenty times, also on a trail, and goes twice along the whole route, and then counts whether there is more on the graphics card and in the
// memory of the page than before. Also that nothing on the way has to wait for its shader, however far one drives.
//   node tests/e2e/memory.mjs [low|medium|high] [changes|route|trails ...]
// `trails` jumps between the trails and the highway, sets out on a trail against the clock, and hooks on the winch, twenty times each. Solid bodies in the physics are counted, too.
import { countOnly, lateShaders, memory, programs, watchMemory, watchShaders } from './card.mjs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';

const [quality = 'medium', ...asked] = process.argv.slice(2);
const wanted = asked.length ? asked : ['changes', 'route', 'trails'];
/** Metres between the places where the route is looked at. */
const STEP = 1200;
/** What may be more at the end than at the beginning, as a share: what is downloaded or put together a little earlier or later. */
const MORE = 0.04;

const server = await serve();
const { browser, page, problems } = await open(server.url, { width: 960, height: 540, query: `manual&quality=${quality}&vehicle=car&traffic=busy`, before: watchMemory });
await countOnly(page);
await page.evaluate(() => window.pch.resume());
const tools = await page.context().newCDPSession(page);
await tools.send('HeapProfiler.enable');

/** Goes to a place on the highway, or on a trail, waits until all is there, and paints a few frames, each of which has the shadows painted. */
const visit = (s, trail = null) => page.evaluate(async ([s, trail]) => {
  const g = window.pch;
  g.goTo(s, 1, false, undefined, g.section.byways.find(({ id }) => id === trail) ?? null);
  await window.inPage.arrive({ all: true });
  for (let k = 0; k < 6; k++) g.frame(1 / 60);
}, [s, trail]);
const held = async () => {
  // how many solid bodies there are depends on who is near, so nobody is on the road meanwhile
  await page.evaluate(() => window.pch.setTraffic('none'));
  // land that is out of sight is only given up after 25 seconds (Terrain.ts), and nobody knows how many of the last places are still waiting for that
  await page.evaluate(() => window.inPage.unpainted(async () => { for (let k = 0; k < 270; k++) { window.pch.frame(1 / 10); await window.inPage.wait(1); } }));
  await page.evaluate(() => { for (let k = 0; k < 3; k++) window.pch.frame(1 / 60); });
  for (let k = 0; k < 3; k++) await tools.send('HeapProfiler.collectGarbage');
  const { usedSize, backingStorageSize = 0 } = await tools.send('Runtime.getHeapUsage'); // objects, and the long lists of numbers that belong to them
  const { textures, renderbuffers, buffers, counts } = await memory(page);
  const counted = await page.evaluate(() => {
    const { renderer: { gl: { info: { memory: { geometries } } } }, physics: { world } } = window.pch;
    // vehicles of the traffic wait switched off until another one of their kind comes near (SolidTraffic.ts), and one more is made whenever there are too few of a kind: that is chance
    const solid = [], waiting = [];
    world.bodies.forEach((body) => (body.userData?.state === 'off' ? waiting : solid).push(body));
    window.pch.setTraffic('busy');
    return { geometries, bodies: solid.length, colliders: solid.reduce((sum, body) => sum + body.numColliders(), 0), waiting: waiting.length };
  });
  return { heap: (usedSize + backingStorageSize) / 2 ** 20, pictures: textures + renderbuffers, corners: buffers, textures: counts[0], buffers: counts[1], ...counted, shaders: (await programs(page)).length };
};
const tell = (h) => `${h.heap.toFixed(0)} MB of memory, ${h.pictures.toFixed(0)} MB in ${h.textures} textures, ${h.corners.toFixed(0)} MB in ${h.buffers} buffers, ${h.geometries} geometries, ${h.shaders} shaders, ${h.bodies} solid bodies of ${h.colliders} pieces and ${h.waiting} that wait`;
const compare = (what, before, after) => {
  console.log(`before: ${tell(before)}\nafter:  ${tell(after)}`);
  for (const [key, name, some] of [['heap', 'MB of memory', 6], ['pictures', 'MB of textures', 3], ['corners', 'MB of buffers', 4], ['textures', 'textures', 2], ['geometries', 'geometries', 6], ['shaders', 'shaders', 0], ['bodies', 'solid bodies', 0], ['colliders', 'pieces of them', 0], ['waiting', 'vehicles of the traffic waiting', 4]]) {
    const most = before[key] * (['shaders', 'bodies', 'colliders', 'waiting'].includes(key) ? 1 : 1 + MORE) + some;
    check(`${what}: ${after[key].toFixed(0)} ${name}, ${before[key].toFixed(0)} before`, after[key] <= most);
  }
};

if (wanted.includes('changes')) {
  const change = async ({ q, v, trail, s = 9300 }) => {
    await page.evaluate(async ([q, v]) => {
      window.pch.setQuality(q);
      await window.pch.setVehicle(v);
    }, [q, v]);
    await visit(s, trail);
  };
  const states = [
    { q: 'low', v: 'truck-full' }, { q: 'medium', v: 'car' }, { q: 'high', v: 'truck-empty' }, { q: 'low', v: 'suv', trail: 'steelhead-crossing', s: 470 }, { q: 'medium', v: 'open4x4', trail: 'condor-ladder', s: 544 },
    { q: 'low', v: 'supercar' },
  ];
  const home = { q: quality, v: 'car' };
  for (const state of [...states, home]) await change(state); // once round, so that whatever is kept on purpose is there
  const before = await held();
  for (let k = 0; k < 20; k++) await change(k === 19 ? home : states[k % states.length]);
  compare('after twenty changes', before, await held());
}

if (wanted.includes('route')) {
  await page.evaluate(async (q) => { window.pch.setQuality(q); await window.pch.setVehicle('car'); }, quality);
  await visit(1500);
  const length = await page.evaluate(() => window.pch.section.road.length);
  await watchShaders(page);
  const along = async () => {
    for (let s = 1500; s < length - 200; s += STEP) {
      await visit(s);
      const late = await lateShaders(page);
      if (late.length) check(`at ${s} m the page had to wait for shaders of ${late.join(', ')}`, false);
    }
    await visit(1500);
  };
  const fresh = await held();
  await along(); // bridges, the lighthouse and some plants only come when one gets near them, and stay
  const before = await held();
  console.log(`at the start:  ${tell(fresh)}`);
  await along();
  console.log(`${Math.round((length - 1700) / STEP)} places on ${(length / 1609.344).toFixed(1)} miles`);
  compare('after the whole route a second time', before, await held());
}

if (wanted.includes('trails')) {
  const PLACES = [[440, 'fog-meadow'], [8793], [690, 'condor-ladder'], [5250], [470, 'steelhead-crossing']];
  const TRAILS = ['fog-meadow', 'steelhead-crossing', 'condor-ladder'];
  const acts = {
    'twenty jumps between trails and highway': (k) => visit(...PLACES[k % PLACES.length]),
    'setting out on a trail against the clock twenty times': (k) => page.evaluate(async (id) => {
      const g = window.pch;
      g.modes.startTrail(id, g.there);
      await window.inPage.arrive({ all: true }); // or the land that is still on its way would not be the same each time
      for (let k = 0; k < 30; k++) g.frame(1 / 60);
      g.modes.stop();
    }, TRAILS[k % TRAILS.length]),
    'hooking on the winch and letting go twenty times': async () => {
      await visit(686, 'condor-ladder');
      const hooked = await page.evaluate(() => [1, 2].map(() => {
        for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { code: 'Backslash', bubbles: true }));
        for (let k = 0; k < 20; k++) window.pch.frame(1 / 60);
        return window.pch.vehicle.dash.offroad.winch.hooked;
      }));
      if (hooked.join() !== 'true,false') check('the key hooks on the winch, and lets go', false, hooked);
    },
  };
  await page.evaluate(async (q) => { window.pch.setQuality(q); await window.pch.setVehicle('open4x4'); }, quality);
  for (const [what, act] of Object.entries(acts)) {
    for (let k = 0; k < PLACES.length; k++) await act(k); // once round, so that whatever is kept on purpose is there
    await visit(9300);
    const before = await held();
    for (let k = 0; k < 20; k++) await act(k);
    await visit(9300);
    compare(`after ${what}`, before, await held());
  }
}
checkConsole(problems);
await browser.close();
finish(server);
