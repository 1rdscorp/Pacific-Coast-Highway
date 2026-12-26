// Looks at the road in a real browser, dry and in rain: whether asphalt throws back as much light as measured roads do, whether puddles are drawn where the tires
// feel them, and seen in time in one's own headlights, whether hills, sky and lamps are mirrored in it, whether it is calm in the distance at 60 mph, whether the grass beside it goes over
// into the land on Low, and whether nothing has to be compiled when it begins to rain. Takes pictures.
//   node tests/e2e/road.mjs out-dir [quality ...]
import { mkdirSync } from 'node:fs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';

const [out, ...some] = process.argv.slice(2);
if (!out) throw new Error('Usage: node tests/e2e/road.mjs out-dir [quality ...]');
mkdirSync(out, { recursive: true });
const QUALITIES = some.length ? some : ['high', 'low'];
/** A straight road between a hillside on its left and the sea on its right, with a long puddle in the right wheel track of the lane by the sea. Meters along the route. */
const PLACE = 19402;
const [NOON, NIGHT] = [13, 23];
/** Share of light that asphalt throws back: fresh 0.05, worn 0.12 to 0.15 when it is dry; about half of that when it is wet. From above, water adds 2 or 3 hundredths. */
const DRY = [0.055, 0.15];
const WET = [0.025, 0.09];
/**
 * From one frame to the next a spot of the road in the distance may tremble by this share of its brightness, on average. Without smaller copies of its pictures for the
 * distance it trembles by 0.068, as it is by 0.034.
 */
const TREMBLES = 0.045;
/**
 * A wall as black as night beside the road: whoever looks at the road in front of it sees at most this share of the light that is mirrored there without the wall, no matter where on the page that
 * is. The page shows the wall itself only in one of two pictures.
 */
const WALL = 0.25;
/**
 * A lamp close to a wet road: by which share of its light the picture of it in the road may change from one frame to the next, and by which share a block of 2 x 2 pixels may differ from the
 * average of the one above and the one below it.
 */
const STREAK = { changes: 0.05, uneven: 0.2 };

/**
 * Puddles in one's own headlights, from 45 to 125 feet ahead of the driver: how much light comes back from them at most, compared with the wet road without them, and how bright they are on the page,
 * where the lit rain in front of them counts as well. Whoever does not think of it gets 1.03 and more. `zoom` makes the small page of this test as sharp as one of 1366 x 768.
 */
const PATCH = { from: 14, middle: 26, to: 38, light: 0.6, page: 0.93, zoom: 2.13 };
/**
 * A stretch where grass grows up to the asphalt on the left, for whoever goes south. In the light of the afternoon the strip that belongs to the road may differ from the land behind it by this share in
 * red, green and blue, and be so many times as blotchy. `own` and `land`: lines along the road that lie on the one and on the other, metres from the edge of the asphalt.
 */
const STRIP = { s: 21500, hour: 17, own: [0.6, 1, 1.4, 1.8], land: [3.8, 4.4, 5], differs: 0.22, blotchy: 1.5 };

const server = await serve();
const { browser, page, problems } = await open(server.url, { width: 640, height: 360, query: `manual&quality=${QUALITIES[0]}&vehicle=car&time=${NOON}&weather=clear` });

