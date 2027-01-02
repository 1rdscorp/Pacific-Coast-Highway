// Counts what a picture quality asks of a computer, and compares it with what is allowed. Nearly none of these numbers depends on the computer that runs the test, so they show at once when
// a change makes the game heavier. Only the time of the script does.
//   node tests/e2e/budget.mjs [low|medium|high] [part ...]
// The parts can run at the same time, each with a PORT and a VITE_CACHE of its own:
//   car, supercar, truck-full   what the graphics card has to draw by day, in every view of this vehicle, whose mirrors show the world a second time
//   suv, open4x4      the same for the 4x4s, and on each of the three trails too, where the ground is finest, in a ford, among rocks and under trees; and that a trail needs no shader that the highway does not
//   skies             the same at night with lamps, in fog and in rain, for the three that stay on the road; and that nothing has to wait for a shader after the start
//   trail-skies       all of that for the 4x4s on the trails
//   start             what is downloaded until one can drive, what the card has to hold, and how many textures each shader reads; and that no shader is made in the middle of painting
//                     when a player starts the game, on the highway or on a trail
//   drive             how long the script works on a frame while auto-drive drives, how often it calls the graphics card for it, and how much garbage it leaves
//   trail-drive       the same for the 4x4s on the easy trail, up to its first ford and through it
// All of that with as much traffic on the road as there can be.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { asJson } from '../../tools/share/pack.mjs';
import { callsPerFrame, countOnly, garbage, lateShaders, makeBeside, memory, programs, TEXTURES, watchMemory, watchShaders, watchStart } from './card.mjs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';

const PUBLIC = fileURLToPath(new URL('../../public', import.meta.url));
const PARTS = ['car', 'supercar', 'truck-full', 'suv', 'open4x4', 'skies', 'trail-skies', 'start', 'drive', 'trail-drive'];
const OFF_ROAD = ['suv', 'open4x4'];
const [quality = 'high', ...asked] = process.argv.slice(2);
const wanted = asked.length ? asked : PARTS;

/**
 * Most draw calls and millions of triangles per frame, shadows included, and how much more a frame may take that also paints a mirror
 * (on High two of the four). The player's car alone has 0.06 million triangles, the truck with its trailer 0.14, and from Medium on both
 * are drawn again for the shadows. `seat` is how many draw calls the mirrors may add to a frame on average for the driver, who has them in
 * sight all the time, and `behind` the same for whoever follows the vehicle and sees them small.
 * `download` is megabytes until one can drive, without the code of the game; `card` megabytes on the graphics card at 1920 x 1080: pictures and textures, and the corners of all triangles.
 * `traffic` is megabytes for all models of the traffic, which are only asked for when all that is there: nobody has to wait for them. The first number is what a player of the normal version downloads, the
 * second one what comes over the line in the page for sharing, where the models are packed (tools/share/pack.mjs).
 * The models of the traffic take 10 of the megabytes for corners.
 * `calls` is how often the script calls the graphics card for a frame on average, and `script` milliseconds of processor time for a frame, on average and for one frame in a hundred, on a server of
 * 2.1 GHz that has nothing else to do. Those limits are about a sixth above what was measured, because the time is not known any better than that.
 * 0.8 of these milliseconds are for traffic and sound: 0.1 for the drivers, 0.1 for solid bodies, 0.4 for the picture, 0.2 for the sound.
 */
const LIMITS = {
  low: { frame: [185, 0.75], mirrors: [90, 0.5], seat: 60, behind: 3.5, download: 25, traffic: [3.1, 1.7], card: [200, 33], programs: 90, calls: 1950, script: [5.4, 10] },
  medium: { frame: [430, 3.8], mirrors: [120, 1.0], seat: 90, behind: 5, download: 32, traffic: [3.1, 1.7], card: [440, 75], programs: 125, calls: 3000, script: [8, 14] },
  high: { frame: [620, 7], mirrors: [260, 2.4], seat: 200, behind: 6, download: 32, traffic: [3.1, 1.7], card: [720, 100], programs: 125, calls: 4300, script: [11.3, 21] },
};
/**
 * The same as `frame` for the shadow picture of the cabin, which is painted again in every frame of a bend while the camera is near: cabin, steering wheel, and the picture that closes its gaps. In the open
 * 4x4 one sees who sits at the wheel, and he throws a shadow there, too.
 */
