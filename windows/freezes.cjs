// Looks for moments in which the picture stands still, and for what the computer does meanwhile. Not part of the installed program: freezes.mjs starts Electron with it.
// It drives through the finished game as a player would, on Windows with Direct3D, which translates every shader a second time and can do so in the middle of a drive.
const { app, contentTracing } = require('electron');
const { copyFileSync, writeFileSync } = require('node:fs');

/** Runs in the page before the game: notes long frames, long calls of the graphics card, and shaders. */
const watch = () => {
  const seen = (window.seen = { frames: [], calls: [], programs: 0, links: [], marks: [] });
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
      if (name === 'linkProgram') seen.links.push(Math.round(t));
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

exports.freezes = async (window, file, home) => {
  const page = window.webContents;
  const said = [];
  const report = { said, steps: [] };
  const finish = () => writeFileSync(file, JSON.stringify(report));
  page.on('console-message', ({ level, message }) => { if (level === 'error' || level === 'warning') said.push(message.slice(0, 300)); });
  app.on('child-process-gone', (_, d) => said.push(`gone: ${JSON.stringify(d)}`));
  setTimeout(async () => {
    report.late = true;
    report.seen = await Promise.race([see('() => window.seen'), wait(5)]).catch(() => undefined);
    report.state = await Promise.race([see('() => ({ state: window.pch?.state, page: document.body.dataset.state, waiting: window.pch?.renderer.waiting, not: window.pch?.renderer.gl.info.programs.filter((p) => !p.isReady()).map((p) => p.name) })'), wait(5)]).catch(String);
    finish();
    app.exit(2);
  }, 25 * 60_000);
  const see = (code) => page.executeJavaScript(`(${code})()`, true);
  const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
  const until = async (code) => { while (!(await see(code).catch(() => false))) await wait(0.25); };
  await contentTracing.startRecording({ included_categories: ['gpu.angle', 'blink.user_timing', '__metadata'], recording_mode: 'record-until-full', trace_buffer_size_in_kb: 400_000 });
  const begun = Date.now();
  const tell = (what) => console.log(`${((Date.now() - begun) / 1000).toFixed(0)} s: ${what}`);
  page.on('render-process-gone', (_, d) => said.push(`page gone: ${JSON.stringify(d)}`));
  const step = async (name, code, seconds) => {
    tell(name);
    await see(`() => window.mark(${JSON.stringify(name)})`);
    if (code) await see(code);
    await wait(seconds);
    report.steps.push(name);
  };
  /** The same with something that has to come true, which takes longer where there are few pictures a second. */
  const reach = async (name, code, seconds, there) => {
    await step(name, code, seconds);
    for (let k = 0; k < 120 && !(await see(there)); k++) await wait(2);
  };
  const key = (code, type) => `window.dispatchEvent(new KeyboardEvent("${type}", { code: "${code}", bubbles: true }));`;
  const trail = (id, s) => `() => window.pch.goTo(${s}, 1, false, 0, window.pch.section.byways.find((b) => b.id === "${id}"))`;
  // keys count for nothing until the fog in front of a new place has gone
  const arrived = '() => window.pch.state === "driving" && window.pch.world.built && !window.pch.renderer.waiting && !window.pch.ui.covered';
  try {
    await window.loadURL('about:blank'); // there has to be a page to talk to
    page.debugger.attach();
    await page.debugger.sendCommand('Page.enable');
    await page.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: `(${watch})()` });
    void window.loadURL(home);
    await until('() => document.body.dataset.state === "loaded"');
    tell('loaded');
    report.card = await see('() => { const { gl } = window.pch.renderer.gl.getContext ? { gl: window.pch.renderer.gl.getContext() } : {}; const i = gl.getExtension("WEBGL_debug_renderer_info"); return [gl.getParameter(i.UNMASKED_RENDERER_WEBGL), window.pch.renderer.sideBySide, window.pch.quality]; }');
    await step('start', '() => document.querySelector(".start .go .button").click()', 0);
    await until('() => window.pch.state === "driving" && window.pch.world.built && !window.pch.renderer.waiting');
    writeFileSync(file.replace(/\.json$/, '-shaders.json'), JSON.stringify(await see(`${shaders}`)));
    await step('auto-drive', '() => window.pch.setAutodrive(true)', 25);
    // off the road, where the tires raise dust
    await step('dust', `() => {
      const g = window.pch, road = g.section.road, at = g.where().s, p = road.at(at), heading = p.heading, side = 5.2;
      g.vehicle.place(p.x - Math.cos(heading) * side * 1, p.y + 0.3, p.z - Math.sin(heading) * side * 1, heading, 20);
      const look = setInterval(() => { window.dust = Math.max(window.dust ?? 0, g.effects.dust.ring.made); }, 50);
      setTimeout(() => clearInterval(look), 120000);
    }`, 5);
    for (let k = 0; k < 45 && !(await see('() => window.dust > 20')); k++) await wait(2); // few pictures a second mean slow motion
    for (const view of ['seat', 'hood', 'orbit', 'chase']) await step(`view ${view}`, `() => { window.pch.cameras.mode = "${view}"; }`, 12);
    await step('rain', '() => window.pch.conditions.setWeather("rain", true)', 15);
    await step('fog', '() => window.pch.conditions.setWeather("fog", true)', 12);
    await step('night', '() => { window.pch.conditions.setWeather("clear", true); window.pch.conditions.setTime(22.75); }', 15);
    await step('sunset', '() => window.pch.conditions.setTime(20.2)', 12);
    await step('day', '() => window.pch.conditions.setTime(13)', 10);
    await step('bridge', '() => window.pch.goTo(8793, 1)', 25);
    await step('supercar', '() => { void window.pch.setVehicle("supercar"); }', 25);
    // the 4x4s, the trails, a river and the winch
    await step('SUV', '() => window.pch.setVehicle("suv")', 12);
    await reach('easy trail', trail('fog-meadow', 150), 2, arrived);
    await step('auto-drive on the trail', '() => window.pch.setAutodrive(true)', 20);
    await reach('medium trail', trail('steelhead-crossing', 474), 2, arrived);
    await reach('river', `() => {
      window.water = 0; // millimeters
      const look = setInterval(() => { window.water = Math.max(window.water, ...window.pch.vehicle.tyres.map((t) => t.water ?? 0)); }, 50);
      setTimeout(() => clearInterval(look), 120000);
      ${key('KeyW', 'keydown')}
    }`, 15, '() => window.water > 300');
    await step('out of the river', `() => { ${key('KeyW', 'keyup')} }`, 1);
    await step('open 4x4', '() => window.pch.setVehicle("open4x4")', 12);
    await reach('difficult trail', trail('condor-ladder', 686), 2, arrived);
    await reach('winch', `() => {
      const press = () => { if (!window.pch.vehicle.dash.offroad.winch.hooked && !window.pch.ui.covered) { ${key('Backslash', 'keydown')} ${key('Backslash', 'keyup')} } };
      const again = setInterval(press, 5000);
      setTimeout(() => clearInterval(again), 200000);
      press();
    }`, 4, '() => window.pch.vehicle.dash.offroad.winch.hooked');
    report.hooked = await see('() => window.pch.vehicle.dash.offroad.winch.hooked && !!window.pch.scene.getObjectByName("winch rope")?.visible');
    await step('pull', `() => { ${key('BracketRight', 'keydown')} }`, 10);
    await step('rain on the trail', `() => { ${key('BracketRight', 'keyup')} window.pch.conditions.setWeather("rain", true); }`, 12);
    await step('night on the trail', '() => { window.pch.conditions.setWeather("clear", true); window.pch.conditions.setTime(22.75); window.pch.cameras.mode = "seat"; }', 15);
    await step('end', null, 0);
    report.seen = await see('() => window.seen');
    report.stats = await see('() => ({ dust: window.dust, water: window.water, programs: window.pch.renderer.gl.info.programs.length })');
    writeFileSync(file.replace(/\.json$/, '.png'), (await page.capturePage()).toPNG());
  } catch (e) { report.error = String(e?.stack ?? e); }
  copyFileSync(await contentTracing.stopRecording(), file.replace(/\.json$/, '-trace.json')); // it may lie on another disk
  finish();
  app.exit(report.error ? 1 : 0);
};
