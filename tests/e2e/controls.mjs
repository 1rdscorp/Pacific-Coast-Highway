// Works the controls screen with real key presses, and with gamepads and a steering wheel that are only pretended (fakePads.mjs): changes keys
// and drives with them, takes that back, reloads the page, walks through all menus with a gamepad, and looks at what the page calls the keys.
//   node tests/e2e/controls.mjs [folder for pictures]
import { mkdirSync } from 'node:fs';
import { DUALSENSE, FLIGHT_STICK, G29, MOZA, move, pads, plug, UNKNOWN_WHEEL, unplug, XBOX } from './fakePads.mjs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';
import { is, player } from './player.mjs';

const pictures = process.argv[2];
if (pictures) mkdirSync(pictures, { recursive: true });
const server = await serve();
const { browser, page, problems } = await open(server.url, { query: 'manual&quality=low&vehicle=car', ui: true, before: pads });

const { press, frames, clear, now, text, line, keysOf, openPage, slot, list, tap, push } = player(page);
const picture = async (name) => {
  if (!pictures) return;
  await page.evaluate(() => window.pch.frame(0.01));
  await page.screenshot({ path: `${pictures}/${name}.png` });
};
/** Whether there is a ring around whatever has the focus. */
const ring = () => page.evaluate(() => { const a = document.activeElement; return [a.closest('.place') ?? a, a].map((n) => getComputedStyle(n)).some((s) => s.outlineStyle === 'solid' && parseFloat(s.outlineWidth) >= 3); });

// ---------------------------------------------------------------- the way in and out
await clear();
await page.getByRole('button', { name: 'Change controls' }).click();
let u = await now();
check('the button on the start screen opens the controls screen at the keyboard, with the focus on Close', u.panel === 'controls' && u.focus.startsWith('Close') && await text('.controls [aria-selected=true]') === 'Keyboard', u);
await press('Escape');
u = await now();
check('Escape goes back to the start screen, to the button', u.panel === null && u.screen === 'start' && u.focus === 'Change controls', u);
await press('KeyH');
await page.locator('.help').getByRole('button', { name: 'Change controls' }).click();
const over = await now();
await press('Escape');
u = await now();
check('from the help panel it goes back to the help panel, and from there to the start', over.panel === 'controls' && u.panel === 'help' && u.focus === 'Change controls', { over, u });
await press('Escape');
check('without a detour', (await now()).panel === null);

// ---------------------------------------------------------------- the keyboard
await page.getByRole('button', { name: 'Change controls' }).click();
await picture('keyboard');
await slot('camera').click();
check('a click on a key asks for another one', /^Press the new key for Next view\. Esc keeps C\.$/.test(await line()), await line());
const ear = await page.evaluate(() => { const a = document.activeElement; return { role: a.getAttribute('role'), label: a.getAttribute('aria-label'), text: a.textContent }; });
is('a screen reader hears the question, and passes the letters on', ear, { role: 'application', label: 'Press the new key for Next view. Esc keeps C.', text: 'Press a key' });
await press('Escape');
check('Escape leaves it as it is and does not close the screen', (await now()).panel === 'controls' && (await keysOf('camera')).join() === 'KeyC' && (await now()).focus === 'Next view, key: C', await now());
await press('Enter');
for (const [key, why] of [['F5', 'reloads'], ['Tab', 'moves'], ['F12', 'tools'], ['CapsLock', 'stays on'], ['Control', 'Ctrl'], ['Meta', 'computer'], ['Control+KeyB', 'Ctrl']]) {
  await press(key);
  if (!(await line()).includes(why)) check(`${key} is refused with a reason`, false, await line());
}
check('keys that belong to the browser are refused with a reason, and the question stays', (await keysOf('camera')).join() === 'KeyC' && await page.locator('.ear').isVisible(), await line());
await press('KeyE');
is('E moves over here, and one line says so', [await line(), await keysOf('camera'), await keysOf('shiftUp')], ['E was Shift up and Fly up. Both have no key now.', ['KeyE'], []]);
check('the focus is back on the key', (await now()).focus === 'Next view, key: E', await now());
check('actions that have lost their key stand out', await page.locator('.page:not([inert]) .bare').count() === 2 && await slot('shiftUp').textContent() === 'No key');
await picture('conflict');
await page.getByRole('button', { name: 'Undo' }).click();
is('Undo gives it back, and the focus as well', [await line(), await keysOf('camera'), await keysOf('shiftUp'), await keysOf('flyUp'), (await now()).focus], ['Undone.', ['KeyC'], ['KeyE'], ['KeyE'], 'Next view, key: C']);
await slot('throttle').focus();
await press('Delete');
is('Delete takes a key away', [await line(), await keysOf('throttle')], ['Accelerate still has Up arrow.', ['ArrowUp']]);
await slot('throttle', 1).click();
await press('Slash');
is('a second key can be added', [await line(), await keysOf('throttle')], ['Accelerate is now Up arrow or Slash/.', ['ArrowUp', 'Slash']]);
const aloud = [];
for (const action of ['signalLeft', 'signalRight', 'zoomIn', 'zoomOut']) aloud.push(await slot(action).evaluate((n) => [n.getAttribute('aria-label'), n.querySelector('[aria-hidden]')?.textContent]));
is('keys with a sign on them have a word for screen readers', aloud,
  [['Turn signal left, key: Comma', '< ,'], ['Turn signal right, key: Period', '> .'], ['Zoom in (all around), key: Plus', '+'], ['Zoom out (all around), key: Minus', '-']]);
await slot('brake').click();
await page.getByRole('button', { name: /^Take/ }).click();
is('while it asks, a button takes the key away', [await line(), await keysOf('brake'), (await now()).focus], ['Brake still has Down arrow.', ['ArrowDown'], 'Brake, key: Down arrow']);
await page.getByRole('button', { name: 'Reset Accelerate' }).click();
is('one action can be put back', [await line(), await keysOf('throttle')], ['Accelerate is W or Up arrow again.', ['KeyW', 'ArrowUp']]);
await slot('map').click();
await slot('help').click();
await press('KeyU');
is('whoever clicks on another key while it asks is asked for that one', [await keysOf('map'), await keysOf('help'), await keysOf('instruments')], [['KeyM'], ['KeyU'], []]);
await press('KeyH');
check('the old key for help does nothing now', (await now()).panel === 'controls');
await press('KeyU');
check('the new one opens it', (await now()).panel === 'help');
await press('KeyU');
await page.getByRole('button', { name: 'Change controls' }).click();
await slot('pause').click();
check('Escape cannot be given away', /^Esc always opens the menu/.test(await line()), await line());

await slot('handbrake').focus();
await press('ArrowDown', 'ArrowDown', 'ArrowRight', 'ArrowUp');
check('the arrow keys walk over the list', (await now()).focus === 'Shift up, second key: none', await now());
await page.getByLabel('Pedals', { exact: true }).focus();
await press('ArrowRight', 'ArrowRight');
const pedals = await page.evaluate(() => [window.pch.input.controls.dial('keyPedals'), document.querySelector('.panel.controls [aria-selected=true]').textContent, document.activeElement.getAttribute('aria-valuetext')]);
is('they move a slider without turning the page, and it takes effect at once', pedals, [1.1, 'Keyboard', '110%']);