const SUN = [3, 0.1];
const SUN_IN = { open4x4: [4, 0.1] };
/**
 * Most kilobytes that are made for a frame and thrown away: by everything in src/traffic; and by the vehicle, the ground under it and the physics engine together (src/vehicles, src/map and src/physics), on the
 * highway and on a trail. The browser has to clean that up, and that takes time every now and then. Hardly any line there makes an object on purpose. What is counted are mostly numbers that go from one
 * function to another, and it differs by up to a third from one run to the next, so this only notices when it has become a lot more.
 */
const GARBAGE = { traffic: 75, highway: 750, trail: 450 };
/** Distance along the route, and which way the vehicle faces. 8,793 m, southbound, is the heaviest place that was found for the car. */
const PLACES = [[1500, 1], [5250, 1], [7450, 1], [8793, 1], [8800, -1], [10500, 1], [12100, 1], [13000, 1], [13550, -1], [15300, 1], [17500, 1], [18500, 1], [21500, -1]];
/** Those where the 4x4s are looked at: the heaviest, and the one with the lighthouse, which one sees from some trails, too. */
const FOR_4X4S = [PLACES[3], PLACES.at(-1)];
/** The same along the trails: a meadow and its ford, the river, rocks and ledges under trees, the steepest ledges, and the crest with a view of everything. */
const ON_TRAILS = [[900, 1, 'fog-meadow'], [1925, 1, 'fog-meadow'], [455, 1, 'steelhead-crossing'], [540, 1, 'steelhead-crossing'], [1230, 1, 'steelhead-crossing'], [500, 1, 'condor-ladder'], [690, 1, 'condor-ladder'], [1120, 1, 'condor-ladder']];
/** Those where the other skies are looked at: a road cut, a bridge, a place high above the sea, and the lighthouse. */
const UNDER_SKIES = [[8793, 1], [13000, 1], [15300, 1], [21500, -1]];
/** And for the 4x4s: the heaviest place of the highway, a ford, the river, rocks under trees, and the crest. */
const TRAILS_UNDER_SKIES = [[8793, 1], [1925, 1, 'fog-meadow'], [455, 1, 'steelhead-crossing'], [690, 1, 'condor-ladder'], [1120, 1, 'condor-ladder']];
/** Hour, weather, and which lamps the driver has switched on. By themselves they are on in the dark, in fog and in rain. */
const SKIES = {
  'clear day': [13, 'clear'], sunset: [20.2, 'clear'], night: [22.75, 'clear'], 'high beams': [22.75, 'clear', 'high'], fog: [13, 'fog'], 'fog at night': [22.75, 'fog'],
  rain: [13, 'rain'], 'rain at night': [22.75, 'rain'],
};

/**
 * What the views are called here. All round the vehicle is counted from the place where that view begins, and from where one has the mirrors on the doors of the car
 * right ahead.
 */
const VIEWS = {
  hood: 'from the hood', chase: 'from behind', chaseBacking: 'backing up', seat: 'from the seat', seatLeft: 'to the left', seatRight: 'to the right',
  orbit: 'all round', orbitClose: 'close behind',
};
/** Behind the truck the page shows its mirrors while it backs up. Close behind its trailer one does not see them. */
const ONLY_FOR = { chaseBacking: 'truck-full', orbitClose: 'car' };
/** From the seat the driver also looks at the mirrors on the doors: so far to the left, radians. */
const GLANCES = { seatLeft: 0.8, seatRight: -1 };

