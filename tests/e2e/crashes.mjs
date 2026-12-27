// Runs into traffic on purpose, in the real game: a light bump, rear-end, head-on, a wreck on the road with others behind it, being put back on the road, another vehicle, another picture quality, another amount
// of traffic, waiting behind somebody who stands still with and without auto-drive, waiting for a gap in a pullout, and a vehicle whose place is no number. Nobody may vanish in sight, fly, sink or land in the
// player, and the game goes on.
//   node tests/e2e/crashes.mjs [folder for pictures]
import { mkdirSync } from 'node:fs';
import { pads, plug, XBOX } from './fakePads.mjs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';

const pictures = process.argv[2];
if (pictures) mkdirSync(pictures, { recursive: true });
const server = await serve();
const { browser, page, problems } = await open(server.url, { query: 'manual&quality=low&time=13', width: 960, height: 540 });

await page.evaluate(() => {
  const g = window.pch;
  const MPH = 0.44704;
  const { inPage } = window;
  /** What the pedals and the steering wheel are told instead of by keys. */
  const hands = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  g.input.update = () => { Object.assign(g.input.drive, hands); };
  /** On the road or above it. */
  const over = ({ x, z }) => { const { s, d } = g.section.road.nearest(x, z); return Math.abs(d) < g.section.road.edge(s, d); };
  const placeOf = (v) => { const { s, d } = g.section.road.nearest(v.position.x, v.position.z); return { s, d }; };
  const t = window.t = {
    hands,
    blows: [],
    /** The strangest that has been seen of any vehicle since the last question: height over the ground, and that over the road, speed, and anything that is not a number. */
    odd: { low: 0, high: 0, fast: 0, broken: false, vanished: [] },
    /** Goes there with this much traffic around. */
    async go(s, way, level) {
      Object.assign(hands, { throttle: 0, brake: 0, steer: 0 });
      g.setTraffic(level);
      g.setOut(s, way);
      g.ui.playing();
      await inPage.arrive();
    },
    /** Drives on for so many seconds and watches everybody. `each` is called before every frame. */
    run: (seconds, each) => inPage.unpainted(async () => {
      const { crashes, traffic, origin, camera, world } = g;
      const clear = crashes.clear.bind(crashes);
      crashes.clear = () => { for (const b of crashes.blows) t.blows.push({ what: b.what, closing: b.closing / MPH, mine: b.deltaV / MPH, theirs: b.otherDeltaV / MPH }); clear(); };
      let before = new Map(traffic.vehicles.map((v) => [v, v.position.clone()]));
      for (let k = 0; k < seconds * 60; k++) {
        each?.();
        g.frame(1 / 60);
        const eye = { x: origin.toMapX(camera.position.x), z: origin.toMapZ(camera.position.z) };
        for (const [v, p] of before) if (!traffic.vehicles.includes(v) && v.presence > 0.5 && Math.hypot(p.x - eye.x, p.z - eye.z) < 240) t.odd.vanished.push(v.model);
        before = new Map(traffic.vehicles.map((v) => [v, v.position.clone()]));
        for (const { position: p, quaternion: q, speed } of traffic.vehicles) {
          const height = p.y - world.ctx.ground.height(p.x, p.z, p.y);
          t.odd.low = Math.min(t.odd.low, height);
          if (height > t.odd.high && over(p)) t.odd.high = height; // whoever falls down a cliff is high over the ground there
          t.odd.fast = Math.max(t.odd.fast, Math.abs(speed) / MPH);
          t.odd.broken ||= !Number.isFinite(p.x + p.y + p.z + q.w + speed);
        }
        if (k % 15 === 0) await new Promise((r) => setTimeout(r));
      }
      delete crashes.clear;
    }),
    /** How far the road turns around this place, radians: in a bend the player would miss the one whom he shall hit. */
    bends(s) {
      const [from, to] = [g.section.road.at(s - 60).heading, g.section.road.at(s + 60).heading];
      return Math.abs(Math.atan2(Math.sin(to - from), Math.cos(to - from)));
    },
    /** Puts the player that far behind somebody who drives the same way (or ahead of somebody who comes towards him), at a speed so many mph faster. Rather on a straight stretch than nearby. */
    async meet(way, metres, faster, across = 1.8) {
      const { s: me, direction } = g.where();
      const others = g.traffic.vehicles.filter((v) => !v.pulledBy && v.held === 'driver' && v.speed > 6 && v.way === way && v.kind.length < 6.5 && v.kind.track[0] > 0).map((v) => ({ v, ...placeOf(v) }))
        .filter(({ s }) => Math.abs(s - me) < 1200);
      const straight = others.filter((one) => t.bends(one.s) < 0.08);
      const { v, s } = (straight.length ? straight : others).sort((a, b) => Math.abs(a.s - me) - Math.abs(b.s - me))[0];
      const at = s - direction * metres;
      const heading = g.section.road.at(at).heading + (direction > 0 ? 0 : Math.PI);
      const back = (m) => g.section.road.offset(at - m * direction, across * direction);
      const p = back(0);
      const speed = (way === direction ? v.speed : 0) + faster * MPH;
      g.near.makeRoom(p.x, p.z, 12);
      g.origin.focus(p.x, p.z);
      for (let k = 0; k < 40; k++) { // the ground there becomes solid
        g.colliders.update(p.x, p.z);
        g.physics.step();
      }
      g.vehicle.place(p.x, p.y, p.z, heading, speed, back);
      g.vehicle.afterStep();
      g.vehicle.present(1, 0);
      g.cameras.snap();
      t.other = v;
      return v.model;
    },
    /** Steers for the one whom the player shall hit: the road bends in many places. */
    aim() {
      const { x, z } = g.vehicle.object.position;
      const { x: qx, y: qy, z: qz, w: qw } = g.vehicle.object.quaternion;
      const [fx, fz] = [2 * (qx * qz + qw * qy), 1 - 2 * (qx * qx + qy * qy)];
      const [dx, dz] = [t.other.position.x - g.origin.toMapX(x), t.other.position.z - g.origin.toMapZ(z)];
      const ahead = dx * fx + dz * fz;
      hands.steer = ahead > 0 && !t.blows.length ? Math.max(-1, Math.min(1, -2.5 * Math.atan2(dx * fz - dz * fx, ahead))) : 0;
    },
    seen() {
      const { other: v } = t;
      const answer = {
        me: { ...g.where(), mph: g.vehicle.speed / MPH }, other: v && { model: v.model, held: v.held, signal: v.signal, mph: v.speed / MPH, there: g.traffic.vehicles.includes(v), ...placeOf(v) },
        blows: t.blows.splice(0), odd: t.odd, count: g.traffic.vehicles.length, things: g.traffic.things.length,
      };
      t.odd = { low: 0, high: 0, fast: 0, broken: false, vanished: [] };
      return answer;
    },
    /** Writes down what auto-drive says and signals, as long as it stands and then until it is in its lane. */
    watch() {
      const { hints, waits, goes } = t.out;
      const note = (list, what) => { if (what && !list.includes(what)) list.push(what); };
      const { signal } = g.vehicle.outside;
      if (Math.abs(g.vehicle.speed) < 0.3 && !goes.length) {
        t.out.seconds += 1 / 60;
        note(hints, g.hint);
        note(waits, t.out.seconds > 0.1 && signal);
      } else if (Math.abs(g.where().d + 1.8) > 1) note(goes, signal);
    },
    ids: () => g.traffic.vehicles.map((v) => v.id),
    /** How far the nearest one is from the middle of the player's vehicle, metres. */
    nearest() {
      const { x, z } = g.vehicle.object.position;
      return Math.min(Infinity, ...g.traffic.vehicles.map(({ position: p }) => Math.hypot(p.x - g.origin.toMapX(x), p.z - g.origin.toMapZ(z))));
    },
  };
});