// ---------------------------------------------------------------- driving with other keys
await page.getByRole('button', { name: 'Reset this page' }).click();
is('everything on the page can be put back', [await line(), await keysOf('help'), await page.evaluate(() => window.pch.input.controls.dial('keyPedals'))], ['Everything on this page is as it was at first.', ['KeyH'], 1]);
check('then there is nothing to put back', await page.getByRole('button', { name: 'Reset this page' }).isDisabled());
await slot('throttle').click();
await press('Slash');
await slot('left').click();
await press('Numpad4');
await slot('reset').click();
await press('Backspace');
await press('Escape');
let shown = await list('.setup');
check('the start screen shows the new keys', shown[0] === 'Accelerate: Slash or Up arrow' && shown[2] === 'Steer: Num 4 D or Left arrow Right arrow' && shown.includes('Back on the road: Backspace'), shown);
await page.locator('.go .button').first().click();
await clear();
await page.keyboard.down('KeyW');
await frames(3);
const old = await page.evaluate(() => window.pch.input.drive.throttle);
await page.keyboard.up('KeyW');
await page.keyboard.down('Slash');
await frames(60);
const drives = await page.evaluate(() => ({ throttle: window.pch.input.drive.throttle, mph: window.pch.vehicle.speed * 2.237 }));
await page.keyboard.up('Slash');
check('the car goes with the new key and not with the old one', old === 0 && drives.throttle === 1 && drives.mph > 10, { old, drives });
await page.keyboard.down('Numpad4');
await frames(3);
check('and steers with it', await page.evaluate(() => window.pch.input.drive.steer) === -1);
await page.keyboard.up('Numpad4');
await page.evaluate(() => { const g = window.pch; g.ui.hud({ ...g.ui.last, hint: 'Press {reset} to get back on the road' }); g.ui.toast('Manual shifting: {shiftUp} up, {shiftDown} down'); });
is('messages name the new keys', [await text('.hint'), await text('.toast')], ['Press Backspace to get back on the road', 'Manual shifting: E up, Q down']);

// ---------------------------------------------------------------- after a reload
await page.reload();
await page.waitForFunction(() => document.body.dataset.state === 'loaded');
await clear();
shown = await list('.setup');
check('after a reload everything is still there', shown[0] === 'Accelerate: Slash or Up arrow' && shown.includes('Back on the road: Backspace'), shown);
await page.evaluate(() => {
  const g = window.pch;
  g.input.controls.bind('keys', 'reset', 0, null);
  g.ui.toast('Press {reset} to get back on the road');
});
is('an action without any key is called by its name', await text('.toast'), 'Press Back on the road (no key) to get back on the road');
await page.evaluate(() => { const c = window.pch.input.controls; c.reset('keys'); });

// ---------------------------------------------------------------- a French keyboard
const cdp = await page.context().newCDPSession(page);
/** A key as another keyboard types it: `code` is its place, `key` what stands on it. */
const foreign = async (code, key) => {
  for (const type of ['keyDown', 'keyUp']) await cdp.send('Input.dispatchKeyEvent', { type, code, key, ...(type === 'keyDown' ? { text: key } : {}), windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0) });
};
await foreign('KeyW', 'z');
shown = await list('.setup');
check('one key is enough to know a French keyboard', shown[0] === 'Accelerate: Z or Up arrow' && shown[2] === 'Steer: Q D or Left arrow Right arrow' && shown.includes('Shift by hand: E A'), shown);
await page.getByRole('button', { name: 'Change controls' }).click();
check('the controls screen says so, too', (await slot('throttle').textContent()) === 'Z' && (await slot('map').textContent()) === 'Comma,');
await slot('camera').click();
await foreign('Semicolon', 'm');
is('and calls a new key by the letter that is printed on it', [await line(), await keysOf('camera')], ['Next view is now M.', ['Semicolon']]);
await foreign('KeyW', 'w');
check('back on an American keyboard the letters are the usual ones', (await slot('throttle').textContent()) === 'W' && (await slot('camera').textContent()) === 'Semicolon;');
await page.getByRole('button', { name: 'Reset this page' }).click();
await press('Escape');

// ---------------------------------------------------------------- a gamepad
await page.getByRole('button', { name: 'Change controls' }).click();
await openPage('Gamepad');
await frames(1);
check('without a gamepad the page says what to do', /^No gamepad yet\./.test(await text('[data-page=Gamepad] .note')), await text('[data-page=Gamepad] .note'));
await slot('camera').click();
check('and asks for no button', /^Plug it in first/.test(await line()), await line());
await plug(page, 0, XBOX);
await move(page, 0, { b1: 1 });
await frames(2);
await move(page, 0, { b1: 0 });
await frames(1);
check('the button that wakes it up is no command', (await now()).panel === 'controls' && await page.locator('[data-page=Gamepad] .note').isHidden(), await now());
await page.locator('[data-page=Gamepad]').getByRole('button', { name: 'Try it out' }).click();
await move(page, 0, { b1: 1, b7: 0.62, a0: -1, a3: 0.5 });
await frames(2);
const lit = await page.evaluate(() => ({
  lit: [...document.querySelectorAll('svg.pad .lit')].map((n) => n.dataset.part).sort().join(), way: document.querySelector('svg.pad [data-part=b7]').style.getPropertyValue('--way'),
  stick: document.querySelector('svg.pad [data-part=b10]').style.transform, rows: [...document.querySelectorAll('[data-page=Gamepad] .lit[data-action]')].map((n) => n.dataset.action).join(),
  says: document.querySelector('[data-page=Gamepad] .doing').textContent,
}));
check('every part lights up, moves, and the page says what it does', lit.lit === 'b1,b10,b11,b7' && lit.way === '0.62' && lit.stick === 'translate(-8px, 0px)'
  && ['throttle', 'left', 'shiftUp'].every((a) => lit.rows.includes(a)) && /Accelerate/.test(lit.says) && /Steer left/.test(lit.says), lit);
await tap('b9');
await tap('b8');
check('while the menu holds still, whatever is pressed', (await now()).panel === 'controls', await now());
await picture('gamepad');
await move(page, 0, { b1: 0, b7: 0, a0: 0, a3: 0 });
await frames(90);
await tap('b1');
check('after four seconds of rest B goes back again', (await now()).panel === null, await now());

