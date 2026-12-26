// Goes into the fog and out of it again in a real browser: the shaders have to add up the fog as the scripts do, one has to see as far as auto-drive believes, the
// way up to Hurricane Point has to lead out into the sun, and nothing may jump on that way or while the weather changes. No shader may be made after the start. At night the light
// of the own headlights has to be smooth from wherever one looks at it, and one has to see the road through it.
//   node tests/e2e/fog.mjs out-dir [low|medium|high]
import { mkdirSync } from 'node:fs';
import { check, checkConsole, finish, open, serve } from './harness.mjs';

const [out, quality = 'medium'] = process.argv.slice(2);
if (!out) throw new Error('Usage: node tests/e2e/fog.mjs out-dir [low|medium|high]');
mkdirSync(out, { recursive: true });
/** Metres along the route: in the fog below Hurricane Point, at its edge, and at the top; and the hours at which that is looked at, in full or only at both ends. */
const CLIMB = [13_600, 14_200, 14_450, 14_700, 15_200];
const HOURS = [['noon', 13, CLIMB], ['sunset', 19.8, [CLIMB[0], CLIMB.at(-1)]], ['night', 22.75, [CLIMB[0], CLIMB.at(-1)]]];
/** Black boards so many metres from the eye. */
const BOARDS = [20, 40, 70, 110, 160, 220, 300, 400];
/** Most that a square of 16 x 16 pixels may change from one frame to the next, of 255, and how many times more than usual if that is not tiny. */
const STEP = { most: 2.5, times: 5, tiny: 0.8 };
/** Milliseconds of script per frame that the fog may take. */
const SCRIPT = 0.35;

const server = await serve();
const { browser, page, problems } = await open(server.url, { width: 480, height: 270, query: `manual&quality=${quality}&vehicle=car&weather=clear` });

await page.evaluate(async () => {
  const g = window.pch;
  const { gl } = g.renderer;
  const c = gl.getContext();
  const { road } = g.section;
  const t = (window.trial = {});
  g.conditions.pace = 0;
  g.ui.playing();
  g.simulate = () => {}; // the car stays where it is, and the camera goes by itself
  g.cameras.update = () => {};
  g.cameras.mode = 'fly';
  t.draw = g.renderer.render.bind(g.renderer);
  /** Puts the camera at a map position and waits until the land there has been built. */
  t.go = async (at, to) => {
    g.renderer.render = t.draw;
    await window.inPage.arrive({ aim: () => g.look(at, to) });
  };
  /** The eyes of a driver there, and a place ahead of them on the road. */
  t.drive = (s) => {
    const [here, there] = [road.offset(s, 1.8), road.offset(s + 60, 1.8)];
    return [{ x: here.x, y: here.y + 1.4, z: here.z }, { x: there.x, y: there.y + 1.4, z: there.z }];
  };
  t.weather = (name, hours) => {
    g.conditions.setWeather(name, true);
    g.conditions.setTime(hours);
  };
  /** One frame from there, with the light of this moment. */
  t.shoot = (at, to, dt = 0) => {
    g.look(at, to);
    g.frame(dt);
  };
  t.pixels = window.inPage.pixels;
  /** Average brightness of a part of the picture, from 0 to 1 across and up. */
  t.mean = (x0 = 0, y0 = 0, x1 = 1, y1 = 1) => {
    const px = t.pixels();
    const [w, h] = [c.drawingBufferWidth, c.drawingBufferHeight];
    let [sum, n] = [0, 0];
    for (let y = Math.floor(y0 * h); y < y1 * h; y++) for (let x = Math.floor(x0 * w); x < x1 * w; x++, n++) {
      const k = (y * w + x) * 4;
      sum += 0.2126 * px[k] + 0.7152 * px[k + 1] + 0.0722 * px[k + 2];
    }
    return sum / n;
  };
  /** The most that any square of the picture has changed between two of them. */
  t.change = (a, b) => {
    const [w, h] = [c.drawingBufferWidth, c.drawingBufferHeight];
    let most = 0;
    for (let y = 0; y + 16 <= h; y += 16) for (let x = 0; x + 16 <= w; x += 16) {
      let sum = 0;
      for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) for (let k = 0; k < 3; k++) sum += a[((y + j) * w + x + i) * 4 + k] - b[((y + j) * w + x + i) * 4 + k];
      most = Math.max(most, Math.abs(sum) / 768);
    }
    return most;
  };
  /** Without those for shadow pictures: an object gets its own when the sun first finds it, in any weather. */
  t.programs = () => gl.info.programs.map((p) => p.cacheKey).filter((key) => !key.startsWith('depth'));
});
const trial = (code, arg) => page.evaluate(([code, arg]) => new Function('g', 't', 'arg', `return (async () => { ${code} })()`)(window.pch, window.trial, arg), [code, arg]);
const calm = (steps) => {
  const usual = [...steps].sort((a, b) => a - b)[Math.floor(steps.length / 2)];
  const most = Math.max(...steps);
  return { usual, most, ok: most <= STEP.most && (most <= STEP.tiny || most <= STEP.times * usual) };
};

