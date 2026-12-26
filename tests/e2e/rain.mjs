// Rain in a real browser: it comes without a new shader, stays out of the cabin, leans with the wind and with the speed, wets the windshield, and the wipers clear that and
// rest where they belong. Lamps have soft halos behind wet glass, and tires throw the water of a puddle to both sides. In dry weather nothing of it is drawn, and the work on it
// is small in every frame.
//   node tests/e2e/rain.mjs out-dir [low|medium|high]
import { mkdirSync } from 'node:fs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';

const [out, quality = 'low'] = process.argv.slice(2);
if (!out) throw new Error('Usage: node tests/e2e/rain.mjs out-dir [low|medium|high]');
mkdirSync(out, { recursive: true });
/** Meters along the route: a cut with dark rock on both sides. */
const PLACE = 9300;
/** The meshes that only rain has. */
const MESHES = ['rain', 'splashes', 'drips', 'spray', 'sheets of water', 'wet glass'];
/** Pixels of 480 x 270 that may differ inside the cabin with and without rain, and how many differ if its walls are taken away. */
const INDOORS = { most: 0, without: 40 };
/** Share of the glass that drops cover: right behind a blade it is at most so much of what it is without wipers. */
const CLEARED = 0.35;
/** Degrees from upright at which streaks lean: in still air at rest, in a side wind of 8 m/s, and to both sides at 55 mph, in the left and in the right third of the picture. */
const LEANS = { still: 4, wind: [30, 58], speed: 25 };
/**
 * A film of water around a small amber lamp: how much the halo may differ from the color of the lamp, green compared with red; and by how much of the brightest of it the light may bend from one
 * pixel to the next. Where one sees the pixels of a small copy of the page as boxes it bends by 0.1 and more.
 */
const HALO = { hue: 0.2, bends: 0.05 };
/**
 * Water that is thrown out of a puddle. Between the wheels, behind the car, there is at most so much of it, compared with beside the car. Of the places that it covers at two moments, half a second
 * apart, at most this share is the same.
 */
const FANS = { between: 0.03, same: 0.7 };
/** Milliseconds of script per frame for all of it together, in the calmer half of the frames. This computer may be busy. */
const SCRIPT = 2;

const server = await serve();
const { browser, page, problems } = await open(server.url, { width: 480, height: 270, query: `manual&quality=${quality}&vehicle=car&weather=clear` });

