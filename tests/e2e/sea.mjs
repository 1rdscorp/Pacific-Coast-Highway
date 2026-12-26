// The sea in a real browser: white water round the rocks and along the beaches and hardly any out at sea, open water where the maps of the coast end, calm in the
// distance from frame to frame, as bright as it should be at noon, at sunset, at night and in rain, foam from the first frame on after a jump to another place, and no
// shader that is made later than at the start.
//   node tests/e2e/sea.mjs out-dir [low|medium|high]
import { mkdirSync } from 'node:fs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';

const [out, quality = 'medium'] = process.argv.slice(2);
if (!out) throw new Error('Usage: node tests/e2e/sea.mjs out-dir [low|medium|high]');
mkdirSync(out, { recursive: true });
/** Middle of rocks and beaches that one sees from the road, map metres, and how far around them to look. */
const PLACES = [
  { name: 'rocks before Bixby Bridge', x: 17, z: 146, reach: 110 }, { name: 'rock off mile 6.8', x: 173, z: -1325, reach: 110 }, { name: 'reef off mile 5.5', x: -662, z: -3060, reach: 110 },
  { name: 'beach of Point Sur', x: 1120, z: 6500, reach: 150 },
];
/** Places where most waves break, and places where none does. White is what is brighter than this share of the brightest colour that foam has. */
const [BREAKS, OPEN] = [0.6, 0.02];
const WHITE = 0.6;
/** Least share of the time that places where waves break are white, and most out at sea. */
const SHARE = { breaks: 0.3, open: 0.05 };
/** The hour of these looks: the sun must not glitter in the water below the camera. */
const MORNING = 10;
/** Seconds between two looks, and how many: twice the time between two waves. */
const LOOKS = { every: 2.6, count: 8 };
/** Hour, weather, and between which brightness the open sea has to be, of 255. */
const HOURS = [[13, 'clear', 40, 135], [17, 'clear', 50, 185], [20.2, 'clear', 50, 165], [20.7, 'clear', 40, 145], [22.75, 'clear', 5, 60], [13, 'rain', 60, 170], [13, 'fog', 110, 235]];
/**
 * The sea beyond a mile: how much a pixel may change from one frame to the next, of 255, and the share of pixels that may get brighter and darker again by more than 2. Without
 * the smaller copies of the wave tiles, which smooth it, that was 1.07 and 1.6%; with them 0.03 and none.
 */
const RESTLESS = { change: 0.3, share: 0.004 };
/** From the southern end of the route one sees this stretch of open water beyond all maps of the coast, map metres. A shore on the rim of a map would go on there to the horizon. */
const BEYOND = { from: { x: 2900, y: 180, z: 8620 }, to: { x: 5000, y: 0, z: 16000 }, water: { x: [3700, 5500], z: [13000, 20000] }, white: 0.03 };

const server = await serve();
const { browser, page, problems } = await open(server.url, { width: 320, height: 180, query: `manual&quality=${quality}&vehicle=car` });

