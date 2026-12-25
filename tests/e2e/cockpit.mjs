// Looks at the dashboards of the car and the truck in a real browser: whether the needles point where they should on their dials, whether
// display and navigation screen show what was drawn for them, the right way round and in the right colours, when they are drawn, what that
// costs, and whether they survive a change of picture quality and the loss of the graphics card. And whether the plain insides, which take the
// place of the fine ones further away, look like them from outside. At last the same with a car that was made in the usual ways of Blender
// (tests/blender/car.py), and whether its windows, its paint and its lamps look right from outside. Takes pictures.
//   node tests/e2e/cockpit.mjs out-dir
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { open, serve } from './harness.mjs';

const [out] = process.argv.slice(2);
if (!out) throw new Error('Usage: node tests/e2e/cockpit.mjs out-dir');
mkdirSync(out, { recursive: true });
/** Folders with models to try instead of those in public/models/vehicles, separated by colons. */
const MODELS = (process.env.MODELS ?? '').split(':').filter(Boolean);
/** Where the sea is well in view on the map: on the right going south. */
const PLACE = 16250;
const server = await serve();
let failed = 0;
const check = (what, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok || detail === '' ? '' : `: ${JSON.stringify(detail)}`}`);
};

/**
 * Opens the game with a vehicle on the road and the player in its seat. `poor` takes away what some computers and browsers lack: the precise depth
 * buffer, and painting several needles at once. `car` is the file of another car.
 */
async function drive(vehicle, { poor = false, car = null } = {}) {
  const game = await open(server.url, {
    width: 1280, height: 720, query: `manual&quality=low&vehicle=${vehicle}`,
    before: async (page) => {
      for (const file of ['sedan.glb', 'tractor.glb']) {
        const other = (file === 'sedan.glb' && car) || MODELS.map((folder) => `${folder}/${file}`).find(existsSync);
        if (other) await page.route(`**/models/vehicles/${file}`, (route) => route.fulfill({ contentType: 'model/gltf-binary', body: readFileSync(other) }));
      }
      if (poor) await page.addInitScript(() => {
        const { getExtension } = WebGL2RenderingContext.prototype;
        WebGL2RenderingContext.prototype.getExtension = function (name) {
          return /^(EXT_clip_control|WEBGL_multi_draw)$/.test(name) ? null : getExtension.call(this, name);
        };
      });
    },
  });
  const { page } = game;
  page.setDefaultTimeout(60000);
  await page.evaluate(async (place) => {
    const g = window.pch;
    const { gl } = g.renderer;
    const THREE = await import(performance.getEntriesByType('resource').find((r) => /\/deps\/three\.js/.test(r.name)).name);
    const V = THREE.Vector3;
    const { GAUGES } = await import('/src/config/gauges.ts');
    const { dashLight } = await import('/src/vehicles/cockpit/glow.ts');
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const t = (window.trial = { dashLight });

    /** Runs frames without painting them until the land is there and nothing covers the view, then paints a few. */
    t.settle = async (paint = 3) => {
      g.renderer.render = () => {}; // painting is slow here
      for (let k = 0, since = performance.now(); k < 25 || g.state !== 'driving' || g.ui.blocking || !g.world.built; k++) {
        if (performance.now() - since > 180000) throw new Error('The land has not arrived after three minutes');
        g.frame(1 / 60);
        await wait(4);
      }
      delete g.renderer.render;
      for (let k = 0; k < paint; k++) g.frame(1 / 60);
    };
    t.go = async (s, way) => {
      g.ui.playing();
      g.goTo(s, way);
      g.cameras.mode = 'seat';
      await t.settle();
      await document.fonts.ready;
    };
    /** Drives for so many seconds and paints only the last frames. */
    t.play = (seconds, each = () => {}) => {
      g.renderer.render = () => {};
      for (let k = 0; k < seconds * 60; k++) { each(k); g.frame(1 / 60); }
      delete g.renderer.render;
      for (let k = 0; k < 3; k++) g.frame(1 / 60);
    };
    /** Gives the needles time to reach their readings. */
    t.rest = () => { for (let k = 0; k < 40; k++) g.vehicle.cockpit.update(0.1, Math.abs(g.vehicle.speed) * 2.23694, g.vehicle.dash, g.camera.position); };
    /** The meshes that the game draws on. Their materials have lost the names that they had in the model. */
    t.sheets = () => {
      const { display, map } = g.vehicle.cockpit;
      return { display: display && { mesh: display.piece.meshes[0], sheet: display.sheet }, screen: map && { mesh: map.piece.meshes[0], sheet: map.sheet } };
    };
    /** From the driver's eyes at one spot of the dashboard, with a long lens. Gives the pixels and where a place in the scene is among them. */
    t.zoom = (at, degrees) => {
      const c = g.camera;
      const was = c.fov;
      g.scene.updateMatrixWorld(true);
      c.lookAt(at);
      c.fov = degrees;
      c.updateProjectionMatrix();
      c.updateMatrixWorld(true);
      g.renderer.render(g.scene, c);
      const context = gl.getContext();
      const [w, h] = [context.drawingBufferWidth, context.drawingBufferHeight];
      const px = new Uint8Array(w * h * 4);
      context.readPixels(0, 0, w, h, context.RGBA, context.UNSIGNED_BYTE, px);
      const view = c.clone();
      c.fov = was;
      c.updateProjectionMatrix();
      const place = (p) => { const q = p.clone().project(view); return [((q.x + 1) / 2) * w, ((q.y + 1) / 2) * h]; }; // y is up
      const colour = (x, y) => { const k = (Math.floor(y) * w + Math.floor(x)) * 4; return [px[k], px[k + 1], px[k + 2]]; };
      return { w, h, place, colour };
    };
    const middle = (mesh) => {
      mesh.geometry.computeBoundingBox();
      return mesh.localToWorld(mesh.geometry.boundingBox.getCenter(new V()));
    };
    /** Gives a function that tells where a place in the picture, 0 to 1 from the left and from below, is on the mesh that shows it. */
    const where = (mesh) => {
      const { attributes: { position, uv }, index } = mesh.geometry;
      const corners = Array.from({ length: index?.count ?? position.count }, (_, k) => (index ? index.getX(k) : k));
      return (u, v) => {
        for (let k = 0; k < corners.length; k += 3) {
          const [a, b, c] = corners.slice(k, k + 3).map((i) => ({ u: uv.getX(i), v: uv.getY(i), p: new V().fromBufferAttribute(position, i) }));
          const area = (b.u - a.u) * (c.v - a.v) - (c.u - a.u) * (b.v - a.v);
          const [i, j] = [((u - a.u) * (c.v - a.v) - (c.u - a.u) * (v - a.v)) / area, ((b.u - a.u) * (v - a.v) - (u - a.u) * (b.v - a.v)) / area];
          if (area && i >= 0 && j >= 0 && i + j <= 1) return mesh.localToWorld(a.p.clone().multiplyScalar(1 - i - j).addScaledVector(b.p, i).addScaledVector(c.p, j));
        }
        return null;
      };
    };
    /**
     * Compares what is seen on the display with what was drawn for it, at many places where the picture is plain for some millimetres around:
     * the differences in colour, 0 to 255. If it were upside down, mirrored or shifted, hardly any place would agree.
     */
    t.compare = () => {
      const { mesh, sheet } = t.sheets().display;
      const { place, colour } = t.zoom(middle(mesh), 9);
      const { canvas } = sheet;
      const copy = new OffscreenCanvas(canvas.width, canvas.height).getContext('2d', { willReadFrequently: true });
      copy.drawImage(canvas, 0, 0);
      const picture = copy.getImageData(0, 0, canvas.width, canvas.height).data;
      const drawn = (x, y) => { const k = (y * canvas.width + x) * 4; return [picture[k], picture[k + 1], picture[k + 2]]; };
      const spots = where(mesh);
      const reach = Math.round(canvas.width / 80);
      const differences = [];
      const kinds = new Set();
      for (let k = 0; k < 4000; k++) {
        const [u, v] = [(k * 0.754877666) % 1, (k * 0.569840296) % 1]; // spread evenly
        const [x, y] = [Math.floor(u * canvas.width), Math.floor((1 - v) * canvas.height)];
        const want = drawn(x, y);
        const plain = [-reach, 0, reach].every((dx) => [-reach, 0, reach].every((dy) => {
          const [nx, ny] = [x + dx, y + dy];
          return nx >= 0 && ny >= 0 && nx < canvas.width && ny < canvas.height && drawn(nx, ny).every((c, q) => Math.abs(c - want[q]) < 3);
        }));
        const spot = plain && spots(u, v);
        if (!spot) continue;
        const seen = colour(...place(spot));
        differences.push(Math.max(...seen.map((v, q) => Math.abs(v - want[q]))));
        kinds.add(want.map((v) => Math.round(v / 16)).join());
      }
      differences.sort((p, q) => p - q);
      return { places: differences.length, colours: kinds.size, typical: differences[differences.length >> 1], nearlyAll: differences[Math.floor(differences.length * 0.97)] };
    };
    /** The angle at which a needle is seen, degrees clockwise from straight up on its dial, from the pixels in its colour; and where its reading should be. */
    t.needle = (name, reading) => {
      const kind = g.vehicle.dash.truck ? 'truck' : 'car';
      const { from, to, turns } = GAUGES[kind][name];
      const node = g.vehicle.object.getObjectByName(name);
      const at = node.getWorldPosition(new V());
      const { w, h, place, colour } = t.zoom(at, 7);
      // out of the back of the dial, and up on its face. That is the middle of its scale
      const away = g.vehicle.cockpit.needles.hands.find((q) => q.name === name).pin.axis.along.clone().transformDirection(node.parent.matrixWorld);
      const top = new V(0, 1, 0).applyQuaternion(g.vehicle.object.quaternion).projectOnPlane(away).normalize();
      const [x0, y0] = place(at);
      let [best, angle] = [0, null];
      for (let k = -200; k <= 200; k++) { // looks along every ray from the middle for the longest line in the colour of needles
        const ray = top.clone().applyAxisAngle(away, (k * Math.PI) / 180);
        let hits = 0;
        for (let r = 0.012; r < 0.05; r += 0.001) {
          const [x, y] = place(at.clone().addScaledVector(ray, r));
          if (x < 0 || y < 0 || x >= w || y >= h) continue;
          const [red, green, blue] = colour(x, y);
          if (red > 170 && green > 40 && green < 0.55 * red && blue < 0.4 * red) hits++;
        }
        if (hits > best) [best, angle] = [hits, k];
        else if (hits === best && hits && k - angle < 4) angle += 0.5; // the middle of its width
      }
      return { seen: angle, wanted: ((reading - from) / (to - from) - 0.5) * turns, long: best, off: Math.hypot(x0 - w / 2, y0 - h / 2) };
    };
    /** How bright the brightest things on the dashboard look, 0 to 255: figures on display and map, and a needle. */
    t.brightest = () => {
      const { display, screen } = t.sheets();
      const most = (at, degrees, share) => {
        const { colour, w, h } = t.zoom(at, degrees);
        const found = Array.from({ length: 4000 }, (_, k) => Math.max(...colour((k * 7919) % w, (k * 104729) % h)));
        return found.sort((p, q) => q - p)[Math.round(4000 * share)];
      };
      return { display: most(middle(display.mesh), 4, 0.01), map: most(middle(screen.mesh), 8, 0.01), needle: most(tip('needle_speed'), 0.3, 0.05) };
    };
    /** A place on a needle, two thirds of the way to its tip. */
    const tip = (name) => {
      const node = g.vehicle.object.getObjectByName(name);
      return node.localToWorld(new V(0, new THREE.Box3().setFromObject(node).getSize(new V()).length() * 0.5, 0));
    };
    /** Colours on the navigation screen: far to the left and to the right of the vehicle, half way up. */
    t.map = () => {
      const { mesh } = t.sheets().screen;
      const { place, colour } = t.zoom(middle(mesh), 14);
      const spots = where(mesh);
      const spot = (u, v) => colour(...place(spots(u, v)));
      return { left: spot(0.06, 0.55), right: spot(0.94, 0.55), vehicle: spot(0.5, 0.3), strip: spot(0.6, 0.98) };
    };
    /** The colours of the display or the navigation screen as they are seen, at places spread evenly over it, or over its part above some height, 0 to 1. */
    t.face = (name, above = 0) => {
      const { mesh } = t.sheets()[name];
      const { place, colour } = t.zoom(middle(mesh), 14);
      const spots = where(mesh);
      return Array.from({ length: 2500 }, (_, k) => spots((k * 0.754877666) % 1, above + (1 - above) * ((k * 0.569840296) % 1)))
        .filter(Boolean).map((spot) => colour(...place(spot)));
    };
    /**
     * Compares the plain inside with the fine one, as they are seen through the windows from some places outside: how much brighter it is on average, and by how
     * much the two differ at one spot or another, 0 to 255. A place is where the camera is and what it looks at, in the frame of the model, metres.
     */
    t.insides = (places) => {
      const c = g.camera;
      const [fine, plain] = ['cabin', 'cabin_far'].map((name) => g.vehicle.object.getObjectByName(name));
      const look = (shown) => {
        for (const inside of [fine, plain]) inside.visible = inside === shown;
        g.scene.updateMatrixWorld(true);
        for (let k = 0; k < 2; k++) g.renderer.render(g.scene, c); // the first one paints the shadows
        const context = gl.getContext();
        const px = new Uint8Array(context.drawingBufferWidth * context.drawingBufferHeight * 4);
        context.readPixels(0, 0, context.drawingBufferWidth, context.drawingBufferHeight, context.RGBA, context.UNSIGNED_BYTE, px);
        return (k) => 0.3 * px[k] + 0.59 * px[k + 1] + 0.11 * px[k + 2];
      };
      let [count, brighter, off] = [0, 0, 0];
      for (const [from, to] of places) {
        const [eye, there] = [from, to].map((p) => plain.parent.localToWorld(new V(...p)));
        c.position.copy(eye);
        c.lookAt(there);
        c.fov = 30;
        c.updateProjectionMatrix();
        const [none, near, far] = [null, fine, plain].map(look);
        const { drawingBufferWidth: w, drawingBufferHeight: h } = gl.getContext();
        for (let k = 0; k < w * h * 4; k += 4) {
          if (Math.abs(near(k) - none(k)) < 3 && Math.abs(far(k) - none(k)) < 3) continue; // not behind a window, or nothing is there
          count++;
          brighter += far(k) - near(k);
          off += Math.abs(far(k) - near(k));
        }
      }
      return { count, brighter: brighter / count, off: off / count };
    };
    /**
     * What some meshes do to the picture, seen from the driver's eyes at a mesh or from where the camera is: how many pixels look different without them, and the average
     * colour of these pixels.
     */
    t.part = (meshes, at = null) => {
      const look = () => {
        if (at) t.zoom(middle(at), 9);
        else for (let k = 0; k < 2; k++) g.renderer.render(g.scene, g.camera); // the first one paints the shadows
        const context = gl.getContext();
        const px = new Uint8Array(context.drawingBufferWidth * context.drawingBufferHeight * 4);
        context.readPixels(0, 0, context.drawingBufferWidth, context.drawingBufferHeight, context.RGBA, context.UNSIGNED_BYTE, px);
        return px;
      };
      const all = look();
      for (const mesh of meshes) mesh.visible = false;
      const without = look();
      for (const mesh of meshes) mesh.visible = true;
      const sum = [0, 0, 0];
      let count = 0;
      for (let k = 0; k < all.length; k += 4) {
        if (![0, 1, 2].some((c) => Math.abs(all[k + c] - without[k + c]) > 3)) continue;
        count++;
        for (const c of [0, 1, 2]) sum[c] += all[k + c];
      }
      return { count, colour: sum.map((v) => Math.round(v / count)) };
    };
    t.hidden = (meshes, at) => t.part(meshes, at).count;
    /** Looks from one place to another, both in the frame of the vehicle. */
    t.stand = (from, to) => {
      const place = (p) => g.vehicle.object.localToWorld(new V(...p));
      g.camera.position.copy(place(from));
      g.camera.lookAt(place(to));
    };
    /** By how much the colour of a window changes, 0 to 255, if the light on it is worked out anew from the way that it faces. */
    t.offClear = (pane) => {
      const { colour } = t.part([pane]);
      const own = pane.geometry;
      pane.geometry = own.clone();
      pane.geometry.computeVertexNormals();
      const right = t.part([pane]).colour;
      pane.geometry = own;
      return Math.max(...colour.map((v, c) => Math.abs(v - right[c])));
    };
    /** All meshes of the vehicle whose material has such a name, and one by what it was called in Blender. */
    const all = () => { const list = []; g.vehicle.object.traverse((o) => { if (o.isMesh) list.push(o); }); return list; };
    t.made = (name) => all().filter(({ material }) => name.test(material.name));
    t.object = (name) => all().find(({ userData }) => userData.name === name);
    /** How often each picture is drawn while the vehicle drives for so many seconds. */
    t.draws = (seconds) => {
      const { display, screen } = t.sheets();
      const before = [display.sheet.texture.version, screen.sheet.texture.version];
      const { render } = Object.getPrototypeOf(g.renderer);
      // only what makes the pictures: three.js tells a mesh that it is about to be painted
      g.renderer.render = function (scene, camera) {
        camera.updateMatrixWorld();
        if (g.cameras.mode === 'seat') for (const { mesh } of [display, screen]) mesh.onBeforeRender(gl, scene, camera);
      };
      let ms = 0;
      const { cockpit } = g.vehicle;
      const timed = (object, name) => {
        const own = object[name];
        object[name] = function (...args) { const t0 = performance.now(); own.apply(this, args); ms += performance.now() - t0; };
        return () => { object[name] = own; };
      };
      const undo = [timed(cockpit, 'update'), timed(cockpit, 'guide'), timed(display.sheet, 'refresh'), timed(screen.sheet, 'refresh')];
      for (let k = 0; k < seconds * 60; k++) g.frame(1 / 60);
      for (const back of undo) back();
      g.renderer.render = render;
      return { display: display.sheet.texture.version - before[0], screen: screen.sheet.texture.version - before[1], ms: ms / (seconds * 60) };
    };
    await t.go(place, 1);
  }, PLACE);
  const trial = (code, arg) => page.evaluate(([code, arg]) => new Function('g', 't', 'arg', `return (async () => { ${code} })()`)(window.pch, window.trial, arg), [code, arg]);
  return { ...game, trial };
}
const sea = ([r, , b]) => b > r + 15;
const land = ([r, green, b]) => green > b && green > r - 3;
const good = (r) => r.places > 500 && r.colours > 1 && r.typical <= 3 && r.nearlyAll <= 10;
/** Places about 5 m from the middle of the cabin: in front on both sides, beside the left door, and behind the car. The camera, and what it looks at. */
const AROUND = {
  car: [[[2.9, 2.0, 3.7], [0, 1.05, 0]], [[-2.9, 2.0, 3.7], [0, 1.05, 0]], [[4.7, 2.0, 0.6], [0.4, 1.0, -0.2]], [[1.2, 1.9, -4.9], [0, 1.1, -0.6]]],
  truck: [[[2.9, 2.7, 7.9], [0.1, 2.3, 4.2]], [[-2.9, 2.7, 7.9], [-0.1, 2.3, 4.2]], [[4.9, 2.5, 4.9], [0.6, 2.2, 3.9]]],
};

for (const vehicle of ['car', 'truck-full']) {
  const what = vehicle === 'car' ? 'car' : 'truck';
  const { browser, page, problems, trial } = await drive(vehicle);
  const picture = (name) => page.screenshot({ path: `${out}/${what}-${name}.png` });
  const has = await trial('const { display, screen } = t.sheets(); return { needles: g.vehicle.cockpit.needles.count, display: !!display, screen: !!screen };');
  check(`${what}: its model has needles, a display and a navigation screen`, has.needles >= (what === 'car' ? 4 : 9) && has.display && has.screen, has);

  // ---- standing, then on the road
  await picture('1-parked');
  let r = await trial('return t.compare();');
  check(`${what}: standing, the display shows its picture in the right place and colours (off by ${r.typical}, at most ${r.nearlyAll} of 255)`, good(r), r);
  r = await trial('return t.draws(5);');
  check(`${what}: and it is drawn once at most while nothing happens`, r.display <= 1 && r.screen <= 1, r);
  await trial('g.setAutodrive(true); t.play(14);');
  await picture('2-road');
  r = await trial('return t.compare();');
  check(`${what}: driving, the display still does (off by ${r.typical}, at most ${r.nearlyAll} of 255)`, good(r), r);
  for (const [needle, reading] of [['needle_speed', 'Math.abs(g.vehicle.speed) * 2.23694'], ['needle_revs', 'g.vehicle.dash.rpm']]) {
    r = await trial(`t.rest(); return t.needle(arg, ${reading});`, needle);
    check(`${what}: ${needle} is seen at ${r.seen?.toFixed(0)} degrees and belongs at ${r.wanted.toFixed(0)}`, r.long > 12 && Math.abs(r.seen - r.wanted) < 5, r);
  }
  r = await trial('return t.map();');
  check(`${what}: going south the sea is on the right of the map, land on the left`, sea(r.right) && land(r.left) && r.vehicle[0] > 200, r);
  const busy = await trial('g.goTo(arg, 1); await t.settle(1); g.setAutodrive(true); const all = t.draws(20); const v = g.vehicle.speed * 2.23694; return { ...all, v };', PLACE);
  check(`${what}: pulling away to ${busy.v.toFixed(0)} mph in 20 s the display is drawn ${busy.display} times, the lettering of the map ${busy.screen} times, for ${busy.ms.toFixed(3)} ms of script a frame`,
    busy.display > 3 && busy.display < 200 && busy.screen > 0 && busy.screen < 20 && busy.ms < 0.5, busy);
  r = await trial("g.cameras.mode = 'chase'; for (let k = 0; k < 3; k++) g.frame(1 / 60); const seen = t.draws(5); const batch = g.vehicle.object.getObjectByName('needles'); return { ...seen, needles: batch.visible };");
  check(`${what}: from outside nothing of it is drawn`, r.display === 0 && r.screen === 0 && !r.needles, r);
  r = await trial(`
    g.goTo(arg, 1);
    await t.settle(1);
    g.cameras.mode = 'seat';
    g.frame(1 / 60);
    const first = t.face('screen');
    t.play(1);
    const later = t.face('screen');
    return { spots: first.length, others: first.filter((colour, k) => colour.some((v, q) => Math.abs(v - later[k][q]) > 40)).length };`, PLACE + 1500);
  check(`${what}: back in the seat the very first picture shows the map of the place where it is by now (${r.others} of ${r.spots} spots change in the next second)`,
    r.spots > 2000 && r.others < 0.05 * r.spots, r);
  if (what === 'car') {
    r = await trial(`
      const { road } = g.section;
      const { x, y, z } = road.offset(arg, 1.8);
      const yellow = (mph) => {
        g.vehicle.place(x, y, z, road.at(arg).heading, mph / 2.23694, (back) => road.offset(arg - back, 1.8));
        t.play(0.5);
        // below the speed there may be warning lamps
        return t.face('display', 0.35).filter(([red, green, blue]) => red > 150 && green > 110 && blue < 0.6 * green).length;
      };
      return { limit: road.nearestValue('limit', arg), allowed: yellow(54), tooFast: yellow(66) };`, PLACE);
    check('car: faster than allowed its speed turns yellow on the display', r.limit === 55 && r.allowed === 0 && r.tooFast > 10, r);
  }
  const alike = async (quality) => {
    r = await trial('return t.insides(arg);', AROUND[what]);
    check(`${what}: from outside both insides look alike on ${quality} (off by ${r.off.toFixed(1)} of 255, the plain one brighter by ${r.brighter.toFixed(1)})`,
      r.count > 50000 && r.off < 10 && Math.abs(r.brighter) < 5, r);
  };
  await alike('Low');
  await trial('await t.go(arg, -1);', PLACE);
  r = await trial('return t.map();');
  check(`${what}: going north the sea is on the left`, sea(r.left) && land(r.right), r);

  // ---- one number for the night
  r = await trial(`
    const day = t.brightest();
    t.dashLight.value = 0.1;
    const night = t.brightest();
    t.dashLight.value = 1;
    return { day, night };
  `);
  check(`${what}: one number dims all of it for the night (${Object.keys(r.day).map((name) => `${name} from ${r.day[name]} to ${r.night[name]}`).join(', ')} of 255)`,
    Object.keys(r.day).every((name) => r.day[name] > 180 && r.night[name] < 140), r);

  // ---- everything that can change under way
  await trial("g.setQuality('medium'); await t.settle(3);");
  r = await trial('return t.compare();');
  check(`${what}: on Medium the display goes on (off by ${r.typical}, at most ${r.nearlyAll})`, good(r), r);
  await alike('Medium');
  await trial("g.setQuality('low'); await t.settle(3); t.stopper = g.renderer.gl.getContext().getExtension('WEBGL_lose_context'); t.stopper.loseContext();");
  await page.waitForTimeout(300);
  await trial('for (let k = 0; k < 8; k++) g.frame(1 / 30); t.stopper.restoreContext();');
  await page.waitForTimeout(300);
  await trial('await t.settle(3);');
  r = await trial('return t.compare();');
  check(`${what}: also after the graphics card stopped (off by ${r.typical}, at most ${r.nearlyAll})`, good(r), r);
  r = await trial('return t.map();');
  check(`${what}: and so does the map`, sea(r.left) && land(r.right), r);
  const bad = [...new Set(problems)].filter((p) => !/GPU stall|GL Driver|context.lost|context.restored|belong to this context|too many errors/i.test(p));
  check(`${what}: nothing in the console`, bad.length === 0, bad.slice(0, 3));
  await browser.close();
}

// ---- without the precise depth buffer, with the display lying in the very plane of the dashboard
{
  const { browser, trial } = await drive('car', { poor: true });
  let r = await trial(`
    const { mesh } = t.sheets().display;
    const sheet = mesh.clone();
    sheet.material = new mesh.material.constructor({ color: 0x00ff00 });
    sheet.onBeforeRender = () => {};
    mesh.parent.add(sheet);
    const list = [];
    for (let k = 0; k < 6; k++) { g.frame(1 / 60); list.push(t.compare().nearlyAll); }
    return { precise: g.renderer.preciseDepth, list };
  `);
  check(`without the precise depth buffer nothing shows through the display (off by at most ${Math.max(...r.list)})`, !r.precise && Math.max(...r.list) <= 10, r);
  r = await trial("t.rest(); return t.needle('needle_revs', g.vehicle.dash.rpm);");
  check(`painted one by one the needles are in their places too (${r.seen?.toFixed(0)} degrees, wanted ${r.wanted.toFixed(0)})`, r.long > 12 && Math.abs(r.seen - r.wanted) < 5, r);
  await browser.close();
}

// ---- a car that was made in the usual ways of Blender
{
  const { browser, page, problems, trial } = await drive('car', { car: fileURLToPath(new URL('../blender/car.glb', import.meta.url)) });
  await trial('g.setAutodrive(true); t.play(14);');
  await page.screenshot({ path: `${out}/blender-seat.png` });
  let r = await trial('return t.compare();');
  check(`car from Blender: its display is seen, in the right place and colours (off by ${r.typical}, at most ${r.nearlyAll} of 255)`, good(r), r);
  r = await trial('return t.map();');
  check('car from Blender: so is its map', sea(r.right) && land(r.left) && r.vehicle[0] > 200, r);
  for (const [needle, reading] of [['needle_speed', 'Math.abs(g.vehicle.speed) * 2.23694'], ['needle_revs', 'g.vehicle.dash.rpm']]) {
    r = await trial(`t.rest(); return t.needle(arg, ${reading});`, needle);
    check(`car from Blender: ${needle} is seen at ${r.seen?.toFixed(0)} degrees and belongs at ${r.wanted.toFixed(0)}`, r.long > 12 && Math.abs(r.seen - r.wanted) < 5, r);
  }
  r = await trial('return ["inside", "left", "right"].map((side) => { const glass = t.made(new RegExp(`^mirror_${side}$`)); return glass.length === 1 ? t.hidden(glass, glass[0]) : 0; });');
  check('car from Blender: the driver sees all three mirrors', r.every((count) => count > 2000), r);
  /** Every window with a place from which one looks in through it. */
  const PANES = [['Windshield', [0.4, 1.6, 4]], ['Side window', [4, 1.2, 0.3]], ['Rear window', [0.4, 1.6, -4.5]]];
  for (const quality of ['Low', 'Medium']) {
    if (quality === 'Medium') await trial("g.setQuality('medium'); await t.settle(3);");
    r = await trial(`
      g.cameras.mode = 'seat';
      for (let k = 0; k < 3; k++) g.frame(1 / 60);
      const inside = t.hidden(t.made(/^window_glass$/));
      return { inside, panes: arg.map(([name, from]) => { t.stand(from, [0, 0.6, 0]); return { name, seen: t.hidden([t.object(name)]), off: t.offClear(t.object(name)) }; }) };`, PANES);
    check(`car from Blender: on ${quality} its windows are seen from outside, however they were made, and the light on them is right (off by ${r.panes.map(({ off }) => off).join(', ')} of 255)`,
      r.panes.every(({ seen, off }) => seen > 2000 && off < 4), r.panes);
    check(`car from Blender: on ${quality} the driver looks out through clear glass`, r.inside === 0, r.inside);
  }
  r = await trial(`
    t.stand([0.2, 3, 3.6], [0.2, 0.3, 1.7]);
    const above = { sticker: t.hidden([t.object('Number')]), hood: t.hidden([t.object('Hood')]), wheels: t.hidden(['Wheel FL', 'wheel_fr.001'].map(t.object)) };
    t.stand([0, 2.5, -4.5], [0, 0.3, -1.9]);
    return { ...above, trunk: t.hidden([t.object('Trunk')]) };`);
  check('car from Blender: its hood with a sticker on it is there, one does not look through it at the wheels, and the trunk is where its armature has it',
    r.sticker > 1000 && r.hood > 10000 && r.wheels === 0 && r.trunk > 10000, r);
  r = await trial(`
    t.stand([0.4, 0.9, -4], [0.3, 0.3, -2]);
    const lamp = (on) => { g.vehicle.looks.light('brakelight', on); return t.part([t.object('Brake lamp')]).colour; };
    return [lamp(false), lamp(true)];`);
  check(`car from Blender: its brake lamps, which Blender lights all the time, are dark red until it brakes (${r.map((colour) => colour.join(', ')).join(' and then ')})`,
    r[0][0] > 1.5 * r[0][1] && r[0][0] < 140 && r[1][0] > 230, r);
  for (const [name, from] of [['front', [2.4, 1.7, 4.4]], ['back', [2.4, 1.7, -4.6]]]) {
    await trial('t.stand(arg, [0, 0.3, 0]); for (let k = 0; k < 2; k++) g.renderer.render(g.scene, g.camera);', from);
    await page.screenshot({ path: `${out}/blender-${name}.png` });
  }
  const bad = [...new Set(problems)].filter((p) => !/GPU stall|GL Driver|no object called cabin_far or caliper_/i.test(p));
  check('car from Blender: nothing in the console but what is optional', bad.length === 0, bad.slice(0, 3));
  await browser.close();
}

server.stop();
console.log(failed ? `${failed} failed` : 'All good');
process.exit(failed ? 1 : 0);