const limits = LIMITS[quality];
const server = await serve();
const say = (fits, text) => check(`${quality}: ${text}`, fits);
const compare = (what, views, [mostCalls, mostTriangles]) => {
  const calls = Math.max(...views.map((v) => v.calls));
  const triangles = Math.max(...views.map((v) => v.triangles));
  say(calls <= mostCalls && triangles <= mostTriangles, `${what} at most ${calls} draws (limit ${mostCalls}) and ${triangles.toFixed(2)} M triangles (limit ${mostTriangles})`);
};

/** Opens the game, and puts into the page what all parts need. */
async function play({ vehicle = 'car', width = 960, height = 540, before } = {}) {
  const game = await open(server.url, { width, height, query: `manual&quality=${quality}&vehicle=${vehicle}&traffic=full`, before });
  const { page } = game;
  await countOnly(page);
  await page.evaluate(() => {
    const g = window.pch;
    const { mirrors, gl } = g.renderer;
    const draw = g.renderer.render.bind(g.renderer);
    const cost = (paint) => {
      gl.info.reset();
      paint();
      return { calls: gl.info.render.calls, triangles: gl.info.render.triangles / 1e6 };
    };
    window.budget = {
      /** Goes to a place, and waits until all is there that belongs there, the models of the traffic too. */
      async arrive(s, way, trail) {
        g.goTo(s, way, false, undefined, g.section.byways.find(({ id }) => id === trail) ?? null);
        await window.inPage.arrive({ all: true });
        await window.inPage.unpainted(async () => { while (!g.world.cars.models.complete) { g.frame(1 / 60); await window.inPage.wait(3); } });
      },
      look(name, glances) {
        const mode = name.replace(/[A-Z].*/, '');
        const { stands } = g.cameras.orbit; // where that camera was left
        stands.clear();
        g.renderer.render = () => {};
        g.cameras.mode = mode;
        g.frame(1 / 60);
        if (name === 'orbitClose') for (const stand of stands.values()) Object.assign(stand, { round: 2.8, above: 0.12, far: 3.2 });
        g.cameras.snap();
        // The page is hidden here, and with it its mirrors: so tell the renderer that they are there. In the seat one looks at those of the model.
        const panels = g.vehicle.views.panels && ['hood', 'chaseBacking'].includes(name) ? g.ui.mirrors.places : null;
        for (let k = 0; k < 10; k++) g.frame(1 / 60);
        if (name in glances) g.camera.rotateOnWorldAxis(g.camera.up, glances[name]);
        mirrors.panels = panels;
        let slowest = 0;
        for (let k = 0, ready = 0; k < 60 || (k < 600 && ready < 12); k++) { // small glass has its turn once in many frames
          const behind = mirrors.behind(g.camera);
          if (behind) ready++;
          else if (k >= 60) continue;
          const t = performance.now();
          g.world.update(g.camera, 0.016, behind);
          slowest = Math.max(slowest, performance.now() - t);
        }
        delete g.renderer.render;
        return slowest;
      },
      /**
       * A frame without its mirrors: the most of twelve in a row, because sky, clouds, shade and fog take turns of four frames, and on Low the sky needs three turns, one of which may take a draw
       * more. What is painted once does not count.
       */
      frame() {
        mirrors.paint = () => {};
        const main = () => cost(() => draw(g.scene, g.camera));
        const most = (before) => {
          const frames = Array.from({ length: 12 }, () => { before(); return main(); });
          return { calls: Math.max(...frames.map((f) => f.calls)), triangles: Math.max(...frames.map((f) => f.triangles)) };
        };
        main();
        const plain = most(() => {});
        const bend = most(() => g.renderer.cabinSun.forget()); // where the sun moves round the cabin
        delete mirrors.paint;
        return { ...plain, sun: { calls: bend.calls - plain.calls, triangles: bend.triangles - plain.triangles } };
      },
      /** The pictures in the mirrors alone, until each one in sight has had its turn a few times. */
      mirrors() {
        const pictures = () => cost(() => { for (const when of ['before', 'after']) g.renderer.paintMirrors(g.scene, g.camera, g.world, when); });
        for (let k = 0; k < 4; k++) pictures(); // the first ones, which may come all at once, do not count
        const frames = [];
        for (let k = 0, painted = 0; k < 600 && painted < 12; k++) {
          frames.push(pictures());
          if (frames.at(-1).calls) painted++;
        }
        const calls = frames.map((f) => f.calls);
        if (!Math.max(...calls)) return null;
        return { calls: Math.max(...calls), triangles: Math.max(...frames.map((f) => f.triangles)), average: calls.reduce((sum, n) => sum + n) / frames.length };
      },
      async sky(hour, weather, beams = 'low') {
        g.conditions.setWeather(weather, true);
        g.conditions.setTime(hour);
        g.conditions.pace = 0;
        for (let k = 0; k < 90; k++) {
          g.frame(1 / 60);
          if (k % 10 === 0) await new Promise((r) => setTimeout(r, 2));
        }
        if (beams === 'high') g.outdoors.press('highBeams');
      },
    };
    g.resume();
  });
  return game;
}
const close = async ({ browser, problems }) => {
  checkConsole(problems, null, `${quality}: `);
  await browser.close();
};

