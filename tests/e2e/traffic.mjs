// The picture of the traffic: who is there, and with the right colors and lamps; what it costs, no matter how many there are; and that it is still there after everything that can happen to it.
//   node tests/e2e/traffic.mjs [folder for pictures] [low|medium|high|trouble|arriving ...]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { callsPerFrame, countOnly, lateShaders, watchShaders } from './card.mjs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';

const [folder = 'tests/output/traffic', ...asked] = process.argv.slice(2);
const wanted = asked.length ? asked : ['low', 'medium', 'high', 'trouble', 'arriving'];
mkdirSync(folder, { recursive: true });
/** What all vehicles together may add to a frame: draws, millions of triangles, and calls to the graphics card. A mirror takes part of the draws again. */
const MORE = { low: { draws: 4, triangles: 0.1, calls: 85 }, medium: { draws: 9, triangles: 0.2, calls: 125 }, high: { draws: 9, triangles: 0.2, calls: 125 } };
/** Megabytes that the shapes of all models may take there. */
const ROOM = 11;
/** From so many metres behind a vehicle, so many pixels of a small picture have to change when a lamp of it lights up. A motorcycle has one brake lamp, no bigger than a hand. */
const BEHIND = 12;
const CHANGES = (model) => (model === 'motorcycle' ? 5 : 8);
/** A straight stretch with nothing on it, metres along the route. */
const PLACE = 9300;

const server = await serve();

/** Puts functions into the page with which a test puts vehicles where it wants them: nobody drives. */
const stage = (page) => page.evaluate(async () => {
  const g = window.pch;
  const { poseOnRoad } = await import('/src/traffic/poseOnRoad.ts');
  const { position: { constructor: Vector3 }, quaternion: { constructor: Quaternion } } = g.camera;
  const { TRAFFIC_MODELS } = await import('/src/config/trafficModels.ts');
  let id = 0;
  window.traffic = {
    sizes: TRAFFIC_MODELS,
    /** Each is [model, metres ahead of the player, 1 in the same lane or -1 in the other one, what else is so with it]. */
    put(list) {
      const { s, direction } = g.where();
      this.all = list.map(([model, ahead, side, more = {}]) => {
        const v = {
          id: ++id, model, paint: 0xd9dbdb, plate: 100 + id, pulledBy: null, occupied: true, position: new Vector3(), quaternion: new Quaternion(), velocity: new Vector3(), speed: 0, spin: 0, steer: 0, roll: 0,
          pitch: 0, twist: 0, brake: false, reverse: false, signal: 'off', flash: false, lights: 'day', horn: false, rpm: 0, load: 0, presence: 1, ...more,
        };
        const way = side * direction;
        poseOnRoad(g.section.road, model, s + ahead * direction, way * 1.85, way, v.position, v.quaternion);
        return v;
      });
    },
    all: [],
    /** The whole road full of them, on both sides of the player. */
    many(count, from = -400, to = 800) {
      const models = ['suv', 'hatch', 'pickup', 'rv-c', 'motorcycle', 'box-truck', 'van', 'sedan2'];
      const paints = [0xd9dbdb, 0x1c3a5e, 0x4a4e52, 0x0a0b0d, 0x6b1110];
      this.put(Array.from({ length: count }, (_, k) => [models[k % models.length], from + ((to - from) * (k + 0.5)) / count, k % 2 ? 1 : -1, { paint: paints[k % paints.length], brake: k % 3 === 0 }])
        .filter(([, ahead, side]) => side < 0 || Math.abs(ahead) > 14));
    },
    /** So many frames without painting them. */
    frames: (count) => window.inPage.unpainted(() => { for (let k = 0; k < count; k++) g.frame(1 / 60); }),
  };
  // the game hands its own vehicles over in every frame
  const { world } = g;
  const update = world.update.bind(world);
  world.update = (...view) => { world.traffic = window.traffic.all; update(...view); };
});

async function play(quality, { width = 640, height = 360, before, query = '' } = {}) {
  const game = await open(server.url, { width, height, before, query: `manual&quality=${quality}&vehicle=car&traffic=normal${query}` });
  const { page } = game;
  await page.evaluate(async (s) => {
    const g = window.pch;
    g.resume();
    g.conditions.pace = 0;
    g.conditions.setTime(13);
    g.goTo(s, 1);
    await window.inPage.arrive({ all: true });
  }, PLACE);
  await page.evaluate(() => window.inPage.unpainted(async () => {
    for (let k = 0; k < 3000 && !window.pch.world.cars.models.complete; k++) { window.pch.frame(1 / 60); await window.inPage.wait(5); }
  }));
  await stage(page);
  return game;
}