await page.evaluate(async () => {
  const g = window.pch;
  const { Puddles } = await import('/src/map/puddles.ts');
  const THREE = await import(performance.getEntriesByType('resource').find((r) => /\/deps\/three\.js/.test(r.name)).name);
  const paint = g.renderer.render.bind(g.renderer);
  const { gl } = g.renderer;
  const c = gl.getContext();
  const t = (window.trial = { paint });
  g.conditions.pace = 0; // the clock stands
  g.ui.playing();
  const { simulate } = g;
  const spot = ([s, d, up]) => {
    const p = g.section.road.offset(s, d);
    return { x: p.x, z: p.z, y: p.y + up };
  };
  const { wait } = window.inPage;
  /** Puts the camera over the road, looking at another place on it: meters along the route, to the right of its middle, and above it. */
  t.look = async (from, to) => {
    g.cameras.mode = 'fly';
    g.cameras.update = () => {};
    g.simulate = () => {};
    g.renderer.render = paint;
    await window.inPage.arrive({ aim: () => g.look(spot(from), spot(to)) });
    t.again(from, to, 2);
  };
  /** Turns the camera without painting anything. */
  t.point = (from, to) => g.look(spot(from), spot(to));
  t.again = (from, to, frames = 1) => {
    for (let k = 0; k < frames; k++) {
      g.look(spot(from), spot(to));
      g.frame(1 / 60);
    }
  };
  /** Rain that has long been falling, or a dry road. The road stays as wet as that. */
  t.weather = (name, puddles) => {
    g.conditions.setWeather(name, true);
    if (puddles !== undefined) g.conditions.puddles = puddles;
  };
  g.conditions.update = () => {}; // nothing changes by itself
  /** Light in the picture before it goes through the film curve, average red, green and blue of a box: middle and half size, 0 to 1 from the lower left corner. */
  const half = (h) => (h & 0x7c00 ? (1 + (h & 0x3ff) / 1024) * 2 ** (((h & 0x7c00) >> 10) - 15) : ((h & 0x3ff) / 1024) * 2 ** -14);
  t.light = ([x, y], [a, b]) => {
    const { target } = g.renderer;
    const [i, j] = [Math.max(0, Math.round((x - a) * target.width)), Math.max(0, Math.round((y - b) * target.height))];
    const [w, h] = [Math.max(1, Math.round(2 * a * target.width)), Math.max(1, Math.round(2 * b * target.height))];
    const px = new Uint16Array(w * h * 4);
    gl.readRenderTargetPixels(target, i, j, w, h, px);
    const sum = [0, 0, 0];
    for (let k = 0; k < px.length; k += 4) for (let n = 0; n < 3; n++) sum[n] += half(px[k + n]);
    return sum.map((v) => v / (w * h));
  };
  /** Where a place on the road is in the picture, 0 to 1 from the lower left corner. */
  t.where = (s, d) => {
    const p = spot([s, d, 0]);
    const at = g.camera.position.clone().set(g.origin.toLocalX(p.x), p.y, g.origin.toLocalZ(p.z)).project(g.camera);
    return [0.5 + 0.5 * at.x, 0.5 + 0.5 * at.y];
  };
  t.depth = (s, d, full) => Puddles.on(g.section.road).depth(s, d, full);
  /** Light that falls on the road: from the sun, as far as it is above the horizon, and from the sky. */
  t.falls = () => {
    const { sunlight, skylight, sunDirection } = g.world.ctx.atmosphere;
    return ['r', 'g', 'b'].map((k) => sunlight[k] * Math.max(0, sunDirection.y) + skylight[k]);
  };
  t.programs = () => gl.info.programs.map((p) => `${p.name} ${p.cacheKey}`);
  /** A strip of the picture as it is on the page, brightness 0 to 255. */
  t.strip = ([x0, y0], [x1, y1]) => {
    const [w, h] = [c.drawingBufferWidth, c.drawingBufferHeight];
    const [i, j, a, b] = [Math.round(x0 * w), Math.round(y0 * h), Math.round((x1 - x0) * w), Math.round((y1 - y0) * h)];
    const px = new Uint8Array(a * b * 4);
    c.readPixels(i, j, a, b, c.RGBA, c.UNSIGNED_BYTE, px);
    return Array.from({ length: a * b }, (_, k) => 0.2126 * px[k * 4] + 0.7152 * px[k * 4 + 1] + 0.0722 * px[k * 4 + 2]);
  };
  /** The page as it is now: brightness 0 to 255 at any place on it, over 3 x 3 pixels. */
  t.page = () => {
    const [w, h] = [c.drawingBufferWidth, c.drawingBufferHeight];
    const px = new Uint8Array(w * h * 4);
    c.readPixels(0, 0, w, h, c.RGBA, c.UNSIGNED_BYTE, px);
    return ([x, y]) => {
      const [i, j] = [Math.floor(x * w), Math.floor(y * h)];
      let sum = 0;
      for (const b of [-1, 0, 1]) for (const a of [-1, 0, 1]) { const k = ((j + b) * w + i + a) * 4; sum += 0.2126 * px[k] + 0.7152 * px[k + 1] + 0.0722 * px[k + 2]; }
      return sum / 9;
    };
  };
  /** What the second coat of the wet road adds to a part of the picture, in a frame like the last one: red, green and blue of every pixel, row by row from below. */
  t.mirrored = (from, to, [x0, y0], [x1, y1]) => {
    const { target } = g.renderer;
    const [i, j] = [Math.round((x0 * target.width) / 2) * 2, Math.round((y0 * target.height) / 2) * 2];
    const [w, h] = [Math.round(((x1 - x0) * target.width) / 2) * 2, Math.round(((y1 - y0) * target.height) / 2) * 2];
    const coats = [];
    g.world.road.group.traverse((o) => { if (/mirrored$/.test(o.name)) coats.push(o); });
    const light = () => {
      t.again(from, to);
      const px = new Uint16Array(w * h * 4);
      gl.readRenderTargetPixels(target, i, j, w, h, px);
      return Float32Array.from(px, half);
    };
    const all = light();
    const masks = coats.map((o) => o.layers.mask);
    coats.forEach((o) => o.layers.disableAll());
    const without = light();
    coats.forEach((o, k) => { o.layers.mask = masks[k]; });
    return { w, h, px: all.map((v, k) => v - without[k]) };
  };
  /** Puts up a flat thing that shines by itself: its four corners in the way of `spot`, and its light. */
  t.putUp = (corners, light) => {
    const shape = new THREE.BufferGeometry();
    const place = (k) => { const { x, y, z } = spot(corners[k]); return [g.origin.toLocalX(x), y, g.origin.toLocalZ(z)]; };
    shape.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap(place), 3));
    const mesh = new THREE.Mesh(shape, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, vertexShader: 'void main() { gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: `void main() { gl_FragColor = vec4(vec3(${light.toFixed(3)}), 1.0); }`,
    }));
    mesh.frustumCulled = false;
    g.scene.add(mesh);
    return mesh;
  };
  t.takeAway = (mesh) => { g.scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); };
  /** The car stands on the road again, and everything about it works. */
  t.wake = () => { g.simulate = simulate; };
  t.drive = async (s) => {
    delete g.cameras.update;
    t.wake();
    g.cameras.mode = 'chase';
    g.goTo(s, 1);
    g.renderer.render = () => {};
    for (let k = 0, calm = 0; calm < 10; k++) {
      g.frame(1 / 60);
      calm = g.state === 'driving' && g.world.built && !g.world.settling && !g.ui.blocking ? calm + 1 : 0;
      await wait(3);
    }
    g.renderer.render = paint;
  };
});
const trial = (code, arg) => page.evaluate(([code, arg]) => new Function('g', 't', 'arg', `return (async () => { ${code} })()`)(window.pch, window.trial, arg), [code, arg]);
const picture = (name) => page.screenshot({ path: `${out}/${name}.png` });
const grey = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const AHEAD = [[PLACE, 1.75, 1.2], [PLACE + 14, 1.75, 0.4]];

