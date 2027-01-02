// Looks for moments in which the picture stands still, and for what the computer does meanwhile. Not part of the installed program: main.cjs starts it with PCH_FREEZES=<report.json>, and freezes.mjs judges.
// It drives through the finished game as a player would, on Windows with Direct3D, which translates every shader a second time and can do so in the middle of a drive.
// PCH_WAY says which way: `highway`, `trails`, which begins on the highway too, or `off-road`, from the start screen to a trail in the mode Off-Road.
const { app, contentTracing } = require('electron');
const { copyFileSync, writeFileSync } = require('node:fs');

/** After so many minutes it ends, wherever it is. */
const LONGEST = 25;
/** So many seconds it waits for something that has to come true in a step. That takes long where there are few pictures a second. */
const PATIENCE = 300;

/** Runs in the page before the game: notes long frames, long calls of the graphics card, and every shader that is asked for, with its name. */
const watch = () => {
  const seen = (window.seen = { frames: [], calls: [], links: [], marks: [] });
  window.mark = (name) => { seen.marks.push([performance.now(), name]); performance.mark(`pch:${name}`); };
  let last = performance.now();
  const each = () => { const now = performance.now(); seen.frames.push([Math.round(now), Math.round(now - last)]); last = now; requestAnimationFrame(each); };
  requestAnimationFrame(each);
  const gl = WebGL2RenderingContext.prototype;
  for (const name of Object.getOwnPropertyNames(gl)) {
    const own = Object.getOwnPropertyDescriptor(gl, name);
    if (typeof own.value !== 'function') continue;
    gl[name] = function (...args) {
      const t = performance.now();
      const answer = own.value.apply(this, args);
      const took = performance.now() - t;
      if (took > 15) seen.calls.push([Math.round(t), name, Math.round(took)]);
      if (name === 'linkProgram') {
        const text = this.getShaderSource(this.getAttachedShaders(args[0])[0]); // three.js writes there what it is for
        seen.links.push([Math.round(t), (text.match(/SHADER_NAME (\w+)/) ?? text.match(/SHADER_TYPE (\w+)/))?.[1] ?? '?']);
      }
      return answer;
    };
  }
};

/** Every shader as the game has written it. */
const shaders = () => {
  const gl = window.pch.renderer.gl.getContext();
  return window.pch.renderer.gl.info.programs.map((p) => ({
    name: p.name, uses: p.usedTimes, log: gl.getProgramInfoLog(p.program),
    shaders: gl.getAttachedShaders(p.program).map((s) => ({ type: gl.getShaderParameter(s, gl.SHADER_TYPE) === gl.VERTEX_SHADER ? 'vs' : 'ps', source: gl.getShaderSource(s) })),
  }));
};

/** Runs in the page during the drive: what has been there since the step began, however short it was. */
const look = () => {
  window.had = {};
  setInterval(() => {
    const { pch: g, had } = window, { vehicle: v, world, scene, origin } = g;
    if (!v || !world) return;
    const { x, z } = v.object.position, [mx, mz] = [origin.toMapX(x), origin.toMapZ(z)];
    const around = ({ position: p, geometry: { boundingBox: b } }) => b && mx > p.x + b.min.x && mx < p.x + b.max.x && mz > p.z + b.min.z && mz < p.z + b.max.z;
    had.dust ||= g.effects?.dust.ring.made > 20;
    had.stones ||= world.parts.some(({ stones, batch }) => stones && batch?.mesh.visible && stones.some((stone) => stone.alive && !stone.rests)); // in the air: some may still lie there from before
    had.creek ||= scene.getObjectsByProperty('name', 'creek').some((mesh) => mesh.visible && around(mesh)); // the water round the vehicle is painted
    had.river ||= had.creek && v.tyres.some(({ water }) => water > 300); // millimeters
    had.cable ||= !!v.dash.offroad?.winch.hooked && !!scene.getObjectByName('winch rope')?.visible;
  }, 50);
};

/** What the steps below have at hand in the page. */
const HAND = `
  const g = window.pch, { had } = window, standing = () => Math.abs(g.vehicle.speed) < 0.5;
  const key = (code, ...types) => { for (const type of types) window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true })); };
  const trail = (id, s) => { g.setAutodrive(false); g.goTo(s, 1, false, 0, g.section.byways.find((b) => b.id === id)); };
  // keys count for nothing until the fog in front of a new place has gone
  const arrived = () => g.state === 'driving' && g.world.built && !g.renderer.waiting && !g.ui.covered;
`;

