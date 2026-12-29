// Values that are no numbers: whether any shader does something that GLSL gives no answer to, such as a power of a negative number, on any pixel that one can see. By day and at night, in every
// weather, over the sea, at the cliffs, on the road, among plants, and in both vehicles. On many graphics cards one such pixel is enough for a white flash over half the page. And whether a pixel of the wet
// road, or of the mirrors, is far brighter than any lamp while one drives: that is a white ball in the dark.
//   node tests/e2e/numbers.mjs [low|medium|high] [firefox] [scene ...]
//
// Chromium's software renderer hides such faults, so its shaders get checks written into them: strictCard.mjs. Firefox really has pixels there that are no numbers, and so the picture itself is looked
// at, and what the glare makes of it. That part is left out where there is no Firefox.
import { check, checkConsole, finish, firefox, open, serve } from './harness.mjs';
import { faults, provoke, roughly, strictCard, watched } from './strictCard.mjs';

const asked = process.argv.slice(2);
const quality = ['low', 'medium', 'high'].find((q) => asked.includes(q)) ?? 'low';
const inFirefox = asked.includes('firefox');
/**
 * Metres along the route, the view, hour and weather, and the vehicle if it is not the car. The view is one from the vehicle, or that of a free camera: metres to the right of the road, height above the sea,
 * degrees that it looks down, and its compass direction.
 */
const SCENES = {
  'the sea from above at night': [3350, [420, 60, 90, 270], 22.75, 'clear'],
  'the sea with the sun behind': [3350, [420, 60, 76, 0], 13.1, 'clear'],
  'the sun on its way into the sea': [3350, [300, 30, 2, 295], 20.2, 'clear'],
  'surf on the rocks': [5300, [90, 30, 45, 100], 11, 'clear'],
  'the sea in the rain': [3350, [200, 12, 40, 270], 15, 'rain'],
  'cliffs from the sea': [9300, [160, 25, 0, 90], 17, 'clear'],
  'cliffs in moonlight': [13100, [160, 25, 0, 90], 22.75, 'clear'],
  'straight up into the clouds': [3350, [0, 60, -88, 180], 13, 'clear'],
  'the road by day': [9300, 'chase', 17, 'clear'],
  'the road at sunset': [13100, 'chase', 20.1, 'clear'],
  'the hood in the rain': [3350, 'hood', 13, 'rain'],
  'a night with headlights': [9300, 'seat', 22.75, 'clear'],
  'a night in the rain': [6000, 'seat', 22.75, 'rain'],
  'plants in fog': [17000, 'chase', 9, 'fog'],
  'headlights in fog': [9300, 'orbit', 22.75, 'fog'],
  'the truck in the rain at dusk': [6000, 'chase', 21, 'rain', 'truck-full'],
  'the supercar at night': [9300, 'seat', 22.75, 'clear', 'supercar'],
  'the supercar in the rain': [6000, 'chase', 15, 'rain', 'supercar'],
  'the truck in fog at night': [13100, 'seat', 22.75, 'fog', 'truck-full'],
};
const scenes = Object.entries(SCENES).filter(([name]) => { const wanted = asked.filter((a) => a in SCENES); return !wanted.length || wanted.includes(name); });
/** Frames that are looked at in each of them. */
const LOOKS = 2;
/** The glare may be so many times as bright as the brightest pixel of the page before it. */
const GLARE = 1.05;

/** Where the wet road is looked at while one drives, metres along the route; in so many frames, so many seconds apart; and no lamp is as bright as this, units of the game. */
const DRIVE = { from: 9400, looks: 12, every: 0.4, most: 100 };

const own = inFirefox ? await firefox() : undefined;
if (typeof own === 'string') {
  console.log(`left out: ${own}`);
  process.exit(0);
}
const server = await serve();
const { browser, page, problems } = await open(server.url, { width: 400, height: 225, query: `manual&quality=${quality}&vehicle=car`, before: strictCard, browser: own });

/** Goes there and waits until all is there. */
const go = (scene) => page.evaluate(async ([s, view, hour, weather, vehicle = 'car']) => {
  const g = window.pch;
  const free = typeof view !== 'string';
  delete g.cameras.update;
  await g.setVehicle(vehicle);
  g.conditions.pace = 0;
  g.conditions.setWeather(weather, true);
  g.conditions.setTime(hour);
  g.ui.playing();
  g.cameras.mode = free ? 'chase' : view;
  g.goTo(s, 1);
  await window.inPage.arrive({ all: !free });
  if (!free) return;
  const [aside, y, down, compass] = view;
  const { x, z } = g.section.road.offset(s, aside);
  const [a, b] = [(down * Math.PI) / 180, (compass * Math.PI) / 180];
  const ahead = { x: x + 60 * Math.cos(a) * Math.sin(b) + 1e-3, y: y - 60 * Math.sin(a), z: z - 60 * Math.cos(a) * Math.cos(b) };
  g.cameras.mode = 'fly';
  g.cameras.update = () => g.look({ x, y, z }, ahead);
  await window.inPage.arrive({ aim: g.cameras.update, all: true });
}, scene);
/** Lets the world go on for one frame. What is painted afterward is the same picture every time. */
const next = () => page.evaluate(() => window.inPage.unpainted(() => window.pch.frame(1 / 30)));
const paint = () => page.evaluate(() => { const g = window.pch; g.renderer.render(g.scene, g.camera); });
/** Pixels of the page, and of the pictures that the glare makes of it, that are infinite or no number; and the brightest ones of the page and of the largest of those pictures. */
const look = () => page.evaluate(() => {
  const { gl, target, glare } = window.pch.renderer;
  const of = (picture) => {
    const px = new Uint16Array(picture.width * picture.height * 4);
    gl.readRenderTargetPixels(picture, 0, 0, picture.width, picture.height, px);
    let [odd, most] = [0, 0];
    for (let k = 0; k < px.length; k++) {
      if ((px[k] & 0x7c00) === 0x7c00) odd++;
      else if (k % 4 < 3 && px[k] < 0x8000 && px[k] > most) most = px[k];
    }
    const e = most >> 10, m = (most & 1023) / 1024;
    return { odd, most: e ? 2 ** (e - 15) * (1 + m) : m * 2 ** -14 };
  };
  const [seen, ...glow] = [target, ...glare.levels].map(of);
  return { odd: seen.odd, spread: glow.reduce((sum, { odd }) => sum + odd, 0), most: seen.most, glow: glow[0]?.most ?? 0 };
});

