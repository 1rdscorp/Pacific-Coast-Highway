// Drives at night in a real browser and looks at what the lamps do: whether the road ahead gets bright where headlights shine and stays dark where they do
// not, whether signs shine and the trailer goes dark on its own, whether anything has to be compiled when lamps go on, whether their glare is calm, and
// whether the headlights of somebody who comes are small spots on the hood. Takes pictures.
//   node tests/e2e/lamps.mjs out-dir                   low, medium and high, each with the car and the truck
//   node tests/e2e/lamps.mjs out-dir high/car medium   only some of it
import { mkdirSync } from 'node:fs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';

const [out, ...some] = process.argv.slice(2);
if (!out) throw new Error('Usage: node tests/e2e/lamps.mjs out-dir [quality[/vehicle] ...]');
mkdirSync(out, { recursive: true });
const RUNS = (some.length ? some : ['low', 'medium', 'high']).flatMap((run) => {
  const [quality, vehicle] = run.split('/');
  return (vehicle ? [vehicle] : ['car', 'truck-full']).map((name) => [quality, name]);
});
/** A straight road between a hillside and the sea, and a speed limit sign so many meters further on. */
const PLACE = { s: 4960, sign: 5042 };
/** A left bend in which the hood mirrors whoever comes, and how far away he is, meters. */
const BEND = { s: 15593, away: 43 };
/** Hours on the clock: noon, and a night with a moon. */
const [NOON, NIGHT] = [13, 23];

const server = await serve();
const { browser, page, problems } = await open(server.url, { width: 800, height: 450, query: `manual&quality=${RUNS[0][0]}&vehicle=${RUNS[0][1]}&time=${NIGHT}` });

await page.evaluate(async () => {
  const g = window.pch;
  const { gl } = g.renderer;
  const c = gl.getContext();
  const V = g.camera.position.constructor;
  const { arrive, unpainted } = window.inPage;
  const t = (window.trial = {});
  const real = g.outdoors.update.bind(g.outdoors);
  /** The lamps are switched by the test, or by the game if this is null. */
  t.lights = null;
  g.outdoors.update = (...all) => {
    real(...all);
    if (t.lights) g.vehicle.outside.headlights = t.lights;
  };
  g.conditions.pace = 0; // the clock stands
  t.go = async (s, way = 1) => {
    g.ui.playing();
    g.goTo(s, way);
    await arrive();
    for (let k = 0; k < 5; k++) g.frame(1 / 60);
  };
  /** Switches the headlights, lets the lamps glow up or die down, and draws a few frames. */
  t.set = async (lights, frames = 3) => {
    t.lights = lights;
    await unpainted(() => { for (let k = 0; k < 13; k++) g.frame(1 / 60); });
    for (let k = 0; k < frames; k++) g.frame(1 / 60);
  };
  /** The picture as it is on the page, right after a frame. */
  t.pixels = () => {
    const [w, h] = [c.drawingBufferWidth, c.drawingBufferHeight];
    return { px: window.inPage.pixels(), w, h };
  };
  /** Where a place is in the picture: metres along the road from the start of the route, to the right of its middle, and above it. */
  t.where = (s, d, up) => {
    const { x, y, z } = g.section.road.offset(s, d);
    const at = new V(g.origin.toLocalX(x), y + up, g.origin.toLocalZ(z)).project(g.camera);
    return [at.x, at.y];
  };
  /** Average red, green and blue of a small box of the picture around that place. */
  t.colour = ({ px, w, h }, [x, y], half = 2) => {
    const sums = [0, 0, 0];
    const [cx, cy] = [Math.round((0.5 + 0.5 * x) * w), Math.round((0.5 + 0.5 * y) * h)];
    let count = 0;
    for (let j = Math.max(0, cy - half); j <= Math.min(h - 1, cy + half); j++) {
      for (let i = Math.max(0, cx - half); i <= Math.min(w - 1, cx + half); i++, count++) for (let k = 0; k < 3; k++) sums[k] += px[(j * w + i) * 4 + k];
    }
    return sums.map((v) => Math.round((10 * v) / Math.max(1, count)) / 10);
  };
  /** The brightest of all spots of 3 by 3 pixels that are not further than `reach` from there, or the one that is `worth` most. */
  t.brightest = (image, [x, y], reach, worth = ([, green]) => green) => {
    let best = [0, 0, 0];
    for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) {
      const colour = t.colour(image, [x + (2 * i) / image.w, y + (2 * j) / image.h], 1);
      if (worth(colour) > worth(best)) best = colour;
    }
    return best;
  };
  t.programs = () => gl.info.programs.map((p) => p.cacheKey);
  /** Looks at the vehicle like somebody who follows it: so many metres behind its last part and above the ground. */
  t.follow = (behind, up) => {
    const { camera } = g;
    g.cameras.update = () => {
      const { object, lamps } = g.vehicle.bodies.at(-1);
      const back = Math.min(...lamps.lenses.map(({ at }) => at.z));
      const floor = g.section.road.offset(g.where().s, 0).y;
      const place = (z, y) => object.localToWorld(new V(0, 0, z)).setY(floor + y);
      camera.position.copy(place(back - behind, up));
      camera.lookAt(place(back - 1, 0.3));
      camera.updateMatrixWorld(true);
    };
  };
  /** The game moves the camera again. */
  t.leave = (mode) => {
    delete g.cameras.update;
    g.cameras.mode = mode;
    g.cameras.snap();
  };
  /** Makes the vehicle brake or reverse without moving. */
  t.tread = (kind, on) => {
    const { vehicle } = g;
    const present = Object.getPrototypeOf(vehicle).present;
    vehicle.present = (...all) => {
      present.apply(vehicle, all);
      if (on) for (const { lamps } of vehicle.bodies) lamps[kind] = true;
    };
  };
});
const trial = (code, arg) => page.evaluate(([code, arg]) => (
  new Function('g', 't', 'arg', `return (async () => { ${code} })()`)(window.pch, window.trial, arg)), [code, arg]);