/** By day in clear weather: every view of a vehicle, in many places. */
async function views(vehicle, places) {
  const game = await play({ vehicle });
  const names = Object.keys(VIEWS).filter((view) => (ONLY_FOR[view] ?? vehicle) === vehicle);
  const rows = [];
  let known = null;
  for (const [s, way, trail = ''] of places) {
    if (trail) known ??= new Set((await programs(game.page)).map(({ key }) => key)); // what the highway needs, so that one sees what the trails need besides
    const row = await game.page.evaluate(async ([s, way, names, glances, trail]) => {
      const { budget } = window;
      await budget.arrive(s, way, trail);
      return names.map((mode) => {
        const slowest = budget.look(mode, glances);
        const frame = budget.frame();
        return { mode, slowest, ...frame, more: budget.mirrors() };
      });
    }, [s, way, names, GLANCES, trail]);
    rows.push(...row);
    console.log(`${vehicle.padEnd(10)} ${trail} s ${String(s).padStart(5)}   slowest update ${Math.max(...row.map((r) => r.slowest)).toFixed(1)} ms`);
    for (const { mode, calls, triangles, more } of row) {
      console.log(`             ${VIEWS[mode].padEnd(13)} ${String(calls).padStart(3)} draws ${triangles.toFixed(2)} M triangles`
        + (more ? `, with a mirror up to ${more.calls} and ${more.triangles.toFixed(2)} M more, ${more.average.toFixed(1)} draws on average` : ''));
    }
  }
  for (const mode of names) compare(`${vehicle}: ${VIEWS[mode]} a frame takes`, rows.filter((r) => r.mode === mode), limits.frame);
  compare(`${vehicle}: in a bend the sun in the cabin adds`, rows.map((r) => r.sun), SUN_IN[vehicle] ?? SUN);
  const withMirrors = rows.filter((r) => r.more);
  compare(`${vehicle}: a mirror adds`, withMirrors.map((r) => r.more), limits.mirrors);
  for (const [limit, where, views] of [['seat', 'from the seat', /^seat/], ['behind', 'from behind', /^chase$/]]) {
    const average = Math.max(...rows.map((r) => (views.test(r.mode) && r.more?.average) || 0));
    say(average <= limits[limit], `${vehicle}: ${where} all mirrors together add ${average.toFixed(1)} draws to a frame on average (limit ${limits[limit]})`);
  }
  if (known) {
    const more = (await programs(game.page)).filter(({ key }) => !known.has(key)).map(({ name }) => name);
    say(!more.length, `${vehicle}: on trails there is no shader that the highway does not need${more.length ? `, but for ${more.join(', ')}` : ''}`);
  }
  const share = withMirrors.reduce((sum, r) => sum + r.more.average / r.calls, 0) / withMirrors.length;
  console.log(`On average a frame with a mirror has ${Math.round(100 * share)}% more draws than one without`);
  await close(game);
}

