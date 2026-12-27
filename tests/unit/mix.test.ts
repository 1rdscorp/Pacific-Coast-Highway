/** All voices together: one that fails takes neither the others nor the rest of the visit with it. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SHELL } from '../../src/config/sound';
import { Mix, type Makers } from '../../src/sound/Mix';
import { Sound } from '../../src/sound/Sound';
import type { Heard, Voice } from '../../src/sound/types';
import { everyRecording, pretendAudio, PretendedContext } from './pretendedAudio';

beforeAll(pretendAudio);
beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const heard = { view: 'seat', enclosed: 1, vehicle: { dash: {} } } as unknown as Heard;

/** Two voices, of which the first can be made to fail. */
function stage() {
  const made: string[] = [];
  const state = { fails: false };
  const voice = (name: string, says: () => number) => (): Voice => {
    made.push(name);
    return { ready: Promise.resolve(), listen: says, sound: () => {}, dispose: () => {} };
  };
  const makers: Makers = {
    first: voice('first', () => { if (state.fails) throw new TypeError('no number'); return 60; }),
    second: voice('second', () => 50),
  };
  const mix = new Mix(new PretendedContext() as unknown as BaseAudioContext, makers, everyRecording as never);
  const frame = (): number[] => {
    mix.grow();
    mix.update(heard, 1 / 60);
    return [...mix.levels];
  };
  return { made, state, mix, frame };
}

describe('a voice that fails', () => {
  it('falls silent alone, and is there again when the player comes to another place', () => {
    const { made, state, mix, frame } = stage();
    frame();
    expect(frame()).toEqual([60, 50]);
    state.fails = true;
    expect(frame()).toEqual([-Infinity, 50]);
    state.fails = false;
    expect(frame()).toEqual([-Infinity, 50]);
    mix.jump();
    expect(frame()).toEqual([60, 50]);
    expect(made).toEqual(['first', 'second', 'first']);
  });

  it('is given up when it fails again and again', () => {
    const { made, state, mix, frame } = stage();
    state.fails = true;
    for (let k = 0; k < 20; k++) {
      frame();
      mix.jump();
    }
    expect(made.filter((name) => name === 'first')).toHaveLength(3);
    expect(console.error).toHaveBeenCalledTimes(3);
    expect(frame()).toEqual([-Infinity, 50]);
  });
});

describe('a mixing desk that fails', () => {
  it('takes the sound with it, but not the game', () => {
    for (const name of ['window', 'document']) vi.stubGlobal(name, new EventTarget());
    const sound = new Sound(true);
    (sound as unknown as { begin(context: unknown): void }).begin(new PretendedContext());
    const usual = SHELL.gain;
    SHELL.gain = 1e5; // louder than any number
    for (let k = 0; k < 3; k++) sound.update(1 / 60, heard, true);
    SHELL.gain = usual;
    expect(sound.mix).toBeNull();
    expect(console.error).toHaveBeenCalledWith('The sound of the game has failed', expect.any(Error));
  });
});