await page.evaluate(async ([place, names]) => {
  const g = window.pch;
  const { gl } = g.renderer;
  const c = gl.getContext();
  const t = (window.trial = {});
  t.THREE = await import(performance.getEntriesByType('resource').find((r) => /\/deps\/three\.js/.test(r.name)).name);
  /** A number of 16 bits. */
  t.half = (v) => {
    const [e, m] = [(v >> 10) & 31, v & 1023];
    return (e ? 2 ** (e - 15) * (1 + m / 1024) : (m / 1024) * 2 ** -14) * (v & 0x8000 ? -1 : 1);
  };
  g.conditions.pace = 0;
  g.conditions.setTime(13);
  g.ui.playing();
  const draw = g.renderer.render.bind(g.renderer);
  const { atmosphere } = g.world.ctx;
  /** Everything goes on, the water on the glass too, and only the picture is not painted: that is slow here. */
  t.unseen = () => { g.renderer.render = () => g.renderer.wetGlass.prepare(gl, g.camera, atmosphere.skylight); };
  t.seen = () => { g.renderer.render = draw; };
  t.go = async (vehicle) => {
    g.renderer.render = () => {};
    if (vehicle) await g.setVehicle(vehicle);
    g.goTo(place, 1);
    await window.inPage.arrive();
    t.seen();
    for (let k = 0; k < 4; k++) g.frame(1 / 60); // what has to be made ready is
  };
  t.run = (seconds) => {
    t.unseen();
    for (let k = 0; k < seconds * 60; k++) g.frame(1 / 60);
    t.seen();
  };
  t.size = () => [c.drawingBufferWidth, c.drawingBufferHeight];
  t.pixels = window.inPage.pixels;
  t.meshes = () => {
    const found = {};
    g.scene.traverse((o) => { if (names.includes(o.name)) found[o.name] = o; });
    return found;
  };
  t.programs = () => gl.info.programs.map((p) => p.cacheKey);
  /** A picture of the scene through a camera, with only these objects of the scene in it, or with all if there are none. */
  t.picture = (camera, only = null) => {
    const hidden = [];
    if (only) for (const o of g.scene.children) if (o.visible && !only.includes(o) && !o.isLight) { o.visible = false; hidden.push(o); }
    draw(g.scene, camera);
    for (const o of hidden) o.visible = true;
    return t.pixels();
  };
  t.differ = (a, b) => {
    let n = 0;
    for (let k = 0; k < a.length; k += 4) if (Math.max(Math.abs(a[k] - b[k]), Math.abs(a[k + 1] - b[k + 1]), Math.abs(a[k + 2] - b[k + 2])) > 6) n++;
    return n;
  };
  /** By how many degrees the streaks in a part of the picture lean from upright: to the right at the top is positive. `from` and `to` are shares of the width. */
  t.lean = (px, from, to) => {
    const [w, h] = [c.drawingBufferWidth, c.drawingBufferHeight];
    const light = (x, y) => px[(y * w + x) * 4 + 1];
    let [xx, yy, xy] = [0, 0, 0];
    for (let y = 2; y < h - 2; y++) {
      for (let x = Math.max(2, Math.floor(from * w)); x < Math.min(w - 2, to * w); x++) {
        const [dx, dy] = [light(x + 1, y) - light(x - 1, y), light(x, y + 1) - light(x, y - 1)];
        xx += dx * dx;
        yy += dy * dy;
        xy += dx * dy;
      }
    }
    // the light changes most across the streaks
    const across = 0.5 * Math.atan2(2 * xy, xx - yy);
    return { degrees: (-across * 180) / Math.PI, strength: xx + yy };
  };
  /** Mean share of drop in a round spot of the windshield, metres on it. */
  t.wetAt = (spots, radius) => {
    const { water } = g.renderer.wetGlass;
    const { target, onto } = water;
    const { width, height } = target;
    const all = new Uint16Array(width * height * 4);
    gl.readRenderTargetPixels(target, 0, 0, width, height, all);
    return spots.map(([u, v]) => {
      const [cx, cy] = [(u * onto.x + onto.z) * width, (v * onto.y + onto.w) * height];
      const [rx, ry] = [radius * onto.x * width, radius * onto.y * height];
      let [sum, n] = [0, 0];
      for (let y = Math.ceil(cy - ry); y <= cy + ry; y++) {
        for (let x = Math.ceil(cx - rx); x <= cx + rx; x++) {
          if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 > 1) continue;
          sum += t.half(all[(y * width + x) * 4 + 3]);
          n++;
        }
      }
      return sum / n;
    });
  };
  g.cameras.mode = 'seat';
  await t.go();
}, [PLACE, MESHES]);
const trial = (code, arg) => page.evaluate(([code, arg]) => new Function('g', 't', 'arg', `return (async () => { ${code} })()`)(window.pch, window.trial, arg), [code, arg]);

// ---------------------------------------------------------------- dry weather
const dry = await trial(`
  const meshes = t.meshes();
  const those = (is) => Object.values(meshes).filter(is).map((o) => o.name);
  return { all: Object.keys(meshes).sort(), shown: those((o) => o.visible), shady: those((o) => o.castShadow), programs: t.programs() };`);
check(`the rain is ready: ${dry.all.join(', ')}`, MESHES.every((name) => dry.all.includes(name)), dry.all);
check('in dry weather none of it is drawn', dry.shown.length === 0, dry.shown);
check('none of it throws a shadow', dry.shady.length === 0, dry.shady);
const clean = await trial(`
  const { wetGlass } = g.renderer;
  const { 'wet glass': glass } = t.meshes();
  const without = t.picture(g.camera);
  wetGlass.warm = 1; // as in the first frames, in which it is made ready
  const through = t.picture(g.camera);
  return { drawn: glass.visible, differ: t.differ(without, through) };`);
