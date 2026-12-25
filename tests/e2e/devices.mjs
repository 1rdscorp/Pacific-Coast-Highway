// Drives the real game in a real browser with a gamepad and with steering wheels that are only pretended (fakePads.mjs): pulls away, takes bends,
// brakes, backs up both ways, shifts, takes over from auto-drive, pulls the plug, wakes them up in the wrong moment, clicks beside the game, and listens
// to what the gamepad is told to shake.
//   node tests/e2e/devices.mjs [folder for pictures]
import { mkdirSync } from 'node:fs';
import { DUALSENSE, FLIGHT_STICK, G29, G29_WINDOWS, G920, LIKE_A_GAMEPAD, move, pads, plug, set, UNKNOWN_PAD, UNKNOWN_WHEEL, unplug, XBOX } from './fakePads.mjs';
import { open, serve } from './harness.mjs';

const pictures = process.argv[2];
if (pictures) mkdirSync(pictures, { recursive: true });
const server = await serve();
let failed = 0;
const expect = (ok, text) => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); };

/** Opens the game on the road, with a stand-in for the browser's wake lock. */
async function begin(vehicle, system = '') {
  const { browser, page, problems } = await open(server.url, {
    query: `manual&quality=low&vehicle=${vehicle}`, ui: true,
    before: async (page) => {
      await pads(page, system);
      await page.addInitScript(() => {
        window.locks = [];
        const request = async () => { const lock = Object.assign(new EventTarget(), { released: false, async release() { lock.released = true; } }); window.locks.push(lock); return lock; };
        Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
      });
    },
  });
  await page.addScriptTag({ content: `window.setPad = ${set};` });
  await page.evaluate(() => {
    const g = window.pch;
    const { renderer, world } = g;
    const [render, update] = [renderer.render.bind(renderer), world.update.bind(world)];
    /** Everything that a frame does, but it is not drawn, and the scenery is only looked after now and then. */
    let frames = 0;
    window.blind = (on) => {
      renderer.render = on ? () => {} : render;
      world.update = on ? (...args) => { if (frames++ % 6 === 0) update(...args); } : update;
    };
    window.blind(true);
    /** Runs the game, and moves parts of a pad meanwhile from where they are to where they shall be, like a hand does. Ends early when `until` is true. */
    window.run = async (seconds, index, to = {}, until = 'false') => {
      const done = new Function('g', 'v', `return ${until}`);
      const pad = window.fakePads[index];
      const from = Object.fromEntries(Object.keys(to).map((name) => [name, name[0] === 'a' ? (pad.rests ?? pad.axes)[name.slice(1)] : pad.buttons[name.slice(1)].value]));
      const n = Math.max(1, Math.round(seconds * 60));
      let k = 1;
      for (; k <= n && !done(g, g.vehicle); k++) {
        if (pad && Object.keys(to).length) window.setPad(index, Object.fromEntries(Object.entries(to).map(([name, v]) => [name, from[name] + (v - from[name]) * (k / n)])));
        g.frame(1 / 60);
        if (k % 30 === 0) await new Promise((r) => setTimeout(r, 0));
      }
      return k / 60;
    };
    /** Hands let go of a steering wheel of 900 degrees: its spring brings it back from where it is, and it swings past the middle. Tells how far, degrees. */
    window.letGo = (index, { pull, drag, within = 5 }) => {
      let [angle, speed, past] = [window.fakePads[index].axes[0] * 450, 0, 0];
      const from = Math.sign(angle);
      for (let k = 0; k < 180; k++) {
        for (let i = 0; i < 20; i++) {
          const push = -pull * Math.max(-1, Math.min(1, angle / within));
          speed = Math.abs(speed) < drag / 1200 && Math.abs(push) <= drag ? 0 : speed + (push - Math.sign(speed || push) * drag) / 1200;
          angle += speed / 1200;
          past = Math.max(past, -from * angle);
        }
        window.setPad(index, { a0: angle / 450 });
        g.frame(1 / 60);
      }
      return past;
    };
  });
  const look = () => page.evaluate(() => {
    const g = window.pch;
    const v = g.vehicle;
    const { drive } = g.input;
    return {
      speed: v.speed, gear: v.dash.selector, number: v.dash.gear, ...g.where(), steer: v.steering.angle, hands: v.steering.hands, drive: { ...drive }, using: g.input.using, auto: g.autodrive, menu: g.ui.menu,
      state: g.state, view: g.cameras.mode, far: g.camera.position.distanceTo(v.object.position), focus: document.activeElement?.closest('label')?.textContent ?? document.activeElement?.textContent ?? '', wheels: v.wheelsDown, brakes: v.dash.truck?.engineBrake, trailer: v.dash.truck?.trailer, yaw: v.object.rotation.y, stabilityOff: v.dash.lamps.stabilityOff,
      said: [...document.querySelectorAll('.toast.shown')].map((t) => t.textContent).at(-1) ?? '', shaken: window.fakePads.map((p) => p?.shaken.filter((q) => q).length ?? 0),
    };
  });
  const act = async (index, to, seconds = 0.15, until = 'false') => ({ took: await page.evaluate((a) => window.run(...a), [seconds, index, to, until]), ...(await look()) });
  const run = (seconds, until) => act(0, {}, seconds, until);
  /** Presses a button and lets it go. */
  const tap = async (index, button) => { await act(index, { [button]: 1 }, 0.05); return act(index, { [button]: 0 }, 0.08); };
  const arrive = async (s, way = 1) => {
    await page.evaluate(async ({ s, way }) => {
      const g = window.pch;
      g.goTo(s, way);
      g.ui.playing();
      for (const t = performance.now(); g.state !== 'driving' || g.ui.blocking; await new Promise((r) => setTimeout(r, 4))) {
        g.frame(0.05);
        if (performance.now() - t > 180000) throw new Error('The land has not arrived after three minutes');
      }
    }, { s, way });
    return run(0.3);
  };
  /** Pulls the plug, and leaves the menu if that has opened it. */
  const pull = async (index) => {
    await unplug(page, index);
    await run(0.1);
    await page.evaluate(() => window.pch.ui.menu && window.pch.resume());
  };
  const picture = async (name) => {
    if (!pictures) return;
    await page.evaluate(() => { window.blind(false); window.pch.frame(0.1); window.pch.frame(0.1); });
    await page.screenshot({ path: `${pictures}/${name}.png` });
    await page.evaluate(() => window.blind(true));
  };
  const end = async () => {
    const real = [...new Set(problems)].filter((p) => !/GPU stall due to ReadPixels|GL Driver Message/.test(p));
    expect(real.length === 0, `${vehicle}: no errors or warnings in the console${real.length ? `:\n  ${real.slice(0, 8).join('\n  ')}` : ''}`);
    await browser.close();
  };
  return { page, act, run, tap, look, arrive, pull, picture, end };
}

