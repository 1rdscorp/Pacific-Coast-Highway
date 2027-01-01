// Changes keys and buttons the way people do who hold them too long, press two at once, give away what they need, or have nothing but a gamepad
// in hand, and looks at what all the lists, messages and pages say afterwards.
//   node tests/e2e/remapping.mjs [folder for pictures]
import { mkdirSync } from 'node:fs';
import { DUALSENSE, G29, G29_WINDOWS, move, pads, plug, unplug, XBOX } from './fakePads.mjs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';
import { is, player } from './player.mjs';

const pictures = process.argv[2];
if (pictures) mkdirSync(pictures, { recursive: true });
const server = await serve();
const { browser, page, problems } = await open(server.url, { query: 'manual&quality=low&vehicle=car', ui: true, before: pads });

const { press, frames, clear, now, text, line, keysOf, dial, openPage, slot, list, tap } = player(page);
const picture = async (name) => {
  if (!pictures) return;
  await page.evaluate(() => window.pch.frame(0.01));
  await page.screenshot({ path: `${pictures}/${name}.png` });
};
const asks = () => page.locator('.ear').isVisible();
const settings = (change) => page.evaluate(`{ const controls = window.pch.input.controls; ${change} }`);
const change = () => page.getByRole('button', { name: 'Change controls' }).first();
const undo = page.getByRole('button', { name: 'Undo' });
/** Down, and up a moment later, as a hand does it. */
const clickByHand = async (where, on = page) => {
  await where.evaluate((n) => n.scrollIntoView({ block: 'center' }));
  const box = await where.boundingBox();
  await on.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await on.mouse.down();
  await on.waitForTimeout(90);
  await on.mouse.up();
  await on.waitForTimeout(30);
};
/** A key goes down and repeats itself until it is let go. */
const hold = async (key, times = 4) => {
  for (let k = 0; k < times; k++) await page.keyboard.down(key);
  await page.keyboard.up(key);
};

// ---------------------------------------------------------------- keys that are held, and keys that are pressed together
await clear();
await change().click();
const held = [];
for (const key of ['Space', 'Enter']) {
  await slot('camera').click();
  await hold(key);
  held.push([await keysOf('camera'), await asks()]);
}
is('a new key that is held a little longer does not ask again', held, [[['Space'], false], [['Enter'], false]]);
await press('Enter');
check('after that it works in the menu as always', await asks(), await line());
await page.keyboard.down('Slash');
await page.keyboard.down('KeyM');
await page.keyboard.up('KeyM');
await page.keyboard.up('Slash');
is('a second key that is pressed together with the new one does nothing', [await keysOf('camera'), (await now()).panel], [['Slash'], 'controls']);
await slot('camera').click();
await page.keyboard.down('KeyC');
await page.evaluate(() => { for (const type of ['blur', 'focus']) window.dispatchEvent(new Event(type)); }); // meanwhile nobody tells the page that a key comes up
await press('KeyM');
check('but once the window has been away every key works again', (await now()).panel === 'map', await now());
await page.keyboard.up('KeyC');
await press('KeyM');
await change().click();
await slot('camera').click();
await page.keyboard.down('ShiftLeft');
const waits = await asks();
await page.keyboard.down('Equal');
await page.keyboard.up('Equal');
await page.keyboard.up('ShiftLeft');
is('Shift and = is the key with the plus sign', [waits, await keysOf('camera'), await keysOf('flyFast')], [true, ['Equal'], ['ShiftLeft', 'ShiftRight']]);
await slot('camera').click();
await press('Shift+Tab');
const refused = await asks();
await press('ShiftLeft');
is('Shift alone is taken when it is let go, but not if it belonged to a key that was refused', [refused, await keysOf('camera')], [true, ['ShiftLeft']]);
await settings("controls.reset('keys');");

// ---------------------------------------------------------------- the map, help and the menu need keys that do nothing in the menus
const takenAll = [];
for (const [action, k] of [['map', 0], ['help', 0], ['pause', 1]]) {
  await slot(action, k).click();
  for (const key of ['Enter', 'NumpadEnter', 'Space', 'ArrowRight', 'Delete', 'Backspace']) {
    await press(key);
    if (!/^The menus need this one\./.test(await line()) || !(await asks())) takenAll.push([action, key, await line()]);
  }
  await press('Escape');
}
is('none of them can have a key that works the menus', [takenAll, await keysOf('map'), await keysOf('help'), await keysOf('pause')], [[], ['KeyM'], ['KeyH'], ['Escape']]);