check(`dry glass is perfectly clean, also in the frames in which it is made ready (${clean.differ} pixels)`, clean.drawn && clean.differ === 0, clean);

// ---------------------------------------------------------------- it begins to rain while one drives
const begins = await trial(`
  g.conditions.setWeather('rain');
  g.setAutodrive(true);
  const late = new Set();
  const counts = [];
  for (const view of ['seat', 'chase', 'hood', 'orbit', 'seat']) {
    g.cameras.mode = view;
    for (let k = 0; k < 3; k++) {
      t.run(1.8);
      g.frame(1 / 60);
      for (const p of t.programs()) if (!arg.includes(p)) late.add(view + ': ' + p.slice(0, 60));
      counts.push(t.meshes().rain.geometry.instanceCount);
    }
  }
  g.setAutodrive(false);
  return { late: [...late], counts, rain: g.conditions.now.rain, wet: g.conditions.wet };`, dry.programs);
check(`${dry.programs.length} shaders in dry weather, and no other when it begins to rain`, begins.late.length === 0, begins.late);
check(`it begins with few drops and gets denser (${begins.counts[0]} to ${Math.max(...begins.counts)})`, begins.counts[0] < 0.6 * Math.max(...begins.counts), begins.counts);
await page.screenshot({ path: `${out}/${quality}-seat.png` });

// ---------------------------------------------------------------- not in the cabin
const indoors = await trial(`
  g.conditions.setWeather('rain', true);
  await t.go();
  t.run(1);
  g.frame(1 / 60);
  const { rain } = t.meshes();
  const { vehicle: { object, views: { driver } }, camera: own } = g;
  const inCar = (x, y, z) => driver.clone().set(x, y, z).applyQuaternion(object.quaternion).add(object.position);
  const cabin = inCar(0, driver.y - 0.2, driver.z - 0.4);
  // seen from beside the car: whatever is very close to the eye is left out anyway, in the cabin and in the open
  const camera = own.clone();
  camera.copy(own);
  camera.position.copy(inCar(4.5, driver.y, driver.z - 0.4));
  camera.lookAt(cabin);
  camera.updateMatrixWorld(true);
  const { wallCount: walls, box, middle } = rain.material.uniforms;
  const count = rain.geometry.instanceCount;
  // all drops that there are, in the middle of the cabin: well inside of the walls, or one of them would hang just outside of a window now and then
  const boxes = box.value.map((b) => b.clone());
  middle.value.forEach((m) => m.copy(cabin));
  box.value.forEach((b) => b.set(0.5, 0.3, 0.7));
  const sees = (on) => { rain.visible = on; return t.picture(camera, [rain]); };
  const without = sees(false);
  const inside = t.differ(without, sees(true));
  const before = walls.value;
  walls.value = 0;
  const noWalls = t.differ(without, sees(true));
  walls.value = before;
  box.value.forEach((b, k) => b.copy(boxes[k]));
  return { inside, noWalls, walls: before, count };`);
check(`no rain gets into the cabin (${indoors.inside} pixels)`, indoors.inside <= INDOORS.most, indoors);
check(`and it would without its walls (${indoors.noWalls} pixels)`, indoors.noWalls > INDOORS.without, indoors);

// ---------------------------------------------------------------- how the streaks lean
const leans = await trial(`
  const { rain } = t.meshes();
  const { conditions, camera } = g;
  g.cameras.mode = 'hood';
  const measure = (wind, speed) => {
    conditions.now.wind = wind;
    const v = g.vehicle, road = g.section.road;
    const p = road.offset(arg, 1.75);
    v.place(p.x, p.y, p.z, road.at(arg).heading, speed);
    g.cameras.snap();
    t.unseen();
    for (let k = 0; k < 25; k++) { conditions.now.wind = wind; g.frame(1 / 60); }
    // seen straight along the road and level, without the vehicle
    const eye = camera.clone(); eye.copy(camera);
    const f = camera.position.clone().set(0, 0, 1).applyQuaternion(v.object.quaternion).setY(0).normalize();
    eye.lookAt(camera.position.clone().add(f));
    eye.updateMatrixWorld(true);
    t.seen();
    const px = t.picture(eye, [rain]);
    return { all: t.lean(px, 0.1, 0.9), left: t.lean(px, 0, 0.33), right: t.lean(px, 0.67, 1), way: [f.x, f.z] };
  };
  const still = measure([0, 0], 0);
  const [fx, fz] = still.way;
  const aside = measure([-fz * 8, fx * 8], 0); // the wind blows to the right
  const fast = measure([0, 0], 24.6);
  return { still, aside, fast };`, PLACE);