await tap('b9');
check('the menu button does nothing before the first drive', (await now()).screen === 'start');
await page.getByRole('button', { name: 'Change controls' }).click();
await frames(1);
check('with a gamepad in hand the screen opens at its page', await text('.controls [aria-selected=true]') === 'Gamepad');
await slot('camera').focus();
await tap('b0');
check('A asks for a new button', /^Press the new button for Next view/.test(await line()), await line());
await tap('b1');
is('B is taken, and does not go back', [await keysOf('camera', 'pad'), (await now()).panel], [['b1'], 'controls']);
is('the line says what B did before', await line(), 'B buttonB was Shift up and Fly up. Both have no button now.');
await page.getByRole('button', { name: 'Undo' }).click();
await slot('zoomIn').focus();
await tap('b0');
await push('a1', -1);
is('a stick can be given to something', [await keysOf('zoomIn', 'pad'), (await now()).focus], [['a1-'], 'Zoom in (all around), button: left stick up']);
await tap('b2');
is('X takes it away, and the gamepad stays in hand', [await keysOf('zoomIn', 'pad'), (await now()).using, await ring()], [[], 'pad', true]);
await slot('map').focus();
await tap('b0');
await tap('b12');
check('buttons that walk over the menus cannot open the map', /menus/.test(await line()) && (await keysOf('map', 'pad')).join() === 'b8', await line());
await move(page, 0, { b16: 1 }); // held down for a moment, as fingers do
await frames(4);
await move(page, 0, { b16: 0 });
await frames(1);
is('another one can, and does not open it at once', [await keysOf('map', 'pad'), (await now()).panel], [['b16'], 'controls']);
await slot('camera').focus();
await tap('b0');
await frames(180);
check('whoever waits is let out', !(await page.locator('.ear').count()) && (await keysOf('camera', 'pad')).join() === 'b5' && (await now()).focus.startsWith('Next view'), await now());
await page.getByRole('button', { name: 'Reset this page' }).click();
await page.locator('[data-page=Gamepad]').getByLabel('Vibration').focus();
await tap('b14');
await tap('b14');
const vibration = await page.evaluate(() => window.pch.input.controls.dial('vibration'));
check('left on the direction pad moves a slider', Math.abs(vibration - 0.5) < 1e-6, vibration);
const shaken = await page.evaluate(() => window.fakePads[0].shaken.filter(Boolean).map((s) => s.strongMagnitude));
check('and the gamepad shakes as strongly as it says', shaken.length > 1 && Math.abs(shaken.at(-1) / shaken.at(-2) - 0.5 / 0.55) < 0.01, shaken);
const stays = async (still) => {
  await page.evaluate(`{ const pad = window.fakePads[0]; pad.motors ??= pad.vibrationActuator; ${still}; }`);
  await frames(1);
  const dial = page.locator('[data-page=Gamepad] .dial', { hasText: 'Vibration' });
  return [await dial.locator('input').isDisabled(), (await dial.locator('p').filter({ visible: true }).allTextContents()).join()];
};
is('if it cannot, the page says why', [await stays('pad.vibrationActuator = null'), await stays('delete pad.vibrationActuator'), await stays('pad.vibrationActuator = pad.motors')],
  [[true, 'This gamepad cannot vibrate.'], [true, 'This browser cannot make gamepads vibrate. Chrome and Edge can.'], [false, '']]);
await page.locator('[data-page=Gamepad]').getByLabel('Look up and down reversed').focus();
await tap('b0');
check('and A turns a switch', await page.evaluate(() => window.pch.input.controls.dial('invertLook')) === 1);
await tap('b5');
await tap('b5');
await frames(2);
check('the bumpers turn the pages', await text('.controls [aria-selected=true]') === 'View' && await page.locator('.seat-picture').isVisible());

// ---------------------------------------------------------------- the page about the view
const view = () => page.evaluate(() => ({ mode: window.pch.cameras.mode, fov: Math.round(window.pch.camera.fov), choosing: window.pch.ui.choosing }));
is('the page about the view shows it from the seat', [(await view()).mode, (await view()).choosing], ['seat', false]);
await page.evaluate(() => window.pch.frame(0.02));
const seen = await page.locator('.seat-picture').evaluate((c) => { const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height); return new Set(data).size; });
check('in a picture that is alive', seen > 60, seen);
/** Which way the camera looks, degrees, compared with straight ahead of the vehicle. */
const looks = () => page.evaluate(() => {
  const { camera, vehicle } = window.pch;
  const v = camera.position.clone().set(0, 0, -1).applyQuaternion(camera.quaternion).applyQuaternion(vehicle.object.quaternion.clone().invert());
  return Math.round((Math.atan2(v.x, v.z) * 180) / Math.PI); // to the left
});
const turns = [await looks()];
const box = await page.locator('.seat-picture').boundingBox();
await page.mouse.move(box.x + 300, box.y + 150);
await page.mouse.down();
await page.mouse.move(box.x + 100, box.y + 150, { steps: 4 });
await frames(6);
turns.push(await looks());
await page.mouse.up();
await frames(200);
turns.push(await looks());
await page.keyboard.down('KeyJ');
await frames(20);
turns.push(await looks());
await page.keyboard.up('KeyJ');
await frames(200);
await move(page, 0, { a2: 1 });
await frames(20);
turns.push(await looks());
await move(page, 0, { a2: 0 });
check('in which mouse, keys and stick look around', Math.abs(turns[0]) < 3 && turns[1] > 10 && Math.abs(turns[2]) < 3 && turns[3] > 10 && turns[4] < -10, turns);
await page.setViewportSize({ width: 700, height: 420 });
await move(page, 0, { a3: 1 });
await frames(20);
await move(page, 0, { a3: 0 });
await frames(1);
is('and the stick does not scroll it away in a small window', [await page.evaluate(() => { const sheet = document.querySelector('.controls .pages'); return [sheet.scrollHeight > sheet.clientHeight + 50, sheet.scrollTop]; }), await text('figcaption')],
  [[true, 0], 'Look around in the picture: drag it, or use right stickR.']);
await page.setViewportSize({ width: 1280, height: 720 });
/** How much further up the camera looks while something is held, degrees. First it gets time to come to rest. */
const rises = async (hold, letGo, rest = 200) => {
  const up = () => page.evaluate(() => (Math.asin(window.pch.camera.getWorldDirection(window.pch.camera.position.clone()).y) * 180) / Math.PI);
  await frames(rest);
  const before = await up();
  await hold();
  await frames(20);
  const risen = Math.round((await up()) - before);
  await letGo();
  return risen;
};
const pulled = (rest) => rises(() => move(page, 0, { a3: 1 }), () => move(page, 0, { a3: 0 }), rest);
const upKey = () => rises(() => page.keyboard.down('KeyI'), () => page.keyboard.up('KeyI'));
const reversed = page.locator('[data-page=View]').getByRole('switch', { name: 'Look up and down reversed' });
const reversedOn = [await reversed.isChecked(), await pulled(), await upKey()];
await reversed.click();
const reversedOff = [await reversed.isChecked(), await pulled(), await upKey()];
check('reversed, a stick that is pulled back looks up, and otherwise down. The key for looking up always looks up',
  reversedOn[0] && reversedOn[1] > 5 && reversedOn[2] > 5 && !reversedOff[0] && reversedOff[1] < -5 && reversedOff[2] > 5, { reversedOn, reversedOff });
await frames(200);
await page.evaluate(() => window.pch.frame(0.02));
await picture('view');
await tap('b1');
await frames(1);
is('afterwards the old view is back', [(await view()).mode, (await now()).panel], ['chase', null]);

// ---------------------------------------------------------------- through the menus with a gamepad
await page.evaluate(() => {
  window.orders = [];
  const { callbacks } = window.pch.ui;
  for (const name of ['start', 'resume', 'jump', 'setQuality', 'setVehicle']) {
    const real = callbacks[name];
    callbacks[name] = (...args) => { window.orders.push([name, ...args]); return real(...args); };
  }
});
const orders = () => page.evaluate(() => window.orders.splice(0));
await page.locator('.go .button').first().focus();
await tap('b12');
const steps = [(await now()).focus];
await tap('b15');
steps.push((await now()).focus);
await tap('b12');
steps.push((await now()).focus);
await tap('b12');
steps.push((await now()).focus, await page.evaluate(() => document.querySelector('[name=start-at]:checked').value));
await tap('b0');
steps.push(await page.evaluate(() => document.querySelector('[name=start-at]:checked').value));
is('up from Drive: the direction, which left and right change, then the landmarks, which A chooses', steps,
  ['heading south', 'heading north', 'start-at condor-ladder', 'start-at palo-colorado', 'garrapata', 'palo-colorado']);
check('a ring shows where the focus is', await ring());
await picture('start-by-pad');
await move(page, 0, { b13: 1 });
await frames(16); // three quarters of a second
await move(page, 0, { b13: 0 });
await frames(1);
check('held down, the direction pad goes on by itself', !(await now()).focus.startsWith('start-at palo-colorado') && !(await now()).focus.startsWith('start-at condor-ladder'), await now());

