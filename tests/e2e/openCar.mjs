// What is different about the 4x4s in a real browser. The one without a roof: its inside is lit like the outside and looks the same to whoever sits in it, the rain falls onto the seats, and the driver is
// there for everybody but himself. Both: axles, springs and arms are painted in a single go, with shaders that were there already, and lean with the wheels; and from the driver's seat the plates on the
// screen give way to the display on the dashboard. Takes pictures.
//   node tests/e2e/openCar.mjs [folder for pictures] [low|medium|high]
import { mkdirSync, writeFileSync } from 'node:fs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';

const [pictures, quality = 'low'] = process.argv.slice(2);
if (pictures) mkdirSync(pictures, { recursive: true });
/** Where there is nothing above the road, and the sun comes from the side. */
const PLACE = 16250;
/** One level of brightness out of 255 is nobody's fault: the picture itself goes on changing a little. */
const SAME = 1;
const server = await serve();
const { browser, page, problems } = await open(server.url, { width: 1066, height: 600, query: `manual&quality=${quality}&vehicle=car&traffic=none&weather=clear&time=13`, ui: true });
const inGame = (body, arg) => page.evaluate(({ body, arg }) => new Function('g', 'arg', `return (async () => { ${body} })()`)(window.pch, arg), { body, arg });

await page.evaluate(async (place) => {
  const g = window.pch;
  const { cabinUniforms } = await import('/src/vehicles/cabinLight.ts');
  const { arrive, pixels, unpainted, wait } = window.inPage;
  const t = (window.trial = { light: cabinUniforms });
  g.conditions.pace = 0;
  /** Gets this vehicle and puts it there. */
  t.take = async (id) => {
    await g.setVehicle(id);
    g.ui.playing();
    g.cameras.mode = 'chase';
    g.goTo(place, 1);
    await arrive();
    await unpainted(() => { for (let k = 0; k < 90; k++) g.frame(1 / 60); });
  };
  /** Paints until all shaders are there. */
  t.paint = async () => {
    for (let k = 0; k < 3 || g.renderer.waiting; k++) {
      g.frame(1e-4);
      await wait(10);
    }
  };
  /** The same picture once more, as numbers. */
  t.again = () => {
    g.renderer.render(g.scene, g.camera);
    return pixels();
  };
  t.from = async (view) => {
    g.cameras.mode = view;
    g.cameras.snap();
    await t.paint();
  };
  /** From beside the vehicle: metres to its left, above the road and ahead of it. */
  t.beside = async (from, to) => {
    const { object, bodies: [{ restHeight }] } = g.vehicle;
    const V = object.position.constructor;
    const at = ([left, up, ahead]) => {
      const { x, y, z } = object.localToWorld(new V(left, up - restHeight, ahead));
      return { x: g.origin.toMapX(x), y, z: g.origin.toMapZ(z) };
    };
    g.cameras.mode = 'fly';
    g.cameras.update = () => g.look(at(from), at(to));
    await t.paint();
  };
  t.found = (name) => {
    const all = [];
    g.vehicle.object.traverse((o) => { if (o.name === name) all.push(o); });
    return all;
  };
}, PLACE);
const picture = async (name) => {
  if (!pictures) return;
  const url = await inGame('g.renderer.render(g.scene, g.camera); return g.renderer.canvas.toDataURL("image/jpeg", 0.92);');
  writeFileSync(`${pictures}/${name}.jpg`, Buffer.from(url.split(',')[1], 'base64'));
};
/** The signs that one sees: the plate of the 4x4 and the one with the speed. */
const plates = () => page.$$eval('.offroad, .dials', (all) => all.filter((node) => node.checkVisibility({ visibilityProperty: true, opacityProperty: true })).length);

/** What the shaders of both cars were made for. Those of a car go with it, and would be made anew for the next one. */
const known = new Set();
const shaders = () => inGame('return inPage.programs().map(({ name, key }) => ({ name, key }));');
for (const id of ['car', 'supercar']) {
  await inGame('await trial.take(arg);', id);
  for (const view of ['chase', 'seat']) {
    await inGame('await trial.from(arg);', view);
    for (const { key } of await shaders()) known.add(key);
  }
}
const before = await inGame('return { walls: g.vehicle.glass.walls.length, open: trial.light.cabinOpen.value };');
check('a car with a roof has walls that keep the rain out, and the light of a closed cabin', before.walls >= 6 && before.open === 0, before);

// ---------------------------------------------------------------- the open one
await inGame('await trial.take("open4x4"); await trial.from("seat");');
const seat = await inGame(`
  const { light } = trial;
  const inside = light.cabinInside.value;
  const a = trial.again();
  light.cabinInside.value = 1 - inside; // the same place, seen with the eyes of somebody outside; the picture is not made anew in between
  const own = g.renderer.cabinSun.prepare;
  g.renderer.cabinSun.prepare = () => {};
  const b = trial.again();
  light.cabinInside.value = inside;
  g.renderer.cabinSun.prepare = own;
  let [most, changed] = [0, 0];
  for (let k = 0; k < a.length; k++) { const d = Math.abs(a[k] - b[k]); if (d > most) most = d; if (d) changed++; }
  return { inside, open: light.cabinOpen.value, walls: g.vehicle.glass.walls.length, panes: g.vehicle.glass.panes.map(({ side }) => side).join(), driver: trial.found('driver').some((o) => o.visible), most, share: changed / a.length };`);