// ---------------------------------------------------------------- arrow keys, sliders and old news
const walked = [];
for (const from of ['shiftDown', 'viewChase']) {
  await slot(from).focus();
  await hold('ArrowUp', 16);
  walked.push((await now()).focus);
}
is('the arrow keys stop at the end of a list and do not run into the sliders', [walked, await dial('keySteering'), await dial('keyPedals')], [['Accelerate, key: W', 'Drive: 2H, 4H, 4L, key: V'], 1, 1]);
await slot('camera').click();
await press('Slash');
const steering = page.locator('[data-page=Keyboard]').getByLabel('Steering', { exact: true });
await steering.fill('1.5');
check('whoever moves a slider has left the last news behind, and Undo with it', /^Choose a key/.test(await line()) && !(await undo.isVisible()), await line());
await page.getByRole('button', { name: 'Reset this page' }).click();
await steering.fill('1.6');
check('the page does not say that all is as it was when a slider has been moved since', /^Choose a key/.test(await line()), await line());
const rewritten = await page.evaluate(() => {
  const watch = new MutationObserver(() => {});
  watch.observe(document.querySelector('.controls div.line p'), { childList: true, subtree: true, characterData: true });
  for (const value of [1.7, 1.8, 1.9]) window.pch.input.controls.turn('keySteering', value);
  return watch.takeRecords().length;
});
is('while a slider moves the line stays as it is, or a screen reader would say it again and again', rewritten, 0);
await steering.fill('1.5');
await page.getByRole('button', { name: 'Reset this page' }).click();
await undo.click();
is('Undo puts back what the reset has changed', [await line(), await dial('keySteering')], ['Undone.', 1.5]);
await settings("controls.reset('keys'); controls.turn('keySteering', 1);");

// ---------------------------------------------------------------- the places for second keys can be seen, and clicks find what they were meant for
const places = await slot('camera', 1).evaluate((n) => {
  const rgba = (colour) => colour.match(/[\d.]+/g).map(Number);
  const [r, g, b, a = 1] = rgba(/rgba?\([^)]*\)/.exec(getComputedStyle(n).boxShadow)[0]);
  const light = (list) => list.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const pen = document.createElement('canvas').getContext('2d'); // it knows every way of writing a colour
  pen.fillStyle = getComputedStyle(document.querySelector('.panel.controls')).backgroundColor;
  pen.fillRect(0, 0, 1, 1);
  const plate = [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3);
  const line = [r, g, b].map((v, i) => v * a + plate[i] * (1 - a));
  return { text: n.textContent, title: n.title, contrast: Math.round(((light(plate) + 0.05) / (light(line) + 0.05)) * 10) / 10 };
});
check('a place for a second key has a plus sign, says what it is for, and stands out', places.text === '+' && places.title === 'Add a second key' && places.contrast >= 3, places);
await page.setViewportSize({ width: 800, height: 600 }); // here this question needs a second line
const lineHeight = () => page.locator('.controls div.line').evaluate((n) => Math.round(n.getBoundingClientRect().height));
const rests = await lineHeight();
const clicks = [];
for (const [next, name] of [['help', 'Help'], ['viewSeat', 'View from the seat'], ['mirrors', 'Mirrors']]) {
  await slot('flyFast', 1).click();
  const higher = (await lineHeight()) > rests;
  await clickByHand(slot(next));
  clicks.push(higher && (await asks()) && (await line()).includes(name));
  if (await asks()) await press('Escape');
}
is('a click on another key while one is asked for counts, also where the line above gets shorter', clicks, [true, true, true]);
await page.setViewportSize({ width: 1280, height: 720 });

