// Drives the real game in a real browser with auto-drive on: map packs stream in, the origin jumps, and
// the car must stay in its lane on solid ground all the way. Then tries the keys, the mouse, a change of
// picture quality on the move and the live frame loop. Also photographs every camera.
//   node tests/e2e/drive.mjs out-dir [landmark] [south|north] [kilometres]
import { mkdirSync } from 'node:fs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';

const [out, landmark = 'bixby', heading = 'south', km = '5'] = process.argv.slice(2);
if (!out) throw new Error('Usage: node tests/e2e/drive.mjs out-dir [landmark] [south|north] [kilometres]');
mkdirSync(out, { recursive: true });
const server = await serve();
const { browser, page, problems } = await open(server.url, {
  width: Number(process.env.W ?? 960), height: Number(process.env.H ?? 540), query: `manual&quality=${process.env.Q ?? 'low'}`,
});

/** Starts at a landmark and waits until the car is on solid ground. Returns the seconds it took. */
const start = (at, way) => page.evaluate(async ({ at, way }) => {
  const t0 = performance.now();
  window.pch.start(at, way === 'north' ? -1 : 1);
  await window.inPage.arrive();
  return (performance.now() - t0) / 1000;
}, { at, way });

/** Auto-drives for `metres`, measuring at every frame. Nothing is drawn, so this runs faster than real time. */
const drive = (metres) => page.evaluate(async (metres) => {
  const g = window.pch;
  const road = g.section.road;
  const lane = 1.8;
  const r = { seconds: 0, metres: 0, lateral: 0, lateralAt: 0, height: 0, heightAt: 0, jolt: 0, joltAt: 0, topMph: 0, wheels: 4, shifts: 0, packs: [], slowest: 0, slowestAt: 0, problem: null };
  const off = g.origin.events.on('shift', () => r.shifts++);
  const packs = new Set();
  let climb = null;
  let lastY = null;
  if (!g.autodrive) g.setAutodrive(true);
  const s0 = g.where().s;
  for (let k = 0; k < 40000 && r.metres < metres; k++) {
    const t = performance.now();
    g.simulate(1 / 60);
    const cost = performance.now() - t;
    r.seconds += 1 / 60;
    g.cameras.update(1 / 60, g.vehicle);
    if (k % 6 === 0) g.world.update(g.camera, 0.1);
    if (k % 30 === 0) await new Promise((ok) => setTimeout(ok, 0)); // let downloads and workers in
    const w = g.where();
    const v = g.vehicle;
    r.metres = Math.abs(w.s - s0);
    if (cost > r.slowest) { r.slowest = cost; r.slowestAt = w.s; }
    const lateral = Math.abs(w.d - lane * g.autopilot.direction);
    if (lateral > r.lateral) { r.lateral = lateral; r.lateralAt = w.s; }
    const height = Math.abs(v.object.position.y - v.bodies[0].restHeight - road.height(w.s, w.d));
    if (height > r.height) { r.height = height; r.heightAt = w.s; }
    const speed = lastY === null ? null : (v.object.position.y - lastY) * 60;
    if (climb !== null && speed !== null && Math.abs(speed - climb) * 60 / 9.81 > r.jolt) { r.jolt = Math.abs(speed - climb) * 60 / 9.81; r.joltAt = w.s; }
    climb = speed;
    lastY = v.object.position.y;
    r.topMph = Math.max(r.topMph, v.speed * 2.237);
    r.wheels = Math.min(r.wheels, v.wheelsDown);
    if (g.state !== 'driving') { r.problem = `state became ${g.state} at ${w.s.toFixed(0)}`; break; }
    if (!g.autodrive) { r.problem = `auto-drive switched off at ${w.s.toFixed(0)}`; break; }
    if (v.upset || r.lateral > 1.5) { r.problem = `lost control at ${w.s.toFixed(0)}`; break; }
    packs.add(g.section.stats.packs);
  }
  off();
  r.packs = [Math.min(...packs), Math.max(...packs)];
  return r;
}, metres);