/** Every hour and weather, from behind and from the seat. Whatever they need has to be there from the start. */
async function skies(vehicles, places) {
  const game = await play();
  const { page } = game;
  const rows = [];
  let shaders = 0, begun = false;
  await watchShaders(page);
  for (const vehicle of vehicles) {
    await page.evaluate((id) => window.pch.setVehicle(id), vehicle);
    for (const [s, way, trail = ''] of places) {
      await page.evaluate((place) => window.budget.arrive(...place), [s, way, trail]);
      for (const [name, sky] of Object.entries(SKIES)) {
        const row = await page.evaluate(async ([sky, glances]) => {
          const { budget } = window;
          await budget.sky(...sky);
          return ['chase', 'seat'].map((mode) => {
            budget.look(mode, glances);
            return { mode, ...budget.frame() };
          });
        }, [sky, GLANCES]);
        rows.push(...row.map((r) => ({ ...r, name })));
        const late = await lateShaders(page);
        if (begun && late.length) say(false, `${vehicle}, ${trail} s ${s}, ${name}: the page had to wait for shaders of ${late.join(', ')}`);
        begun = true; // before that all is new, also what is painted only once
        const made = await programs(page);
        shaders = Math.max(shaders, made.length);
        console.log(`${vehicle.padEnd(10)} ${trail} s ${String(s).padStart(5)} ${name.padEnd(14)} ${row.map(({ mode, calls, triangles }) => `${VIEWS[mode]} ${calls} draws ${triangles.toFixed(2)} M triangles`).join(', ')}, ${made.length} shaders`);
      }
    }
  }
  for (const name of Object.keys(SKIES)) compare(`${name}: a frame takes`, rows.filter((r) => r.name === name), limits.frame);
  say(shaders <= limits.programs, `${shaders} shaders (limit ${limits.programs})`);
  await close(game);
}