// ---------------------------------------------------------------- actions without a key, and keys with long names
await settings(`for (const [action, slot, code] of [['camera', 0, 'KeyE'], ['left', 0, null], ['handbrake', 0, null], ['reset', 0, null], ['viewHood', 1, 'F6']]) controls.bind('keys', action, slot, code);`);
let shown = [...await list('.setup'), ...await list('.help')];
is('the lists say where a key is missing, also in a pair', ['Steer', 'Shift by hand', 'Parking brake', 'Back on the road', 'Shift up, down by hand', 'Seat, hood, behind, around']
  .map((does) => shown.find((row) => row.startsWith(`${does}: `))), [
  'Steer: Left arrow D or no key Right arrow', 'Shift by hand: No key Q', 'Parking brake: No key', 'Back on the road: No key', 'Shift up, down by hand: No key Q',
  'Seat, hood, behind, around: 1 2 3 4 or no key F6 no key no key',
]);
await press('Escape', 'KeyH');
await picture('help-without-keys');
await press('Escape');
await picture('start-without-keys');
await settings(`
  controls.reset('keys');
  for (const [action, codes] of Object.entries({
    viewSeat: ['F1', 'Numpad1'], viewHood: ['F2', 'Numpad2'], viewChase: ['F4', 'Numpad3'], viewOrbit: ['F6', 'Numpad4'], shiftUp: ['PageUp', 'NumpadAdd'], shiftDown: ['PageDown', 'NumpadSubtract'],
    left: ['Numpad7', 'Insert'], right: ['Numpad9', 'ScrollLock'], handbrake: ['NumpadEnter', 'Backspace'], stats: ['NumpadMultiply', 'NumpadDivide'], camera: ['ShiftRight', 'NumpadDecimal'],
  })) codes.forEach((code, slot) => controls.bind('keys', action, slot, code));`);
/** By how much the lists are wider than their page, and whatever of them lies outside its plate. What a low window has no room for stands in a second column, out of sight. */
const sticksOut = (where, sheet) => page.evaluate(([where, sheet]) => {
  const plate = document.querySelector(where).getBoundingClientRect();
  const away = (key) => key.closest('.keys > div').getBoundingClientRect().left >= key.closest('.keys').getBoundingClientRect().right - 1;
  const [scrolls] = [document.querySelector(sheet)].map((n) => n.scrollWidth - n.clientWidth);
  const outside = [...document.querySelectorAll(`${where} .keys kbd`)].filter((n) => n.checkVisibility() && !away(n) && (n.getBoundingClientRect().right > plate.right - 8 || n.getBoundingClientRect().left < plate.left + 8));
  return scrolls || outside.length ? [{ scrolls, outside: outside.map((n) => n.textContent) }] : [];
}, [where, sheet]);
const wide = [];
for (const [width, height] of [[1920, 1080], [1280, 720], [1024, 600], [700, 420], [360, 640]]) {
  await page.setViewportSize({ width, height });
  wide.push(...(await sticksOut('.setup', '.start')).map((q) => ['start', width, q]));
  await picture(`long-start-${width}`);
  await press('KeyH');
  wide.push(...(await sticksOut('.panel.help', '.help .pages')).map((q) => ['help', width, q]));
  await picture(`long-help-${width}`);
  await press('Escape');
}
is('keys with long names stay inside the start screen and the help, in every window', wide, []);
await page.setViewportSize({ width: 1280, height: 720 });
await settings("controls.reset('keys');");

// ---------------------------------------------------------------- nothing but a gamepad in hand
await plug(page, 0, XBOX);
await frames(1);
await change().focus();
await tap('b0');
await openPage('Keyboard');
await slot('fly').focus();
await tap('b0');
const asked = await line();
await tap('b3');
await frames(400);
const still = await asks();
await move(page, 0, { b1: 1 });
await frames(3);
await move(page, 0, { b1: 0 });
await frames(1);
is('a question about a key ends with the button for going back, which the line names', [asked, still, await asks(), (await now()).panel, (await now()).focus, await keysOf('fly')],
  ['Press the new key for Fly, or back to driving. B buttonB keeps F.', true, false, 'controls', 'Fly, or back to driving, key: F', ['KeyF']]);
await openPage('Gamepad');
await frames(1);
await slot('map').focus();
await tap('b0');
await tap('b2');
is('X takes keys away in the menus, so it cannot open the map', [/menus/.test(await line()), await keysOf('map', 'pad')], [true, ['b8']]);
await press('Escape');
await tap('b2');
const did = await text('[data-page=Gamepad] .doing');
await slot('camera').click();
await tap('b2');
await frames(1);
const does = [did, await text('[data-page=Gamepad] .doing')];
await settings("controls.reset('pad');");
await frames(1);
is('beside the drawing stands what a button does now, not what it did when it was last pressed', [...does, await text('[data-page=Gamepad] .doing')], ['X buttonXShift down, or Fly down', 'X buttonXNext view', '']);
// a pair: one is held, and the other pressed
await slot('fly').click();
await move(page, 0, { b4: 1 });
await frames(3);
const stays = [await asks(), await keysOf('fly', 'pad')];
await move(page, 0, { b4: 1, b3: 1 });
await frames(3);
await move(page, 0, { b4: 0, b3: 0 });
await frames(3);
is('the left bumper begins pairs, so the question waits: with Y both together are the answer. Y alone stays what it was, and the bumper alone can be the engine brake no more',
  [...stays, await asks(), await keysOf('fly', 'pad'), await keysOf('reset', 'pad'), await keysOf('engineBrake', 'pad'), await text('[data-page=Gamepad] [data-action=fly] kbd')], [true, [], false, ['b4&b3'], ['b3'], [], 'left bumperLB']);
