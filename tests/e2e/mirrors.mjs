// Looks into the mirrors of the truck and of the car in a real browser: what they show and on which side, when they come and go, what they
// cost, and whether they survive a change of picture quality, window, vehicle and graphics card. Takes pictures.
//   node tests/e2e/mirrors.mjs out-dir
import { mkdirSync } from 'node:fs';
import { open, serve } from './harness.mjs';

const [out] = process.argv.slice(2);
if (!out) throw new Error('Usage: node tests/e2e/mirrors.mjs out-dir');
mkdirSync(out, { recursive: true });
const server = await serve();
const { browser, page, problems } = await open(server.url, {
  width: 1280, height: 720, query: `manual&quality=${process.env.Q ?? 'low'}&vehicle=truck-full`, ui: true,
});
page.setDefaultTimeout(60000);
let failed = 0;
const check = (what, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok || detail === '' ? '' : `: ${JSON.stringify(detail)}`}`);
};
const picture = (name) => page.screenshot({ path: `${out}/${name}.png` });
/** Without the panels only the small mirrors on the hood are left, which show the wide pictures. */
const onlyForHood = (frames) => frames.every((f) => f.painted.length <= 1 && f.painted.every((name) => name.endsWith('_wide')));
const live = (frames) => frames.some((f) => f.painted.length > 0);

await page.evaluate(async () => {
  Object.assign((await import('/src/world/plants/species.ts')).DRAWING, { budgetMs: 500, hurryMs: 500 });
  const three = performance.getEntriesByType('resource').find((r) => /\/deps\/three\.js/.test(r.name)).name;
  const THREE = await import(three);
  const g = window.pch;
  const { gl } = g.renderer;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const t = (window.trial = { THREE });

  /** Runs frames without drawing until the land is there and nothing covers the view, then draws a few. */
  t.settle = async (draw = 6) => {
    g.renderer.render = () => {}; // drawing is slow here
    for (let k = 0, since = performance.now(); k < 25 || g.state !== 'driving' || g.ui.blocking || !g.world.built; k++) {
      if (performance.now() - since > 180000) throw new Error('The land has not arrived after three minutes');
      g.frame(1 / 60);
      await wait(4);
    }
    delete g.renderer.render;
    for (let k = 0; k < draw; k++) g.frame(1 / 60);
  };
  t.go = async (s, way, view = 'hood') => {
    g.resume();
    g.goTo(s, way);
    g.cameras.mode = view;
    await t.settle();
  };
  /** Plays for so many seconds, and draws only the last few frames. `until` ends it earlier. */
  t.play = (seconds, until = () => false) => {
    let k = 0;
    for (; k < seconds * 60 && !until(); k++) {
      g.input.driving = true;
      g.simulate(1 / 60);
    }
    for (let j = 0; j < 6; j++) g.frame(1 / 60);
    return k / 60;
  };

  /** A place in the frame of the tractor: metres to its left, above the road and behind the kingpin. */
  t.at = (left, up, back) => {
    const { object, restHeight } = g.vehicle.bodies[0];
    const plate = g.vehicle.trailer.object.localToWorld(g.vehicle.trailer.pin.clone());
    object.updateMatrixWorld(true);
    const ahead = object.worldToLocal(plate).z;
    return object.localToWorld(new THREE.Vector3(left, up - restHeight, ahead - back));
  };
  t.things = [];
  /** Puts a glowing ball somewhere in the scene, or at a place on the tractor. */
  t.put = (colour, position, radius) => {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(radius, 16, 12), new THREE.MeshBasicMaterial({ color: colour, fog: false }));
    ball.position.copy(position);
    g.scene.add(ball);
    t.things.push(ball);
  };
  t.ball = (colour, left, up, back, radius = 0.45) => t.put(colour, t.at(left, up, back), radius);
  t.clear = () => { for (const ball of t.things.splice(0)) g.scene.remove(ball); };

  const IS = {
    magenta: (r, green, b) => r > 90 && b > 90 && green < 0.6 * Math.min(r, b),
    green: (r, green, b) => green > 90 && r < 0.6 * green && b < 0.6 * green,
  };
  /** Where a colour is in a box on the page (CSS pixels): the middle of it, 0 to 1 from the left and from the top, and its share of the box. */
  t.find = (colour, { left, top, width, height }) => {
    const c = gl.getContext();
    const [sx, sy] = [c.drawingBufferWidth / innerWidth, c.drawingBufferHeight / innerHeight];
    const [w, h] = [Math.round(width * sx), Math.round(height * sy)];
    const px = new Uint8Array(w * h * 4);
    c.readPixels(Math.round(left * sx), Math.round((innerHeight - top - height) * sy), w, h, c.RGBA, c.UNSIGNED_BYTE, px);
    let [n, x, y] = [0, 0, 0];
    for (let k = 0; k < w * h; k++) {
      if (!IS[colour](px[k * 4], px[k * 4 + 1], px[k * 4 + 2])) continue;
      n++;
      x += (k % w) + 0.5;
      y += h - Math.floor(k / w) - 0.5;
    }
    return { share: n / (w * h), x: n ? x / n / w : null, y: n ? y / n / h : null };
  };
  /** The same in the four panels, right after drawing a frame. */
  t.panels = (colour) => {
    g.frame(1 / 60);
    const glass = (side, k) => document.querySelector(`.mirror.${side} i:nth-child(${k})`).getBoundingClientRect();
    return {
      left: t.find(colour, glass('left', 1)), left_wide: t.find(colour, glass('left', 2)),
      right: t.find(colour, glass('right', 1)), right_wide: t.find(colour, glass('right', 2)),
    };
  };
  /** Puts a glowing ball so many metres to the left of the middle of the vehicle, above the road and behind the driver. */
  t.beside = (colour, left, up, back, radius) => {
    const { object, bodies, views } = g.vehicle;
    t.put(colour, object.localToWorld(new THREE.Vector3(left, up - bodies[0].restHeight, views.driver.z - back)), radius);
  };
  /**
   * Looks from the driver's eyes at the glass of a mirror in the model, at a place along the route. Beside the vehicle and `back` metres behind
   * the driver stand a magenta ball, `near` metres to the left of its middle, and a green one, `far` metres. Tells where the glass is on the
   * page, which pictures are painted then, and where the two colours are on it.
   */
  t.fromSeat = async (s, name, { near, far, up, back, radius }) => {
    await t.go(s, 1, 'seat');
    t.clear();
    t.beside(0xff00ff, near, up, back, radius);
    t.beside(0x00ff00, far, up, back, radius);
    const { object, views } = g.vehicle;
    const [glass] = g.renderer.mirrors.mirrors.find((m) => m.name === name).glasses;
    const onMap = (p) => {
      object.localToWorld(p);
      return { x: g.origin.toMapX(p.x), y: p.y, z: g.origin.toMapZ(p.z) };
    };
    g.look(onMap(views.driver.clone()), onMap(glass.middle.clone()));
    const painted = [...new Set(t.frames(9).slice(1).flatMap((f) => f.painted))].sort();
    const place = t.onPage(glass);
    return { painted, place, near: t.find('magenta', place), far: t.find('green', place) };
  };
  /** Where a piece of glass is on the page, CSS pixels. */
  t.onPage = (glass) => {
    const box = new THREE.Box2();
    const p = new THREE.Vector3();
    for (const mesh of glass.meshes) {
      const at = mesh.geometry.getAttribute('position');
      for (let k = 0; k < at.count; k++) {
        p.fromBufferAttribute(at, k).applyMatrix4(mesh.matrixWorld).project(g.camera);
        box.expandByPoint(new THREE.Vector2(((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight));
      }
    }
    return { left: box.min.x, top: box.min.y, width: box.max.x - box.min.x, height: box.max.y - box.min.y };
  };
  /** The colours in the middle of such a piece, red, green and blue of 5 x 5 fields. */
  t.colours = (glass) => {
    const c = gl.getContext();
    const { left, top, width, height } = t.onPage(glass);
    const [sx, sy] = [c.drawingBufferWidth / innerWidth, c.drawingBufferHeight / innerHeight];
    const [w, h] = [Math.floor(width * 0.7 * sx), Math.floor(height * 0.7 * sy)];
    const px = new Uint8Array(w * h * 4);
    c.readPixels(Math.round((left + width * 0.15) * sx), Math.round((innerHeight - top - height * 0.85) * sy), w, h, c.RGBA, c.UNSIGNED_BYTE, px);
    const [sums, counts] = [new Array(75).fill(0), new Array(75).fill(0)];
    for (let k = 0; k < w * h; k++) {
      const field = Math.floor((Math.floor(k / w) * 5) / h) * 5 + Math.floor(((k % w) * 5) / w);
      for (let i = 0; i < 3; i++) {
        sums[field * 3 + i] += px[k * 4 + i];
        counts[field * 3 + i]++;
      }
    }
    return sums.map((sum, i) => sum / counts[i]);
  };
  /**
   * What the driver sees in these mirrors in the very first frame after something has changed: how bright it is, and how far from what they
   * show when all of them have been painted several times while the world stood still, 0 to 255.
   */
  t.atOnce = (names) => {
    const pieces = names.map((name) => g.renderer.mirrors.mirrors.find((m) => m.name === name).glasses.at(-1));
    g.frame(0);
    const first = pieces.map(t.colours);
    for (let k = 0; k < 16; k++) g.frame(0);
    return pieces.map((glass, k) => {
      const later = t.colours(glass);
      const mean = (list) => list.reduce((sum, v) => sum + v, 0) / list.length;
      return { bright: Math.round(mean(first[k])), off: Math.round(mean(first[k].map((v, i) => Math.abs(v - later[i])))) };
    });
  };
  /** Lets so many frames pass without drawing them. */
  t.pass = (count) => {
    g.renderer.render = () => {};
    for (let k = 0; k < count; k++) g.frame(1 / 60);
    delete g.renderer.render;
  };
  /** Turns the trailer round the kingpin by so many degrees. With more than 0 its tail swings out to the left of the truck. */
  t.fold = (degrees) => {
    const v = g.vehicle;
    const plate = v.trailer.object.localToWorld(v.trailer.pin.clone());
    const f = new THREE.Vector3(0, 0, 1).applyQuaternion(v.object.quaternion);
    const heading = Math.atan2(f.x, -f.z);
    const [px, pz] = [g.origin.toMapX(plate.x), g.origin.toMapZ(plate.z)];
    const o = v.object.position;
    const reach = Math.hypot(plate.x - o.x, plate.z - o.z);
    const to = heading + (degrees * Math.PI) / 180;
    const y = o.y - v.bodies[0].restHeight;
    v.place(g.origin.toMapX(o.x), y, g.origin.toMapZ(o.z), heading, 0, (m) => {
      const [x, z] = [px - Math.sin(to) * (m - reach), pz + Math.cos(to) * (m - reach)];
      return { x, y: g.world.ctx.ground.height(x, z, y + 1), z };
    });
    for (let k = 0; k < 6; k++) { v.present(1, 0); g.frame(0); }
    return (v.hitch.angle * 180) / Math.PI;
  };
  const pink = new THREE.MeshBasicMaterial({ color: 0xff00ff, fog: false, side: THREE.DoubleSide });
  /** Paints the whole trailer in one colour, to find it in the pictures, or washes that off again. */
  t.paint = (on) => g.vehicle.trailer.object.traverse((o) => {
    if (!o.isMesh) return;
    o.userData.own ??= o.material;
    o.material = on ? pink : o.userData.own;
  });
  /** Which pictures are painted in each of the next frames, and what those frames cost. */
  t.frames = (count) => {
    const names = new Map(g.renderer.mirrors.mirrors.map((m) => [m.picture, m.name]));
    const list = [];
    const { setRenderTarget } = gl;
    let painted = [];
    gl.setRenderTarget = (target, ...rest) => {
      if (names.has(target)) painted.push(names.get(target));
      return setRenderTarget.call(gl, target, ...rest);
    };
    for (let k = 0; k < count; k++) {
      painted = [];
      g.frame(1 / 60);
      list.push({ painted, calls: gl.info.render.calls });
    }
    gl.setRenderTarget = setRenderTarget;
    return list;
  };
  /**
   * How much a mirror's picture differs from what the main camera shows from the same place: the average over the picture, 0 to 255.
   * Both are blurred first, because the mirror is painted with fewer pixels and simpler plants.
   */
  t.compare = async (name) => {
    const { mirrors, finalPass, target } = g.renderer;
    const { camera, picture } = mirrors.mirrors.find((m) => m.name === name);
    for (let k = 0; k < 6; k++) g.frame(0);
    const c = gl.getContext();
    const [w, h] = [c.drawingBufferWidth, c.drawingBufferHeight];
    const blocks = 24;
    const read = (shown) => {
      gl.setRenderTarget(null);
      finalPass.drawMirrored(gl, shown, 1, { x: 0, y: 0, width: 1, height: 1 });
      const px = new Uint8Array(w * h * 4);
      c.readPixels(0, 0, w, h, c.RGBA, c.UNSIGNED_BYTE, px);
      const sums = new Float64Array(blocks * blocks * 3);
      for (let k = 0; k < w * h; k++) {
        const at = Math.floor((Math.floor(k / w) * blocks) / h) * blocks + Math.floor(((k % w) * blocks) / w);
        for (let i = 0; i < 3; i++) sums[at * 3 + i] += px[k * 4 + i];
      }
      return sums.map((v) => (v * blocks * blocks) / (w * h));
    };
    const seen = read(picture);
    const { camera: main } = g;
    const before = main.clone();
    main.position.copy(camera.position);
    main.quaternion.copy(camera.quaternion);
    Object.assign(main, { fov: camera.fov, aspect: camera.aspect, near: camera.near });
    main.updateProjectionMatrix();
    for (let k = 0; k < 40; k++) { g.world.update(main, 1 / 60); await wait(4); }
    const real = new THREE.WebGLRenderTarget(picture.width * 2, picture.height * 2, { type: target.texture.type, samples: 4 });
    gl.setRenderTarget(real);
    gl.render(g.scene, main);
    const wanted = read(real);
    real.dispose();
    main.position.copy(before.position);
    main.quaternion.copy(before.quaternion);
    Object.assign(main, { fov: before.fov, aspect: before.aspect, near: before.near });
    main.updateProjectionMatrix();
    for (let k = 0; k < 20; k++) { g.world.update(main, 1 / 60); await wait(4); }
    return seen.reduce((sum, v, k) => sum + Math.abs(v - wanted[k]), 0) / seen.length;
  };
  /** Lets so much time pass that panels which nobody needs any more have gone. */
  t.linger = () => {
    for (let k = 0; k < 600; k++) g.mirrorSwitch.update(1 / 60, g.vehicle, 'chase');
    g.frame(1 / 60);
  };
  t.shown = () => [...document.querySelectorAll('.mirror')].map((m) => m.checkVisibility()).join() === 'true,true';
  /** A level, straight stretch with some room on both sides. */
  t.level = () => {
    const { road } = g.section;
    const { ground } = g.world.ctx;
    for (let s = 1500; s < road.length - 500; s += 25) {
      const y = road.height(s, 0);
      const easy = [-60, -40, -20, 0, 20].every((k) => Math.abs(road.at(s + k).curvature) < 1 / 900 && Math.abs(road.at(s + k).grade) < 0.02);
      const wide = [-45, -30, -15].every((k) => [-12, -8, 8, 12].every((d) => {
        const p = road.offset(s + k, d);
        const h = ground.terrain(p.x, p.z)?.height;
        return h !== undefined && Math.abs(h - y) < 2.5;
      }));
      if (easy && wide) return s;
    }
    return null;
  };
});
const trial = (code, arg) => page.evaluate(([code, arg]) => new Function('g', 't', 'arg', `return (async () => { ${code} })()`)(window.pch, window.trial, arg), [code, arg]);

// ---------------------------------------------------------------- the first drive: nothing left to prepare when they appear
await trial("g.start('garrapata', 1); await t.settle(20);"); // all four are painted once, for the small glass that one sees from behind
check('behind the truck there are no mirrors while it stands or drives ahead', !(await trial('return t.shown();')));
const idle = await trial('return t.frames(24);');
check('and hardly any is painted', idle.filter((f) => f.painted.length).length < 3, idle);
const first = await trial(`
  const programs = () => g.renderer.gl.info.programs.length;
  const before = programs();
  t.pass(9); // what will do for small glass is too old for large pictures
  g.input.events.emit('press', 'mirrors');
  const list = t.frames(9);
  return { list: list.map((f) => f.painted), before, after: programs(), said: document.querySelector('.toast').textContent };