// ---------------------------------------------------------------- the car with a gamepad
{
  const { page, act, run, tap, look, arrive, pull, picture, end } = await begin('car');
  await arrive(4980); // a long straight
  expect(await page.evaluate(() => window.pch.input.devices.allowed), 'the game may see gamepads');
  await plug(page, 0, XBOX);
  let v = await run(0.2);
  expect(/Gamepad connected/.test(v.said) && v.using === 'keys', `a gamepad is noticed: "${v.said}"`);
  v = await act(0, { b7: 0.6 }, 0.2);
  v = await run(4);
  expect(v.speed > 7 && v.gear === 'D' && v.drive.pedals === 'real' && Math.abs(v.drive.throttle - 0.61) < 0.03 && v.using === 'pad', `the right trigger drives off: ${v.speed.toFixed(1)} m/s with ${v.drive.throttle.toFixed(2)} of the pedal`);
  expect(v.shaken[0] === 0, 'nothing shakes on smooth asphalt');
  expect(await page.evaluate(() => window.locks.length === 1 && !window.locks[0].released), 'the screen is kept from going dark');

  // round the bends by thumb: it looks at the middle of the lane a little ahead and pushes the stick there
  await arrive(12900);
  const ride = await page.evaluate(async () => {
    const g = window.pch;
    const { steeringOf } = await import('/src/input/feel.ts');
    const { road } = g.section;
    const r = { metres: 0, worst: 0, most: 0, wheels: 4, sharpest: 0, shaken: window.fakePads[0].shaken.length };
    const s0 = g.where().s;
    for (let k = 0; k < 60 * 60 && r.metres < 700; k++) {
      const v = g.vehicle;
      const w = g.where();
      const p = v.object.position;
      const [x, z] = [g.origin.toMapX(p.x), g.origin.toMapZ(p.z)];
      const goal = road.offset(w.s + 0.8 * v.speed, 1.8);
      const u = v.bodies[0].rigid.linvel();
      const way = Math.atan2(u.x, -u.z);
      const off = Math.atan2(goal.x - x, -(goal.z - z)) - way;
      const curvature = (2 * Math.sin(off)) / Math.hypot(goal.x - x, goal.z - z);
      const wanted = (v.handling.steerFor(curvature, v.speed ** 2 * curvature) * 0.62) / v.steering.full(v.speed);
      let [low, high] = [0, 1];
      for (let i = 0; i < 20; i++) { const m = (low + high) / 2; if (steeringOf(m, 0.1, 1) < Math.abs(wanted)) low = m; else high = m; }
      const place = Math.abs(wanted) < 0.01 ? 0 : Math.sign(wanted) * low;
      const { axes } = window.fakePads[0];
      window.setPad(0, { a0: axes[0] + (place - axes[0]) * 0.25 + (Math.random() - 0.5) * 0.03, b7: v.speed < 17 ? 0.45 : 0.15 });
      g.frame(1 / 60);
      r.metres = w.s - s0;
      r.worst = Math.max(r.worst, Math.abs(w.d - 1.8));
      r.most = Math.max(r.most, Math.abs(axes[0]));
      r.wheels = Math.min(r.wheels, v.wheelsDown);
      r.sharpest = Math.max(r.sharpest, Math.abs(road.at(w.s).curvature));
      if (k % 30 === 0) await new Promise((ok) => setTimeout(ok, 0));
    }
    return { ...r, shaken: window.fakePads[0].shaken.length - r.shaken, mph: g.vehicle.speed * 2.237, steering: g.input.drive.steering };
  });
  expect(ride.metres >= 700 && ride.worst < 0.6 && ride.wheels === 4 && ride.sharpest > 1 / 150, `the stick takes it round ${ride.metres.toFixed(0)} m of bends (tightest ${(1 / ride.sharpest).toFixed(0)} m) at ${ride.mph.toFixed(0)} mph, ${ride.worst.toFixed(2)} m off the middle of the lane at most`);
  expect(ride.steering === 'stick' && ride.shaken === 0, `with no more than ${ride.most.toFixed(2)} of the stick, and nothing shakes`);

  v = await act(0, { a0: 0, b7: 0, b6: 0.6 }, 0.2);
  v = await run(12, 'Math.abs(v.speed) < 0.05');
  expect(v.took < 8 && v.gear === 'D', `the left trigger stops it after ${v.took.toFixed(1)} s`);
  await act(0, { b6: 0 });
  v = await run(1);
  expect(Math.abs(v.speed) < 0.05, 'and it stays there');
  await act(0, { b6: 0.75 });
  v = await run(3);
  expect(v.speed < -1 && v.gear === 'R', `pressed once more it backs up: ${v.speed.toFixed(1)} m/s in ${v.gear}`);
  await act(0, { b6: 0, b7: 0.5 });
  v = await run(4);
  expect(v.speed > 1 && v.gear === 'D', `the right trigger brakes, and drives ahead: ${v.speed.toFixed(1)} m/s in ${v.gear}`);
  v = await tap(0, 'b2');
  expect(v.gear === 'M' || /lowest|slow|fast/i.test(v.said), `X on the move shifts down by hand: ${v.gear}${v.number}, "${v.said}"`);
  await act(0, { b7: 0, b6: 0.7 });
  await run(8, 'Math.abs(v.speed) < 0.02');
  await act(0, { b6: 0 });
  await run(0.5);
  v = await tap(0, 'b2');
  expect(v.gear === 'R' && /^Reverse/.test(v.said), `X while it stands selects reverse: "${v.said}"`);
  await picture('1-reverse');
  await act(0, { b7: 0.5 });
  v = await run(3);
  expect(v.speed < -1 && v.gear === 'R', `there the right trigger backs up: ${v.speed.toFixed(1)} m/s`);
  v = await tap(0, 'b1');
  expect(v.gear === 'R' && /^Stop first/.test(v.said), `B while it rolls: "${v.said}"`);
  await act(0, { b7: 0, b6: 0.7 });
  v = await run(3);
  expect(Math.abs(v.speed) < 0.05 && v.gear === 'R', 'and the left trigger only brakes');
  await act(0, { b6: 0 });
  v = await tap(0, 'b1');
  expect(v.gear === 'D' && /^Drive/.test(v.said), `B goes back: "${v.said}"`);
  await act(0, { b0: 1 }, 0.05);
  v = await run(0.3);
  await act(0, { b0: 0 }, 0.05);
  expect(v.gear === 'P' && v.drive.handbrake, `A is the parking brake: ${v.gear}`);

  // ---- auto-drive
  await arrive(13200);
  v = await tap(0, 'b12');
  expect(v.auto && /Auto-drive on/.test(v.said), `up on the direction pad: "${v.said}"`);
  await run(4);
  await act(0, { b7: 0.6 });
  for (const button of ['b1', 'b2', 'b5', 'b13']) await tap(0, button);
  v = await run(1);
  expect(v.auto && v.speed > 5, `other buttons, the throttle and a stick at rest do not end it (${v.speed.toFixed(1)} m/s)`);
  await page.evaluate(() => { window.pch.cameras.mode = 'chase'; });
  await act(0, { b7: 0 });
  v = await act(0, { a0: 0.45 }, 0.15);
  expect(!v.auto && v.drive.steering === 'stick', 'the stick takes over');
  await act(0, { a0: 0 }, 0.1);

  // ---- loose ground
  await arrive(4980); // gravel beside the road, and no guardrail
  await act(0, { b7: 0.7 });
  const fast = await run(4);
  await act(0, { b7: 0 });
  v = await tap(0, 'b3');
  expect(fast.speed > 8 && Math.abs(v.speed) < 1 && v.shaken[0] === fast.shaken[0], `Y puts it back on the road, and that is no crash: from ${fast.speed.toFixed(1)} to ${v.speed.toFixed(1)} m/s, nothing shakes`);
  await act(0, { b7: 0.7 });
  await run(4);
  v = await look();
  const before = v.shaken[0];
  await act(0, { a0: 0.55 }, 0.15);
  v = await run(6, "v.tyres.filter((t) => t.touching && t.surface !== 'asphalt' && t.surface !== 'concrete').length > 1 && v.speed > 4");
  await act(0, { a0: 0 }, 0.1);
  v = await run(0.6);
  const felt = await page.evaluate((from) => window.fakePads[0].shaken.filter((q) => q).slice(from), before);
  const most = Math.max(...felt.map((q) => q.strongMagnitude));
  expect(felt.length > 3 && felt.every((q) => q.type === 'dual-rumble' && q.duration <= 250 && q.strongMagnitude <= 0.6) && most > 0.25, `beside the road it shakes: told ${felt.length} times, at most ${most.toFixed(2)}`);
  await tap(0, 'b9');
  v = await run(0.3);
  const after = await page.evaluate(() => window.fakePads[0].shaken.at(-1));
  expect(v.menu && after === null, 'the small button on the right opens the menu, and it is quiet at once');
  v = await run(0.5);
  expect((await look()).shaken[0] === v.shaken[0] && await page.evaluate(() => window.locks.at(-1).released), 'and stays quiet, and the screen may go dark');

  // ---- what is pressed in the menu, and the plug
  await page.evaluate(() => window.pch.resume());
  await arrive(14000);
  await act(0, { b7: 0.6 });
  await run(3);
  await unplug(page, 0);
  v = await run(0.1);
  expect(v.menu && /Gamepad: connection lost/.test(v.said), `pulled out while driving: the menu opens and says "${v.said}"`);
  await picture('2-unplugged');
  await page.evaluate(() => window.pch.resume());
  v = await run(0.5);
  expect(v.drive.throttle === 0 && v.drive.steer === 0 && v.speed > 1, `whoever drives on without it finds everything let go (${v.speed.toFixed(1)} m/s)`);
  await page.keyboard.press('Escape');
  await run(0.1);
  await plug(page, 0, XBOX);
  await run(0.2);
  await act(0, { b0: 1 }, 0.05); // A presses the button in the menu
  await page.evaluate(() => window.pch.ui.menu && window.pch.resume());
  v = await run(0.5);
  expect(!v.menu && !v.drive.handbrake && v.gear !== 'P', 'the A that closed the menu does not pull the parking brake');
  await act(0, { b0: 0 }, 0.05);
  await act(0, { b7: 0.6 });
  v = await run(3);
  expect(v.speed > 5, `plugged in again it drives at once: ${v.speed.toFixed(1)} m/s`);

  // ---- the press that wakes a gamepad up does nothing else
  await pull(0);
  await arrive(4980);
  await page.keyboard.down('KeyW');
  await run(4);
  for (const [button, name] of [['b3', 'Y'], ['b12', 'up on the direction pad'], ['b1', 'B'], ['b0', 'A']]) {
    const before = await look();
    await plug(page, 0, XBOX);
    await move(page, 0, { [button]: 1 }); // the browser shows a gamepad only when something on it is pressed
    v = await run(0.3);
    const still = v.speed > before.speed - 1 && v.gear === 'D' && !v.auto && !v.drive.handbrake && v.state === 'driving';
    expect(/Gamepad connected/.test(v.said) && still, `${name} on a gamepad that was asleep only wakes it up, at ${(v.speed * 2.237).toFixed(0)} mph in ${v.gear}`);
    await act(0, { [button]: 0 }, 0.05);
    await page.keyboard.up('KeyW');
    await page.keyboard.down('KeyW'); // the keys are in hand again, or pulling the plug would open the menu
    await run(0.1);
    if (button !== 'b0') await pull(0);
  }
  await page.keyboard.up('KeyW');
  v = await act(0, { b7: 0.5 }, 0.2);
  expect(v.drive.pedals === 'real' && Math.abs(v.drive.throttle - 0.5) < 0.03, 'and then it drives');

  // ---- another window, another tab
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  v = await run(0.1);
  expect(v.menu, 'behind another window the menu opens');
  await page.evaluate(() => { window.dispatchEvent(new Event('focus')); window.pch.resume(); });
  await act(0, { b7: 0 }, 0.1);
  for (const [name, auto] of [['with keys as well', false], ['but auto-drive goes on', true]]) {
    await page.keyboard.down('KeyW');
    await run(0.5);
    await page.keyboard.up('KeyW');
    if (auto) await page.keyboard.press('KeyP');
    await page.evaluate(() => { for (const what of ['blur', 'focus']) window.dispatchEvent(new Event(what)); }); // the browser draws nothing for another tab
    v = await run(0.05);
    expect(v.menu !== auto && v.auto === auto && (auto || /Resume/.test(v.focus)), `after a look at another tab the menu is open, ${name}${auto ? '' : `, with the keyboard on "${v.focus}"`}`);
    await page.evaluate(() => window.pch.ui.menu && window.pch.resume());
    await run(0.1);
  }
  await page.keyboard.press('KeyP');

  // ---- a gamepad of which a program makes a second one, in the menu
  await plug(page, 1, DUALSENSE);
  await page.keyboard.press('Escape');
  await run(0.1);
  const both = async (button) => { // the second one lags behind by a frame
    await move(page, 1, { [button]: 1 }); await run(0.017); await move(page, 0, { [button]: 1 }); await run(0.05);
    await move(page, 1, { [button]: 0 }); await run(0.017); await move(page, 0, { [button]: 0 });
    return (await run(0.05)).focus;
  };
  const steps = [];
  for (let k = 0; k < 4; k++) steps.push(await both('b13'));
  const places = await page.evaluate(() => window.pch.landmarks.map((l) => l.name));
  const at = steps.map((text) => places.findIndex((name) => text.startsWith(name))).filter((k) => k >= 0);
  expect(at.length > 1 && at.every((k, i) => !i || k === at[i - 1] + 1), `a gamepad that the browser shows twice goes from one place to the next: ${steps.map((text) => text.slice(0, 18)).join(', ')}`);
  await pull(1);

  // ---- closer and further away
  await arrive(4980);
  await page.keyboard.press('Digit4');
  v = await run(1.2);
  expect(/^Look around with right stick.* up.* goes closer, .* down.* farther away\.$/.test(v.said), `the view from all around names the stick and the direction pad: "${v.said}"`);
  const far = await run(0.5);
  const near = await act(0, { b12: 1 }, 0.5);
  await act(0, { b12: 0 }, 0.05);
  await act(0, { b13: 1 }, 1);
  v = await act(0, { b13: 0 }, 0.05);
  expect(far.view === 'orbit' && near.far < far.far - 0.5 && v.far > near.far + 1 && !v.auto && v.stabilityOff === far.stabilityOff, `all around the car, the direction pad goes from ${far.far.toFixed(1)} m to ${near.far.toFixed(1)} and ${v.far.toFixed(1)} m, and does nothing else`);
  await picture('6-around');
  await page.keyboard.press('Digit3');
  await run(0.1);
  v = await tap(0, 'b12');
  expect(v.auto, 'in any other view up is auto-drive');
  await page.keyboard.press('KeyP');

  // ---- keys and gamepad side by side
  await arrive(14000);
  await act(0, { b7: 0.6 });
  await run(2);
  await page.keyboard.down('KeyA');
  v = await run(0.3);
  expect(v.drive.steering === 'keys' && v.drive.steer === -1 && v.drive.throttle > 0.5 && v.drive.pedals === 'real', 'a steering key and the trigger work together');
  await page.keyboard.up('KeyA');
  v = await act(0, { a0: 0.3 }, 0.1);
  expect(v.drive.steering === 'stick' && v.drive.steer > 0, 'and the stick has it again when it is moved');
  await end();
}

