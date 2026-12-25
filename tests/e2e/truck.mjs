// Plays the truck in a real browser with real keys: drives, brakes, uses the engine brake, leaves the trailer and picks it up
// again, changes vehicle and picture quality on the move, stands at both ends of the road, and rolls over. Takes pictures.
//   node tests/e2e/truck.mjs out-dir
import { mkdirSync } from 'node:fs';
import { open, serve } from './harness.mjs';

const [out] = process.argv.slice(2);
if (!out) throw new Error('Usage: node tests/e2e/truck.mjs out-dir');
mkdirSync(out, { recursive: true });
const server = await serve();
const { browser, page, problems } = await open(server.url, {
  width: Number(process.env.W ?? 960), height: Number(process.env.H ?? 540), query: `manual&quality=${process.env.Q ?? 'low'}&vehicle=truck-full`,
});
const failures = [];
const expect = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) failures.push(text); };

/** Waits until the vehicle stands on solid ground, after `go` has sent it somewhere. */
const arrive = (go, ...args) => page.evaluate(async ({ go, args }) => {
  const g = window.pch;
  const t0 = performance.now();
  if (go) g[go](...args);
  g.ui.playing();
  do {
    g.simulate(1 / 60);
    g.cameras.update(1 / 60, g.vehicle);
    g.world.update(g.camera, 1 / 60);
    if (performance.now() - t0 > 180000) throw new Error('The land has not arrived after three minutes');
    await new Promise((r) => setTimeout(r, 5));
  } while (g.state !== 'driving');
  for (let k = 0; k < 60 && g.ui.blocking; k++) {
    g.frame(0.1);
    await new Promise((r) => setTimeout(r, 5));
  }
}, { go, args });

/** What the truck is doing. */
const look = () => page.evaluate(() => {
  const g = window.pch;
  const v = g.vehicle;
  const { dash } = v;
  const wheels = [...v.chassis.wheels, ...(v.trailer?.chassis.wheels ?? [])];
  let bodies = 0;
  g.physics.world.forEachRigidBody((b) => { if (b.isDynamic() && b.mass() > 500) bodies++; });
  const shown = (name) => g.scene.children.filter((o) => o.name === name).length;
  return {
    name: v.name, load: v.load ?? null, mph: v.speed * 2.23694, gear: dash.selector, number: dash.gear, ...g.where(), upset: v.upset, down: v.wheelsDown,
    pounds: wheels.reduce((sum, w) => sum + w.load, 0) / 4.448, truck: dash.truck ? { ...dash.truck, air: { ...dash.truck.air } } : null,
    fold: v.hitch ? (v.hitch.angle * 180) / Math.PI : 0, bodies, tractors: shown('tractor'), trailers: shown('trailer'), state: g.state,
    hint: document.querySelector('.hint').textContent, said: document.querySelector('.toast').textContent, // as the player reads them
    trailer: v.trailer ? { x: g.origin.toMapX(v.trailer.object.position.x), y: v.trailer.object.position.y, z: g.origin.toMapZ(v.trailer.object.position.z) } : null,
  };
});

/** Runs the game for a while without drawing. With `until`, a piece of code about `v`, the vehicle, it stops when that is true. */
const play = async (seconds, until = 'false') => {
  const took = await page.evaluate(({ seconds, until }) => {
    const g = window.pch;
    const done = new Function('g', 'v', `return ${until}`);
    let k = 0;
    for (; k < seconds * 60 && !done(g, g.vehicle); k++) {
      g.input.driving = true; // frame() does this once the menus are closed
      g.simulate(1 / 60);
      g.cameras.update(1 / 60, g.vehicle);
      g.input.endFrame();
    }
    g.report(1); // the hint and the gauges
    return k / 60;
  }, { seconds, until });
  return { took, ...(await look()) };
};
const hold = async (keys, seconds, until) => {
  for (const k of keys) await page.keyboard.down(k);
  const r = await play(seconds, until);
  for (const k of keys) await page.keyboard.up(k);
  return r;
};
const press = async (key, seconds = 0.1) => {
  await page.keyboard.press(key);
  return play(seconds);
};