for (const [name, scene] of scenes) {
  await go(scene);
  let found = new Set();
  const seen = { odd: 0, spread: 0, flash: false };
  await roughly(page, inFirefox);
  for (let k = 0; k < (inFirefox ? 3 * LOOKS : LOOKS); k++) {
    await next();
    if (inFirefox) await paint();
    else for (const [shader, where] of await faults(page, paint)) found.add(`${shader}: ${where}`);
    const { odd, spread, most, glow } = await look();
    seen.odd += odd;
    seen.spread += spread;
    // at night the light of lamps is put into the glare besides, so only the free camera, which has none in view, can tell
    if (typeof scene[1] !== 'string' && glow > GLARE * most) seen.flash = `${glow.toFixed(2)} against ${most.toFixed(2)}`;
  }
  // In the first pictures of a new page the software renderer now and then says that something is wrong, and cannot say what: reading every pixel of 126 such pictures found nothing. A fault
  // in a shader is there again when one comes back to the same place; that was not, in 2,100 pictures
  if ([...found].some((what) => what.endsWith(': ?'))) {
    console.log(`     ${name}: once more, because of ${[...found].join(', ')}`);
    found = new Set([...found].filter((what) => !what.endsWith(': ?')));
    await go(scene);
    for (let k = 0; k < 2 * LOOKS; k++) {
      await next();
      for (const [shader, where] of await faults(page, paint)) found.add(`${shader}: ${where}`);
    }
  }
  await roughly(page, false);
  if (!inFirefox) check(`${name}: every shader knows what it does`, !found.size, `\n     ${[...found].join('\n     ')}`);
  check(`${name}: every pixel is a number, and so is every one of the glare`, !seen.odd && !seen.spread, seen);
  check(`${name}: nothing flashes`, !seen.flash, seen.flash);
}
if (!inFirefox && scenes.length === Object.keys(SCENES).length) {
  for (const hour of [13, 22.75]) {
    await go([DRIVE.from, 'seat', hour, 'rain']);
    const seen = await page.evaluate(async ({ looks, every }) => {
      const g = window.pch;
      const { gl, mirrors } = g.renderer;
      const low = g.quality === 'low';
      if (low) g.renderer.spare = true; // Low smooths edges, too, where there is time to spare
      g.setAutodrive(true);
      const brightest = (picture) => {
        const px = new Uint16Array(4 * picture.width * picture.height);
        gl.readRenderTargetPixels(picture, 0, 0, picture.width, picture.height, px);
        let most = 0;
        for (let k = 0; k < px.length; k++) if (k % 4 < 3 && px[k] < 0x8000 && px[k] > most) most = px[k];
        return most >> 10 ? 2 ** ((most >> 10) - 15) * (1 + (most & 1023) / 1024) : 0;
      };
      const most = { page: 0, mirrors: 0 };
      await window.inPage.unpainted(() => { for (let k = 0; k < 480; k++) g.frame(1 / 60); });
      for (let look = 0; look < looks; look++) {
        await window.inPage.unpainted(() => { for (let k = 0; k < every * 60; k++) g.frame(1 / 60); });
        for (let k = 0; k < 3; k++) g.frame(1 / 60);
        most.page = Math.max(most.page, brightest(g.renderer.target));
        for (const { age, picture } of mirrors.mirrors) if (picture && age < 10) most.mirrors = Math.max(most.mirrors, brightest(picture));
        await window.inPage.wait();
      }
      g.setAutodrive(false);
      if (low) g.renderer.spare = false;
      return most;
    }, DRIVE);
    check(`driving in the rain at ${hour < 20 ? 'noon' : 'night'}: nothing on the page or in the mirrors is brighter than a lamp`, seen.page < DRIVE.most && seen.mirrors < DRIVE.most && seen.mirrors > 0, seen);
  }
}
if (!inFirefox) {
  console.log(`looked at ${(await watched(page)).length} shaders`);
  const found = await faults(page, () => provoke(page));
  check('and a fault that is made on purpose is noticed', found.some(([shader, where]) => shader === 'OnPurpose' && where.startsWith('sqrt')), found);
}
if (!inFirefox) checkConsole(problems);
await browser.close();
finish(server);