// ---------------------------------------------------------------- the car with a steering wheel, numbered as on Linux and as on Windows
for (const [system, wheel, gas, brake] of [['', G29, 'a2', 'a3'], ['windows', G29_WINDOWS, 'a2', 'a5']]) {
  const name = `G29${system ? ' on Windows' : ''}`;
  const { page, act, run, tap, look, arrive, pull, picture, end } = await begin('car', system);
  await arrive(4980);
  await plug(page, 0, wheel);
  let v = await run(0.2);
  expect(/^Logitech G29 connected$/.test(v.said), `${name}: "${v.said}"`);
  v = await run(2);
  expect(v.speed < 0.05 && v.drive.throttle === 0, `${name}: pedals that have not said anything yet do not drive`);
  await act(0, { [gas]: 0 }, 0.3);
  v = await run(4);
  expect(v.speed > 5 && v.drive.pedals === 'real' && v.using === 'wheel', `${name}: the gas pedal half down drives off: ${v.speed.toFixed(1)} m/s`);
  await act(0, { a0: 60 / 450 }, 0.3);
  v = await run(0.3); // the car's own wheel needs a moment to catch up with one that has just been taken in hand
  const degrees = (-v.steer * 13.7 * 180) / Math.PI;
  expect(v.drive.steering === 'wheel' && Math.abs(degrees - 60) < 2, `${name}: turned by 60 degrees, the car's own wheel turns by ${degrees.toFixed(0)}`);
  const straight = await run(0.4);
  expect(straight.yaw < v.yaw - 0.02, `${name}: and the car goes to the right`);
  await act(0, { a0: 0 }, 0.3);
  if (system) { await end(); continue; }
  await picture('3-wheel');
  await arrive(4980);
  await run(3);
  await act(0, { [gas]: 1 }, 0.1);
  await act(0, { [brake]: -0.2 }, 0.3);
  v = await run(10, 'Math.abs(v.speed) < 0.03');
  expect(v.took < 9, `the brake pedal stops it after ${v.took.toFixed(1)} s`);
  await act(0, { [brake]: 1 }, 0.2);
  await run(0.5);
  await act(0, { [brake]: -0.8 }, 0.3);
  v = await run(2);
  expect(Math.abs(v.speed) < 0.03 && v.gear === 'D', `pressed once more it only brakes: ${v.gear}, ${v.speed.toFixed(2)} m/s`);
  await act(0, { [brake]: 1 }, 0.2);
  v = await tap(0, 'b5');
  expect(v.gear === 'R' && /^Reverse/.test(v.said), `the left paddle selects reverse: "${v.said}"`);
  await act(0, { [gas]: 0.2, a0: 0.5 }, 0.3);
  v = await run(3);
  expect(v.speed < -0.8, `and the gas pedal backs up: ${v.speed.toFixed(1)} m/s`);
  const lock = await act(0, { a0: 1 }, 0.6);
  expect(Math.abs(-lock.steer / 0.62 - 1) < 0.01, 'at the end of the real wheel the front wheels are all the way over');
  await act(0, { [gas]: 1, [brake]: -0.5, a0: 0 }, 0.4);
  await run(3);
  await act(0, { [brake]: 1 }, 0.2);
  v = await tap(0, 'b4');
  expect(v.gear === 'D', `the right paddle goes back to ${v.gear}`);
  await arrive(4980);
  await act(0, { [gas]: -0.5 }, 0.3);
  await run(4);
  const gear = (await look()).number;
  v = await tap(0, 'b4');
  expect(v.gear === 'M' && v.number === gear + 1, `on the move the right paddle shifts up: ${gear} to ${v.gear}${v.number}`);
  v = await tap(0, 'b5');
  v = await run(0.5);
  expect(v.gear === 'M' && v.number === gear, `and the left one down: ${v.gear}${v.number}`);

  // ---- auto-drive with a wheel that lies there turned
  await arrive(13200);
  await act(0, { a0: 0.2, [gas]: 1 }, 0.3);
  v = await tap(0, 'b6');
  expect(v.auto, `R2 switches auto-drive on: "${v.said}"`);
  v = await run(5);
  expect(v.auto && Math.abs(v.d - 1.8) < 0.4, `a wheel that lies turned by 90 degrees does not end it (${Math.abs(v.d - 1.8).toFixed(2)} m off)`);
  const past = await page.evaluate(() => window.letGo(0, { pull: 1500, drag: 780 }));
  v = await run(1);
  expect(v.auto && past > 20 && Math.abs(v.d - 1.8) < 0.4, `nor does its spring that brings it back, though it swings ${past.toFixed(0)} degrees past the middle`);
  v = await act(0, { a0: -0.06 }, 0.3);
  expect(!v.auto && v.drive.steering === 'wheel', 'turning it does');
  await act(0, { a0: 0 }, 0.2);

  // ---- keys and wheel
  await act(0, { a0: 0.1 }, 0.2);
  await page.keyboard.down('KeyA');
  v = await run(0.2);
  expect(v.drive.steering === 'keys' && v.drive.steer === -1, 'a steering key takes over from the wheel');
  await page.keyboard.up('KeyA');
  v = await run(1);
  expect(v.drive.steering === 'keys' && v.drive.steer === 0, 'the wheel that lies there turned leaves it alone');
  await page.keyboard.press('KeyC');
  v = await act(0, { a0: 0.05 }, 0.2);
  expect(v.drive.steering === 'wheel', 'and has it again once it is moved');
  await page.keyboard.press('KeyC');
  v = await run(0.1);
  expect(v.drive.steering === 'wheel' && v.using === 'wheel', 'the camera key does not take the steering away');

  // ---- plugged in with a foot on the brake, as in a real car
  await pull(0);
  await arrive(4980);
  await plug(page, 0, wheel);
  await act(0, { [brake]: -1, a0: 0.01 }, 0.02);
  await run(3);
  v = await act(0, { [brake]: -0.6 }, 0.2);
  const braked = v.drive.brake;
  await act(0, { [brake]: 1 }, 0.2);
  v = await run(3);
  expect(braked > 0.5 && v.drive.brake === 0 && v.speed < 0.05, `a foot on the brake when it is plugged in brakes (${braked.toFixed(2)}), and off it does not`);
  await act(0, { [gas]: 0 }, 0.2);
  v = await run(3);
  expect(v.speed > 4 && v.drive.brake === 0, `then the gas pedal drives off: ${v.speed.toFixed(1)} m/s`);

  // ---- one that nobody knows
  await pull(0);
  await plug(page, 1, UNKNOWN_WHEEL);
  v = await run(0.2);
  expect(/Set it up/.test(v.said), `an unknown one: "${v.said}"`);
  await picture('4-unknown');
  const hint = () => page.evaluate(() => { const line = document.querySelector('.hint'); return line.checkVisibility() ? line.textContent : ''; });
  await arrive(4980);
  await act(1, { a0: 0.004 });
  await run(5); // nobody has used anything else for a while
  const quiet = await hint();
  await act(1, { a1: 1 }, 0.3);
  v = await run(0.2);
  const says = await hint();
  expect(quiet === '' && v.speed < 0.05 && says === 'This wheel is not set up yet. Press any button on it for the menu, then choose Change controls.', `whoever gives gas with it reads why nothing happens: "${says}"`);
  await picture('7-not-set-up');
  for (const time of ['the first time', 'and whenever somebody comes back']) {
    await tap(1, 'b7');
    const opened = await look();
    await tap(1, 'b0');
    await tap(1, 'b0');
    const step = await page.evaluate(() => document.querySelector('.assistant .step-number').checkVisibility() && document.querySelector('.assistant .step-number').textContent);
    expect(opened.menu && opened.focus === 'Change controls' && step === 'Step 1 of 8', `any button opens the menu, and the next presses lead to the set-up, ${time}: "${opened.focus}", "${step}"`);
    for (let k = 0; k < 3; k++) await page.keyboard.press('Escape');
    await run(1.2);
    await act(1, { a1: -1 }, 0.3);
  }
  await pull(1);
  await plug(page, 1, UNKNOWN_PAD);
  await run(5);
  await tap(1, 'b4');
  expect(/^This gamepad is not set up yet\./.test(await hint()), `the same with a gamepad: "${await hint()}"`);
  await pull(1);
  await plug(page, 1, FLIGHT_STICK);
  await page.keyboard.down('KeyW');
  await run(3);
  await tap(1, 'b4');
  const driving = await hint();
  await page.keyboard.up('KeyW');
  v = await run(6);
  expect(driving === '' && (await hint()) === '' && !v.menu, 'but nobody is told about a flight stick that lies beside the keys, nor about its throttle at the end of its way');

  // ---- a gas pedal that lies on its stop long before its end
  await pull(1);
  await arrive(4980);
  await plug(page, 0, G920);
  v = await act(0, { a1: -0.45 }, 0.15);
  const at = [v.drive.throttle];
  for (let k = 0; k < 3; k++) {
    await run(0.4);
    await act(0, { a1: 1 }, 0.2);
    at.push((await act(0, { a1: -0.45 }, 0.15)).drive.throttle);
  }
  expect(at[0] < 0.8 && at.at(-1) === 1, `a gas pedal that stops short gives full throttle once it has been floored a few times: ${at.map((t) => t.toFixed(2)).join(', ')}`);
  await act(0, { a1: 1, a2: -0.4 }, 0.2);

  // ---- a small wheel that looks like a gamepad: turning it does not run through the menu
  await pull(0);
  await plug(page, 0, LIKE_A_GAMEPAD);
  await run(0.1);
  await page.evaluate(() => { const { devices } = window.pch.input; devices.declare(devices.list[0], 'wheel'); if (!window.pch.ui.menu) window.pch.pause(); });
  await run(0.1);
  await tap(0, 'b13');
  const focus = (await run(0.1)).focus;
  const seen = new Set();
  for (const a0 of [1, 0, -1, 0]) {
    await act(0, { a0 }, 0.3);
    seen.add((await run(1)).focus);
  }
  expect(focus && [...seen].join() === focus, `a wheel that looks like a gamepad does not walk through the menu while it is turned: ${[...seen].map((text) => text.slice(0, 20)).join(', ')}`);
  const names = await page.evaluate(() => ['shiftUp', 'throttle', 'map'].map((a) => { const { devices, controls } = window.pch.input; const { board } = devices.list[0]; return devices.partName(board, controls.of(board)[a][0]); }));
  expect(names.join() === 'RB,Throttle,View', `and has names on its buttons: ${names.join(', ')}`);
  await end();
}

