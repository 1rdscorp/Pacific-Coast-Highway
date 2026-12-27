/** How the recordings arrive: none of them is lost for good because the connection was gone for a while, and nothing is fetched for whoever wants to hear nothing. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WORKS } from '../../src/sound/workshop';
import { Recordings } from '../../src/sound/Recordings';
import { Sound } from '../../src/sound/Sound';

const LIST = { 'gull-1': { about: 'A gull', rate: 48000, louder: 0 }, scrape: { about: 'Metal', rate: 48000, louder: 0 }, surf: { about: 'Waves', rate: 48000, louder: 0, loop: 1 }, cricket: { about: 'One of somebody\'s own', rate: 48000, louder: 0 } };
class Buffer_ {
  readonly numberOfChannels: number;
  readonly length: number;
  readonly sampleRate: number;
  own = false;
  constructor({ numberOfChannels = 1, length = 0, sampleRate = 48000 }) { [this.numberOfChannels, this.length, this.sampleRate] = [numberOfChannels, length, sampleRate]; }
  getChannelData(): Float32Array { return new Float32Array(this.length); }
  copyToChannel(): void {}
}

let asked: string[] = [];
/** What the host answers: nothing at all while the connection is gone. */
let answer: (name: string) => number | 'gone';
beforeEach(() => {
  vi.useFakeTimers();
  asked = [];
  answer = () => 200;
  vi.stubGlobal('fetch', async (url: string) => {
    const name = url.split('/').at(-1)!;
    asked.push(name);
    const status = answer(name);
    if (status === 'gone') throw new TypeError('Failed to fetch');
    return new Response(status !== 200 ? '' : name === 'sounds.json' ? JSON.stringify(LIST) : 'mp3', { status });
  });
  vi.stubGlobal('AudioBuffer', Buffer_);
  vi.stubGlobal('OfflineAudioContext', class { decodeAudioData = async () => Object.assign(new Buffer_({ length: 60000 }), { own: true }); });
  // the noises would take seconds here
  vi.stubGlobal('Worker', class {
    onmessage: ((e: { data: unknown }) => void) | null = null;
    postMessage(names: string[]): void { for (const name of names) setTimeout(() => this.onmessage?.({ data: { name, channels: [new Float32Array(8)] } })); }
    terminate(): void {}
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const there = (recordings: Recordings) => Object.keys(LIST).filter((name) => (recordings.get(name) as unknown as Buffer_ | null)?.length);
/** Loads for so long. */
async function load(seconds: number): Promise<{ recordings: Recordings; said: string[]; done: () => boolean }> {
  const said: string[] = [];
  const recordings = new Recordings('sounds/', (message) => said.push(message));
  let done = false;
  void recordings.load().then(() => { done = true; });
  await vi.advanceTimersByTimeAsync(seconds * 1000);
  return { recordings, said, done: () => done };
}

describe('the recordings', () => {
  it('all come, and a file of the owner takes the place of a sound that the browser makes', async () => {
    const { recordings, said, done } = await load(2);
    expect([there(recordings), said, done()]).toEqual([Object.keys(LIST), [], true]);
    expect((recordings.get('cricket') as unknown as Buffer_).own).toBe(true);
    for (const name of WORKS) expect(recordings.get(name), name).not.toBeNull();
  });

  it('come later when the connection is gone while the game starts', async () => {
    answer = () => 'gone';
    const { recordings, said, done } = await load(10);
    expect(there(recordings), 'what the browser makes itself is there').toEqual(['cricket']);
    answer = () => 200;
    await vi.advanceTimersByTimeAsync(30_000);
    expect([there(recordings), said, done()]).toEqual([Object.keys(LIST), [], true]);
    expect((recordings.get('cricket') as unknown as Buffer_).own, 'that of the owner, too').toBe(true);
  });

  it('come later when it is gone in the middle of them', async () => {
    answer = (name) => (name.endsWith('.mp3') ? 'gone' : 200);
    const { recordings, done } = await load(10);
    expect(there(recordings)).toEqual([]);
    expect(asked.length, 'without asking all the time').toBeLessThan(8);
    answer = () => 200;
    await vi.advanceTimersByTimeAsync(20_000);
    expect([there(recordings), done()]).toEqual([Object.keys(LIST), true]);
  });

  it('do without one that never comes, and without one that is missing, which is said once', async () => {
    answer = (name) => (name === 'gull-1.mp3' ? 500 : name === 'scrape.mp3' ? 404 : 200);
    const { recordings, said } = await load(120);
    expect(there(recordings)).toEqual(['surf', 'cricket']);
    expect(said).toEqual([expect.stringContaining('The sound "scrape" is missing')]);
    expect(asked.filter((name) => name === 'scrape.mp3').length).toBe(1);
  });
});

describe('the sound of the game', () => {
  it('fetches nothing for whoever has switched it off, until it is switched on', async () => {
    vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout }));
    vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
    const sound = new Sound(false, '');
    const frames = async () => { for (let k = 0; k < 10; k++) { sound.load(); await vi.advanceTimersByTimeAsync(16); } };
    sound.muted = true;
    await frames();
    [sound.muted, sound.volume] = [false, 0];
    await frames();
    expect(asked).toEqual([]);
    sound.volume = 0.5;
    await frames();
    expect(asked).toEqual(['sounds.json', ...Object.keys(LIST).map((name) => `${name}.mp3`)]);
  });
});
