// Goes through a day and through all weathers in a real browser: no picture may be mostly black or burnt out, no shader may be made after the start, and while the clock runs
// fast no frame may jump away from the one before. The edges of shadows have to stay calm while the sun moves on, and the work on the light has to be small in every frame.
//   node tests/e2e/hours.mjs out-dir [low|medium|high]
import { mkdirSync } from 'node:fs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';

const [out, quality = 'medium'] = process.argv.slice(2);
if (!out) throw new Error('Usage: node tests/e2e/hours.mjs out-dir [low|medium|high]');
mkdirSync(out, { recursive: true });
/** Metres along the route: a cut with a view of hills, nearly a kilometre from the origin of local coordinates. */
const PLACE = 9300;
/** Hour, weather, and the largest share of the picture that may be black. At night there is only what the headlights show, and the moon. */
const PICTURES = [
  [5.9, 'clear', 0.1], [7.5, 'clear', 0.1], [9.5, 'clear', 0.1], [13, 'clear', 0.1], [17, 'clear', 0.1], [19.5, 'clear', 0.1], [20.25, 'clear', 0.15], [20.6, 'clear', 0.2], [21, 'clear', 0.25],
  [22.75, 'clear', 0.6], [3.5, 'clear', 0.85], [9, 'fog', 0.05], [17, 'fog', 0.05], [22.75, 'fog', 0.2], [4, 'fog', 0.2], [13, 'rain', 0.05], [20, 'rain', 0.2], [22.75, 'rain', 0.2],
];
/**
 * Nights under clouds, and in fog without a moon: car, shoulder and the foot of the bank have to stand out a little. Metres along the route, hour and weather; how bright the picture is
 * on average at least, of 255; and how much of it may be darker than 10. The second place is above the fog.
 */
const DARK = { nights: [[PLACE, 22.75, 'rain'], [PLACE, 4, 'fog'], [16_500, 22.75, 'rain']], mean: 22, dim: 0.5 };
/** Share of the picture that may be plain white, by day and in fog. */
const WHITE = 0.12;
/** Where the clock runs at sixty times its pace: the sun goes down, its light is gone, the moon takes over, the moon goes down, first light, the sun reaches the road. */
const HOURS = [20.2, 20.33, 20.62, 2.45, 5.2, 7.2];
/**
 * Another weather on its way: the hour, from what to what, and how many seconds after it began to change. A deck of clouds closes, the light goes, the last of the sun goes. A deck opens before a
 * low sun, and the road, which is still wet, mirrors that. Fog comes.
 */
const CHANGES = [[13, 'clear', 'rain', 4], [13, 'clear', 'rain', 8], [13, 'clear', 'rain', 12.5], [19.3, 'rain', 'clear', 7.5], [13, 'clear', 'fog', 4.5]];
const FRAMES = 16;
/** Rows of a table of the sky (SKY_ROWS in skyModel.ts). */
const ROWS = 48;
/**
 * Most that a square of 16 x 16 pixels may change from one frame to the next, of 255. Some things move on in small steps, such as the edge of the shade of hills when the clock runs fast. They stay
 * below this. A sky that jumps from one table to the next changes by 2.7 to 5. The lacquer and the windows of the car mirror a photo of the sky that is taken anew every few frames, one side
 * after the other (SkyPhoto.ts): where the car is a square may change by the second number while a deck of clouds opens or closes.
 */
const STEP = { world: 2, car: 4 };
/** Pixels that get lighter and darker again by more than 6 of 255 while the sun moves on for a second. */
const CRAWLING = 60;
/** Milliseconds per frame for all light in the sky, with the clock at sixty times its pace: as a rule, and at most. A whole table of the sky made in one frame would take 10. */
const SCRIPT = { usual: 1.2, most: 5 };

const server = await serve();
const { browser, page, problems } = await open(server.url, { width: 480, height: 270, query: `manual&quality=${quality}&vehicle=car` });

await page.evaluate(async (place) => {
  const g = window.pch;
  const { gl } = g.renderer;
  const t = (window.trial = {});
  g.conditions.pace = 0;
  g.ui.playing();
  g.cameras.mode = 'chase';
  t.go = async (place) => {
    g.goTo(place, 1);
    await window.inPage.arrive();
  };
  await t.go(place);
  t.pixels = window.inPage.pixels;
  /**
   * One frame in which nothing moves but the light: the world stands still, and the sea, which never does, is out of sight. So are the drops of rain: while the weather changes there are more
   * or fewer of them in every frame.
   */
  t.light = (dt) => {
    g.conditions.update(dt);
    const { simulate, conditions } = g;
    const { update } = conditions;
    const atmosphere = g.world.ctx.atmosphere;
    const own = atmosphere.update;
    g.simulate = () => {};
    conditions.update = () => {};
    atmosphere.update = (camera) => own.call(atmosphere, camera, dt);
    const restless = [g.world.ocean.mesh, ...['rain', 'splashes', 'drips'].map((name) => g.scene.getObjectByName(name))].filter((mesh) => mesh);
    for (const { material } of restless) material.visible = false;
    g.frame(0);
    for (const { material } of restless) material.visible = true;
    delete conditions.update;
    delete atmosphere.update;
    g.simulate = simulate;
  };
  t.programs = () => gl.info.programs.map((p) => p.cacheKey);
}, PLACE);
const trial = (code, arg) => page.evaluate(([code, arg]) => new Function('g', 't', 'arg', `return (async () => { ${code} })()`)(window.pch, window.trial, arg), [code, arg]);