await page.evaluate(async () => {
  const g = window.pch;
  const { gl } = g.renderer;
  const c = gl.getContext();
  const t = (window.trial = { surf: await g.section.surf(1) });
  g.conditions.pace = 0;
  g.ui.playing();
  g.goTo(20, 1);
  g.cameras.mode = 'fly';
  g.simulate = () => {};
  g.cameras.update = () => {};
  t.draw = g.renderer.render.bind(g.renderer);
  g.renderer.render = () => {}; // drawing is slow here
  t.go = (from, to) => {
    t.aim = () => g.look(from, to);
    return window.inPage.arrive({ aim: t.aim });
  };
  t.paint = (dt = 1 / 60) => {
    g.renderer.render = t.draw;
    t.aim();
    g.frame(dt);
    g.renderer.render = () => {};
    return window.inPage.pixels();
  };
  /** Lets the sea move on by itself: the clock jumps, and only the last half second is played. */
  t.wait = (seconds) => {
    const { ocean, view } = g.world;
    for (const dt of [Math.max(seconds - 0.5, 0), 0.1, 0.1, 0.1, 0.1, 0.1]) {
      view.dt = dt;
      view.time += dt;
      ocean.update(view);
      ocean.prepare(gl);
    }
    gl.setRenderTarget(null);
  };
  /** What surf.bin knows about a place. */
  t.at = (x, z) => {
    const { surf } = t;
    const k = (Math.round((z - surf.z0) / surf.step) * surf.w + Math.round((x - surf.x0) / surf.step)) * 4;
    return { line: (surf.bytes[k] - 128) / 4, breaks: surf.bytes[k + 1] / 255 };
  };
  /** Where a place on the water is in the picture: the first of its four numbers, or -1. */
  t.pixel = (x, z) => {
    const p = g.camera.position.clone().set(g.origin.toLocalX(x), 0, g.origin.toLocalZ(z)).project(g.camera);
    const [w, h] = [c.drawingBufferWidth, c.drawingBufferHeight];
    const [i, j] = [Math.floor((p.x * 0.5 + 0.5) * w), Math.floor((p.y * 0.5 + 0.5) * h)];
    return i < 0 || j < 0 || i >= w || j >= h ? -1 : (j * w + i) * 4;
  };
  t.programs = () => gl.info.programs.map((p) => `${p.name}: ${p.cacheKey}`);
});
const trial = (code, arg) => page.evaluate(([code, arg]) => new Function('g', 't', 'arg', `return (async () => { ${code} })()`)(window.pch, window.trial, arg), [code, arg]);
/** Shaders that were not there after the first place. Those of the sea must all be there; what else comes later is only told. */
let programs = null;
const later = (where, made) => {
  programs ??= made;
  const late = made.filter((p) => !programs.includes(p));
  const own = late.filter((p) => /^(Sea|SeaSpray|Foam|Waves):/.test(p));
  check(`${where}: no shader of the sea is made after the start`, !own.length, own.map((p) => p.slice(0, 80)));
  if (late.length > own.length) console.log(`     but of other things: ${late.filter((p) => !own.includes(p)).map((p) => p.slice(0, 40)).join(' | ')}`);
  programs.push(...late);
};
const picture = (name) => page.screenshot({ path: `${out}/${quality}-${name}.png` });

// ---------------------------------------------------------------- white where waves break, and nowhere else
for (const place of PLACES) {
  const seen = await trial(`
    const { x, z, reach } = arg.place;
    await t.go({ x: x - 40, z: z + 30, y: 260 }, { x, z, y: 0 });
    g.conditions.setTime(arg.MORNING);
    const spots = { breaks: [], open: [] };
    for (let dx = -reach; dx <= reach; dx += 4) for (let dz = -reach; dz <= reach; dz += 4) {
      const { line, breaks } = t.at(x + dx, z + dz);
      const kind = line > 2 && breaks > arg.BREAKS ? 'breaks' : line > 20 && breaks < arg.OPEN ? 'open' : null;
      if (kind) spots[kind].push([x + dx, z + dz]);
    }
    const share = { breaks: 0, open: 0 };
    const first = {};
    for (let look = 0; look < arg.LOOKS.count; look++) {
      if (look) t.wait(arg.LOOKS.every);
      const px = t.paint(1e-6);
      for (const kind of ['breaks', 'open']) {
        const at = spots[kind].map(([x, z]) => t.pixel(x, z)).filter((k) => k >= 0);
        const white = at.filter((k) => Math.min(px[k], px[k + 1], px[k + 2]) > 255 * arg.WHITE).length / Math.max(at.length, 1);
        share[kind] += white / arg.LOOKS.count;
        first[kind] ??= white;
      }
    }
    return { share, first, count: [spots.breaks.length, spots.open.length], programs: t.programs() };`, { place, BREAKS, OPEN, WHITE, LOOKS, MORNING });
  await picture(place.name.replaceAll(' ', '-'));
  const percent = (v) => `${Math.round(100 * v)}%`;
  const { programs: made, ...numbers } = seen;
  check(`${place.name}: ${percent(seen.share.breaks)} white where waves break (${seen.count[0]} spots)`, seen.count[0] > 20 && seen.share.breaks > SHARE.breaks, numbers);
  if (seen.count[1] > 20) check(`${place.name}: ${percent(seen.share.open)} white where they do not (${seen.count[1]} spots)`, seen.share.open < SHARE.open, numbers);
  check(`${place.name}: foam is there from the first frame on, ${percent(seen.first.breaks)}`, seen.first.breaks > 0.4 * SHARE.breaks, numbers);
  later(place.name, made);
}

