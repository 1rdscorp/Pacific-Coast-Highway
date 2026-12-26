// Looks at the plants in a real browser: whether their pictures arrive on the graphics card the right way up and with thin blades in every size, whether all of their shaders are
// there from the start, also those of kinds that come into view later, and whether plants change bit by bit while one drives past at 60 mph, without any of them popping up or
// changing its shape at once, or being full of holes meanwhile. Whether those between the eye and the sun are more than black shapes. And whether they make room for a car that has left the road: no leaves
// may hang inside its cabin. Takes pictures.
//   node tests/e2e/plants.mjs out-dir [low|medium|high]
import { mkdirSync, writeFileSync } from 'node:fs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';

const [out, quality = 'high'] = process.argv.slice(2);
if (!out) throw new Error('Usage: node tests/e2e/plants.mjs out-dir [low|medium|high]');
mkdirSync(out, { recursive: true });
/** Beside the road, looking at bushes and grass on the bank: metres along the road, to its right, and above the ground. */
const VIEW = { from: [13806, -1.6, 1.3], to: [13840, -9, 0.6] };
/** How far one gets at 60 mph in one frame, metres, and how many frames are looked at. */
const STEP = 0.45;
const FRAMES = 24;
/** A pixel has changed when it is so much brighter or darker than in the frame before, of 255. At most this share of them may change in one frame, and at most so many times the usual share. */
const CHANGED = 20;
const MOST = 0.012;
const BURST = 4;
/** Share of the picture that leaves may cover inside of a car that stands in a bush: single tips that reach in down at the floor. Without making room for it there would be so much at least. */
const INSIDE = { most: 0.005, without: 0.25 };

/**
 * How bright the darkest tenth of a bush is on the side in the shade, compared with the darkest tenth of the sunny side: at least so much. Without the sunlight that wanders from leaf to leaf it is 0.36 at
 * most.
 */
const SHADE = 0.42;
/** How many bushes are looked at for that, from so many metres away. */
const BUSHES = { many: 3, away: 7 };

const server = await serve();
const { browser, page, problems } = await open(server.url, { width: 640, height: 360, query: `manual&quality=${quality}&vehicle=car&time=17&weather=clear` });

const pictures = await page.evaluate(async ({ from, to }) => {
  const g = window.pch;
  g.conditions.pace = 0;
  g.ui.playing();
  const { road } = g.section;
  const place = ([s, d, up]) => {
    const p = road.offset(s, d);
    return { x: p.x, z: p.z, y: Math.max(g.world.ctx.ground.height(p.x, p.z), 0) + up };
  };
  g.goTo(13800, 1);
  g.cameras.mode = 'fly';
  g.cameras.update = () => {};
  g.simulate = () => {};
  const { plants } = g.world;
  do await window.inPage.arrive({ aim: () => g.look(place(from), place(to)) }); while (!plants.ready);
  g.frame(0);
  const { gl } = g.renderer;
  const context = gl.getContext();
  const maps = new Map();
  for (const field of plants.main.group.children) for (const mesh of field.children) if (mesh.visible && mesh.material.map) maps.set(mesh.material.map, field.name);
  /** Share of solid pixels in each eighth of a picture, from its first row on. */
  const eighths = (data, w, h) => Array.from({ length: 8 }, (_, q) => {
    let [n, all] = [0, 0];
    for (let y = Math.floor((q * h) / 8); y < Math.floor(((q + 1) * h) / 8); y++) for (let x = 0; x < w; x++, all++) if (data[(y * w + x) * 4 + 3] >= 128) n++;
    return n / all;
  });
  const old = context.getParameter(context.FRAMEBUFFER_BINDING);
  const frame = context.createFramebuffer();
  context.bindFramebuffer(context.FRAMEBUFFER, frame);
  const found = [...maps].map(([map, name]) => {
    const off = [0, 1, 3].map((level) => {
      const { width, height, data } = map.mipmaps[level];
      context.framebufferTexture2D(context.FRAMEBUFFER, context.COLOR_ATTACHMENT0, context.TEXTURE_2D, gl.properties.get(map).__webglTexture, level);
      const seen = new Uint8Array(width * height * 4);
      context.readPixels(0, 0, width, height, context.RGBA, context.UNSIGNED_BYTE, seen);
      const [there, meant] = [eighths(seen, width, height), eighths(data, width, height)];
      return Math.max(...there.map((v, k) => Math.abs(v - meant[k])));
    });
    return { name, off: Math.max(...off) };
  });
  context.bindFramebuffer(context.FRAMEBUFFER, old);
  context.deleteFramebuffer(frame);
  return found;
}, VIEW);
check(`${pictures.length} pictures of leaves are on the graphics card as they were made, in every size`, pictures.length > 8 && pictures.every((p) => p.off < 0.02),
  pictures.filter((p) => p.off >= 0.02).map((p) => `${p.name} is off by ${p.off.toFixed(2)}`).join(', '));