for (const quality of QUALITIES) {
  await trial('g.setQuality(arg[0]); t.weather("clear"); g.conditions.setTime(arg[1]); await t.drive(arg[2] + 150); for (let k = 0; k < 5; k++) g.frame(1 / 60);', [quality, NOON, PLACE]);
  await trial('await t.look([arg, 1.75, 2.4], [arg + 0.4, 1.75, 0]);', PLACE);
  const programs = await trial('return t.programs();');
  // drops that fall past the camera are no fault of the road
  await trial('g.scene.traverse((o) => { if (["rain", "splashes", "drips", "spray"].includes(o.name)) o.layers.disableAll(); });');

  // ------------------------------------------------ how bright it is, seen from above
  const share = (light, falls) => (Math.PI * grey(light)) / grey(falls);
  const dry = await trial('return [t.light([0.5, 0.5], [0.3, 0.4]), t.falls()];');
  await picture(`${quality}-dry-from-above`);
  await trial('t.weather("rain", 0); t.again([arg, 1.75, 2.4], [arg + 0.4, 1.75, 0], 3);', PLACE);
  const wet = await trial('return [t.light([0.5, 0.5], [0.3, 0.4]), t.falls()];');
  await picture(`${quality}-wet-from-above`);
  const [dryShare, wetShare] = [share(...dry), share(...wet)];
  check(`${quality}: dry asphalt throws back ${dryShare.toFixed(3)} of the light (${DRY.join(' to ')})`, dryShare > DRY[0] && dryShare < DRY[1]);
  check(`${quality}: wet asphalt ${wetShare.toFixed(3)} (${WET.join(' to ')}), ${(wetShare / dryShare).toFixed(2)} times as much as dry`,
    wetShare > WET[0] && wetShare < WET[1] && wetShare < 0.8 * dryShare);

  // ------------------------------------------------ puddles: what changes in the picture when the hollows fill, and what the tires know
  await trial('t.weather("rain", 0); await t.look(arg[0], arg[1]);', AHEAD);
  const GRID = `
    const list = [];
    for (let s = arg + 8; s < arg + 34; s += 1.5) for (const d of [-2.57, -1.75, -0.93, 0.93, 1.75, 2.57]) list.push([s, d]);
    return list.map(([s, d]) => ({ s, d, mm: t.depth(s, d, 0.75), light: t.light(t.where(s, d), [0.006, 0.006]) }));`;
  const before = await trial(GRID, PLACE);
  await picture(`${quality}-rain-no-puddles`);
  await trial('t.weather("rain", 0.75); t.again(arg[0], arg[1], 3);', AHEAD);
  const after = await trial(GRID, PLACE);
  await picture(`${quality}-rain`);
  const changed = after.map(({ s, d, mm, light }, k) => ({ s, d, mm, by: Math.abs(grey(light) / grey(before[k].light) - 1) }));
  const deep = changed.filter(({ mm }) => mm > 2), none = changed.filter(({ s, d, mm }) => mm === 0 && !changed.some((q) => q.mm > 0 && Math.hypot(q.s - s, q.d - d) < 1.6));
  check(`${quality}: every puddle deeper than 2 mm shows (${deep.length} spots)`, deep.length > 5 && deep.filter(({ by }) => by > 0.12).length >= 0.85 * deep.length, deep);
  check(`${quality}: and there are none where the tires feel none (${none.length} spots)`,
    none.length > 10 && none.filter(({ by }) => by < 0.12).length >= 0.9 * none.length, none);

  // ------------------------------------------------ what is mirrored
  const lanes = await trial(`
    const rows = [16, 20, 24, 28];
    const mean = (d) => rows.reduce((sum, m) => sum + t.light(t.where(arg + m, d), [0.008, 0.006])[1], 0) / rows.length;
    const lit = [mean(-3), mean(3)];
    const coats = [];
    g.world.road.group.traverse((o) => { if (/mirrored$/.test(o.name) && o.visible) coats.push(o); });
    return { lit, coats: coats.length };`, PLACE);
  if (quality !== 'low') {
    check(`${quality}: the hill darkens the lane beside it: ${(lanes.lit[0] / lanes.lit[1]).toFixed(2)} times as bright as the one by the sea`,
      lanes.lit[0] < 0.85 * lanes.lit[1], lanes);
    check(`${quality}: only the pieces close by have a second coat (${lanes.coats})`, lanes.coats > 0 && lanes.coats <= 6);
  }
  if (quality !== 'low') {
    // a black wall that ends far above the page, along the left side of the road. In the second picture the road in front of it is at the left rim of the page, and the wall beyond that
    const rim = await trial(`
      const from = arg + 12; // past a sign, which is mirrored here as well
      const [eye, foot] = [[from, 1.75, 2.4], [from + 4.2, -2.2]];
      const wall = [[from - 15, -7.5, -3], [from + 90, -7.5, -3], [from + 90, -7.5, 40], [from - 15, -7.5, 40]];
      const turned = []; // the place that has to be in the middle of the page so that the foot of the wall is where it should be
      for (const share of [0.5, 0.012]) {
        let to = null;
        for (let angle = -1.2; angle < 1.2 && !to; angle += 0.004) {
          const at = [from + 6 * Math.cos(angle), 1.75 + 6 * Math.sin(angle), 0.9];
          t.point(eye, at);
          const [x, y] = t.where(...foot);
          if (y > 0 && y < 1 && x > 0 && x < share + 0.004) to = at;
        }
        turned.push(to);
      }
      const list = [];
      for (const up of [false, true]) {
        const mesh = up ? t.putUp(wall, 0) : null;
        for (const to of turned) {
          t.again(eye, to, 2);
          const [x, y] = t.where(...foot);
          const { px, w, h } = t.mirrored(eye, to, [Math.max(0, x - 0.012), y - 0.012], [x + 0.012, y + 0.012]);
          let sum = 0;
          for (let k = 1; k < px.length; k += 4) sum += px[k];
          list.push({ x, y, light: sum / (w * h) });
        }
        if (mesh) t.takeAway(mesh);
      }
      return list;`, PLACE);
    const [open, openRim, shut, shutRim] = rim.map(({ light }) => light);
    check(`${quality}: a black wall is mirrored in the middle of the page (${(100 * shut / open).toFixed(0)}% of the light is left) and at its rim, where one does not see the wall itself (${
      (100 * shutRim / openRim).toFixed(0)}%)`, shut < WALL * open && shutRim < WALL * openRim && rim[1].x < 0.02 && Math.abs(rim[0].x - 0.5) < 0.01, rim);
  }
  const dryLane = await trial(`
    t.weather('clear'); t.again(arg[1][0], arg[1][1], 3);
    const coats = g.world.road.group.children.filter((o) => /mirrored$/.test(o.name) && o.visible).length;
    return { light: t.light(t.where(arg[0] + 24, 1.75), [0.02, 0.01])[1] / t.falls()[1], coats };`, [PLACE, AHEAD]);
  await picture(`${quality}-dry`);
  const wetLane = await trial(`
    t.weather('rain', 0.75); t.again(arg[1][0], arg[1][1], 3);
    return t.light(t.where(arg[0] + 24, 1.75), [0.02, 0.01])[1] / t.falls()[1];`, [PLACE, AHEAD]);
  check(`${quality}: at a flat angle a wet road shines: ${(wetLane / dryLane.light).toFixed(1)} times as bright as a dry one in the same light`,
    wetLane > 1.2 * dryLane.light);
  check(`${quality}: a dry road has no second coat`, dryLane.coats === 0, dryLane);

  // ------------------------------------------------ calm in the distance, at 60 mph from the hood
  for (const weather of ['clear', 'rain']) {
    const trembles = await trial(`
      t.weather(arg[1], arg[1] === 'rain' ? 0.75 : 0);
      const frames = [];
      for (let k = 0; k < 9; k++) {
        const s = arg[0] + (k * 26.8) / 60;
        t.again([s, 1.75, 1.1], [s + 40, 1.75, 0.3]);
        const [[, low], [, high]] = [t.where(s + 30, 0), t.where(s + 130, 0)];
        if (!frames.length) t.box = [[0.42, low], [0.6, high]];
        frames.push(t.strip(...t.box));
      }
      let [sum, all] = [0, 0];
      for (let k = 1; k + 1 < frames.length; k++) frames[k].forEach((v, i) => { sum += Math.abs(v - (frames[k - 1][i] + frames[k + 1][i]) / 2); all += v; });
      return { share: sum / all, pixels: frames[0].length };`, [PLACE, weather]);
    check(`${quality}: the road 30 to 130 m ahead trembles by ${(100 * trembles.share).toFixed(1)}% from frame to frame at 60 mph, ${weather === 'rain' ? 'wet' : 'dry'}`,
      trembles.pixels > 300 && trembles.share < TREMBLES, trembles);
  }

  // ------------------------------------------------ brake lamps at night, seen by whoever drives behind: a wet road draws them out towards the eye
  const RED = `
    const { present } = Object.getPrototypeOf(g.vehicle);
    g.vehicle.present = (...all) => { present.apply(g.vehicle, all); for (const { lamps } of g.vehicle.bodies) lamps.brake = true; };
    t.wake();
    const { s, d } = g.where();
    t.again([s - 10, d, 2.2], [s - 1, d, 0.3], 8);
    delete g.vehicle.present;
    const [r, green] = t.light(t.where(s - 4.4, d), [0.05, 0.02]);
    return r - green;`;
  await trial('t.weather("clear"); g.conditions.setTime(arg);', NIGHT);
  const redDry = await trial(RED);
  await picture(`${quality}-night-dry`);
  await trial('t.weather("rain", 0.75);');
  const redWet = await trial(RED);
  await picture(`${quality}-night-rain`);
  check(`${quality}: brake lamps are drawn out on the wet road, ${(redWet / redDry).toFixed(1)} times as red as on a dry one`,
    redWet > 1.5 * redDry && redDry > 0, { redDry, redWet });

  // ------------------------------------------------ puddles in one's own headlights, from the driver's eyes: the same road without them and with them
  await trial('await t.drive(arg - 14);', PLACE);
  const AT_NIGHT = `
    const [full, { from, to, zoom }] = arg;
    t.weather('rain', full);
    const { s } = g.where();
    const [eye, look] = [[s, 1.4, 1.2], [s + 25, 1.75, 0.3]];
    g.cameras.mode = 'fly';
    g.cameras.update = () => {};
    g.simulate = () => {};
    g.renderer.render = () => {}; // while the lamps come on
    g.camera.zoom = zoom;
    g.camera.updateProjectionMatrix();
    t.again(eye, look, 40);
    g.renderer.render = t.paint;
    t.again(eye, look, 2);
    const page = t.page(), list = [];
    for (let ahead = from; ahead < to; ahead++) for (let d = 0.5; d < 3.3; d += 0.3) {
      const at = t.where(s + ahead, d);
      list.push({ ahead, mm: t.depth(s + ahead, d, 0.75), page: page(at), light: t.light(at, [0.002, 0.002])[1] });
    }
    return list;`;
  const [empty, full] = [await trial(AT_NIGHT, [0, PATCH]), await trial(AT_NIGHT, [0.75, PATCH])];
  await picture(`${quality}-night-puddles`);
  await trial('g.camera.zoom = 1; g.camera.updateProjectionMatrix();');
  /** On average how much of the light and of the brightness on the page is left at these spots when the hollows are full. */
  const left = (wanted) => {
    const some = full.flatMap((spot, k) => (wanted(spot) ? [{ light: spot.light / empty[k].light, page: spot.page / empty[k].page }] : []));
    return { spots: some.length, light: some.reduce((sum, { light }) => sum + light, 0) / some.length, page: some.reduce((sum, { page }) => sum + page, 0) / some.length };
  };
  const [near, further, dryRoad] = [
    left(({ mm, ahead }) => mm > 2 && ahead < PATCH.middle), left(({ mm, ahead }) => mm > 2 && ahead >= PATCH.middle), left(({ mm }) => mm === 0),
  ];
  const told = ({ light, page }) => `${light.toFixed(2)} of the light and ${page.toFixed(2)} of the brightness on the page`;
  check(`${quality}: puddles are dark patches in one's own headlights: ${told(near)} from ${PATCH.from} to ${PATCH.middle} m ahead, ${told(further)} from there to ${PATCH.to} m, and ${told(dryRoad)} beside them`,
    [near, further].every(({ spots, light, page }) => spots >= 5 && light < PATCH.light && page < PATCH.page) && Math.abs(dryRoad.page - 1) < 0.05, { near, further, dryRoad });

  // ------------------------------------------------ a headlight close by, seen from beside the car: one streak, and not another blotch of dots in every frame
  if (quality !== 'low') {
    const streak = await trial(`
      t.weather('rain', 0.4);
      const [eye, to] = [[arg, 1.75, 1.7], [arg + 8, -1.4, 0.3]];
      const things = [
        t.putUp([[arg + 9, -4, 0.2], [arg + 9, 0.5, 0.2], [arg + 9, 0.5, 1.1], [arg + 9, -4, 1.1]], 0.002), // the car
        t.putUp([[arg + 8.98, -1.6, 0.62], [arg + 8.98, -1.2, 0.62], [arg + 8.98, -1.2, 0.67], [arg + 8.98, -1.6, 0.67]], 30), // and its lamp
      ];
      t.again(eye, to, 2);
      const [[x, foot]] = [t.where(arg + 9, -1.4)];
      const box = [[x - 0.05, Math.max(0, foot - 0.4)], [x + 0.05, foot]];
      const [one, other] = [t.mirrored(eye, to, ...box), t.mirrored(eye, to, ...box)];
      things.forEach(t.takeAway);
      const { w, h } = one;
      const block = (i, j) => [0, 1, w, w + 1].reduce((sum, k) => sum + one.px[((2 * j) * w + 2 * i + k) * 4 + 1], 0);
      let [sum, changes, uneven] = [0, 0, 0];
      for (let k = 1; k < one.px.length; k += 4) { sum += one.px[k]; changes += Math.abs(one.px[k] - other.px[k]); }
      for (let j = 1; j < h / 2 - 1; j++) for (let i = 0; i < w / 2; i++) uneven += Math.abs(block(i, j) - (block(i, j - 1) + block(i, j + 1)) / 2);
      return { brightest: Math.max(...one.px.filter((_, k) => k % 4 === 1)), average: sum / (w * h), changes: changes / sum, uneven: uneven / sum, w, h };`, PLACE);
    check(`${quality}: a headlight is mirrored as an even streak: between neighbors it differs by ${(100 * streak.uneven).toFixed(0)}%, and from frame to frame by ${(100 * streak.changes).toFixed(0)}%`,
      streak.brightest > 4 * streak.average && streak.uneven < STREAK.uneven && streak.changes < STREAK.changes, streak);
  }

  // ------------------------------------------------ grass beside the asphalt, and the land behind it: Medium and High paint both with the same scans, Low with one grain
  if (quality === 'low') {
    const [own, land] = await trial(`
      const { s, hour, own, land } = arg;
      t.weather('clear', 0);
      g.conditions.setTime(hour);
      const [eye, to] = [[s, -1, 3.4], [s - 11, -7.5, 0]];
      await t.look(eye, to);
      const { group } = g.world.plants.main;
      group.visible = false;
      t.again(eye, to, 2);
      const along = Array.from({ length: 34 }, (_, k) => s - 4 - k / 2);
      const looks = (lines) => {
        const all = lines.map((past) => along.map((at) => t.light(t.where(at, -g.section.road.edge(at, -1) - past), [0.004, 0.004])));
        const mean = (list) => [0, 1, 2].map((k) => list.reduce((sum, light) => sum + light[k], 0) / list.length);
        const uneven = all.map((line) => { const [, middle] = mean(line); return Math.sqrt(line.reduce((sum, [, green]) => sum + (green / middle - 1) ** 2, 0) / line.length); });
        return { colour: mean(all.flat()), blotchy: uneven.reduce((a, b) => a + b) / uneven.length };
      };
      const both = [looks(own), looks(land)];
      group.visible = true;
      return both;`, STRIP);
    await picture('low-grass-beside-the-road');
    const off = Math.max(...own.colour.map((v, k) => Math.abs(v / land.colour[k] - 1)));
    check(`low: grass beside the asphalt goes over into the land: its color is off by ${(100 * off).toFixed(0)}%, and it is ${(own.blotchy / land.blotchy).toFixed(1)} times as blotchy`,
      off < STRIP.differs && own.blotchy < STRIP.blotchy * land.blotchy, { own, land });
  }

  const added = await trial('return t.programs().filter((key) => !arg.includes(key)).map((key) => key.slice(0, 60));', programs);
  check(`${quality}: nothing is compiled when it begins to rain, by day or by night`, added.length === 0, added);
}
checkConsole(problems);
await browser.close();
finish(server);
