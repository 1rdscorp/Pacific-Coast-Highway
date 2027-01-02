// The Windows program: a window of its own for the game, which is all inside, so it needs no internet. It also starts the little program that lets a steering wheel push back
// (wheel.cjs). How to build it: docs/WINDOWS.md.
const { app, BrowserWindow, ipcMain, Menu, net, powerSaveBlocker, protocol, session, shell } = require('electron');
const { mkdtempSync, readFileSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, normalize, sep } = require('node:path');
const { pathToFileURL } = require('node:url');
const { Diary } = require('./diary.cjs');
const { Wheel } = require('./wheel.cjs');

const GAME = join(__dirname, 'game');
const HOME = 'game://pch/index.html';
/** For the test of the finished program (test.mjs): --smoke-test=<file> writes there what it sees, and ends. */
const TEST = process.argv.find((a) => a.startsWith('--smoke-test='))?.slice('--smoke-test='.length);
/** For freezes.mjs, which starts it from the folder of the source. The installed program does not have that file. */
const FREEZES = process.env.PCH_FREEZES;
if (FREEZES) app.setPath('userData', mkdtempSync(join(tmpdir(), 'freezes-'))); // as on a computer that has never seen the game: no shader is there from the last time

app.setAppUserModelId('game.pacific-coast-highway');
if (!TEST && !app.requestSingleInstanceLock()) app.quit();
// laptops with two graphics cards: the game wants the fast one
app.commandLine.appendSwitch('force_high_performance_gpu');
// if the driver of the graphics card has to start again, the game may go on drawing afterward, also the third time
app.disableDomainBlockingFor3DAPIs();
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// the game has to look like a page from a web server: its workers, sounds and memory need that
protocol.registerSchemesAsPrivileged([{ scheme: 'game', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

/** A file of the game, and nothing outside of its folder. */
function fileOf(url) {
  const { host, pathname } = new URL(url);
  const path = normalize(join(GAME, decodeURIComponent(pathname)));
  return host === 'pch' && path.startsWith(GAME + sep) ? path : null;
}

/** Whether the game fills the screen. It does, until the player wants a window, and that is kept for the next time. */
const WINDOW = () => join(app.getPath('userData'), 'window.json');
const wantsFull = () => { try { return JSON.parse(readFileSync(WINDOW(), 'utf8')).full !== false; } catch { return true; } };
const keepFull = (full) => { try { writeFileSync(WINDOW(), JSON.stringify({ full })); } catch { /* then it is asked for again */ } };

let window = null;
app.on('second-instance', () => {
  if (window?.isMinimized()) window.restore();
  window?.focus();
});

app.whenReady().then(() => {
  protocol.handle('game', (request) => {
    const path = fileOf(request.url);
    return path ? net.fetch(pathToFileURL(path).href).catch(() => new Response(null, { status: 404 })) : new Response(null, { status: 404 });
  });
  // it asks nobody for anything: no camera, no place, no messages. Only what a game in a window needs
  const allowed = new Set(['fullscreen', 'pointerLock', 'screen-wake-lock', 'keyboardLock']);
  session.defaultSession.setPermissionRequestHandler((_, what, answer) => answer(allowed.has(what)));
  session.defaultSession.setPermissionCheckHandler((_, what) => allowed.has(what));
  Menu.setApplicationMenu(null);

  window = new BrowserWindow({
    width: 1600, height: 900, minWidth: 640, minHeight: 400, show: false, backgroundColor: '#dfe7ea', title: 'Pacific Coast Highway', icon: join(__dirname, 'icon.ico'),
    webPreferences: { preload: join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: true, spellcheck: false },
  });
  window.once('ready-to-show', () => {
    if (FREEZES) window.setContentSize(640, 400);
    else window.maximize(); // so large it is again when one leaves the full screen
    window.show();
    if (!FREEZES && wantsFull()) window.setFullScreen(true);
  });
  for (const [event, full] of [['enter-full-screen', true], ['leave-full-screen', false]]) {
    window.on(event, () => {
      window.webContents.send('full', full);
      keepFull(full);
    });
  }
  // links, such as those of the map data, open in the browser; the window stays with the game
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:/.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('game://pch/')) e.preventDefault(); });
  window.webContents.on('before-input-event', (e, { type, key, alt, control }) => {
    if (type !== 'keyDown') return;
    if (key === 'F11' || (key === 'Enter' && alt)) {
      window.setFullScreen(!window.isFullScreen());
      e.preventDefault();
    } else if (control && ['+', '-', '=', '0'].includes(key)) e.preventDefault(); // the page would grow or shrink
  });
  powerSaveBlocker.start('prevent-display-sleep');

  const told = new Set();
  const wheel = new Wheel(join(process.resourcesPath, 'wheel-feedback.exe'), (news) => {
    // what there is comes again and again
    if (news !== 'looked' && !(news.startsWith('seen') && told.has(news))) diary.write(`wheel: ${news}`);
    told.add(news);
    if (!window?.isDestroyed()) window.webContents.send('wheel', news);
  }, TEST && process.env.PRETENDED_DLL);
  const diary = new Diary(window);
  diary.again = () => {
    wheel.stop();
    app.releaseSingleInstanceLock();
    app.relaunch({ args: ['--low'] });
    setTimeout(() => app.exit(0), 300); // the wheel has let go by then
  };
  const mine = (e) => e.sender === window?.webContents;
  ipcMain.on('wheel', (e, line) => { if (mine(e)) wheel.tell(line); });
  ipcMain.on('note', (e, line) => { if (mine(e)) diary.hear(line); });
  ipcMain.on('window', (e, what) => {
    if (!mine(e)) return;
    if (what === 'tell') window.webContents.send('full', window.isFullScreen() || (!window.isVisible() && wantsFull()));
    else if (what === 'quit') window.close();
    else if (what === 'full' || what === 'window') window.setFullScreen(what === 'full');
  });
  // whatever becomes of the page, the wheel goes slack
  window.webContents.on('render-process-gone', () => wheel.stop());
  window.webContents.on('did-start-navigation', (d) => { if (d.isMainFrame && !d.isSameDocument) wheel.stop(); });
  window.on('blur', () => wheel.tell('slack'));
  window.on('closed', () => { window = null; });
  app.on('will-quit', () => wheel.stop());

  if (FREEZES) return void require('./freezes.cjs').freezes(window, FREEZES, `${HOME}?${process.env.PCH_QUERY ?? 'quality=medium'}`);
  void window.loadURL(HOME + (TEST ? '?quality=low&traffic=none' : process.argv.includes('--low') ? '?quality=low' : ''));
  if (TEST) require('./smoke.cjs').smoke(window, wheel, TEST);
});
app.on('window-all-closed', () => app.quit());
