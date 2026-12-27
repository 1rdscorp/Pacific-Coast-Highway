/** Plays something once: a click, a blow, a burst of air. */

export interface Shot {
  gain: number;
  /** 1 as it was recorded, 2 an octave higher. */
  rate?: number;
  /** -1 left to 1 right. */
  pan?: number;
  /** Hertz above which little is left. */
  lowpass?: number;
  /** Seconds from now. */
  after?: number;
  /** Seconds that it stays as it is, and in which it is then down to a third: for a sound that has to be shorter than its recording. */
  hold?: number;
  fades?: number;
  /** Seconds into the recording at which it begins. */
  from?: number;
}

/** Steps of the gain at the beginning of something that does not start from its first sample, seconds. */
const EDGE = 0.004;

export function shoot(context: BaseAudioContext, into: AudioNode, buffer: AudioBuffer | null, { gain, rate = 1, pan = 0, lowpass, after = 0, hold = 0, fades, from = 0 }: Shot): void {
  if (!buffer || gain <= 0) return;
  const at = context.currentTime + after;
  const source = new AudioBufferSourceNode(context, { buffer, playbackRate: rate });
  const level = new GainNode(context, { gain });
  const side = new StereoPannerNode(context, { pan });
  const filter = lowpass ? new BiquadFilterNode(context, { type: 'lowpass', frequency: lowpass, Q: -3 }) : null;
  const chain = [source, ...(filter ? [filter] : []), level, side];
  chain.reduce((a, b) => a.connect(b) as typeof b);
  side.connect(into);
  if (from) {
    level.gain.setValueAtTime(0, at);
    level.gain.linearRampToValueAtTime(gain, at + EDGE);
  }
  source.onended = () => { for (const node of chain) node.disconnect(); };
  source.start(at, from);
  if (!fades) return;
  level.gain.setTargetAtTime(0, at + Math.max(hold, EDGE), fades);
  source.stop(at + hold + fades * 9);
}
