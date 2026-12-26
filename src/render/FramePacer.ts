/**
 * Keeps driving smooth on a computer that cannot quite manage the chosen picture quality, by drawing fewer
 * pixels until it can. Everything else in the picture stays the same.
 *
 * It judges by the average time between frames over about a second, leaving out the slowest tenth: a single hiccup
 * changes nothing, but a picture that comes late every fourth time does. If fewer pixels do not help (some laptops
 * hold every page to 30 frames a second on battery), it puts them back, all of them if that is no slower, and tries that less and less often.
 *
 * Where the browser tells how long the graphics card works on a frame (GpuClock.ts), it does not have to try. If the card is done early and the picture still comes late, something
 * else is slow, and the picture stays as it is. And as soon as there is room for more pixels, they come back. If the card has two thirds of its time left although all pixels are there,
 * it can do better than the chosen quality asks for: that is `spare`. Should a browser tell nonsense, that is found out: if pictures keep coming late although the card is said to have
 * nothing to do, fewer pixels are tried once, and if that helps, it is not believed any more.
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
  /** One step down goes at most and at least so far. */
  step: [0.75, 0.95],
  /** A step down has to save at least this share of the time, or it is undone. */
  gain: 0.04,
  /**
   * Groups of good frames before trying more pixels. Doubles after each time that was too much, up to the second number. It was also too much if fewer are needed again within `soon`
   * groups: or the picture would change its size again and again on a road where every bend is another matter.
   */
  patience: [6, 80],
  soon: 20,
  /**
   * Groups to leave everything alone after another size turned out not to help. Doubles each time that it does not help again while frames come at the same pace, up to the second
   * number: or such a laptop would show a coarse picture for a second out of every minute.
   */
  truce: [40, 320],
  /** Frames come at another pace when the time between them has changed by more than this share for so many groups in a row. Then what was found out before is worth nothing any more. */
  another: { by: 0.1, groups: 4 },
  /**
   * Milliseconds of the graphics card for one frame. With less than the first number it is not what is slow. There is room for more pixels if it would still be done within the second
   * one. That is known without trying, so only a third of the patience is needed. But a card with little to do also works more slowly to save power, so now and then it is tried all the same.
   */
  card: { idle: 11, room: 12.5, patience: 1 / 3, up: 1.3 },
  /** So many groups of late pictures with a card that is said to be idle, and that is put to the test. */
  doubt: 20,
  /** There is time to spare while the card needs less than the first number, milliseconds, and until it needs more than the second one. After so many times that that was wrong it stays off. */
  spare: { enough: 5.5, most: 12.5, tries: 2 },
} as const;

/**
 * What can be found out in one group of frames: whether the page is faster with fewer pixels, whether it stays fast with more, and if it is slow, whether it is just as fast with more. The
 * last one is asked where fewer pixels have not helped or cannot get any fewer: a hiccup may have looked like a slow card, and the picture would stay coarse for nothing.
 */
type Question = 'faster' | 'stillFast' | 'noSlower';

export class FramePacer {
  /** Share of the full width and height to draw at, 0.6 to 1. */
  scale = 1;
  /** The graphics card has time left for a finer picture and smoother edges. */
  spare = false;
  private readonly gaps: number[] = [];
  private readonly cards: number[] = [];
  private totalMs = 0;
  private scriptMs = 0;
  private goodGroups = 0;
  private patience: number = PACE.patience[0];
  /** Groups that are left of a truce, the time between frames that nothing has shortened, and for how many groups it was left alone then. */
  private truce = 0;
  private vain: { gap: number; truce: number } | null = null;
  /** Groups in a row, up to now, in which frames have come at another pace than that. */
  private changed = 0;
  /** Groups of slow frames at the smallest size, and at which of them it is asked whether more pixels would be any slower: at the first one, and then less and less often. */
  private small = 0;
  private asksAt = 0;
  /** Groups since there were last more pixels. */
  private raised = Infinity;
  /** How often that was too much. */
  private dear = 0;
  /** Groups of late pictures for which the card is said not to be to blame, and whether that was found to be wrong. */
  private excused = 0;
  private lied = false;
  /** What was tried last, and how things were before. `doubt` if that was to find out whether the card tells the truth. */
  private trial: { asks: Question; from: number; gap: number; doubt?: boolean } | null = null;

  /** Starts afresh, for example after the picture quality or the window changed. */
  reset(): void {
    this.scale = 1;
    this.spare = false;
    this.patience = PACE.patience[0];
    this.goodGroups = this.truce = this.changed = this.small = this.asksAt = this.dear = this.excused = 0;
    this.vain = null;
    this.lied = false;
    this.raised = Infinity;
    this.trial = null;
    this.pause();
  }

  /** Forgets the frames seen so far, because something unusual was going on. */
  pause(): void {
    this.gaps.length = this.cards.length = 0;
    this.totalMs = this.scriptMs = 0;
  }

