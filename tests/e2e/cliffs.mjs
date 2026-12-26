// Looks at rock and hills in a real browser: whether the land is as bright beside the concrete of Bixby Bridge as on photos, whether rock faces and loose rocks are there when one
// comes to them, without a shader being compiled on the way, whether a car stops where one sees the rock, whether a hill against the sun and the shaded side of a cut look as they do
// in life, and whether every material leaves room in the 16 textures that browsers allow. Takes pictures.
//   node tests/e2e/cliffs.mjs out-dir
import { mkdirSync } from 'node:fs';
import { programs, TEXTURES } from './card.mjs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';

const [out] = process.argv.slice(2);
if (!out) throw new Error('Usage: node tests/e2e/cliffs.mjs out-dir');
mkdirSync(out, { recursive: true });
/**
 * From the sea towards Bixby Bridge at five in the afternoon: boxes in a picture of 1280 x 720 pixels, and how bright they may be beside the sunlit concrete, as the middle
 * one of all pixels. Two photos taken in May have 0.20 and 0.23 for the scrub, 0.24 and 0.29 for the cliffs.
 */
const BIXBY = { from: [13340, 260, 40], to: [13340, 0, -20], concrete: [520, 330, 530, 400] };
const LAND = { scrub: { box: [960, 220, 1150, 280], share: [0.14, 0.3] }, cliff: { box: [880, 430, 1000, 520], share: [0.2, 0.44] } };
/** The brightest tenth of the scrub is so many times brighter than the darkest tenth. On the photos it is 4.3 times; a smooth cloth has less than 2. */
const MOSAIC = 2;
/**
 * A hill of scrub between the road and the afternoon sun, a kilometre after the first start. The brightest tenth of it is at most so many times brighter than the darkest. Where bushes have the sheen of
 * something smooth, each is a white scale with a black side, and it is 30 times.
 */
const BACKLIT = { from: [3330, 8, 2.2], to: [3520, 75, 55], box: [620, 480, 1000, 620], most: 16 };
/**
 * The shaded side of a cut at the same hour, seen from the lane. As the picture shows it, of 255: how bright it is on average at least, how much of it may be darker than 10, which are its
 * cracks, and how bright it may be. The clear sky and the sunny road leave it a sixth of the light that the sunny side has.
 */
const SHADE = { from: [6800, 1.8, 1.6], to: [6812, 12, 3], box: [700, 480, 1180, 700], least: 24, black: 0.2, most: 60 };
/**
 * A cove with ice plant on the cliffs across from it. The leaves are flat mats that one sees from their edge, where the graphics card guesses colours from outside of a triangle. None of its pixels may
 * be brighter than this, where a white wall in the sun is 1, or it glows over half the cliff.
 */
const COVE = { from: [5700, 105, 14], to: [5790, 160, 0], brightest: 50 };
/**
 * A hollow a hand deep in the sunny wall of a cut at the same hour, seen from the ditch: how bright the darkest tenth of it is at least, of 255. Where each of its shadow, its depth and the dark that the
 * scan of rock has in its cracks takes light away for itself, it is a black hole with hard edges, and that is 3.
 */
const HOLLOW = { from: [9322, -4.6, 1.2], to: [9340, -8, 0.2], box: [62, 340, 112, 370], least: 24 };

const server = await serve();
const { browser, page, problems } = await open(server.url, { width: 1280, height: 720, query: 'manual&quality=high&vehicle=car&time=17&weather=clear' });

