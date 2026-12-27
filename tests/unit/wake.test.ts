/** When the sound runs, in a page that comes and goes. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Wake } from '../../src/sound/Wake';

class Context extends EventTarget {
  state = 'running';
  currentTime = 0;
  resume(): Promise<void> { return this.go('running'); }
  suspend(): Promise<void> { return this.go('suspended'); }
  go(state: string): Promise<void> {
    if (state !== this.state) {
      this.state = state;
      this.dispatchEvent(new Event('statechange'));
    }
    return Promise.resolve();
  }
}

describe('the sound', () => {
  const page = Object.assign(new EventTarget(), { hidden: false });
  const hide = (hidden: boolean): void => { page.hidden = hidden; page.dispatchEvent(new Event('visibilitychange')); };
  beforeEach(() => {
    vi.useFakeTimers();
    const window = Object.assign(new EventTarget(), { setTimeout: (f: () => void, ms: number) => setTimeout(f, ms) });
    vi.stubGlobal('window', window);
    vi.stubGlobal('document', page);
    vi.stubGlobal('navigator', { userActivation: { hasBeenActive: true } });
    vi.stubGlobal('AudioContext', Context);
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); page.hidden = false; });

  /** A game that is being driven, and what it hears of the fading. */
  const drive = () => {
    const shown: boolean[] = [];
    const wake = new Wake(() => {}, (on) => shown.push(on));
    wake.watch();
    wake.want(true);
    return { wake, shown, context: wake.context as unknown as Context };
  };

  it('fades out when the game stands still, and then its clock stops', () => {
    const { wake, shown, context } = drive();
    expect([shown, context.state]).toEqual([[true], 'running']);
    wake.want(false);
    expect([shown, context.state]).toEqual([[true, false], 'running']);
    vi.runAllTimers();
    expect(context.state).toBe('suspended');
    wake.want(true);
    expect([shown, context.state]).toEqual([[true, false, true], 'running']);
  });
  it('of a page that was hidden stays silent until the game asks for it again, and then fades in', () => {
    const { wake, shown, context } = drive();
    hide(true);
    expect(shown).toEqual([true, false]);
    wake.want(true); // a last frame of the page that nobody sees
    vi.runAllTimers();
    expect([shown, context.state]).toEqual([[true, false], 'suspended']);
    hide(false);
    expect([shown, context.state], 'the game may have opened its menu meanwhile').toEqual([[true, false], 'suspended']);
    wake.want(true);
    expect([shown, context.state]).toEqual([[true, false, true], 'running']);
  });
  it('rests on the start screen, and for whoever has switched it off, and is there with the first key if it is wanted', () => {
    const press = (): void => { window.dispatchEvent(new Event('keydown')); };
    let [made, there] = [0, false];
    const wake = new Wake(() => { made++; there = true; }, () => {});
    press();
    const context = wake.context as unknown as Context;
    for (let k = 0; k < 10; k++) { wake.want(false); wake.watch(); }
    vi.advanceTimersByTime(1000);
    expect([made, context.state]).toEqual([1, 'suspended']);
    press();
    expect(context.state, 'another key changes nothing').toBe('suspended');
    wake.want(there);
    expect(context.state).toBe('running');
    // somebody drives already when he presses the first key
    const other = new Wake(() => {}, () => {});
    press();
    other.want(true);
    vi.advanceTimersByTime(5000);
    expect((other.context as unknown as Context).state).toBe('running');
  });
  it('comes back by itself after a phone call, but not while the page is hidden', () => {
    const { context } = drive();
    void context.go('interrupted');
    expect(context.state).toBe('running');
    hide(true);
    vi.runAllTimers();
    void context.go('running');
    vi.runAllTimers();
    expect(context.state).toBe('suspended');
  });
  it('waits for a key or a click where the browser does not count anything else, and knows that it does', () => {
    vi.stubGlobal('navigator', { userActivation: { hasBeenActive: false } });
    const wake = new Wake(() => {}, () => {});
    wake.watch();
    expect([wake.context, wake.waits]).toEqual([null, true]);
    vi.stubGlobal('navigator', { userActivation: { hasBeenActive: true } });
    window.dispatchEvent(new Event('keydown'));
    expect([wake.context !== null, wake.waits]).toEqual([true, false]);
  });
  it('waits for no other key when nothing is heard after the first one, as in Firefox on a computer without loudspeakers', () => {
    vi.stubGlobal('AudioContext', class extends Context { override state = 'suspended'; override resume(): Promise<void> { return new Promise(() => {}); } });
    const { wake } = drive();
    expect([wake.context?.state, wake.waits]).toEqual(['suspended', false]);
    vi.stubGlobal('navigator', {});
    expect(wake.waits, 'an older browser does not tell whether there has been one').toBe(true);
  });
  it('waits for nothing where there is no sound at all', () => {
    vi.stubGlobal('AudioContext', class { constructor() { throw new Error('No sound here'); } });
    vi.spyOn(console, 'info').mockImplementation(() => {});
    expect(drive().wake.waits).toBe(false);
  });
});