// ---------------------------------------------------------------- shaders and scripts add up the same fog
const sums = await trial(`
  await t.go(...t.drive(14_000));
  t.weather('fog', 13);
  t.shoot(...t.drive(14_000));
  const [{ HAZE_GLSL, hazeUniforms }, { Painter }, { sharedNumbers }] = await Promise.all(['world/atmosphere/haze', 'world/ocean/Painter', 'render/sharedNumbers'].map((file) => import('/src/' + file + '.ts')));
  const { gl, target: { constructor: Target } } = g.renderer;
  const { bank } = g.world.ctx.atmosphere;
  const N = 128;
  const [eyes, looks] = [new Float32Array(N * 4), new Float32Array(N * 4)];
  const painter = new Painter('FogSum', { ...hazeUniforms, eyes: { value: eyes }, looks: { value: looks } }, \`
    \${HAZE_GLSL}
    uniform vec4 eyes[\${N}], looks[\${N}];
    void main() {
      int k = int(gl_FragCoord.x);
      float front;
      vec4 bank = fogBank(eyes[k].xyz, looks[k].xyz, looks[k].w, front);
      gl_FragColor = vec4(bank.a, front, bank.g, 1.0);
    }\`);
  const target = new Target(N, 1, { type: 1015, depthBuffer: false });
  sharedNumbers.hazeValues[54] = 0; // without the small wisps, which scripts know nothing of; the next frame brings them back
  g.renderer.shared.send();
  const { x, z } = g.section.road.at(14_000);
  const [off, light] = [[], []];
  let seed = 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let round = 0; round < 6; round++) {
    const wanted = [];
    for (let k = 0; k < N; k++) {
      const eye = { x: x - 1500 * random(), y: 5 + [120, 160, 600][k % 3] * random(), z: z + 1500 * (random() - 0.5) };
      const [turn, up] = [2 * Math.PI * random(), Math.asin(0.6 * (2 * random() - 1) ** 3)];
      const look = { x: Math.cos(turn) * Math.cos(up), y: Math.sin(up), z: Math.sin(turn) * Math.cos(up) };
      const far = 30 * 60 ** random();
      eyes.set([g.origin.toLocalX(eye.x), eye.y, g.origin.toLocalZ(eye.z)], k * 4);
      looks.set([look.x, look.y, look.z, far], k * 4);
      wanted.push(bank.open(eye, look, far, g.world.ctx.graphics.fog.pieces));
    }
    painter.paint(gl, target);
    const found = new Float32Array(N * 4);
    gl.readRenderTargetPixels(target, 0, 0, N, 1, found);
    wanted.forEach((v, k) => { off.push(Math.abs(found[k * 4] - v)); light.push(found[k * 4 + 2]); });
  }
  target.dispose();
  painter.dispose();
  off.sort((a, b) => a - b);
  return { mean: off.reduce((a, b) => a + b) / off.length, most: off[Math.floor(0.95 * off.length)], finite: light.every((v) => v >= 0 && Number.isFinite(v)) };`);