/** Runs a piece of the test in the page. There `t` are the helpers above, and `g` is the game. */
const inGame = (code, ...args) => page.evaluate(([body, args]) => new Function('g', 't', 'args', `return (async () => { ${body} })()`)(window.pch, window.t, args), [code, args]);
const picture = async (name, view = 'chase') => {
  if (!pictures) return;
  await inGame('g.cameras.mode = args[0]; g.frame(0); g.frame(0);', view);
  await page.screenshot({ path: `${pictures}/${name}.png` });
};
/** Nobody has been thrown high into the air, or through the ground, or off the map. The point on the road under a vehicle is as high as its roof when it lies on that. */
const sound = ({ odd: { low, high, fast, broken, vanished } }) => !broken && low > -0.6 && high < 4 && fast < 110 && vanished.length === 0;

// ---------------------------------------------------------------- how much traffic there is
await inGame('await t.go(3600, 1, "none"); await t.run(2);');
const nobody = await inGame('return t.seen();');
await inGame('g.setTraffic("busy"); await t.run(0.1);');
const busy = await inGame('const seen = t.seen(); return { ...seen, nearest: t.nearest() };');
check('nobody is on the road with "None", and "Busy" fills it at once, but not right beside the player', nobody.count === 0 && busy.count > 12 && busy.nearest > 30, { nobody: nobody.count, busy: busy.count, nearest: busy.nearest });