/** What comes over the line before one can drive, and what lies on the graphics card then. */
async function start() {
  const files = [];
  const game = await play({
    width: 1920, height: 1080,
    before: async (page) => {
      await watchMemory(page);
      page.on('requestfinished', (request) => {
        const name = decodeURIComponent(new URL(request.url()).pathname);
        const file = join(PUBLIC, name);
        files.push([name, name !== '/' && existsSync(file) ? statSync(file).size : null]);
      });
    },
  });
  const { page } = game;
  const isTraffic = ([name]) => name.startsWith('/models/traffic/');
  const early = files.filter(isTraffic).length;
  await page.evaluate(async () => {
    const g = window.pch;
    await window.budget.arrive(g.landmarks[0].start, 1);
    for (let k = 0; k < 40; k++) g.frame(1 / 60);
  });
  const cars = files.filter(isTraffic);
  const others = cars.reduce((sum, [, bytes]) => sum + bytes / 1e6, 0);
  const packed = cars.reduce((sum, [name]) => sum + asJson(name, readFileSync(join(PUBLIC, name))).length / 1e6, 0);
  say(!early && others > 0 && others <= limits.traffic[0] && packed <= limits.traffic[1],
    `${others.toFixed(2)} MB of models for the traffic (limit ${limits.traffic[0]}), ${packed.toFixed(2)} MB in the page for sharing (limit ${limits.traffic[1]}), and none of them before the first picture${early ? `, except ${early}` : ''}`);
  // Every file counts once: who asks for it again gets what the browser has kept. The rest is the code of the game, which is another matter: `npm run build` tells how much that is
  const data = [...new Map(files)].filter((file) => file[1] !== null && !isTraffic(file));
  const kinds = new Map();
  for (const [name, bytes] of data) {
    const kind = name.split('/')[1];
    kinds.set(kind, (kinds.get(kind) ?? 0) + bytes / 1e6);
  }
  const total = [...kinds.values()].reduce((sum, v) => sum + v, 0);
  console.log([...kinds].sort((a, b) => b[1] - a[1]).map(([kind, mb]) => `${kind} ${mb.toFixed(1)} MB`).join(', '));
  for (const [name, bytes] of data.filter(([name]) => !name.startsWith('/maps/')).sort((a, b) => b[1] - a[1]).slice(0, 15)) console.log(`  ${(bytes / 1e6).toFixed(2).padStart(6)} MB ${name}`);
  say(total <= limits.download, `${total.toFixed(1)} MB are downloaded until one can drive (limit ${limits.download})`);
  const { textures, renderbuffers, buffers, counts, unknown } = await memory(page);
  if (unknown.length) console.log(`Formats that this test does not know, counted as 4 bytes: ${unknown.join(', ')}`);
  say(textures + renderbuffers <= limits.card[0], `${(textures + renderbuffers).toFixed(0)} MB of pictures and textures on the card at 1920 x 1080 (limit ${limits.card[0]}): ${textures.toFixed(0)} in ${counts[0]} textures, ${renderbuffers.toFixed(0)} for smooth edges`);
  say(buffers <= limits.card[1], `${buffers.toFixed(0)} MB for the corners of triangles (limit ${limits.card[1]})`);
  const made = await programs(page);
  const most = [...made].sort((a, b) => b.textures - a.textures);
  console.log(`Textures in one shader: ${most.slice(0, 10).map(({ name, textures: n }) => `${name} ${n}`).join(', ')}`);
  const names = Object.entries(Object.groupBy(made, ({ name }) => name)).sort((a, b) => b[1].length - a[1].length);
  console.log(`${made.length} shaders: ${names.map(([name, { length }]) => (length > 1 ? `${length} ${name}` : name)).join(', ')}`);
  say(most[0].textures <= TEXTURES, `no shader reads more than ${most[0].textures} textures (limit ${TEXTURES})`);
  const clock = await page.evaluate(async () => {
    const g = window.pch;
    const { clock: { parts }, gl } = g.renderer;
    if (!gl.getContext().getExtension('EXT_disjoint_timer_query_webgl2')) return null;
    for (const t0 = performance.now(); !parts.size && performance.now() - t0 < 60000; await new Promise((r) => setTimeout(r, 50))) g.frame(1 / 60); // its answers come late
    return [...parts.keys()];
  });
  if (clock) say(['sky', 'sea', 'cabin', 'mirrors', 'world', 'glow', 'film'].every((part) => clock.includes(part)), `the clock of the graphics card tells about ${clock.join(', ') || 'nothing'}`);
  else console.log('This browser does not tell how long the graphics card works, so nobody has tried the clock of the card here');
  await close(game);
  await begin('car', 'garrapata-creek');
  await begin('suv', 'condor-ladder');
}

/** The start as a player has it, and then another one from that landmark or trail. Here the game runs by itself: it paints as soon as it thinks that it can, while models are still arriving. */
async function begin(vehicle, where) {
  const before = async (page) => { await watchStart(page); await makeBeside(page); };
  const game = await open(server.url, { width: 480, height: 270, ui: true, query: `quality=${quality}&vehicle=${vehicle}&time=13`, before });
  const { page } = game;
  await countOnly(page);
  const calm = () => page.waitForFunction(() => { const g = window.pch; return g.world?.finished && !g.renderer.waiting && !g.renderer.growing; });
  /** The game goes on for so many frames. */
  const frames = (many) => page.evaluate((many) => new Promise((done) => { const next = () => (many-- > 0 ? requestAnimationFrame(next) : done()); next(); }), many);
  await calm();
  await frames(20);
  await page.evaluate((where) => window.pch.start(where), where);
  await calm();
  for (const view of ['chase', 'seat', 'hood']) {
    await page.evaluate((view) => { window.pch.cameras.mode = view; }, view);
    await frames(20);
  }
  const late = await lateShaders(page);
  const own = late.filter((name) => !name.startsWith('PMREM')); // for the photo of the sky, which three.js keeps to itself
  const all = await programs(page);
  say(!own.length && all.length > 50, `when a player starts the game, ${vehicle}, ${where}, none of its ${all.length} shaders is made in the middle of painting${own.length ? `, except ${own.join(', ')}` : ''}`);
  await close(game);
}