check(`shaders and scripts agree about the light that gets through the fog: within ${sums.mean.toFixed(3)} on average, and ${sums.most.toFixed(3)} in 19 of 20`,
  sums.mean < 0.02 && sums.most < 0.06 && sums.finite, sums);

// ---------------------------------------------------------------- how far one sees: black boards at known distances, out at sea
const boards = await trial(`
  const { road } = g.section;
  const shore = road.offset(9300, 700);
  const eye = { x: shore.x, y: 40, z: shore.z };
  const out = road.offset(9300, 1700);
  const way = Math.atan2(out.z - shore.z, out.x - shore.x);
  await t.go(eye, { x: out.x, y: 40, z: out.z });
  t.weather('fog', 13);
  const mesh = g.world.ctx.atmosphere.dome.mesh; // for the classes of three.js
  const Mesh = mesh.constructor, Box = mesh.geometry.constructor;
  let Basic = null;
  g.scene.traverse((o) => { for (const m of [o.material].flat()) if (m?.isMeshBasicMaterial) Basic = m.constructor; });
  const black = new Basic({ color: 0x000000 });
  const turn = 0.055; // radians from one board to the next
  const all = arg.map((far, k) => {
    const a = way + (k - (arg.length - 1) / 2) * turn;
    const board = new Mesh(new Box(1, 1, 1), black);
    board.position.set(g.origin.toLocalX(eye.x + Math.cos(a) * far), 40, g.origin.toLocalZ(eye.z + Math.sin(a) * far));
    board.scale.setScalar(far * 0.02);
    g.scene.add(board);
    return board;
  });
  t.shoot(eye, { x: out.x, y: 40, z: out.z });
  const { gl, target } = g.renderer;
  const half = (h) => { const e = (h >> 10) & 31, m = h & 1023; return e ? 2 ** (e - 15) * (1 + m / 1024) : (m / 1024) * 2 ** -14; };
  const read = (x, y) => {
    const px = new Uint16Array(4);
    gl.readRenderTargetPixels(target, Math.round(x), Math.round(y), 1, 1, px);
    return half(px[1]);
  };
  const seen = all.map((board, k) => {
    const p = board.position.clone().project(g.camera);
    const [x, y] = [(p.x * 0.5 + 0.5) * target.width, (p.y * 0.5 + 0.5) * target.height];
    const up = target.height * 0.035;
    const behind = 0.5 * (read(x, y + up) + read(x, y - up));
    const a = way + (k - (arg.length - 1) / 2) * turn;
    const { bank } = g.world.ctx.atmosphere;
    const wanted = bank.open(eye, { x: Math.cos(a), y: 0, z: Math.sin(a) }, arg[k], g.world.ctx.graphics.fog.pieces);
    return { far: arg[k], contrast: 1 - read(x, y) / behind, wanted };
  });
  for (const board of all) g.scene.remove(board);
  return { seen, sight: g.conditions.sight(40, eye) };`, BOARDS);
const worst = Math.max(...boards.seen.map(({ contrast, wanted }) => Math.abs(contrast - wanted)));
check(`black boards out at sea lose their contrast with distance as they should: off by ${worst.toFixed(3)} at most, for the small wisps between them`, worst < 0.09, boards.seen);
// where the contrast falls to a twentieth, between two boards
const lost = boards.seen.findIndex(({ contrast }) => contrast < 0.05);
const [near, far] = [boards.seen[lost - 1], boards.seen[lost]];
const ends = lost > 0 ? near.far + ((far.far - near.far) * Math.log(near.contrast / 0.05)) / Math.log(near.contrast / Math.max(far.contrast, 1e-4)) : 0;
check(`one sees ${Math.round(ends)} m there, and auto-drive believes ${Math.round(boards.sight)} m`, ends > 0.7 * boards.sight && ends < 1.6 * boards.sight, boards);