/** What time and weather it is, and how fast the clock runs. */
const outside = () => page.evaluate(() => { const { clock, weather, pace } = window.pch.conditions; return [Math.round(clock * 60), weather, pace]; });
await page.getByRole('slider', { name: 'Time of day' }).focus();
const [five] = await outside();
await tap('b15');
const walked = [[(await now()).focus, (await outside())[0] - five]];
for (const [part, times] of [['a0+', 1], ['b14', 3]]) {
  for (let k = 0; k < times; k++) await (part === 'a0+' ? push('a0', 1) : tap(part));
  walked.push([(await now()).focus, (await outside())[0] - five]);
}
for (const part of ['b13', 'b15', 'b15', 'b12', 'b12', 'b15', 'b14', 'b14']) { await tap(part); walked.push([(await now()).focus, ...(await outside()).slice(1)]); }
is('left and right move the time by five minutes. Below it are the weathers, and above it the switch for the clock', walked, [
  ['Time of day', 5], ['Time of day', 10], ['Time of day', -5], ['weather clear', 'clear', 1], ['weather fog', 'fog', 1], ['weather rain', 'rain', 1], ['Time of day', 'rain', 1],
  ['The clock runs in real time while you drive', 'rain', 1], ['While you drive, an hour goes by in two minutes', 'rain', 30],
  ['The clock runs in real time while you drive', 'rain', 1], ['The clock stands still', 'rain', 0]]);
await tap('b13');
const [began] = await outside();
await move(page, 0, { b15: 1 });
await frames(60); // three seconds
await move(page, 0, { b15: 0 });
await frames(1);
const [ended] = await outside();
check('held down, right goes on to the night', ended - began > 150 && ended - began < 400, { began, ended });
await picture('time-by-pad');
await page.evaluate(() => { const { callbacks, built } = window.pch.ui; callbacks.setTime(17); callbacks.setPace('real'); callbacks.setWeather('clear'); built.start.show(window.pch.conditions, window.pch); });

// the switch for the sound stands beside its slider
await page.getByRole('button', { name: 'Help' }).first().focus();
/** Which of the two has the focus, whether the switch is on, and how loud the game is. */
const sound = () => page.evaluate(() => { const { silent, volume } = window.pch.sound; return [document.activeElement.type, !silent, volume]; });
const heard = [];
for (const part of ['b13', 'b14', 'b14', 'b15']) { await tap(part); heard.push(await sound()); }
await page.locator('#sound-on').focus();
for (let k = 0; k < 2; k++) { await tap('b0'); heard.push(await sound()); }
is('to the left of the switch for the sound is its slider, and going there turns nothing off. A does', heard,
  [['checkbox', true, 0.8], ['range', true, 0.8], ['range', true, 0.75], ['range', true, 0.8], ['checkbox', false, 0.8], ['checkbox', true, 0.8]]);

/** Walks to everything in the menu that lies on top, with nothing but the four directions, and back to where it began. */
const reach = () => page.evaluate(async () => {
  const { step } = await import('/src/ui/walk.ts');
  const scope = window.pch.ui.top;
  const name = (n) => n.getAttribute('aria-label') ?? (n.type === 'radio' ? `${n.name} ${n.value}` : n.id && n.labels?.length ? n.labels[0].textContent : n.textContent.trim());
  const things = [...scope.querySelectorAll('button, input')].filter((n) => !n.disabled && n.checkVisibility({ visibilityProperty: true }) && !n.closest('[inert]'));
  const at = (n) => things.indexOf(n);
  /** Walking also chooses, slides and turns pages. This puts everything back. */
  const tab = scope.querySelector('[role=tab][aria-selected=true]');
  const [choices, sliders] = ['[type=radio], [type=checkbox]', '[type=range]'].map((q) => [...scope.querySelectorAll(q)].map((n) => [n, n.checked, n.value]));
  const back = () => {
    if (tab?.getAttribute('aria-selected') === 'false') tab.click();
    for (const [n, checked] of choices) if (n.checked !== checked && (checked || n.type === 'checkbox')) n.click();
    for (const [n, , value] of sliders) if (n.value !== value) { n.value = value; n.dispatchEvent(new Event('input', { bubbles: true })); }
  };
  /** What one gets to from every thing. Sliders keep left and right for themselves. */
  const next = things.map((n) => ['up', 'down', 'left', 'right'].flatMap((way) => {
    n.focus({ preventScroll: true });
    n.scrollIntoView({ block: 'nearest' });
    const own = n.type === 'range' && (way === 'left' || way === 'right');
    let k = 0;
    do step(scope, way); while (document.activeElement === n && !own && ++k < 12); // it may have to scroll first
    const there = at(document.activeElement);
    back();
    return there >= 0 && things[there] !== n ? [there] : [];
  }));
  const from = (start) => { const seen = new Set([start]); for (const k of seen) for (const n of next[k]) seen.add(n); return seen; };
  const all = from(0);
  return { count: things.length, missed: things.filter((_, k) => !all.has(k)).map(name), traps: things.filter((_, k) => all.has(k) && !from(k).has(0)).map(name) };
});
await page.evaluate(() => { const { callbacks } = window.pch.ui; window.real = { ...callbacks }; callbacks.setQuality = () => {}; callbacks.setVehicle = (v) => Promise.resolve(v); });
const reached = { start: await reach() };
await press('KeyH');
for (const tab of ['Controls', 'Dashboard', 'Truck', 'Weather', 'Traffic']) { await openPage(tab); reached[tab] = await reach(); }
await press('Escape');
await press('KeyM');
await page.waitForFunction(() => window.pch.ui.built.map.view);
reached.map = await reach();
await press('Escape');
await page.getByRole('button', { name: 'Change controls' }).click();
for (const tab of ['Keyboard', 'Gamepad', 'Wheel', 'View']) { await openPage(tab); await frames(1); reached[tab] = await reach(); }
await press('Escape');
await page.evaluate(() => { Object.assign(window.pch.ui.callbacks, window.real); });
// a page of nothing but text, in a window that is too small for it
await page.setViewportSize({ width: 700, height: 420 });
await press('KeyH');
await openPage('Truck');
const down = () => page.evaluate(() => Math.round(document.querySelector('.help .pages').scrollTop));
const scrolled = [await down()];
await move(page, 0, { a3: 1 });
await frames(8);
await move(page, 0, { a3: 0 });
await frames(1);
scrolled.push(await down());
await tap('b13');
scrolled.push(await down());
for (let k = 0; k < 8; k++) await tap('b12');
scrolled.push(await down());
check('the right stick scrolls, and so does the direction pad where there is nothing to go to', scrolled[0] === 0 && scrolled[1] > 100 && scrolled[2] > scrolled[1] + 100 && scrolled[3] === 0, scrolled);
await press('Escape');
await page.getByRole('button', { name: 'Change controls' }).click();
await openPage('Keyboard');
await slot('throttle').focus();
/** Whether the thing with the focus lies in the open part of the sheet: below the tabs, and above the lower edge. */
const open_ = () => page.evaluate(() => {
  const [thing, header, sheet] = [document.activeElement, document.querySelector('.controls header'), document.querySelector('.controls .pages')].map((n) => n.getBoundingClientRect());
  return thing.top >= header.bottom - 1 && thing.bottom <= sheet.bottom + 1;
});
const hides = [];
for (const [part, times] of [['b13', 12], ['b12', 9]]) for (let k = 0; k < times; k++) { await tap(part); if (!(await open_())) hides.push(`${part} ${k} ${(await now()).focus}`); }
for (const k of [1, 2, 3, 4, 5, 6]) { await press('Shift+Tab'); if (!(await open_())) hides.push(`Shift+Tab ${k} ${(await now()).focus}`); }
is('in a small window nothing that has the focus hides under the tabs', hides, []);
await press('Escape');
await page.setViewportSize({ width: 1280, height: 720 });
const lost = Object.entries(reached).filter(([, r]) => r.missed.length || r.traps.length);
check(`the direction pad gets to everything in every menu, and back (${Object.values(reached).map((r) => r.count).join(', ')} things)`, lost.length === 0 && reached.Keyboard.count > 75 && reached.map.count > 9, lost);
await orders();

