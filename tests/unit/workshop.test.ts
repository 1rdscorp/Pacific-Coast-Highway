/** Sounds that the browser works out by itself: a worker makes them, and where there is none they are made all the same. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUZZER, RAIL } from '../../src/config/voices';
import { work, workOut, WORKS, type Worked } from '../../src/sound/workshop';

const NAMES = ['cricket', 'rail', 'traffic-gust'];
/** Pretends to be a worker that makes so many of them and then breaks. */
const workerThat = (makes: number) => {
  const all: { ended: boolean }[] = [];
  vi.stubGlobal('Worker', class {
    onmessage: ((e: { data: Worked }) => void) | null = null;
    onerror: ((e: { message: string }) => void) | null = null;
    ended = false;
    constructor() { all.push(this); }
    postMessage(names: string[]): void {
      names.slice(0, makes).forEach((name, k) => setTimeout(() => this.onmessage?.({ data: { name, channels: [new Float32Array([k])] } })));
      if (makes < names.length) setTimeout(() => this.onerror?.({ message: 'made up by the test' }));
    }
    terminate(): void { this.ended = true; }
  });
  return all;
};
const made = async (): Promise<Map<string, number>> => {
  const lengths = new Map<string, number>();
  await workOut(NAMES, ({ name, channels }) => {
    expect(lengths.has(name), `${name} twice`).toBe(false);
    lengths.set(name, channels[0]!.length);
  });
  return lengths;
};
afterEach(() => vi.unstubAllGlobals());

describe('the workshop for sounds', () => {
  it('leaves the page alone: a worker makes them all, and goes', async () => {
    const workers = workerThat(NAMES.length);
    expect([...await made()]).toEqual(NAMES.map((name) => [name, 1]));
    expect(workers.map(({ ended }) => ended)).toEqual([true]);
  });
  it('makes here what the worker has left over', async () => {
    const workers = workerThat(1);
    const lengths = await made();
    expect(lengths.get('cricket')).toBe(1);
    expect(lengths.get('rail')).toBeGreaterThan(48000);
    expect(lengths.get('traffic-gust')).toBeGreaterThan(48000);
    expect(workers[0]!.ended).toBe(true);
  });
  it('does without a worker', async () => {
    vi.stubGlobal('Worker', class { constructor() { throw new Error('not allowed here'); } });
    expect([...(await made()).keys()]).toEqual(NAMES);
  });
  it.each([[RAIL, 'seconds', -1], [RAIL, 'rises', NaN], [BUZZER, 'seconds', 0]])('leaves out one whose numbers in the settings make no sense, and makes all others', async (settings, name, value) => {
    vi.stubGlobal('Worker', class { constructor() { throw new Error('not allowed here'); } });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const numbers = settings as unknown as Record<string, number>;
    const usual = numbers[name]!;
    numbers[name] = value;
    const names: string[] = [];
    await workOut(['cricket', 'rail', 'buzzer', 'traffic-gust'], (worked) => { names.push(worked.name); });
    numbers[name] = usual;
    expect(names).toEqual(['cricket', settings === RAIL ? 'buzzer' : 'rail', 'traffic-gust']);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
  it('knows all of them by name', () => {
    expect(new Set(WORKS).size).toBe(WORKS.length);
    expect(WORKS.length).toBeGreaterThan(12);
    expect(work('tires-inside').channels).toHaveLength(2);
    expect(work('buzzer').channels).toHaveLength(1);
  });
});