const round = (v) => Math.round(v);
check(`in still air the rain falls straight down (${round(leans.still.all.degrees)} degrees off)`,
  Math.abs(leans.still.all.degrees) < LEANS.still && leans.still.all.strength > 0, leans.still);
check(`in a wind to the right it leans that way (${round(-leans.aside.all.degrees)} degrees)`,
  -leans.aside.all.degrees > LEANS.wind[0] && -leans.aside.all.degrees < LEANS.wind[1], leans.aside);
check(`at 55 mph it comes from ahead: ${round(leans.fast.left.degrees)} degrees on the left and ${round(leans.fast.right.degrees)} on the right`,
  leans.fast.left.degrees > LEANS.speed && leans.fast.right.degrees < -LEANS.speed, leans.fast);

// ---------------------------------------------------------------- drops in front of the dark road
// They have the light of the sky. With several samples per pixel, as on Medium and High and on Low where there is time, their edges must not take any light away.
const drops = await trial(`
  await t.go();
  const { rain } = t.meshes();
  const { renderer, camera, vehicle } = g;
  renderer.spare = true;
  for (let k = 0; k < 3; k++) g.frame(1 / 60); // the streaks go by the size of a pixel, which is another one now
  const samples = renderer.target.samples;
  const eye = camera.clone();
  eye.copy(camera);
  const forward = camera.position.clone().set(0, 0, 1).applyQuaternion(vehicle.object.quaternion);
  eye.position.copy(vehicle.object.position).addScaledVector(forward, 4).setY(vehicle.object.position.y + 1.6);
  eye.lookAt(eye.position.clone().addScaledVector(forward, 3).setY(vehicle.object.position.y));
  eye.updateMatrixWorld(true);
  const sees = (on) => { rain.visible = on; return t.picture(eye); };
  const [without, among] = [sees(false), sees(true)];
  let [brighter, darker] = [0, 0];
  for (let k = 0; k < among.length; k += 4) {
    const more = among[k + 1] - without[k + 1];
    if (more > 12) brighter++;
    else if (more < -12) darker++;
  }
  renderer.spare = false;
  g.frame(1 / 60);
  return { samples, brighter, darker };`);
check(`drops are brighter than the road behind them (${drops.brighter} pixels), and nothing around them gets darker (${drops.darker}), with ${drops.samples} samples per pixel`,
  drops.samples > 1 && drops.brighter > 30 && drops.darker <= 0.01 * drops.brighter, drops);

