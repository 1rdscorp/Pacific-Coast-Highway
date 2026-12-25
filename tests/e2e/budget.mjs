// Counts what the graphics card is asked to draw while driving, on one quality setting: in every view of the car and of the truck, whose
// mirrors show the world a second time.
// These counts do not depend on the computer, so they show at once when a change makes the game heavier.
//   node tests/e2e/budget.mjs [low|medium|high] [car|truck-full]
import { open, serve } from './harness.mjs';

/**
 * Most draw calls and millions of triangles per frame, shadows included, and how much more a frame may take that also paints a mirror
 * (on High two of the four). The player's car alone has 0.06 million triangles, the truck with its trailer 0.14, and from Medium on both
 * are drawn again for the shadows. `seat` is how many draw calls the mirrors may add to a frame on average for the driver, who has them in
 * sight all the time.
 */
const LIMITS = {
  low: { frame: [170, 0.7], mirrors: [90, 0.5], seat: 60 },
  medium: { frame: [360, 3.2], mirrors: [105, 0.8], seat: 80 },
  high: { frame: [450, 4.5], mirrors: [230, 1.8], seat: 180 },
};
/** Distance along the route, and which way the vehicle faces. 8,793 m, southbound, is the heaviest place that was found for the car. */
const PLACES = [[1500, 1], [5250, 1], [7450, 1], [8793, 1], [8800, -1], [10500, 1], [12100, 1], [13000, 1], [13550, -1], [15300, 1], [17500, 1], [18500, 1], [21500, -1]];

/** What the views are called here. All round the vehicle is counted from the place where that view begins. */
const VIEWS = { hood: 'from the hood', chase: 'from behind', seat: 'from the seat', seatLeft: 'to the left', seatRight: 'to the right', orbit: 'all round' };
/** From the seat the driver also looks at the mirrors on the doors: so far to the left, radians. */
const GLANCES = { seatLeft: 0.8, seatRight: -1 };