`);
check('Z brings them, all four at once', first.list[0].length === 4 && new Set(first.list[0]).size === 4 && first.said === 'Mirrors on', first);
check('after that they are painted one by one, each in its turn', first.list.slice(1).every((p) => p.length === 1) && new Set(first.list.slice(1, 5).flat()).size === 4, first.list);
check('no shader has to be prepared for them', first.after === first.before, first);
await trial("g.input.events.emit('press', 'mirrors'); for (let k = 0; k < 2; k++) g.frame(1 / 60);");

// ---------------------------------------------------------------- when they come and go
await page.keyboard.press('Digit2');
await trial('for (let k = 0; k < 4; k++) g.frame(1 / 60);');
check('on the hood they are always there', await trial('return t.shown();'));
await picture('1-hood');
const sky = await trial(`
  const { camera, world } = g;
  camera.lookAt(camera.position.clone().add(new t.THREE.Vector3(0, 1, 0.3)));
  world.update(camera, 0, g.renderer.mirrors.behind(camera));
  const { mesh } = world.ocean;
  const seen = mesh.visible;
  world.update(camera, 0, null);
  const without = mesh.visible;
  g.frame(0);
  return { seen, without };
`);
check('whoever looks up at the sky still has the sea in them', sky.seen && !sky.without, sky);
await page.keyboard.press('KeyZ');
let state = await trial("g.frame(1 / 60); return { shown: t.shown(), frames: t.frames(12), said: document.querySelector('.toast').textContent };");
check('Z puts them away, and only the small ones on the hood stay live', !state.shown && onlyForHood(state.frames) && live(state.frames) && state.said === 'Mirrors off', state);
await page.keyboard.press('Digit3');
await page.keyboard.press('Digit2');
check('they stay away until the player wants them back', await trial('g.frame(1 / 60); return !t.shown();'));
await page.keyboard.press('KeyZ');
check('Z brings them back', await trial('g.frame(1 / 60); return t.shown();'));
await page.keyboard.press('KeyM');
state = await trial('g.frame(1 / 60); return { shown: t.shown(), frames: t.frames(12) };');
check('not over the route map', !state.shown && onlyForHood(state.frames), state);
await page.keyboard.press('KeyM');
await page.keyboard.press('KeyF');
check('nor while the camera flies', await trial('g.frame(1 / 60); return !t.shown();'));
await page.keyboard.press('KeyF');
await trial("g.cameras.mode = 'chase'; await t.settle();");
check('and again only when they help behind the truck', !(await trial('return t.shown();')));
await page.keyboard.down('KeyS');
let back = await trial("const s = t.play(8, () => g.vehicle.speed < -0.8); return { s, gear: g.vehicle.dash.selector, shown: t.shown(), speed: g.vehicle.speed };");
await page.keyboard.up('KeyS');
check('backing up brings them there', back.gear === 'R' && back.shown, back);
await picture('2-chase-backing');
await page.keyboard.down('KeyW');
back = await trial("t.play(6, () => g.vehicle.speed > 0.5); const soon = t.shown(); t.play(3); t.linger(); return { soon, later: t.shown(), speed: g.vehicle.speed };");
await page.keyboard.up('KeyW');
check('they stay for a moment when it pulls ahead, and then they go', back.soon && !back.later, back);

// ---------------------------------------------------------------- what they show, and on which side
const level = await trial('const s = t.level(); if (s !== null) await t.go(s, 1); return s;');
check('there is a level place to try them', level !== null);
for (const [side, sign] of [['left', 1], ['right', -1]]) {
  const other = side === 'left' ? 'right' : 'left';
  const seen = await trial(`
    t.clear();
    t.ball(0xff00ff, arg * 2.9, 1.8, 26); // beside the trailer's tail
    t.ball(0x00ff00, arg * 6.4, 1.8, 26); // further out
    for (let k = 0; k < 6; k++) g.frame(0);
    return { near: t.panels('magenta'), far: t.panels('green') };
  `, sign);
  const outwards = side === 'left' ? 1 : -1; // further left is further left in the picture
  check(`what is behind on the ${side} is in the ${side} mirrors only`, seen.near[side].share > 0.002 && seen.far[side].share > 0.002
    && seen.near[`${side}_wide`].share > 0.0004 && seen.far[`${side}_wide`].share > 0.0004
    && [other, `${other}_wide`].every((m) => seen.near[m].share === 0 && seen.far[m].share === 0), seen);
  check(`further out to the ${side} is further out in them, as in any mirror`, [side, `${side}_wide`].every((m) => (seen.near[m].x - seen.far[m].x) * outwards > 0.1), seen);
  await picture(`3-balls-${side}`);
}
const upright = await trial("t.clear(); t.ball(0xff00ff, 4, 0.6, 26); t.ball(0x00ff00, 4, 3.6, 26); for (let k = 0; k < 6; k++) g.frame(0); return { low: t.panels('magenta').left, high: t.panels('green').left };");
check('up is up', upright.high.y < upright.low.y - 0.1, upright);
await trial('t.clear();');

// ---------------------------------------------------------------- the trailer, straight and folded: painted in one colour to find it
const folds = {};
for (const angle of [0, 12, -12, 30, -30, 60, -60]) {
  folds[angle] = await trial("const real = t.fold(arg); t.paint(true); for (let k = 0; k < 4; k++) g.frame(0); const seen = t.panels('magenta'); t.paint(false); for (let k = 0; k < 4; k++) g.frame(0); return { real, ...seen };", angle);
  if (angle) await picture(`4-fold-${angle > 0 ? 'left' : 'right'}-${Math.abs(angle)}`);
}
const straight = folds[0];
check('straight, both flat mirrors show the side of the trailer at their inner edge, and mostly what is beside it',
  [straight.left, straight.right].every((m) => m.share > 0.06 && m.share < 0.3) && straight.left.x > 0.75 && straight.right.x < 0.25, straight);
for (const [side, sign] of [['left', 1], ['right', -1]]) {
  const other = side === 'left' ? 'right' : 'left';
  const [some, more, most] = [12, 30, 60].map((a) => folds[a * sign]);
  check(`folded to the ${side}, that mirror shows its side`, some[side].share > straight[side].share + 0.15 && more[side].share > some[side].share, folds);
  // no more of the trailer than the corner in front that swings out a little on this side
  check(`the ${other} one shows the empty road`, [some, more, most].every((f) => f[other].share < 0.3 && Math.abs(f[other].x - 0.5) > 0.3), folds);
  check('the wide one still shows the tail when the flat one is full', more[`${side}_wide`].share > 0.04 && more[`${side}_wide`].share < 0.5 && most[`${side}_wide`].share > more[`${side}_wide`].share, folds);
}

// ---------------------------------------------------------------- backing up with the steering turned
for (const [key, side] of [['KeyD', 'left'], ['KeyA', 'right']]) {
  await trial("await t.go(arg, 1, 'chase');", level);
  await page.keyboard.down('KeyS');
  await trial('t.play(6, () => g.vehicle.speed < -0.5);');
  await page.keyboard.down(key);
  const r = await trial(`
    t.play(20, () => Math.abs(g.vehicle.hitch.angle) > 0.3);
    t.paint(true);
    for (let k = 0; k < 5; k++) g.frame(1 / 60);
    const seen = t.panels('magenta');
    t.paint(false);
    for (let k = 0; k < 5; k++) g.frame(1 / 60);
    return { fold: (g.vehicle.hitch.angle * 180) / Math.PI, seen, shown: t.shown() };
  `);
  await page.keyboard.up(key);
  await page.keyboard.up('KeyS');
  const other = side === 'left' ? 'right' : 'left';
  check(`backing up with the wheel turned ${key === 'KeyD' ? 'right' : 'left'}, the trailer comes into the ${side} mirror`, r.shown && r.seen[side].share > 2 * r.seen[other].share && r.seen[side].share > 0.25, r);
  await picture(`5-backing-${side}`);
}

// ---------------------------------------------------------------- without the trailer
await trial("await t.go(arg, 1, 'chase'); t.linger();", level);
await page.keyboard.press('KeyG');
let alone = await trial("t.play(20, () => g.vehicle.dash.truck.trailer === 'off'); return { trailer: g.vehicle.dash.truck.trailer, shown: t.shown() };");
check('they help to find the trailer again while it is near', alone.trailer === 'off' && alone.shown, alone);
await page.keyboard.down('KeyW');
alone = await trial(`
  const away = () => g.vehicle.trailer.object.position.distanceTo(g.vehicle.object.position);
  t.play(20, () => away() > 14);
  t.paint(true);
  for (let k = 0; k < 5; k++) g.frame(1 / 60);
  const seen = t.panels('magenta');
  t.paint(false);
  t.play(30, () => away() > 60);
  t.linger();
  return { seen, away: away(), shown: t.shown() };