await page.evaluate(() => {
  const g = window.pch;
  g.conditions.pace = 0;
  g.ui.playing();
  const { gl } = g.renderer;
  const t = (window.trial = {});
  /** Puts the camera at a place beside the road, looking at another: metres along it, to its right, and above the ground or the sea (below -1: below the road). */
  t.look = async (from, to) => {
    const { road } = g.section;
    const place = ([s, d, up]) => {
      const p = road.offset(s, d);
      return { x: p.x, z: p.z, y: up < -1 ? p.y + up : Math.max(g.world.ctx.ground.height(p.x, p.z), 0) + up };
    };
    g.cameras.mode = 'fly';
    g.cameras.update = () => {};
    g.simulate = () => {};
    delete g.renderer.render;
    const aim = () => g.look(place(from), place(to));
    await window.inPage.arrive({ aim });
    t.draw = () => {
      aim();
      g.frame(1 / 60);
    };
    for (let k = 0; k < 3; k++) t.draw();
  };
  /** Runs the car off its lane at `s` into the rock on the left at 30 mph, and tells how far rock is inside the bodywork at most, centimetres, and how many pieces of rock are solid. */
  t.crash = async (s) => {
    const { road } = g.section;
    delete g.simulate;
    g.renderer.render = () => {};
    g.goTo(s, -1);
    const pause = () => window.inPage.wait(3);
    for (let k = 0; k < 4000 && (g.state !== 'driving' || g.faces.bodies.size < 20 || g.faces.waiting.length); k++) {
      g.frame(1 / 60);
      await pause();
    }
    const p = road.offset(s, -1.8);
    g.vehicle.place(p.x, p.y, p.z, road.at(s).heading + Math.PI + 0.6, 13.4);
    const { rigid } = g.vehicle.bodies[0];
    let inside = 0;
    for (let k = 0; k < 150; k++) {
      g.frame(1 / 60);
      if (k % 5) continue;
      await pause();
      for (const { piece: { x, y, z, place } } of g.faces.bodies.values()) {
        for (let c = 0; c < place.length; c += 3) {
          const at = { x: g.physics.toLocalX(x + place[c]), y: y + place[c + 1], z: g.physics.toLocalZ(z + place[c + 2]) };
          const nearest = rigid.collider(0).projectPoint(at, false);
          if (nearest?.isInside) inside = Math.max(inside, Math.hypot(nearest.point.x - at.x, nearest.point.y - at.y, nearest.point.z - at.z));
        }
      }
    }
    return { inside: Math.round(100 * inside), pieces: g.faces.bodies.size, left: Math.round(road.locate(g.origin.toMapX(g.vehicle.object.position.x), g.origin.toMapZ(g.vehicle.object.position.z)).d) };
  };
  /** Light (linear) of all pixels in a box, from dark to bright. */
  t.light = ([x0, y0, x1, y1]) => {
    t.draw(); // the picture can be read only until the page shows it
    const c = gl.getContext();
    const [w, h] = [x1 - x0, y1 - y0];
    const px = new Uint8Array(w * h * 4);
    c.readPixels(x0, c.drawingBufferHeight - y1, w, h, c.RGBA, c.UNSIGNED_BYTE, px);
    const linear = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
    return Array.from({ length: w * h }, (_, k) => 0.2126 * linear(px[k * 4]) + 0.7152 * linear(px[k * 4 + 1]) + 0.0722 * linear(px[k * 4 + 2])).sort((a, b) => a - b);
  };
  /** How many pixels are brighter than that before the light is turned into a picture. */
  t.glaring = (most) => {
    t.draw();
    const { target } = g.renderer;
    const numbers = new Uint16Array(target.width * target.height * 4);
    gl.readRenderTargetPixels(target, 0, 0, target.width, target.height, numbers);
    const half = (v) => (v & 0x8000 ? 0 : 2 ** ((v >> 10) - 15) * (1 + (v & 1023) / 1024)); // numbers of 16 bits
    let count = 0;
    for (let k = 0; k < numbers.length; k += 4) if (Math.max(half(numbers[k]), half(numbers[k + 1]), half(numbers[k + 2])) > most) count++;
    return count;
  };
  /** The shaders of ground, rock faces and loose rocks, for the picture and for shadows. */
  t.programs = () => gl.info.programs.flatMap(({ cacheKey }) => /ground-[a-z-]+/.exec(cacheKey) ?? []).sort();
  /** Copies and triangles of rock that would be drawn now. */
  t.rock = () => {
    const seen = { faces: 0, rocks: 0 };
    g.scene.traverse((o) => {
      if (o.name === 'crag' && o.visible) seen.faces++;
      if (/^rocks \d/.test(o.name) && o.visible) seen.rocks += o.geometry.instanceCount;
    });
    return seen;
  };
});