// ---------------------------------------------------------------- the way up to Hurricane Point, at noon, at sunset and at night
const light = {};
let programs = null;
const late = new Set();
for (const [name, hours, places] of HOURS) {
  light[name] = [];
  for (const s of places) {
    const seen = await trial(`
      await t.go(...t.drive(arg[1]));
      t.weather('fog', arg[0]);
      for (let k = 0; k < 3; k++) t.shoot(...t.drive(arg[1]));
      const [eye] = t.drive(arg[1]);
      return { all: t.mean(), sky: t.mean(0.3, 0.75, 0.9, 1), sight: g.conditions.sight(eye.y, eye), programs: t.programs() };`, [hours, s]);
    await page.screenshot({ path: `${out}/${quality}-${name}-${s}.png` });
    programs ??= seen.programs;
    for (const p of seen.programs) if (!programs.includes(p)) late.add(`${name} at ${s}: ${p.slice(0, 80)}`);
    light[name].push(seen);
  }
}
const { noon, sunset, night } = light;
check(`on the way up one sees ${noon.map(({ sight }) => Math.round(sight)).join(', ')} m`, noon[0].sight < 400 && noon[1].sight < 400 && noon.at(-1).sight > 20_000);
check(`the fog is white at noon (${Math.round(noon[0].sky)} of 255), and above it the sky is blue and darker (${Math.round(noon.at(-1).sky)})`,
  noon[0].sky > 185 && noon[0].sky < 250 && noon.at(-1).sky < noon[0].sky - 25, noon);
check(`at sunset eyes get used to less light: inside the picture is neither dark nor white (${Math.round(sunset[0].all)})`, sunset[0].all < 215 && sunset[0].all > 60, sunset);
check(`at night it is dark (${Math.round(night[0].all)}), but not black`, night[0].all < 90 && night[0].all > 6, night);

// ---------------------------------------------------------------- the sea of fog from above
const sea = await trial(`
  const { road } = g.section;
  const [at, to] = [road.offset(15_150, 12), road.offset(15_600, 2600)];
  const views = [{ x: at.x, y: at.y + 6, z: at.z }, { x: to.x, y: 30, z: to.z }];
  await t.go(...views);
  const seen = {};
  for (const weather of ['clear', 'fog']) {
    t.weather(weather, 13);
    for (let k = 0; k < 3; k++) t.shoot(...views);
    seen[weather] = { sea: t.mean(0, 0.3, 1, 0.5), sky: t.mean(0, 0.8, 1, 1) };
  }
  return { ...seen, programs: t.programs() };`);
await page.screenshot({ path: `${out}/${quality}-sea-of-fog.png` });
const { fog: white, clear: blue } = sea;
check(`from Hurricane Point the sea is white under fog (${Math.round(white.sea)}) and dark without (${Math.round(blue.sea)}), under the same sky `
  + `(${Math.round(white.sky)} and ${Math.round(blue.sky)})`, sea.fog.sea > 190 && sea.clear.sea < 150 && Math.abs(sea.fog.sky - sea.clear.sky) < 25, sea);
for (const p of sea.programs) if (!programs.includes(p)) late.add(`clear: ${p.slice(0, 80)}`);
check(`${programs.length} shaders in fog, and no other at any hour, or when it clears up`, late.size === 0, [...late]);