// ---------------------------------------------------------------- the windshield and its wipers, in the car and in the truck
for (const vehicle of ['car', 'truck-full']) {
  const glass = await trial(`
    g.conditions.setWeather('rain', true);
    g.conditions.now.rain = 20; // a downpour, or little would happen in the few seconds that there is time for
    g.cameras.mode = 'seat';
    await t.go(arg === 'car' ? null : arg);
    const { vehicle, renderer: { wetGlass } } = g;
    const { wipers, panes } = vehicle.glass;
    const outside = g.outdoors;
    const rest = () => wipers.blades.map(({ now }) => [now.near.x, now.near.y, now.far.x, now.far.y].map((v) => +v.toFixed(4)));
    /** At rest at once. */
    const reset = () => { wipers.motion.done = 0; wipers.motion.since = Infinity; wipers.show(0); };
    reset();
    const home = rest();
    /** Places that the left blade passes half way up, from its middle to its tip. */
    wipers.show(0.5);
    const { near, far } = wipers.blades[0].now;
    const spots = [0.45, 0.6, 0.75].map((s) => [near.x + (far.x - near.x) * s, near.y + (far.y - near.y) * s]);
    reset();
    // the driver turns them off, then on
    const own = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(outside), 'update');
    let speed = 0;
    outside.update = function (...all) { own.value.apply(this, all); vehicle.outside.wipers = speed; };
    wetGlass.water.forget();
    t.run(6);
    const wet = t.wetAt(spots, 0.05);
    speed = 2;
    // on the way back, right after the blade has passed there
    t.unseen();
    let [seen, frames] = [0, 0];
    for (let last = 0; frames < 400 && seen < 2; frames++) {
      g.frame(1 / 60);
      const { share } = wipers.motion;
      if (last > 0.42 && share <= 0.42) seen++;
      last = share;
    }
    const wiped = t.wetAt(spots, 0.05);
    speed = 0;
    let most = 0;
    for (let k = 0; k < 150; k++) { g.frame(1 / 60); most = Math.max(most, wipers.motion.share); }
    const stands = rest();
    for (let k = 0; k < 60; k++) g.frame(1 / 60);
    const later = rest();
    delete outside.update;
    t.run(2);
    t.seen();
    for (let k = 0; k < 2; k++) g.frame(1 / 60);
    const mean = (list) => list.reduce((a, b) => a + b) / list.length;
    return { wet: mean(wet), wiped: mean(wiped), home, stands, later, frames };`, vehicle);
  check(`${vehicle}: the glass gets wet (${round(glass.wet * 100)}% of it), and right behind a blade there is less water (${round(glass.wiped * 100)}%)`,
    glass.wet > 0.05 && glass.wiped < CLEARED * glass.wet, glass);
  check(`${vehicle}: the wipers finish their way and rest at the foot of the windshield`,
    JSON.stringify(glass.home) === JSON.stringify(glass.stands) && JSON.stringify(glass.later) === JSON.stringify(glass.home), glass);
  await page.screenshot({ path: `${out}/${quality}-${vehicle}.png` });
}

// ---------------------------------------------------------------- the glass shows all that was painted before it
// The sea and the road take a look at the page half way through a frame (render/LandView.ts). What comes after that has to be behind the glass all the same.
const behind = await trial(`
  g.cameras.mode = 'seat';
  g.conditions.setWeather('rain', true);
  g.frame(1 / 60);
  const { rain, 'wet glass': glass } = t.meshes();
  const { gl, wetGlass: { view } } = g.renderer;
  const c = gl.getContext();
  /** A bright green patch, painted in its turn among all that one can see through. */
  const patch = (order, corners, look) => {
    const [Mesh, Paint, Shape, Numbers] = [rain, rain.material, glass.geometry, glass.geometry.getAttribute('position')].map((o) => o.constructor);
    const shape = new Shape();
    shape.setAttribute('position', new Numbers(corners, 3));
    const mesh = new Mesh(shape, new Paint({
      transparent: true, depthTest: false, depthWrite: false,
      vertexShader: 'void main() { gl_Position = vec4(position, 1.0); }', fragmentShader: 'void main() { gl_FragColor = vec4(0.0, 1.0, 0.0, 1.0); }',
    }));
    Object.assign(mesh, { frustumCulled: false, renderOrder: order, onBeforeRender: look });
    g.scene.add(mesh);
    return mesh;
  };
  const green = () => { // of the page where the patch is, compared with red
    const px = t.pixels();
    const [w, h] = [c.drawingBufferWidth, c.drawingBufferHeight];
    let [sum, n] = [0, 0];
    for (let y = Math.round(0.6 * h); y < 0.7 * h; y++) for (let x = Math.round(0.45 * w); x < 0.55 * w; x++, n++) sum += px[(y * w + x) * 4 + 1] - px[(y * w + x) * 4];
    return sum / n;
  };
  const without = green();
  const added = [
    patch(-999, [-1, -1, 0, -0.99, -1, 0, -1, -0.99, 0], (gl, _, camera) => view.capture(gl, camera)), // looks at the page, as the sea does
    patch(20, [-0.2, 0.1, 0, 0.2, 0.1, 0, 0.2, 0.5, 0, -0.2, 0.1, 0, 0.2, 0.5, 0, -0.2, 0.5, 0], () => {}),
  ];
  g.frame(1 / 60);
  const through = green();
  for (const mesh of added) { g.scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); }
  return { drawn: glass.visible, without, through };`);