// ---------------------------------------------------------------- beyond the maps
const beyond = await trial(`
  await t.go(arg.from, arg.to);
  g.conditions.setTime(17);
  const px = t.paint(1e-6);
  const water = new Set();
  for (let x = arg.water.x[0]; x < arg.water.x[1]; x += 25) for (let z = arg.water.z[0]; z < arg.water.z[1]; z += 50) water.add(t.pixel(x, z));
  water.delete(-1);
  return { pixels: water.size, white: [...water].filter((k) => Math.min(px[k], px[k + 1], px[k + 2]) > 255 * arg.WHITE).length / water.size };`, { ...BEYOND, WHITE });
await picture('beyond');
check(`beyond the maps of the coast ${Math.round(100 * beyond.white)}% of the sea is white (${beyond.pixels} pixels)`, beyond.pixels > 50 && beyond.white < BEYOND.white, beyond);

// ---------------------------------------------------------------- the distance is calm, and as bright as the hour
await trial(`await t.go({ x: 330, z: 2300, y: 170 }, { x: -2670, z: 3700, y: 0 });`);
const calm = await trial(`
  g.conditions.setTime(17);
  t.paint(1 / 60);
  const [w, h] = [g.renderer.gl.getContext().drawingBufferWidth, g.renderer.gl.getContext().drawingBufferHeight];
  // the rows between a mile away and the horizon
  const row = (far) => Math.floor((g.camera.position.clone().add({ x: -0.906 * far, y: -170, z: 0.423 * far }).project(g.camera).y * 0.5 + 0.5) * h);
  const [from, to] = [row(1609), row(40000)];
  const frames = [0, 1, 2, 3, 4, 5].map(() => t.paint(1 / 60));
  let [restless, change] = [0, 0];
  for (let j = from; j < to; j++) for (let i = 0; i < w; i++) {
    const k = (j * w + i) * 4 + 1;
    change += Math.abs(frames[1][k] - frames[0][k]);
    for (let f = 2; f < frames.length; f++) {
      const [a, b] = [frames[f - 1][k] - frames[f - 2][k], frames[f][k] - frames[f - 1][k]];
      if (a * b < 0 && Math.min(Math.abs(a), Math.abs(b)) > 2) { restless++; break; }
    }
  }
  return { rows: to - from, share: restless / ((to - from) * w), change: change / ((to - from) * w) };`);
await picture('far');
check(`beyond a mile ${(100 * calm.share).toFixed(2)}% of the sea flickers, and a pixel changes by ${calm.change.toFixed(2)} from frame to frame (${calm.rows} rows)`,
  calm.rows > 6 && calm.share < RESTLESS.share && calm.change < RESTLESS.change, calm);
for (const [hour, weather, least, most] of HOURS) {
  const seen = await trial(`
    g.conditions.setWeather(arg[1], true);
    g.conditions.setTime(arg[0]);
    t.paint(); const px = t.paint();
    let [sum, count] = [0, 0];
    for (let x = -2000; x < -200; x += 40) for (let z = 2400; z < 3600; z += 40) {
      const k = t.pixel(x, z);
      if (k < 0) continue;
      sum += 0.2126 * px[k] + 0.7152 * px[k + 1] + 0.0722 * px[k + 2];
      count++;
    }
    return { mean: Math.round(sum / count), count, programs: t.programs() };`, [hour, weather]);
  await picture(`${hour}-${weather}`);
  check(`${hour} h, ${weather}: the open sea has a brightness of ${seen.mean} of 255`, seen.count > 100 && seen.mean >= least && seen.mean <= most, seen.mean);
  later(`${hour} h, ${weather}`, seen.programs);
}

checkConsole(problems);
await browser.close();
finish(server);
