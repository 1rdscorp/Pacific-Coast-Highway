/** The clock of the graphics card (src/render/GpuClock.ts), with a pretended card: no browser that runs without a real one has it. */
import { beforeEach, describe, expect, it } from 'vitest';
import { GpuClock } from '../../src/render/GpuClock';

const [ELAPSED, DISJOINT, AVAILABLE, RESULT] = [1, 2, 3, 4];

/** A card that is so many frames behind the script. `work` is how many milliseconds what is asked of it takes from now on. */
class Card {
  behind = 2;
  disturbed = false;
  asked = 0;
  private now = 0;
  private frame = 0;
  private running: { began: number } | null = null;
  readonly gl = {
    QUERY_RESULT: RESULT, QUERY_RESULT_AVAILABLE: AVAILABLE,
    getExtension: () => ({ TIME_ELAPSED_EXT: ELAPSED, GPU_DISJOINT_EXT: DISJOINT }),
    createQuery: () => ({}),
    beginQuery: (_: number, query: object) => {
      expect(this.running, 'one question inside another').toBeNull();
      this.running = Object.assign(query, { began: this.now, frame: this.frame, took: 0 });
      this.asked++;
    },
    endQuery: () => {
      Object.assign(this.running!, { took: this.now - this.running!.began });
      this.running = null;
    },
    getQueryParameter: (query: { frame: number; took: number }, what: number) => {
      const there = this.frame - query.frame >= this.behind;
      if (what === AVAILABLE) return there;
      expect(there, 'an answer is fetched before it is there').toBe(true);
      return query.took * 1e6;
    },
    getParameter: (what: number) => what === DISJOINT && this.disturbed,
  } as unknown as WebGL2RenderingContext;
  work(ms: number): void { this.now += ms; }
  next(): void { this.frame++; }
}

let card: Card, clock: GpuClock;
beforeEach(() => {
  card = new Card();
  clock = new GpuClock(card.gl);
});
/** So many frames with a sky and a world that take so long, and all news about them. */
const paint = (frames: number, sky: number, world: number): number[] => {
  const news: number[] = [];
  for (let k = 0; k < frames; k++) {
    clock.begin('sky');
    card.work(sky);
    clock.next('world');
    card.work(world);
    clock.end();
    card.next();
    const ms = clock.news();
    if (ms !== null) news.push(ms);
  }
  return news;
};

describe('the clock of the graphics card', () => {
  it('tells how long a frame takes, and each part of it, some frames later', () => {
    expect(paint(2, 1, 5)).toEqual([]);
    expect(clock.ms).toBeNull();
    const news = paint(40, 1, 5);
    expect(news.length).toBe(10); // one frame in four
    for (const ms of news) expect(ms).toBeCloseTo(6, 6);
    expect([...clock.parts].map(([part, ms]) => [part, Math.round(ms * 1e6) / 1e6])).toEqual([['sky', 1], ['world', 5]]);
    expect(clock.ms).toBeCloseTo(6, 6);
    expect(clock.news(), 'the same news only once').toBeNull();
  });

  it('evens out what it shows, but not the news', () => {
    paint(40, 1, 5);
    expect(paint(8, 1, 15).at(-1)).toBeCloseTo(16, 6);
    expect(clock.ms).toBeGreaterThan(6.5);
    expect(clock.ms).toBeLessThan(11);
    paint(200, 1, 15);
    expect(clock.ms).toBeCloseTo(16, 1);
  });

  it('does not believe an answer when the card has been disturbed', () => {
    card.disturbed = true;
    expect(paint(20, 1, 500)).toEqual([]);
    expect(clock.ms).toBeNull();
    card.disturbed = false;
    paint(20, 1, 5);
    expect(clock.ms).toBeCloseTo(6, 6);
  });

  it('stops asking while the card does not answer', () => {
    card.behind = Infinity;
    paint(400, 1, 5);
    expect(card.asked).toBe(8); // four frames with two parts each
  });

  it('forgets what it knew about a picture of another size, also what is still under way', () => {
    paint(41, 1, 5); // the last one is asked about and not answered yet
    clock.forget();
    expect(clock.ms).toBeNull();
    const news = paint(12, 2, 20);
    expect(news.length).toBeGreaterThan(0);
    for (const ms of news) expect(ms).toBeCloseTo(22, 6);
  });

  it('knows nothing in a browser that does not tell', () => {
    const silent = new GpuClock({ getExtension: () => null } as unknown as WebGL2RenderingContext);
    for (let k = 0; k < 10; k++) {
      silent.begin('sky');
      silent.next('world');
      silent.end();
    }
    expect([silent.ms, silent.news()]).toEqual([null, null]);
  });
});