const photo = async (name, prepare = () => {}, arg = undefined) => {
  await page.evaluate(prepare, arg);
  await page.evaluate(async () => {
    const g = window.pch;
    for (let k = 0; k < 400; k++) {
      g.world.update(g.camera, 1 / 60);
      if (k > 12 && g.world.isReady(g.origin.toMapX(g.camera.position.x), g.origin.toMapZ(g.camera.position.z))) break;
      await new Promise((r) => setTimeout(r, 20));
    }
    g.softShadow.update();
    g.world.update(g.camera, 1 / 60);
    g.renderer.render(g.scene, g.camera);
  });
  await page.screenshot({ path: `${out}/${name}.png` });
};
/** Looks at the truck from a point beside it: metres to the right of the tractor, above it and ahead of it, at a point that far ahead. */
const beside = ([right, up, ahead, at]) => {
  const g = window.pch;
  const o = g.vehicle.object;
  const [fx, fz] = [2 * (o.quaternion.x * o.quaternion.z + o.quaternion.w * o.quaternion.y), 1 - 2 * (o.quaternion.x ** 2 + o.quaternion.y ** 2)];
  const [x, z] = [g.origin.toMapX(o.position.x), g.origin.toMapZ(o.position.z)];
  const from = { x: x + fx * ahead - fz * right, y: o.position.y + up, z: z + fz * ahead + fx * right };
  g.look(from, { x: x + fx * at, y: o.position.y + 0.6, z: z + fz * at });
};

// ---- the truck stands on the road, whole
await arrive('start', 'bixby', 1);
let v = await play(3);
expect(v.load === 'full' && Math.abs(v.pounds / 80000 - 1) < 0.01, `the full truck weighs ${v.pounds.toFixed(0)} lb`);
expect(v.down === 10 && !v.upset && v.bodies === 2 && v.tractors === 1 && v.trailers === 1, `it stands on ${v.down} wheels; ${v.bodies} bodies, ${v.tractors} tractor and ${v.trailers} trailer in the picture`);
await photo('1-chase');
await photo('2-side', beside, [14, 2.2, -4, -5]);
await photo('3-front', beside, [6, 1.6, 12, 0]);
await photo('4-rear', beside, [-8, 2.6, -24, -8]);
await photo('5-hood', () => { window.pch.cameras.mode = 'hood'; window.pch.cameras.update(1 / 60, window.pch.vehicle); });
await page.evaluate(() => { window.pch.cameras.mode = 'chase'; });

// ---- keys
v = await hold(['KeyW'], 12);
expect(v.mph > 14 && v.gear === 'D' && v.number >= 4, `W for 12 s: ${v.mph.toFixed(0)} mph in ${v.gear}${v.number}`);
v = await hold(['KeyW'], 20, 'v.speed > 13');
v = await press('KeyG');
expect(v.truck.trailer === 'on' && /Stop/.test(v.said), `G on the move leaves the trailer alone: "${v.said}"`);
v = await press('KeyV');
expect(v.truck.engineBrake === 1 && /Engine brake/.test(v.said), `V switches the engine brake on: "${v.said}"`);
await press('KeyV');
await press('KeyV');
v = await play(4, 'v.dash.truck.retarding'); // it lets go for a moment while a gear is changed, and on loose ground
expect(v.truck.engineBrake === 3 && v.truck.retarding, `V twice more: highest step, and it holds back after ${v.took.toFixed(1)} s`);
v = await press('KeyV');
expect(v.truck.engineBrake === 0, 'V once more: off');
v = await hold(['KeyS'], 8, 'Math.abs(v.speed) < 0.05');
expect(Math.abs(v.mph) < 0.2 && v.truck.air.front < 124, `S stops it after ${v.took.toFixed(1)} s, ${v.truck.air.front.toFixed(0)} psi left`);
await play(1);

// ---- on the level, away from the traffic of the hills: leave the trailer, drive off, come back
await arrive('goTo', 4980, 1);
await play(2);
const before = await press('KeyG', 4);
expect(before.truck.trailer === 'off' && /Uncoupled/.test(before.said), `G lets the trailer go: "${before.said}"`);
await photo('6-uncoupling', beside, [9, 1.4, -6, -5]);
v = await hold(['KeyW'], 20, 'v.trailer.object.position.distanceTo(v.object.position) > 19');
expect(v.took < 19, `the tractor drives off alone, ${v.mph.toFixed(0)} mph`);
v = await hold(['KeyS'], 5, 'Math.abs(v.speed) < 0.05');
await play(0.5);
v = await look();
expect(Math.hypot(v.trailer.x - before.trailer.x, v.trailer.z - before.trailer.z) < 0.05, 'the trailer stays where it is');
await photo('7-apart', beside, [12, 3, -2, -7]);
v = await hold(['KeyS'], 1.5);
expect(/Kingpin \d+ (ft|in) back/.test(v.hint), `backing up, the display helps: "${v.hint}"`);
v = await hold(['KeyS'], 20, "v.dash.truck.trailer !== 'off'");
expect(v.truck.trailer === 'busy', `the kingpin locks after ${v.took.toFixed(0)} s: "${v.said}"`);
v = await play(4);
expect(v.truck.trailer === 'on' && /Coupled/.test(v.said), `coupled: "${v.said}"`);
v = await hold(['KeyW'], 10);
expect(v.mph > 10 && Math.abs(v.fold) < 4, `and it comes along at ${v.mph.toFixed(0)} mph`);

