/** A loop that is only there while it is to be heard: it costs nothing before its recording has arrived, nor while it is silent. */
import { Loop, type LoopOptions } from './Desk';

/** Below this gain nobody hears it: 80 dB under full. */
const SILENT = 1e-4;
/** Whoever has been silent for so long goes, seconds. */
const PATIENCE = 2;

export class Layer {
  private loop: Loop | null = null;
  private heard = 0;

  /** `get` gives the recording, or null for as long as it is not there. `into` is a bus, or a filter in front of one. */
  constructor(
    private readonly context: BaseAudioContext, private readonly into: AudioNode, private readonly get: () => AudioBuffer | null,
    private readonly has: LoopOptions = {},
  ) {}

  set(gain: number, rate = 1, pan = 0, lowpass = 0): void {
    const now = this.context.currentTime;
    if (gain > SILENT) {
      this.heard = now;
      if (!this.loop) {
        const buffer = this.get();
        if (!buffer) return;
        this.loop = new Loop(this.context, this.into, buffer, this.has);
      }
    } else if (!this.loop) return;
    else if (now - this.heard > PATIENCE) {
      this.dispose();
      return;
    }
    this.loop.set(gain > SILENT ? gain : 0, rate, pan, lowpass);
  }

  dispose(): void {
    this.loop?.end();
    this.loop = null;
  }
}
