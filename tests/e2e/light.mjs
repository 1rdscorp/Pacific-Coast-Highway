// Looks at the light on the vehicles and in their cabins in a real browser: whether lacquer has the same colour on Low as on Medium, where a
// picture of the sky lights everything, and whether sun and shade stay calm in the cabin while the vehicle turns, or light flickers through
// gaps as thin as a hair. Takes pictures of that, with every pixel in orange that got brighter and darker in turns. And on Low, which has no
// shadow pictures: whether in a road cut the sun shines where rays of light get to and nowhere else, on road, rock and car alike, and whether
// rocks on bright gravel have black sides.
//   node tests/e2e/light.mjs out-dir
import { mkdirSync, writeFileSync } from 'node:fs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';

const [out] = process.argv.slice(2);
if (!out) throw new Error('Usage: node tests/e2e/light.mjs out-dir');
mkdirSync(out, { recursive: true });
/** Where nothing throws its shadow on the hood, going south. */
const PLACE = 16250;
/**
 * Headings, degrees from north, at which sun and shade meet in front of the driver, or at which the sun finds the thinnest gaps, and where he
 * looks: radians to the left and up. And how many pixels of the cabin may be restless there, in a page of 960 x 540.
 */
const LOOKS = {
  car: [[150, 0, -0.08], [180, 0, -0.08], [240, 0, -0.08], [270, 1, -0.1], [180, -1, -0.1]],
  'truck-full': [[150, 0, -0.15], [180, 0, -0.15], [240, 0, -0.15]],
};
const RESTLESS = 250;
/**
 * Two road cuts, for whoever goes south: metres along the route, and the hour. In the first one the evening sun comes over the bank on the right and gets only to the wall on the left. In the other one
 * the morning sun comes over the wall, and gets only to the side by the sea.
 */
const CUTS = [[1500, 19.8], [9322, 9]];
/** A place counts as lit if the sun adds more than the first share to its brightness, and as shady with less than the second. So many of all places, of 100, may be otherwise than a ray of light says. */
const SUN = { lit: 0.08, shady: 0.04, wrong: 12 };
/** Boulders along a pullout in the afternoon, and how dark the darkest tenth of what one sees of them may be, of 255. The gravel around them is about 170. Without its light they have 1 to 3. */
const BOULDERS = { s: 5250, hour: 17, from: [5250, 9, 1.6], to: [5268, 16, 0], darkest: 14 };

const server = await serve();
const { browser, page, problems } = await open(server.url, { width: 960, height: 540, query: 'manual&quality=low&vehicle=car' });