`);
await page.keyboard.up('KeyW');
check('it stands in the middle behind the truck: the inner edges of both wide ones show it', alone.seen.left_wide.x > 0.6 && alone.seen.right_wide.x < 0.4, alone.seen);
check('further away they go', alone.away > 45 && !alone.shown, alone);

// ---------------------------------------------------------------- the glass on the truck itself
const glass = await trial(`
  await t.go(arg, 1, 'chase');
  const { THREE } = t;
  const v = g.vehicle;
  t.linger();
  const asPainted = t.frames(40).flatMap((f) => f.painted);
  /** From a place on the tractor to one on the map. */
  const onMap = (x, y, z) => {
    const p = v.object.localToWorld(new THREE.Vector3(x, y, z));
    return { x: g.origin.toMapX(p.x), y: p.y, z: g.origin.toMapZ(p.z) };
  };
  const { mirrors } = g.renderer.mirrors;
  const { at } = mirrors.find((m) => m.name === 'left');
  g.look(onMap(at.x - 0.1, at.y, at.z - 1.1), onMap(at.x, at.y - 0.1, at.z));
  const close = t.frames(8).slice(1).map((f) => f.painted);
  return { have: mirrors.filter((m) => m.glasses.length).length, far: asPainted.length, close };
`, level);
check('the model of the tractor has glass for all four', glass.have === 4, glass.have);
check('from far away it costs next to nothing', glass.far <= 4, glass);
check('close by it is live, and only the pictures that can be seen are painted', glass.close.every((list) => list.length === 1 && list[0].startsWith('left')), glass.close);
await trial("document.querySelector('#ui').style.display = 'none';");
await picture('6-glass');
await trial("document.querySelector('#ui').style.display = ''; t.clear();");
/** The driver looks at a mirror: is it live, does it show both balls, and is the one further to the left also further to the left in it? */
const fromSeat = async (name, balls, share) => {
  const seen = await trial('return t.fromSeat(...arg);', [level, name, balls]);
  const { near, far, painted } = seen;
  const right = Math.sign(balls.far - balls.near) * (near.x - far.x) > 0.05;
  check(`from the seat the mirror ${name} is live, and what is further to the left behind is further to the left in it`,
    painted.includes(name) && near.share > share && far.share > share && right, seen);
};
for (const [side, sign] of [['left', 1], ['right', -1]]) {
  await fromSeat(side, { near: sign * 2.6, far: sign * 4.6, up: 1.8, back: 24, radius: 0.45 }, 0.0005);
  await picture(`6-truck-seat-${side}`);
}
await trial('t.clear();');

// ---------------------------------------------------------------- nobody ever sees a blank glass, or one that shows a place behind the last bend
const atOnce = async (when, code, names) => {
  const seen = await trial(`${code}\nreturn t.atOnce(${JSON.stringify(names)});`, level);
  check(`${when}, the mirrors show in the very first frame what is behind`, seen.every(({ bright, off }) => bright > 25 && off < 6), seen);
};
const HOOD = ['left_wide', 'right_wide'];
// while one saw them only small, from behind, the truck has driven on to another place
await trial("await t.go(arg - 700, 1, 'seat'); g.cameras.mode = 'chase'; t.pass(60);", level);
await atOnce('sitting down in the truck', `
  const { road } = g.section;
  const lane = (back) => road.offset(arg - 600 - back, 1.8);
  const { x, y, z } = lane(0);
  g.vehicle.place(x, y, z, road.at(arg - 600).heading, 0, lane);
  g.vehicle.present(1, 0);
  g.cameras.mode = 'seat';
