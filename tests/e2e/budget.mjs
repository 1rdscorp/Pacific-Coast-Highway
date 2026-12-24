// Counts what the graphics card is asked to draw from the driver's seat along the route, on one quality setting.
// These counts do not depend on the computer, so they show at once when a change makes the game heavier.
//   node tests/e2e/budget.mjs [low|medium|high]
import { open, serve } from './harness.mjs';

/** Most draw calls and millions of triangles per frame, shadows included. */
const LIMITS = { low: [170, 0.6], medium: [360, 3], high: [450, 4] };
/** Distance along the route, and which way the driver looks. */
const PLACES = [[1500, 1], [5250, 1], [7450, 1], [8800, -1], [10500, 1], [12100, 1], [13000, 1], [13550, -1], [15300, 1], [17500, 1], [18500, 1], [21500, -1]];

const quality = process.argv[2] ?? 'high';
const [mostCalls, mostTriangles] = LIMITS[quality];
const server = await serve();
const { browser, page, problems } = await open(server.url, { width: 960, height: 540, query: `manual&quality=${quality}` });
const rows = await page.evaluate(async (places) => {
  const g = window.pch;
  const { road } = g.section;
  const out = [];
  for (const [s, way] of places) {
    const at = (ahead, side, up) => {
      const p = road.at(s + ahead * way);
      return { x: p.x - p.tz * side * way, y: p.y + up, z: p.z + p.tx * side * way };
    };
    const look = () => g.look(at(0, 1.8, 1.4), at(80, 1.8, 1.2));
    look();
    const { x, z } = at(0, 0, 0);
    for (let k = 0, calm = 0; k < 1500 && calm < 12; k++) {
      g.world.update(g.camera, 0.05);
      calm = g.world.isReady(x, z) ? calm + 1 : 0;
      if (k % 4 === 0) await new Promise((r) => setTimeout(r, 4));
    }
    look();
    let slowest = 0;
    for (let k = 0; k < 60; k++) {
      const t = performance.now();
      g.world.update(g.camera, 0.016);
      slowest = Math.max(slowest, performance.now() - t);
    }
    g.frame(0.016);
    const { calls, triangles } = g.renderer.gl.info.render;
    out.push({ s, calls, triangles: triangles / 1e6, slowest, plants: g.section.stats.tiles });
  }
  const { geometries, textures } = g.renderer.gl.info.memory;
  return { out, geometries, textures, programs: g.renderer.gl.info.programs.length };
}, PLACES);

for (const r of rows.out) console.log(`s ${String(r.s).padStart(5)}  ${String(r.calls).padStart(3)} draws  ${r.triangles.toFixed(2)} M triangles  slowest update ${r.slowest.toFixed(1)} ms`);
console.log(`${rows.geometries} geometries, ${rows.textures} textures, ${rows.programs} shader programs`);
const calls = Math.max(...rows.out.map((r) => r.calls));
const triangles = Math.max(...rows.out.map((r) => r.triangles));
const ok = calls <= mostCalls && triangles <= mostTriangles;
console.log(`${ok ? 'ok  ' : 'FAIL'} ${quality}: at most ${calls} draws (limit ${mostCalls}) and ${triangles.toFixed(2)} M triangles (limit ${mostTriangles})`);
const errors = [...new Set(problems)].filter((p) => !/ReadPixels|GL Driver/.test(p));
if (errors.length) console.log(`Console:\n${errors.slice(0, 10).join('\n')}`);
await browser.close();
server.stop();
process.exit(ok && !errors.length ? 0 : 1);