await slot('horn').click();
await move(page, 0, { b4: 1 });
await frames(3);
await move(page, 0, { b4: 0 });
await frames(3);
is('let go again, the bumper alone is the answer, and the line says what has lost it', [await asks(), await keysOf('horn', 'pad'), await keysOf('fly', 'pad'), await keysOf('lockers', 'pad')], [false, ['b4'], [], []]);
await settings("controls.reset('pad');");
await frames(1);
shown = await list('.help');
is('in the truck another button is for the mirrors, so the help names a key for the anti-lock brakes',
  ['Stability control (car, 4x4)', 'Mirrors', 'Anti-lock and traction control'].map((does) => shown.find((row) => row.startsWith(`${does}: `))),
  ['Stability control (car, 4x4): direction pad down', 'Mirrors: direction pad down', 'Anti-lock and traction control: Key X']);
await press('Escape');
await unplug(page, 0);
await frames(1);
await plug(page, 0, DUALSENSE);
await frames(1);
await tap('b13');
await change().click();
await frames(1);
is('on the page of another gamepad stands what is printed on that one', await page.evaluate(() => ['throttle', 'brake', 'camera', 'engineBrake', 'lookBack', 'map']
  .map((a) => document.querySelector(`[data-page=Gamepad] [data-action=${a}] kbd`).lastElementChild.textContent)), ['R2', 'L2', 'R1', 'L1', 'R3', 'Create']);
await picture('dualsense');
await press('Escape');
await unplug(page, 0);
await frames(1);

// ---------------------------------------------------------------- messages: the drawings stand on the line, and an action without a key is no dead end
await plug(page, 0, XBOX);
await frames(1);
await page.locator('.go .button').first().click();
await clear();
await tap('b11');
/** How far each drawing in a message is off the middle of its line of text, and how high the box is, pixels. */
const message = (words) => page.evaluate((words) => {
  window.pch.ui.toast(words);
  const box = document.querySelector('.toast');
  const written = document.createRange();
  const lines = [...box.childNodes].filter((n) => n.nodeType === 3).flatMap((n) => { written.selectNodeContents(n); return [...written.getClientRects()]; }).map((r) => (r.top + r.bottom) / 2);
  const off = [...box.querySelectorAll('kbd')].map((n) => { const r = n.getBoundingClientRect(); const middle = (r.top + r.bottom) / 2; return lines.map((y) => middle - y).reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a)); });
  return { off: off.map((v) => Math.round(v * 10) / 10), high: Math.round(box.getBoundingClientRect().height) };
}, words);
const plain = await message('Automatic shifting');
const drawn = [];
for (const action of ['gearbox', 'map', 'lookLeft', 'lookBack', 'reset', 'throttle', 'fly']) drawn.push([action, await message(`Press {${action}} for that.`)]);
check('drawings of buttons and sticks stand on the line of the text, and make the box no higher', drawn.every(([, m]) => m.off.every((v) => Math.abs(v) < 2.5) && m.high <= plain.high + 1), { plain, drawn });
await unplug(page, 0);
await frames(1);
if ((await now()).screen === 'paused') await press('Escape');
await settings("controls.bind('keys', 'reset', 0, null);");
await page.evaluate(() => {
  const g = window.pch;
  const { road } = g.section;
  const { s } = g.where();
  const { x, z } = road.offset(s, 12);
  g.vehicle.place(x, g.world.ctx.ground.height(x, z, 200) + 0.5, z, road.at(s).heading);
});
await frames(60);
is('off the road without a key for getting back, the hint says where to get one', await text('.hint'), 'No key for getting back on the road. Give it one in the menu, under Change controls.');
await settings("controls.bind('keys', 'map', 0, null);");
await page.evaluate(() => { const g = window.pch; g.goTo(g.section.road.length - 20, 1); });
await clear();
await frames(60);
const atTheEnd = [await text('.hint')];
await settings("controls.reset('keys');");
await frames(20);
atTheEnd.push(await text('.hint'));
is('and where the road ends, what one can do there', atTheEnd, ['or choose another place on the map.', 'or press M to go somewhere else.'].map((way) => `The road is closed here: turn around, ${way}`));
await press('KeyF');
await settings("for (const action of ['fly', 'camera']) controls.bind('keys', action, 0, null);");
await frames(20);
is('in the air it names a key that still leads back to the vehicle, whatever that needs', await text('.hint'), 'Flying. Move as if driving, and drag to look. Press 1 to drive again.');
await settings("controls.reset('keys');");