/** Settles the view, waits for the scenery and takes a picture. */
const photo = async (name, prepare = () => {}) => {
  await page.evaluate(prepare);
  const info = await page.evaluate(async () => {
    const g = window.pch;
    for (let k = 0; k < 400; k++) {
      g.world.update(g.camera, 1 / 60);
      if (k > 12 && g.world.isReady(g.origin.toMapX(g.camera.position.x), g.origin.toMapZ(g.camera.position.z))) break;
      await new Promise((r) => setTimeout(r, 20));
    }
    g.frame(0.1); // long enough for the display to be refreshed as well
    return { view: g.cameras.mode, s: Math.round(g.where().s), mph: Math.round(g.vehicle.speed * 2.237), calls: g.renderer.gl.info.render.calls };
  });
  await page.screenshot({ path: `${out}/${name}.png` });
  console.log(`photo ${name}: ${JSON.stringify(info)}`);
};

console.log(`Solid ground after ${(await start(landmark, heading)).toFixed(1)} s`);
let toGo = Number(km) * 1000;
await photo('1-start-chase');
let part = 0;
while (toGo > 0) {
  const r = await drive(Math.min(toGo, 1000));
  toGo -= 1000;
  part++;
  console.log(`km ${part}: ${JSON.stringify(r, (_, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v))}`);
  check(`drove without trouble${r.problem ? `: ${r.problem}` : ''}`, !r.problem);
  check(`stayed within ${r.lateral.toFixed(2)} m of the middle of the lane`, r.lateral < 0.5);
  check(`height within ${r.height.toFixed(3)} m of the road`, r.height < 0.6);
  check(`worst vertical jolt ${r.jolt.toFixed(2)} g`, r.jolt < 0.5);
  check(`fewest wheels on the ground ${r.wheels}`, r.wheels === 4);
  if (part === 1) {
    await photo('2-chase', () => { window.pch.cameras.mode = 'chase'; window.pch.cameras.update(1 / 60, window.pch.vehicle); });
    await photo('3-hood', () => { window.pch.cameras.mode = 'hood'; window.pch.cameras.update(1 / 60, window.pch.vehicle); });
    await photo('4-fly', () => {
      const g = window.pch;
      g.cameras.mode = 'fly';
      g.input.driving = true;
      g.input.look.dy = 60; // tip down, then back away and climb
      g.cameras.update(1 / 60, g.vehicle);
      g.input.endFrame();
      const held = g.input.isHeld;
      g.input.isHeld = (a) => a === 'flyUp' || a === 'brake';
      for (let k = 0; k < 90; k++) g.cameras.update(1 / 60, g.vehicle);
      g.input.isHeld = held;
    });
    await page.evaluate(() => { window.pch.cameras.mode = 'chase'; });
  }
  if (r.problem) break;
}
/** Runs the game for a while without drawing, as if the frames had been shown. */
const play = (seconds) => page.evaluate((seconds) => {
  const g = window.pch;
  let wheels = 4;
  let low = 0;
  for (let k = 0; k < seconds * 60; k++) {
    g.input.driving = true; // frame() does this once the menus are closed
    g.simulate(1 / 60);
    g.cameras.update(1 / 60, g.vehicle);
    g.input.endFrame();
    const w = g.where();
    wheels = Math.min(wheels, g.vehicle.wheelsDown);
    if (w.onRoad) low = Math.min(low, g.vehicle.object.position.y - g.vehicle.bodies[0].restHeight - g.section.road.height(w.s, w.d));
  }
  const c = g.camera.position;
  const o = g.vehicle.object;
  return {
    speed: g.vehicle.speed, gear: g.vehicle.dash.selector, number: g.vehicle.dash.gear, off: g.vehicle.dash.lamps.stabilityOff, view: g.cameras.mode, autodrive: g.autodrive, s: g.where().s, d: g.where().d, wheels, low,
    yaw: Math.atan2(2 * (o.quaternion.w * o.quaternion.y + o.quaternion.x * o.quaternion.z), 1 - 2 * (o.quaternion.x ** 2 + o.quaternion.y ** 2)),
    camera: [g.origin.toMapX(c.x), c.y, g.origin.toMapZ(c.z)], toCar: c.distanceTo(o.position),
  };
}, seconds);
const hold = async (keys, seconds) => {
  for (const k of keys) await page.keyboard.down(k);
  const r = await play(seconds);
  for (const k of keys) await page.keyboard.up(k);
  return r;
};

