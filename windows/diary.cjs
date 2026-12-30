// Writes down how the game is doing, in log.txt beside the settings (%APPDATA%\Pacific Coast Highway), so that one can tell later why a picture stood still. Nothing of it leaves the computer.
const { app, dialog } = require('electron');
const { appendFileSync, existsSync, renameSync, statSync } = require('node:fs');
const os = require('node:os');
const { join } = require('node:path');

/** The file starts afresh beyond this size; the one before is kept as log-before.txt. */
const MOST = 400_000;
/** The page tells every two seconds how it is. After so many seconds without that, while its window is in front, it stands still. */
const SILENT = 20;
/** Complaints of the page that are written down in one session at most. */
const SAID = 60;

class Diary {
  constructor(window) {
    this.file = join(app.getPath('userData'), 'log.txt');
    this.heard = 0;
    /** When the last line about pictures was written down. */
    this.told = 0;
    this.silent = false;
    /** While the player is being asked what to do. */
    this.asking = null;
    this.window = window;
    try { if (existsSync(this.file) && statSync(this.file).size > MOST) renameSync(this.file, join(app.getPath('userData'), 'log-before.txt')); } catch { /* then it grows */ }
    this.write(`==== start: game ${app.getVersion()}, Windows ${os.release()}, ${os.cpus()[0]?.model.trim()} x ${os.cpus().length}, ${Math.round(os.totalmem() / 2 ** 30)} GB`);
    app.getGPUInfo('complete').then(({ gpuDevice = [] }) => {
      const cards = gpuDevice.map((d) => `${d.active ? '*' : ''}${d.vendorId.toString(16)}:${d.deviceId.toString(16)} ${d.deviceString ?? ''} driver ${d.driverVersion ?? '?'}`);
      this.write(`graphics: ${cards.join(' | ')}`);
    }).catch((e) => this.write(`graphics: ${e}`));

    const page = window.webContents;
    let said = 0;
    page.on('console-message', ({ level, message }) => { if ((level === 'error' || level === 'warning') && said++ < SAID) this.write(`page ${level}: ${message.slice(0, 400)}`); });
    page.on('render-process-gone', (_, { reason, exitCode }) => this.write(`the page is gone: ${reason} ${exitCode}`));
    app.on('child-process-gone', (_, { type, name, reason, exitCode }) => this.write(`gone: ${name ?? type}, ${reason} ${exitCode}`));
    window.on('unresponsive', () => this.stuck('does not answer to keys and mouse'));
    window.on('responsive', () => { this.write('it answers again'); this.asking?.abort(); });
    for (const event of ['focus', 'blur', 'minimize', 'restore', 'enter-full-screen', 'leave-full-screen']) window.on(event, () => { this.heard = Date.now(); this.write(event); });
    const look = setInterval(() => {
      if (!this.heard || this.silent || !window.isFocused() || Date.now() - this.heard < SILENT * 1000) return;
      this.silent = true;
      this.stuck(`has said nothing for ${SILENT} s`);
    }, 1000);
    window.on('closed', () => { clearInterval(look); this.write('end'); });
  }

  write(line) {
    try { appendFileSync(this.file, `${new Date().toISOString()} ${line}\n`); } catch { /* a full disk must not stop the game */ }
  }

  /** What the page tells: how many pictures there were since the last time, and what it is doing. */
  hear(line) {
    this.heard = Date.now();
    if (this.silent) {
      this.write('the page speaks again');
      this.asking?.abort(); // no need to ask any more
    }
    this.silent = false;
    // every two seconds would be a long book: all is well as long as pictures come
    const [, pictures, longest] = /^(\d+) pictures, longest wait (\d+) ms/.exec(line) ?? [];
    if (pictures > 40 && longest < 250 && this.heard - this.told < 20_000) return;
    this.told = this.heard;
    this.write(String(line).slice(0, 400).replace(/[\r\n]+/g, ' '));
  }

  /** Nothing in the page can help any more, so this asks from outside. */
  stuck(why) {
    this.write(`the page ${why}`);
    if (this.asking || this.window.isDestroyed()) return;
    this.asking = new AbortController();
    dialog.showMessageBox(this.window, {
      signal: this.asking.signal,
      type: 'warning', title: 'Pacific Coast Highway', message: 'The game does not answer.', detail: 'You can wait a little, or start it again on Low, the easiest picture quality to draw.',
      buttons: ['Wait', 'Start again on Low'], defaultId: 0, cancelId: 0, noLink: true,
    }).then(({ response }) => {
      this.asking = null;
      if (response !== 1 || this.window.isDestroyed()) return;
      this.write('starts again on Low');
      this.again?.();
    }).catch(() => { this.asking = null; });
  }
}
module.exports = { Diary };
