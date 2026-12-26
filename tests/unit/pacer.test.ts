import { describe, expect, it } from 'vitest';
import { FramePacer } from '../../src/render/FramePacer';

/**
 * Plays `seconds` on a pretend computer: `cost(scale, t)` is the graphics card's time per frame after `t` seconds, and `refresh` the screen's. With `tells` the browser says how
 * long the card has worked, for every fourth frame.
 */
function play(p: FramePacer, seconds: number, cost: (scale: number, t: number) => number, { refresh = 1000 / 60, script = 4, tells = false } = {}) {
  let changes = 0;
  let frames = 0;
  let slow = 0;
  for (let t = 0; t < seconds * 1000;) {
    const card = cost(p.scale, t / 1000);
    const gap = Math.ceil(Math.max(card, script) / refresh - 1e-6) * refresh;
    if (p.frame(gap + (frames % 97 === 0 ? 40 : 0), script, tells && frames % 4 === 0 ? card : null)) changes++; // now and then a hiccup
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

  describe('where fewer pixels do not help', () => {
    /** Minutes at which the picture gets smaller, on a page that gets a new picture every `gap` milliseconds whatever the size. The clock of the card, if there is one, says 11.5 ms. */
    function trials(p: FramePacer, gap: number, minutes: number, clock = false): number[] {
      const at: number[] = [];
      for (let t = 0, frames = 0; t < minutes * 60_000; t += gap) {
        const { scale } = p;
        if (p.frame(gap, 6, clock && frames++ % 4 === 0 ? 11.5 : null) && p.scale < scale) at.push(t / 60_000);
      }
      return at;
    }

    it('tries that less and less often: held to 30 frames a second on battery, screens of 48 and 50 Hz', () => {
      for (const gap of [1000 / 30, 1000 / 48, 1000 / 50]) for (const clock of [false, true]) {
        const at = trials(new FramePacer(), gap, 60, clock);
        const say = `${gap.toFixed(1)} ms${clock ? ' with a clock' : ''}: ${at.map((t) => t.toFixed(1)).join(', ')} min`;
        expect(at[0], say).toBeLessThan(0.1);
        expect(at.filter((t) => t < 10).length, say).toBeLessThanOrEqual(5);
        expect(at.filter((t) => t >= 30).length, say).toBeLessThanOrEqual(7); // about every five to eight minutes in the end
      }
    });

    it('begins afresh when frames come at another pace', () => {
      const [plugged, crowded] = [new FramePacer(), new FramePacer()];
      trials(plugged, 1000 / 30, 30); // on battery: by now it waits for minutes
      play(plugged, 6, pixels(7)); // the laptop is plugged in
      expect(plugged.scale).toBe(1);
      play(plugged, 12, pixels(26)); // and the road gets too much for its card
      expect(plugged.scale).toBeLessThan(0.85);
      expect(pixels(26)(plugged.scale)).toBeLessThan(1000 / 60);
      trials(crowded, 1000 / 50, 30);
      expect(crowded.scale).toBe(1);
      play(crowded, 15, pixels(28), { refresh: 1000 / 50 }); // a slow stretch on a screen of 50 Hz
      expect(pixels(28)(crowded.scale)).toBeLessThan(1000 / 50);
    });

    it('is not taken in by hiccups, which look as if fewer pixels had helped', () => {
      for (const [every, slow, takes] of [[1800, 60, 50], [1800, 60, 42], [700, 45, 60]] as const) {
        const p = new FramePacer();
        let [coarse, minutes] = [0, 0];
        for (let frames = 0; minutes < 40; frames++) {
          const gap = frames % every < slow ? takes : 1000 / 30; // so many frames in a row are slow, now and then and at the very beginning
          p.frame(gap, 6);
          minutes += gap / 60_000;
          if (p.scale < 1) coarse += gap / 60_000;
        }
        expect(coarse / minutes, `${slow} of ${every} frames take ${takes} ms`).toBeLessThan(0.02);
      }
    });

    it('seldom asks a card that is much too slow whether it could do more, and never if its clock tells', () => {
      const tenMinutes = (tells: boolean) => {
        const p = new FramePacer();
        const road = (scale: number, t: number) => (12 + 60 * scale * scale) * (1 + 0.2 * Math.sin(t / 23)); // hills and bends make it dearer and cheaper
        play(p, 5, road, { tells, refresh: 1 });
        return { ...play(p, 600, road, { tells, refresh: 1 }), scale: p.scale };
      };
      expect(tenMinutes(false)).toMatchObject({ scale: 0.6 });
      expect(tenMinutes(false).changes).toBeLessThanOrEqual(10);
      expect(tenMinutes(true)).toMatchObject({ scale: 0.6, changes: 0 });
    });
  });

  describe('when the browser tells how long the graphics card works', () => {
    const tells = true;

    it('leaves the picture alone while something else is slow', () => {
      for (const options of [{ refresh: 1000 / 30 }, { script: 30 }, { script: 21 }, { refresh: 1000 / 50 }]) {
        const p = new FramePacer();
        expect(play(p, 10, pixels(6), { ...options, tells }).changes, JSON.stringify(options)).toBe(0);
        expect(play(p, 600, pixels(6), { ...options, tells }).changes, 'once it is put to the test').toBeLessThanOrEqual(2);
        expect(p.scale).toBe(1);
      }
    });

    it('finds out when that is nonsense', () => {
      const p = new FramePacer();
      const full = 26;
      for (let t = 0; t < 120_000;) { // the card is far too slow, but the browser says that it has next to nothing to do
        const gap = Math.ceil(pixels(full)(p.scale) / (1000 / 60)) * (1000 / 60);
        p.frame(gap, 4, 0.2);
        t += gap;
      }
      expect(p.scale).toBeLessThan(0.8);
      expect(pixels(full)(p.scale)).toBeLessThan(1000 / 60);
    });

    it('finds a smooth size on a slow one and stays there', () => {
      const p = new FramePacer();
      play(p, 8, pixels(26), { tells });
      expect(p.scale).toBeGreaterThan(0.6);
      expect(p.scale).toBeLessThan(0.8);
      const later = play(p, 300, pixels(26), { tells });
      expect(later.slowShare).toBeLessThan(0.05);
      expect(later.changes).toBeLessThan(14);
    });

    it('is back at full size within seconds when the going gets easier', () => {
      const p = new FramePacer();
      play(p, 10, pixels(24), { tells });
      expect(p.scale).toBeLessThan(0.85);
      play(p, 5, pixels(7), { tells });
      expect(p.scale).toBe(1);
      const blind = new FramePacer(); // without knowing it takes much longer
      play(blind, 10, pixels(24));
      play(blind, 5, pixels(7));
      expect(blind.scale).toBeLessThan(1);
    });

    it('does not go up and down with every bend of the road', () => {
      for (const seconds of [4, 9, 20]) { // so long lasts a stretch where the card has much to do, and then one where it has little
        const p = new FramePacer();
        const bends = (scale: number, t: number) => pixels(Math.floor(t / seconds) % 2 ? 9 : 19)(scale);
        play(p, 120, bends, { tells });
        const later = play(p, 300, bends, { tells });
        expect(later.changes, `${seconds} s`).toBeLessThan(2 * (300 / 20) + 2); // no more than once up and once down in twenty seconds, whatever the road does
        expect(later.slowShare, `${seconds} s`).toBeLessThan(0.12);
      }
    });

    it('does better than the setting where the card has much time left, and only there', () => {
      const [fast, middling, slow, blind] = [new FramePacer(), new FramePacer(), new FramePacer(), new FramePacer()];
      expect(play(fast, 60, pixels(3), { tells }).changes).toBe(1);
      expect(fast.spare).toBe(true);
      expect(play(middling, 60, pixels(8), { tells }).changes).toBe(0);
      expect(middling.spare).toBe(false);
      play(slow, 60, pixels(26), { tells });
      expect(slow.spare).toBe(false);
      play(blind, 60, pixels(3));
      expect(blind.spare).toBe(false);
      expect(play(fast, 20, pixels(3), { tells, script: 25 }).changes, 'a slow script is not the fault of the card').toBe(0);
      fast.reset();
      expect(fast.spare).toBe(false);
    });

    it('gives that up when it turns out to be too dear, and does not try again and again', () => {
      const p = new FramePacer();
      const dear = () => (p.spare ? 14 : 5);
      expect(play(p, 60, dear, { tells }).changes).toBeLessThanOrEqual(4);
      expect(play(p, 300, dear, { tells }).changes).toBe(0);
      expect(p.scale).toBe(1);
    });

    it('gets back to full size with a card that works more slowly the less it has to do', () => {
      // to save power such a card is always busy for 11 of 16.7 ms, as long as it can: the number alone says that there is no room
      const saving = (ms: number) => (scale: number) => Math.max(11.5, pixels(ms)(scale));
      const p = new FramePacer();
      play(p, 10, pixels(24), { tells });
      expect(p.scale).toBeLessThan(0.85);
      play(p, 60, saving(7), { tells });
      expect(p.scale).toBe(1);
    });
  });
});