// ---------------------------------------------------------------- the page about the view, from the air
const seat = () => page.evaluate(() => {
  const { cameras, camera, vehicle } = window.pch;
  const at = [...camera.position.toArray(), ...camera.quaternion.toArray()].map((v) => Math.round(v * 1000) / 1000).join();
  return { mode: cameras.mode, at, inside: camera.position.distanceTo(vehicle.object.position) < 2, picture: document.querySelector('.seat-picture').checkVisibility(), away: document.querySelector('.away').checkVisibility() };
});
await page.keyboard.down('KeyE');
await frames(30);
await page.keyboard.up('KeyE');
await frames(30);
const inTheAir = await seat();
await press('Escape');
await change().click();
await openPage('View');
await frames(2);
let v = await seat();
check('near the vehicle the view from its seat is there', v.mode === 'seat' && v.inside && v.picture && !v.away, v);
await press('Escape', 'Escape');
await frames(1);
is('afterwards the camera flies on from where it was', [(await seat()).mode, (await seat()).at], ['fly', inTheAir.at]);
await page.keyboard.down('ShiftLeft');
await page.keyboard.down('KeyW');
await frames(60);
await page.keyboard.up('KeyW');
await page.keyboard.up('ShiftLeft');
await frames(30);
const further = await seat();
await press('Escape');
await change().click();
await openPage('View');
await frames(2);
v = await seat();
check('from far away the page says how to get there', v.mode === 'fly' && !v.picture && v.away && /press F to get back/.test(await text('.away')), { v, says: await text('.away') });
await picture('view-far-away');
await press('Escape', 'Escape');
await frames(1);
is('and the camera stays where it is', (await seat()).at, further.at);
await press('Digit3');
await clear();

// ---------------------------------------------------------------- how much one sees from the seat depends on the window
await press('Escape');
await change().click();
await openPage('View');
const view = page.locator('[data-page=View]').getByRole('slider', { name: 'View from the driver\'s seat' });
const untrue = [];
const limits = [];
for (const [width, height] of [[1280, 720], [1024, 768], [960, 1080], [360, 640], [3440, 1080]]) {
  await page.setViewportSize({ width, height });
  for (const wish of [35, 45, 55, 70, 80]) {
    await view.fill(String(wish));
    await frames(1);
    const got = await page.evaluate(() => {
      const box = document.querySelector('[data-page=View] .dial');
      return { real: Math.round(window.pch.camera.fov), shown: parseInt(box.querySelector('b').textContent, 10), says: box.querySelector('p').textContent };
    });
    const limit = /it cannot be (less|more) than (\d+)°/.exec(got.says);
    if (got.shown !== got.real || !!limit !== (got.real !== wish) || (limit && Number(limit[2]) !== got.real)) untrue.push([width, wish, got]);
    if (limit) limits.push(`${width} ${limit[1]}`);
  }
}
is('the slider shows what is really in use, and says when the window does not allow what one asks for', [untrue, [...new Set(limits)]], [[], ['1280 less', '1024 less', '960 less', '360 less', '3440 more']]);
await page.setViewportSize({ width: 1280, height: 720 });
await settings("controls.turn('seatView', controls.start('seatView'));");
await press('Escape');

