/**
 * Stands in for Web Audio, which Node does not have: the nodes that the voices use, as far as tests want to know about them. Nothing sounds. What is written down is which recordings are started, when and
 * how loud, and where every parameter is on its way to.
 */
export class Param {
  /** What it was sent to last, and the most that it ever was. */
  to: number;
  most: number;
  constructor(public value: number) { this.to = this.most = value; }
  setTargetAtTime(to: number): this { return this.go(to); }
  setValueAtTime(to: number): this { return this.go(to); }
  linearRampToValueAtTime(to: number): this { return this.go(to); }
  cancelScheduledValues(): this { return this; }
  private go(to: number): this {
    if (!Number.isFinite(to)) throw new Error(`A parameter was sent to ${to}`);
    this.to = this.value = to;
    this.most = Math.max(this.most, to);
    return this;
  }
}

/** A recording that was started. */
export interface Started { name: string; at: number; loop: boolean; node: Source; stopped: number }
type Options = Record<string, unknown> & { gain?: number; frequency?: number; Q?: number; pan?: number; playbackRate?: number; delayTime?: number; buffer?: { name: string; duration: number }; loop?: boolean };

export class PretendedContext {
  currentTime = 0;
  readonly sampleRate = 48000;
  readonly destination = {};
  /** Everything that was started since the test began. */
  readonly started: Started[] = [];
}

class Node_ {
  readonly outs: unknown[] = [];
  constructor(readonly context: PretendedContext) {}
  connect<T>(to: T): T {
    this.outs.push(to);
    return to;
  }
  disconnect(): void { this.outs.length = 0; }
}
class Gain extends Node_ {
  readonly gain: Param;
  constructor(context: PretendedContext, { gain = 1 }: Options = {}) { super(context); this.gain = new Param(gain); }
}
class Filter extends Node_ {
  readonly frequency: Param; readonly Q: Param; readonly gain: Param; readonly detune = new Param(0);
  constructor(context: PretendedContext, { frequency = 350, Q = 1, gain = 0 }: Options = {}) { super(context); this.frequency = new Param(frequency); this.Q = new Param(Q); this.gain = new Param(gain); }
}
class Panner extends Node_ {
  readonly pan: Param;
  constructor(context: PretendedContext, { pan = 0 }: Options = {}) { super(context); this.pan = new Param(pan); }
}
class Delay extends Node_ {
  readonly delayTime: Param;
  constructor(context: PretendedContext, { delayTime = 0 }: Options = {}) { super(context); this.delayTime = new Param(delayTime); }
}
export class Source extends Node_ {
  readonly playbackRate: Param;
  readonly buffer: { name: string; duration: number };
  onended: (() => void) | null = null;
  private entry: Started | null = null;
  constructor(context: PretendedContext, private readonly options: Options) {
    super(context);
    this.playbackRate = new Param(options.playbackRate ?? 1);
    this.buffer = options.buffer!;
  }
  start(at = 0): void {
    this.entry = { name: this.buffer.name, at, loop: !!this.options.loop, node: this, stopped: Infinity };
    this.context.started.push(this.entry);
  }
  stop(at = 0): void {
    if (!this.entry) throw new Error('Stopped before it was started');
    this.entry.stopped = at;
  }
}
class Oscillator extends Node_ {
  readonly frequency: Param; readonly detune = new Param(0);
  onended: (() => void) | null = null;
  private entry: Started | null = null;
  constructor(context: PretendedContext, { frequency = 440 }: Options = {}) { super(context); this.frequency = new Param(frequency); }
  start(at = 0): void {
    this.entry = { name: `note ${Math.round(this.frequency.to)}`, at, loop: true, node: this as unknown as Source, stopped: Infinity };
    this.context.started.push(this.entry);
  }
  stop(at = 0): void { this.entry!.stopped = at; }
}

/** From here on code finds these where a browser has the real ones. */
export function pretendAudio(): void {
  Object.assign(globalThis, {
    GainNode: Gain, BiquadFilterNode: Filter, StereoPannerNode: Panner, DelayNode: Delay, AudioBufferSourceNode: Source, OscillatorNode: Oscillator, DynamicsCompressorNode: Node_,
    PeriodicWave: class { constructor(_: unknown, readonly parts: unknown) {} },
  });
}

/** Has every recording that somebody asks for: it is only a name, and a few seconds long. */
export const everyRecording = {
  get: (name: string): AudioBuffer => ({ name, duration: 5, numberOfChannels: 1, sampleRate: 48000 }) as unknown as AudioBuffer,
};