await page.locator('.go .button').first().focus();
await move(page, 0, { b0: 1 });
await frames(1);
const driving = await now();
await clear();
await frames(2);
const handbrake = await page.evaluate(() => window.pch.input.drive.handbrake);
await move(page, 0, { b0: 0 });
await frames(1);
let told = await orders();
check('A on Drive drives off, and does not pull the parking brake as well', driving.screen === 'driving' && told[0]?.[0] === 'start' && told.length === 1 && !handbrake, { driving, told, handbrake });
await move(page, 0, { b7: 1, a0: 0.6 });
await frames(40);
const rolls = await page.evaluate(() => ({ mph: window.pch.vehicle.speed * 2.237, steer: window.pch.input.drive.steer }));
await move(page, 0, { b7: 0, a0: 0 });
check('trigger and stick drive the car', rolls.mph > 5 && rolls.steer > 0.1, rolls);
is('the driving display names the buttons, and a key where there is none', await page.locator('.tools button').evaluateAll((all) => all.map((b) => b.textContent)), ['MapView button', 'HelpH', 'MenuMenu button']);
await move(page, 0, { b6: 1 }); // the car has to stand still for this
await press('Digit1');
const onTheRoad = [];
for (const value of [1, 0]) {
  await page.evaluate((v) => window.pch.input.controls.turn('invertLook', v), value);
  onTheRoad.push(await pulled(60));
}
await press('Digit3');
await move(page, 0, { b6: 0 });
check('and so it is on the road', onTheRoad[0] > 5 && onTheRoad[1] < -5, onTheRoad);
await tap('b9');
u = await now();
check('the menu button opens the menu', u.screen === 'paused' && u.focus === 'Resume', u);
await picture('paused-by-pad');
await tap('b8');
await tap('b8');
check('the map button opens and closes the map there', (await now()).screen === 'paused' && (await now()).panel === null, await now());
await page.getByRole('radio', { name: 'Clear' }).focus();
await tap('b0');
check('A on a choice that is made already goes on with the drive', (await now()).screen === 'driving', await now());
await tap('b9');
await tap('b1');
check('B goes on with the drive', (await now()).screen === 'driving' && await page.evaluate(() => window.pch.vehicle.dash.selector !== 'M'), await now());
await tap('b9');
await tap('b9');
check('and so does the menu button', (await now()).screen === 'driving');
await tap('b8');
const before = await page.evaluate(() => window.pch.where().s);
await page.waitForFunction(() => window.pch.ui.built.map.view);
await move(page, 0, { b15: 1 });
await frames(26);
await move(page, 0, { b15: 0 });
await frames(1);
is('the map names the button for that', [await text('.map-readout p:last-child span'), await text('.map .button')], ['Press A buttonA to drive from here', 'CloseB buttonB']);
await picture('map-by-pad');
/** Where the two pins are, and what the map says about the spot that they mark. */
const spot = () => page.evaluate(() => {
  const pins = ['.map-pin', '.strip-pin'].map((n) => document.querySelector(n)).filter((n) => n.checkVisibility()).map((n) => n.getBoundingClientRect());
  return { pins: pins.flatMap((r) => [r.x, r.y]), says: document.querySelector('.map-readout').textContent };
});
for (const [width, height] of [[1200, 700], [1280, 720]]) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(150);
  const anew = await spot();
  await tap('b14');
  await tap('b15'); // a step back and here again
  const again = await spot();
  check(`the map in a window of ${width} by ${height}, drawn anew, still shows the spot that one has picked`,
    anew.pins.length === 4 && anew.pins.every((v, k) => Math.abs(v - again.pins[k]) < 1) && anew.says === again.says && anew.says.includes('to drive from here'), { anew, again });
}
await orders();
await tap('b0');
told = await orders();
check('on the map right moves along the road, and A drives from there', told[0]?.[0] === 'jump' && told[0][1] > before + 700 && (await now()).screen === 'driving', { before, told });
await clear();
await tap('b8');
await tap('b12');
await page.setViewportSize({ width: 1200, height: 700 }); // the map is drawn anew
await page.waitForTimeout(150);
const place = await now();
await page.setViewportSize({ width: 1280, height: 720 });
await tap('b0');
told = await orders();
check('and up from the road are the names, which A drives to', place.focus.length > 5 && ['start', 'jump'].includes(told[0]?.[0]), { place, told });
await clear();

// ---------------------------------------------------------------- the names follow the gamepad
await tap('b9');
shown = await list('.setup');
/** The first four things on the start screen, and three others. */
const mostly = () => [...shown.slice(0, 4), ...['Turn signals', 'Parking brake', 'Shift by hand'].map((does) => shown.find((row) => row.startsWith(does)))];
is('the start screen shows its buttons', mostly(), ['Accelerate: right trigger', 'Brake: left trigger', 'Steer: left stick', 'Reverse: Stop, then brake again',
  'Turn signals: direction pad left direction pad right', 'Parking brake: A button', 'Shift by hand: B button X button']);
const crash = () => page.evaluate(() => [...document.querySelectorAll('.help [data-page=Traffic] section')].find((n) => n.firstChild.textContent === 'After a crash').querySelector('p').textContent);
is('and the help says which one gets the player out of a crash', (await crash()).split('. ')[0], 'Press Y buttonY');
await page.evaluate(() => window.pch.ui.toast('Press {reset} to get back on the road, or {fly} to fly'));
/** Without the spaces at which no line may end. */
const plainly = async (q) => (await text(q)).replaceAll('\u00a0', ' ');
is('messages name its buttons, and a key where it has none', await plainly('.toast'), 'Press Y buttonY to get back on the road, or key F to fly');
await page.evaluate(() => window.pch.ui.toast('{fly} flies. {reset} goes back, {antiLock} does nothing here: {fly}'));
is('that it is a key is said also at the beginning of a sentence', await plainly('.toast'), 'Key F flies. Y buttonY goes back, key X does nothing here: key F');
const inTheRain = await page.evaluate(() => [...document.querySelectorAll('.help [data-page=Weather] p')].find((p) => p.textContent.includes('anti-lock')).textContent.replaceAll('\u00a0', ' '));
check('so nobody takes the X of the keyboard for the button of that name', /Leave the anti-lock brakes on: key X switches them/.test(inTheRain), inTheRain);
await unplug(page, 0);
await frames(1);
check('when it is gone the keys are back', (await list('.setup'))[0] === 'Accelerate: W or Up arrow', await list('.setup'));
await plug(page, 0, DUALSENSE);
await frames(1);
await tap('b12');
shown = await list('.setup');
is('another gamepad has its own marks', [shown[0], ...mostly().slice(5)], ['Accelerate: right trigger', 'Parking brake: cross button', 'Shift by hand: circle button square button']);
is('in words, because the shapes on them belong to their maker', await page.locator('.setup kbd').filter({ hasText: /^cross button|Cross$/ }).first().evaluate((n) => [n.lastChild.textContent, !!n.querySelector('svg')]), ['Cross', false]);
await press('KeyH');
check('the keyboard brings back the keys', (await list('.setup'))[0] === 'Accelerate: W or Up arrow' && (await text('.help .top .button')) === 'CloseH', await text('.help .top .button'));
await tap('b1');
check('and the gamepad its buttons, after going back from the help', (await now()).panel === null && (await list('.setup')).includes('Parking brake: cross button'), await now());
await tap('b1');
await unplug(page, 0);
await frames(2);

