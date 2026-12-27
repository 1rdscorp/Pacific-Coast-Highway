// Turn signals, hazard lights and the horn in a real browser: the keys and the gamepad work them, the lamps blink at the right pace and in time with the arrows on
// the screen and on the dashboard, they are amber by day, at night and in the rain, they light the road at night, and nothing is compiled for them. The horn stops
// in a menu, from the air and when the window loses the keyboard. Takes pictures.
//   node tests/e2e/signals.mjs out-dir                   low and high, each with the car and the truck
//   node tests/e2e/signals.mjs out-dir high/car low      only some of it
import { mkdirSync } from 'node:fs';
import { move, pads, plug, XBOX } from './fakePads.mjs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';

const [out, ...some] = process.argv.slice(2);
if (!out) throw new Error('Usage: node tests/e2e/signals.mjs out-dir [quality[/vehicle] ...]');
mkdirSync(out, { recursive: true });
const RUNS = (some.length ? some : ['low', 'high']).flatMap((run) => {
  const [quality, vehicle] = run.split('/');
  return (vehicle ? [vehicle] : ['car', 'truck-full']).map((name) => [quality, name]);
});
/** A straight road between a hillside and the sea. */
const PLACE = 4960;
/** When and in which weather the lamps are looked at. */
const SKIES = [['day', 13, 'clear'], ['night', 23, 'clear'], ['rain', 13, 'rain'], ['rain-night', 23, 'rain']];

const server = await serve();
const { browser, page, problems } = await open(server.url, { width: 1280, height: 720, ui: true, query: `manual&quality=${RUNS[0][0]}&vehicle=${RUNS[0][1]}&time=13&weather=clear`, before: (p) => pads(p) });
page.on('dialog', (d) => d.accept());

await page.evaluate(async () => {
  const g = window.pch;
  const V = g.camera.position.constructor;
  const { arrive, unpainted, pixels } = window.inPage;
  const t = (window.trial = {});
  g.conditions.pace = 0; // the clock stands
  t.go = async (s) => {
    g.ui.playing();
    g.goTo(s, 1);
    await arrive();
    for (let k = 0; k < 3; k++) g.frame(1 / 60);
  };
  /** Lets some seconds pass and paints the last frame. */
  t.pass = async (seconds) => {
    await unpainted(() => { for (let k = 0; k < seconds * 60; k++) g.frame(1 / 60); });
    g.frame(1 / 60);
  };
  /** The same until the lamps have just come on, or gone out, and have had the time for that. */
  t.until = async (flash) => {
    await unpainted(() => { for (const now of [!flash, flash]) for (let k = 0; k < 120 && g.vehicle.outside.flash !== now; k++) g.frame(1 / 60); for (let k = 0; k < 5; k++) g.frame(1 / 60); });
    g.frame(1 / 60);
  };
  /** Looks at the vehicle from outside: so many metres ahead of it or behind it (below 0), and to its left. */
  t.lookAt = (ahead, left, up) => {
    const { camera } = g;
    g.cameras.update = () => {
      const [first, last] = [g.vehicle.bodies[0], g.vehicle.bodies.at(-1)];
      const { object, lamps } = ahead > 0 ? first : last;
      const ends = lamps.lenses.map(({ at }) => at.z);
      const end = ahead > 0 ? Math.max(...ends) : Math.min(...ends);
      const floor = g.section.road.offset(g.where().s, 0).y;
      const place = (x, y, z) => object.localToWorld(new V(x, 0, z)).setY(floor + y);
      camera.position.copy(place(left, up, end + ahead));
      camera.lookAt(place(0, 0.8, end));
      camera.updateMatrixWorld(true);
    };
  };
  t.leave = (mode) => {
    delete g.cameras.update;
    g.cameras.mode = mode;
    g.cameras.snap();
  };
  /** The picture as it is on the page now. It is painted once more, because the browser forgets it. */
  t.shot = () => {
    g.renderer.render(g.scene, g.camera);
    return pixels();
  };
  /**
   * What the lamp of one side has changed from one picture to the other: the mean colours of the spots around its lens that have changed most, lit and dark, those of all
   * around it, where a single drop of rain counts for little, and those of the ground two and a half metres ahead of it or behind it.
   */
  t.compare = (kind, way, lit, dark) => {
    const card = g.renderer.gl.getContext();
    const [w, h] = [card.drawingBufferWidth, card.drawingBufferHeight];
    const { object, lamps } = way === 'ahead' ? g.vehicle.bodies[0] : g.vehicle.bodies.at(-1);
    const at = lamps.signals[way][kind];
    const around = (p, reach) => {
      p.project(g.camera);
      const [x, y] = [Math.round((0.5 + 0.5 * p.x) * w), Math.round((0.5 + 0.5 * p.y) * h)];
      const list = [];
      for (let j = Math.max(0, y - reach); j <= Math.min(h - 1, y + reach); j++) for (let i = Math.max(0, x - reach); i <= Math.min(w - 1, x + reach); i++) list.push((j * w + i) * 4);
      return list;
    };
    const mean = (px, list) => [0, 1, 2].map((c) => Math.round(list.reduce((sum, k) => sum + px[k + c], 0) / list.length));
    const more = (k) => lit[k] + lit[k + 1] - dark[k] - dark[k + 1];
    const near = around(object.localToWorld(at.clone()), 4);
    const lens = around(object.localToWorld(at.clone()), 24).sort((p, q) => more(q) - more(p)).slice(0, 20);
    const ground = object.localToWorld(at.clone().setZ(at.z + (way === 'ahead' ? 2.5 : -2.5)));
    ground.y = g.section.road.offset(g.where().s, 0).y;
    const floor = around(ground, 5);
    return { lit: mean(lit, lens), dark: mean(dark, lens), near: { lit: mean(lit, near), dark: mean(dark, near) }, ground: { lit: mean(lit, floor), dark: mean(dark, floor) } };
  };
  t.programs = () => g.renderer.gl.info.programs.map((p) => p.cacheKey);
});
const trial = (code, arg) => page.evaluate(([code, arg]) => (
  new Function('g', 't', 'arg', `return (async () => { ${code} })()`)(window.pch, window.trial, arg)), [code, arg]);