// ---------------------------------------------------------------- steering wheels
await plug(page, 1, G29);
await frames(1);
await tap('b3', 1);
await change().click();
await frames(1);
const [ID, wheelPage] = ['046d-c24f', page.locator('[data-page=Wheel]')];
const given = [];
for (const [part, does] of [['b0', 'press'], ['b1', 'clear'], ['b2', 'back'], ['b4', 'next'], ['b5', 'previous'], ['a4', 'right'], ['a5', 'down']]) {
  await slot('map').click();
  await tap(part, 1);
  if (!/menus/.test(await line())) given.push([part, does, await line()]);
  await press('Escape');
}
is('no button of a wheel that does something in the menus can open the map', [given, await keysOf('map', ID)], [[], ['b8']]);
const backs = async () => (await list('.setup')).find((row) => row.startsWith('Reverse'));
const reverse = [await backs()];
for (let k = 0; k < 2; k++) {
  await wheelPage.getByRole('switch', { name: 'Reverse with the brake' }).click();
  reverse.push(await backs());
}
is('the list says how to back up as soon as the switch for that is moved', reverse, ['Reverse: Stop, then Left paddle', 'Reverse: Stop, then brake again', 'Reverse: Stop, then Left paddle']);
const range = wheelPage.locator('.feel').getByLabel('How far it turns');
/** Where the slider for that stands, and where its mark is, degrees. */
const turns = () => range.evaluate((n) => [Number(n.value), Math.round(Number(n.min) + Number(n.style.getPropertyValue('--start')) * (n.max - n.min))]);
await range.fill('540');
await frames(1);
const mine = [await turns(), await page.getByRole('button', { name: 'Reset this page' }).isEnabled()];
await page.getByRole('button', { name: 'Reset this page' }).click();
await frames(1);
const reset = await turns();
await undo.click();
await frames(1);
is('the reset counts how far the wheel turns, and so does Undo', [mine, reset, await turns()], [[[540, 900], true], [900, 900], [540, 900]]);
await page.getByRole('button', { name: 'Reset this page' }).click();
await move(page, 1, { a0: 0.001 }); // no real wheel ever reads exactly 0
await frames(1);
await slot('left').click();
const askedToTurn = await line();
await move(page, 1, { a0: 0.2 }); // a quarter turn to the right
await frames(30);
is('to say which way steers, a quarter turn is enough', [askedToTurn, await keysOf('left', ID), await keysOf('right', ID)],
  ['Turn the wheel a quarter turn to the left, and hold it there. Wait 8 seconds to leave it as it is.', ['a0+'], []]);
await move(page, 1, { a0: 0.001 });
await undo.click();
await press('Escape');
await unplug(page, 1);
await frames(1);
// pedals of another maker come first in the list of the browser, and have no buttons at all
await plug(page, 0, { id: 'HE SIM PEDALS (Vendor: 10c4 Product: 8b02)', axes: [-1, -1, -1], buttons: 0 });
await plug(page, 1, { ...G29_WINDOWS, id: 'Thrustmaster T300 (Vendor: 044f Product: b66e)' });
await frames(1);
await tap('b3', 1);
await change().click();
await openPage('Wheel');
await frames(1);
is('the way back is a button of the wheel, not of its pedals, and the mark stands where this wheel begins', [await text('.controls .top > .button'), await turns()], ['Closecircle buttonCircle', [1080, 1080]]);
await press('Escape');
await unplug(page, 1);
await unplug(page, 0);
await frames(2);

// ---------------------------------------------------------------- settings that were there before
/** The game for somebody else, where `first` runs before anything else, with the controls screen open. */
const another = async (first) => {
  const { page: other, problems: complaints } = await open(server.url, {
    browser, width: 1024, height: 600, query: 'manual&quality=low&vehicle=car', ui: true, before: (p) => p.addInitScript(first),
  });
  other.on('close', () => problems.push(...complaints));
  await other.getByRole('button', { name: 'Change controls' }).click();
  return { other, there: (action) => other.locator(`[data-page=Keyboard] [data-action=${action}] .slot`).first() };
};
// they come from a version of the game that had nothing on M yet
const { other: updated, there: slotNow } = await another(() => localStorage.setItem('pch.controls', JSON.stringify({ format: 1, boards: { keys: { camera: ['KeyM'] } } })));
const after = [await slotNow('camera').textContent(), await slotNow('map').textContent()];
await updated.keyboard.press('Escape');
await updated.keyboard.press('KeyM');
is('a key that the player has set does not go to something new in a later version, which has none then', [...after, await updated.evaluate(() => window.pch.ui.panel)], ['M', 'No key', null]);
await updated.close();

// ---------------------------------------------------------------- where the browser keeps nothing
const { other: strict, there } = await another(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('The document is sandboxed', 'SecurityError'); } }));
const lies = async () => Math.round((await there('map').boundingBox()).y);
const lay = [await lies()];
await there('camera').click();
lay.push(await lies());
await clickByHand(there('reset'), strict);
is('the page says so in a place of its own, the list keeps still, and no click is lost',
  [lay[1] - lay[0], await strict.locator('.line p').textContent(), await strict.locator('.lost').isVisible()], [0, 'Press the new key for Back on the road. Esc keeps R.', true]);
await strict.close();

checkConsole(problems);
await browser.close();
finish(server);