await page.screenshot({ path: `${out}/bank.png` });

const shaders = await page.evaluate(() => {
  const g = window.pch;
  const programs = () => g.renderer.gl.info.programs.map((p) => p.cacheKey).filter((key) => key.includes('plant '));
  const before = programs();
  const models = g.world.plants.main.group.children.flatMap((field) => field.children);
  const shown = models.map((mesh) => mesh.visible);
  for (const mesh of models) mesh.visible = true;
  g.renderer.render(g.scene, g.camera);
  models.forEach((mesh, k) => (mesh.visible = shown[k]));
  return { all: before.length, models: models.length, late: programs().filter((key) => !before.includes(key)).map((key) => key.slice(key.indexOf('plant '), key.indexOf('plant ') + 70)) };
});
check(`${shaders.all} shaders for plants from the start, and no other when all ${shaders.models} models are drawn`, shaders.all > (quality === 'low' ? 1 : 3) && shaders.models > 30 && shaders.late.length === 0,
  shaders.late.join(', '));

// Paints nothing but the plants into a small picture, with several samples per pixel as in the game. Of each pixel: how bright it is, and how much of it is covered.
await page.evaluate(() => {
  const g = window.pch;
  const { scene, renderer: { gl, target } } = g;
  const picture = target.clone();
  picture.setSize(320, 180);
  const number = (half) => { const [e, m] = [(half >> 10) & 31, half & 1023]; return e ? 2 ** (e - 15) * (1 + m / 1024) : (m / 1024) * 2 ** -14; };
  window.plantsFrom = (camera) => {
    const { group } = g.world.plants.main;
    const hidden = [];
    scene.traverse((o) => { if (o.isMesh && o.visible && !group.getObjectById(o.id)) hidden.push(o); });
    for (const o of hidden) o.visible = false;
    const { autoUpdate } = gl.shadowMap;
    gl.shadowMap.autoUpdate = false;
    gl.setRenderTarget(picture);
    gl.setClearColor(0, 0);
    gl.clear();
    gl.render(scene, camera);
    const px = new Uint16Array(320 * 180 * 4);
    gl.readRenderTargetPixels(picture, 0, 0, 320, 180, px);
    gl.setRenderTarget(null);
    gl.shadowMap.autoUpdate = autoUpdate;
    for (const o of hidden) o.visible = true;
    return Array.from({ length: px.length / 4 }, (_, k) => {
      const [r, green, b, covered] = [0, 1, 2, 3].map((q) => number(px[4 * k + q]));
      return { light: 0.2126 * r + 0.7152 * green + 0.0722 * b, covered };
    });
  };
});

// Low has a single sample per pixel, and a pattern of holes instead.
const half = quality === 'low' ? null : await page.evaluate(() => {
  const g = window.pch;
  const { main } = g.world.plants;
  main.uniforms.uStands.value = 0;
  const whole = window.plantsFrom(g.camera);
  const shown = main.group.children.flatMap((field) => field.children).filter((mesh) => mesh.visible).map((mesh) => mesh.geometry.attributes.aShow);
  const own = shown.map(({ array }) => array.slice());
  const tell = (numbers) => shown.forEach((shows, k) => { shows.array.set(numbers(k)); shows.needsUpdate = true; });
  tell((k) => own[k].map((_, i) => [-1e5, 1e5, 2e5, 3e5][i % 4])); // every plant is half there, however far away it is
  const now = window.plantsFrom(g.camera);
  tell((k) => own[k]);
  const solid = whole.map(({ covered }, k) => [covered, now[k].covered]).filter(([covered]) => covered > 0.95);
  const share = (of) => solid.filter(([, covered]) => of(covered)).length / solid.length;
  return { models: shown.length, pixels: solid.length, holes: share((covered) => covered < 0.02), thinned: share((covered) => covered > 0.02 && covered < 0.8) };
});
if (half) check(`a plant that is half there covers a part of every pixel, and is no net of holes: ${(100 * half.holes).toFixed(1)}% holes, ${(100 * half.thinned).toFixed(0)}% see-through`,
  half.models > 10 && half.pixels > 5000 && half.holes < 0.03 && half.thinned > 0.5, half);