check('the cabin without a roof looks the same to whoever sits in it as from outside', seat.inside === 1 && seat.open === 1 && seat.most <= SAME, seat);
check('it has a windshield and no walls', seat.walls === 0 && seat.panes === 'front', seat);
check('the driver does not see himself', !seat.driver);
await picture('seat');
/** What both 4x4s have: a display that makes the plates unnecessary, and moving parts in a single mesh. */
async function dashboardAndAxles(what) {
  await inGame('await trial.from("seat"); g.hudAt = 0; g.frame(1e-4); g.frame(1e-4);');
  const [says, seen] = [await inGame('return g.vehicle.cockpit.says;'), await plates()];
  check(`${what}: in the seat the display says it all, and the plates are off the screen`, says.includes('display') && seen === 0, { says, seen });
  await inGame('await trial.from("chase"); g.hudAt = 0; g.frame(1e-4); g.frame(1e-4);');
  check(`${what}: and behind the vehicle they are there`, (await plates()) === 2, await plates());
  const under = await inGame(`
    const meshes = trial.found('underpinnings');
    const objects = ['axle_front', 'axle_rear', 'arm_lower_fl', 'spring_fl', 'shock_rr'].filter((name) => trial.found(name).length);
    return { meshes: meshes.length, corners: meshes.reduce((n, m) => n + m.geometry.getAttribute('position').count, 0), shown: meshes.every((m) => m.visible), objects };`);
  check(`${what}: axles, arms, springs and links are one mesh`, under.meshes === 1 && under.corners > 1000 && under.corners < 9000 && under.shown && !under.objects.length, under);
}
await dashboardAndAxles('open 4x4');
check('everybody else sees somebody at the wheel', await inGame("return trial.found('driver').every((o) => o.visible) && trial.found('driver').length > 0;"));

const moves = await inGame(`
  const { looks, chassis: { wheels } } = g.vehicle;
  const mesh = trial.found('underpinnings')[0];
  const was = wheels.map(({ lift }) => lift);
  const many = 400;
  const lean = (k) => { wheels.forEach((w, i) => { w.lift = was[i] + 0.15 * Math.sin(k + 2 * i); }); looks.remember(); looks.pose(0, 1, 0); looks.underpinnings.show(); };
  const { version } = mesh.geometry.getAttribute('position');
  const since = performance.now();
  for (let k = 0; k < many; k++) lean(k);
  const ms = (performance.now() - since) / many;
  const moved = mesh.geometry.getAttribute('position').version - version;
  wheels.forEach((w, i) => { w.lift = was[i]; });
  looks.remember(); looks.pose(0, 1, 0); looks.underpinnings.show();
  return { ms, moved, many };`);
check(`moving them takes ${moves.ms.toFixed(3)} milliseconds of the processor`, moves.moved === moves.many && moves.ms < 1, moves);

/** One front wheel up and the other one down, and the other way round behind. */
await inGame(`
  const { looks, chassis: { wheels } } = g.vehicle;
  const { pose } = Object.getPrototypeOf(looks);
  looks.pose = function (behind, tick, hand) {
    const was = wheels.map(({ lift }) => lift);
    wheels.forEach((w, i) => { w.lift = [0.17, -0.19, -0.19, 0.17][i]; });
    this.remember(); pose.call(this, 0, tick, hand);
    wheels.forEach((w, i) => { w.lift = was[i]; });
  };
  await trial.beside([2.2, 0.5, 3.2], [0.2, 0.5, 1.1]);`);
const leaning = await inGame(`
  const { object } = g.vehicle;
  const V = object.position.constructor;
  const level = object.quaternion.clone().invert();
  return ['fl', 'fr', 'rl', 'rr'].map((id) => { // a wheel on the right may be one of the left turned round
    const axle = new V(1, 0, 0).transformDirection(trial.found('wheel_' + id)[0].matrixWorld).applyQuaternion(level);
    return Math.asin(axle.y) * Math.sign(axle.x) * 57.3;
  });`);
check('the wheels lean with their axles, in front to the one side and behind to the other', leaning[0] > 10 && Math.abs(leaning[0] - leaning[1]) < 0.5 && leaning[2] < -10 && Math.abs(leaning[2] - leaning[3]) < 0.5, leaning);
await picture('axles');
await inGame('delete g.vehicle.looks.pose; delete g.cameras.update; await trial.from("chase");');

const fresh = (await shaders()).filter(({ key }) => !known.has(key)).map(({ name }) => name);
check('no shader had to be made for what moves, for the display or for the open cabin', !fresh.some((name) => /^(fittings|interior|display)/.test(name)), fresh);
console.log(`shaders that the open 4x4 needs beyond those of the two cars: ${fresh.length} ${fresh.join(', ')}`);

// ---------------------------------------------------------------- rain
await inGame(`g.conditions.setWeather('rain', true); await trial.from('seat');
  await inPage.unpainted(async () => { for (let k = 0; k < 120; k++) { g.frame(1 / 60); if (k % 20 === 0) await inPage.wait(5); } }); await trial.paint();`);
const rain = await inGame(`
  let walls = null;
  g.scene.traverse((o) => { const count = o.material?.uniforms?.wallCount; if (count) walls = count.value; });
  return { walls, water: !!g.vehicle.glass.pane('front') };`);
check('rain falls into it', rain.walls === 0 && rain.water, rain);
await picture('rain');

// ---------------------------------------------------------------- the one with a roof
await inGame("g.conditions.setWeather('clear', true); await trial.take('suv'); await trial.from('seat');");
const roof = await inGame('return { walls: g.vehicle.glass.walls.length, open: trial.light.cabinOpen.value };');
check('the SUV keeps the rain out and has the light of a closed cabin', roof.walls >= 6 && roof.open === 0, roof);
await picture('suv-seat');
await dashboardAndAxles('SUV');

checkConsole(problems);
await browser.close();
finish(server);