await page.evaluate(() => { if (window.pch.autodrive) window.pch.setAutodrive(false); });
await start(landmark, 'south');
const rest = await play(1);
check(`stands still when nothing is pressed (${rest.speed.toFixed(3)} m/s)`, Math.abs(rest.speed) < 0.05);
const go = await hold(['KeyW'], 2.5);
check(`W drives forward: ${go.speed.toFixed(1)} m/s in ${go.gear}`, go.speed > 6 && go.gear === 'D');
const right = await hold(['KeyD'], 0.5);
check(`D steers right by ${((go.yaw - right.yaw) * 57.3).toFixed(1)} degrees`, right.yaw < go.yaw - 0.02);
const left = await hold(['ArrowLeft'], 1.6);
check(`left arrow steers left by ${((left.yaw - right.yaw) * 57.3).toFixed(1)} degrees`, left.yaw > right.yaw + 0.02);
const backInLane = async () => {
  await page.keyboard.press('KeyR');
  await page.waitForFunction(() => { window.pch.simulate(1 / 60); return window.pch.state === 'driving'; });
};
await backInLane();
await hold(['KeyW'], 3);
const stopped = await hold(['KeyS'], 4);
check(`S stops and holds the car: ${stopped.speed.toFixed(2)} m/s in ${stopped.gear}`, Math.abs(stopped.speed) < 0.05 && stopped.gear === 'D');
const held = await play(2);
check(`it stays there after letting go (${held.speed.toFixed(2)} m/s)`, Math.abs(held.speed) < 0.05);
const back = await hold(['KeyS'], 2.5);
check(`S once more backs up: ${back.speed.toFixed(1)} m/s in ${back.gear}`, back.speed < -1 && back.gear === 'R');
await hold(['Space'], 2);
const rolling = await hold(['KeyW'], 4);
await page.keyboard.press('KeyE');
const higher = await play(0.5);
check(`E shifts up by hand: ${rolling.gear}${rolling.number} to ${higher.gear}${higher.number}`, higher.gear === 'M' && higher.number === rolling.number + 1);
await page.keyboard.press('KeyQ');
const lower = await play(0.6);
check(`Q shifts down: ${lower.gear}${lower.number}`, lower.gear === 'M' && lower.number === higher.number - 1);
await page.keyboard.press('KeyT');
check('T after E or Q keeps it manual', (await play(0.2)).gear === 'M');
await page.keyboard.press('KeyT');
check('T gives the gears back to the automatic', (await play(0.2)).gear === 'D');
await page.keyboard.press('KeyX');
const loose = await play(0.1);
await page.keyboard.press('KeyX');
check('X switches stability control off and on', loose.off && !(await play(0.1)).off);
await hold(['KeyS'], 3);
const still = await hold(['Space'], 0.5);
check(`S and then Space parks the car (${still.gear})`, still.gear === 'P');
await page.keyboard.press('KeyC');
check("C changes to the driver's seat", (await play(0.1)).view === 'seat');
await page.keyboard.press('Digit3');
const chase = await play(0.5);
check(`3 goes back behind the car (${chase.toCar.toFixed(1)} m away)`, chase.view === 'chase' && chase.toCar < 12);
const box = { x: 400, y: 200 };
await page.mouse.move(box.x, box.y);
await page.mouse.down();
await page.mouse.move(box.x + 250, box.y + 10, { steps: 5 });
const dragged = await play(0.1);
await page.mouse.up();
const moved = Math.hypot(dragged.camera[0] - chase.camera[0], dragged.camera[2] - chase.camera[2]);
check(`dragging the mouse swings the camera round the car (${moved.toFixed(1)} m)`, moved > 3);
await page.keyboard.press('KeyF');
const from = await play(0.1);
const flown = await hold(['KeyW', 'KeyE', 'ShiftLeft'], 1);
check(`F flies the camera away (${(flown.camera[1] - from.camera[1]).toFixed(0)} m up) while the car stays parked`, flown.view === 'fly' && flown.camera[1] > from.camera[1] + 15 && Math.abs(flown.speed) < 0.1);
await page.keyboard.press('KeyF');
await play(0.1); // a player needs a moment too
await hold(['KeyS'], 2.5);
const reversing = await play(0.1);
await page.keyboard.press('KeyF');
const parked = await play(3);
check(`F while backing up at ${reversing.speed.toFixed(1)} m/s parks the car (${parked.speed.toFixed(2)} m/s)`, reversing.speed < -1 && Math.abs(parked.speed) < 0.1);
await page.keyboard.press('KeyF');
await backInLane();
const fast = await hold(['KeyW'], 5);
await page.keyboard.press('KeyF');
const alone = await play(3);
const at = await play(3);
check(`F at ${fast.speed.toFixed(1)} m/s lets the car stop by itself, ${Math.abs(at.d - 1.8).toFixed(1)} m from the middle of its lane (${alone.speed.toFixed(1)} m/s after 3 s, ${at.speed.toFixed(1)} after 6 s)`,
  alone.speed < fast.speed - 5 && Math.abs(at.speed) < 0.1 && Math.abs(at.yaw - fast.yaw) < 0.5 && Math.abs(at.d - 1.8) < Math.max(1, Math.abs(fast.d - 1.8)));