// ---------------------------------------------------------------- a flight stick that lies beside the gamepad, and comes first in the list of the browser
if ((await now()).screen === 'driving') await press('Escape');
await page.setViewportSize({ width: 700, height: 420 });
await plug(page, 0, FLIGHT_STICK);
await move(page, 0, { b9: 1 }); // a switch that stays on
await frames(1);
const opened = [];
for (let k = 0; k < 2; k++) {
  await page.getByRole('button', { name: 'Change controls' }).first().click();
  opened.push(await text('.controls [aria-selected=true]'));
  await press('Escape');
}
is('whoever only uses the keys is led to its page once, and then to that of the keys', opened, ['Gamepad', 'Keyboard']);
await press('KeyH');
await openPage('Controls');
await frames(20);
const still = [await down()];
await plug(page, 1, XBOX);
await frames(1);
await tap('b3', 1);
await move(page, 1, { a3: 1 });
await frames(8);
await move(page, 1, { a3: 0 });
await frames(1);
still.push(await down());
is('its throttle does not scroll, the stick of the gamepad does, and the page names the buttons of what was used last', [still[0], still[1] > 100, await text('.help .top .button')], [0, true, 'CloseB buttonB']);
await tap('b1', 1);
await page.setViewportSize({ width: 1280, height: 720 });
await unplug(page, 1);
await unplug(page, 0);
await frames(1);

// ---------------------------------------------------------------- a wheel without a button for the menu
await plug(page, 1, MOZA);
await frames(1);
await page.getByRole('button', { name: 'Resume' }).click();
for (const a0 of [0.01, 0.1]) { // its first word, and then a turn
  await move(page, 1, { a0 });
  await frames(2);
}
is('with a wheel in hand that has no button for them, the signs name the keys', [(await now()).using, await page.locator('.tools button').evaluateAll((all) => all.map((b) => b.textContent))], ['wheel', ['MapM', 'HelpH', 'MenuEsc']]);
await press('Escape');
await unplug(page, 1);
await frames(1);

// ---------------------------------------------------------------- a steering wheel that the game knows, as Chrome on Linux tells of it
if ((await now()).screen === 'driving') await press('Escape');
await plug(page, 1, G29);
await frames(1);
await tap('b3', 1);
shown = await list('.setup');
is('with a wheel in hand the page names pedals and paddles', mostly(), ['Accelerate: Gas pedal', 'Brake: Brake pedal', 'Steer: steering wheel', 'Reverse: Stop, then Left paddle',
  'Turn signals: L2 R2', 'Parking brake: cross button', 'Shift by hand: Right paddle Left paddle']);
await press('KeyH');
await tap('b7', 1);
shown = await list('.help [data-page=Controls]');
is('and the help page, where the direction pad is not the wheel', shown.filter((row) => /^(Look left, right|Look up, down|Steer|Menu)/.test(row)), ['Steer: steering wheel', 'Look left, right: direction pad left direction pad right', 'Look up, down: Key I K', 'Menu: Options']);
await tap('b2', 1);
await push('a5', 1, 1);
u = await now();
check('its direction pad walks over the menu', u.focus !== 'Resume' && await ring(), u);
await page.getByRole('button', { name: 'Change controls' }).click();
await frames(1);
await page.locator('[data-page=Wheel]').getByRole('button', { name: 'Try it out' }).click();
await move(page, 1, { a0: -0.4, a2: -1, a3: 0.5, b5: 1 });
await frames(2);
const wheel = await page.evaluate(() => ({
  name: document.querySelector('[data-page=Wheel] h3:not(.assistant h3)').textContent, angle: document.querySelector('[data-page=Wheel] .device .angle').textContent, turned: document.querySelector('.device .turning').style.transform,
  gas: document.querySelector('.device .pedal.gas').style.getPropertyValue('--way'), brake: document.querySelector('.device .pedal.brake').style.getPropertyValue('--way'), says: document.querySelector('[data-page=Wheel] .doing').textContent,
}));
check('the drawing turns as far as the wheel, and the pedals fill', wheel.name === 'Logitech G29' && wheel.angle === '180° to the left' && wheel.turned === 'rotate(-180deg)' && wheel.gas === '1.00' && wheel.brake === '0.25' && /Left paddle.*Shift down/.test(wheel.says), wheel);
await picture('wheel');
await move(page, 1, { a0: 0.001, a2: 1, a3: 1, b5: 0 });
await frames(90);
await page.locator('[data-page=Wheel] .feel').getByLabel('How far it turns').fill('540');
await move(page, 1, { a0: 0.2 });
await frames(1);
check('how far it turns can be set', await text('[data-page=Wheel] .device .angle') === '54° to the right', await text('[data-page=Wheel] .device .angle'));
await move(page, 1, { a0: 0.001 });
await slot('mirrors').click();
await tap('b19', 1);
check('its buttons can be given to something else', (await keysOf('mirrors', '046d-c24f')).join() === 'b19' && /Plus was Automatic or manual\. Automatic or manual has no button now\.$/.test(await line()), await line());
await openPage('View');
await frames(2);
await page.locator('[data-page=View]').getByLabel('Head movement').focus();
const nod = [await looks()];
await move(page, 1, { a4: -1 });
await frames(16);
nod.push(await looks());
await move(page, 1, { a4: 0 });
await frames(1);
const [seat, slid] = [await text('figcaption'), await page.evaluate(() => window.pch.input.controls.dial('headMovement'))];
check('on the page about the view its direction pad moves the sliders, and does not turn the picture as well', slid < 0.5 && Math.abs(nod[1] - nod[0]) < 2 && seat === 'Look around in the picture: drag it.', { slid, nod, seat });
await page.evaluate(() => window.pch.input.controls.turn('headMovement', 0.5));
await openPage('Wheel');
await frames(1);
check('the page tells what a browser cannot do', /push back.*clutch/.test((await page.locator('.limits').allTextContents()).join(' ')));
await page.locator('[data-page=Wheel]').getByRole('button', { name: 'This is a gamepad' }).click();
await frames(2);
check('whoever says that it is a gamepad is taken to it', await text('.controls [aria-selected=true]') === 'Gamepad' && await text('[data-page=Gamepad] h3') === 'Logitech G29' && await page.locator('[data-page=Gamepad] .note').isHidden());
await page.locator('[data-page=Gamepad]').getByRole('button', { name: 'This is a steering wheel' }).click();
await frames(2);
check('and back', await text('.controls [aria-selected=true]') === 'Wheel and pedals' && await page.locator('[data-page=Wheel] .bindings').isVisible());
await plug(page, 2, G29); // Windows shows some wheels twice
await frames(2);
await page.locator('[data-page=Wheel]').getByRole('switch', { name: 'Reverse with the brake' }).focus();
const switched = [];
for (const lag of [0, 1]) {
  await move(page, 1, { b0: 1 });
  await frames(lag);
  await move(page, 2, { b0: 1 });
  await frames(2);
  switched.push(await page.evaluate(() => window.pch.input.controls.dial('brakeReverses')));
  await move(page, 1, { b0: 0 });
  await move(page, 2, { b0: 0 });
  await frames(1);
}
is('a wheel that is there twice is shown once, and presses once', [await text('[data-page=Wheel] h3:not(.assistant h3)'), ...switched], ['Logitech G29', 1, 0]);
await unplug(page, 2);
await frames(1);
await press('Escape');
await unplug(page, 1);
await frames(1);

