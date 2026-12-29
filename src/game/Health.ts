/**
 * Tells the Windows program every two seconds how the game is doing, for the log that it writes (windows/diary.cjs). If the picture ever stands still, the last lines tell why: with a clock of its
 * own this goes on when no pictures are painted any more, and when nothing comes at all the page itself hangs. In a browser it does nothing.
 */
const EVERY = 2000;

type Wire = { note?: (line: string) => void } | undefined;

export class Health {
  private frames = 0;
  private longest = 0;
  private readonly note = (globalThis as { pchDesktop?: Wire }).pchDesktop?.note;

  /** `how` describes the game in a few words. */
  constructor(how: () => string) {
    const { note } = this;
    if (!note) return;
    setInterval(() => {
      if (document.hidden) return;
      note(`${this.frames} pictures, longest wait ${Math.round(this.longest)} ms; ${how()}`);
      this.frames = this.longest = 0;
    }, EVERY);
  }

  /** Something that is worth a line of its own. */
  tell(what: string): void {
    this.note?.(what);
  }

  /** Once per frame, with the milliseconds since the last one. */
  frame(gap: number): void {
    this.frames++;
    this.longest = Math.max(this.longest, gap);
  }
}
