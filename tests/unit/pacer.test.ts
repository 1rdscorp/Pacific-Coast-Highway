import { describe, expect, it } from 'vitest';
import { FramePacer } from '../../src/render/FramePacer';

/** Plays `seconds` on a pretend computer: `cost(scale)` is the graphics card's time per frame, `refresh` the screen's. */
function play(p: FramePacer, seconds: number, cost: (scale: number) => number, { refresh = 1000 / 60, script = 4 } = {}) {
  let changes = 0;
  let frames = 0;
  let slow = 0;
  for (let t = 0; t < seconds * 1000;) {
    const gap = Math.ceil(Math.max(cost(p.scale), script) / refresh - 1e-6) * refresh;
    if (p.frame(gap + (frames % 97 === 0 ? 40 : 0), script)) changes++; // now and then a hiccup
    if (gap > 18.2) slow++;
    frames++;
    t += gap;
  }
  return { changes, slowShare: slow / frames };
}
const pixels = (ms: number) => (scale: number) => 1.5 + ms * scale * scale; // a fixed part and a part per pixel

describe('frame pacer', () => {
  it('leaves a fast computer alone', () => {
    const p = new FramePacer();
    expect(play(p, 60, pixels(6)).changes).toBe(0);
    expect(p.scale).toBe(1);
  });

  it('finds a smooth size on a slow one and stays there', () => {
    const p = new FramePacer();
    play(p, 10, pixels(26));
    expect(p.scale).toBeGreaterThan(0.6);
    expect(p.scale).toBeLessThan(0.85);
    const later = play(p, 300, pixels(26));
    expect(later.slowShare).toBeLessThan(0.05); // it tries more pixels less and less often
    expect(later.changes).toBeLessThan(14);
  });

  it('does not put up with a picture that is late every third time', () => {
    // graphics drivers let one frame wait in a queue, so a card that is a little too slow is only late now and then
    for (const full of [20, 24, 28, 32]) {
      const p = new FramePacer();
      const cost = pixels(full - 1.5);
      const refresh = 1000 / 60;
      let shown = 0;
      let before = 0;
      let done = 0;
      let late = 0;
      let late2 = 0;
      let frames = 0;
      while (shown < 180000) {
        done = Math.max(done, before) + Math.max(4, cost(p.scale));
        const next = Math.max(shown + refresh, Math.ceil((done - refresh) / refresh - 1e-6) * refresh);
        const gap = next - shown;
        before = shown;
        shown = next;
        p.frame(gap, 4);
        if (shown < 60000) continue; // give it a minute to settle
        frames++;
        if (gap > 1.5 * refresh) late++;
        if (gap > 2.5 * refresh) late2++;
      }
      expect(late / frames, `${full} ms at full size`).toBeLessThan(0.13);
      expect(late2).toBe(0);
    }
  });

  it('goes back to full size when the going gets easier', () => {
    const p = new FramePacer();
    play(p, 10, pixels(24));
    expect(p.scale).toBeLessThan(0.9);
    play(p, 90, pixels(7));
    expect(p.scale).toBe(1);
  });

  it('does not blur the picture for nothing: battery saving, slow scripts, 50 Hz screens', () => {
    for (const options of [{ refresh: 1000 / 30 }, { refresh: 1000 / 50 }, { script: 30 }]) {
      const p = new FramePacer();
      play(p, 6, pixels(6), options);
      let full = 0;
      for (let k = 0; k < 40; k++) {
        play(p, 1, pixels(6), options);
        if (p.scale === 1) full++;
      }
      expect(full, JSON.stringify(options)).toBeGreaterThanOrEqual(38);
    }
  });
});
