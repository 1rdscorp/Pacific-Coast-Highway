/**
 * The mixing desk. Everything that sounds goes into one of the buses; what is outside of the cabin goes through its walls as well.
 *
 *   engine, road, wind ............................ own ─┐
 *   sea, rain, traffic, other horns ─> shell ─> world ───┼─> game ─> volume ─> limiter ─> loudspeakers
 *   turn signals, buzzer, own horn ............. signals ┘
 */
import { LIMITER, SHELL, SMOOTH, VOLUME } from '../config/sound';
import { gainOf } from './hearing';

export type Bus = 'engine' | 'road' | 'wind' | 'nature' | 'traffic' | 'signals';

/** Walks a parameter to a value without steps. Chromium keeps no old events of such a parameter, so this may be called at every picture. */
export function glide(p: AudioParam, to: number, now: number, seconds: number): void {
  p.setTargetAtTime(to, now, seconds);
}
/** One value for 128 samples is enough for filters, and costs half. Firefox does not know this and does not mind. */
export function coarse(filter: BiquadFilterNode): BiquadFilterNode {
  for (const p of [filter.frequency, filter.Q, filter.gain, filter.detune]) p.automationRate = 'k-rate';
  return filter;
}

export class Desk {
  readonly buses: Record<Bus, GainNode>;
  private readonly inside: BiquadFilterNode[];
  private readonly wall: GainNode;
  private readonly game: GainNode;
  private readonly volume: GainNode;

  /** `out` is where the sound goes. Without it that is the loudspeakers, behind the limiter. */
  constructor(readonly context: BaseAudioContext, out?: AudioNode) {
    const c = context;
    const gain = (g = 1) => new GainNode(c, { gain: g });
    this.buses = { engine: gain(), road: gain(), wind: gain(), nature: gain(), traffic: gain(), signals: gain() };
    this.game = gain(0);
    this.volume = gain();
    this.wall = gain();
    this.inside = SHELL.shelves.map(([frequency]) => coarse(new BiquadFilterNode(c, { type: 'highshelf', frequency, gain: 0 })));
    const { engine, road, wind, nature, traffic, signals } = this.buses;
    for (const own of [engine, road, wind, signals]) own.connect(this.game);
    for (const outside of [nature, traffic]) outside.connect(this.inside[0]!);
    this.inside[0]!.connect(this.inside[1]!).connect(this.wall).connect(this.game);
    this.game.connect(this.volume);
    if (out) this.volume.connect(out);
    else limiter(this.volume).connect(c.destination);
  }

  /** `closed` 1 in the cabin with the windows shut, 0 in the open. */
  enclose(closed: number): void {
    const now = this.context.currentTime;
    SHELL.shelves.forEach(([, dB], i) => glide(this.inside[i]!.gain, dB * closed, now, SMOOTH.shell));
    glide(this.wall.gain, gainOf(SHELL.gain * closed), now, SMOOTH.shell);
  }

  /** The player's slider, 0 to 1. */
  setVolume(slider: number): void {
    glide(this.volume.gain, slider <= 0 ? 0 : gainOf(VOLUME.range * (slider - VOLUME.even)), this.context.currentTime, SMOOTH.gain);
  }

  /** The whole game comes or goes, for the pause menu and for jumps to another place. */
  show(on: boolean): void {
    glide(this.game.gain, on ? 1 : 0, this.context.currentTime, SMOOTH.fade);
  }
}

/** The last thing before the loudspeakers: nothing gets louder than they can play. Gives the node behind which it is safe. */
export function limiter(sound: AudioNode): AudioNode {
  const { threshold, ratio } = LIMITER;
  // the browser makes everything louder by this much, and that has to be taken off again
  const louder = 0.6 * (threshold / ratio - threshold);
  return sound.connect(new DynamicsCompressorNode(sound.context, LIMITER)).connect(new GainNode(sound.context, { gain: gainOf(-louder) }));
}

export interface LoopOptions {
  /** Seconds at both ends of the file that repeat the loop, for browsers that do not cut off what MP3 adds. */
  pad?: number;
  /** Whether it can be moved to a side, and whether high notes can be taken away. */
  pan?: boolean;
  filter?: boolean;
  /** Where it starts, 0 to 1. By chance if it is not given: two loops of one kind never run side by side. */
  begin?: number;
  /** A mono sound that goes into a stereo bus as it is comes out of both loudspeakers in full, 3 dB louder than through a panner in the middle. `raw`: no matter, there is a panner behind it. */
  raw?: boolean;
}

/** A sound that goes on for ever, with everything that can be turned on it. */
export class Loop {
  private readonly source: AudioBufferSourceNode;
  private readonly level: GainNode;
  private readonly side: StereoPannerNode | null;
  readonly filter: BiquadFilterNode | null;
  private readonly even: number;

  constructor(private readonly context: BaseAudioContext, into: AudioNode, buffer: AudioBuffer, { pad = 0, pan = false, filter = false, begin = Math.random(), raw = false }: LoopOptions = {}) {
    this.source = new AudioBufferSourceNode(context, { buffer, loop: true, loopStart: pad, loopEnd: buffer.duration - pad });
    this.level = new GainNode(context, { gain: 0 });
    this.filter = filter ? coarse(new BiquadFilterNode(context, { type: 'lowpass', frequency: 18000, Q: -3 })) : null;
    this.side = pan ? new StereoPannerNode(context) : null;
    this.even = pan || raw || buffer.numberOfChannels > 1 ? 1 : Math.SQRT1_2;
    let last: AudioNode = this.source;
    for (const n of [this.filter, this.level, this.side]) if (n) last = last.connect(n);
    last.connect(into);
    this.source.start(0, pad + begin * (buffer.duration - 2 * pad));
  }

  set(gain: number, rate = 1, pan = 0, lowpass = 0): void {
    const now = this.context.currentTime;
    glide(this.level.gain, gain * this.even, now, SMOOTH.gain);
    glide(this.source.playbackRate, rate, now, SMOOTH.rate);
    if (this.side) glide(this.side.pan, pan, now, SMOOTH.pan);
    if (this.filter && lowpass) glide(this.filter.frequency, lowpass, now, SMOOTH.filter);
  }

  /** Fades out and goes. */
  end(): void {
    const now = this.context.currentTime;
    glide(this.level.gain, 0, now, SMOOTH.fade / 2);
    this.source.stop(now + SMOOTH.fade * 4);
    this.source.onended = () => { for (const n of [this.source, this.filter, this.level, this.side]) n?.disconnect(); };
  }
}
