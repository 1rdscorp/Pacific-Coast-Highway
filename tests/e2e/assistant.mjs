// Sets up steering wheels step by step in the real game. The wheels are only pretended (fakePads.mjs), and somebody does with them what the screen says
// (atTheWheel.mjs). Then the same with somebody who touches the wrong things, has nothing but the wheel in hand, wants to go back, or pulls the plug.
//   node tests/e2e/assistant.mjs [folder for pictures]
import { mkdirSync } from 'node:fs';
import { APEX, BASE, CSL_ELITE, driver, G29, G29_SAFARI, NO_PADDLES, PADDLES, PEDALS, SMALL, TS_XW, UNKNOWN } from './atTheWheel.mjs';
import { move, pads, plug, UNKNOWN_PAD, unplug, WITHOUT_DRIVER, WITHOUT_G_HUB, XBOX } from './fakePads.mjs';
import { open, serve } from './harness.mjs';
import { checks, player } from './player.mjs';

const pictures = process.argv[2];
if (pictures) mkdirSync(pictures, { recursive: true });
const server = await serve();
const { check, is, count } = checks();
const problems = [];
const READY = 'Your wheel is ready. Give its other buttons something to do in the list.';

/** Opens the game with the axes of the wheels counted as on another computer. */
async function begin(system) {
  const game = await open(server.url, { query: 'manual&quality=low&vehicle=car', ui: true, before: (page) => pads(page, system) });
  const { page } = game;
  page.setDefaultTimeout(30000);
  const me = player(page);
  const { frames, now, press, text, openPage } = me;
  await me.clear();
  const button = (name) => page.getByRole('button', { name }).first();
  /** Opens the controls screen, and tells at which page. */
  const change = async () => {
    await button('Change controls').click();
    await frames(1);
    return text('.controls [aria-selected=true]');
  };
  /** Which step the assistant is at, and what it says about mistakes. */
  const at = () => page.evaluate(() => {
    const node = document.querySelector('.assistant');
    return node.checkVisibility() ? [node.querySelector('.step-number').textContent, node.querySelector('.trouble').textContent] : ['not open', ''];
  });
  /** Closes the menus, and plugs in something else than before. Each says something as soon as somebody touches it. */
  const take = async (...things) => {
    while ((await now()).panel) await press('Escape');
    for (const k of await page.evaluate(() => window.fakePads.flatMap((pad, k) => (pad ? [k] : [])))) await unplug(page, k);
    await frames(1);
    for (const [k, thing] of things.entries()) {
      await plug(page, k, thing);
      await frames(1);
      await move(page, k, {});
      await frames(1);
    }
  };
  /** Sits down at a wheel, starts the assistant, and does its first steps. */
  const sit = async (wheel, steps = 0, { pedals, paddles } = {}) => {
    await take(...[wheel, pedals, paddles].filter(Boolean));
    await change();
    await openPage('Wheel');
    await button('Set it up step by step').click();
    await frames(1);
    const who = driver(page, wheel, { pedals, paddles });
    for (const step of who.steps.slice(0, steps)) await step();
    return who;
  };
  const picture = async (name) => {
    if (!pictures) return;
    await page.evaluate(() => window.pch.frame(0.001));
    await page.screenshot({ path: `${pictures}/${name}.png` });
  };
  const end = async () => {
    problems.push(...game.problems);
    await game.browser.close();
  };
  return { ...me, page, button, change, at, take, sit, picture, end };
}

/** Does everything that is asked for, and keeps it. Tells what was not as it should be on the way, and what the game knows about the wheel afterwards. */
async function setUp({ page, at, button, sit, line, frames }, wheel, more) {
  const who = await sit(wheel, 0, more);
  const odd = [];
  for (const [k, step] of who.steps.entries()) {
    const [number, trouble] = await at();
    if (number !== `Step ${k + 1} of 7` || trouble) odd.push([k + 1, number, trouble]);
    await step();
  }
  const [last] = await at();
  if (last !== 'Done') return { odd, last };
  await button('Keep it').click();
  await frames(1);
  return { odd, last, line: await line(), ...await page.evaluate(() => {
    const { controls, devices } = window.pch.input;
    const has = (action) => devices.boards.flatMap(({ board }) => controls.of(board)[action]).join().toLowerCase(); // a large letter says that the axis rests at one end
    return { has: ['left', 'right', 'throttle', 'brake', 'shiftUp', 'shiftDown'].map(has), turns: devices.rotation(devices.list[0].id) };
  }) };
}
/** What the wheel is really like, in the same words. */
const truth = ({ turns, gas, brake, right, left }) => ({
  odd: [], last: 'Done', line: READY, has: ['a0-', 'a0+', ...[gas, brake].map(([part, rest, full]) => (part[0] === 'a' ? `${part}${full < rest ? '-' : '+'}` : part)), right, left], turns,
});