/** What the picture is like then: how much of it is black, white, or darker than 10 of 255, and how bright it is on average. */
const look = (hour, weather) => trial(`
  g.conditions.setWeather(arg[1], true);
  g.conditions.setTime(arg[0]);
  for (let k = 0; k < 4; k++) g.frame(1 / 60);
  const px = t.pixels();
  let [dark, white, dim, sum] = [0, 0, 0, 0];
  for (let k = 0; k < px.length; k += 4) {
    const [r, g, b] = [px[k], px[k + 1], px[k + 2]];
    const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (Math.max(r, g, b) < 5) dark++;
    if (Math.min(r, g, b) > 251) white++;
    if (light < 10) dim++;
    sum += light;
  }
  const all = px.length / 4;
  return { dark: +(dark / all).toFixed(3), white: +(white / all).toFixed(3), dim: +(dim / all).toFixed(3), mean: +(sum / all).toFixed(1), programs: t.programs() };`, [hour, weather]);
const named = (hour, weather) => `${String(Math.floor(hour)).padStart(2, '0')}${String(Math.round((hour % 1) * 60)).padStart(2, '0')}-${weather}`;

// ---------------------------------------------------------------- pictures through a day
let programs = null;
const late = new Set();
for (const [hour, weather, black] of PICTURES) {
  const seen = await look(hour, weather);
  const name = named(hour, weather);
  await page.screenshot({ path: `${out}/${quality}-${name}.png` });
  check(`${name}: ${Math.round(seen.dark * 100)}% black, ${Math.round(seen.white * 100)}% white, ${seen.mean} of 255 on average`, seen.dark <= black && seen.white <= WHITE, seen.dark <= black ? 'too white' : 'too black');
  programs ??= seen.programs;
  for (const p of seen.programs) if (!programs.includes(p)) late.add(`${name}: ${p.slice(0, 80)}`);
}
check(`${programs.length} shaders at the start, and no other for any hour and weather`, late.size === 0, [...late]);

// ---------------------------------------------------------------- the clock runs fast, or the weather changes
for (const [hour, from, weather, after] of [...HOURS.map((hour) => [hour, 'clear']), ...CHANGES]) {
  const steps = await trial(`
    g.conditions.setWeather(arg[5], true);
    g.conditions.setTime(arg[0]);
    t.light(1 / 60);
    const { atmosphere } = g.world.ctx;
    const unseen = (paint) => {
      g.conditions.update(1 / 60);
      atmosphere.update(g.camera, 1 / 60);
      if (paint) atmosphere.prepare(g.renderer.gl);
    };
    if (arg[2]) {
      g.conditions.setWeather(arg[2]);
      for (let left = arg[3] * 60; left > 0; left--) unseen(left < 100); // the pictures of the clouds take a while to catch up
    } else {
      g.conditions.pace = 60;
      // the picture slides from one table of the sky to the next. If it ever jumped, then where one of them is finished: let that be six frames ahead. The first one after
      // a jump of the clock takes 37 frames and looks nearly the same as the one before, so it has to be the second
      const sky = g.conditions.sun.y > -0.07 ? atmosphere.sunSky : atmosphere.moonSky;
      for (let k = 0; k < 200 && !(k > 45 && sky.rows > 0.8 * arg[4]); k++) unseen(true);
    }
    for (let k = 0; k < 2; k++) t.light(1 / 60);
    const [w, h] = [g.renderer.gl.getContext().drawingBufferWidth, g.renderer.gl.getContext().drawingBufferHeight];
    /** By how much each square of 16 x 16 pixels differs between two pictures. */
    const compare = (a, b) => {
      const squares = [];
      for (let y = 0; y + 16 <= h; y += 16) for (let x = 0; x + 16 <= w; x += 16) {
        let sum = 0;
        for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) for (let k = 0; k < 3; k++) sum += a[((y + j) * w + x + i) * 4 + k] - b[((y + j) * w + x + i) * 4 + k];
        squares.push(Math.abs(sum) / 768);
      }
      return squares;
    };
    const { object } = g.vehicle;
    object.visible = false;
    t.light(0);
    const without = t.pixels();
    object.visible = true;
    t.light(0);
    let last = t.pixels();
    const car = compare(last, without).map((v) => v > 1);
    const steps = [];
    for (let n = 0; n < arg[1]; n++) {
      t.light(1 / 60);
      const now = t.pixels();
      const squares = compare(now, last);
      steps.push([false, true].map((there) => +Math.max(0, ...squares.filter((_, k) => car[k] === there)).toFixed(3)));
      last = now;
    }
    g.conditions.pace = 0;
    return steps;`, [hour, FRAMES, weather, after, ROWS, from]);
  const [world, car] = [0, 1].map((k) => steps.map((step) => step[k]).sort((a, b) => a - b));
  const [usual, most, mirrored] = [world[Math.floor(world.length / 2)], world.at(-1), car.at(-1)];
  const what = weather ? `at ${hour}, ${after} s on the way from ${from} to ${weather},` : `at ${hour} with the clock at 60 times its pace`;
  check(`${what} no part of the picture changes by more than ${most.toFixed(2)} of 255 from frame to frame, and by ${usual.toFixed(2)} as a rule; the car by ${mirrored.toFixed(2)}`,
    most < STEP.world && mirrored < STEP.car, steps);
}