// ---------------------------------------------------------------- one that it does not know. No real wheel ever reads exactly 0 where it rests
const NEW = '1111-2222';
await plug(page, 2, UNKNOWN_WHEEL);
await frames(1);
await move(page, 2, { a0: 0.004 });
await frames(1);
await page.getByRole('button', { name: 'Change controls' }).click();
await frames(1);
check('a wheel that has to be set up opens its page, with the button for that in yellow',
  await text('.controls [aria-selected=true]') === 'Wheel and pedals' && /does not know/.test(await text('[data-page=Wheel] .note')) && await page.locator('.choices .primary').textContent() === 'Set it up step by step', await text('[data-page=Wheel] .note'));
await page.locator('.choices .primary').click();
await frames(1);
const step = () => page.evaluate(() => [document.querySelector('.step-number').textContent, document.querySelector('.assistant .device-picture').dataset.ask ?? '', document.querySelector('.assistant .step').textContent.length > 20, [...document.querySelectorAll('.ways-on button')].filter((b) => b.checkVisibility()).map((b) => b.textContent.replace(/ or wait \d+ seconds$/, '')).join()]);
const shownSteps = [await step()];
/** A quarter turn of a wheel that turns 900 degrees, as Chrome on Linux tells of it: it hides an eighth of the way on both sides of the middle, and stretches the rest. */
const QUARTER = 0.1;
const held = async (parts, back, seconds) => { await move(page, 2, parts); await frames(seconds * 20); await move(page, 2, back); await frames(20); };
await held({ a1: 1 }, { a1: -1 }, 0.4);
await held({ a2: 1 }, { a2: -1 }, 0.4);
await frames(45);
shownSteps.push(await step());
await picture('assistant');
await held({ a0: -QUARTER }, { a0: 0.004 }, 1.5);
shownSteps.push(await step());
await held({ a0: QUARTER }, { a0: 0.004 }, 1.5);
shownSteps.push(await step());
await held({ a1: 1 }, { a1: -1 }, 0.5);
shownSteps.push(await step());
await page.getByRole('button', { name: 'There is no such pedal' }).click();
await frames(1);
shownSteps.push(await step());
await tap('b4', 2);
await tap('b5', 2);
await frames(2);
shownSteps.push(await step());
await page.getByRole('button', { name: 'No menu button' }).click();
await frames(1);
shownSteps.push(await step());
is('the assistant asks for one thing at a time, and shows it', shownSteps, [
  ['Step 1 of 8', '', true, 'Cancel'], ['Step 2 of 8', 'left', true, 'Back,Cancel'], ['Step 3 of 8', 'right', true, 'Back,Cancel'], ['Step 4 of 8', 'gas', true, 'There is no such pedal,Back,Cancel'],
  ['Step 5 of 8', 'brake', true, 'There is no such pedal,Back,Cancel'], ['Step 6 of 8', '', true, 'There is no such button,Back,Cancel'], ['Step 8 of 8', '', true, 'No menu button,Back,Cancel'],
  ['Done', '', true, 'Keep it,Back,Cancel'],
]);
await press('Escape');
check('Escape leaves it without keeping anything', (await now()).panel === 'controls' && await page.locator('.assistant').isHidden() && (await keysOf('throttle', NEW)).length === 0);
await page.locator('.choices .primary').click();
await frames(1);
await held({ a1: 1 }, { a1: -1 }, 0.4);
await held({ a2: 1 }, { a2: -1 }, 0.4);
await frames(45);
await held({ a0: -QUARTER }, { a0: 0.004 }, 1.5);
await held({ a0: QUARTER }, { a0: 0.004 }, 1.5);
await held({ a1: 1 }, { a1: -1 }, 0.5);
await held({ a2: 1 }, { a2: -1 }, 0.5);
for (const part of ['b4', 'b5', 'b9']) await tap(part, 2);
await frames(2);
await page.getByRole('button', { name: 'Keep it' }).click();
await frames(1);
is('and keeps what it has found out', [await keysOf('throttle', NEW), await keysOf('brake', NEW), await keysOf('shiftUp', NEW), await keysOf('pause', NEW), await page.evaluate((id) => window.pch.input.devices.rotation(id), NEW), await line()],
  [['A1+'], ['A2+'], ['b4'], ['b9'], 900, 'Your wheel is ready. Give its other buttons something to do in the list.']);
await press('Escape', 'Escape');
await clear();
await move(page, 2, { a1: 1, a0: 0.1 });
await frames(40);
const goes = await page.evaluate(() => ({ mph: window.pch.vehicle.speed * 2.237, steer: window.pch.input.drive.steer, steering: window.pch.input.drive.steering }));
check('then it drives', goes.mph > 5 && goes.steering === 'wheel' && goes.steer > 0.05, goes);
await unplug(page, 2);
await frames(2);

// ---------------------------------------------------------------- messages beside the menus
/** What a message lies on, and how high it is. On the road there is a hint as well, which has to stay in sight. */
const lies = async () => {
  await page.evaluate(() => {
    const { ui } = window.pch;
    if (ui.screen === 'driving') ui.hud({ ...ui.last, hint: 'Press {reset} to get back on the road' });
    ui.toast('Gamepad: connection lost');
  });
  await page.waitForTimeout(300);
  return page.evaluate(() => {
    const t = document.querySelector('.toast').getBoundingClientRect();
    const [columns, rows] = [Math.ceil(t.width / 8), Math.ceil(t.height / 8)];
    const under = Array.from({ length: columns * rows }, (_, k) => document.elementFromPoint(t.left + ((k % columns) + 0.5) * 8, t.top + (Math.floor(k / columns) + 0.5) * 8));
    const hint = document.querySelector('.hint').getBoundingClientRect();
    return {
      on: [...new Set(under.map((n) => n?.closest('button, input, a')).filter(Boolean).map((n) => n.textContent || n.type))],
      onHint: window.pch.ui.screen === 'driving' && hint.height > 0 && t.top < hint.bottom && t.bottom > hint.top && t.left < hint.right && t.right > hint.left,
      high: Math.round(t.height), inside: t.top >= 0 && t.bottom <= innerHeight,
      atTheEdge: t.top > innerHeight - 60,
    };
  });
};
const inTheWay = [];
if ((await now()).screen === 'paused') await press('Escape'); // the menu has opened, because the wheel is gone
for (const view of ['Digit1', 'Digit3']) {
  for (const [width, height] of [[1366, 590], [1024, 640], [700, 420], [360, 640]]) {
    await page.setViewportSize({ width, height });
    await clear();
    await press(view);
    await frames(2);
    for (const [where, ...keys] of [['road'], ['menu', 'Escape'], ['help', 'KeyH'], ['controls', 'Escape']]) {
      await press(...keys);
      if (where === 'controls') await page.getByRole('button', { name: 'Change controls' }).click();
      const m = await lies();
      // the last row of a list that goes on below may lie under it for as long as it stands there
      const free = m.on.length === 0 || (where === 'controls' && m.atTheEdge);
      if (!free || m.onHint || m.high > 90 || !m.inside) inTheWay.push([view, width, where, m]);
    }
    await press('Escape', 'Escape');
  }
}
is('messages lie on nothing that can be pressed, on the road and beside every menu, and on a list only at the lower edge', inTheWay, []);
await page.setViewportSize({ width: 1280, height: 720 });