const picture = (name) => page.screenshot({ path: `${out}/${name}.png` });
const press = (key) => page.keyboard.press(key);
const now = () => trial(`
  const { signal, flash, horn } = g.vehicle.outside;
  const toast = document.querySelector('.toast.shown');
  return {
    signal, flash, horn, arrows: [...document.querySelectorAll('.display .dials .signal')].map((n) => Number(n.classList.contains('lit'))).join(''),
    dash: g.vehicle.cockpit?.display?.picture.arrows.looks() ?? null, says: toast ? toast.textContent : '',
  };`);
const quiet = () => trial('g.ui.toasts.hide();');
const blind = (on) => page.evaluate((on) => { const { renderer } = window.pch; if (on) renderer.render = () => {}; else delete renderer.render; }, on);

// ---------------------------------------------------------------- the keys, without painting
await trial('await t.go(arg);', PLACE);
await blind(true);
await trial('t.leave("chase"); await t.pass(0.2);');
await press('Comma');
await trial('g.frame(1 / 60);');
let v = await now();
check('the key with the comma signals left at once, and as the arrows can be seen nobody says so', v.signal === 'left' && v.flash && v.says === '', v);
await trial('g.frame(1 / 60);');
check('the left arrow on the screen is lit', (await now()).arrows === '10', await now());
/** Every frame of a minute: when the lamps come on, and whether the arrows go with them. */
const minute = await trial(`
  const list = [];
  let apart = 0;
  for (let k = 0; k < 3600; k++) {
    g.frame(1 / 60);
    const { flash } = g.vehicle.outside;
    const arrow = document.querySelector('.display .dials .signal').classList.contains('lit');
    apart += Number(arrow !== flash);
    list.push(flash);
  }
  return { flashes: list.filter((on, k) => on && !list[k - 1]).length, lit: list.filter(Boolean).length / list.length, apart };`);
