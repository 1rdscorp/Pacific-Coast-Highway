// Runs wheel-feedback.exe, which talks to the motor of the steering wheel (wheel/wheel.c), and passes lines to and fro. It starts when the game first asks for a wheel.
const { spawn } = require('node:child_process');

/** What the game may say. Everything else is dropped. */
const LINES = /^(open [0-9a-f]{4} [0-9a-f]{4}( \d)?|force( -?\d+(\.\d+)?){10,25}|slack|try|look|shake|close)$/;

class Wheel {
  /** `pretended`: only for tests, a wheel that takes the place of real ones (wheel/pretended.c). */
  constructor(program, news, pretended) {
    Object.assign(this, { program, news, with: pretended ? [`--test=${pretended}`] : [], child: null, failed: 0 });
  }

  tell(line) {
    if (!LINES.test(line)) return;
    if (!this.child && /^(open|look)/.test(line)) this.start();
    // a helper that hangs must not get a longer and longer list of old forces
    if (this.child?.stdin.writable && (this.child.stdin.writableLength < 4096 || !line.startsWith('force'))) this.child.stdin.write(`${line}\n`);
  }

  start() {
    if (this.failed >= 3) return this.news(this.failed++ === 3 ? 'none' : 'looked');
    const since = Date.now();
    const child = spawn(this.program, this.with, { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    this.child = child;
    let rest = '';
    child.stdout.setEncoding('utf8').on('data', (text) => {
      const lines = (rest + text).split(/\r?\n/);
      rest = lines.pop();
      for (const line of lines) if (line) this.news(line);
    });
    child.stdin.on('error', () => {}); // it has just ended
    const over = () => {
      if (this.child !== child) return;
      this.child = null;
      this.failed = Date.now() - since > 10_000 ? 1 : this.failed + 1; // one that ends at once will do so again
      this.news('gone');
    };
    child.on('error', over);
    child.on('exit', over);
  }

  /** The end of its input is its sign to let go of the wheel and to end. */
  stop() {
    const { child } = this;
    this.child = null;
    child?.stdin.end('close\n');
  }
}
module.exports = { Wheel };
