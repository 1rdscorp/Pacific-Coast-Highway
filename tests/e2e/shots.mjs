// Takes pictures of the world. Each view is "name:s,side,up,ahead[,lookAhead,lookSide,lookUp]" in metres:
//   s = distance along the route, side/up/ahead = camera offset from the road there,
//   look* = where it looks, also measured from the road at s.
// node tests/e2e/shots.mjs out-dir "bixby:13100,1.75,1.4,0,60,1,1" ...
import { mkdirSync } from 'node:fs';
import { open, serve } from './harness.mjs';

const [out, ...views] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const server = await serve();
const { browser, page, problems } = await open(server.url, {
  width: Number(process.env.W ?? 1280), height: Number(process.env.H ?? 720), query: `manual&quality=${process.env.Q ?? 'high'}`,
});
// plant everything at once; the game spreads this over many frames
await page.evaluate(async () => { Object.assign((await import('/src/world/plants/species.ts')).DRAWING, { budgetMs: 500, hurryMs: 500 }); });
for (const v of views) {
  const [name, rest] = v.split(':');
  const [s, side, up, ahead, la = 60, ls = 0, lu = 0] = rest.split(',').map(Number);
  const t0 = Date.now();
  const info = await page.evaluate(async ({ s, side, up, ahead, la, ls, lu }) => {
    const g = window.pch;
    const road = g.section.road;
    const at = (a, d, h) => {
      const p = road.at(Math.max(0, Math.min(road.length, s)));
      return { x: p.x + p.tx * a - p.tz * d, y: p.y + h, z: p.z + p.tz * a + p.tx * d };
    };
    const from = at(ahead, side, up);
    const to = at(ahead + la, ls, lu);
    g.look(from, to);
    const t = performance.now();
    let frames = 0;
    while (performance.now() - t < 60000) {
      g.world.update(g.camera, 0.05);
      frames++;
      const detail = g.world.terrain.scans?.uniforms?.uDetail; // close-up textures fade in after they arrive
      if (frames > 3 && g.world.isReady(from.x, from.z) && (!detail || detail.value >= 1)) break;
      await new Promise((r) => setTimeout(r, 30));
    }
    for (let k = 0; k < 14; k++) g.world.update(g.camera, 0.016);
    const r0 = performance.now();
    g.frame(0.016);
    const gl = g.renderer.gl;
    const px = new Uint8Array(4);
    gl.getContext().readPixels(0, 0, 1, 1, 6408, 5121, px);
    return { ms: Math.round(performance.now() - r0), calls: gl.info.render.calls, tris: gl.info.render.triangles, tiles: g.world.terrain.drawnTiles, stats: g.section.stats };
  }, { s, side, up, ahead, la, ls, lu });
  await page.screenshot({ path: `${out}/${name}.png` });
  console.log(name, JSON.stringify(info), `${((Date.now() - t0) / 1000).toFixed(1)}s`);
}
if (problems.length) console.log('PROBLEMS\n' + [...new Set(problems)].slice(0, 20).join('\n'));
await browser.close();
server.stop();
process.exit(0);