// ---------------------------------------------------------------- the truck with a wheel
{
  const { page, act, run, tap, arrive, picture, end } = await begin('truck-full');
  await arrive(4980);
  await plug(page, 0, G29);
  await run(0.1);
  await act(0, { a2: -0.6 }, 0.4);
  let v = await run(8);
  expect(v.speed > 4, `the truck pulls away with the pedal: ${v.speed.toFixed(1)} m/s in ${v.gear}${v.number}`);
  await act(0, { a0: 0.1 }, 0.3);
  v = await run(0.4);
  const degrees = (-v.steer * 19.3 * 180) / Math.PI;
  expect(Math.abs(degrees - 45) < 3, `45 degrees of the real wheel are ${degrees.toFixed(0)} of the truck's`);
  await act(0, { a0: 0 }, 0.3);
  v = await tap(0, 'b1');
  expect(v.brakes === 1, `Square switches the engine brake on: "${v.said}"`);
  for (let k = 0; k < 3; k++) v = await tap(0, 'b1');
  expect(v.brakes === 0, 'and off again');
  await act(0, { a2: 1, a3: -0.4 }, 0.3);
  v = await run(12, 'Math.abs(v.speed) < 0.03');
  expect(v.took < 11, `the brake pedal stops it after ${v.took.toFixed(1)} s`);
  await act(0, { a3: 1 }, 0.3);
  v = await tap(0, 'b11');
  v = await run(0.3);
  expect(v.trailer === 'busy', `L3 lets the trailer go: "${v.said}"`);
  v = await tap(0, 'b5');
  expect(/legs/.test(v.said), `and the paddle has to wait for its legs: "${v.said}"`);
  await run(4);
  await act(0, { a2: -0.2 }, 0.3);
  await run(12, 'v.trailer.object.position.distanceTo(v.object.position) > 17');
  await act(0, { a2: 1, a3: -0.4 }, 0.3);
  await run(6, 'Math.abs(v.speed) < 0.03');
  await act(0, { a3: 1 }, 0.3);
  v = await tap(0, 'b5');
  expect(v.gear === 'R', `reverse by paddle: "${v.said}"`);
  await act(0, { a2: 0.35 }, 0.3);
  await run(1);
  await picture('5-truck');
  v = await run(40, "v.dash.truck.trailer !== 'off'");
  expect(v.trailer === 'busy', `the gas pedal backs it up to the trailer until the kingpin locks, after ${v.took.toFixed(0)} s`);
  await act(0, { a2: 1 }, 0.2);
  v = await run(5);
  expect(v.trailer === 'on' && v.gear === 'P', `the trailer is on again: ${v.gear}`);
  await act(0, { a2: -0.6 }, 0.3);
  v = await run(5);
  expect(v.speed > 1.5 && v.gear === 'D', `and it drives off with it: ${v.speed.toFixed(1)} m/s in ${v.gear}`);
  await end();
}