// ---------------------------------------------------------------- a light bump
await inGame('await t.go(3900, 1, "busy"); await t.run(4); await t.meet(1, 14, 9); await t.run(6, () => { t.aim(); t.hands.brake = t.blows.length ? 0.4 : 0; });');
let seen = await inGame('return t.seen();');
check('somebody who is bumped at walking pace has his vehicle under control again at once, and drives on with the hazard lights on', seen.blows[0]?.what === 'traffic' && seen.other.held === 'driver' && seen.other.signal === 'both' && seen.other.mph > 15 && sound(seen), seen);
await picture('bump');

// ---------------------------------------------------------------- into the back of somebody, always the same one in the same place: there the wreck stays in its lane, and the player comes to rest beside the road
await inGame('await t.go(10870, 1, "none"); g.traffic.place("sedan2", 10950, 1); await t.run(0.1);');
await pads(page);
await plug(page, 0, XBOX);
await inGame('await t.meet(1, 22, 30); g.cameras.mode = "seat"; g.frame(0); g.input.poll(0); g.input.use("pad"); window.fakePads[0].shaken.length = 0;');
// the frame above has put the camera into the seat. Without it the first turn would be the one from where the camera was before
const shaken = await inGame(`
  let [most, before] = [0, null];
  await t.run(1.6, () => {
    t.aim();
    const turned = g.vehicle.object.quaternion.clone().invert().multiply(g.camera.quaternion); // how the driver holds his head
    if (before) most = Math.max(most, before.angleTo(turned) * 57.3);
    before = turned;
  });
  return most;`);
seen = await inGame('return t.seen();');
const [first] = seen.blows;
check('running into the back of somebody at 30 mph more is one hard blow for both', first?.what === 'traffic' && first.closing > 22 && first.closing < 36 && first.mine > 8 && first.theirs > 8 && first.mine + first.theirs > first.closing * 0.95, seen);
check('the view from the driver\'s seat is shaken', shaken > 0.5 && shaken < 6, shaken);
const motor = await inGame('return Math.max(0, ...window.fakePads[0].shaken.filter(Boolean).map((how) => how.strongMagnitude));');
check('and so is the gamepad', motor > 0.4, motor);
await picture('rear-end');
await inGame('t.hands.brake = 0.8; await t.run(9);');
seen = await inGame('return t.seen();');
check('the one who was hit comes to rest and switches on the hazard lights', seen.other.there && seen.other.held === 'physics' && seen.other.signal === 'both' && (Math.abs(seen.other.mph) < 0.5 || Math.abs(seen.other.d) > 15), seen.other); // beside the road it may still roll down the slope
check('nobody flies, sinks or vanishes meanwhile', sound(seen), seen.odd);
await picture('wreck');

// ---------------------------------------------------------------- others behind the wreck
const wrecks = () => inGame('return g.traffic.vehicles.filter((v) => v.held === "physics").map((v) => v.model);');
const lie = await wrecks();
await inGame('g.setTraffic("busy");');
const queue = await inGame(`
  const lies = g.section.road.nearest(t.other.position.x, t.other.position.z).s;
  const [came, passed] = [new Set(), new Set()];
  let seconds = 0;
  for (; seconds < 120 && passed.size < 2; seconds += 5) await t.run(5, () => {
    for (const v of g.traffic.vehicles) {
      if (v.pulledBy || v.way !== 1 || v.held !== 'driver') continue;
      const { s } = g.section.road.nearest(v.position.x, v.position.z);
      if (s < lies - 5) came.add(v.id);
      else if (s > lies + 12 && came.has(v.id)) passed.add(v.id);
    }
  });
  return { lies: { s: lies, d: g.section.road.nearest(t.other.position.x, t.other.position.z).d }, came: came.size, passed: passed.size, seconds };`);