`, HOOD);
await atOnce('put down a little further on', "g.goTo(arg - 500, 1); if (g.ui.covered) throw new Error('there is fog');", HOOD);
await atOnce('in another vehicle', "await g.setVehicle('car');", ['inside']);
await atOnce('back in the truck', "await g.setVehicle('truck-full');", HOOD);

// ---------------------------------------------------------------- the same picture as the main view would be
const same = async (quality, places) => {
  for (const [s, way] of places) {
    const off = await trial("await t.go(...arg); const off = {}; for (const m of g.renderer.mirrors.mirrors) off[m.name] = +(await t.compare(m.name)).toFixed(1); return off;", [s, way]);
    check(`on ${quality}, ${s} m along the route, the mirrors show what the main view would: off by ${Object.values(off).join(', ')} of 255`, Object.values(off).every((v) => v < 5), off);
  }
};
await same('Low', [[12100, 1], [13300, 1], [5250, -1]]);

// ---------------------------------------------------------------- cost
const cost = await trial(`
  await t.go(8793, 1);
  const list = t.frames(8);
  const { mirrors } = g.renderer;
  const { show } = g.ui.mirrors;
  g.ui.mirrors.show = () => null;
  mirrors.paint = () => {}; // not even a picture for the small mirrors on the hood
  g.frame(1 / 60);
  const { calls } = g.renderer.gl.info.render;
  g.ui.mirrors.show = show;
  delete mirrors.paint;
  return { list, calls };
