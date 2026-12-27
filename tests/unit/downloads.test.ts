/** What the game does with a host that does not hand out a file: when it asks again, when it gives up, and that one file that never comes does not keep others waiting. */
import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadFile, LostDownload, unpacked } from '../../src/core/files';
import { WaitingLine } from '../../src/core/WaitingLine';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('a file', () => {
  /** A host with these answers, one after the other. Gives what became of the download, and how often it was asked. */
  const ask = async (...answers: (number | 'gone')[]) => {
    let asked = 0;
    vi.stubGlobal('fetch', async () => {
      const status = answers[Math.min(asked++, answers.length - 1)]!;
      if (status === 'gone') throw new TypeError('Failed to fetch');
      return new Response(status === 200 ? 'here' : 'no', { status });
    });
    const got = loadFile('some.file').then((bytes) => new TextDecoder().decode(bytes), (e: Error) => (e instanceof LostDownload ? 'lost' : 'missing'));
    await vi.runAllTimersAsync();
    return [await got, asked];
  };

  it('that is not there, or that the host does not hand out, is asked for once', async () => {
    for (const status of [404, 410, 403, 401, 400]) expect(await ask(status), `${status}`).toEqual(['missing', 1]);
  });
  it('is asked for again while the host is too busy or the connection is gone', async () => {
    for (const answer of [429, 408, 500, 503, 'gone'] as const) {
      expect(await ask(answer, 200), `${answer}, then all is well`).toEqual(['here', 2]);
      expect(await ask(answer), `${answer} for ever`).toEqual(['lost', 3]);
    }
  });
  it('is unpacked if it is a package, and left alone if it is anything else', async () => {
    vi.useRealTimers();
    const file = new TextEncoder().encode('glTF and so on');
    expect(await unpacked(new Uint8Array(gzipSync(file)))).toEqual(file);
    expect(await unpacked(file)).toBe(file);
    await expect(unpacked(new Uint8Array(gzipSync(file).subarray(0, 20)))).rejects.toThrow();
  });
});

describe('the line of files that nobody waits for', () => {
  const lost = new LostDownload('gone');
  /** Asks for all of them, as long as there is no pause. */
  const round = (line: WaitingLine<string>, comes: (name: string) => unknown) => {
    const asked: string[] = [];
    for (let next = line.next; next && asked.length < 50; next = line.next) {
      asked.push(next);
      const why = comes(next);
      if (why) line.failed(why);
      else line.came();
    }
    return asked.join('');
  };

  it('goes on behind one that never comes, and asks for that one again and again, with a pause each time', () => {
    const line = new WaitingLine([...'abcd']);
    expect(round(line, (name) => name === 'a' && lost)).toBe('abcda');
    expect([line.empty, line.rests, line.next, line.has('a'), line.has('b')]).toEqual([false, true, null, true, false]);
    vi.advanceTimersByTime(20_000);
    expect(round(line, () => lost)).toBe('a');
    vi.advanceTimersByTime(20_000);
    expect([round(line, () => null), line.empty]).toEqual(['a', true]);
  });
  it('makes a pause once all have been lost in a row, and then all have their turn again', () => {
    const line = new WaitingLine([...'abc']);
    expect(round(line, () => lost)).toBe('abc');
    vi.advanceTimersByTime(5000);
    expect(line.next).toBeNull();
    vi.advanceTimersByTime(15_000);
    expect([round(line, () => null), line.empty]).toEqual(['abc', true]);
  });
  it('forgets what is broken', () => {
    const line = new WaitingLine([...'abc']);
    expect([round(line, (name) => name === 'b' && new Error('no model')), line.empty]).toEqual(['abc', true]);
  });
});