// ---------------------------------------------------------------- through the top, step by step
// so many metres beside the road, and from so many metres above the sea on: in the open air, between the ground and the top of the fog
for (const [what, step, aside, from] of [['slowly', 0.12, 30, 128], ['in the free camera', 1.2, 300, 122]]) {
  const steps = await trial(`
    const { road } = g.section;
    const [at, to] = [road.offset(14_450, arg[1]), road.offset(15_000, 200)];
    if (g.world.ctx.ground.height(at.x, at.z) > arg[2] - 2) throw new Error('this flight begins in the ground');
    await t.go({ x: at.x, y: 130, z: at.z }, { x: to.x, y: 130, z: to.z });
    t.weather('fog', 17);
    const { ocean, ctx: { atmosphere } } = g.world;
    ocean.mesh.material.visible = false; // the sea never stands still
    const own = atmosphere.update;
    atmosphere.update = (camera) => own.call(atmosphere, camera, 1 / 60);
    const steps = [];
    let last = null;
    for (let k = 0; k < 26; k++) {
      const y = arg[2] + k * arg[0];
      t.shoot({ x: at.x, y, z: at.z }, { x: to.x, y, z: to.z });
      const now = t.pixels();
      if (last && k > 1) steps.push(+t.change(now, last).toFixed(3));
      last = now;
    }
    delete atmosphere.update;
    ocean.mesh.material.visible = true;
    return steps;`, [step, aside, from]);
  const usual = [...steps].sort((a, b) => a - b)[Math.floor(steps.length / 2)];
  // in every step the picture changes, but no step may stand out from its neighbours
  const pops = steps.map((v, k) => (k && k < steps.length - 1 ? v - Math.max(steps[k - 1], steps[k + 1]) : 0));
  check(`going up through the top ${what}, no frame stands out: ${Math.max(...pops).toFixed(2)} of 255 above its neighbours, and steps are ${usual.toFixed(2)} as a rule`,
    Math.max(...pops) < Math.max(0.8, 0.6 * usual), steps);
}

// ---------------------------------------------------------------- the weather changes
for (const [from, to, after] of [['clear', 'fog', 2], ['clear', 'fog', 7], ['fog', 'clear', 9], ['fog', 'rain', 5.5], ['rain', 'fog', 8.5]]) {
  const steps = await trial(`
    const views = t.drive(13_600);
    await t.go(...views);
    t.weather(arg[0], 13);
    t.shoot(...views);
    g.conditions.setWeather(arg[1]);
    const { atmosphere } = g.world.ctx;
    for (let left = arg[2] * 60; left > 0; left--) {
      g.conditions.update(1 / 60);
      atmosphere.update(g.camera, 1 / 60);
      if (left === 10) atmosphere.outdated = true; // all pictures of the sky and the fog are made again, as after a jump, and go on from there as in the game
      if (left <= 10) atmosphere.prepare(g.renderer.gl);
    }
    const { ocean } = g.world;
    ocean.mesh.material.visible = false;
    const own = atmosphere.update;
    atmosphere.update = (camera) => own.call(atmosphere, camera, 1 / 60);
    const steps = [];
    let last = null;
    for (let k = 0; k < 14; k++) {
      g.conditions.update(1 / 60);
      const { update } = g.conditions;
      g.conditions.update = () => {};
      t.shoot(...views);
      g.conditions.update = update;
      const now = t.pixels();
      if (last) steps.push(+t.change(now, last).toFixed(3));
      last = now;
    }
    delete atmosphere.update;
    delete g.conditions.update;
    ocean.mesh.material.visible = true;
    return steps;`, [from, to, after]);
  const { usual, most, ok } = calm(steps);
  check(`${after} s on the way from ${from} to ${to} no part of the picture changes by more than ${most.toFixed(2)} of 255 from frame to frame, `
    + `and by ${usual.toFixed(2)} as a rule`, ok, steps);
}

// ---------------------------------------------------------------- lamps in fog
/**
 * From where one looks at the light of the own headlights: the views of the game, and free ones beside the car, in front of it and in the light itself. Metres to the left of the
 * middle of the car, above the road and ahead: of the eye, and of what it looks at.
 */