`);
const dearest = Math.max(...cost.list.slice(1).map((f) => f.calls));
check(`a frame with a mirror takes ${dearest} draw calls instead of ${cost.calls}`, dearest < cost.calls * 1.8, cost);

// ---------------------------------------------------------------- everything that can change under way
const alive = async (what) => {
  const r = await trial("t.paint(true); for (let k = 0; k < 4; k++) g.frame(0); const seen = t.panels('magenta'); t.paint(false); for (let k = 0; k < 4; k++) g.frame(0); return { shown: t.shown(), seen, stretched: g.camera.aspect / (innerWidth / innerHeight) };");
  check(`${what}: the mirrors go on`, r.shown && Math.abs(r.stretched - 1) < 0.01 && r.seen.left.share > 0.05 && r.seen.right.share > 0.05 && r.seen.left.x > 0.6 && r.seen.right.x < 0.4, r);
};
await alive('after a jump');
for (const [width, height] of [[1024, 600], [1920, 1080], [1280, 720]]) {
  await page.setViewportSize({ width, height });
  await alive(`in a window of ${width} by ${height}`);
}
await page.setViewportSize({ width: 430, height: 800 });
state = await trial('g.frame(1 / 60); return { shown: t.shown(), frames: t.frames(12) };');
check('in a narrow window there is no room for them', !state.shown && onlyForHood(state.frames), state);
await page.keyboard.press('KeyZ');
await page.keyboard.press('KeyZ');
const word = await page.locator('.toast').textContent();
check('and Z says so', word === 'This window is too small for the mirrors', word);
await page.setViewportSize({ width: 1280, height: 500 });
state = await trial('g.frame(1 / 60); return { shown: t.shown(), frames: t.frames(12) };');
check('nor in a low one, but there the small ones on the hood stay live', !state.shown && onlyForHood(state.frames) && live(state.frames), state);
await page.setViewportSize({ width: 1280, height: 720 });
await trial("g.setQuality('medium'); await t.settle(6);");
await alive('on Medium');
await picture('7-medium');
await page.setViewportSize({ width: 960, height: 540 }); // without a graphics card every frame takes seconds
await trial("g.setQuality('high'); await t.settle(4);");
await alive('on High');
await picture('8-high');
await same('High', [[12100, 1]]);
await page.setViewportSize({ width: 1280, height: 720 });
await trial("g.setQuality('low'); await t.settle(6);");
await trial("t.stopper = g.renderer.gl.getContext().getExtension('WEBGL_lose_context'); t.stopper.loseContext();");
await page.waitForTimeout(300);
await trial('for (let k = 0; k < 8; k++) g.frame(1 / 30); t.stopper.restoreContext();');
await page.waitForTimeout(300);
await trial('await t.settle(6);');
await alive('after the graphics card stopped');

// ---------------------------------------------------------------- the car: its mirrors are in the model, for whoever sits in it
await trial("await g.setVehicle('car'); await t.go(arg, 1, 'hood');", level);
state = await trial(`
  t.frames(12);
  const frames = t.frames(12);
  g.input.events.emit('press', 'mirrors');
  g.frame(1 / 60);
  return { shown: t.shown(), frames, said: document.querySelector('.toast').textContent };