/** Milliseconds that `yard` below takes on such a server. A computer that is busy with other things takes longer for the same work, and so much longer it also takes for a frame. */
const YARD = 3;
/** So many frames are measured between two looks at how fast the computer is now. */
const STRETCH = 20;
/** Where that is done, and under which sky: auto-drive begins ten seconds before. */
const DRIVEN = [[8300, 'clear day'], [12700, 'rain at night']];
/** On the easy trail it wades through the first ford at the end, and through the second one. */
const DRIVEN_ON_TRAILS = [[415, 'clear day', 'fog-meadow'], [1880, 'rain at night', 'fog-meadow']];

/**
 * The time of the processor for one frame after the other, while each of them drives through places with much to build, and how often the graphics card is called. Waiting for others does not count,
 * and slowness that comes from them is taken out as well as one can.
 */
async function drive(vehicles, places, where) {
  const all = [];
  const yards = [];
  let most = 0;
  let waste = 0;
  let own = 0;
  for (const vehicle of vehicles) {
    const game = await play({ vehicle });
    const { page } = game;
    const clock = await page.context().newCDPSession(page);
    await clock.send('Performance.enable', { timeDomain: 'threadTicks' });
    const spent = async () => (await clock.send('Performance.getMetrics')).metrics.find(({ name }) => name === 'TaskDuration').value * 1000;
    const took = async (work) => {
      const before = await spent();
      await work();
      return (await spent()) - before;
    };
    await page.evaluate(() => {
      // what a frame is made of: many objects, small functions, lists of numbers, names
      const parts = Array.from({ length: 3000 }, (_, k) => ({ on: k % 7 > 0, m: Float32Array.from({ length: 16 }, (_, i) => Math.sin(k + i)), at: { x: k, y: 1, z: -k } }));
      const names = new Map(parts.map((part, k) => [`part ${k}`, part]));
      const out = new Float32Array(16);
      const multiply = (a, b) => {
        for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) out[i * 4 + j] = a[j] * b[i * 4] + a[4 + j] * b[i * 4 + 1] + a[8 + j] * b[i * 4 + 2] + a[12 + j] * b[i * 4 + 3];
      };
      window.budget.yard = () => {
        for (let round = 0; round < 12; round++) {
          for (let k = 0; k < parts.length; k++) {
            if (!parts[k].on) continue;
            multiply(parts[k].m, parts[(k * 31) % parts.length].m);
            parts[k].at.x += out[5] * 1e-9;
          }
          for (let k = 0; k < 600; k++) parts[k].at.y = names.get(`part ${(k * 17) % parts.length}`).at.y;
        }
      };
      for (let k = 0; k < 20; k++) window.budget.yard();
    });
    const yard = () => took(() => page.evaluate(() => window.budget.yard()));
    const times = [];
    for (const [s, sky, trail = ''] of places) {
      await page.evaluate(async ([s, sky, trail]) => {
        const g = window.pch;
        await window.budget.arrive(s, 1, trail);
        await window.budget.sky(...sky);
        g.cameras.mode = 'seat';
        g.setAutodrive(true);
        for (let k = 0; k < 600; k++) { g.simulate(1 / 60); if (k % 60 === 0) await new Promise((r) => setTimeout(r, 0)); }
        for (let k = 0; k < 30; k++) g.frame(1 / 60);
      }, [s, SKIES[sky], trail]);
      let before = await yard();
      for (let k = 0; k < 300; k += STRETCH) {
        const stretch = [];
        for (let n = 0; n < STRETCH; n++) stretch.push(await took(() => page.evaluate(() => window.pch.frame(1 / 60))));
        const after = await yard();
        yards.push(after);
        times.push(...stretch.map((ms) => (ms * YARD) / ((before + after) / 2)));
        before = after;
      }
      const calls = await callsPerFrame(page);
      const sum = calls.reduce((all, [, many]) => all + many, 0);
      most = Math.max(most, sum);
      console.log(`${vehicle}, ${trail} s ${s} to ${await page.evaluate(() => Math.round(window.pch.whereabouts.here.s))}, ${sky}: ${sum.toFixed(0)} calls to the graphics card for a frame: ${calls.slice(0, 12).map(([name, many]) => `${many.toFixed(0)} ${name}`).join(', ')}`);
    }
    const made = await garbage(page);
    console.log(`${vehicle}: thrown away for a frame: ${['vehicles', 'map', 'physics', 'traffic', 'world', 'render', 'effects', 'conditions'].map((folder) => `${folder} ${made(folder).toFixed(0)} KB`).join(', ')}`);
    waste = Math.max(waste, made('traffic'));
    own = Math.max(own, made('vehicles') + made('map') + made('physics'));
    times.sort((a, b) => a - b);
    const average = times.reduce((sum, t) => sum + t, 0) / times.length;
    const worst = times[Math.floor(times.length * 0.99)];
    console.log(`${vehicle}: ${average.toFixed(1)} ms of the processor for a frame, half of them ${times[times.length >> 1].toFixed(1)}, one in a hundred ${worst.toFixed(1)}, the longest ${times.at(-1).toFixed(1)}`);
    all.push([average, worst]);
    await close(game);
  }
  yards.sort((a, b) => a - b);
  console.log(`The yardstick, ${YARD} ms on a computer with nothing else to do, took ${yards[yards.length >> 1].toFixed(1)} ms here, ${yards[0].toFixed(1)} at best`);
  say(most <= limits.calls, `the script calls the graphics card ${most.toFixed(0)} times for a frame on average (limit ${limits.calls})`);
  say(waste <= GARBAGE.traffic, `the traffic makes ${waste.toFixed(0)} KB for a frame that is thrown away at once (limit ${GARBAGE.traffic})`);
  say(own <= GARBAGE[where], `the vehicle, the ground under it and the physics engine make ${own.toFixed(0)} KB (limit ${GARBAGE[where]})`);
  const [average, worst] = [0, 1].map((k) => Math.max(...all.map((v) => v[k])));
  say(average <= limits.script[0], `the script works ${average.toFixed(1)} ms on a frame on average (limit ${limits.script[0]})`);
  say(worst <= limits.script[1], `and ${worst.toFixed(1)} ms on one frame in a hundred (limit ${limits.script[1]})`);
}

for (const part of wanted) {
  console.log(`\n== ${part}`);
  if (part === 'skies') await skies(['car', 'supercar', 'truck-full'], UNDER_SKIES);
  else if (part === 'trail-skies') await skies(OFF_ROAD, TRAILS_UNDER_SKIES);
  else if (part === 'start') await start();
  else if (part === 'drive') await drive(['car', 'truck-full'], DRIVEN, 'highway');
  else if (part === 'trail-drive') await drive(OFF_ROAD, DRIVEN_ON_TRAILS, 'trail');
  else if (OFF_ROAD.includes(part)) await views(part, [...FOR_4X4S, ...ON_TRAILS]);
  else if (PARTS.includes(part)) await views(part, PLACES);
  else say(false, `there is no part called ${part}: ${PARTS.join(', ')}`);
}
finish(server);