await page.evaluate(async () => {
  const g = window.pch;
  const c = g.renderer.gl.getContext();
  const { arrive, pixels } = window.inPage;
  const THREE = await import(performance.getEntriesByType('resource').find((r) => /\/deps\/three\.js/.test(r.name)).name);
  const t = (window.trial = {});
  t.go = async (s) => {
    g.ui.playing();
    g.goTo(s, 1);
    await arrive();
  };
  /** Draws the main view alone. */
  const draw = () => {
    g.renderer.mirrors.paint = () => {};
    g.renderer.render(g.scene, g.camera);
    delete g.renderer.mirrors.paint;
  };
  /** Which pixels show materials of these names: 1, or 0. */
  t.showing = (names) => {
    const [white, black] = [0xffffff, 0].map((color) => new THREE.MeshBasicMaterial({ color, fog: false, side: THREE.DoubleSide }));
    const undo = [];
    const own = new Set();
    for (const { object } of g.vehicle.bodies) object.traverse((o) => own.add(o));
    g.scene.traverse((o) => {
      if (!o.isMesh && !o.isPoints) return;
      const { material, visible } = o;
      undo.push(() => Object.assign(o, { material, visible }));
      if (own.has(o) && !material.transparent) o.material = names.includes(material.name) ? white : black;
      else o.visible = false;
    });
    draw();
    for (const back of undo) back();
    return pixels().filter((_, i) => i % 4 === 0).map((v) => Number(v > 200));
  };
  /** The colour of the hood as one sees it over the hood and from the seat, on average. */
  t.paint = () => ['hood', 'seat'].map((view) => {
    g.cameras.mode = view;
    for (let k = 0; k < 3; k++) g.frame(1 / 60);
    const px = pixels();
    const paint = t.showing(['paint']);
    const sums = [0, 0, 0];
    let count = 0;
    paint.forEach((there, k) => {
      if (!there) return;
      count++;
      for (let i = 0; i < 3; i++) sums[i] += px[k * 4 + i];
    });
    return { count, colour: sums.map((sum) => Math.round(sum / count)) };
  });
  /**
   * The vehicle stands and turns a little further in every frame, as fast as in a bend, and trembles as on a road. The driver keeps his head
   * still. Counts the pixels of the cabin that got brighter and darker again by more than 6 of 255 at least twice, and keeps a picture of them.
   */
  t.restless = (heading, left, up, frames = 16) => {
    const { object, views } = g.vehicle;
    const { camera } = g;
    const back = object.quaternion.clone();
    const world = g.scene.children.filter((o) => !g.vehicle.bodies.some((b) => b.object === o) && !o.isLight);
    const shown = world.map((o) => o.visible);
    for (const o of world) o.visible = false;
    const [turned, look, angles] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Euler()];
    g.cameras.mode = 'seat';
    g.cameras.update(0, g.vehicle);
    const list = [];
    for (let k = 0; k <= frames; k++) {
      const way = Math.PI - ((heading + k * 0.1) * Math.PI) / 180;
      object.quaternion.copy(turned.setFromEuler(angles.set(0.0006 * Math.sin(k * 2.1), way, 0.0006 * Math.cos(k * 1.3), 'YXZ')));
      camera.position.copy(object.localToWorld(views.driver.clone()));
      camera.quaternion.copy(object.quaternion).multiply(look.setFromEuler(angles.set(up, Math.PI + left, 0, 'YXZ')));
      camera.updateMatrixWorld(true);
      g.vehicle.seenFrom(camera, 'seat');
      draw();
      if (k) list.push(pixels());
    }
    const cabin = t.showing(['interior']);
    world.forEach((o, k) => { o.visible = shown[k]; });
    object.quaternion.copy(back);
    const [w, h] = [c.drawingBufferWidth, c.drawingBufferHeight];
    const light = (px, k) => 0.2126 * px[k * 4] + 0.7152 * px[k * 4 + 1] + 0.0722 * px[k * 4 + 2];
    const inside = (k) => [0, 1, -1, 2, -2, w, -w, 2 * w, -2 * w].every((step) => cabin[k + step]); // the edge of a thing against the outside does not count
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const picture = new ImageData(w, h);
    let count = 0;
    for (let k = 0; k < w * h; k++) {
      let turns = 0;
      if (inside(k)) {
        for (let n = 2; n < frames; n++) {
          const [a, b, d] = [list[n - 2], list[n - 1], list[n]].map((px) => light(px, k));
          if ((b - a) * (d - b) < 0 && Math.min(Math.abs(b - a), Math.abs(d - b)) > 6) turns++;
        }
      }
      const restless = turns >= 2;
      count += restless;
      const last = list.at(-1).subarray(k * 4, k * 4 + 3);
      picture.data.set([...(restless ? [255, 140, 0] : last), 255], ((h - 1 - Math.floor(k / w)) * w + (k % w)) * 4);
    }
    canvas.getContext('2d').putImageData(picture, 0, 0);
    return { count, picture: canvas.toDataURL('image/png').split(',')[1] };
  };
});
/** What the sun does on Low, and what loose rocks look like there. */
await page.evaluate(() => {
  const g = window.pch;
  const { arrive, pixels } = window.inPage;
  const t = window.trial;
  const V = g.camera.position.constructor;
  /** Metres along the route, to the right of its middle, and above the ground there. */
  const spot = (s, d, up) => {
    const { x, z } = g.section.road.offset(s, d);
    return new V(x, g.world.ctx.ground.height(x, z) + up, z);
  };
  const onPage = (at) => new V(g.origin.toLocalX(at.x), at.y, g.origin.toLocalZ(at.z)).project(g.camera);
  /** Nothing of the land is between two places. */
  const free = (from, to) => {
    const way = to.clone().sub(from);
    const steps = Math.ceil(way.length() / 0.5);
    for (let k = 2; k < steps; k++) {
      const p = from.clone().addScaledVector(way, k / steps);
      if (g.world.ctx.ground.height(p.x, p.z) > p.y) return false;
    }
    return true;
  };
  const { clock, pace } = g.conditions;
  /** Everything about the car and its camera works again, at the hour at which all this began. */
  t.back = () => {
    delete g.cameras.update;
    delete g.simulate;
    g.cameras.mode = 'chase';
    g.conditions.setTime(clock);
    g.conditions.pace = pace;
  };
  /** Puts the camera at one place, looking at another, until everything there has arrived. */
  t.look = async (from, to, hour, all = false) => {
    g.conditions.setWeather('clear', true);
    g.conditions.setTime(hour);
    g.conditions.pace = 0;
    g.cameras.mode = 'fly';
    g.cameras.update = () => {};
    g.simulate = () => {};
    const aim = () => g.look(spot(...from), spot(...to));
    await arrive({ aim, all });
    aim();
    for (let k = 0; k < 3; k++) g.frame(1 / 60);
  };
  /** The page, linear light, at any place on it. */
  const page = () => {
    g.frame(0);
    const px = pixels();
    const { drawingBufferWidth: w, drawingBufferHeight: h } = g.renderer.gl.getContext();
    return ({ x, y }) => {
      let sum = 0;
      const [i, j] = [Math.floor((0.5 + 0.5 * x) * w), Math.floor((0.5 + 0.5 * y) * h)];
      for (const b of [-1, 0, 1]) for (const a of [-1, 0, 1]) { const k = ((j + b) * w + i + a) * 4; sum += (0.2126 * px[k] + 0.7152 * px[k + 1] + 0.0722 * px[k + 2]) / 9; }
      return (sum / 255) ** 2.2;
    };
  };
  /** The page with the sun and without it. */
  const both = () => {
    const { sun } = g.world.ctx.atmosphere;
    const lit = page();
    const { color } = sun;
    const none = { r: 0, g: 0, b: 0, copy: () => none, multiplyScalar: () => none };
    sun.color = none;
    const dark = page();
    sun.color = color;
    g.frame(0);
    return [lit, dark];
  };
  t.cut = async (s, hour) => {
    t.back();
    await t.go(s);
    const eye = [s - 11, 1, 4.5];
    await t.look(eye, [s + 20, -1, 1], hour);
    const { x, y, z } = g.world.ctx.atmosphere.sunDirection;
    const [lit, dark] = both();
    const adds = (at) => { const p = onPage(at); return lit(p) / dark(p) - 1; };
    const list = [];
    for (let ahead = 2; ahead < 34; ahead += 3) for (let d = -13; d <= 6; d += 1) {
      const at = spot(s + ahead, d, 0.1);
      const p = onPage(at);
      if (Math.abs(p.x) > 0.95 || Math.abs(p.y) > 0.95 || p.z > 1 || !free(spot(...eye), at)) continue;
      /** Whether a ray of light from the sun gets there, and to the places around it: at the edge of the shade nobody can tell. */
      const gets = (east, south) => {
        const from = new V(at.x + east, 0, at.z + south);
        from.y = g.world.ctx.ground.height(from.x, from.z) + 0.1;
        return free(from, from.clone().addScaledVector(new V(x, y, z), 160));
      };
      const rays = [gets(0, 0), gets(1.2, 0), gets(-1.2, 0), gets(0, 1.2), gets(0, -1.2)];
      if (rays.some((one) => one !== rays[0])) continue;
      list.push({ s: s + ahead, d, sunny: rays[0], adds: adds(at) });
    }
    // the lid of the trunk, and the road beside the car
    const { object } = g.vehicle;
    const lid = object.localToWorld(new V(0, 1.1, -1.9));
    const p = lid.clone().project(g.camera);
    return { list, car: lit(p) / dark(p) - 1, road: adds(spot(s + 1, -0.6, 0.1)) };
  };
  /** Brightness on the page of every pixel of the loose rocks that lie on bright gravel, from dark to bright. */
  t.rocks = async (from, to, hour) => {
    t.back();
    await t.go(from[0]);
    await t.look(from, to, hour, true);
    const rocks = g.scene.getObjectByName('rocks');
    g.frame(0);
    const shown = pixels();
    rocks.visible = false;
    g.frame(0);
    const without = pixels();
    rocks.visible = true;
    g.frame(0);
    const GRAVEL = 130; // neither the sea nor plants are as bright as that
    const light = (px, k) => 0.2126 * px[k] + 0.7152 * px[k + 1] + 0.0722 * px[k + 2];
    const list = [];
    for (let k = 0; k < shown.length; k += 4) {
      const differs = [0, 1, 2].reduce((sum, i) => sum + Math.abs(shown[k + i] - without[k + i]), 0);
      if (differs > 24 && light(without, k) > GRAVEL) list.push(light(shown, k));
    }
    return list.sort((a, b) => a - b);
  };
});
const trial = (code, arg) => page.evaluate(([code, arg]) => new Function('g', 't', 'arg', `return (async () => { ${code} })()`)(window.pch, window.trial, arg), [code, arg]);