check(`through the wet glass one sees what was painted last (${round(behind.through)} green instead of ${round(behind.without)})`,
  behind.drawn && behind.through > behind.without + 60, behind);

// ---------------------------------------------------------------- a lamp behind the film of water on the glass
const halo = await trial(`
  const { THREE } = t;
  g.cameras.mode = 'seat';
  g.conditions.setWeather('rain', true);
  g.frame(1 / 60);
  const { 'wet glass': glass, rain, splashes, drips, spray } = t.meshes();
  const others = [rain, splashes, drips, spray];
  const masks = others.map((o) => o.layers.mask);
  others.forEach((o) => o.layers.disableAll()); // they are somewhere else in the next picture
  const film = new THREE.DataTexture(new Uint8Array([0, 0, 128, 0]), 1, 1); // as thick as right after a wiper, everywhere, and without a drop
  film.needsUpdate = true;
  const own = glass.onBeforeRender;
  glass.onBeforeRender = (gl, scene, camera) => {
    own(gl, scene, camera);
    const { uniforms } = glass.material;
    uniforms.water.value = film;
    uniforms.wetness.value.set(0, 0);
    glass.material.uniformsNeedUpdate = true;
  };
  const { target } = g.renderer;
  const { width, height } = target;
  // three pixels wide, a hundred times as bright as white paper in the sun
  const [x, y] = [Math.round(0.52 * width), Math.round(0.64 * height)];
  const at = (px, size) => (2 * px) / size - 1;
  const lamp = new THREE.Mesh(new THREE.PlaneGeometry(3 / width * 2, 3 / height * 2).translate(at(x + 0.5, width), at(y + 0.5, height), 0), new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    vertexShader: 'void main() { gl_Position = vec4(position, 1.0); }', fragmentShader: 'void main() { gl_FragColor = vec4(200.0, 80.0, 4.0, 1.0); }',
  }));
  Object.assign(lamp, { frustumCulled: false, renderOrder: 20 });
  g.scene.add(lamp);
  const reach = Math.round(0.13 * height);
  const light = (on) => {
    lamp.visible = on;
    g.renderer.render(g.scene, g.camera);
    const all = new Uint16Array((2 * reach + 1) ** 2 * 4);
    g.renderer.gl.readRenderTargetPixels(g.renderer.target, x - reach, y - reach, 2 * reach + 1, 2 * reach + 1, all);
    return Float32Array.from(all, t.half);
  };
  const [lit, dark] = [light(true), light(false)];
  g.scene.remove(lamp);
  glass.onBeforeRender = own;
  others.forEach((o, k) => { o.layers.mask = masks[k]; });
  const side = 2 * reach + 1;
  const more = (i, j, c) => lit[(j * side + i) * 4 + c] - dark[(j * side + i) * 4 + c];
  const isLamp = (i, j) => Math.max(Math.abs(i - reach), Math.abs(j - reach)) <= 3;
  let [most, bends, hue, seen] = [0, 0, 0, 0];
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) if (!isLamp(i, j)) most = Math.max(most, more(i, j, 0));
  for (let j = 1; j < side - 1; j++) {
    for (let i = 1; i < side - 1; i++) {
      if ([[i - 1, j], [i, j], [i + 1, j], [i, j - 1], [i, j + 1]].some(([a, b]) => isLamp(a, b))) continue;
      const here = 2 * more(i, j, 0);
      bends = Math.max(bends, Math.abs(more(i - 1, j, 0) + more(i + 1, j, 0) - here) / most, Math.abs(more(i, j - 1, 0) + more(i, j + 1, 0) - here) / most);
      if (more(i, j, 0) < 0.1 * most) continue;
      seen++;
      hue = Math.max(hue, Math.abs(more(i, j, 1) / more(i, j, 0) / 0.4 - 1));
    }
  }
  return { most, bends, hue, seen, pixels: [width, height] };`);