await page.keyboard.press('KeyF');
await backInLane();
await page.keyboard.press('KeyT'); // manual shifting, while still parked
await page.keyboard.press('KeyP');
await play(2.5);
await page.keyboard.press('KeyQ');
const auto = await play(2.5);
check(`R and P: back in the lane and driving itself at ${auto.speed.toFixed(1)} m/s`, auto.autodrive && auto.speed > 4 && Math.abs(auto.d - 1.8) < 0.4);
check(`auto-drive has the gears changed for it, whatever was chosen or pressed (${auto.gear}${auto.number})`, auto.gear === 'D' && auto.number > 1);
await page.evaluate(() => window.pch.setQuality('medium'));
const rebuilt = await play(2);
check(`changing quality on the move keeps the car on the road (lowest ${rebuilt.low.toFixed(3)} m)`, rebuilt.wheels === 4 && rebuilt.low > -0.05);
const taken = await hold(['KeyS'], 0.3);
check('braking takes over from auto-drive', !taken.autodrive);

// on a rainy night auto-drive goes slower than people do. It takes the wheel from somebody at 52 mph, twice
const takes = await page.evaluate(async () => {
  const g = window.pch;
  const { arrive, unpainted, wait } = window.inPage;
  const { road } = g.section;
  const S = 21000; // straight, and as fast as anywhere
  g.conditions.setTime(23);
  g.conditions.setWeather('rain', true);
  g.goTo(S, 1);
  await arrive();
  const take = () => unpainted(async () => {
    g.setAutodrive(false);
    const { x, y, z } = road.offset(S, 1.8);
    g.vehicle.place(x, y, z, road.at(S).heading, 52 / 2.23694);
    g.frame(1 / 60);
    g.setAutodrive(true);
    let pedal = 0;
    for (let k = 0; k < 15 * 60; k++) {
      g.frame(1 / 60);
      pedal = Math.max(pedal, g.commands.brake);
      if (k % 30 === 0) await wait();
    }
    return { pedal, mph: g.vehicle.speed * 2.23694, on: g.autodrive };
  });
  return [await take(), await take()];
});
check(`on a rainy night auto-drive slows down from 52 to ${takes.map(({ mph }) => mph.toFixed(0)).join(' and ')} mph, with at most ${takes.map(({ pedal }) => (100 * pedal).toFixed(0)).join(' and ')}% of the brake`,
  takes.every(({ pedal, mph, on }) => on && mph < 42 && pedal < 0.35), takes);

// the real frame loop, a few seconds of it
await page.goto(`${server.url}?quality=low`);
await page.waitForFunction(() => document.body.dataset.state === 'loaded');
const live = await page.evaluate(async ({ at }) => {
  const g = window.pch;
  g.start(at, 1);
  g.setAutodrive(true);
  const t0 = performance.now();
  let frames = 0;
  const tick = () => { frames++; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  while (performance.now() - t0 < 300000 && g.vehicle.speed < 3) await new Promise((r) => setTimeout(r, 200)); // a busy computer paints a frame in seconds
  return { speed: g.vehicle.speed, state: g.state, frames, d: g.where().d };
}, { at: landmark });
check(`live loop: ${live.speed.toFixed(1)} m/s after ${live.frames} frames`, live.state === 'driving' && live.speed >= 3 && Math.abs(live.d - 1.8) < 0.5);

checkConsole(problems);
await browser.close();
finish(server);