// ------------------------------------------------ Low: sun and shade in road cuts, and rocks on bright ground
for (const [s, hour] of CUTS) {
  const { list, car, road } = await trial('return t.cut(...arg);', [s, hour]);
  await page.screenshot({ path: `${out}/low-cut-${s}.png` });
  const wrong = list.filter(({ sunny, adds }) => (sunny ? adds < SUN.shady : adds > SUN.lit));
  const sunny = list.filter((one) => one.sunny).length;
  check(`on Low the sun shines in the cut at ${s} m where rays of light get to: ${list.length} places, ${sunny} of them in the sun, ${wrong.length} otherwise`,
    list.length > 60 && sunny > 10 && list.length - sunny > 10 && wrong.length < (SUN.wrong / 100) * list.length, wrong.slice(0, 12));
  check(`and the car lies in the same light as the road beside it: the sun adds ${(100 * car).toFixed(0)}% and ${(100 * road).toFixed(0)}%`, (car > SUN.lit) === (road > SUN.lit), { car, road });
}
{
  const { from, to, hour, darkest } = BOULDERS;
  const rocks = await trial('return t.rocks(...arg);', [from, to, hour]);
  await page.screenshot({ path: `${out}/low-boulders.png` });
  const dark = rocks.slice(0, Math.ceil(rocks.length / 10)).reduce((sum, v, _, all) => sum + v / all.length, 0);
  check(`rocks on bright gravel have no black sides: the darkest tenth of them is ${dark.toFixed(0)} of 255 (${rocks.length} pixels)`, rocks.length > 1000 && dark > darkest);
  await trial('t.back();');
}