/** Paints a frame, and gives the average color of a piece of it: places are shares of the width and of the height, from the left and from above. */
const colorAt = (page, places) => page.evaluate((places) => {
  const g = window.pch;
  for (let k = 0; k < 3; k++) g.frame(1 / 60);
  const px = window.inPage.pixels();
  const { drawingBufferWidth: w, drawingBufferHeight: h } = g.renderer.gl.getContext();
  return places.map(([x0, y0, x1, y1]) => {
    const sum = [0, 0, 0];
    let count = 0;
    for (let y = Math.round((1 - y1) * h); y < (1 - y0) * h; y++) for (let x = Math.round(x0 * w); x < x1 * w; x++, count++) for (let c = 0; c < 3; c++) sum[c] += px[4 * (y * w + x) + c];
    return sum.map((v) => Math.round(v / count));
  });
}, places);

/** The red of every pixel in a piece of the picture. On Low a lamp at this distance is one or two pixels high, and an average would not notice it. */
const redIn = (page, [x0, y0, x1, y1]) => page.evaluate(([x0, y0, x1, y1]) => {
  for (let k = 0; k < 3; k++) window.pch.frame(1 / 60);
  const px = window.inPage.pixels();
  const { drawingBufferWidth: w, drawingBufferHeight: h } = window.pch.renderer.gl.getContext();
  const list = [];
  for (let y = Math.floor((1 - y1) * h); y <= (1 - y0) * h; y++) for (let x = Math.floor(x0 * w); x <= x1 * w; x++) list.push(px[4 * (y * w + x)]);
  return list;
}, [x0, y0, x1, y1]);

/** Where a place on a vehicle is on the page, as shares of its width and height. */
const onPage = (page, index, at) => page.evaluate(([index, at]) => {
  const g = window.pch;
  const v = window.traffic.all[index];
  const p = g.camera.position.clone().set(...at).applyQuaternion(v.quaternion).add(v.position);
  p.x -= g.origin.x;
  p.z -= g.origin.z;
  p.project(g.camera);
  return [0.5 + 0.5 * p.x, 0.5 - 0.5 * p.y];
}, [index, at]);