/**
 * One step: its name, how many seconds it goes on at least, what the player does (`does`), and what has to come true before the next step (`until`). If that never comes, `or` says what is wrong.
 * `changes`: there is a new vehicle or another picture quality, or the world is new, so that shaders may be asked for and the page may wait.
 */
const step = (name, seconds, does, { until = 'true', or = `"${name}" has not come to its end`, changes = false } = {}) => ({ name, seconds, does, until, or, changes });
const views = (where, seconds) => ['seat', 'hood', 'orbit', 'chase'].map((view) => step(`view ${view}${where}`, seconds, `g.cameras.mode = "${view}"`));
const vehicle = (name, id) => step(name, 10, `await g.setVehicle("${id}")`, { until: `g.there === "${id}" && arrived()`, changes: true });
const begin = step('start', 0, 'document.querySelector(".start .go .button").click()', { until: 'arrived()', changes: true });

/** What most players do first. */
const HIGHWAY = [
  begin,
  step('auto-drive', 25, 'g.setAutodrive(true)'),
  // off the road, where the tires raise dust
  step('dust', 5, `
    const { road } = g.section, p = road.at(g.where().s), side = 5.2;
    g.vehicle.place(p.x - Math.cos(p.heading) * side, p.y + 0.3, p.z - Math.sin(p.heading) * side, p.heading, 20);
  `, { until: 'had.dust', or: 'there was no dust' }),
  ...views('', 12),
  step('rain', 15, 'g.conditions.setWeather("rain", true)'),
  step('fog', 12, 'g.conditions.setWeather("fog", true)'),
  step('night', 15, 'g.conditions.setWeather("clear", true); g.conditions.setTime(22.75)'),
  step('sunset', 12, 'g.conditions.setTime(20.2)'),
  step('day', 10, 'g.conditions.setTime(13)'),
  step('bridge', 15, 'g.goTo(8793, 1)', { until: 'arrived()' }),
  vehicle('supercar', 'supercar'),
];
/** From the highway to both 4x4s, the trails, the winch and a river. */
const TRAILS = [
  begin,
  vehicle('open 4x4', 'open4x4'),
  step('difficult trail', 2, 'trail("condor-ladder", 686)', { until: 'arrived() && standing()' }), // the winch wants it to stand
  step('winch', 4, 'key("Backslash", "keydown", "keyup")', { until: 'had.cable', or: 'the winch has not been hooked on' }),
  step('pull', 10, 'key("BracketRight", "keydown")'),
  ...views(' of the open 4x4 on a trail', 7),
  step('rain on a trail', 12, 'key("BracketRight", "keyup"); g.conditions.setWeather("rain", true)'),
  step('night on a trail', 12, 'g.conditions.setWeather("clear", true); g.conditions.setTime(22.75); g.cameras.mode = "seat"'),
  step('high beams on a trail', 7, 'g.outdoors.press("highBeams")'),
  step('sunrise on a trail', 10, 'g.conditions.setTime(6.1); g.cameras.mode = "chase"'),
  step('back to the highway', 7, 'g.conditions.setTime(13); g.goTo(8793, 1)', { until: 'arrived()' }),
  vehicle('SUV', 'suv'),
  step('easy trail', 2, 'trail("fog-meadow", 150)', { until: 'arrived()' }),
  step('auto-drive on a trail', 15, 'g.setAutodrive(true)'),
  ...views(' of the SUV on a trail', 7),
  // with the parking brake the rear wheels slide, as long as they are not tied to those in front
  step('stones', 3, `
    const { byway, s } = g.whereabouts.here, p = byway.at(s);
    g.setAutodrive(false);
    g.vehicle.setUp("2H");
    g.vehicle.place(p.x, p.y + 0.3, p.z, p.heading, 10);
    key("Space", "keydown");
  `, { until: 'had.stones', or: 'no tire has thrown up stones' }),
  step('medium trail', 2, 'key("Space", "keyup"); trail("steelhead-crossing", 474)', { until: 'arrived()' }),
  step('river', 15, 'key("KeyW", "keydown")', { until: 'had.river', or: 'nobody has been in the river, with its water around him' }),
  step('out of the river', 1, 'key("KeyW", "keyup")'),
  step('another picture quality at the river', 7, 'g.setQuality(g.quality === "medium" ? "low" : "medium")', { until: 'arrived() && had.creek', or: 'the river has not come back in another picture quality', changes: true }),
];
/** As one comes to the trails from the start screen, in a program that has painted nothing else so far. */
const OFF_ROAD = [
  step('the mode Off-Road', 0, 'for (const what of ["offroad", "condor-ladder"]) document.querySelector(`input[value=${what}]`).click()', { until: 'g.there === "suv" && !g.renderer.waiting', changes: true }),
  begin,
  step('the first yards of a trail', 15, 'key("KeyW", "keydown")'),
  ...views(' on a trail', 7),
];