const paint = {};
for (const quality of ['low', 'medium']) {
  for (const vehicle of ['car', 'truck-full']) {
    await trial('g.setQuality(arg[0]); await g.setVehicle(arg[1]); await t.go(arg[2]);', [quality, vehicle, PLACE]);
    const looks = await trial('return t.paint();');
    if (quality === 'low') paint[vehicle] = looks;
    else {
      looks.forEach(({ count, colour }, k) => {
        const low = paint[vehicle][k];
        const off = Math.max(...colour.map((v, i) => Math.abs(v - low.colour[i])));
        const seen = k ? 'from the seat' : 'over the hood';
        check(`the hood of the ${vehicle} has the same colour on Low and on Medium, seen ${seen}`, count > 100 && off < 5, { low, medium: { count, colour } });
      });
    }
    let [most, sum] = [0, 0];
    for (const look of LOOKS[vehicle]) {
      const { count, picture } = await trial('return t.restless(...arg);', look);
      writeFileSync(`${out}/${quality}-${vehicle}-${look[0]}-${look[1]}.png`, Buffer.from(picture, 'base64'));
      most = Math.max(most, count);
      sum += count;
    }
    const found = `at most ${most} pixels are restless, ${sum} in ${LOOKS[vehicle].length} looks`;
    check(`on ${quality} light and shade in the ${vehicle} are calm in a bend: ${found}`, most <= RESTLESS);
  }
}
checkConsole(problems);
await browser.close();
finish(server);