// ---------------------------------------------------------------- edges of shadows, with the sun at its own pace
if (quality !== 'low') {
  const crawl = (spoiled) => trial(`
    g.conditions.setWeather('clear', true);
    g.conditions.setTime(17);
    g.conditions.pace = 1;
    const { shadows } = g.world.ctx.atmosphere;
    if (arg[0]) { shadows.pivot.set(0, 0, 0); shadows.movePivot = () => {}; } // as if the grid of the pictures turned round the origin
    for (let k = 0; k < 2; k++) t.light(1 / 60);
    let last = t.pixels();
    const [up, down] = [new Uint8Array(last.length / 4), new Uint8Array(last.length / 4)];
    for (let n = 0; n < 24; n++) {
      t.light(2.5 / 60);
      const now = t.pixels();
      for (let k = 0; k < up.length; k++) {
        const step = now[k * 4 + 1] - last[k * 4 + 1];
        if (step > 6) up[k] = 1;
        else if (step < -6) down[k] = 1;
      }
      last = now;
    }
    if (arg[0]) delete shadows.movePivot;
    g.conditions.pace = 0;
    return up.reduce((sum, v, k) => sum + (v & down[k]), 0);`, [spoiled]);
  const [calm, wild] = [await crawl(false), await crawl(true)];
  check(`${calm} pixels flicker along the edges of shadows while the sun moves on for a second`, calm <= CRAWLING, calm);
  check(`it would be ${wild} if the grid of the shadow pictures turned round the origin, so this test can fail`, wild > 2 * calm + 10, { calm, wild });
}

// ---------------------------------------------------------------- the darkest nights, from behind the car
let [there, moonlit] = [NaN, null];
for (const [place, hour, weather] of DARK.nights) {
  if (place !== there) {
    await trial('await t.go(arg);', place);
    moonlit = await look(22.75, 'clear');
    there = place;
  }
  const { mean, dim } = await look(hour, weather);
  await page.screenshot({ path: `${out}/${quality}-dark-${place}-${named(hour, weather)}.png` });
  check(`${named(hour, weather)} at ${place} m: ${mean} of 255 on average, and ${Math.round(100 * dim)}% darker than 10; on a clear night with a moon ${moonlit.mean} and ${Math.round(100 * moonlit.dim)}%`,
    mean >= DARK.mean && dim <= DARK.dim && mean < 1.5 * moonlit.mean, { mean, dim, moonlit: moonlit.mean });
}

// ---------------------------------------------------------------- work per frame
// the computer may be busy with something else, so the same second runs eight times, and of each frame the best counts
const work = await trial(`
  const { atmosphere } = g.world.ctx;
  const best = new Array(60).fill(Infinity);
  for (let run = 0; run < 8; run++) {
    g.conditions.setTime(20);
    g.conditions.pace = 60;
    atmosphere.update(g.camera, 0); // after a jump everything is worked out at once
    for (let k = 0; k < best.length; k++) {
      g.conditions.update(1 / 60);
      const began = performance.now();
      atmosphere.update(g.camera, 1 / 60);
      best[k] = Math.min(best[k], performance.now() - began);
    }
  }
  g.conditions.pace = 0;
  best.sort((a, b) => a - b);
  return { usual: best[30], most: best.at(-1) };`);
check(`the script works ${work.usual.toFixed(2)} ms per frame on the light, and ${work.most.toFixed(2)} ms at most`, work.usual <= SCRIPT.usual && work.most <= SCRIPT.most, work);

checkConsole(problems);
await browser.close();
finish(server);