check(`behind a film of water an amber lamp has an amber halo (${round(100 * halo.hue)}% off, ${halo.seen} pixels) without edges (the light bends by ${halo.bends.toFixed(3)})`,
  halo.seen > 60 && halo.hue < HALO.hue && halo.bends < HALO.bends, halo);

// ---------------------------------------------------------------- water out of a puddle
const fans = await trial(`
  const { THREE } = t;
  const { 'sheets of water': water } = t.meshes();
  const { effects: { sheets }, vehicle, section: { road }, origin } = g;
  g.simulate = () => {}; // the car stands beside all this
  const from = arg + 60;
  const wheels = [[-0.8, 1.4], [0.8, 1.4], [-0.8, -1.4], [0.8, -1.4]]; // to the right, and ahead
  const speed = 22.4;
  let [s, seconds] = [from, 0];
  const place = (d, ahead, up) => { const p = road.offset(s + ahead, d); return { x: p.x, y: road.height(s + ahead, d) + up, z: p.z }; };
  const drive = (time, deep) => {
    for (let k = 0; k < Math.round(time * 60); k++) {
      s += speed / 60;
      const tyres = wheels.map(([d, ahead]) => ({ ...place(d, ahead, 0), touching: true, surface: 'asphalt', width: 0.215, load: 4000, speed, slide: 0, wet: 1, water: deep, lifted: 0 }));
      sheets.update({ tyres, bodies: [] }, 1 / 60);
    }
  };
  const camera = g.camera.clone();
  const look = (eye, to) => {
    const local = ({ x, y, z }) => new THREE.Vector3(origin.toLocalX(x), y, origin.toLocalZ(z));
    camera.fov = 55;
    camera.updateProjectionMatrix();
    camera.position.copy(local(place(...eye)));
    camera.up.set(0, 1, 0);
    camera.lookAt(local(place(...to)));
    camera.updateMatrixWorld(true);
    const seen = t.picture(camera, [water]);
    // how bright it is, without what is behind it: the page is black there, but for the sky
    water.visible = false;
    const without = t.picture(camera, [water]);
    water.visible = true;
    return seen.map((v, k) => (k % 4 === 1 ? Math.max(0, v - without[k]) : 0));
  };
  /** From behind, a little above the roof. */
  const behind = () => look([0, -7.7, 2.7], [0, 0.2, 1.7]);
  const [w, h] = t.size();
  /** Where a place beside the car is on the page, pixels from below. */
  const page = (d, ahead) => {
    const { x, y, z } = place(d, ahead, 0);
    const at = new THREE.Vector3(origin.toLocalX(x), y, origin.toLocalZ(z)).project(camera);
    return [(0.5 + 0.5 * at.x) * w, (0.5 + 0.5 * at.y) * h];
  };
  const mean = (px, [x0, x1], [y0, y1]) => {
    let [sum, n] = [0, 0];
    for (let y = Math.max(0, Math.round(y0)); y < y1; y++) for (let x = Math.round(x0); x < x1; x++, n++) sum += px[(y * w + x) * 4 + 1];
    return sum / Math.max(n, 1);
  };
  drive(1, 4);
  const one = behind();
  const rows = [page(0, -4.6)[1], page(0, -2.6)[1]];
  const between = mean(one, [page(-0.45, -2.6)[0], page(0.45, -2.6)[0]], rows);
  const beside = [[-2.2, -1.1], [1.1, 2.2]].map((d) => mean(one, d.map((v) => page(v, -2.6)[0]), rows));
  drive(0.5, 4);
  const other = behind();
  let [both, either] = [0, 0];
  for (let k = 1; k < one.length; k += 4) { const [a, b] = [one[k] > 60, other[k] > 60]; both += a && b; either += a || b; }
  drive(0.3, 0);
  const total = (px) => px.reduce((sum, v) => sum + v, 0);
  const [full, falling] = [total(other), total(behind())];
  drive(0.4, 0);
  const shown = water.visible;
  sheets.jump();
  delete g.simulate;
  return { between, beside, same: both / either, covered: either / (w * h), falling: falling / full, shown };`, PLACE);