for (const quality of wanted.filter((q) => q in MORE)) {
  const { page, browser, problems } = await play(quality);
  const say = (what, ok, detail) => check(`${quality}: ${what}`, ok, detail);

  // who is there, in which color, and with which lamps
  await page.evaluate(() => {
    const g = window.pch;
    g.cameras.mode = 'chase';
    window.traffic.put([['suv', 14, 1, { paint: 0x8a0808 }], ['suv', 20, -1, { paint: 0x0a2a90 }]]);
    window.traffic.frames(40);
  });
  const around = async (index, at, size = 0.012) => { const [x, y] = await onPage(page, index, at); return [x - size, y - size, x + size, y + size]; };
  const lens = await page.evaluate(() => window.pch.world.cars.models.look('suv').lenses.filter(({ kind, at }) => kind === 'brakelight' && at.x < -0.4).sort((a, b) => b.area - a.area)[0].at.toArray());
  const [back, other, brake, road] = [await around(0, [0.45, 0.8, -2.3]), await around(1, [0.3, 1, 2]), await around(0, lens), await around(0, [0, 0, -5])];
  const [red, blue, gray] = await colorAt(page, [back, other, road]);
  await page.screenshot({ path: join(folder, `${quality}-day.png`) });
  say('a red one ahead is red, and a blue one that comes is blue', red[0] > 1.6 * red[2] && blue[2] > 1.15 * blue[0], { red, blue });
  const off = await redIn(page, brake);
  const still = await redIn(page, brake);
  await page.evaluate(() => { window.traffic.all[0].brake = true; window.traffic.frames(10); });
  const on = await redIn(page, brake);
  const more = (list) => Math.max(...list.map((v, k) => v - off[k]));
  say(`its brake lamps light up: ${more(on)} of 255 brighter, and ${more(still)} while it does not brake`, more(on) > 50 && more(still) < 10, { off, on });
  await page.evaluate(() => { window.traffic.all = []; window.traffic.frames(10); });
  const [bare, same] = await colorAt(page, [back, road]);
  say('and without them there is only the road', Math.abs(bare[0] - bare[2]) < 60 && Math.abs(bare[0] - red[0]) + Math.abs(bare[1] - red[1]) + Math.abs(bare[2] - red[2]) > 25 && Math.abs(same[0] - gray[0]) < 60, { bare, red });

  if (quality === 'low') {
    // without real shadows only the shade below them darkens the road: as far as the body goes, and not where the middle between the axles would have it
    const ends = await page.evaluate(async () => {
      const g = window.pch;
      const { TRAFFIC_MODELS } = await import('/src/config/trafficModels.ts');
      const follow = g.cameras.update;
      const from = (height, z) => { const [v] = window.traffic.all; return g.camera.position.clone().set(0, height, z).applyQuaternion(v.quaternion).add(v.position); };
      /** The brightness of the road at the middle of the picture, seen from straight above. */
      const road = () => {
        for (let k = 0; k < 3; k++) g.frame(1 / 60);
        const { drawingBufferWidth: w, drawingBufferHeight: h } = g.renderer.gl.getContext();
        const px = window.inPage.pixels();
        let sum = 0;
        for (let y = -5; y < 5; y++) for (let x = -5; x < 5; x++) sum += px[4 * ((h / 2 + y) * w + w / 2 + x) + 1] / 100;
        return sum;
      };
      const all = {};
      for (const model of ['trailer-semi', 'rv-a', 'box-truck', 'bus']) {
        const { ahead, length } = TRAFFIC_MODELS[model];
        window.traffic.put([[model, 30, 1]]);
        for (const [end, z] of [['ahead', ahead + 1.3], ['behind', ahead - length - 1.3]]) {
          window.traffic.all[0].presence = 1;
          g.cameras.update = () => { g.look(from(6, z), from(0, z + 0.01)); };
          const there = road();
          window.traffic.all[0].presence = 0;
          all[`${end} ${model}`] = there / road();
        }
      }
      g.cameras.update = follow;
      window.traffic.all = [];
      window.traffic.frames(10);
      return all;
    });
    say('the shade below a long vehicle ends where the vehicle ends', Object.values(ends).every((share) => share > 0.9), ends);
  }

  // what it costs
  await watchShaders(page);
  await countOnly(page);
  for (const [name, hour, view] of [['by day', 13, 'chase'], ['by day from the seat', 13, 'seat'], ['at night from the seat', 22.75, 'seat']]) {
    await page.evaluate(([hour, view]) => { window.pch.conditions.setTime(hour); window.pch.cameras.mode = view; for (let k = 0; k < 120; k++) window.pch.frame(1 / 60); }, [hour, view]);
    /** The most draws and triangles of some frames, and calls on average. */
    const cost = async (count) => {
      const drawn = await page.evaluate((count) => {
        const g = window.pch;
        if (count) window.traffic.many(count);
        else window.traffic.all = [];
        const { mirrors, gl } = g.renderer;
        const { paint } = mirrors;
        for (let k = 0; k < 60; k++) g.frame(1 / 60);
        mirrors.paint = () => {};
        let [draws, triangles] = [0, 0];
        for (let k = 0; k < 12; k++) {
          g.frame(1 / 60);
          draws = Math.max(draws, gl.info.render.calls);
          triangles = Math.max(triangles, gl.info.render.triangles / 1e6);
        }
        mirrors.paint = paint;
        return { draws, triangles };
      }, count);
      return { ...drawn, calls: (await callsPerFrame(page)).reduce((sum, [, many]) => sum + many, 0) };
    };
    const [none, some, full] = [await cost(0), await cost(12), await cost(44)];
    const more = (all) => ({ draws: all.draws - none.draws, triangles: +(all.triangles - none.triangles).toFixed(3), calls: Math.round(all.calls - none.calls) });
    const [a, b] = [more(some), more(full)];
    const { draws, triangles, calls } = MORE[quality];
    say(`${name} 44 vehicles add ${b.draws} draws (limit ${draws}), ${b.triangles.toFixed(2)} M triangles (limit ${triangles}) and ${b.calls} calls (limit ${calls})`,
      b.draws <= draws && b.triangles <= triangles && b.calls <= calls, b);
    say(`${name} 12 of them take no fewer draws than 44: ${a.draws} and ${b.draws}`, b.draws - a.draws <= 1, { a, b });
  }
  const late = await lateShaders(page);
  say('no shader was asked for in the middle of the drive', !late.length, late);
  const room = await page.evaluate(() => { const { solid, glass } = window.pch.world.cars.models; return solid.size + glass.size; });
  say(`all models together take ${room.toFixed(1)} MB on the graphics card (limit ${ROOM})`, room <= ROOM);
  await countOnly(page, false);

  // whoever drives behind any of them has to see when it brakes, and which way it is going to turn
  for (const [name, hour] of [['by day', 13], ['at night', 22.75]]) {
    const seen = await page.evaluate(async ([hour, behind]) => {
      const g = window.pch;
      const { all } = window.traffic;
      g.conditions.setTime(hour);
      const own = g.cameras.update;
      const { s, direction } = g.where();
      const place = (ahead, up) => { const p = g.section.road.offset(s + ahead * direction, 1.85 * direction); return { x: p.x, y: p.y + up, z: p.z }; };
      g.cameras.update = () => g.look(place(20 - behind, 1.25), place(20, 1));
      const paint = async () => {
        await window.traffic.frames(6);
        g.frame(1 / 60);
        return window.inPage.pixels();
      };
      const list = {};
      for (const model of Object.keys(window.traffic.sizes)) {
        const { length, ahead } = window.traffic.sizes[model];
        const pictures = [];
        // always the same number, or it would have bands and words of another kind in every picture
        for (const more of [{}, {}, { brake: true }, { signal: 'left', flash: true }, { signal: 'right', flash: true }]) {
          window.traffic.put([[model, 20 + length - ahead, 1, { id: 1, plate: 7, lights: hour > 20 ? 'low' : 'off', ...more }]]);
          pictures.push(await paint());
        }
        // the vehicle is in the middle of the picture, and plants in the wind beside the road
        const { drawingBufferWidth: wide, drawingBufferHeight: high } = g.renderer.gl.getContext();
        const [none, ...others] = pictures;
        list[model] = others.map((px) => {
          let count = 0;
          for (let y = Math.round(0.2 * high); y < 0.8 * high; y++) {
            for (let x = Math.round(0.35 * wide); x < 0.65 * wide; x++) {
              const k = 4 * (y * wide + x);
              if (Math.abs(px[k] - none[k]) > 40 || Math.abs(px[k + 1] - none[k + 1]) > 40) count++;
            }
          }
          return count;
        });
      }
      g.cameras.update = own;
      window.traffic.all = all;
      return list;
    }, [hour, BEHIND]);
    const all = Object.entries(seen).map(([id, [still, ...lamps]]) => ({ id, still, least: Math.min(...lamps) })).sort((a, b) => a.least - b.least);
    const [{ id: model, least, still }] = all;
    say(`${name} one sees every kind brake and signal from ${BEHIND} m behind: ${least} pixels change at the least, for the ${model}, and ${still} of it without a reason`, all.every((one) => one.least >= CHANGES(one.id) && one.still < one.least / 4), seen);
  }

  checkConsole(problems, null, `${quality}: `);
  await browser.close();
}

