// Counts what the graphics card is asked to draw while driving, on one quality setting: in every view of the car and of the truck, whose
// mirrors show the world a second time.
// These counts do not depend on the computer, so they show at once when a change makes the game heavier.
//   node tests/e2e/budget.mjs [low|medium|high] [car|truck-full]
import { open, serve } from './harness.mjs';

/**
 * Most draw calls and millions of triangles per frame, shadows included, and how much more a frame may take that also paints a mirror
 * (on High two of the four). The player's car alone has 0.06 million triangles, the truck with its trailer 0.14, and from Medium on both
 * are drawn again for the shadows. `seat` is how many draw calls the mirrors may add to a frame on average for the driver, who has them in
 * sight all the time, and `behind` the same for whoever follows the vehicle and sees them small.
 */
const LIMITS = {
  low: { frame: [170, 0.7], mirrors: [90, 0.5], seat: 60, behind: 3 },
  medium: { frame: [360, 3.2], mirrors: [105, 0.8], seat: 80, behind: 4 },
  high: { frame: [450, 4.5], mirrors: [230, 1.8], seat: 180, behind: 5 },
};
/** The same for the shadow picture of the cabin, which is painted again in every frame of a bend while the camera is near. */
const SUN = [3, 0.1];
/** Distance along the route, and which way the vehicle faces. 8,793 m, southbound, is the heaviest place that was found for the car. */
const PLACES = [[1500, 1], [5250, 1], [7450, 1], [8793, 1], [8800, -1], [10500, 1], [12100, 1], [13000, 1], [13550, -1], [15300, 1], [17500, 1], [18500, 1], [21500, -1]];

/**
 * What the views are called here. All round the vehicle is counted from the place where that view begins, and from where one has the mirrors on the doors of the car
 * right ahead.
 */
const VIEWS = {
  hood: 'from the hood', chase: 'from behind', chaseBacking: 'backing up', seat: 'from the seat', seatLeft: 'to the left', seatRight: 'to the right',
  orbit: 'all round', orbitClose: 'close behind',
};
/** Behind the truck the page shows its mirrors while it backs up. Close behind its trailer one does not see them. */
const ONLY_FOR = { chaseBacking: 'truck-full', orbitClose: 'car' };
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
const visit = async (vehicle) => {
  if (only && only !== vehicle) return;
  const views = Object.keys(VIEWS).filter((view) => (ONLY_FOR[view] ?? vehicle) === vehicle);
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
        const mode = name.replace(/[A-Z].*/, '');
        const { stands } = g.cameras.orbit; // where that camera was left
        stands.clear();
        g.cameras.mode = mode;
        g.frame(1 / 60);
        if (name === 'orbitClose') for (const stand of stands.values()) Object.assign(stand, { round: 2.8, above: 0.12, far: 3.2 });
        g.cameras.snap();
        // The page is hidden here, and with it its mirrors: so tell the renderer that they are there. In the seat one looks at those of the model.
        const panels = g.vehicle.views.panels && ['hood', 'chaseBacking'].includes(name) ? g.ui.mirrors.places : null;
        for (let k = 0; k < 10; k++) g.frame(1 / 60);
        if (name in glances) g.camera.rotateOnWorldAxis(g.camera.up, glances[name]);
        mirrors.panels = panels;
        for (let k = 0, ready = 0; k < 60 || (k < 600 && ready < 12); k++) { // small glass has its turn once in many frames
          const behind = mirrors.behind(g.camera);
          if (behind) ready++;
          else if (k >= 60) continue;
          const t = performance.now();
          g.world.update(g.camera, 0.016, behind);
          slowest = Math.max(slowest, performance.now() - t);
        }
        const cost = (paint) => {
          gl.info.reset();
          paint();
          return { calls: gl.info.render.calls, triangles: gl.info.render.triangles / 1e6 };
        };
        const pictures = () => cost(() => { for (const when of ['before', 'after']) g.renderer.paintMirrors(g.scene, g.camera, g.world, when); });
        const main = () => cost(() => draw(g.scene, g.camera));
        mirrors.paint = () => {};
        main(); // what is painted once does not count
        const plain = main();
        g.renderer.cabinSun.forget();
        const bend = main(); // where the sun moves round the cabin
        delete mirrors.paint;
        const sun = { calls: bend.calls - plain.calls, triangles: bend.triangles - plain.triangles };
        for (let k = 0; k < 4; k++) pictures(); // the first ones, which may come all at once, do not count
        // the pictures alone, until each mirror in sight has had its turn a few times
        const frames = [];
        for (let k = 0, painted = 0; k < 600 && painted < 12; k++) {
          frames.push(pictures());
          if (frames.at(-1).calls) painted++;
        }
        const more = (what) => frames.map((f) => f[what]);
        if (!Math.max(...more('calls'))) return { mode: name, ...plain, sun };
        const average = more('calls').reduce((sum, n) => sum + n) / frames.length;
        return { mode: name, ...plain, sun, more: { calls: Math.max(...more('calls')), triangles: Math.max(...more('triangles')), average } };
      };
      const counted = views.map(count);
      delete g.renderer.render;
      return { s, slowest, counted };
    }, [place, views, GLANCES]);
    rows.push(...row.counted);
    const say = ({ mode, calls, triangles, more }) => `\n             ${VIEWS[mode].padEnd(13)} ${String(calls).padStart(3)} draws ${triangles.toFixed(2)} M triangles`
      + (more ? `, with a mirror up to ${more.calls} and ${more.triangles.toFixed(2)} M more, ${more.average.toFixed(1)} draws on average` : '');
    console.log(`${vehicle.padEnd(10)} s ${String(row.s).padStart(5)}   slowest update ${row.slowest.toFixed(1)} ms${row.counted.map(say).join('')}`);
  }
};
await visit('car');
await visit('truck-full');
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
for (const [mode, name] of Object.entries(VIEWS)) {
  const views = rows.filter((r) => r.mode === mode);
  if (views.length) compare(`${name} a frame takes`, views, limits.frame);
}
compare('in a bend the sun in the cabin adds', rows.map((r) => r.sun), SUN);
const withMirrors = rows.filter((r) => r.more);
compare('a mirror adds', withMirrors.map((r) => r.more), limits.mirrors);
for (const [limit, where, views] of [['seat', 'from the seat', /^seat/], ['behind', 'from behind', /^chase$/]]) {
  const average = Math.max(...rows.map((r) => (views.test(r.mode) && r.more?.average) || 0));
  const fits = average <= limits[limit];
  ok &&= fits;
  const most = limits[limit];
  console.log(`${fits ? 'ok  ' : 'FAIL'} ${quality}: ${where} all mirrors together add ${average.toFixed(1)} draws to a frame on average (limit ${most})`);
}
const share = withMirrors.reduce((sum, r) => sum + r.more.average / r.calls, 0) / withMirrors.length;
console.log(`On average a frame with a mirror has ${Math.round(100 * share)}% more draws than one without`);
const errors = [...new Set(problems)].filter((p) => !/ReadPixels|GL Driver/.test(p));
if (errors.length) console.log(`Console:\n${errors.slice(0, 10).join('\n')}`);
await browser.close();
server.stop();
process.exit(ok && !errors.length ? 0 : 1);