const quality = process.argv[2] ?? 'high';
const limits = LIMITS[quality];
const server = await serve();
const only = process.argv[3];
const { browser, page, problems } = await open(server.url, { width: 960, height: 540, query: `manual&quality=${quality}&vehicle=car` });
await page.evaluate(() => window.pch.resume());
const rows = [];
/** Goes to a place and counts there, for each view. */
const visit = async (vehicle, views) => {
  if (only && only !== vehicle) return;
  await page.evaluate((id) => window.pch.setVehicle(id), vehicle);
  for (const place of PLACES) {
    const row = await page.evaluate(async ([[s, way], views, glances]) => {
      const g = window.pch;
      const { mirrors, gl } = g.renderer;
      const draw = g.renderer.render.bind(g.renderer);
      g.renderer.render = () => {}; // drawing is slow here, and only the last pictures count
      g.goTo(s, way);
      const t0 = performance.now();
      for (let k = 0, calm = 0; calm < 12 && performance.now() - t0 < 60000; k++) {
        g.frame(1 / 60);
        const { x, z } = g.camera.position;
        calm = g.state === 'driving' && !g.ui.blocking && g.world?.isReady(g.origin.toMapX(x), g.origin.toMapZ(z)) ? calm + 1 : 0;
        if (k % 3 === 0) await new Promise((r) => setTimeout(r, 4));
      }
      let slowest = 0;
      const count = (name) => {
        const mode = name in glances ? 'seat' : name;
        g.cameras.mode = mode;
        // The page is hidden here, and with it its mirrors: so tell the renderer that they are there. In the seat one looks at those of the model.
        const panels = g.vehicle.views.panels && mode !== 'seat' ? g.ui.mirrors.places : null;
        for (let k = 0; k < 10; k++) g.frame(1 / 60);
        if (name in glances) g.camera.rotateOnWorldAxis(g.camera.up, glances[name]);
        mirrors.panels = panels;
        for (let k = 0; k < 60; k++) {
          const t = performance.now();
          g.world.update(g.camera, 0.016, mirrors.behind);
          slowest = Math.max(slowest, performance.now() - t);
        }
        const one = (paint) => {
          mirrors.panels = panels;
          if (!paint) mirrors.paint = () => {};
          draw(g.scene, g.camera);
          delete mirrors.paint;
          return { calls: gl.info.render.calls, triangles: gl.info.render.triangles / 1e6 };
        };
        for (let k = 0; k < 8; k++) one(true); // the first pictures, and those that appear all at once
        const plain = one(false);
        const seen = one(true).calls !== plain.calls || one(true).calls !== plain.calls;
        if (!seen) return { mode: name, ...plain };
        const frames = Array.from({ length: 12 }, () => one(true)); // each mirror has its turn
        const more = (what) => frames.map((f) => f[what] - plain[what]);
        const average = more('calls').reduce((sum, n) => sum + n) / frames.length;
        return { mode: name, ...plain, more: { calls: Math.max(...more('calls')), triangles: Math.max(...more('triangles')), average } };
      };
      const counted = views.map(count);
      delete g.renderer.render;
      return { s, slowest, counted };
    }, [place, views, GLANCES]);
    rows.push(...row.counted);
    const say = ({ mode, calls, triangles, more }) => `\n             ${VIEWS[mode].padEnd(13)} ${String(calls).padStart(3)} draws ${triangles.toFixed(2)} M triangles`
      + (more ? `, with a mirror up to ${more.calls} and ${more.triangles.toFixed(2)} M more, ${more.average.toFixed(0)} draws on average` : '');
    console.log(`${vehicle.padEnd(10)} s ${String(row.s).padStart(5)}   slowest update ${row.slowest.toFixed(1)} ms${row.counted.map(say).join('')}`);
  }
};
await visit('car', Object.keys(VIEWS));
await visit('truck-full', Object.keys(VIEWS));
const { geometries, textures, programs } = await page.evaluate(() => {
  const { memory, programs } = window.pch.renderer.gl.info;
  return { geometries: memory.geometries, textures: memory.textures, programs: programs.length };
});
console.log(`${geometries} geometries, ${textures} textures, ${programs} shader programs`);
let ok = true;
const compare = (what, views, [mostCalls, mostTriangles]) => {
  const calls = Math.max(...views.map((v) => v.calls));
  const triangles = Math.max(...views.map((v) => v.triangles));
  const fits = calls <= mostCalls && triangles <= mostTriangles;
  ok &&= fits;
  console.log(`${fits ? 'ok  ' : 'FAIL'} ${quality}: ${what} at most ${calls} draws (limit ${mostCalls}) and ${triangles.toFixed(2)} M triangles (limit ${mostTriangles})`);
};
for (const [mode, name] of Object.entries(VIEWS)) compare(`${name} a frame takes`, rows.filter((r) => r.mode === mode), limits.frame);
const withMirrors = rows.filter((r) => r.more);
compare('a mirror adds', withMirrors.map((r) => r.more), limits.mirrors);
const seated = Math.max(...rows.map((r) => (r.mode.startsWith('seat') && r.more?.average) || 0));
ok &&= seated <= limits.seat;
const verdict = seated <= limits.seat ? 'ok  ' : 'FAIL';
console.log(`${verdict} ${quality}: from the seat all mirrors together add ${seated.toFixed(0)} draws to a frame on average (limit ${limits.seat})`);
const share = withMirrors.reduce((sum, r) => sum + r.more.average / r.calls, 0) / withMirrors.length;
console.log(`On average a frame with a mirror has ${Math.round(100 * share)}% more draws than one without`);
const errors = [...new Set(problems)].filter((p) => !/ReadPixels|GL Driver/.test(p));
if (errors.length) console.log(`Console:\n${errors.slice(0, 10).join('\n')}`);
await browser.close();
server.stop();
process.exit(ok && !errors.length ? 0 : 1);