seen = await inGame('return t.seen();');
const lying = await wrecks();
check('others drive around it within two minutes, and nobody else runs into anything', Math.abs(queue.lies.d - 1.8) < 1 && queue.passed > 1 && sound(seen) && seen.blows.length === 0 && lying.length <= lie.length, { queue, seen, lie, lying });
await picture('queue');

// ---------------------------------------------------------------- back on the road
// whoever stands where the player is put goes with the wreck, and in a queue that is one or the other more. Nobody else does
const before = await inGame('const { x, z } = g.vehicle.object.position; return g.traffic.vehicles.filter(({ held, position: p }) => held === "driver" && Math.hypot(p.x - g.origin.toMapX(x), p.z - g.origin.toMapZ(z)) > 60).map((v) => v.id);');
await inGame('t.hands.brake = 0; g.reset(); await inPage.arrive(); await t.run(0.1);');
seen = await inGame('return { ...t.seen(), nearest: t.nearest(), ids: t.ids() };');
const stayed = seen.ids.filter((id) => before.includes(id)).length;
check('whoever is put back on the road stands there alone, the wreck is gone, and all others are still there', seen.nearest > 40 && (!seen.other.there || Math.abs(seen.other.d) > 40) && stayed > before.length * 0.85 && seen.blows.length === 0, { nearest: seen.nearest, other: seen.other, stayed, of: before.length });
await inGame('t.hands.throttle = 0.4; await t.run(4); t.hands.throttle = 0;');
seen = await inGame('return t.seen();');
check('and drives on', seen.me.mph > 10 && sound(seen), seen);

// ---------------------------------------------------------------- head-on
await inGame('await t.go(3900, 1, "busy"); await t.run(4); await t.meet(-1, 45, 45, -1.8); await t.run(5, () => { t.hands.brake = t.blows.length ? 1 : 0; });');
seen = await inGame('return t.seen();');
check('somebody who comes towards the player in his lane brakes, and if that is not enough both stand', sound(seen) && Math.abs(seen.me.mph) < 12 && (seen.blows.length === 0 || seen.blows[0].what === 'traffic'), seen);
await picture('head-on');

// ---------------------------------------------------------------- another picture quality and another vehicle
await inGame('await t.go(5000, 1, "normal"); await t.run(3);');
// somebody who comes towards the player may have come 30 m closer since he was put down
const kept = await inGame('const ids = t.ids(); g.setQuality("medium"); await inPage.arrive(); const medium = t.ids(); await g.setVehicle("truck-full"); await inPage.arrive(); await t.run(1); return { ids, medium, truck: t.ids(), nearest: t.nearest(), seen: t.seen() };');
const stay = (now) => kept.ids.filter((id) => now.includes(id)).length / kept.ids.length;
check('another picture quality or another vehicle changes nothing about the others', stay(kept.medium) > 0.6 && stay(kept.truck) > 0.4 && kept.seen.blows.length === 0 && kept.nearest > 12, { ...kept, seen: kept.seen.blows });

// ---------------------------------------------------------------- the truck into a car, always the same one in the same place, where the road is straight and the land as level as it gets
await inGame('await t.go(21400, 1, "none"); g.traffic.place("sedan2", 21480, 1); await t.run(0.1); await t.meet(1, 30, 35); await t.run(3); t.hands.brake = 0.7; await t.run(9);');
seen = await inGame('return t.seen();');
check('80,000 pounds throw a car forward and hardly feel it', seen.blows[0]?.what === 'traffic' && seen.blows[0].theirs > seen.blows[0].mine * 5 && sound(seen), seen);
await picture('truck');

// ---------------------------------------------------------------- behind somebody who stands for good, with auto-drive and without
await inGame('g.setQuality("low"); await g.setVehicle("car"); await t.go(3700, 1, "none");');
const wait = await inGame(`
  g.setTraffic("busy"); await t.run(0.1);
  // the next one in the lane, and nobody who stands in a pullout or is about to turn off
  const lane = g.traffic.vehicles.filter((one) => one.way === 1 && !one.pulledBy && one.signal === 'off').map((one) => ({ one, ...g.section.road.nearest(one.position.x, one.position.z) }));
  const v = lane.filter(({ s, d }) => s > g.where().s && Math.abs(d - 1.8) < 1).sort((a, b) => a.s - b.s)[0].one;
  t.other = v;
  Object.defineProperty(v, 'speed', { get: () => 0, set() {} }); // its engine has died
  g.setAutodrive(true);
  let hint = null;
  for (let k = 0; k < 30 && !hint; k++) await t.run(5, () => { hint = g.hint ?? hint; }); // the next one ahead may be a mile away
  return { hint, on: g.autodrive, seen: t.seen(), nearest: t.nearest() };`);
