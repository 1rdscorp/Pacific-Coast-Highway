/** Runs the engine sound in the browser's audio thread. Everything about the sound itself is in EngineVoice.ts. */
import type { EngineSpec, EngineState } from './EngineSpec';
import { EngineVoice } from './EngineVoice';

/** What TypeScript does not know about the audio thread. */
declare const sampleRate: number;
declare class AudioWorkletProcessor { readonly port: MessagePort; }
declare function registerProcessor(name: string, processor: unknown): void;

/** What the game changes while the engine runs: [lowest, highest, at the start]. */
const KNOBS = { rpm: [0, 20000, 0], load: [-1, 1, 0], brake: [0, 1, 0], inside: [0, 1, 0], boost: [-1, 1, -1], cut: [0, 1, 0] } as const satisfies Record<keyof EngineState, readonly [number, number, number]>;

/** An engine that has been off for so many pieces of 128 samples is silent, and costs nothing: a third of a second. */
const SETTLED = 125;

class EngineProcessor extends AudioWorkletProcessor {
  private readonly voice: EngineVoice;
  private readonly state: EngineState = { rpm: 0, load: 0, brake: 0, inside: 0, boost: -1, cut: 0 };
  private running = true;
  /** Pieces of sound since the engine was switched off. */
  private off = 0;

  static get parameterDescriptors() {
    return Object.entries(KNOBS).map(([name, [minValue, maxValue, defaultValue]]) => ({ name, minValue, maxValue, defaultValue, automationRate: 'k-rate' }));
  }

  constructor({ processorOptions }: { processorOptions: { spec: EngineSpec; seed: number } }) {
    super();
    this.voice = new EngineVoice(processorOptions.spec, sampleRate, processorOptions.seed);
    // without this the browser would keep it alive for ever
    this.port.onmessage = () => { this.running = false; };
  }

  process(_: unknown, [front, rear]: Float32Array[][], knobs: Record<keyof EngineState, Float32Array>): boolean {
    const { state } = this;
    state.rpm = knobs.rpm[0]!;
    state.load = knobs.load[0]!;
    state.brake = knobs.brake[0]!;
    state.inside = knobs.inside[0]!;
    state.boost = knobs.boost[0]!;
    state.cut = knobs.cut[0]!;
    this.off = state.rpm < 1 ? this.off + 1 : 0;
    if (this.off > SETTLED) return this.running;
    const [a, b] = [front?.[0], rear?.[0]];
    if (a && b) this.voice.render(a, b, 0, a.length, state);
    return this.running;
  }
}

registerProcessor('engine', EngineProcessor);
