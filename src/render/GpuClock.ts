/**
 * How long the graphics card works on a frame, and on which part of it. Not every browser tells: Chrome and Edge do on most computers, Firefox and Safari do not.
 *
 * The card is always a few frames behind the script, so the answers come later, and a few questions are under way at the same time. One question may not lie inside another. So
 * the parts of a frame are measured one after the other, and the whole is their sum. Only some of the frames are measured, because asking is not quite free.
 */

/** One frame out of so many is measured, and so many may be waiting for an answer. */
const EVERY = 4;
const WAITING = 4;
/** What is shown is evened out: each new number counts for this share. */
const NEW = 0.15;

interface Asked { parts: string[]; queries: WebGLQuery[] }

export class GpuClock {
  /** Milliseconds for each part of a frame, evened out over the last ones. Empty while nobody knows. */
  readonly parts = new Map<string, number>();
  /** The answer for a whole frame that nobody has looked at so far. */
  private fresh: number | null = null;
  private timer: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null = null;
  private readonly waiting: Asked[] = [];
  private readonly spare: WebGLQuery[] = [];
  private asking: Asked | null = null;
  private frames = 0;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.restart();
  }

  /** Milliseconds for a whole frame, evened out, or null while nobody knows. */
  get ms(): number | null {
    return this.parts.size ? [...this.parts.values()].reduce((sum, v) => sum + v) : null;
  }

  /** The graphics card has been lost and is back: what was asked before will never be answered. */
  restart(): void {
    this.timer = this.gl.getExtension('EXT_disjoint_timer_query_webgl2') as typeof this.timer;
    this.waiting.length = this.spare.length = 0;
    this.asking = null;
    this.forget();
  }

  /** The picture has another size, or shows something else: older numbers say nothing about it. */
  forget(): void {
    this.spare.push(...this.waiting.splice(0).flatMap((asked) => asked.queries));
    this.parts.clear();
    this.fresh = null;
  }

  /** Call before anything of a frame is painted, with the name of its first part. */
  begin(part: string): void {
    this.collect();
    if (!this.timer || this.frames++ % EVERY || this.waiting.length >= WAITING) return;
    this.asking = { parts: [], queries: [] };
    this.ask(part);
  }

  /** Here begins the next part. */
  next(part: string): void {
    if (!this.asking) return;
    this.gl.endQuery(this.timer!.TIME_ELAPSED_EXT);
    this.ask(part);
  }

  /** Call when all of a frame has been painted. */
  end(): void {
    if (!this.asking) return;
    this.gl.endQuery(this.timer!.TIME_ELAPSED_EXT);
    this.waiting.push(this.asking);
    this.asking = null;
  }

  /** Milliseconds that the card took for the last frame that was measured. Null if there is no news since somebody has asked. */
  news(): number | null {
    const { fresh } = this;
    this.fresh = null;
    return fresh;
  }

  private ask(part: string): void {
    const query = this.spare.pop() ?? this.gl.createQuery();
    if (!query) return; // the card is lost
    this.gl.beginQuery(this.timer!.TIME_ELAPSED_EXT, query);
    this.asking!.parts.push(part);
    this.asking!.queries.push(query);
  }

  /** Fetches the answers that have arrived. */
  private collect(): void {
    const { gl, timer, waiting } = this;
    if (!timer || !waiting.length) return;
    while (waiting.length && gl.getQueryParameter(waiting[0]!.queries.at(-1)!, gl.QUERY_RESULT_AVAILABLE)) {
      const { parts, queries } = waiting.shift()!;
      this.spare.push(...queries);
      if (gl.getParameter(timer.GPU_DISJOINT_EXT)) continue; // the clock of the card has been set, or it has done something else meanwhile
      const took = new Map<string, number>();
      queries.forEach((query, k) => took.set(parts[k]!, (took.get(parts[k]!) ?? 0) + (gl.getQueryParameter(query, gl.QUERY_RESULT) as number) / 1e6));
      const known = this.parts.size > 0;
      for (const [part, ms] of took) this.parts.set(part, known ? (this.parts.get(part) ?? 0) * (1 - NEW) + ms * NEW : ms);
      this.fresh = [...took.values()].reduce((sum, v) => sum + v, 0);
    }
  }
}