await page.evaluate(() => window.trial.look([9000, 1.8, 1.4], [9100, 0, 1.4]));
const made = await page.evaluate(() => window.trial.programs());
const crowded = (await programs(page)).sort((a, b) => b.textures - a.textures);
const title = ({ name, key }) => `${name} ${key.split(',').find((part) => /ground|road|plant/.test(part)) ?? ''}`.trim();
check(`no material uses more than ${TEXTURES} textures (most: ${title(crowded[0])}, ${crowded[0].textures})`, crowded[0].textures <= TEXTURES,
  crowded.slice(0, 5).map((one) => [title(one), one.textures]));

const light = (box) => page.evaluate((b) => window.trial.light(b), box);
/** The same as the picture shows it, 0 to 255. */
const shown = async (box) => (await light(box)).map((v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
const average = (list) => list.reduce((a, b) => a + b, 0) / list.length;

await page.evaluate(([from, to]) => window.trial.look(from, to), [HOLLOW.from, HOLLOW.to]);
await page.screenshot({ path: `${out}/foot-of-the-cut.png` });
const cut = await page.evaluate(() => window.trial.rock());
check(`rock faces and loose rocks beside the road (${cut.faces}, ${cut.rocks})`, cut.faces > 2 && cut.rocks > 40, cut);
const hollow = await shown(HOLLOW.box);
const deepest = average(hollow.slice(0, hollow.length / 10));
check(`a hollow in a sunny wall is dark and not black: ${deepest.toFixed(0)} of 255 where it is darkest (at least ${HOLLOW.least})`, deepest > HOLLOW.least);

const crash = await page.evaluate(() => window.trial.crash(9330));
check(`a car that runs into the cut stops at the rock that one sees (${crash.inside} cm of it are inside the car, ${crash.pieces} pieces of rock are solid)`, crash.pieces >= 20 && crash.left < -5 && crash.inside < 12, crash);

await page.evaluate(([from, to]) => window.trial.look(from, to), [BIXBY.from, BIXBY.to]);
await page.screenshot({ path: `${out}/bixby.png` });
const middle = (list, at = 0.5) => list[Math.floor(list.length * at)];
const concrete = middle(await light(BIXBY.concrete));
for (const [name, { box, share: [least, most] }] of Object.entries(LAND)) {
  const seen = await light(box);
  const share = middle(seen) / concrete;
  check(`the ${name} is ${share.toFixed(2)} as bright as concrete in the sun (${least} to ${most})`, share > least && share < most);
  if (name === 'scrub') check(`and a mosaic: its bright spots are ${(middle(seen, 0.9) / middle(seen, 0.1)).toFixed(1)} times brighter than its dark ones`, middle(seen, 0.9) / middle(seen, 0.1) > MOSAIC);
}
await page.evaluate(([from, to]) => window.trial.look(from, to), [BACKLIT.from, BACKLIT.to]);
await page.screenshot({ path: `${out}/against-the-sun.png` });
const hill = await light(BACKLIT.box);
const scales = middle(hill, 0.9) / middle(hill, 0.1);
check(`a hill of scrub against the sun has no white scales: its bright spots are ${scales.toFixed(1)} times brighter than its dark ones (at most ${BACKLIT.most})`, scales < BACKLIT.most);

await page.evaluate(([from, to]) => window.trial.look(from, to), [SHADE.from, SHADE.to]);
await page.screenshot({ path: `${out}/shaded-side.png` });
const side = await shown(SHADE.box);
const [mean, black] = [average(side), side.filter((v) => v < 10).length / side.length];
check(`the shaded side of a cut is dark and not black: ${mean.toFixed(0)} of 255 on average (${SHADE.least} to ${SHADE.most}), ${(100 * black).toFixed(0)}% of it darker than 10`,
  mean > SHADE.least && mean < SHADE.most && black < SHADE.black, { mean, black });

await page.evaluate(([from, to]) => window.trial.look(from, to), [COVE.from, COVE.to]);
await page.screenshot({ path: `${out}/cove.png` });
const glaring = await page.evaluate((most) => window.trial.glaring(most), COVE.brightest);
check(`nothing glares on the cliffs around a cove (${glaring} pixels)`, glaring === 0);

const later = await page.evaluate(() => window.trial.programs());
check(`no shader for ground or rock was compiled on the way (${later.length})`, later.join() === made.join(), { before: made, after: later });

checkConsole(problems);
await browser.close();
finish(server);