// ---- auto-drive over a winding stretch
await arrive('goTo', 14900, 1);
await press('KeyP');
const ride = await page.evaluate(async () => {
  const g = window.pch;
  const { road } = g.section;
  const r = { across: 0, lateral: 0, slowest: 0, wheels: 10, problem: null, seconds: 0 };
  const s0 = g.where().s;
  const at = g.vehicle.object.position.clone();
  for (let k = 0; k < 60 * 240 && g.where().s < s0 + 1200; k++) {
    const t = performance.now();
    g.simulate(1 / 60);
    r.slowest = Math.max(r.slowest, performance.now() - t);
    g.cameras.update(1 / 60, g.vehicle);
    if (k % 6 === 0) g.world.update(g.camera, 0.1);
    if (k % 30 === 0) await new Promise((ok) => setTimeout(ok, 0));
    r.seconds = k / 60;
    const v = g.vehicle;
    r.lateral = Math.max(r.lateral, Math.abs(g.where().d - 1.8));
    r.wheels = Math.min(r.wheels, v.wheelsDown);
    // 5 m ahead of the tail of the trailer
    at.set(0, 0, -5).applyQuaternion(v.trailer.object.quaternion).add(v.trailer.object.position);
    const d = road.nearest(g.origin.toMapX(at.x), g.origin.toMapZ(at.z)).d;
    r.across = Math.max(r.across, 1.3 - d);
    if (v.upset || !g.autodrive || g.state !== 'driving') { r.problem = `stopped at ${g.where().s.toFixed(0)}: ${v.upset ? 'rolled over' : g.state}`; break; }
  }
  return r;
});
expect(!ride.problem, `P drives it 1.2 km through the bends in ${ride.seconds.toFixed(0)} s${ride.problem ? `: ${ride.problem}` : ''}`);
expect(ride.across < 0.6 && ride.lateral < 1.2, `its trailer reaches over the centreline by ${ride.across.toFixed(2)} m at most`);
expect(ride.wheels === 10, `${ride.wheels} of its 10 wheels on the road all the time; slowest step ${ride.slowest.toFixed(1)} ms`);
await photo('8-bend');

// ---- V after auto-drive, and V while it drives
v = await press('KeyV');
expect(v.truck.engineBrake === 0 && /by itself/.test(v.said), `V while auto-drive is on: "${v.said}"`);
await press('KeyP');
await arrive('goTo', 17050, 1);
await hold(['KeyW'], 30, 'v.speed > 9');
for (const step of [1, 2, 3]) v = await press('KeyV', step === 3 ? 2.5 : 0.1);
expect(v.truck.engineBrake === 3 && v.truck.retarding, 'after auto-drive V works the engine brake as before');
v = await press('KeyV', 1.5);
expect(v.truck.engineBrake === 0 && !v.truck.retarding, 'and switches it off again');

// ---- nobody at the wheel: while the camera flies the truck stops in its lane
await arrive('goTo', 17350, 1);
await press('KeyP');
await play(60, 'v.speed > 11');
await press('KeyP');
const { mph: rolling } = await press('KeyF');
v = await play(25, 'Math.abs(v.speed) < 0.05');
expect(rolling > 20 && v.took < 20 && Math.abs(v.d - 1.8) < 1 && v.down === 10,
  `F at ${rolling.toFixed(0)} mph: it stands after ${v.took.toFixed(0)} s, ${Math.abs(v.d - 1.8).toFixed(1)} m from the middle of its lane`);
await press('KeyF');
await arrive('goTo', 17470, -1); // a climb of 7%
await play(0.5); // a player needs a moment too
const { mph: backwards } = await hold(['KeyS'], 4);
await press('KeyF');
v = await play(8);
expect(backwards < -2 && Math.abs(v.mph) < 0.1 && v.gear === 'P', `F while it backs down a hill of 7% at ${-backwards.toFixed(1)} mph: it is parked (${v.mph.toFixed(2)} mph, ${v.gear})`);
await press('KeyF');