const VIEWS = {
  seat: null, hood: null, chase: null, orbit: null, beside: [[-7, 1.8, 2], [0, 0.6, 3]], 'in front of the car': [[1.2, 1.3, 9], [0, 0.6, 2]], 'in the light': [[0.65, 0.8, 3], [0.65, 0.75, 12]],
};
/** A straight and level stretch of road in the fog, metres along the route. */
const STRAIGHT = 4960;
/** Most that the few looks at the beam may be off along any line of sight, compared with four hundred. Where there is less light than `least`, units, nobody sees any. */
const LOOKS = { off: 0.06, least: 0.004 };
await trial(`
  await t.go(...t.drive(arg));
  t.weather('fog', 22.75);
  const { vehicle, section: { road } } = g;
  const place = road.offset(arg, 1.8);
  vehicle.place(place.x, place.y, place.z, road.at(arg).heading, 0, () => place);
  vehicle.present(1, 0);
  const draw = g.renderer.render, V = g.camera.position.constructor;
  t.outdoors = g.outdoors.update;
  g.outdoors.update = () => {};
  /** Lets the lamps come on, and the eyes get used to them, which nobody has to see. */
  t.lamps = (headlights) => {
    vehicle.outside.headlights = headlights;
    g.renderer.render = () => {};
    for (let k = 0; k < 240; k++) g.frame(1 / 60);
    g.renderer.render = draw;
  };
  t.view = (name, places) => {
    if (places) {
      const floor = place.y - vehicle.object.position.y;
      g.cameras.mode = 'fly';
      g.cameras.update = () => {
        const [from, to] = places.map(([x, y, z]) => vehicle.object.localToWorld(new V(x, floor + y, z)));
        g.camera.position.copy(from);
        g.camera.lookAt(to);
        g.camera.updateMatrixWorld(true);
      };
    } else {
      delete g.cameras.update;
      g.cameras.mode = name;
      g.cameras.snap();
    }
    for (let k = 0; k < 3; k++) g.frame(1 / 60);
  };
  /** Brightness of a spot on the page, on average over so many pixels to each side of a place in the scene. */
  t.spot = (px, at, half = 0) => {
    const { drawingBufferWidth: w, drawingBufferHeight: h } = g.renderer.gl.getContext();
    const p = at.project(g.camera);
    const [cx, cy] = [Math.round((0.5 + 0.5 * p.x) * w), Math.round((0.5 + 0.5 * p.y) * h)];
    let sum = 0;
    for (let j = cy - half; j <= cy + half; j++) for (let i = cx - half; i <= cx + half; i++) sum += 0.2126 * px[(j * w + i) * 4] + 0.7152 * px[(j * w + i) * 4 + 1] + 0.0722 * px[(j * w + i) * 4 + 2];
    return sum / (2 * half + 1) ** 2;
  };
  /** So many metres ahead on the road and to the right of its middle. */
  t.onRoad = (px, ahead, aside, half) => {
    const { x, y, z } = road.offset(arg + ahead, aside);
    return t.spot(px, new V(g.origin.toLocalX(x), y, g.origin.toLocalZ(z)), half);
  };
  /** So many degrees above the way that the car goes. */
  t.above = (px, degrees) => t.spot(px, new V(0, Math.tan((degrees * Math.PI) / 180), 1).applyQuaternion(vehicle.object.quaternion).multiplyScalar(1000).add(g.camera.position), 3);`, STRAIGHT);

// the light in front of the car is added up from a few looks at the beam of each lamp. Too few, or in the wrong places, show as a ladder of white bars on the road
const bars = await trial(`
  const { Painter } = await import('/src/world/ocean/Painter.ts');
  const { fogGlow: { own }, gl, target: { constructor: Target } } = g.renderer;
  const { uniforms, fragmentShader } = own.material;
  const [w, h] = [96, 54];
  const many = new Painter('FogGlowMany', uniforms, fragmentShader.replace('varying vec2 vUv;', '').replace(/LOOKS = \\d+;/, 'LOOKS = 400;'));
  if (!many.material.fragmentShader.includes('LOOKS = 400;')) throw new Error('fogLight.ts says in another way how many looks it takes: this test has to know');
  const target = new Target(w, h, { type: 1015, depthBuffer: false });
  const read = (painter) => {
    painter.paint(gl, target);
    const px = new Float32Array(w * h * 4);
    gl.readRenderTargetPixels(target, 0, 0, w, h, px);
    return px;
  };
  const { sharedNumbers: { lampValues: values } } = await import('/src/render/sharedNumbers.ts');
  const HIGH = 11; // the share of the high beam, in the row of the first pair that tells the way ahead
  const seen = {};
  t.lamps('low');
  for (const [name, places] of Object.entries(arg[0])) {
    t.view(name, places);
    const kept = [values[HIGH], uniforms.loss.value];
    let [worst, most, bright] = [0, 0, 0];
    for (const high of [0, 1]) for (const loss of [0.03, 0.001]) {
      values[HIGH] = high;
      g.renderer.shared.send();
      uniforms.loss.value = loss;
      const [few, all] = [read(own), read(many)];
      for (let k = 1; k < few.length; k += 4) {
        worst = Math.max(worst, Math.abs(few[k] - all[k]) / (all[k] + arg[1]));
        most = Math.max(most, all[k]);
        if (all[k] > arg[1]) bright++;
      }
    }
    [values[HIGH], uniforms.loss.value] = kept;
    seen[name] = { worst: +worst.toFixed(3), most: +most.toFixed(3), bright: +(bright / (4 * w * h)).toFixed(3) };
  }
  target.dispose();
  many.dispose();
  return seen;`, [VIEWS, LOOKS.least]);