/** How far two pictures differ below the sky, whose clouds drift, 0 to 255 on average. The second one is what is there now; without a first one it is only kept. */
const differs = (page, name, before = null) => page.evaluate(([name, before]) => {
  for (let k = 0; k < 3; k++) window.pch.frame(1 / 60);
  const all = window.inPage.pixels(); // from the lowest row on
  const now = all.subarray(0, all.length * 0.55);
  (window.kept ??= {})[name] = now;
  const then = before && window.kept[before];
  return then ? now.reduce((sum, v, k) => sum + Math.abs(v - then[k]), 0) / now.length : 0;
}, [name, before]);
/** Two vehicles right ahead, seen from behind: a good part of the picture. */
const two = (page) => page.evaluate(() => {
  window.pch.cameras.mode = 'hood';
  window.traffic.put([['suv', 9, 1, { paint: 0x8a0808 }], ['suv', 12, -1, { paint: 0x0a2a90 }]]);
  window.traffic.frames(60);
});

if (wanted.includes('trouble')) {
  // what can happen to the picture of the traffic: every time the two have to be there again, and look as before
  const { page, browser, problems } = await play('low');
  await two(page);
  await differs(page, 'two');
  await page.evaluate(() => { window.all = window.traffic.all; window.traffic.all = []; window.traffic.frames(10); });
  const gone = await differs(page, 'none', 'two');
  await page.evaluate(() => { window.traffic.all = window.all; window.traffic.frames(10); });
  const again = await differs(page, 'again', 'two');
  check('two vehicles right ahead are a good part of the picture', gone > 2 && again < gone / 5, { gone, again });

  const moved = await page.evaluate(() => {
    const g = window.pch;
    const before = g.origin.x;
    const own = g.simulate;
    g.simulate = () => {}; // or it would put the origin back at once
    g.origin.focus(before + 3000, g.origin.z);
    g.vehicle.present(1, 0);
    g.cameras.snap();
    window.traffic.frames(10);
    window.goOn = () => { g.simulate = own; };
    return g.origin.x - before;
  });
  const jumped = await differs(page, 'jumped', 'two');
  check(`they stay where they are when the origin of the scene jumps by ${moved} m`, Math.abs(moved) > 1000 && jumped < gone / 4, { jumped, gone });
  await page.evaluate(() => window.goOn());

  /** After a rebuilding everything has to be put back. */
  const back = async () => {
    await page.evaluate(async () => { await window.inPage.arrive({ all: true }); });
    await stage(page);
    await page.evaluate(() => { window.pch.conditions.setTime(13); });
    await two(page);
  };
  await page.evaluate(() => { window.pch.setQuality('medium'); });
  await back();
  const [red] = await colorAt(page, [[0.45, 0.4, 0.6, 0.6]]);
  const ready = await page.evaluate(() => window.pch.world.cars.models.complete);
  check('they are there at once in another picture quality', red[0] > 1.3 * red[2] && ready, { red, ready });
  await page.evaluate(() => { window.pch.setQuality('low'); });
  await back();
  const low = await differs(page, 'low', 'two');
  check('and as before in the first one', low < gone / 3, { low, gone });

  await page.evaluate(async () => {
    const g = window.pch;
    const stopper = g.renderer.gl.getContext().getExtension('WEBGL_lose_context');
    stopper.loseContext();
    await window.inPage.wait(300);
    for (let k = 0; k < 8; k++) g.frame(1 / 30);
    stopper.restoreContext();
    await window.inPage.wait(300);
  });
  await back();
  const lost = await differs(page, 'lost', 'two');
  await page.screenshot({ path: join(folder, 'after-the-card-was-lost.png') });
  check('they come back after the graphics card stopped', lost < gone / 3, { lost, gone });
  checkConsole(problems, /CONTEXT_LOST|Context Lost|Context Restored/i, 'trouble: ');
  await browser.close();

  // a browser that cannot draw many things with one call, as Firefox
  const plain = await play('low', { before: (page) => page.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype;
    const { getExtension, getSupportedExtensions } = proto;
    proto.getExtension = function (name) { return name === 'WEBGL_multi_draw' ? null : getExtension.call(this, name); };
    proto.getSupportedExtensions = function () { return getSupportedExtensions.call(this).filter((name) => name !== 'WEBGL_multi_draw'); };
  }) });
  await two(plain.page);
  const both = await plain.page.evaluate(() => ({ many: window.pch.renderer.gl.extensions.has('WEBGL_multi_draw') }));
  const [one] = await colorAt(plain.page, [[0.45, 0.4, 0.6, 0.6]]);
  await plain.page.screenshot({ path: join(folder, 'one-by-one.png') });
  check('a browser that draws them one by one shows the same', !both.many && one[0] > 1.3 * one[2], { one, both });
  await countOnly(plain.page);
  const empty = await plain.page.evaluate(async () => {
    const g = window.pch;
    window.traffic.many(44);
    await window.traffic.frames(30);
    const card = g.renderer.gl.getContext();
    const own = card.drawElements;
    let [all, none] = [0, 0];
    card.drawElements = (mode, count, ...rest) => { all++; if (!count) none++; return own.call(card, mode, count, ...rest); };
    g.frame(1 / 60);
    card.drawElements = own;
    return { all, none };
  });
  check('and does not draw those that are out of view', empty.none === 0 && empty.all > 0, empty);
  checkConsole(plain.problems, /WEBGL_multi_draw extension not supported/, 'one by one: ');
  await plain.browser.close();

  // a file that is missing, and one that is no model
  const said = [];
  const broken = await play('low', { before: async (page) => {
    await page.route('**/models/traffic/suv.glb', (route) => route.fulfill({ status: 200, body: 'this is no model' }));
    await page.route('**/models/traffic/hatch.glb', (route) => route.fulfill({ status: 404, body: '' }));
  } });
  broken.page.on('console', (m) => said.push(m.text()));
  await two(broken.page);
  const [box] = await colorAt(broken.page, [[0.45, 0.4, 0.6, 0.6]]);
  await broken.page.screenshot({ path: join(folder, 'broken.png') });
  const told = await broken.page.evaluate(() => document.querySelector('#ui').textContent);
  check('a model that cannot be read is a plain shape in the same color, and the game goes on', box[0] > 1.3 * box[2], box);
  check('and the player is told which file it is', broken.problems.some((p) => p.includes('suv.glb')) || told.includes('suv.glb'), broken.problems.slice(0, 3));
  await broken.browser.close();
}

