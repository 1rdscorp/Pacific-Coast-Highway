/**
 * Keeps driving smooth on a computer that cannot quite manage the chosen picture quality, by drawing fewer
 * pixels until it can. Everything else in the picture stays the same.
 *
 * It judges by the average time between frames over about a second, leaving out the slowest tenth: a single hiccup
 * changes nothing, but a picture that comes late every fourth time does. If
 * fewer pixels do not help (some laptops hold every page to 30 frames a second on battery), it puts them back.
 */
const PACE = {
  /** Frames are looked at in groups of this many, or fewer when they take longer than this many milliseconds together. */
  group: 45,
  groupMs: 1500,
  fewest: 8,
  /** Slower than this between frames, in milliseconds, asks for fewer pixels (55 frames a second). */
  slow: 18.2,
  /** Up to this, there may be room for more. */
  good: 17.2,
  /** Smallest share of the full width and height. */
  least: 0.6,
  /** Milliseconds aimed for when working out how far to go down. */
  aim: 15.5,
  /** A step down has to save at least this share of the time, or it is undone. */
  gain: 0.04,
  /** Groups of good frames before trying more pixels. Doubles after each time that was too much, up to the second number. */
  patience: [6, 80],
  /** Groups to leave everything alone after fewer pixels turned out not to help. */
  truce: 40,
} as const;

export class FramePacer {
  /** Share of the full width and height to draw at, 0.6 to 1. */
  scale = 1;
  private readonly gaps: number[] = [];
  private totalMs = 0;
  private scriptMs = 0;
  private goodGroups = 0;
  private patience: number = PACE.patience[0];
  private truce = 0;
  /** What was tried last, and how things were before. */
  private trial: { from: number; gap: number; up: boolean } | null = null;

  /** Starts afresh, for example after the picture quality or the window changed. */
  reset(): void {
    this.scale = 1;
    this.patience = PACE.patience[0];
    this.goodGroups = this.truce = 0;
    this.trial = null;
    this.pause();
  }

  /** Forgets the frames seen so far, because something unusual was going on. */
  pause(): void {
    this.gaps.length = 0;
    this.totalMs = this.scriptMs = 0;
  }

  /** Call once per frame with the milliseconds since the last one and those spent in script. True when `scale` has changed. */
  frame(gapMs: number, scriptMs: number): boolean {
    const count = this.gaps.push(gapMs);
    this.totalMs += gapMs;
    this.scriptMs += scriptMs;
    if (count < PACE.group && (count < PACE.fewest || this.totalMs < PACE.groupMs)) return false;
    const kept = this.gaps.sort((a, b) => a - b).slice(0, Math.ceil(count * 0.9));
    const gap = kept.reduce((a, b) => a + b, 0) / kept.length;
    const script = this.scriptMs / count;
    this.pause();
    const before = this.scale;
    this.decide(gap, script);
    return this.scale !== before;
  }

  private decide(gap: number, script: number): void {
    const { trial } = this;
    this.trial = null;
    if (trial && !trial.up && gap > trial.gap * (1 - PACE.gain)) {
      this.scale = trial.from; // it was not the number of pixels
      this.truce = PACE.truce;
      return;
    }
    if (trial?.up && gap > PACE.slow) {
      this.scale = trial.from;
      this.patience = Math.min(PACE.patience[1], this.patience * 2);
      return;
    }
    if (this.truce > 0) {
      this.truce--;
      return;
    }
    if (gap > PACE.slow) {
      this.goodGroups = 0;
      if (this.scale <= PACE.least || script > 0.75 * gap) return; // the graphics card is not what is slow
      this.trial = { from: this.scale, gap, up: false };
      this.scale = Math.max(PACE.least, this.scale * Math.max(0.75, Math.sqrt(PACE.aim / gap)));
    } else if (gap <= PACE.good && this.scale < 1 && ++this.goodGroups >= this.patience) {
      this.goodGroups = 0;
      this.trial = { from: this.scale, gap, up: true };
      this.scale = Math.min(1, this.scale * 1.1);
    }
  }
}
