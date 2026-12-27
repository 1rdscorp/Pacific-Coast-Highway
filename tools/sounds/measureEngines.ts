/** Measures how loud the engines of src/config/engineSounds.ts come out. */
import { ENGINES, type EngineName } from '../../src/config/engineSounds';
import { STATES } from '../../src/sound/engine/loudness';
import type { EngineSpec } from '../../src/sound/engine/EngineSpec';
import { EngineVoice } from '../../src/sound/engine/EngineVoice';
import { dBA, lufs } from './levels';

const RATE = 48000;
/** Seconds that are measured, after some in which it settles. */
const [SETTLES, MEASURED] = [0.5, 1.5];
/** Engine speeds from idle to the top, each the same factor above the one before. */
const SPEEDS = 5;

export const speedsOf = ({ idleRpm, topRpm }: EngineSpec): number[] => Array.from({ length: SPEEDS }, (_, i) => Math.round(idleRpm * (topRpm / idleRpm) ** (i / (SPEEDS - 1))));

/** [dBA, LUFS] of an engine in one state: 1 is one pascal, and at the same time full scale. */
export function measure(spec: EngineSpec, rpm: number, load: number, brake: number, inside: 0 | 1): [dBA: number, lufs: number] {
  const n = Math.round((SETTLES + MEASURED) * RATE);
  const outputs = [new Float32Array(n), new Float32Array(n)] as const;
  const voice = new EngineVoice({ ...spec, hunt: 0 }, RATE);
  for (let i = 0; i < n; i += 128) voice.render(...outputs, i, Math.min(n, i + 128), { rpm, load, brake, inside, boost: -1, cut: 0 });
  const heard = outputs.map((x) => x.slice(SETTLES * RATE));
  return [dBA(heard, RATE), lufs(heard, RATE)];
}

/** The text of src/config/engineLoudness.ts. */
export function table(): string {
  const lines = (Object.keys(ENGINES) as EngineName[]).map((name) => {
    const spec: EngineSpec = ENGINES[name];
    const states = STATES.filter(({ brake }) => !brake || spec.brake);
    const grid = (inside: 0 | 1): string => `[\n${speedsOf(spec).map((rpm) =>
      `      [${states.map(({ load, brake }) => `[${measure(spec, rpm, load, brake, inside).map((x) => x.toFixed(1)).join(', ')}]`).join(', ')}],`).join('\n')}\n    ]`;
    return `  ${name}: {\n    rpm: [${speedsOf(spec).join(', ')}],\n    outside: ${grid(0)},${spec.inside ? `\n    inside: ${grid(1)},` : ''}\n  },`;
  });
  return `/**
 * How loud the engines of engineSounds.ts are. Do not write here: \`npm run engines\` measures them and makes this file. Run it after changing anything about an engine.
 *
 * For each engine speed (rpm) a row, in which every pair is [dBA, LUFS]: rolling without fuel, no load, 0.3 of the pull, all of it, and for an engine brake its steps 1 to 3. \`outside\` is 7.5 m (25 ft) away,
 * and \`inside\` at the driver's ears.
 */
import type { Loudness } from '../sound/engine/loudness';
import type { EngineName } from './engineSounds';

export const ENGINE_LOUDNESS: Record<EngineName, Loudness> = {
${lines.join('\n')}
};
`;
}
