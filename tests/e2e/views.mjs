// Goes through all views of the car and of the truck in a real browser with real keys: the driver's seat, the hood, from behind, all round
// and from the air. Looks round in each, checks what is on the screen there in windows of many sizes, and takes pictures.
//   node tests/e2e/views.mjs [folder for pictures] [low|medium|high]
import { mkdirSync } from 'node:fs';
import { open, serve } from './harness.mjs';

const [pictures, quality = 'low'] = process.argv.slice(2);
if (pictures) mkdirSync(pictures, { recursive: true });
const server = await serve();
/** Another start of the page finds what the one before has kept, because all pages are in the same browser. */
const { browser, page, problems } = await open(server.url, { query: `manual&quality=${quality}&vehicle=car`, ui: true });
page.setDefaultTimeout(30000);

let failed = 0;
const check = (what, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok || detail === '' ? '' : `: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
};

/** Helpers that live in the page, because most of this happens there. */
const prepare = () => page.evaluate(() => {
  const g = window.pch;
  const draw = g.renderer.render.bind(g.renderer);
  const t = {
    /** Frames without drawing, which is slow here. */
    frames(count, dt = 1 / 60) {
      g.renderer.render = () => {};
      for (let k = 0; k < count; k++) g.frame(dt);
      delete g.renderer.render;
    },
    async drive(s = null, way = 1) {
      if (s !== null) g.goTo(s, way);
      g.ui.playing();
      const t0 = performance.now();
      while (g.state !== 'driving' || g.ui.blocking) {
        if (performance.now() - t0 > 180000) throw new Error('The land has not arrived after three minutes. This computer may be busy with something else.');
        t.frames(1, 0.05);
        await new Promise((r) => setTimeout(r, 8));
      }
      t.frames(30);
    },
    /** Waits for the land that the camera sees, then draws. */
    async paint() {
      for (let k = 0; k < 500; k++) {
        g.world.update(g.camera, 1 / 60);
        if (k > 12 && g.world.isReady(g.origin.toMapX(g.camera.position.x), g.origin.toMapZ(g.camera.position.z))) break;
        await new Promise((r) => setTimeout(r, 15));
      }
      g.hudAt = 0;
      g.frame(1e-4);
      draw(g.scene, g.camera);
    },
    /** Where the camera is and where it looks, as seen from the vehicle: metres, and degrees to the left and down. */
    look() {
      const { object } = g.vehicle;
      const V = object.position.constructor;
      object.updateMatrixWorld(true);
      const way = g.camera.getWorldDirection(new V()).transformDirection(object.matrixWorld.clone().invert());
      const at = object.worldToLocal(g.camera.position.clone());
      const shown = (q) => !!document.querySelector(q)?.checkVisibility({ visibilityProperty: true });
      return {
        view: g.cameras.mode, arranged: document.querySelector('.display').dataset.view, fov: g.camera.fov, near: g.camera.near,
        at: at.toArray(), left: (Math.atan2(way.x, way.z) * 180) / Math.PI, down: (-Math.asin(way.y) * 180) / Math.PI,
        eyes: g.vehicle.views.driver.toArray(), kept: localStorage.getItem('pch.view'), said: document.querySelector('.toast.shown')?.textContent ?? '',
        shown: Object.fromEntries(['.dials', '.truck', '.lamps', '.limit', '.next', '.spot', '.mirror'].map((q) => [q.slice(1), shown(`.display ${q}`)])),
      };
    },
  };
  window.t = t;
});
const run = (body, arg) => page.evaluate(
  ({ body, arg }) => new Function('g', 't', 'arg', `return (async () => { ${body} })()`)(window.pch, window.t, arg), { body, arg });
const look = () => run('return t.look();');
/** Presses a key, and lets one frame pass. */
const press = async (key, frames = 1) => { await page.keyboard.press(key); return run('t.frames(arg); return t.look();', frames); };
/** Holds a key for a while. What is there at the end is told while it is still down. */
const hold = async (key, frames = 40) => {
  await page.keyboard.down(key);
  return { seen: await run('t.frames(arg); return t.look();', frames), up: () => page.keyboard.up(key) };
};
const picture = async (name) => {
  if (!pictures) return;
  await run('await t.paint();');
  await page.screenshot({ path: `${pictures}/${name}.png` });
};
const near = (a, b, far) => Math.hypot(...a.map((v, i) => v - b[i])) < far;

// ---------------------------------------------------------------- the start screen, and the keys for the views
await prepare();
await run('t.frames(3);');
let v = await look();
check('the start screen shows the car from behind', v.at[2] < -4 && Math.abs(v.left) < 10, v);
await run('await t.drive(16250);');
const names = [];
for (let k = 0; k < 5; k++) { names.push((await look()).view); await press('KeyC'); }
check('C goes from behind to the seat, the hood, all round and behind again', names.join() === 'chase,seat,hood,orbit,chase', names);
const straight = [];
for (const key of ['Digit1', 'Digit2', 'Digit3', 'Digit4']) straight.push((await press(key)).view);
check('1 to 4 go straight to seat, hood, behind and all round', straight.join() === 'seat,hood,chase,orbit', straight);
const said = [(await look()).said, (await run('t.frames(70); return t.look();')).said];
await run('g.ui.toasts.hide();');
await press('Digit3');
said.push((await press('Digit4', 200)).said);
check('whoever stays in the view from all around reads how to look around there, but only once', said.join('|') === '|Drag to look around. Scroll to go closer or farther away.|', said);
await press('Digit3');
await run('g.around = 0;'); // somebody who has not read it yet
const passing = [(await press('Digit4', 70)).said, (await press('KeyC')).said, (await press('Digit4', 70)).said];
await run('g.ui.toasts.hide();');
check('it goes when the view is left, and comes again for whoever had no time to read it', passing.join('|') === `${said[1]}||${said[1]}`, passing);

/** Every change is a cut: the very first frame is in its place, with the right lens and with the display arranged for it. */
for (const [key, view, fits] of [
  ['Digit1', 'seat', (q) => near(q.at, q.eyes, 0.02) && q.fov === 55 && q.near < 0.05],
  ['Digit3', 'chase', (q) => q.at[2] < -5 && q.near === 0.1],
  ['Digit2', 'hood', (q) => q.at[2] > 0.4 && q.fov === 60],
  ['Digit4', 'orbit', (q) => q.at[2] > 3 && q.fov === 45],
  ['Digit1', 'seat', (q) => near(q.at, q.eyes, 0.02)],
]) {
  v = await press(key);
  const later = await run('t.frames(20); return t.look();');
  const stays = near(v.at, later.at, 0.03) && Math.abs(v.left - later.left) < 0.5;
  check(`${view}: the first picture is the right one`, v.view === view && v.arranged === view && fits(v) && stays, { v, later });
}
await press('KeyF', 3);
v = await look();
check('F flies off, from behind the car and not through its roof', v.view === 'fly' && v.at[2] < -4 && v.kept === 'seat', v);
v = await press('KeyF');
await run('await t.drive();');
check('and goes back to the seat', v.view === 'seat', v);

// ---------------------------------------------------------------- it is kept for the next time
await page.goto(`${server.url}?manual&quality=${quality}&vehicle=car`);
await page.waitForFunction(() => document.body.dataset.state === 'loaded', null, { timeout: 120000 });
await prepare();
await run('t.frames(3);');
v = await look();
check('the next time the page is opened the start screen shows the car from behind all the same', v.view === 'seat' && v.at[2] < -4, v);
await run('await t.drive(16250);');
v = await look();
check('and the drive begins in the seat', v.view === 'seat' && near(v.at, v.eyes, 0.05), v);
{
  const shy = await browser.newPage();
  const trouble = [];
  shy.on('pageerror', (e) => trouble.push(e.message));
  await shy.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError'); } }); });
  await shy.goto(`${server.url}?manual&quality=low&vehicle=car`);
  await shy.waitForFunction(() => document.body.dataset.state === 'loaded', null, { timeout: 120000 });
  const seen = await shy.evaluate(() => {
    const g = window.pch;
    g.state = 'driving';
    g.ui.fog.root.classList.add('lifted');
    g.ui.playing();
    const first = g.cameras.mode;
    g.input.events.emit('press', 'viewOrbit');
    return [first, g.cameras.mode];
  });
  check('a browser that keeps nothing starts from behind, and the keys work', seen.join() === 'chase,orbit' && trouble.length === 0, { seen, trouble });
  await shy.close();
}

// ---------------------------------------------------------------- looking round, by keys and by mouse
/** What each key does in each view: which way the view turns at least, degrees to the left and down. */
const turns = async (vehicle) => {
  for (const [digit, view, least] of [['Digit1', 'seat', 20], ['Digit2', 'hood', 60], ['Digit3', 'chase', 60], ['Digit4', 'orbit', 20]]) {
    const start = await press(digit, 30);
    const wrong = [];
    for (const [key, left, down] of [['KeyJ', 1, 0], ['KeyL', -1, 0], ['KeyI', 0, -1], ['KeyK', 0, 1]]) {
      const before = await look();
      const { seen, up } = await hold(key);
      const [aside, tipped] = [((seen.left - before.left + 540) % 360) - 180, seen.down - before.down];
      if (left ? aside * left < least : tipped * down < 4) wrong.push([key, aside, tipped]);
      await up();
      await run('t.frames(50);');
    }
    const end = await look();
    const stays = view === 'orbit';
    const back = Math.abs(end.left - start.left) < 2 && Math.abs(end.down - start.down) < 2;
    check(`${vehicle}, ${view}: J, L, I and K look left, right, up and down${stays ? '' : ', and the view comes back'}`,
      wrong.length === 0 && (stays || back), { wrong, start, end });
  }
};
await turns('car');
await press('Digit1', 20);
await page.mouse.move(700, 300);
await page.mouse.down();
await page.mouse.move(500, 340, { steps: 4 });
v = await run('t.frames(2); return t.look();');
await page.mouse.up();
check('dragging the mouse in the seat turns the head', v.left > 40 && v.down > 8, v);
v = await run('t.frames(60 * 9); return t.look();');
check('and after a while it looks ahead again', Math.abs(v.left) < 3, v);

for (const [digit, view, where] of [
  ['Digit1', 'seat', (q) => Math.abs(q.at[0]) < 0.15],
  ['Digit2', 'hood', (q) => q.at[2] < -2],
  ['Digit3', 'chase', (q) => q.at[2] > 4],
]) {
  await press(digit, 20);
  const { seen, up } = await hold('KeyO', 60);
  check(`O looks back from the ${view}`, Math.abs(seen.left) > 165 && where(seen), seen);
  await picture(`car-${view}-back`);
  await up();
  const after = await run('t.frames(60); return t.look();');
  check('and ahead again', Math.abs(after.left) < 6, after);
  await picture(`car-${view}`);
}

// ---------------------------------------------------------------- behind a menu everything stands still
await press('Digit1', 5);
await run('g.vehicle.command("automatic");');
await page.keyboard.down('KeyW');
await run('t.frames(60 * 4);');
const [moving, menu, resumed] = [await look(), await press('Escape', 40), await press('Escape', 1)];
await page.keyboard.up('KeyW');
check('the head does not nod when the menu stops the game, nor when it goes on',
  near(moving.at, menu.at, 0.002) && near(menu.at, resumed.at, 0.004), { moving, menu, resumed });

await press('Digit4', 40);
const [still, opened] = [await look(), await press('Escape', 20)];
await page.mouse.move(700, 300); // between the two signs of the menu
await page.mouse.down();
await page.mouse.move(600, 330, { steps: 4 });
const dragged = await run('t.frames(1); return t.look();');
await page.mouse.up();
const [rests, goes] = [await run('t.frames(20); return t.look();'), await press('Escape', 30)];
const turnedBy = (p, q) => Math.abs(((p.left - q.left + 540) % 360) - 180);
check('all round: behind the menu the picture stands still until the mouse drags it, which shows at once and is all there is when the game goes on',
  near(still.at, opened.at, 0.01) && turnedBy(dragged, opened) > 15 && near(dragged.at, rests.at, 0.001) && near(rests.at, goes.at, 0.3), { still, opened, dragged, rests, goes });

// ---------------------------------------------------------------- the wheel of the mouse, and a touchpad
const farther = async (pixels, events) => {
  const before = Math.hypot(...(await look()).at);
  for (let k = 0; k < events; k++) await page.mouse.wheel(0, pixels);
  return Math.hypot(...(await run('t.frames(40); return t.look();')).at) / before;
};
const swiped = [await farther(100, 3), await farther(-5, 60)];
check('all round: 60 small events of a touchpad take the camera about as far as 3 notches of a mouse wheel', swiped[0] > 1.15 && swiped[0] * swiped[1] < 1.12 && swiped[0] * swiped[1] > 0.85, swiped);

// ---------------------------------------------------------------- another picture quality while the camera flies
await press('KeyF', 2);
for (const key of ['KeyW', 'KeyE']) await page.keyboard.down(key);
await run('t.frames(60 * 3);');
for (const key of ['KeyW', 'KeyE']) await page.keyboard.up(key);
/** On the map: the car itself is put back into its lane when the scenery is made afresh. */
const aloft = `const { position: p } = g.camera; return [g.origin.toMapX(p.x), p.y, g.origin.toMapZ(p.z)];`;
const flown = await run(`t.frames(60); ${aloft}`);
const over = Math.hypot(...(await look()).at);
for (const q of [quality === 'low' ? 'medium' : 'low', quality]) {
  const at = await run(`g.setQuality(arg); await t.drive(); ${aloft}`, q);
  check(`the free camera stays in the air when the picture quality changes to ${q}`, (await look()).view === 'fly' && near(at, flown, 0.01) && over > 50, { flown, at, over });
}
// from miles away, where there is no land around the car any more
for (let k = 0; k < 11; k++) await page.mouse.wheel(0, -100); // as fast as it can
for (const key of ['ShiftLeft', 'KeyW']) await page.keyboard.down(key);
await run('t.frames(60 * 4);');
for (const key of ['ShiftLeft', 'KeyW']) await page.keyboard.up(key);
const lifted = await run(`
  t.frames(60);
  await t.paint();
  const { x, z } = g.vehicle.object.position;
  const around = g.section.arrived(g.origin.toMapX(x), g.origin.toMapZ(z), { near: 350, mid: 1500 });
  g.setQuality(arg);
  while (g.ui.covered) { t.frames(1, 0.05); await new Promise((r) => setTimeout(r, 8)); }
  const { fog: { readyUpdates } } = g.ui;
  return { around, readyUpdates, state: g.state, far: g.camera.position.distanceTo(g.vehicle.object.position) };`, quality === 'low' ? 'medium' : 'low');
check('from miles away the fog of another picture quality lifts as soon as the land around the camera is there, and one can fly on',
  lifted.far > 2500 && lifted.around < 1 && lifted.readyUpdates > 2 && lifted.state === 'driving', lifted);
await run('g.setQuality(arg); await t.drive();', quality);
v = await press('KeyF', 2);
await run('await t.drive();');
check('and goes back to the car', v.view === 'orbit' && Math.hypot(...v.at) < 30, v);
const stands = await run(`
  t.frames(60);
  const { s, d, onRoad } = g.where();
  const { object, bodies: [body], wheelsDown, speed } = g.vehicle;
  return { onRoad, wheelsDown, speed, over: object.position.y - body.restHeight - g.section.road.height(s, d) };`);
check('which stands on the road there', stands.onRoad && stands.wheelsDown === 4 && Math.abs(stands.over) < 0.03 && Math.abs(stands.speed) < 0.1, stands);

// ---------------------------------------------------------------- what is on the screen in the seat
await run('await t.drive(16250);');
const plates = ({ shown: { dials, truck, lamps } }) => [dials, truck, lamps].map(Number).join('');
v = await press('Digit1');
check('with gauges that can be read the plates go away at once; speed limit, next landmark and place stay',
  plates(v) === '000' && v.shown.limit && v.shown.next && v.shown.spot, v);
v = await press('KeyU');
check('U brings them back and says so', plates(v).startsWith('1') && v.said === 'Instruments on', v);
v = await press('KeyU');
check('and once more puts them away', plates(v) === '000' && v.said === 'Instruments off', v);
v = await press('Digit3');
check('from behind they are there', plates(v).startsWith('1'), v);
v = await press('KeyU');
const elsewhere = [await press('Digit4'), await press('Digit1')].map(plates);
check('until U puts them away there too, in every view', [plates(v), ...elsewhere].every((p) => p === '000'), { v, elsewhere });
await press('Digit3');
await press('KeyU');
await run('g.dashboard = g.vehicle.cockpit; g.vehicle.cockpit = null;');
v = await press('Digit1');
check('in a model without gauges they are there in the seat', plates(v).startsWith('1'), v);
await run('g.vehicle.cockpit = g.dashboard;');

// ---------------------------------------------------------------- what the messages say about the view and the window, and what is painted for nobody
v = await press('KeyZ');
check('Z in the seat of the car says how to see its mirrors', v.said === 'Hold J or L to see the mirrors on the doors', v.said);
await press('KeyF', 3);
v = await press('KeyP');
check('in the air the message about auto-drive says nothing of steering and braking, which move the camera there', v.said === 'Auto-drive on', v.said);
await press('KeyP');
await press('KeyF');
await run('await t.drive(16250);');
/** Which inside of the vehicle is painted: the fine one, the plain one or none. */
const inside = () => run(`
  const painted = (part) => !part || (part.visible && painted(part.parent));
  return ['cabin', 'cabin_far'].filter((name) => { const part = g.vehicle.object.getObjectByName(name); return part && painted(part); }).join();`);
const indoors = async (vehicle) => {
  await press('Digit1');
  const seat = await inside();
  await press('Digit2', 5);
  const ahead = await inside();
  await page.mouse.move(860, 400);
  await page.mouse.down();
  await page.mouse.move(420, 400, { steps: 6 });
  await run('t.frames(5);');
  const round = await inside();
  await page.mouse.up();
  await run('g.cameras.snap(); t.frames(2);');
  check(`${vehicle}: from the hood the inside is painted only when one looks round to a window`,
    [seat, ahead, round].join() === 'cabin,,cabin', { seat, ahead, round });
};
await indoors('car');

// ---------------------------------------------------------------- the truck
await run('await g.setVehicle("truck-full"); await t.drive(16250);');
await turns('truck');
await indoors('truck');
await page.setViewportSize({ width: 700, height: 420 });
v = await press('KeyZ');
check('truck: where the window is too small for the mirrors, Z says so and changes nothing',
  v.said === 'This window is too small for the mirrors' && (await run('return g.mirrorSwitch.wish;')) === null, v.said);
await page.setViewportSize({ width: 1280, height: 720 });
v = await press('Digit1', 30);
check('truck: plates, gauges and lamps go away in the seat', plates(v) === '000' && v.shown.limit, v);
check('and there are no mirrors on the screen as long as it drives ahead', !v.shown.mirror, v);
await picture('truck-seat');
for (const [key, name] of [['KeyJ', 'left'], ['KeyL', 'right']]) {
  const { up } = await hold(key);
  await picture(`truck-seat-${name}`);
  await up();
}
await run('t.frames(60);');
await page.keyboard.down('KeyS');
v = await run('t.frames(60 * 3); return t.look();');
check('backing up brings the mirrors', v.shown.mirror, v);
await picture('truck-seat-backing');
let { seen, up } = await hold('KeyO', 60);
check('they are out of the way while the driver leans out of the window',
  !seen.shown.mirror && Math.abs(seen.at[0]) > 1.4 && Math.abs(seen.left) > 165, seen);
await picture('truck-seat-back');
await up();
v = await run('t.frames(60); return t.look();');
check('and there again afterwards', v.shown.mirror, v);
await page.keyboard.up('KeyS');
for (const [digit, view] of [['Digit2', 'hood'], ['Digit3', 'chase']]) {
  await press(digit, 20);
  ({ seen, up } = await hold('KeyO', 20));
  check(`truck: O looks back from the ${view}`, Math.abs(seen.left) > 165 && (view === 'hood' ? seen.at[2] < -15 : seen.at[2] > 10), seen);
  await picture(`truck-${view}-back`);
  await up();
}
await press('Digit4', 30);
await picture('truck-orbit');

// ---------------------------------------------------------------- the first picture from all round, and the trailer that comes off
/** What lies on the front of the vehicle when somebody sees it from all round for the first time. */
const onTheFront = () => run(`
  g.cameras.orbit.stands.clear();
  g.cameras.snap();
  g.hudAt = 0;
  t.frames(2);
  await new Promise((r) => setTimeout(r, 100));
  const { bodies: [body], dash, object } = g.vehicle;
  const V = object.position.constructor;
  g.camera.updateMatrixWorld(true);
  const [low, nose, wide] = [-body.restHeight, body.middle.z + body.length / 2, body.width / 2];
  const face = [[wide, 0.15, nose - 0.3], [-wide, 0.15, nose - 0.3], [-wide, 0.15, nose - 1], [0.8 * wide, dash.truck ? 2.1 : 0.85, nose], [-0.8 * wide, dash.truck ? 2.1 : 0.85, nose]].map(([x, y, z]) => {
    const p = body.object.localToWorld(new V(x, low + y, z)).project(g.camera);
    return [((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight];
  });
  const [xs, ys] = [face.map((p) => p[0]), face.map((p) => p[1])];
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return ['.dials', '.truck', '.limit', '.lamps', '.where', '.next', '.tools', '.spot'].filter((q) => {
    const n = document.querySelector('.display ' + q);
    const r = n.getBoundingClientRect();
    return n.checkVisibility({ visibilityProperty: true }) && r.left < right && r.right > left && r.top < bottom && r.bottom > top;
  }).concat(Math.min(left, top) < 0 ? 'the edge of the window' : []);`);
await run('await t.drive(16250);');
for (const [width, height] of [[1280, 720], [1366, 768], [1920, 1080]]) {
  await page.setViewportSize({ width, height });
  await press('Digit4', 2);
  const wrong = await onTheFront();
  check(`truck: nothing lies on its front in the first picture from all round in a window of ${width} by ${height}`, wrong.length === 0, wrong);
  if (width === 1280) await picture('truck-orbit-first');
}
await page.setViewportSize({ width: 1280, height: 720 });
/** From inside the highest bush near the vehicle: how much of the picture becomes another one when plants make room for the camera. */
const cleared = await run(`
  const views = ['seat', 'hood', 'chase', 'orbit'].map((mode) => { g.cameras.mode = mode; t.frames(2); return g.world.clearing; });
  const HIGH = { coyoteBrush: 1.15, sagebrush: 0.9, coffeeberry: 1.95 };
  const { x, y, z } = g.vehicle.object.position;
  const to = { x: g.origin.toMapX(x), y, z: g.origin.toMapZ(z) };
  const bushes = [];
  for (const { x0, z0, groups } of g.world.plants.layers.find((l) => l.name === 'scrub').squares.values()) for (const [name, high] of Object.entries(HIGH)) {
    const { place, count } = groups[name] ?? { count: 0 };
    for (let k = 0; k < count; k++) {
      const [px, py, pz, size] = place.subarray(4 * k, 4 * k + 4);
      const far = Math.hypot(x0 + px - to.x, z0 + pz - to.z);
      if (far > 12 && far < 45) bushes.push({ x: x0 + px, y: py + 0.6 * high * size, z: z0 + pz, high: high * size });
    }
  }
  g.look(bushes.sort((a, b) => b.high - a.high)[0], to);
  await t.paint();
  const small = Object.assign(document.createElement('canvas'), { width: 64, height: 36 });
  const pen = small.getContext('2d', { willReadFrequently: true });
  const [full, clear] = [false, true].map((clearing) => {
    Object.defineProperty(g.world, 'clearing', { configurable: true, get: () => clearing, set() {} });
    g.frame(1e-4);
    pen.drawImage(g.renderer.canvas, 0, 0, 64, 36);
    return pen.getImageData(0, 0, 64, 36).data;
  });
  delete g.world.clearing;
  g.world.clearing = true;
  g.cameras.snap();
  t.frames(2);
  let others = 0;
  for (let k = 0; k < full.length; k += 4) if ([0, 1, 2].reduce((sum, c) => sum + Math.abs(full[k + c] - clear[k + c]), 0) > 40) others++;
  return { views, share: others / (64 * 36) };`);
check('plants right in front of the camera that goes round do not fill its picture, and are there in every other view',
  cleared.views.join() === 'false,false,false,true' && cleared.share > 0.5, cleared);
await run('Object.assign(g.cameras.orbit.stands.get(g.vehicle.name), { round: 3, above: 0.2, far: 12 }); g.cameras.snap(); t.frames(60);'); // from behind
await press('KeyG', 1);
const rushes = await run(`
  let [fastest, turns] = [0, 0];
  const { position, quaternion } = g.camera;
  for (let k = 0; k < 60 * 10; k++) {
    const [at, way] = [position.clone(), quaternion.clone()];
    t.frames(1);
    fastest = Math.max(fastest, at.distanceTo(position) * 60);
    turns = Math.max(turns, (way.angleTo(quaternion) * 180 / Math.PI) * 60);
  }
  return { fastest, turns, trailer: g.vehicle.dash.truck.trailer };`);
check('truck: from behind the camera rises calmly over a trailer that comes off, and shows the cab',
  rushes.trailer === 'off' && rushes.fastest < 14 && rushes.turns < 50, rushes);
await picture('truck-orbit-trailer-off');
await run('await t.drive(16250);');

// ---------------------------------------------------------------- nothing that one needs lies on something else that one needs
/** The driver's lane 20 to 120 m ahead wherever he may be on the road, both ways: meters to the left, up from his wheels and ahead. */
await run(`
  const { road } = g.section;
  t.lane = [1, -1].flatMap((way) => Array.from({ length: Math.floor((road.length - 400) / 20) }, (_, k) => 200 + 20 * k).flatMap((s) => {
    const [here, next] = [0, 6].map((ahead) => road.offset(s + ahead * way, 1.8 * way));
    const far = Math.hypot(next.x - here.x, next.z - here.z);
    const [x, z, climbs] = [(next.x - here.x) / far, (next.z - here.z) / far, (next.y - here.y) / far];
    return Array.from({ length: 11 }, (_, k) => road.offset(s + (20 + 10 * k) * way, 1.8 * way)).map((p) => {
      const ahead = (p.x - here.x) * x + (p.z - here.z) * z;
      return [(p.x - here.x) * z - (p.z - here.z) * x, p.y - here.y - climbs * ahead, ahead];
    });
  }));`);
/**
 * Whatever sticks out of the window or lies on something else: signs on signs and, in the seat, signs on what the driver looks at. That is found in the
 * model: dials, round their needles, what is drawn on the dashboard, the glass of the mirrors, and his lane ahead. While he looks to one side only the
 * mirrors on the doors count, and signs in front of them have to be faint. The instruments have to be in the lower left corner, and in front of his lane at
 * no place of the road. In the corner they may cover the edge of a dial, and in windows less than 1000 pixels wide more of it.
 */
const crowded = (aside = false) => run(`
  const { object, views, bodies } = g.vehicle;
  const { camera } = g;
  const V = object.position.constructor;
  object.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const shown = (n) => n.checkVisibility({ visibilityProperty: true });
  const PIECES = ['.next', '.tools', '.hint', '.auto', '.truck', '.dials', '.limit', '.lamps li', '.paddle', '.spot', '.mirror'];
  const signs = [...PIECES.flatMap((q) => [...document.querySelectorAll('.display ' + q)]), document.querySelector('.toast')].filter(shown)
    .map((n) => ({ what: n.className || n.title || 'lamp', faint: !!n.closest('.faint'), car: !!n.closest('.car'), r: n.getBoundingClientRect() }));
  const both = (p, q, from, to) => Math.max(0, Math.min(p[to], q[to]) - Math.max(p[from], q[from]) - 0.5);
  const lap = (p, q) => both(p, q, 'left', 'right') * both(p, q, 'top', 'bottom');

  const things = [];
  const thing = (what, points) => {
    const seen = points.map((p) => p.clone().applyMatrix4(camera.matrixWorldInverse));
    if (g.cameras.mode !== 'seat' || seen.some((p) => p.z > -camera.near)) return;
    const [xs, ys] = [[], []];
    for (const p of seen) { p.applyMatrix4(camera.projectionMatrix); xs.push(((p.x + 1) / 2) * innerWidth); ys.push(((1 - p.y) / 2) * innerHeight); }
    const whole = { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
    const r = { left: Math.max(0, whole.left), right: Math.min(innerWidth, whole.right), top: Math.max(0, whole.top), bottom: Math.min(innerHeight, whole.bottom) };
    const part = (Math.max(0, r.right - r.left) * Math.max(0, r.bottom - r.top)) / ((whole.right - whole.left) * (whole.bottom - whole.top));
    if (part > 0.15) things.push({ what, r, high: (whole.bottom - whole.top) / rem }); // a rim that sticks into the picture shows nothing
  };
  const corners = (o) => {
    const at = o.geometry.getAttribute('position');
    return Array.from({ length: at.count }, (_, k) => new V().fromBufferAttribute(at, k).applyMatrix4(o.matrixWorld));
  };
  const glass = {};
  object.traverse((o) => {
    if (o.isMesh && /^mirror_/.test(o.material.name)) (glass[o.material.name] ??= []).push(...corners(o));
    if (!/^needle_/.test(o.name)) return;
    const pin = o.getWorldPosition(new V());
    const [x, y] = [new V().setFromMatrixColumn(o.matrixWorld, 0), new V().setFromMatrixColumn(o.matrixWorld, 1)];
    let long = 0.025;
    o.traverse((m) => { if (m.isMesh) for (const p of corners(m)) long = Math.max(long, p.distanceTo(pin)); });
    const angles = Array.from({ length: 24 }, (_, k) => (k * Math.PI) / 12);
    thing(o.name, angles.map((a) => pin.clone().addScaledVector(x, long * Math.cos(a)).addScaledVector(y, long * Math.sin(a))));
  });
  for (const [name, points] of Object.entries(glass)) thing(name, points);
  const { display, map } = g.vehicle.cockpit ?? {};
  if (display) thing('display', display.piece.meshes.flatMap(corners));
  if (map) thing('screen', map.piece.meshes.flatMap(corners));
  const { x, z } = views.driver;
  for (const ends of [[12, 30], [30, 400]]) thing('road', ends.flatMap((far) => [-1.8, 1.8].map((side) => object.localToWorld(new V(x + side, -bodies[0].restHeight, z + far)))));

  // what the page says as well may be covered: the same dials while the instruments are there, mirrors while they are on the page; and what is too small
  const { readable, again } = g.displaySwitch.cabin;
  const [plates, panels] = [document.querySelector('.display .dials'), document.querySelector('.display .mirror')].map((n) => !!n && shown(n));
  const needed = things.filter(({ what, high }) => {
    if (arg) return /^mirror_(left|right)(_wide)?$/.test(what);
    if (/^mirror/.test(what)) return !/_hood$/.test(what) && high > 1.8 && (what === 'mirror_inside' || !panels);
    return what === 'road' || (what === 'screen' ? high > 3.8 : !plates || (readable && !again.includes(what)));
  });
  const instruments = plates ? signs.filter(({ car }) => car) : [];
  const [dials, others] = [true, false].map((yes) => needed.filter(({ what }) => /^(needle_|display)/.test(what) === yes));
  const corner = () => {
    const speed = instruments.find(({ what }) => what === 'dials').r;
    const toPicture = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).multiply(object.matrixWorld);
    const lane = t.lane.map(([left, up, ahead]) => new V(left, up - bodies[0].restHeight, ahead).applyMatrix4(toPicture))
      .map(({ x, y }) => [((x + 1) / 2) * innerWidth, ((1 - y) / 2) * innerHeight]);
    const onLane = ({ r }) => lane.some(([x, y]) => x > r.left && x < r.right && y > r.top && y < r.bottom);
    const hidden = ({ r }) => instruments.reduce((sum, a) => sum + lap(a.r, r), 0) / ((r.right - r.left) * (r.bottom - r.top));
    return [
      ...(speed.left + speed.right > innerWidth || speed.bottom < innerHeight - 2 * rem ? ['instruments not in the corner'] : []),
      ...instruments.filter((a) => /dials|truck|limit/.test(a.what) && onLane(a)).map((a) => a.what + ' on the road in a bend'), // the lamps come and go
      ...dials.filter((b) => innerWidth >= 1000 && hidden(b) > 0.25).map((b) => 'more than the edge of ' + b.what + ' covered'),
    ];
  };
  return [
    ...signs.filter(({ r }) => r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight).map((b) => b.what + ' outside'),
    ...signs.flatMap((a, i) => signs.slice(i + 1).filter((b) => lap(a.r, b.r)).map((b) => a.what + ' on ' + b.what)),
    ...signs.flatMap((a) => (instruments.includes(a) ? others : needed).filter((b) => lap(a.r, b.r) && !(arg && a.faint)).map((b) => a.what + ' on ' + b.what)),
    ...(plates && !arg && g.cameras.mode === 'seat' && innerHeight >= 420 ? corner() : []), // in a lower window a wide view leaves no room there
  ];`, aside);
const WINDOWS = [
  [360, 640], [480, 800], [640, 360], [700, 420], [800, 600], [1024, 600], [1024, 768], [1280, 720], [1366, 650],
  [1920, 1080], [2560, 1080], [2560, 1440], [3440, 1440],
];
const HINTS = { car: 'The road is closed here: turn around, or press {map} to go somewhere else.', truck: 'Kingpin 28 in back, 11 in to the right. Slower!' };
const LAMPS = { car: ['parkingBrake', 'stabilityOff', 'abs', 'stability'], truck: ['parkingBrake', 'antiLockOff', 'lowAir', 'hotBrakes', 'abs', 'stability'] };
/** Puts everything on the screen that can be there at the same time. `instruments` and `mirrors` are what the player wants, or null if he leaves it to the game. */
const fill = async (vehicle, view, { fov, instruments = null, mirrors = false, talk = true }) => {
  await run(`
    const { ui, input: { controls } } = g;
    const slider = g.vehicle.dash.truck ? 'truckSeatView' : 'seatView';
    controls.turn(slider, arg.fov ?? controls.start(slider));
    g.cameras.mode = arg.view;
    g.displaySwitch.wish = arg.instruments;
    g.mirrorSwitch.wish = arg.mirrors;
    g.hudAt = 0;
    t.frames(2);
    const lamps = Object.fromEntries(Object.keys(g.vehicle.dash.lamps).map((name) => [name, arg.lamps.includes(name)]));
    for (let k = 0; k < 3; k++) ui.gauges(1 / 60, 50, { ...g.vehicle.dash, lamps });
    const next = { name: 'Point Sur Lighthouse', miles: 12.4 };
    ui.hud({ ...ui.last, autodrive: true, place: 'Near Garrapata State Park', next, hint: arg.talk ? arg.hint : null });
    if (arg.talk) ui.toast('Manual shifting: {shiftUp} up, {shiftDown} down');
    else ui.toasts.hide();`, { view, fov, instruments, mirrors, talk, hint: HINTS[vehicle], lamps: LAMPS[vehicle] });
};
await page.addStyleTag({ content: '.toast.toast.toast { transition: none; }' }); // it is in its place at once
for (const vehicle of ['truck', 'car']) {
  if (vehicle === 'car') await run('await g.setVehicle("car");');
  await run('await t.drive(16250);');
  const away = [];
  for (const [width, height] of WINDOWS) {
    await page.setViewportSize({ width, height });
    const wrong = [];
    const seat = [
      {}, { talk: false }, { instruments: true }, ...[35, 45, 70, 80].flatMap((fov) => [{ fov }, { fov, instruments: true }]),
      ...(vehicle === 'truck' ? [undefined, 45, 80] : []).flatMap((fov) => [{ mirrors: true, fov }, { mirrors: true, instruments: true, fov }]),
    ];
    for (const how of seat) {
      await fill(vehicle, 'seat', how);
      const found = await crowded();
      if (found.length) wrong.push([how, found]);
    }
    for (const view of ['hood', 'chase', 'orbit', 'fly']) {
      for (const how of [{}, { instruments: false }, { mirrors: vehicle === 'truck' }]) {
        await fill(vehicle, view, how);
        const found = await crowded();
        if (found.length) wrong.push([view, how, found]);
      }
    }
    for (const how of [{}, { fov: 80 }]) {
      await fill(vehicle, 'seat', how);
      for (const [key, side] of [['KeyJ', 'left'], ['KeyL', 'right']]) {
        const { up } = await hold(key);
        await run('g.hudAt = 0; t.frames(1);');
        const found = (await crowded(true)).filter((what) => / on mirror_/.test(what));
        if (found.length) wrong.push([`looking ${side}`, how, found]);
        await up();
        await run('t.frames(50);');
      }
    }
    check(`${vehicle}: no sign lies on anything that one needs in a window of ${width} by ${height}, in no view, narrow or wide`, wrong.length === 0, wrong);
    await fill(vehicle, 'seat', {});
    if (plates(await look()) === '000') away.push(`${width}x${height}`);
    await picture(`${vehicle}-seat-${width}x${height}`);
    if (vehicle === 'truck') {
      await fill(vehicle, 'seat', { mirrors: true });
      await picture(`${vehicle}-seat-${width}x${height}-mirrors`);
    }
  }
  const large = ['1280x720', '1366x650', '1920x1080', '2560x1080', '2560x1440', '3440x1440'];
  check(`${vehicle}: as the game begins the dashboard is enough in windows of usual size, and in small ones the plates help`,
    large.every((size) => away.includes(size)) && !away.some((size) => /^(360|480|640|700)x/.test(size)), away);
  await run('g.displaySwitch.wish = g.mirrorSwitch.wish = null; g.ui.toasts.hide(); t.frames(1);');
  if (vehicle === 'truck') { // where the name of the place stands under the sign with the next landmark, so in the place of the left mirror
    await page.setViewportSize({ width: 1024, height: 768 });
    await run('g.input.controls.turn("truckSeatView", 55); g.displaySwitch.wish = true; t.frames(15);');
    const before = await crowded();
    v = await press('KeyZ', 15);
    const after = await crowded();
    check('truck: when the mirrors come up the signs make room for them', v.shown.mirror && before.length === 0 && after.length === 0, { before, after });
    await run('g.displaySwitch.wish = g.mirrorSwitch.wish = null; t.frames(1);');
  }
  await run('const { controls } = g.input; for (const name of ["seatView", "truckSeatView"]) controls.turn(name, controls.start(name));');
  await page.setViewportSize({ width: 1280, height: 720 });
}

// ---------------------------------------------------------------- a steady 55 mph
const trembles = await run(`
  await t.drive(22300);
  g.cameras.mode = 'seat';
  g.setAutodrive(true);
  for (let k = 0; k < 60 * 25 && g.vehicle.speed < 23.5; k++) t.frames(1);
  const { views, object } = g.vehicle;
  const V = object.position.constructor;
  const out = {};
  for (const fps of [60, 75, 144]) {
    const [dash, far] = [[], []];
    for (let k = 0; k < fps; k++) {
      t.frames(1, 1 / fps);
      g.camera.updateMatrixWorld(true);
      const p = object.localToWorld(views.driver.clone().add(new V(0, -0.27, 0.7))).project(g.camera);
      const ahead = new V(0, 0, 1).applyQuaternion(object.quaternion).setY(0).setLength(5000).add(g.camera.position).project(g.camera);
      dash.push([p.x * innerWidth / 2, p.y * innerHeight / 2]);
      far.push([ahead.x * innerWidth / 2, ahead.y * innerHeight / 2]);
    }
    const jolt = ([ax, ay], [bx, by], [cx, cy]) => Math.hypot(ax - 2 * bx + cx, ay - 2 * by + cy);
    const shake = (list) => Math.max(...list.slice(2).map((c, k) => jolt(list[k], list[k + 1], c)));
    out[fps] = [shake(dash), shake(far)].map((n) => +n.toFixed(3));
  }
  return { mph: g.vehicle.speed * 2.237, out };`);
check(`at ${trembles.mph.toFixed(0)} mph neither dashboard nor horizon trembles from one frame to the next (${JSON.stringify(trembles.out)} pixels)`,
  trembles.mph > 50 && Object.values(trembles.out).flat().every((n) => n < 0.35), trembles);

const errors = [...new Set(problems)].filter((p) => !/GPU stall due to ReadPixels|GL Driver Message/.test(p));
check('browser console is clean', errors.length === 0, errors.slice(0, 8).join('\n'));
await browser.close();
server.stop();
console.log(failed ? `\n${failed} checks failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