// ---------------------------------------------------------------- every page in every window
const cutOff = () => page.evaluate(() => {
  const written = [...document.querySelectorAll('.controls :is(b, span, p, li, label, button, h3)')].filter((n) => n.checkVisibility({ visibilityProperty: true }) && !n.closest('.visually-hidden'));
  const sheet = document.querySelector('.controls .pages');
  const plate = document.querySelector('.panel.controls').getBoundingClientRect();
  return {
    cut: written.filter((n) => n.scrollWidth > n.clientWidth * 1.03 + 1 && getComputedStyle(n).display !== 'inline').map((n) => n.textContent), sideways: sheet.scrollWidth - sheet.clientWidth,
    outside: plate.left < 0 || plate.top < 0 || plate.right > innerWidth || plate.bottom > innerHeight,
  };
});
if ((await now()).screen === 'driving') await press('Escape');
await plug(page, 0, XBOX);
await plug(page, 1, G29);
await frames(1);
await page.getByRole('button', { name: 'Change controls' }).click();
for (const [width, height] of [[2560, 1440], [1920, 1080], [1366, 590], [1024, 600], [700, 420], [640, 360], [360, 640]]) {
  await page.setViewportSize({ width, height });
  const bad = [];
  for (const tab of ['Keyboard', 'Gamepad', 'Wheel', 'View']) {
    await openPage(tab);
    await frames(1);
    const q = await cutOff();
    if (q.cut.length || q.sideways || q.outside) bad.push([tab, q]);
    await picture(`${tab.toLowerCase()}-${width}`);
  }
  check(`the four pages fit a window of ${width} by ${height}`, bad.length === 0, bad);
}
const devtools = await page.context().newCDPSession(page); // stays open, because the browser forgets the size when it is closed
for (const [width, height, text] of [[1280, 720, 32], [390, 844, 32]]) {
  await page.setViewportSize({ width, height });
  await devtools.send('Page.setFontSizes', { fontSizes: { standard: text, fixed: text } });
  await page.waitForTimeout(200);
  const bad = [];
  for (const tab of ['Keyboard', 'Gamepad', 'Wheel', 'View']) {
    await openPage(tab);
    await frames(1);
    const q = await cutOff();
    if (q.cut.length || q.sideways || q.outside) bad.push([tab, q]);
  }
  check(`and one of ${width} by ${height} with text of ${(text / 16) * 100} percent`, bad.length === 0, bad);
}
await devtools.send('Page.setFontSizes', { fontSizes: { standard: 16, fixed: 13 } });
await page.setViewportSize({ width: 1280, height: 720 });
/** Things without a name, names of nothing, and numbers that stand for two things: all that confuses a screen reader. */
const mute = await page.evaluate(() => {
  const root = document.querySelector('.controls');
  const ids = [...document.querySelectorAll('[id]')].map((n) => n.id);
  const named = (n) => (n.getAttribute('aria-label') ?? [...(n.labels ?? [])].map((l) => l.textContent).join('') + n.textContent).trim();
  return {
    nameless: [...root.querySelectorAll('button, input')].filter((n) => !n.hidden && !named(n)).map((n) => n.outerHTML.slice(0, 90)), twice: ids.filter((id, i) => ids.indexOf(id) !== i),
    dangling: [...document.querySelectorAll('[aria-describedby], [aria-controls], [aria-labelledby], label[for]')].flatMap((n) => ['aria-describedby', 'aria-controls', 'aria-labelledby', 'for'].map((a) => n.getAttribute(a)).filter((id) => id && !document.getElementById(id))),
    says: root.querySelector('.line [role=status]') !== null, tabs: root.querySelectorAll('[role=tablist] [role=tab][aria-controls]').length, switches: root.querySelectorAll('input[role=switch]').length,
  };
});
is('a screen reader finds a name for everything', [mute.nameless, mute.twice, mute.dangling, mute.says, mute.tabs, mute.switches > 2], [[], [], [], true, 4, true]);
await page.emulateMedia({ forcedColors: 'active' });
for (const tab of ['Keyboard', 'Gamepad']) { await openPage(tab); await frames(1); await picture(`contrast-${tab.toLowerCase()}`); }
await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'reduce' });
await slot('camera').click();
check('for those who want it, nothing moves', await page.locator('.ear').evaluate((n) => getComputedStyle(n).animationName) === 'none');
await page.emulateMedia({ reducedMotion: null });
await press('Escape');

// ---------------------------------------------------------------- where the browser keeps nothing, and where it hides gamepads
const forbid = () => {
  Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('The document is sandboxed', 'SecurityError'); } });
  Object.defineProperty(navigator, 'getGamepads', { value() { throw new DOMException('Not allowed here', 'SecurityError'); } });
};
const { page: strict, problems: complaints } = await open(server.url, { browser, locale: 'fr-FR', query: 'manual&quality=low&vehicle=car', ui: true, before: (p) => p.addInitScript(forbid) });
const french = await strict.locator('.setup .keys dd').first().textContent();
check('a browser that speaks French is likely to have a French keyboard', french.startsWith('Zor'), french);
await strict.getByRole('button', { name: 'Change controls' }).click();
const warned = await strict.locator('.lost').innerText();
await strict.locator('[data-page=Keyboard] [data-action=camera] .slot').first().click();
await strict.keyboard.press('Slash');
const kept = await strict.evaluate(() => window.pch.input.controls.of('keys').camera.join());
await strict.getByRole('tab', { name: 'Gamepad' }).click();
await strict.evaluate(() => { window.pch.renderer.render = () => {}; window.pch.frame(0.05); });
const hidden = await strict.locator('[data-page=Gamepad] .note').textContent();
check('where the browser keeps nothing, keys can be changed all the same, and the page says that it will not last', /does not keep settings/.test(warned) && kept === 'Slash', { warned, kept });
check('where it hides gamepads, the page says so', /may not see/.test(hidden), hidden);
await strict.close();

// ---------------------------------------------------------------- a browser for which the buttons of a gamepad are no reason to let the game be heard
const deaf = () => Object.defineProperty(navigator, 'userActivation', { value: { hasBeenActive: false, isActive: false } });
const { page: silent, problems: remarks } = await open(server.url, {
  browser, query: 'manual&sound&quality=low&vehicle=car', ui: true, before: async (p) => { await pads(p); await p.addInitScript(deaf); },
});
const alone = player(silent);
/** Drives for some seconds with the right trigger and collects all messages. */
const messages = async (seconds) => {
  await silent.evaluate(() => { const { toasts } = window.pch.ui; window.said = []; toasts.show = (text) => { window.said.push(text); }; });
  await alone.frames(seconds * 20);
  return silent.evaluate(() => window.said);
};
await alone.clear();
await plug(silent, 0, XBOX);
await alone.frames(1);
await silent.locator('.go .button').first().focus();
await alone.tap('b0');
await alone.clear();
await move(silent, 0, { b7: 1 });
const advice = [await messages(2), await messages(3), await messages(8)];
is('whoever has only a gamepad in hand is told once what turns the sound on', [advice, await silent.evaluate(() => window.pch.sound.mix)],
  [[[], ['Press a key on the keyboard, or click once, to turn on the sound'], []], null]);
await silent.close();

checkConsole([...problems, ...complaints, ...remarks]);
await browser.close();
finish(server);
