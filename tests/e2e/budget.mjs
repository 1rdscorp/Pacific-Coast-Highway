// Counts what the graphics card is asked to draw while driving, behind the car and from its hood, on one quality setting.
// These counts do not depend on the computer, so they show at once when a change makes the game heavier.
//   node tests/e2e/budget.mjs [low|medium|high]
import { open, serve } from './harness.mjs';

/** Most draw calls and millions of triangles per frame, shadows included. The player's car alone has 0.06 million, and is drawn again for them. */
const LIMITS = { low: [170, 0.65], medium: [360, 3.2], high: [450, 4.5] };
/** Distance along the route, and which way the car faces. 8,793 m, southbound, is the heaviest place that has been found. */
const PLACES = [[1500, 1], [5250, 1], [7450, 1], [8793, 1], [8800, -1], [10500, 1], [12100, 1], [13000, 1], [13550, -1], [15300, 1], [17500, 1], [18500, 1], [21500, -1]];

const quality = process.argv[2] ?? 'high';
const [mostCalls, mostTriangles] = LIMITS[quality];
const server = await serve();
const { browser, page, problems } = await open(server.url, { width: 960, height: 540, query: `manual&quality=${quality}` });
await page.evaluate(() => window.pch.resume());
const rows = [];
for (const place of PLACES) {
  rows.push(await page.evaluate(async ([s, way]) => {
    const g = window.pch;
    const draw = g.renderer.render.bind(g.renderer);
    g.renderer.render = () => {}; // drawing is slow here, and only the last picture counts
    g.goTo(s, way);
    const t0 = performance.now();
    for (let k = 0, calm = 0; calm < 12 && performance.now() - t0 < 60000; k++) {
      g.frame(1 / 60);
      const { x, z } = g.camera.position;
      calm = g.state === 'driving' && !g.ui.blocking && g.world?.isReady(g.origin.toMapX(x), g.origin.toMapZ(z)) ? calm + 1 : 0;
      if (k % 3 === 0) await new Promise((r) => setTimeout(r, 4));
    }
    let slowest = 0;
    for (let k = 0; k < 60; k++) {
      const t = performance.now();
      g.world.update(g.camera, 0.016);
      slowest = Math.max(slowest, performance.now() - t);
    }
    const count = (mode) => {
      g.cameras.mode = mode;
      for (let k = 0; k < 10; k++) g.frame(1 / 60);
      draw(g.scene, g.camera);
      const { calls, triangles } = g.renderer.gl.info.render;
      return { calls, triangles: triangles / 1e6 };
    };
    const [hood, chase] = [count('hood'), count('chase')];
    delete g.renderer.render;
    return { s, slowest, chase, hood };
  }, place));
  const { s, slowest, chase, hood } = rows.at(-1);
  const say = ({ calls, triangles }) => `${String(calls).padStart(3)} draws ${triangles.toFixed(2)} M triangles`;
  console.log(`s ${String(s).padStart(5)}  behind the car ${say(chase)}   from the hood ${say(hood)}   slowest update ${slowest.toFixed(1)} ms`);
}
const { geometries, textures, programs } = await page.evaluate(() => {
  const { memory, programs } = window.pch.renderer.gl.info;
  return { geometries: memory.geometries, textures: memory.textures, programs: programs.length };
});
console.log(`${geometries} geometries, ${textures} textures, ${programs} shader programs`);
const views = rows.flatMap((r) => [r.chase, r.hood]);
const calls = Math.max(...views.map((v) => v.calls));
const triangles = Math.max(...views.map((v) => v.triangles));
const ok = calls <= mostCalls && triangles <= mostTriangles;
console.log(`${ok ? 'ok  ' : 'FAIL'} ${quality}: at most ${calls} draws (limit ${mostCalls}) and ${triangles.toFixed(2)} M triangles (limit ${mostTriangles})`);
const errors = [...new Set(problems)].filter((p) => !/ReadPixels|GL Driver/.test(p));
if (errors.length) console.log(`Console:\n${errors.slice(0, 10).join('\n')}`);
await browser.close();
server.stop();
process.exit(ok && !errors.length ? 0 : 1);