exports.freezes = async (window, file, home) => {
  const page = window.webContents;
  const steps = { highway: HIGHWAY, trails: TRAILS, 'off-road': OFF_ROAD }[process.env.PCH_WAY ?? 'highway'];
  const said = [];
  const report = { said, steps: [], never: [], changes: ['loading', ...steps.filter((s) => s.changes).map((s) => s.name)] };
  const finish = () => writeFileSync(file, JSON.stringify(report));
  page.on('console-message', ({ level, message }) => { if (level === 'error' || level === 'warning') said.push(message.slice(0, 300)); });
  app.on('child-process-gone', (_, d) => said.push(`gone: ${JSON.stringify(d)}`));
  setTimeout(async () => {
    report.late = LONGEST;
    report.seen = await Promise.race([see('() => window.seen'), wait(5)]).catch(() => undefined);
    report.state = await Promise.race([see('() => ({ state: window.pch?.state, page: document.body.dataset.state, waiting: window.pch?.renderer.waiting, not: window.pch?.renderer.gl.info.programs.filter((p) => !p.isReady()).map((p) => p.name) })'), wait(5)]).catch(String);
    finish();
    app.exit(2);
  }, LONGEST * 60_000);
  const see = (code) => page.executeJavaScript(`(${code})()`, true);
  const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
  const until = async (code, seconds = Infinity) => {
    for (const begun = Date.now(); !(await see(code).catch(() => false)); await wait(0.25)) if (Date.now() - begun > seconds * 1000) return false;
    return true;
  };
  await contentTracing.startRecording({ included_categories: ['gpu.angle', 'blink.user_timing', '__metadata'], recording_mode: 'record-until-full', trace_buffer_size_in_kb: 400_000 });
  const begun = Date.now();
  const tell = (what) => console.log(`${((Date.now() - begun) / 1000).toFixed(0)} s: ${what}`);
  page.on('render-process-gone', (_, d) => said.push(`page gone: ${JSON.stringify(d)}`));
  const play = async ({ name, seconds, does, until: there, or }) => {
    tell(name);
    const from = await see(`async () => { const { length } = window.seen.frames; window.mark(${JSON.stringify(name)}); window.had = {}; ${HAND} ${does}; return length; }`);
    await wait(seconds);
    if (!(await until(`() => { ${HAND} return ${there}; }`, PATIENCE))) report.never.push(or);
    // the picture that is being painted now still belongs to this step, and with less than three one could not tell which of them has taken long
    await until(`() => window.seen.frames.length > ${Math.max(from + 2, await see('() => window.seen.frames.length'))}`);
    report.steps.push(name);
    if (await see('() => document.body.dataset.state === "failed"')) throw new Error(`the game has given up at "${name}"`);
  };
  try {
    await window.loadURL('about:blank'); // there has to be a page to talk to
    page.debugger.attach();
    await page.debugger.sendCommand('Page.enable');
    await page.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: `(${watch})()` });
    void window.loadURL(home);
    await until('() => document.body.dataset.state === "loaded"');
    tell('loaded');
    report.card = await see('() => { const { renderer, quality } = window.pch; return [renderer.card, renderer.sideBySide, quality]; }');
    await see(`${look}`);
    for (const one of steps) {
      await play(one);
      if (one === begin) writeFileSync(file.replace(/\.json$/, '-shaders.json'), JSON.stringify(await see(`${shaders}`)));
    }
    tell('end');
    report.seen = await see('() => window.seen');
    writeFileSync(file.replace(/\.json$/, '.png'), (await page.capturePage()).toPNG());
  } catch (e) { report.error = String(e?.stack ?? e); }
  copyFileSync(await contentTracing.stopRecording(), file.replace(/\.json$/, '-trace.json')); // it may lie on another disk
  finish();
  app.exit(report.error ? 1 : 0);
};
