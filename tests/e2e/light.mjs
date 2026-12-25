// Looks at the light on the vehicles and in their cabins in a real browser: whether lacquer has the same colour on Low as on Medium, where a
// picture of the sky lights everything, and whether sun and shade stay calm in the cabin while the vehicle turns, or light flickers through
// gaps as thin as a hair. Takes pictures of that, with every pixel in orange that got brighter and darker in turns.
//   node tests/e2e/light.mjs out-dir
import { mkdirSync, writeFileSync } from 'node:fs';
import { open, serve } from './harness.mjs';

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

const server = await serve();
const { browser, page, problems } = await open(server.url, { width: 960, height: 540, query: 'manual&quality=low&vehicle=car' });
page.setDefaultTimeout(120000);
let failed = 0;
const check = (what, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok || detail === '' ? '' : `: ${JSON.stringify(detail)}`}`);
};

await page.evaluate(async () => {
  const g = window.pch;
  const { gl } = g.renderer;
  const c = gl.getContext();
  const THREE = await import(performance.getEntriesByType('resource').find((r) => /\/deps\/three\.js/.test(r.name)).name);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const t = (window.trial = {});
  /** Goes there, and runs frames without drawing until the land has arrived. */
  t.go = async (s) => {
    g.ui.playing();
    g.goTo(s, 1);
    g.renderer.render = () => {}; // drawing is slow here
    for (let k = 0, since = performance.now(); k < 60 || g.state !== 'driving' || g.ui.blocking || !g.world.built; k++) {
      if (performance.now() - since > 180000) throw new Error('The land has not arrived after three minutes');
      g.frame(1 / 60);
      await wait(4);
    }
    delete g.renderer.render;
  };
  /** Draws the main view alone. */
  const draw = () => {
    g.renderer.mirrors.paint = () => {};
    g.renderer.render(g.scene, g.camera);
    delete g.renderer.mirrors.paint;
  };
  const pixels = () => {
    const px = new Uint8Array(c.drawingBufferWidth * c.drawingBufferHeight * 4);
    c.readPixels(0, 0, c.drawingBufferWidth, c.drawingBufferHeight, c.RGBA, c.UNSIGNED_BYTE, px);
    return px;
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
const trial = (code, arg) => page.evaluate(([code, arg]) => new Function('g', 't', 'arg', `return (async () => { ${code} })()`)(window.pch, window.trial, arg), [code, arg]);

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
const errors = [...new Set(problems)].filter((p) => !/ReadPixels|GL Driver/.test(p));
check('no errors or warnings in the console', errors.length === 0, errors.slice(0, 10));
console.log(failed ? `${failed} failed` : 'all passed');
await browser.close();
server.stop();
process.exit(failed ? 1 : 0);
