/**
 * Tells a player whose computer cannot manage the chosen picture quality what to do about it. By then the game has made the picture as small as it gets, or found out that this does not help
 * (render/FramePacer.ts). Once per visit is enough for each quality.
 */
import type { QualityName } from '../config/graphics';

/** So long it has to go on, milliseconds, with fewer frames a second than this. Laptops that hold every page to 30 on battery are not meant: no other quality would help there. */
const CRAWLS = { ms: 10_000, frames: 28 };

const ADVICE: Record<QualityName, string> = {
  high: 'This is slow on High. Choose Medium or Low in the menu.',
  medium: 'This is slow on Medium. Choose Low in the menu.',
  low: 'This is slow even on Low. Close other programs or make the window smaller. A laptop should be plugged in.',
};

export class TooSlow {
  private readonly said = new Set<QualityName>();
  private ms = 0;
  private frames = 0;

  /** Call when nobody drives, or when the picture has got another size: the frames so far tell nothing about those to come. */
  forget(): void {
    this.ms = this.frames = 0;
  }

  /** Call once per frame while somebody drives, with the milliseconds since the last one. Gives back what to say, if there is anything. */
  frame(gapMs: number, quality: QualityName): string | null {
    this.ms += gapMs;
    this.frames++;
    if (this.ms < CRAWLS.ms) return null;
    const crawls = this.frames / this.ms < CRAWLS.frames / 1000;
    this.forget();
    if (!crawls || this.said.has(quality)) return null;
    this.said.add(quality);
    return ADVICE[quality];
  }
}
