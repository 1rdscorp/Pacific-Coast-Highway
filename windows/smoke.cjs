// Looks whether the finished program works: does the game start, drive, sound and draw, all from its own files? Used by test.mjs.
const { writeFileSync } = require('node:fs');

exports.smoke = async (window, wheel, file) => {
  const { app } = require('electron');
  const { webContents: page } = window;
  const said = [];
  const report = { said, versions: process.versions.chrome, platform: process.platform };
  const done = (code) => { writeFileSync(file, JSON.stringify(report, null, 1)); app.exit(code); };
  setTimeout(() => { report.late = true; done(2); }, 240_000);
  page.on('console-message', ({ level, message }) => { if (level === 'error' || level === 'warning') said.push(message.slice(0, 300)); });
  page.on('did-fail-load', (_, code, text) => { report.failed = `${code} ${text}`; });
  const see = (code) => page.executeJavaScript(`(${code})()`, true);
  const until = async (code) => { while (!(await see(code).catch(() => false))) await new Promise((r) => setTimeout(r, 500)); };
  try {
    await until('() => document.body.dataset.state === "loaded"');
    if (process.env.PRETENDED_DLL) { // from the page to the motor and back. While the page is busy the motor goes slack, as it should: so until there was a quiet second and a half
      await see('() => { const { wheel } = window.pchDesktop; window.heard = []; wheel.hear((news) => { if (/^(seen|looked|doing|state)/.test(news)) return; window.heard.push(news); if (news.startsWith("open")) wheel.tell("try"); }); wheel.tell("open 346e 0004"); }');
      await until('() => window.heard.length > 1');
      await see(`() => new Promise((done) => { let k = 0, last = performance.now(); const begun = last; const each = setInterval(() => { const now = performance.now(); if (now - last > 80) k = 0; last = now; window.pchDesktop.wheel.tell("force 1 17 0.01 0.1 0 0 0 0 0 0.3 0.3"); if (++k > 90 || now - begun > 60000) { clearInterval(each); done(); } }, 17); })`);
      report.wheel = await see('() => window.heard');
    }
    report.start = await see('() => ({ title: document.title, bridge: Object.keys(window.pchDesktop ?? {}), cards: document.querySelectorAll(".vehicles label").length, origin: location.origin, secure: isSecureContext })');
    // it fills the screen, and the button in the menu changes that
    const label = () => see('() => document.querySelector(".desktop .button")?.textContent');
    const settle = () => new Promise((r) => setTimeout(r, 1500));
    report.screen = [window.isFullScreen(), await label()];
    await see('() => document.querySelector(".desktop .button").click()');
    await settle();
    report.screen.push(window.isFullScreen(), await label());
    await see('() => document.querySelector(".desktop .button").click()');
    await settle();
    report.screen.push(window.isFullScreen(), await label());
    await see('() => { localStorage.setItem("pch.smoke", "1"); document.querySelector(".start .go .button").click(); }');
    await until('() => document.body.dataset.playing === "driving" || document.querySelector(".display")?.checkVisibility()');
    await new Promise((r) => setTimeout(r, 4000));
    report.drive = await see(`() => { const gl = document.createElement("canvas").getContext("webgl2"); const info = gl?.getExtension("WEBGL_debug_renderer_info");
      return { card: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : null, kept: localStorage.getItem("pch.smoke"), text: document.querySelector(".display")?.innerText.slice(0, 200) }; }`);
    writeFileSync(file.replace(/\.json$/, '.png'), (await page.capturePage()).toPNG());
    report.ok = true;
    done(0);
  } catch (e) {
    report.error = String(e);
    done(1);
  }
};