if (wanted.includes('arriving')) {
  // The models of the traffic come late, and three files make trouble: one never comes, one is refused by the host, and one is no model. Nobody waits for them, and nobody sees a plain box while something better may
  // still come
  let asked = 0;
  let release;
  const late = new Promise((r) => { release = r; });
  const { page, browser, problems } = await open(server.url, { width: 640, height: 360, ui: true, patient: true, query: 'manual&quality=low&vehicle=car&traffic=full', before: (p) => p.route('**/models/traffic/*', async (route) => {
    asked++;
    await late;
    const file = route.request().url();
    if (file.includes('hatch')) return; // no answer at all
    if (file.includes('sedan2')) await route.fulfill({ status: 403, body: '' });
    else if (file.includes('motorcycle')) await route.fulfill({ status: 200, body: 'this is no model' });
    else await route.continue();
  }) });
  check('no model of the traffic is asked for before the first picture', asked === 0, asked);
  const early = await page.evaluate(() => window.inPage.unpainted(async () => {
    const g = window.pch;
    window.said = [];
    const { toast } = g.ui;
    g.ui.toast = (text, ...more) => { window.said.push(text); toast.call(g.ui, text, ...more); };
    g.start(g.landmarks[1].id, 1);
    await window.inPage.arrive();
    g.setAutodrive(true);
    for (let k = 0; k < 120; k++) { g.frame(1 / 60); await window.inPage.wait(3); }
    return { state: g.state, moves: g.vehicle.speed > 1, there: g.traffic.vehicles.length };
  }));
  check('the drive begins without them, on an empty road', early.state === 'driving' && early.moves && !early.there && asked > 0, { ...early, asked });
  release();
  const seen = await page.evaluate(() => window.inPage.unpainted(async () => {
    const g = window.pch;
    const { models } = g.world.cars;
    const seen = { boxes: [], early: [], appeared: Infinity, looks: 0 };
    const known = new Set();
    const since = performance.now();
    for (let calm = 0; calm < 120 && performance.now() - since < 240000; calm = models.looks.size >= 14 && !models.arrived ? calm + 1 : 0) {
      g.frame(1 / 60);
      const { x, z } = g.camera.position;
      for (const v of g.traffic.vehicles) {
        if (!known.has(v)) seen.appeared = Math.min(seen.appeared, Math.hypot(v.position.x - g.origin.toMapX(x), v.position.z - g.origin.toMapZ(z)));
        known.add(v);
        if (!models.ready(v.model) && !seen.early.includes(v.model)) seen.early.push(v.model);
      }
      for (const model of models.boxes.keys()) if (!seen.boxes.includes(model)) seen.boxes.push(model);
      await window.inPage.wait(8);
    }
    return { ...seen, looks: models.looks.size, vehicles: known.size, said: window.said, seconds: Math.round((performance.now() - since) / 1000) };
  }));
  check('three files that make trouble keep none of the other 14 away', seen.looks === 14, seen);
  check(`then others come, the nearest of them ${Math.round(seen.appeared)} m away`, seen.vehicles > 0 && seen.appeared > 240, seen);
  check('nobody comes whose picture may still arrive, and only a motorcycle, which is like nothing else, may be a plain shape', !seen.early.length && seen.boxes.every((model) => model === 'motorcycle'), seen);
  check('and the player is told once about each file that is broken, and not about the internet', seen.said.filter((text) => /sedan2|motorcycle/.test(text)).length === 2 && !seen.said.some((text) => /internet/.test(text)), seen.said);
  const many = await page.evaluate(() => window.inPage.unpainted(async () => {
    window.pch.setTraffic('full');
    for (let k = 0; k < 30; k++) window.pch.frame(1 / 60);
    const { vehicles } = window.pch.traffic;
    return { count: vehicles.length, kinds: new Set(vehicles.map(({ model }) => model)).size };
  }));
  check(`a road that is filled anew is full at once: ${many.count} vehicles of ${many.kinds} kinds`, many.count > 20 && many.kinds > 5, many);
  checkConsole(problems, /motorcycle|sedan2|403|GLB/, 'arriving: ');
  await browser.close();
}
finish(server);