check('auto-drive stops behind somebody who stands for good, waits, and says that the road is blocked', wait.on && wait.hint?.startsWith('The road is blocked') && Math.abs(wait.seen.me.mph) < 0.5 && wait.seen.blows.length === 0 && wait.nearest < 14, wait);
await picture('blocked');
const byHand = await inGame(`
  const at = g.where().s;
  g.setAutodrive(false);
  t.hands.handbrake = true;
  await t.run(20);
  const early = g.hint;
  let hint = null;
  await t.run(20, () => { hint = g.hint ?? hint; });
  g.reset();
  await inPage.arrive();
  t.hands.handbrake = false;
  await t.run(1);
  return { early, hint, there: g.traffic.vehicles.includes(t.other), after: g.hint, moved: Math.abs(g.where().s - at), blows: t.seen().blows.length };`);
check('without it the player hears after half a minute that the key for getting back on the road helps, and it does', !byHand.early?.startsWith('The road is blocked')
  && byHand.hint?.startsWith('The road is blocked. Drive around it, or press {reset}') && !byHand.there && !byHand.after?.startsWith('The road is blocked') && byHand.moved < 3 && byHand.blows === 0, byHand);

// ---------------------------------------------------------------- out of a pullout with auto-drive, across the other lane
await inGame(`
  await t.go(14614, -1, "full");
  const { road } = g.section;
  const back = (m) => road.offset(14614 + m, 6);
  const p = back(0);
  g.vehicle.place(p.x, p.y, p.z, road.at(14614).heading + Math.PI, 0, back);
  g.near.jump();
  t.hands.handbrake = true;
  await t.run(8);
  const comes = ({ way, speed, s }) => way === 1 && speed > 10 && s > 14540 && s < 14600; // or there may be a gap at this very moment
  for (let k = 0; k < 600 && !g.traffic.vehicles.some(comes); k++) await t.run(0.1);
  t.hands.handbrake = false;
  g.ui.toasts.hide();
  t.seen();
  g.setAutodrive(true);
  t.out = { hints: [], waits: [], goes: [], seconds: 0 };
  await t.run(2, () => { t.watch(); });`);
await picture('waits-for-a-gap');
const left = await inGame(`
  for (let k = 0; k < 90 && !(Math.abs(g.where().d + 1.8) < 0.5); k++) await t.run(1, () => { t.watch(); });
  await t.run(3);
  return { ...t.out, signal: g.vehicle.outside.signal, on: g.autodrive, hint: g.hint, seen: t.seen() };`);
check(`auto-drive waits ${left.seconds.toFixed(0)} s in a pullout for a gap, says so, signals until it is in its lane, and touches nobody`, left.on && left.seen.blows.length === 0 && left.seen.me.mph > 10
  && Math.abs(left.seen.me.d + 1.8) < 0.6 && left.hints.length > 0 && left.hints.every((hint) => hint.startsWith('Waiting for a gap')) && `${left.waits}` === 'right' && `${left.goes}` === 'right' && left.signal === 'off' && !left.hint, left);

// ---------------------------------------------------------------- a place that is no number
const lost = await inGame(`
  await t.go(5000, 1, "light");
  await t.run(1);
  const { rigid } = g.vehicle.bodies[0];
  rigid.setTranslation({ x: NaN, y: NaN, z: NaN }, true);
  g.frame(1 / 60);
  await inPage.arrive();
  t.hands.throttle = 0.5;
  await t.run(3);
  t.hands.throttle = 0;
  const { x, y, z } = g.camera.position;
  return { state: g.state, where: g.where(), mph: g.vehicle.speed / 0.44704, camera: [x, y, z], origin: [g.origin.x, g.origin.z] };`);
check('a vehicle whose place is no number is put back on the road, and the drive goes on', lost.state === 'driving' && Math.abs(lost.where.s - 5000) < 60 && lost.where.onRoad && lost.mph > 5
  && [...lost.camera, ...lost.origin].every(Number.isFinite), lost);

checkConsole(problems);
await browser.close();
finish(server);
