// Counts what the graphics card is asked to draw while driving, on one quality setting: from behind and from the hood, of the car and
// of the truck, whose mirrors show the world a second time.
// These counts do not depend on the computer, so they show at once when a change makes the game heavier.
//   node tests/e2e/budget.mjs [low|medium|high]
import { open, serve } from './harness.mjs';

/**
 * Most draw calls and millions of triangles per frame, shadows included, and how much more a frame may take that also paints a mirror
 * (on High two of the four). The player's car alone has 0.06 million triangles, the truck with its trailer 0.14, and from Medium on both
 * are drawn again for the shadows.
 */
const LIMITS = {
  low: { frame: [170, 0.7], mirrors: [90, 0.5] },
  medium: { frame: [360, 3.2], mirrors: [105, 0.8] },
  high: { frame: [450, 4.5], mirrors: [230, 1.8] },
};
/** Distance along the route, and which way the vehicle faces. 8,793 m, southbound, is the heaviest place that was found for the car. */
const PLACES = [[1500, 1], [5250, 1], [7450, 1], [8793, 1], [8800, -1], [10500, 1], [12100, 1], [13000, 1], [13550, -1], [15300, 1], [17500, 1], [18500, 1], [21500, -1]];

const quality = process.argv[2] ?? 'high';
const limits = LIMITS[quality];
const server = await serve();
const { browser, page, problems } = await open(server.url, { width: 960, height: 540, query: `manual&quality=${quality}&vehicle=car` });
await page.evaluate(() => window.pch.resume());
const rows = [];
/** Goes to a place and counts there, for each view. */
const visit = async (vehicle, views) => {
  await page.evaluate((id) => window.pch.setVehicle(id), vehicle);
  for (const place of PLACES) {
    const row = await page.evaluate(async ([[s, way], views]) => {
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
      const count = (mode) => {
        g.cameras.mode = mode;
        // the page is hidden here, and with it the mirrors: so tell the renderer that they are there
        const panels = g.vehicle.views.mirrors ? g.ui.mirrors.places : null;
        for (let k = 0; k < 10; k++) g.frame(1 / 60);
        mirrors.panels = panels;
        for (let k = 0; k < 60; k++) {
          const t = performance.now();
          g.world.update(g.camera, 0.016, mirrors.behind);
          slowest = Math.max(slowest, performance.now() - t);
        }
        const one = (shown) => {
          mirrors.panels = shown;
          if (!shown) mirrors.paint = () => {}; // or the small mirrors on the hood would now and then ask for a picture
          draw(g.scene, g.camera);
          delete mirrors.paint;
          return { calls: gl.info.render.calls, triangles: gl.info.render.triangles / 1e6 };
        };
        const plain = one(null);
        if (!panels) return { mode, ...plain };
        one(panels); // when they appear all four are painted at once
        const frames = [1, 2, 3, 4].map(() => one(panels)); // each mirror has its turn
        const more = (what) => frames.map((f) => f[what] - plain[what]);
        const average = more('calls').reduce((sum, n) => sum + n) / 4;
        return { mode, ...plain, more: { calls: Math.max(...more('calls')), triangles: Math.max(...more('triangles')), average } };
      };
      const counted = views.map(count);
      delete g.renderer.render;
      return { s, slowest, counted };
    }, [place, views]);
    rows.push(...row.counted);
    const say = ({ mode, calls, triangles, more }) => `   ${mode === 'hood' ? 'from the hood' : 'from behind'} ${String(calls).padStart(3)} draws ${triangles.toFixed(2)} M triangles`
      + (more ? `, with a mirror up to ${more.calls} (${Math.round((100 * more.calls) / calls)}%) and ${more.triangles.toFixed(2)} M more` : '');
    console.log(`${vehicle.padEnd(10)} s ${String(row.s).padStart(5)}${row.counted.map(say).join('')}   slowest update ${row.slowest.toFixed(1)} ms`);
  }
};
await visit('car', ['hood', 'chase']);
await visit('truck-full', ['hood', 'chase']);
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
compare('a frame takes', rows, limits.frame);
const withMirrors = rows.filter((r) => r.more);
compare('a mirror adds', withMirrors.map((r) => r.more), limits.mirrors);
const share = withMirrors.reduce((sum, r) => sum + r.more.average / r.calls, 0) / withMirrors.length;
console.log(`On average a frame with a mirror has ${Math.round(100 * share)}% more draws than one without`);
const errors = [...new Set(problems)].filter((p) => !/ReadPixels|GL Driver/.test(p));
if (errors.length) console.log(`Console:\n${errors.slice(0, 10).join('\n')}`);
await browser.close();
server.stop();
process.exit(ok && !errors.length ? 0 : 1);