check(`${minute.flashes} flashes a minute, lit for ${(100 * minute.lit).toFixed(0)}% of the time`, Math.abs(minute.flashes - 85) <= 1 && Math.abs(minute.lit - 0.5) < 0.03, minute);
check('the arrow is never more than a frame behind the lamps', minute.apart <= 2 * minute.flashes + 2, minute);
await press('Period');
await trial('for (let k = 0; k < 2; k++) g.frame(1 / 60);');
check('the key with the period changes over to the right', (await now()).signal === 'right' && (await now()).arrows === '01', await now());
await press('Digit8');
await trial('for (let k = 0; k < 2; k++) g.frame(1 / 60);');
v = await now();
check('8 lets both sides blink, and says so', v.signal === 'both' && v.arrows === '11' && v.says === 'Hazard lights on', v);
await press('Digit8');
await trial('for (let k = 0; k < 2; k++) g.frame(1 / 60);');
v = await now();
check('and once more: the turn signal comes back', v.signal === 'right' && v.says === 'Hazard lights off', v);

await press('Escape');
const paused = await trial(`const seen = new Set(); for (let k = 0; k < 90; k++) { g.frame(1 / 60); seen.add(g.vehicle.outside.flash); } return [...seen];`);
check('in the pause they stand still', paused.length === 1, paused);
await press('Escape');
await quiet();
await press('KeyU');
await trial('for (let k = 0; k < 10; k++) g.frame(1 / 60);');
await quiet();
await press('Comma');
await trial('g.frame(1 / 60);');
check('without the instruments a message says what the player has done', (await now()).says === 'Left turn signal on', await now());
await quiet();
await page.keyboard.down('KeyW');
await trial('await t.pass(1.5);');
await page.keyboard.down('KeyA');
await trial('await t.pass(0.9);');
await page.keyboard.up('KeyA');
await trial('await t.pass(1.2);');
await page.keyboard.up('KeyW');
v = await now();
check('after a turn to the left it goes off by itself', v.signal === 'off' && v.says === 'Turn signal off', v);
await press('KeyU');
await press('Digit8');
await press('KeyR');
await trial('await t.go(arg);', PLACE);
check('back on the road nothing blinks any more', (await now()).signal === 'off', await now());

// ---------------------------------------------------------------- the horn
const horn = async (code = '') => { await trial(`${code} for (let k = 0; k < 3; k++) g.frame(1 / 60);`); return (await now()).horn; };
await page.keyboard.down('KeyY');
check('Y honks', await horn());
await page.keyboard.up('KeyY');
check('for as long as it is held', !(await horn()));
await page.keyboard.down('KeyY');
await horn();
check('and not when the window loses the keyboard, without waiting for another frame', await trial('window.dispatchEvent(new Event("blur")); return !g.vehicle.outside.horn;') && !(await horn()));
await trial('window.dispatchEvent(new Event("focus")); if (g.ui.menu) g.resume();');
check('nor afterwards, although nobody has told that the key came up', !(await horn()));
await page.keyboard.up('KeyY');
await page.keyboard.down('KeyY');
await horn();
await press('Escape');
check('nor in the menu', !(await horn()));
await press('Escape');
await page.keyboard.up('KeyY');
await page.keyboard.down('KeyY');
await press('KeyF');
check('nor from the air', !(await horn()));
await press('KeyF');
await page.keyboard.up('KeyY');
await trial('await t.go(arg);', PLACE);
await press('Digit0');
v = await now();
check('0 switches all sound off', v.says === 'Sound off' && await trial('return g.muted;'), v);
await press('Digit0');
check('and on again', (await now()).says === 'Sound on' && !(await trial('return g.muted;')));

// ---------------------------------------------------------------- on a gamepad
await plug(page, 0, XBOX);
await move(page, 0, { b3: 1 });
await horn();
await move(page, 0, { b3: 0 });
await horn();
const tap = async (part) => { await move(page, 0, { [part]: 1 }); await horn(); await move(page, 0, { [part]: 0 }); await horn(); };
const pad = [];
for (const part of ['b14', 'b15', 'b15']) { await tap(part); pad.push((await now()).signal); }
await move(page, 0, { b10: 1 });
pad.push(await horn());
await move(page, 0, { b10: 0 });
pad.push(await horn());
check('the direction pad of a gamepad signals left and right, and the left stick honks', pad.join() === 'left,right,off,true,false', pad);
await blind(false);