// The picture stays where it is, but the plants are told that the eye moves away from them: all that changes then is how much of them is there, and which model they wear.
// It moves back, because plants behind it would rightly be left out.
const { shares: steps, worst } = await page.evaluate(async ({ step, count, changed }) => {
  const g = window.pch;
  const { main } = g.world.plants;
  const gather = main.gather.bind(main);
  const eye = g.camera.clone();
  const way = g.camera.getWorldDirection(eye.position.clone()).setY(0).normalize();
  let gone = 0;
  main.gather = (camera, wait) => {
    eye.copy(camera);
    eye.position.copy(camera.position).addScaledVector(way, -gone);
    eye.updateMatrixWorld(true);
    gather(eye, wait);
  };
  g.conditions.now.wind = [0, 0];
  main.uniforms.uStands.value = 0; // no time passes here, so the plants do not find out by themselves that something moves
  const pen = new OffscreenCanvas(g.renderer.gl.domElement.width, g.renderer.gl.domElement.height).getContext('2d', { willReadFrequently: true });
  const look = () => {
    pen.drawImage(g.renderer.gl.domElement, 0, 0);
    return pen.getImageData(0, 0, pen.canvas.width, pen.canvas.height).data;
  };
  const paint = g.renderer.render;
  g.renderer.render = () => {}; // one kind of plant after the other is gathered for the new wind and place
  for (let k = 0; k < 30; k++) g.frame(0);
  g.renderer.render = paint;
  g.frame(0);
  let before = look();
  const shares = [];
  const page = () => g.renderer.gl.domElement.toDataURL('image/png');
  let last = page();
  let worst = [];
  for (let k = 0; k < count; k++) {
    gone += step;
    g.frame(0);
    const now = look();
    let n = 0;
    for (let q = 0; q < now.length; q += 4) if (Math.abs(now[q] - before[q]) > changed || Math.abs(now[q + 1] - before[q + 1]) > changed || Math.abs(now[q + 2] - before[q + 2]) > changed) n++;
    shares.push(n / (now.length / 4));
    before = now;
    const picture = page();
    if (shares.at(-1) === Math.max(...shares)) worst = [last, picture];
    last = picture;
  }
  main.gather = gather;
  return { shares, worst };
}, { step: STEP, count: FRAMES, changed: CHANGED });
worst.forEach((data, k) => writeFileSync(`${out}/worst-${k ? 'after' : 'before'}.png`, Buffer.from(data.split(',')[1], 'base64')));
const usual = [...steps].sort((a, b) => a - b)[Math.floor(steps.length / 2)];
const most = Math.max(...steps);
console.log(`     share of pixels that change in one frame: usually ${(100 * usual).toFixed(2)}%, at most ${(100 * most).toFixed(2)}%`);
check('at 60 mph plants come, go and change their shape bit by bit', most < MOST && most < Math.max(0.003, BURST * usual), steps.map((v) => (100 * v).toFixed(2)).join(' '));
await page.screenshot({ path: `${out}/further.png` });

// The tallest bushes around, seen from the side that lies in the shade and from the sunny one. Only what is about as far away as the bush is painted.
const sides = await page.evaluate(async ({ many, away }) => {
  const g = window.pch;
  const { SPECIES } = await import('/src/world/plants/species.ts');
  const { plants, ctx } = g.world;
  const [x, y0, z] = [g.origin.toMapX(g.camera.position.x), g.camera.position.y, g.origin.toMapZ(g.camera.position.z)];
  const ahead = g.camera.getWorldDirection(g.camera.position.clone());
  const bushes = [];
  for (const { x0, z0, groups } of plants.layers.find(({ name }) => name === 'scrub').squares.values()) {
    for (const name of ['coyoteBrush', 'coffeeberry']) for (let k = 0; k < (groups[name]?.count ?? 0); k++) {
      const [px, y, pz, size] = groups[name].place.subarray(4 * k, 4 * k + 4);
      if (Math.hypot(x0 + px - x, z0 + pz - z) < 40) bushes.push({ x: x0 + px, y, z: z0 + pz, tall: SPECIES[name].height * size });
    }
  }
  bushes.sort((a, b) => b.tall - a.tall);
  const { x: east, z: south } = ctx.atmosphere.sunDirection;
  const far = away / Math.hypot(east, south);
  const found = [];
  for (const { x: bx, y, z: bz, tall } of bushes.slice(0, many)) {
    const middle = { x: bx, y: y + tall / 2, z: bz };
    const light = async (way) => {
      const aim = () => g.look({ x: bx - way * far * east, y: middle.y + 0.8, z: bz - way * far * south }, middle);
      await window.inPage.unpainted(() => { for (let k = 0; k < 30; k++) { aim(); g.frame(1 / 60); } }); // every kind of plant is gathered for this place
      aim();
      g.frame(1 / 60);
      const camera = g.camera.clone();
      Object.assign(camera, { fov: (2 * Math.atan((0.55 * tall) / away) * 180) / Math.PI, near: away - 1.2, far: away + 1.2 });
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
      const seen = window.plantsFrom(camera).filter(({ covered }) => covered > 0.95).map((pixel) => pixel.light).sort((a, b) => a - b);
      return seen.length < 2000 ? NaN : seen[Math.floor(seen.length / 10)];
    };
    found.push({ tall, shade: await light(1), sunny: await light(-1) });
  }
  g.look({ x, y: y0, z }, { x: x + ahead.x, y: y0 + ahead.y, z: z + ahead.z }); // back to where the camera stood: what comes next looks for a bush around there
  g.frame(1 / 60);
  return found;
}, BUSHES);
const lit = sides.map(({ shade, sunny }) => shade / sunny);
check(`bushes between the eye and the sun are no black shapes: their darkest leaves throw back ${lit.map((v) => v.toFixed(2)).join(', ')} of the light of those on the sunny side`,
  lit.length === BUSHES.many && lit.every((v) => v > SHADE), sides);