  /**
   * Call once per frame with the milliseconds since the last one and those spent in script. `cardMs` is how long the graphics card has worked on one of the last frames, if there is
   * news about that. True when `scale` or `spare` has changed.
   */
  frame(gapMs: number, scriptMs: number, cardMs: number | null = null): boolean {
    const count = this.gaps.push(gapMs);
    if (cardMs !== null) this.cards.push(cardMs);
    this.totalMs += gapMs;
    this.scriptMs += scriptMs;
    if (count < PACE.group && (count < PACE.fewest || this.totalMs < PACE.groupMs)) return false;
    const kept = this.gaps.sort((a, b) => a - b).slice(0, Math.ceil(count * 0.9));
    const gap = kept.reduce((a, b) => a + b, 0) / kept.length;
    const script = this.scriptMs / count;
    const card = this.cards.length && !this.lied ? this.cards.sort((a, b) => a - b)[this.cards.length >> 1]! : null;
    this.pause();
    const { scale, spare } = this;
    if (!this.useSpare(gap, card)) this.decide(gap, script, card);
    return this.scale !== scale || this.spare !== spare;
  }

  /** Uses the time that is left, or gives that up when it turns out to be too much. True if that was all that there was to decide. */
  private useSpare(gap: number, card: number | null): boolean {
    const { enough, most, tries } = PACE.spare;
    if (this.spare) {
      if (card === null || card < (gap > PACE.slow ? PACE.card.idle : most)) return true; // it is not to blame if a picture comes late
      this.spare = false;
      this.goodGroups = 0;
      this.dear++;
      return true;
    }
    if (this.scale < 1 || gap > PACE.good || card === null || card > enough || this.dear >= tries) return false;
    this.trial = null;
    this.spare = ++this.goodGroups >= this.patience;
    return true;
  }

  private decide(gap: number, script: number, card: number | null): void {
    const { trial } = this;
    /** What the card would need for all pixels, at most. */
    const full = card && card / this.scale ** 2;
    this.trial = null;
    this.raised++;
    if (trial?.asks === 'faster') {
      if (gap > trial.gap * (1 - PACE.gain)) { // it was not the number of pixels
        this.scale = trial.from;
        if (!this.askForMore(trial.gap, full)) this.rest(trial.gap);
        return;
      }
      this.lied ||= !!trial.doubt;
    } else if (trial?.asks === 'noSlower') {
      const slower = gap > trial.gap * (1 + PACE.gain);
      if (slower) this.scale = trial.from;
      if ((slower || !this.askForMore(gap, full)) && this.scale > PACE.least) this.rest(trial.gap);
      return;
    } else if (trial && gap > PACE.slow) {
      this.scale = trial.from;
      this.wait();
      return;
    }
    if (this.resting(gap)) return;
    if (gap > PACE.slow) {
      this.goodGroups = 0;
      if (script > 0.75 * gap) return; // the graphics card is not what is slow
      if (this.scale <= PACE.least) {
        if (this.small++ < this.asksAt) return;
        this.asksAt = 2 * this.asksAt + PACE.truce[0];
        this.askForMore(gap, full);
        return;
      }
      const doubt = card !== null && card < PACE.card.idle;
      if (doubt && ++this.excused !== PACE.doubt) return; // it is said to be idle, which is put to the test only once
      if (this.raised < PACE.soon) this.wait();
      this.raised = Infinity;
      this.trial = { asks: 'faster', from: this.scale, gap, doubt };
      const [most, fewest] = PACE.step;
      this.scale = Math.max(PACE.least, this.scale * Math.min(fewest, Math.max(most, Math.sqrt(PACE.aim / Math.max(gap, card ?? 0)))));
    } else if (gap <= PACE.good && this.scale < 1) {
      this.goodGroups++;
      const fits = card === null ? 0 : this.scale * Math.sqrt(PACE.card.room / card);
      if (fits > this.scale / PACE.step[1] && this.goodGroups >= this.patience * PACE.card.patience) this.raise(gap, Math.min(fits, this.scale * PACE.card.up));
      else if (this.goodGroups >= this.patience) this.raise(gap, this.scale * 1.1);
    }
  }

  /** On a slow page where fewer pixels are of no use: tries whether more of them are any slower. False if none are missing, or if the card says that it could not do it. */
  private askForMore(gap: number, full: number | null): boolean {
    const more = Math.min(1, this.scale * PACE.card.up);
    if (this.scale === 1 || (full ?? 0) * more ** 2 > gap) return false;
    this.trial = { asks: 'noSlower', from: this.scale, gap };
    this.scale = more;
    return true;
  }

  /** No size helps: a truce begins. */
  private rest(gap: number): void {
    const again = this.vain && !otherPace(gap, this.vain.gap);
    this.truce = again ? Math.min(PACE.truce[1], this.vain!.truce * 2) : PACE.truce[0];
    this.vain = { gap, truce: this.truce };
    this.changed = 0;
  }

  /** Whether there is a truce. The first groups of it always count. After those it is over as soon as frames come at another pace: it was about something else then. */
  private resting(gap: number): boolean {
    const { vain } = this;
    if (!vain || !this.truce) return false;
    this.truce--;
    this.changed = otherPace(gap, vain.gap) ? this.changed + 1 : 0;
    if (this.changed < PACE.another.groups || vain.truce - this.truce <= PACE.truce[0]) return true;
    this.truce = 0;
    return false;
  }

  /** More pixels were too much: they are not tried again so soon. */
  private wait(): void {
    this.patience = Math.min(PACE.patience[1], this.patience * 2);
  }

  private raise(gap: number, scale: number): void {
    this.goodGroups = this.raised = 0;
    this.trial = { asks: 'stillFast', from: this.scale, gap };
    this.scale = Math.min(1, scale);
  }
}

const otherPace = (gap: number, before: number): boolean => Math.abs(gap / before - 1) > PACE.another.by;
