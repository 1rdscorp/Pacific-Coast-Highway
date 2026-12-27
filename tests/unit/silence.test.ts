import { describe, expect, it } from 'vitest';
import { Silence } from '../../src/game/Silence';

/** What it says in so many seconds, while the browser holds the sound back or does not. */
function drive(silence: Silence, seconds: number, heldBack: boolean): string[] {
  return Array.from({ length: seconds * 20 }, () => silence.update(0.05, heldBack)).filter((words) => words !== null);
}

describe('a browser that holds the sound back', () => {
  it('is explained once, after three seconds', () => {
    const silence = new Silence();
    expect(drive(silence, 2.5, true)).toEqual([]);
    expect(drive(silence, 1, true)).toEqual([expect.stringMatching(/^Press a key .* click .* sound$/)]);
    expect(drive(silence, 600, true)).toEqual([]);
    expect(drive(silence, 1, false)).toEqual([]);
    expect(drive(silence, 600, true)).toEqual([]);
  });

  it('is not mentioned when the sound only needs a moment to start', () => {
    const silence = new Silence();
    for (let k = 0; k < 5; k++) expect([...drive(silence, 2.5, true), ...drive(silence, 1, false)]).toEqual([]);
  });
});
