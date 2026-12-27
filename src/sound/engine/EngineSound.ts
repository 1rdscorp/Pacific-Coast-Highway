/**
 * Engines that can be heard. In the audio thread if the browser lets us, otherwise from short loops that the same code has worked out
 * beforehand and that are played faster and slower. Both give two outputs, the engine itself and its exhaust, in pascals.
 */
import type { EngineSpec, EngineState } from './EngineSpec';
import { EngineLoops } from './EngineLoops';
import workletAddress from './engine.worklet.ts?worker&url';

export interface EngineSound {
  /** What comes from the engine itself, and everything for the driver's ears; and what comes out of the exhaust. */
  readonly front: AudioNode;
  readonly rear: AudioNode;
  /** Once per picture, `dt` seconds after the last one. Changes are smoothed, so that slow pictures cannot be heard. */
  set(state: Readonly<EngineState>, dt: number): void;
  stop(): void;
}

/** What makes engines in one context. */
export interface Engines {
  /** They are loops, of which each engine needs many: a few engines are all that one can afford. */
  readonly loops: boolean;
  make(spec: EngineSpec, seed: number): EngineSound;
}

/** Seconds in which an engine follows what the game says: about the time between two pictures, but within limits. */
export const follow = (dt: number): number => Math.min(0.06, Math.max(0.015, dt * 0.6));

const loaded = new WeakMap<BaseAudioContext, Promise<Engines>>();

/** Loads the code into the audio thread, once per context. If that cannot be, because of an old browser, a page without https or a failed download, there are loops instead. */
export function loadEngines(context: BaseAudioContext, address: string = workletAddress): Promise<Engines> {
  let promise = loaded.get(context);
  if (!promise) {
    // `audioWorklet` is missing in old browsers, and in all of them on pages that are neither https nor on this computer
    const worklet = (context as { audioWorklet?: AudioWorklet }).audioWorklet;
    const loops: Engines = { loops: true, make: (spec, seed) => new EngineLoops(context, spec, seed) };
    promise = worklet ? worklet.addModule(address).then(() => ({ loops: false, make: (spec, seed) => new WorkletEngine(context, spec, seed) }), () => loops) : Promise.resolve(loops);
    loaded.set(context, promise);
  }
  return promise;
}

const KNOBS = ['rpm', 'load', 'brake', 'inside', 'boost', 'cut'] as const satisfies readonly (keyof EngineState)[];

class WorkletEngine implements EngineSound {
  readonly front: GainNode;
  readonly rear: GainNode;
  private readonly node: AudioWorkletNode;
  private readonly knobs: AudioParam[];
  private begun = false;

  constructor(private readonly context: BaseAudioContext, spec: EngineSpec, seed: number) {
    this.front = new GainNode(context);
    this.rear = new GainNode(context);
    this.node = new AudioWorkletNode(context, 'engine', { numberOfInputs: 0, numberOfOutputs: 2, outputChannelCount: [1, 1], processorOptions: { spec, seed } });
    this.node.connect(this.front, 0);
    this.node.connect(this.rear, 1);
    this.knobs = KNOBS.map((name) => this.node.parameters.get(name)!);
  }

  set(state: Readonly<EngineState>, dt: number): void {
    const now = this.context.currentTime;
    for (let k = 0; k < KNOBS.length; k++) {
      const value = state[KNOBS[k]!];
      if (this.begun) this.knobs[k]!.setTargetAtTime(value, now, follow(dt));
      else this.knobs[k]!.setValueAtTime(value, now);
    }
    this.begun = true;
  }

  stop(): void {
    this.node.port.postMessage('stop');
    this.node.disconnect();
  }
}