check(`tires throw the water of a puddle to both sides (${fans.beside.map(round).join(' and ')} of 255) and none of it between the wheels (${fans.between.toFixed(1)})`,
  Math.min(...fans.beside) > 20 && fans.between < FANS.between * Math.min(...fans.beside), fans);
check(`it looks different at every moment (${round(100 * fans.same)}% of what is white was white half a second before) and has fallen down soon after the puddle`,
  fans.covered > 0.03 && fans.same < FANS.same && fans.falling < 0.6 && !fans.shown, fans);

// ---------------------------------------------------------------- the player picks another weather while it rains
const jump = await trial(`
  g.conditions.setWeather('rain', true);
  g.setAutodrive(true);
  t.run(4);
  g.frame(1 / 60);
  const shown = () => Object.values(t.meshes()).filter((o) => o.visible).map((o) => o.name);
  const [water, before] = [g.renderer.wetGlass.water.wet, shown()];
  g.conditions.setWeather('fog', true);
  g.frame(1 / 60);
  const after = shown();
  g.conditions.setWeather('rain', true);
  g.frame(1 / 60);
  g.setAutodrive(false);
  return { water, before, after, again: g.renderer.wetGlass.water.wet };`);
check(`the glass is wet as after long rain in the same frame in which the player picks rain (${round(jump.again * 100)}%), and dry in the frame in which he picks another weather`,
  jump.before.includes('wet glass') && jump.water > 0.5 && jump.again > 0.5 && jump.after.length === 0, jump);

// ---------------------------------------------------------------- what it costs the script
const cost = await trial(`
  g.setAutodrive(true);
  const times = [];
  let worst = { ms: 0, part: '' };
  const wrap = (object, name, part = name) => {
    const own = object[name];
    object[name] = function (...all) {
      const from = performance.now();
      try { return own.apply(this, all); } finally {
        const ms = performance.now() - from;
        times[times.length - 1] += ms;
        if (ms > worst.ms) worst = { ms, part };
      }
    };
    return () => { delete object[name]; if (object[name] !== own) object[name] = own; };
  };
  const { world, renderer: { wetGlass }, effects } = g;
  const parts = world.parts.filter((p) => ['rain', 'splashes', 'drips'].includes(p.mesh?.name));
  const undo = [
    ...parts.map((p) => wrap(p, 'update', p.mesh.name)), wrap(wetGlass, 'follow', 'glass'), wrap(wetGlass, 'prepare', 'painting the glass'),
    wrap(effects.spray, 'update', 'spray'), wrap(effects.sheets, 'update', 'sheets of water'), wrap(g.vehicle.glass.wipers, 'update', 'wipers'),
  ];
  t.unseen();
  for (let k = 0; k < 240; k++) { times.push(0); g.frame(1 / 60); if (k % 20 === 0) await new Promise((r) => setTimeout(r, 1)); }
  undo.forEach((f) => f());
  g.setAutodrive(false);
  times.sort((a, b) => a - b);
  return { usual: times[60], median: times[120], most: times.at(-1), worst, parts: parts.length };`);
const { usual, median, most, worst } = cost;
check(`the script works on it for ${usual.toFixed(2)} ms per frame in the calmer half of the frames (${median.toFixed(2)} in the middle, at most ${most.toFixed(1)}, `
  + `of which ${worst.ms.toFixed(1)} for ${worst.part})`, cost.parts === 3 && usual < SCRIPT, cost);

// ---------------------------------------------------------------- and it ends
const after = await trial(`
  g.conditions.setWeather('clear', true);
  g.cameras.mode = 'chase';
  t.run(62);
  g.frame(1 / 60);
  return Object.values(t.meshes()).filter((o) => o.visible).map((o) => o.name);`);
check('a minute after the rain nothing of it is drawn any more', after.length === 0, after);

checkConsole(problems);
await browser.close();
finish(server);