// ---- another picture quality and other vehicles, on the move
await page.evaluate(() => window.pch.setQuality('medium'));
await arrive();
v = await play(1);
expect(v.load === 'full' && v.truck.trailer === 'on' && v.down === 10 && v.trailers === 1, 'a new picture quality leaves the truck as it was');
await page.evaluate(() => window.pch.setQuality('low'));
await arrive();
const s = v.s;
await page.evaluate(() => { for (const id of ['car', 'truck-empty', 'car', 'truck-empty']) void window.pch.setVehicle(id); return window.pch.setVehicle('truck-empty'); });
await arrive();
v = await play(3);
expect(v.load === 'empty' && Math.abs(v.pounds / 35000 - 1) < 0.01 && Math.abs(v.s - s) < 60, `changing vehicle four times in a row ends with the last one, in the same place: ${v.pounds.toFixed(0)} lb`);
expect(v.bodies === 2 && v.tractors === 1 && v.trailers === 1, `nothing is left of the others (${v.bodies} bodies, ${v.trailers} trailer)`);
await page.evaluate(() => window.pch.setVehicle('car'));
await arrive();
v = await play(1);
expect(v.truck === null && v.bodies === 1 && v.trailers === 0, `and the car comes alone: ${v.name}`);
await page.evaluate(() => window.pch.setVehicle('truck-full'));
await arrive();

// ---- the new truck does not have the lamps of the old one on
const lamps = () => page.evaluate(() => {
  const lit = new Set();
  for (const { object } of window.pch.vehicle.bodies) object.traverse((o) => { if (o.isMesh && /^(brakelight|reverselight)$/.test(o.material.name) && o.material.emissiveIntensity > 2) lit.add(o.material.name); });
  return [...lit].join();
});
await hold(['KeyW'], 4);
v = await page.evaluate(() => { window.pch.input.held.add('KeyS'); }).then(() => play(2));
const braking = await lamps();
await page.evaluate(() => { window.pch.input.held.delete('KeyS'); return window.pch.setVehicle('truck-empty'); });
await arrive();
await hold(['KeyW'], 3);
expect(braking === 'brakelight' && (await lamps()) === '', `brake lamps on while braking (${braking}), and off on the next truck`);
await page.evaluate(() => window.pch.setVehicle('truck-full'));
await arrive();

// ---- the ends of the road, once without the trailer, which comes along all the same
const long = await page.evaluate(() => window.pch.section.road.length);
for (const [at, way, alone] of [[0, 1], [0, -1], [long, 1], [long, -1], [0, 1, true], [long, -1, true]]) {
  if (alone) {
    await arrive('goTo', 4980, 1);
    await play(1);
    await press('KeyG', 4);
  }
  await arrive('goTo', at, way);
  v = await play(3);
  expect(!v.upset && v.down === 10 && v.truck.trailer === 'on', `stands at the ${at ? 'south' : 'north'} end facing ${way > 0 ? 'south' : 'north'}, s ${v.s.toFixed(0)}, on ${v.down} wheels`);
  if (!alone) continue;
  v = await hold(['KeyW'], 8);
  expect(v.mph > 8, `and drives off from there at ${v.mph.toFixed(0)} mph`);
}

// ---- driven too fast
await arrive('goTo', 15020, 1);
await page.evaluate(() => { // the bend before Little Sur at 50 mph: auto-drive steers, but nobody brakes
  const g = window.pch;
  const { road } = g.section;
  const p = road.offset(15020, 1.8);
  g.vehicle.place(p.x, p.y, p.z, road.at(15020).heading, 22.4, (back) => road.offset(15020 - back, 1.8));
  g.setAutodrive(true);
  const { drive } = g.autopilot;
  g.autopilot.drive = function careless(x, z, heading, speed, c) {
    drive.call(this, x, z, heading, speed, c);
    Object.assign(c, { brake: 0, retarder: 0, throttle: speed < 22.4 ? 0.6 : 0 });
  };
});
v = await play(12, 'v.upset');
expect(v.upset, `the full truck tips over in a bend at 50 mph (s ${v.s.toFixed(0)})`);
await press('KeyP');
v = await play(6);
expect(/Press R/.test(v.hint), `and the display says what to do: "${v.hint}"`);
await photo('9-over', beside, [12, 4, 6, -5]);
await page.keyboard.press('KeyR');
await arrive();
v = await play(2);
expect(!v.upset && v.down === 10 && v.truck.trailer === 'on', `R puts the whole rig back on its ${v.down} wheels`);

const real = problems.filter((p) => !/GPU stall due to ReadPixels|GL Driver Message/.test(p));
expect(real.length === 0, `no errors or warnings in the console${real.length ? `:\n  ${real.slice(0, 8).join('\n  ')}` : ''}`);
await browser.close();
server.stop();
console.log(failures.length ? `\n${failures.length} FAILED:\n${failures.join('\n')}` : '\nAll good');
process.exit(failures.length ? 1 : 0);