const picture = (name) => page.screenshot({ path: `${out}/${name}.png` });
const light = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** What the page shows from the hood of a road and of the hillside beside it, 5 degrees above the horizon, with the lamps switched like that. */
const LOOK = `
  await t.set(arg.lights);
  const image = t.pixels();
  const lane = g.where().d;
  const road = Object.fromEntries([12, 25, 40, 110].map((m) => [m, t.colour(image, t.where(g.where().s + m, lane, 0))]));
  return { road, hill: t.colour(image, t.where(g.where().s + 60, -25, 6), 5), sign: t.brightest(image, t.where(arg.sign, 6.3, 2.35), 4) };`;

for (const [quality, vehicle] of RUNS) {
  const name = `${quality}, ${vehicle}`;
  await trial('g.setQuality(arg[0]); await g.setVehicle(arg[1]); g.conditions.setTime(arg[3]); await t.go(arg[2]);', [quality, vehicle, PLACE.s, NOON]);
  // all that has been compiled by day, in every view
  const known = await trial('for (const view of ["chase", "seat", "hood"]) { t.leave(view); await t.set("off"); } return t.programs();');
  await trial('g.conditions.setTime(arg); await t.set("off");', NIGHT);

  const look = {};
  for (const lights of ['off', 'low', 'high']) {
    look[lights] = await trial(LOOK, { lights, sign: PLACE.sign });
    await picture(`${quality}-${vehicle}-${lights}`);
  }
  const { off, low, high } = look;
  const seen = (what) => Object.fromEntries(Object.entries(look).map(([k, v]) => [k, what(v)]));
  const at = (m) => seen(({ road }) => light(road[m]));
  check(`${name}: low beams light the road at 25 and 40 m`,
    [25, 40].every((m) => light(low.road[m]) > 55 && light(low.road[m]) > 2.5 * light(off.road[m])), { 25: at(25), 40: at(40) });
  check(`${name}: nothing gets brighter above the edge of the low beams`, Math.abs(light(low.hill) - light(off.hill)) < 6, seen(({ hill }) => hill));
  check(`${name}: high beams reach further down the road`, light(high.road[110]) > 1.25 * light(low.road[110]) + 4, at(110));
  check(`${name}: a sign 80 m ahead shines, whoever sits in the vehicle`, light(low.sign) > 150 && light(off.sign) < 60, seen(({ sign }) => sign));

  // from behind: red lamps, brighter ones while braking, white light on the ground in reverse
  await trial('t.follow(9, 3);');
  const behind = async (what) => trial(`
    for (const kind of ['brake', 'reverse']) t.tread(kind, false);
    if (arg) t.tread(arg, true);
    await t.set('low');
    const image = t.pixels();
    const { object, lamps } = g.vehicle.bodies.at(-1);
    const back = Math.min(...lamps.lenses.map(({ at }) => at.z));
    const on = (x, y, z, floor) => {
      const p = object.localToWorld(object.position.clone().set(x, y, z));
      if (floor) p.y = g.section.road.offset(g.where().s, 0).y;
      p.project(g.camera);
      return [p.x, p.y];
    };
    const [left] = lamps.back.taillight ?? lamps.back.brakelight;
    return {
      ground: t.colour(image, on(0.5, 0, back - 2, true), 4), glow: t.colour(image, on(left.x, left.y, back), 14),
      lens: t.brightest(image, on(left.x, left.y, back), 6, ([r, g]) => r - g),
    };`, what);
  const plain = await behind(null);
  const brake = await behind('brake');
  await picture(`${quality}-${vehicle}-brake`);
  const reverse = vehicle === 'car' ? await behind('reverse') : null; // the trailer has no such lamps
  if (reverse) await picture(`${quality}-${vehicle}-reverse`);
  check(`${name}: tail lamps are red, and brake lamps clearly brighter`,
    plain.lens[0] > 35 && plain.lens[0] > 2.5 * plain.lens[1] && brake.glow[0] > 1.25 * plain.glow[0] + 8, { plain, brake });
  check(`${name}: brake lamps light the road red`, brake.ground[0] - brake.ground[1] > plain.ground[0] - plain.ground[1] + 6, { plain, brake });
  if (reverse) check(`${name}: reverse lamps light the ground white`,
    light(reverse.ground) > light(plain.ground) + 15 && reverse.ground[2] > 0.6 * reverse.ground[0], { plain, reverse });

  // the glare of the lamps while driving, in a box around them that goes along: every frame against the two beside it
  await trial('t.leave("chase");');
  const restless = await trial(`
    for (const kind of ['brake', 'reverse']) t.tread(kind, false);
    await t.set('low');
    if (!g.autodrive) g.setAutodrive(true);
    const list = [];
    g.renderer.render = () => {};
    for (let k = 0; k < 420; k++) g.frame(1 / 60);
    delete g.renderer.render;
    for (let k = 0; k < arg; k++) {
      g.frame(1 / 60);
      const { object, lamps } = g.vehicle.bodies.at(-1);
      const at = object.localToWorld((lamps.back.taillight ?? lamps.back.brakelight)[0].clone()).project(g.camera);
      const [r, green, b] = t.colour(t.pixels(), [at.x, at.y], 14);
      list.push(0.2126 * r + 0.7152 * green + 0.0722 * b);
    }
    g.setAutodrive(false);
    const mean = list.reduce((a, b) => a + b) / list.length;
    return { mph: Math.round(g.vehicle.speed * 2.237), most: Math.max(...list.slice(1, -1).map((v, k) => Math.abs(v - (list[k] + list[k + 2]) / 2))) / mean };`, 12);
  check(`${name}: the glow of the tail lamps is calm at ${restless.mph} mph: it trembles by ${(100 * restless.most).toFixed(1)}%`,
    restless.mph > 8 && restless.most < 0.05, restless);

  // a lamp far away creeps over the pixels: always the same light. The vehicle stands still for this, or it would roll through the picture
  await trial('await t.go(arg);', PLACE.s);
  const creeping = await trial(`
    t.leave('hood'); await t.set('off', 1);
    const { lamps } = g.world.ctx;
    const { camera } = g;
    // in the sky: ahead, to the right and above
    const at = camera.localToWorld(camera.position.clone().set(260, 270, -900));
    const list = [];
    const { end } = lamps;
    let shown = true;
    const lamp = { at, facing: { x: 0, y: 1, z: 0 }, narrow: 0, candela: 400, colour: [1, 1, 1], half: 0.05 };
    lamps.end = function (view) {
      if (shown) this.see(lamp, true);
      return end.call(this, view);
    };
    const turn = camera.quaternion.clone();
    let k = 0;
    g.cameras.update = () => { camera.quaternion.copy(turn); camera.rotateY(k * 0.00037); camera.rotateX(k * 0.00021); camera.updateMatrixWorld(true); };
    const box = () => { const p = at.clone().project(camera); return t.colour(t.pixels(), [p.x, p.y], 9).reduce((a, b) => a + b); };
    for (; k < 10; k++) {
      shown = true; g.frame(1 / 60); const lit = box();
      shown = false; g.frame(1 / 60); list.push(lit - box());
    }
    delete g.cameras.update;
    delete lamps.end;
    return list.map((v) => Math.round(v * 10) / 10);`);
  const range = Math.max(...creeping) / Math.min(...creeping);
  check(`${name}: a lamp half a mile away does not flicker while it creeps over the pixels (${range.toFixed(2)} times brighter at most)`,
    Math.min(...creeping) > 1 && range < 1.25, creeping);

  if (vehicle === 'truck-full') {
    const alone = await trial(`
      await t.set('low', 1);
      const { lamps } = g.vehicle.bodies.at(-1);
      const before = { ...lamps.lit };
      lamps.current = false;
      lamps.shine(1, 'low', false, 1);
      const after = { ...lamps.lit };
      lamps.current = true;
      return { before, after };`);
    check(`${name}: a trailer without current is dark`, alone.before.taillight === 1 && Object.values(alone.after).every((v) => v === 0), alone);
  }

  const added = await trial(`
    for (const view of ['seat', 'chase']) {
      t.leave(view);
      for (const lights of ['off', 'low', 'high']) await t.set(lights, 2);
    }
    return t.programs().filter((key) => !arg[0].includes(key)).map((key) => key.slice(0, 120));`, [known]);
  check(`${name}: nothing is compiled when it gets dark, nor for any lamp`, added.length === 0, added);

  // somebody comes, of whom there is only the light that falls on things: what gets bright are his images on the hood
  if (vehicle === 'car') {
    const images = await trial(`
      await t.go(arg.s); t.leave('hood'); await t.set('low');
      const { lamps } = g.world.ctx;
      const { end } = lamps;
      const [here, on] = [0, 1].map((m) => g.section.road.offset(arg.s + arg.away + m, -1.85));
      const at = new g.camera.position.constructor(g.origin.toLocalX(here.x), here.y + 0.95, g.origin.toLocalZ(here.z));
      const ahead = at.clone().set(here.x - on.x, 0, here.z - on.z).normalize();
      const pair = { middle: at, ahead, aside: at.clone().set(-ahead.z, 0, ahead.x), half: 0.95, lit: 1, high: 0, colour: [1.1, 0.99, 0.82] };
      /** Bright pixels on the hood, for a million that the picture has: there is nothing else in the lowest part of it. */
      const bright = async (comes) => {
        lamps.end = function (view) { if (comes) this.addPair(pair); return end.call(this, view); };
        await t.set('low');
        const { px, w, h } = t.pixels();
        let many = 0;
        for (let k = 0; k < 4 * w * Math.floor(0.13 * h); k += 4) many += Math.min(px[k], px[k + 1], px[k + 2]) > 160;
        return (many * 1e6) / (w * h);
      };
      const images = { without: await bright(false), with: await bright(true) };
      delete lamps.end;
      return images;`, BEND);
    await picture(`${quality}-${vehicle}-comes`);
    check(`${name}: the hood mirrors the headlights of somebody who comes as small spots: ${images.with.toFixed(0)} millionths of the picture`,
      images.without === 0 && images.with > 0 && images.with < 70, images);
  }
}
checkConsole(problems);
await browser.close();
finish(server);
