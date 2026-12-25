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
  const dashboards = new Map();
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
        shown: Object.fromEntries(['.dials', '.truck', '.lamps', '.limit', '.next', '.where', '.mirror'].map((q) => [q.slice(1), shown(`.display ${q}`)])),
      };
    },
    /** The speedometer can be read, whether the model has one or not, or there are no gauges. `null` goes back to what it is. */
    legible(yes) {
      const { vehicle } = g;
      if (!dashboards.has(vehicle)) dashboards.set(vehicle, vehicle.cockpit);
      const own = dashboards.get(vehicle);
      const readable = () => Object.assign(Object.create(own ?? { update() {}, guide() {}, setPreset() {} }), { pixels: () => 100 });
      vehicle.cockpit = yes === null ? own : yes ? readable() : null;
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

// ---------------------------------------------------------------- what is on the screen in the seat
await run('await t.drive(16250);');
const plates = ({ shown: { dials, truck, lamps } }) => [dials, truck, lamps].map(Number).join('');
await run('t.legible(true);');
v = await press('Digit1');
check('with gauges that can be read the plates go away at once; speed limit, next landmark and place stay',
  plates(v) === '000' && v.shown.limit && v.shown.next && v.shown.where, v);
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
await run('t.legible(false);');
v = await press('Digit1');
check('in a model without gauges they are there in the seat', plates(v).startsWith('1'), v);
await run('t.legible(null);');

// ---------------------------------------------------------------- the truck
await run('await g.setVehicle("truck-full"); await t.drive(16250);');
await turns('truck');
await run('t.legible(true);');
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
await run('t.legible(null);');

// ---------------------------------------------------------------- everything has its place in the seat, in every window
/** Whatever sticks out of the window, lies on something else, on the road ahead, or on the gauges, the screen and the middle of the steering wheel. */
const crowded = () => run(`
  const PIECES = ['.next', '.tools', '.hint', '.auto', '.truck', '.dials', '.limit', '.lamps li', '.paddle', '.spot', '.mirror'];
  const boxes = [...PIECES.flatMap((q) => [...document.querySelectorAll('.display ' + q)]), document.querySelector('.toast')]
    .filter((n) => n.checkVisibility({ visibilityProperty: true })).map((n) => ({ what: n.className || n.title, r: n.getBoundingClientRect() }));
  const { object, views, dash } = g.vehicle;
  const V = object.position.constructor;
  const { camera } = g;
  camera.updateMatrixWorld(true);
  const spot = (what, at, size) => {
    const p = at.clone().project(camera);
    const radius = (size / at.distanceTo(camera.position)) * camera.projectionMatrix.elements[5] * 0.5 * innerHeight;
    const [x, y] = [((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight];
    return { what, r: { left: x - radius, right: x + radius, top: y - radius, bottom: y + radius } };
  };
  const [dashboard, gauges] = [[], []];
  object.traverse((o) => {
    if (o.name === 'steering_wheel') dashboard.push(spot('middle of the wheel', o.getWorldPosition(new V()), 0.06));
    if (/^needle_/.test(o.name)) gauges.push(spot(o.name, o.getWorldPosition(new V()), /speed|revs/.test(o.name) ? 0.055 : 0.03));
    if (o.name === 'screen' && o.geometry) {
      o.geometry.computeBoundingBox();
      gauges.push(spot(o.name, o.localToWorld(o.geometry.boundingBox.getCenter(new V())), 0.05));
    }
  });
  if (!gauges.length) { // a model without gauges: where they would be, metres
    const [down, ahead, list] = dash.truck ? [0.41, 0.65, [-0.265, -0.12, 0.12, 0.265]] : [0.29, 0.76, [-0.1, 0.1]];
    const at = (x) => object.localToWorld(views.driver.clone().add(new V(x, -down, ahead)));
    for (const x of list) gauges.push(spot('gauge ' + x, at(x), Math.abs(x) > 0.2 ? 0.03 : 0.055));
  }
  // if they are too small to be read, the plates may lie on them
  if (!document.querySelector('.display .dials').checkVisibility()) dashboard.push(...gauges);
  const apart = (p, q) => p.right <= q.left + 0.5 || q.right <= p.left + 0.5 || p.bottom <= q.top + 0.5 || q.bottom <= p.top + 0.5;
  const road = { left: 0.499 * innerWidth, right: 0.501 * innerWidth, top: 0.42 * innerHeight, bottom: 0.55 * innerHeight };
  return [
    ...boxes.filter(({ r }) => r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight).map((b) => b.what + ' outside'),
    ...boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => !apart(a.r, b.r)).map((b) => a.what + ' on ' + b.what)),
    ...boxes.flatMap((a) => dashboard.filter((b) => !apart(a.r, b.r)).map((b) => a.what + ' on ' + b.what)),
    ...boxes.filter((a) => innerHeight > 500 && !apart(a.r, road)).map((a) => a.what + ' on the road'),
  ];`);
const WINDOWS = [
  [700, 420], [800, 600], [1024, 600], [1024, 768], [1280, 720], [1366, 650], [1920, 1080], [2560, 1080], [2560, 1440], [3440, 1440], [480, 800],
];
const HINTS = { car: 'The road is closed here. Turn around, or press {map} to go somewhere else.', truck: 'Kingpin 28 in back, 11 in to the right. Slower!' };
for (const vehicle of ['truck', 'car']) {
  if (vehicle === 'car') await run('await g.setVehicle("car"); await t.drive(16250);');
  await press('Digit1', 5);
  for (const [width, height] of WINDOWS) {
    await page.setViewportSize({ width, height });
    // in a window that is higher than wide, plates have no place where they would not be in the way
    const cases = [[true, false], ...(vehicle === 'truck' ? [[true, true]] : []), ...(width > height ? [[false, false]] : [])];
    for (const [legible, mirrors] of cases) {
      const wrong = await run(`
        t.legible(arg.legible && innerHeight > 500);
        g.mirrorSwitch.wish = arg.mirrors;
        g.hudAt = 0;
        t.frames(1);
        const { ui } = g;
        ui.hud({ ...ui.last, autodrive: true, place: 'Near Garrapata State Park', next: { name: 'Point Sur Lighthouse', miles: 12.4 }, hint: arg.hint });
        ui.toast('Manual shifting: {shiftUp} up, {shiftDown} down');
        await new Promise((r) => setTimeout(r, 300));`, { legible, mirrors, hint: HINTS[vehicle] }).then(crowded);
      const plain = plates(await look()) === '000';
      const what = `${plain ? '' : ' with the plates'}${mirrors ? ' and mirrors' : ''}`;
      check(`${vehicle}: everything has its place in the seat in a window of ${width} by ${height}${what}`,
        wrong.length === 0 && plain === (legible && height > 500), wrong);
      if (legible || height < 500) await picture(`${vehicle}-seat-${width}x${height}${mirrors ? '-mirrors' : ''}`);
    }
  }
  await run('t.legible(null); g.mirrorSwitch.wish = null;');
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