for (const [name, { worst, most, bright }] of Object.entries(bars)) {
  check(`one's own light in fog and in rain, looking from ${name}, is off by ${(100 * worst).toFixed(1)}% at most`, worst < LOOKS.off && most > 0.05 && bright > 0.01, bars[name]);
}

// high beams put up a wall of light in fog, but eyes get used to it: one still sees the road, though low beams are better
const own = {};
for (const headlights of ['low', 'high']) {
  await trial('t.lamps(arg);', headlights);
  for (const view of ['seat', 'hood', 'chase']) {
    (own[view] ??= {})[headlights] = await trial(`
      t.view(arg);
      const px = t.pixels();
      /** How far the white line at the edge of the lane stands out from the asphalt beside it. */
      const line = (ahead) => {
        const across = Array.from({ length: 21 }, (_, k) => t.onRoad(px, ahead, 2.9 + k * 0.05));
        const asphalt = [1.8, 2.1, 2.4].map((aside) => t.onRoad(px, ahead, aside, 1)).reduce((a, b) => a + b) / 3;
        return +(Math.max(...across) - asphalt).toFixed(1);
      };
      let white = 0;
      for (let k = 0; k < px.length; k += 4) if (Math.min(px[k], px[k + 1], px[k + 2]) > 245) white++;
      return { near: line(15), far: line(40), white: white / (px.length / 4), glow: +(t.above(px, 2.5) - t.above(px, 12)).toFixed(1), sky: +t.above(px, 12).toFixed(1) };`, view);
    await page.screenshot({ path: `${out}/${quality}-own-light-${view}-${headlights}.png` });
  }
}
await trial('g.outdoors.update = t.outdoors;');
for (const [view, { low, high }] of Object.entries(own)) {
  check(`${view}: with high beams the fog ahead glows (${high.glow} of 255 brighter than higher up, with low beams ${low.glow}), and all the rest is darker than with low beams (${high.sky} and ${low.sky})`,
    high.glow > 15 && low.glow < 0.6 * high.glow && high.sky < 0.8 * low.sky, { low, high });
  check(`${view}: the line at the edge of the lane stands out by ${high.near} of 255 at 15 m and by ${high.far} at 40 m in high beams, and by ${low.near} and ${low.far} in low beams; nothing is burnt out`,
    high.near > 14 && low.near > 14 && low.far > 1.05 * high.far && high.white < 0.005 && low.white < 0.005, { low, high });
}

// ---------------------------------------------------------------- work per frame
const work = await trial(`
  const { atmosphere } = g.world.ctx;
  const spent = {};
  for (const weather of ['clear', 'fog']) {
    t.weather(weather, 13);
    atmosphere.update(g.camera, 1 / 60);
    let best = Infinity;
    for (let run = 0; run < 6; run++) { // the computer may be busy with something else: the best run counts
      const began = performance.now();
      for (let k = 0; k < 200; k++) atmosphere.update(g.camera, 1 / 60);
      best = Math.min(best, (performance.now() - began) / 200);
    }
    spent[weather] = best;
  }
  return spent;`);
check(`fog takes ${(work.fog - work.clear).toFixed(3)} ms of script per frame`, work.fog - work.clear < SCRIPT, work);

checkConsole(problems);
await browser.close();
finish(server);