// ---------------------------------------------------------------- what they look like
for (const [quality, vehicle] of RUNS) {
  const name = `${quality}, ${vehicle}`;
  await trial('g.setQuality(arg[0]); await g.setVehicle(arg[1]); g.conditions.setTime(13); g.conditions.setWeather("clear", true); await t.go(arg[2]);', [quality, vehicle, PLACE]);
  const [near, high] = vehicle === 'car' ? [6, 1.6] : [9, 2.2];
  let known = null;
  for (const [sky, clock, weather] of SKIES) {
    await trial('g.conditions.setTime(arg[0]); g.conditions.setWeather(arg[1], true); await t.pass(arg[1] === "rain" ? 4 : 1);', [clock, weather]);
    for (const [view, code] of [['behind', `t.lookAt(${-near}, 0.8, ${high});`], ['front', `t.lookAt(${near}, 1.2, ${high});`]]) {
      await trial(`${code} for (let k = 0; k < 2; k++) g.frame(1 / 60);`);
      if (!known) known = await trial('for (const mode of ["seat", "chase"]) { t.leave(mode); await t.pass(0.5); } return t.programs();').finally(() => trial(`${code}`));
      const way = view === 'behind' ? 'back' : 'ahead';
      await press('Comma');
      await trial('await t.until(true); t.lit = t.shot();');
      await picture(`${quality}-${vehicle}-${sky}-${view}-left`);
      await trial('await t.until(false); t.dark = t.shot();');
      await picture(`${quality}-${vehicle}-${sky}-${view}-dark`);
      await press('Comma');
      const { left, right } = await trial('return Object.fromEntries(["left", "right"].map((side) => [side, t.compare(`indicator_${side}`, arg, t.lit, t.dark)]));', way);
      const added = ({ lit, dark }) => lit.map((c, k) => c - dark[k]);
      const [red, green, blue] = view === 'behind' && sky.endsWith('night') ? left.near.lit : left.lit; // its glare then, and not the few spots in the middle of that
      check(`${name}, ${sky}, ${view}: the lamp on the left clearly comes on and goes out`, added(left)[0] + added(left)[1] > 90, left);
      const [one, other] = [left, right].map(({ near: { lit, dark } }) => lit[0] + lit[1] - dark[0] - dark[1]);
      check(`${name}, ${sky}, ${view}: and not the one on the right`, other < 0.4 * one, { left, right });
      // much red, about half as much green, and little blue. In front at night it stands in the white glare of the headlight beside it. A streak of rain before a lamp takes some of its light away
      if (sky.endsWith('night') && view === 'front') check(`${name}, ${sky}, ${view}: it is warmer than the headlight`, red > green + 25 && green > blue + 15, left);
      else check(`${name}, ${sky}, ${view}: it is amber`, red > (weather === 'rain' ? 205 : 225) && green > 0.4 * red && green < (sky === 'rain-night' ? 0.96 : 0.9) * red && blue < 0.7 * green, left);
      if (sky === 'night') {
        const more = added(left.ground);
        check(`${name}, ${sky}, ${view}: it lights the road, amber`, more[0] > (view === 'behind' ? 8 : 0) && more[0] >= more[1] && more[1] >= more[2] - 1, left.ground);
      }
    }
    await press('Digit8');
    await trial('t.leave("seat"); await t.pass(1); await t.until(true);');
    v = await now();
    check(`${name}, ${sky}: both arrows on the dashboard are lit`, v.dash === 'leftArrow+rightArrow', v);
    await quiet();
    await picture(`${quality}-${vehicle}-${sky}-seat-both`);
    await press('Digit8');
    await trial('t.leave("chase"); await t.pass(0.5);');
  }
  const added = await trial('return t.programs().filter((key) => !arg.includes(key)).map((key) => key.slice(0, 120));', known);
  if (quality === RUNS[0][0]) check(`${name}: nothing is compiled for them`, added.filter((key) => !/rain|wet|drop|splash/i.test(key)).length === 0, added);
}
checkConsole(problems);
await browser.close();
finish(server);