`);
check('the page has no mirrors for the car', !state.shown && !live(state.frames), state);
check('and Z says where they are', state.said === "In the car, look at the mirrors from the driver's seat", state.said);
state = await trial(`
  g.cameras.mode = 'chase';
  await t.settle();
  return { painted: t.frames(80).flatMap((f) => f.painted), glass: g.renderer.mirrors.mirrors.filter((m) => m.glasses.length).map((m) => m.name) };
`);
check('from behind they cost next to nothing, but none stands still', state.painted.length < 9 && ['left', 'right'].every((name) => state.painted.includes(name)), state.painted);
check('the model of the car has glass for all three', state.glass.join() === 'inside,left,right', state.glass);
for (const [name, near, far] of [['inside', -0.9, 0.9], ['left', 2, 3], ['right', -2, -3]]) {
  await fromSeat(name, { near, far, up: 0.9, back: 12, radius: 0.3 }, 0.002);
  await picture(`9-car-${name}`);
}
await trial('t.clear();');
await trial("await g.setVehicle('truck-empty'); await t.settle(6); g.cameras.mode = 'hood'; for (let k = 0; k < 4; k++) g.frame(1 / 60);");
await alive('back in the truck');

// the browser remarks on it when three.js throws away what a lost graphics card held
const errors = [...new Set(problems)].filter((p) => !/ReadPixels|GL Driver|belong to this context|too many errors/.test(p));
check('no errors or warnings in the console', errors.length === 0, errors.slice(0, 10));
console.log(failed ? `${failed} failed` : 'all passed');
await browser.close();
server.stop();
process.exit(failed ? 1 : 0);
