// Drives into a speed limit sign, a big sign on two posts, a postmile and a marker post in the real game, checks what
// becomes of them and takes pictures before, during and after.
//   node tests/e2e/signs.mjs out-dir [mph] [car | truck-full | truck-empty]
import { mkdirSync } from 'node:fs';
import { open, serve } from './harness.mjs';

const [out, mph = '35', vehicle = 'car'] = process.argv.slice(2);
if (!out) throw new Error('Usage: node tests/e2e/signs.mjs out-dir [mph] [car | truck-full | truck-empty]');
const truck = vehicle !== 'car';
mkdirSync(out, { recursive: true });
const server = await serve();
const { browser, page, problems } = await open(server.url, {
  width: Number(process.env.W ?? 960), height: Number(process.env.H ?? 540), query: `manual&quality=${process.env.Q ?? 'low'}&vehicle=${vehicle}`,
});
const failures = [];
const expect = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) failures.push(text); };

await page.evaluate(async () => {
  Object.assign((await import('/src/world/plants/species.ts')).DRAWING, { budgetMs: 500, hurryMs: 500 });
  const g = window.pch;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  while (g.world.breakables.length < 200) { g.world.update(g.camera, 0.02); await wait(20); }
  const t = (window.trial = {});
  /** Runs one frame of 1/60 second, and only draws it when a picture is wanted. */
  t.frame = (draw = false) => {
    if (draw) delete g.renderer.render;
    else g.renderer.render = () => {};
    g.frame(1 / 60);
  };
  t.item = () => g.breakaway.items.get(t.thing);
  /** Puts the vehicle on the edge of the road, 14 m before a thing and heading for it. `plate` is the start of the upper plate's name. */
  t.start = async (plate, speed) => {
    const { road, features } = g.section;
    const railed = (at) => features.guardrails.some((q) => (q.side === 'l') === at.d < 0 && at.s > q.s0 - 25 && at.s < q.s1 + 25);
    const easy = (s) => [-15, 0, 15, 30].every((k) => Math.abs(road.at(s + k).curvature) < 1 / 350 && Math.abs(road.at(s + k).grade) < 0.05);
    t.thing = g.world.breakables.find((b) => {
      const at = (b.layout?.plates[0].plate.key ?? b.kind).startsWith(plate) && road.locate(b.x, b.z);
      return at && easy(at.s) && !railed(at);
    });
    const at = road.locate(t.thing.x, t.thing.z);
    const own = Math.sign(at.d);
    g.resume();
    g.goTo(at.s - own * 14, own);
    const t0 = performance.now();
    while ((g.state !== 'driving' || g.ui.blocking || !g.world.built) && performance.now() - t0 < 180000) { t.frame(); await wait(5); }
    const from = road.offset(at.s - own * 14, at.d - own * 2.2);
    g.vehicle.place(from.x, from.y, from.z, Math.atan2(t.thing.x - from.x, from.z - t.thing.z), speed);
    g.cameras.snap();
    return Math.round(at.s);
  };
});

/** Goes on for some seconds, or until something happens, and photographs the last frame. */
const go = async (name, seconds, until = 'false') => {
  const r = await page.evaluate(({ seconds, until }) => {
    const { trial: t, pch: g } = window;
    const done = new Function('t', 'g', `return ${until}`);
    let k = 0;
    while (k++ < seconds * 60 - 1 && !done(t, g)) t.frame();
    t.frame(true);
    const { piece, lean } = t.item() ?? {};
    return {
      seconds: k / 60, speed: g.vehicle.speed, wheels: g.vehicle.wheelsDown, loose: !!piece, resting: !!piece?.resting, lean: lean?.angle ?? 0,
      above: piece ? piece.at.y - g.world.ctx.ground.height(piece.at.x, piece.at.z, piece.at.y + 0.5) : 0,
    };
  }, { seconds, until });
  await page.screenshot({ path: `${out}/${name}.png` });
  return r;
};

