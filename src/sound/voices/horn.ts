/** One horn: two notes with their overtones, blown for as long as somebody holds it. It is worked out and not recorded, so it can go on for ever, and every vehicle has its own. */
import { STORED } from '../../config/sound';
import { HORNS } from '../../config/voices';
import { random } from '../../core/math';
import { glide } from '../Desk';
import { loudnessAt } from '../noise';

export type HornKind = 'electric' | 'air';

/** After so many time constants nothing of it is left. */
const GONE = 8;
/** A mean square of 1 has this loudness, LUFS. */
const FULL = -0.691;

/** The wave of one note, as loud as every sound is stored, divided by the number of `notes` that sound together. */
function waveOf(context: BaseAudioContext, kind: HornKind, hertz: number, notes: number): PeriodicWave {
  const partials: readonly number[] = HORNS[kind].partials;
  const [real, imag] = [new Float32Array(partials.length + 1), new Float32Array(partials.length + 1)];
  const any = random(Math.round(hertz));
  let power = 0;
  partials.forEach((dB, k) => { power += (10 ** (dB / 10) / 2) * loudnessAt(hertz * (k + 1)) ** 2; });
  const gain = 10 ** ((STORED - FULL) / 20) / Math.sqrt(power * notes);
  partials.forEach((dB, k) => {
    const turn = any() * 2 * Math.PI; // all of them in step would make one sharp peak
    real[k + 1] = gain * 10 ** (dB / 20) * Math.cos(turn);
    imag[k + 1] = gain * 10 ** (dB / 20) * Math.sin(turn);
  });
  return new PeriodicWave(context, { real, imag, disableNormalization: true });
}

export class Horn {
  private readonly level: GainNode;
  private readonly blast: GainNode;
  private readonly side: StereoPannerNode;
  private readonly filter: BiquadFilterNode;
  private pipes: OscillatorNode[] = [];
  private kind: HornKind = 'electric';
  private until = 0;

  constructor(private readonly context: BaseAudioContext, into: readonly AudioNode[]) {
    this.blast = new GainNode(context, { gain: 0 });
    this.level = new GainNode(context, { gain: 0 });
    this.side = new StereoPannerNode(context);
    this.filter = new BiquadFilterNode(context, { type: 'lowpass', frequency: 18000, Q: -3 });
    this.blast.connect(this.filter).connect(this.level).connect(this.side);
    for (const to of into) this.side.connect(to);
  }

  get blowing(): boolean {
    return this.pipes.length > 0;
  }

  /** Nothing of it can be heard any more. */
  get silent(): boolean {
    return !this.blowing && this.context.currentTime > this.until;
  }

  /** Somebody presses it. */
  blow(kind: HornKind, notes: readonly number[]): void {
    const { context, blast } = this;
    const now = context.currentTime;
    const { come, bends } = HORNS[kind];
    this.pipes = notes.map((hertz) => {
      const pipe = new OscillatorNode(context, { frequency: hertz * (1 - bends), periodicWave: waveOf(context, kind, hertz, notes.length) });
      pipe.frequency.setTargetAtTime(hertz, now, come * 1.5);
      pipe.connect(blast);
      pipe.start(now);
      return pipe;
    });
    blast.gain.cancelScheduledValues(now);
    blast.gain.setTargetAtTime(1, now, come);
    this.kind = kind;
  }

  /** And lets it go. */
  stop(): void {
    const now = this.context.currentTime;
    const { go, bends } = HORNS[this.kind];
    this.until = now + go * GONE;
    glide(this.blast.gain, 0, now, go);
    for (const pipe of this.pipes) {
      pipe.frequency.setTargetAtTime(pipe.frequency.value * (1 - bends), now, go * 2);
      pipe.stop(this.until);
      pipe.onended = () => pipe.disconnect();
    }
    this.pipes = [];
  }

  /** `smooth`: seconds; 0 at the beginning, or it would come over from where the last one was. */
  set(gain: number, pan: number, lowpass: number, pitch: number, smooth: number): void {
    const now = this.context.currentTime;
    const move = (p: AudioParam, to: number) => (smooth ? glide(p, to, now, smooth) : p.setValueAtTime(to, now));
    move(this.level.gain, gain);
    move(this.side.pan, pan);
    move(this.filter.frequency, lowpass);
    for (const pipe of this.pipes) glide(pipe.detune, 1200 * Math.log2(pitch), now, smooth || 0.01);
  }

  dispose(): void {
    if (this.blowing) this.stop();
    this.side.disconnect();
  }
}