{
  const game = await begin('windows');
  const { page, at, button, change, frames, line, now, openPage, picture, press, sit, take, tap, text } = game;

  // ---------------------------------------------------------------- whoever does what the screen says gets to the end, whatever the wheel is like
  for (const [name, wheel] of Object.entries({
    'nobody knows, and whose paddles say no and yes in the menus': UNKNOWN, 'has paddles that say yes and no (Fanatec CSL Elite)': CSL_ELITE,
    'has a left paddle that is its first button (Thrustmaster TS-XW)': TS_XW, 'has paddles that turn the pages (Logitech G29)': G29,
    'looks like a gamepad, with LB and RB for paddles': SMALL, 'looks like a gamepad, with X and A for paddles': APEX,
  })) is(`set up at the first try: a wheel that ${name}`, await setUp(game, wheel), truth(wheel.works));
  is('and one whose pedals and paddles have plugs of their own', await setUp(game, BASE, { pedals: PEDALS, paddles: PADDLES }), truth({ ...BASE.works, ...PEDALS.works, ...PADDLES.works }));

  // ---------------------------------------------------------------- whoever touches something else meanwhile
  for (const [name, wheel, others] of [['the wheel that nobody knows', UNKNOWN, []], ['the CSL Elite', CSL_ELITE, []], ['the G29', G29, ['b8', 'b9']]]) { // there are Share and Options as well
    const me = await sit(wheel);
    const odd = [];
    for (const [k, step] of me.steps.slice(0, 5).entries()) {
      for (const part of [wheel.works.right, wheel.works.left, ...others]) {
        await me.pull(part);
        const [number, trouble] = await at();
        if (number !== `Step ${k + 1} of 7` || (k > 0 && !/^That was a button\. (Turn|Press) /.test(trouble))) odd.push([k + 1, part, number, trouble]);
      }
      await step();
    }
    is(`before a paddle of ${name} is asked for it only says that this was a button`, odd, []);
  }
  let me = await sit(G29, 6);
  for (const down of [1, 0, 1, 0]) {
    await move(page, 0, { b5: down });
    await me.wait(0.1);
  }
  await me.pull('b2');
  const [slipped] = await at();
  await me.wait(0.5);
  await me.pull('b2');
  is('whoever pulls the last paddle twice, or presses something else at once, loses nothing. A moment later Circle goes back', [slipped, (await at())[0]], ['Done', 'Step 6 of 7']);
  me = await sit(UNKNOWN, 1);
  const heard = [];
  for (const does of [me.gas, me.steps[1], me.straight, me.steps[2], () => me.turn(-90), me.straight, me.gas, me.gas, me.brake, me.brake, me.right, me.right]) {
    await does();
    heard.push((await at()).join(': '));
  }
  is('every other mistake is answered in words', heard, [
    'Step 2 of 7: That was a pedal. Turn the wheel.', 'Step 3 of 7: ', 'Step 3 of 7: ', 'Step 4 of 7: ', 'Step 4 of 7: That was the wheel. Press the gas pedal.',
    'Step 4 of 7: That was the wheel. Press the gas pedal.', 'Step 5 of 7: ', 'Step 5 of 7: That is the gas pedal already. Press the brake pedal.', 'Step 6 of 7: ',
    'Step 6 of 7: That was a pedal. Pull the right paddle.', 'Step 7 of 7: ', 'Step 7 of 7: That one shifts up already. Pull the left paddle.',
  ]);

  // ---------------------------------------------------------------- with nothing but the wheel in hand
  me = await sit(NO_PADDLES, 5);
  const offer = await text('.assistant .ways-on small');
  const waited = [];
  for (let k = 0; k < 2; k++) {
    await me.wait(31);
    waited.push(await at());
  }
  is('a wheel without paddles: one only has to wait', [offer, ...waited],
    ['or wait 30 seconds', ['Step 7 of 7', 'Went on without shifting up.'], ['Done', 'Left out: shifting up and shifting down.']]);
  await tap('b0');
  is('its first button keeps that, because the ring lies on Keep it, and then the ring is on Close', [(await at())[0], await line(), /^Close/.test((await now()).focus)], ['not open', READY, true]);
  me = await sit(G29, 7);
  await me.wait(1);
  const back = [];
  for (let k = 0; k < 7; k++) {
    back.push((await at())[0]);
    if (back[k] === 'Step 6 of 7') await button('Back').click(); // there Circle would be the answer
    else await tap('b2');
    await me.wait(0.1);
  }
  is('Circle goes back step by step, and from the first one to the page', [back, (await at())[0], (await now()).panel],
    [['Done', 'Step 6 of 7', 'Step 5 of 7', 'Step 4 of 7', 'Step 2 of 7', 'Step 1 of 7', 'not open'], 'not open', null]);

  // ---------------------------------------------------------------- what went wrong is put right on the way
  me = await sit(G29, 3);
  await me.brake(); // instead of the gas pedal
  await button('Back').click();
  await me.gas();
  await me.brake();
  await me.left(); // instead of the right one
  await button('Back').click();
  await me.right();
  await me.left();
  await me.turn(-45, 0.1);
  const drawn = [await text('.assistant .angle')];
  await picture('1-done');
  await page.locator('.assistant').getByLabel('How far it turns').fill('1800');
  await me.wait(0.1);
  drawn.push(await text('.assistant .angle'));
  check('at the end the drawing follows the wheel, by as much as the slider says', [45, 90].every((degrees, k) => / to the left$/.test(drawn[k]) && Math.abs(parseInt(drawn[k], 10) - degrees) < 3), drawn);
  await button('Keep it').click();
  is('Back does a step once more, and what comes last counts', await page.evaluate(() => {
    const { controls, devices } = window.pch.input;
    const { throttle, brake, shiftUp, shiftDown } = controls.of('046d-c24f');
    return [...throttle, ...brake, ...shiftUp, ...shiftDown, devices.rotation('046d-c24f')];
  }), ['A2-', 'A5-', 'b4', 'b5', 1800]);

  // ---------------------------------------------------------------- the plug, the keyboard and the other pages
  me = await sit(UNKNOWN, 4);
  await unplug(page, 0);
  await frames(2);
  const gone = [...await at(), await text('.assistant .step')];
  await plug(page, 0, UNKNOWN);
  await frames(1);
  for (const step of me.steps) await step();
  is('pulled out in the middle and plugged in again, it begins once more and gets to the end', [gone, (await at())[0]],
    [['Step 1 of 7', 'The wheel was pulled out. Once more from the beginning.', 'Press any button on your wheel, so that the browser notices it.'], 'Done']);
  await unplug(page, 0);
  await frames(2);
  is('at the end the plug does not matter any more', (await at())[0], 'Done');
  const entered = [];
  for (const steps of [1, 3, 6]) {
    await sit(UNKNOWN, steps);
    await press('Enter');
    await frames(1);
    entered.push((await at())[0]);
  }
  is('Enter goes one step back or leaves out what is asked for, but never leaves', entered, ['Step 1 of 7', 'Step 5 of 7', 'Done']);
  me = await sit(UNKNOWN, 2);
  await openPage('Keyboard');
  await tap('b1');
  const elsewhere = [(await now()).panel, await text('.controls [aria-selected=true]')];
  is('on another page the buttons work the menu again', elsewhere, [null, 'Keyboard']);
  me = await sit(UNKNOWN, 5);
  const before = await page.evaluate(() => JSON.stringify(window.pch.input.controls.device('1111-2222')));
  await press('Escape');
  await frames(1);
  is('Escape leaves at once, and nothing has changed', [(await at())[0], (await now()).panel, await page.evaluate(() => JSON.stringify(window.pch.input.controls.device('1111-2222')))], ['not open', 'controls', before]);

  // ---------------------------------------------------------------- the message and the page say what is really wrong, and the button that helps stands out
  const NEW = { ...UNKNOWN, id: 'Speedster GT Racing Wheel (Vendor: 1111 Product: 3333)' };
  const STEP_BY_STEP = 'Set it up step by step';
  /** What the page says about a gamepad or a wheel, and which button is yellow. */
  const note = () => page.evaluate(() => ['.note', '.primary'].map((q) =>
    [...document.querySelectorAll(`.controls .page:not([inert]) ${q}`)].filter((n) => n.checkVisibility()).map((n) => n.textContent).join()));
  /** Plugs it in, reads the message, opens the screen, and tells which page that is, what it says there, what is yellow, and where the ring is. */
  const advice = async (...things) => {
    await take(...things);
    return [await text('.toast.shown'), await change(), ...await note(), (await now()).focus.replace(/^Close.*/, 'Close')];
  };
  is('a wheel that nobody knows', await advice(NEW),
    ['Speedster GT Racing Wheel connected. Set it up under Change controls.', 'Wheel and pedals', 'The game does not know yet what is what on the Speedster GT Racing Wheel. Show it:', STEP_BY_STEP, STEP_BY_STEP]);
  check('and the drawing does not claim that it stands straight', !(await page.locator('[data-page=Wheel] .device .angle').isVisible()));
  is('a known wheel beside pedals that nobody knows', await advice(BASE, { ...PEDALS, id: 'Sprint Pedals (Vendor: 1111 Product: 4444)' }),
    ['Sprint Pedals connected. Set it up under Change controls.', 'Wheel and pedals', 'The game does not know yet what is what on the Sprint Pedals. Show it:', STEP_BY_STEP, STEP_BY_STEP]);
  const hub = 'Start Logitech G HUB, then plug the wheel in again. If that does not help, set the switch on the wheel to PS3.';
  is('a Logitech wheel without its maker\'s software', await advice(WITHOUT_G_HUB), [`Logitech wheel connected. ${hub}`, 'Wheel and pedals', hub, '', 'Close']);
  const driverFirst = 'Install the driver from Thrustmaster, then plug the wheel in again. Without it nobody can see the pedals.';
  is('a Thrustmaster wheel without its driver', await advice(WITHOUT_DRIVER), [`Thrustmaster wheel connected. ${driverFirst}`, 'Wheel and pedals', driverFirst, '', 'Close']);
  is('a gamepad that the browser does not know', await advice(UNKNOWN_PAD),
    ['USB Gamepad connected. Set it up under Change controls.', 'Gamepad', 'The browser does not know this gamepad. Show the game what does what:', STEP_BY_STEP, STEP_BY_STEP]);
  await picture('2-unknown-gamepad');

  // ---------------------------------------------------------------- a wheel that calls itself a gamepad
  const DISGUISED = { ...SMALL, id: XBOX.id };
  await take(DISGUISED);
  await change();
  await openPage('Gamepad');
  await button('This is a steering wheel').click();
  await frames(1);
  const [first] = await at();
  await button('Cancel').click();
  await frames(1);
  is('whoever says that this is a steering wheel gets to the set-up, and reads that the rotation is only a guess if that is left', [first, ...await note()],
    ['Step 1 of 7', 'The game can only guess how far your wheel turns: 270°. Let it find out, or move the slider:', STEP_BY_STEP]);
  is('and the set-up finds it out', await setUp(game, DISGUISED), truth(DISGUISED.works));

  // ---------------------------------------------------------------- small windows
  me = await sit(G29);
  const hidden = [];
  for (const [k, step] of [...me.steps, () => {}].entries()) {
    if (k > 0 && k < 5) await me.pull('b3'); // so that there is a line about a mistake
    for (const [width, height] of [[1280, 720], [1024, 600], [800, 500], [700, 420], [390, 844]]) {
      await page.setViewportSize({ width, height });
      const below = await page.evaluate(() => {
        const edge = document.querySelector('.controls .pages').getBoundingClientRect().bottom;
        const parts = document.querySelectorAll('.assistant :is(.step, .trouble, .look svg, .button, input)');
        return Math.max(...[...parts].filter((n) => n.checkVisibility()).map((n) => n.getBoundingClientRect().bottom)) - edge;
      });
      if (below > 0) hidden.push([`${width}x${height}`, (await at())[0], Math.round(below)]);
      if (k === 1 && height === 420) await picture('3-small');
    }
    await page.setViewportSize({ width: 1280, height: 720 });
    await step();
  }
  is('questions, mistakes, drawing and buttons are in sight in every window', hidden, []);
  await game.end();
}

// ---------------------------------------------------------------- a browser that counts the axes in another way
{
  const game = await begin('safari');
  is('set up at the first try: a Logitech G29 in Safari', await setUp(game, G29_SAFARI), truth(G29_SAFARI.works));
  await game.end();
}

const expected = /ReadPixels|GL Driver/;
const errors = [...new Set(problems)].filter((p) => !expected.test(p));
check('no errors or warnings in the console', errors.length === 0, errors.slice(0, 10).join('\n'));
console.log(count() ? `${count()} failed` : 'all passed');
server.stop();
process.exit(count() ? 1 : 0);