// The car stands in the middle of the tallest bush around, which would grow where the driver sits. Only plants are painted, and only what is closer to his eyes than the bodywork.
const cabin = await page.evaluate(async () => {
  const g = window.pch;
  delete g.simulate;
  delete g.cameras.update;
  const { SPECIES } = await import('/src/world/plants/species.ts');
  const { plants } = g.world;
  const { x, z } = g.camera.position;
  let bush = { tall: 0 };
  for (const { x0, z0, groups } of plants.layers.find(({ name }) => name === 'scrub').squares.values()) {
    for (const [name, { count, place }] of Object.entries(groups)) for (let k = 0; k < count; k++) {
      const one = { name, x: x0 + place[4 * k], y: place[4 * k + 1], z: z0 + place[4 * k + 2], tall: SPECIES[name].height * place[4 * k + 3] };
      if (one.tall > bush.tall && Math.hypot(one.x - g.origin.toMapX(x), one.z - g.origin.toMapZ(z)) < 60) bush = one;
    }
  }
  const { vehicle } = g;
  g.cameras.mode = 'seat';
  const seat = vehicle.views.driver;
  vehicle.place(bush.x - seat.x + 0.3, bush.y, bush.z - seat.z, Math.PI, 0); // it looks along +z, and its left is +x
  g.simulate = () => { vehicle.afterStep(); vehicle.present(1, 0); };
  g.frame(1 / 60);
  g.cameras.snap();
  /** Share of the picture in which leaves are closer than so many metres, looking so far to the left and a little down. */
  const leaves = (turn, far) => {
    const camera = g.camera.clone();
    camera.rotateOnWorldAxis(camera.up, turn);
    camera.rotateX(-0.4);
    Object.assign(camera, { near: 0.05, far });
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    const all = window.plantsFrom(camera);
    return all.filter(({ covered }) => covered > 0).length / all.length;
  };
  const look = async () => {
    await window.inPage.unpainted(() => { for (let k = 0; k < 30; k++) g.frame(1 / 60); });
    g.frame(1 / 60);
    return { left: leaves(Math.PI / 2, vehicle.bodies[0].width / 2 - seat.x - 0.1), ahead: leaves(0, 0.8) }; // the floor is further away, and leaves may lie under it
  };
  const now = await look();
  const seen = g.renderer.gl.domElement.toDataURL('image/png');
  plants.vehicle = () => null; // nobody makes room
  const before = await look();
  plants.vehicle = () => vehicle;
  return { bush, now, before, picture: seen };
});
writeFileSync(`${out}/seat.png`, Buffer.from(cabin.picture.split(',')[1], 'base64'));
const share = ({ left, ahead }) => `${(100 * left).toFixed(1)}% to the left and ${(100 * ahead).toFixed(1)}% ahead`;
check(`in the middle of a bush of ${cabin.bush.tall.toFixed(1)} m leaves fill ${share(cabin.now)} of the view inside the car (without making room ${share(cabin.before)})`,
  Math.max(cabin.now.left, cabin.now.ahead) < INSIDE.most && Math.min(cabin.before.left, cabin.before.ahead) > INSIDE.without, cabin.bush);

checkConsole(problems);
await browser.close();
finish(server);
