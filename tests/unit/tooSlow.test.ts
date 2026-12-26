import { describe, expect, it } from 'vitest';
import { TooSlow } from '../../src/game/TooSlow';
import type { QualityName } from '../../src/config/graphics';

/** What it says in so many seconds, when frames take so long. */
function drive(slow: TooSlow, seconds: number, gap: number, quality: QualityName = 'medium'): string[] {
  const said: string[] = [];
  for (let t = 0; t < seconds * 1000; t += gap) {
    const words = slow.frame(gap, quality);
    if (words) said.push(words);
  }
  return said;
}

describe('a game that crawls', () => {
  it('says what to do after ten seconds, once for each quality', () => {
    const slow = new TooSlow();
    expect(drive(slow, 9, 50)).toEqual([]);
    expect(drive(slow, 2, 50)).toEqual(['This is slow on Medium. Choose Low in the menu.']);
    expect(drive(slow, 600, 50)).toEqual([]);
    expect(drive(slow, 600, 50, 'low')).toEqual([expect.stringMatching(/^This is slow even on Low\. Close other programs/)]);
    expect(drive(slow, 600, 50, 'high')).toEqual(['This is slow on High. Choose Medium or Low in the menu.']);
    expect(drive(slow, 600, 50)).toEqual([]);
  });

  it('also when there is hardly a frame a second', () => {
    expect(drive(new TooSlow(), 30, 900)).toHaveLength(1);
  });

  it('says nothing at 30 frames a second, which is as much as some laptops allow on battery, nor after a few slow seconds', () => {
    const slow = new TooSlow();
    expect(drive(slow, 600, 1000 / 30)).toEqual([]);
    expect(drive(slow, 3, 80)).toEqual([]);
    expect(drive(slow, 60, 1000 / 45)).toEqual([]);
  });

  it('begins to count afresh when the size of the picture changes, or nobody drives', () => {
    const slow = new TooSlow();
    for (let k = 0; k < 10; k++) {
      expect(drive(slow, 8, 50)).toEqual([]);
      slow.forget();
    }
  });
});