// ---------------------------------------------------------------- the game in a frame of another page, which has a text field of its own
{
  const { browser, page } = await open(server.url, {
    query: 'around', ui: true,
    before: async (page) => {
      await pads(page);
      const game = `${server.url}?manual&quality=low&vehicle=car`;
      await page.route(`${server.url}?around`, (route) => route.fulfill({ contentType: 'text/html', body: `<body data-state="loaded"><input id="note"><p>The page around the game</p><iframe src="${game}" width="900" height="560"></iframe>` }));
    },
  });
  const game = await (await page.waitForSelector('iframe')).contentFrame();
  await game.waitForFunction(() => document.body.dataset.state === 'loaded', null, { timeout: 120000 });
  await game.evaluate(async () => {
    const g = window.pch;
    g.renderer.render = () => {};
    g.goTo(4980, 1);
    g.ui.playing();
    for (const t = performance.now(); g.state !== 'driving' || g.ui.blocking; await new Promise((r) => setTimeout(r, 4))) {
      g.frame(0.05);
      if (performance.now() - t > 180000) throw new Error('The land has not arrived after three minutes');
    }
  });
  const run = (seconds, button = null) => game.evaluate(async ({ seconds, button }) => {
    const g = window.pch;
    if (button) Object.assign(window.fakePads[0].buttons[button.k], { value: button.down, pressed: button.down > 0.5 });
    for (let k = 0; k < seconds * 60; k++) g.frame(1 / 60);
    return { menu: g.ui.menu, speed: g.vehicle.speed, focus: document.hasFocus() ? document.activeElement.textContent.trim() : null };
  }, { seconds, button });
  await page.mouse.click(400, 300);
  await page.keyboard.down('KeyW');
  let v = await run(2);
  const speed = v.speed;
  await page.click('#note');
  v = await run(0.1);
  await page.keyboard.up('KeyW');
  await page.keyboard.type('mild weather');
  const [note, now] = [await page.inputValue('#note'), await run(0.1)];
  expect(speed > 4 && v.menu && note === 'mild weather' && now.menu && now.focus === null, `a click into the page around the game opens the menu, and what is typed there arrives there: "${note}"`);
  await game.evaluate(({ id }) => { window.fakePads[0] = { id, index: 0, mapping: 'standard', connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) }; }, XBOX);
  await run(0.1);
  await run(0.1, { k: 0, down: 1 });
  v = await run(0.1, { k: 0, down: 0 });
  await run(0.1, { k: 0, down: 1 });
  const on = await run(0.1, { k: 0, down: 0 });
  expect(v.menu && v.focus === 'Resume' && !on.menu, 'a button on the gamepad comes back to the game, and the next press drives on');
  await browser.close();
}

server.stop();
console.log(failed ? `\n${failed} checks failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