const speed = Number(mph) * 0.44704;
const start = (plate) => page.evaluate(({ plate, speed }) => window.trial.start(plate, speed), { plate, speed });
/** Watches the thing from the road: so many metres further along the lane, towards the middle, and up. */
const watch = (along, across, up, at = 0.7) => page.evaluate(([along, across, up, at]) => {
  const { trial: { thing }, pch: g } = window;
  const p = g.section.road.locate(thing.x, thing.z);
  const c = g.section.road.offset(p.s + Math.sign(p.d) * along, p.d - Math.sign(p.d) * across);
  g.look({ x: c.x, y: c.y + up, z: c.z }, { x: thing.x, y: thing.y + at, z: thing.z });
}, [along, across, up, at]);
for (const [name, plate] of [['speed-limit', 'R2-1'], ['two-posts', 'distance'], ['postmile', 'pm-']]) {
  const s = await start(plate);
  if (truck) await watch(11, 7, 2.6, 1.6); // from behind, the trailer would hide it
  const before = await go(`${name}-1-before`, 0.1);
  const hit = await go(`${name}-2-hit`, 3, 't.item()?.piece');
  expect(!before.loose && hit.loose, `${name} at ${s} m: breaks off`);
  if (name !== 'postmile') { // that one has a thin steel post
    const seen = await page.evaluate(() => window.pch.scene.getObjectByName('signs splinters').visible);
    expect(seen, `${name}: splinters where the post broke`);
  }
  for (const [k, more] of [[3, 0.12], [4, 0.2], [5, 0.4]]) await go(`${name}-${k}-later`, more);
  const lost = (hit.speed - (await go(`${name}-6-later`, 0.02)).speed) / 0.44704;
  expect(lost > -0.5 && lost < (truck ? 2 : 8), `${name}: the ${truck ? 'truck' : 'car'} drives on, ${lost.toFixed(1)} mph slower after 0.7 s`);
  await page.evaluate(() => { window.pch.input.isHeld = (a) => a === 'handbrake'; });
  const rest = await go(`${name}-7-rest`, 15, 't.item().piece.resting && Math.abs(g.vehicle.speed) < 0.1');
  await page.evaluate(() => { delete window.pch.input.isHeld; });
  expect(rest.resting && Math.abs(rest.above) < 0.7, `${name}: lies still, ${rest.above.toFixed(2)} m above the ground`);
  await page.evaluate(() => { // a close look at it
    const { trial: t, pch: g } = window;
    const { x, y, z } = t.item().piece.at;
    const p = g.section.road.locate(x, z, 100);
    const c = g.section.road.offset(p.s, p.d - Math.sign(p.d) * 3.2);
    g.look({ x: c.x, y: Math.max(y, c.y) + 1.7, z: c.z }, { x, y, z });
    t.frame(true);
  });
  await page.screenshot({ path: `${out}/${name}-8-close.png` });
  await page.keyboard.press('KeyR');
  const again = await go(`${name}-9-again`, 5, "g.state === 'driving'");
  const left = await page.evaluate(() => window.pch.scene.getObjectByName('signs splinters').visible);
  expect(!again.loose && !left, `${name}: stands again after R`);
}

const s = await start('marker');
await watch(...(truck ? [7, 5, 1.4] : [4.5, 2.8, 1.4])); // looking back at what comes
await go('marker-1-before', 0.1);
const flat = await go('marker-2-down', 3, 't.item()?.lean?.angle > 1.2');
expect(flat.lean > 1.2 && !flat.loose, `marker post at ${s} m: lies down`);
await go('marker-3-under', 0.1);
// between tractor and trailer there is room for it to spring up for a moment: wait until all of the truck has passed
if (truck) await go('marker-3-past', 4, 'Math.hypot(g.origin.toMapX(g.vehicle.object.position.x) - t.thing.x, g.origin.toMapZ(g.vehicle.object.position.z) - t.thing.z) > g.vehicle.tail + 1');
const back = await go('marker-4-back', 2, 't.item().lean.angle < 0');
expect(back.lean < 0, `marker post: swings back up after ${back.seconds.toFixed(2)} s`);
await go('marker-5-past-upright', 0.04);
await go('marker-6-back-again', 0.15);
const still = await go('marker-7-still', 4, '!t.item().lean');
expect(still.lean === 0, `marker post: stands still again after another ${still.seconds.toFixed(1)} s`);

const errors = [...new Set(problems)].filter((p) => !p.includes('GPU stall due to ReadPixels')); // caused by the photos themselves
expect(errors.length === 0, `browser console is clean${errors.length ? `:\n${errors.slice(0, 10).join('\n')}` : ''}`);
await browser.close();
server.stop();
console.log(failures.length ? `\n${failures.length} checks failed` : '\nAll checks passed');
process.exit(failures.length ? 1 : 0);
