/**
 * Sounds that the browser works out by itself: noises (NOISES in config/voices.ts) and a few others (made.ts). Each takes up to a fifth of a second, for which the picture would stand still. So a worker makes
 * them (workshop.worker.ts), one after the other.
 */
import { NOISES } from '../config/voices';
import { MADE } from './made';
import { noiseSamples } from './noise';

/** Samples a second that they have. */
export const RATE = 48000;
type Channels = Float32Array<ArrayBuffer>[];
/** What has been made. Without channels that was not possible. */
export interface Worked { name: string; channels: Channels }

/** The names of all of them. */
export const WORKS: readonly string[] = [...Object.keys(MADE), ...Object.keys(NOISES)];

/** Makes one, here and at once. A number in config/voices.ts may make no sense: then that one is missing, and not all that come after it. */
export function work(name: string): Worked {
  try {
    const made = MADE[name];
    const noise = NOISES[name as keyof typeof NOISES];
    const channels = made ? [made(RATE)] : noiseSamples(RATE, noise.spectrum, noise);
    if (channels.every((c) => c.length > 0 && c.every(Number.isFinite))) return { name, channels };
  } catch { /* the same as if nothing had come of it */ }
  return { name, channels: [] };
}

/** Has them made, and gives each to `put` as soon as it is there. */
export async function workOut(names: readonly string[], put: (worked: Worked) => void): Promise<void> {
  const left = new Set(names);
  const done = (worked: Worked): void => {
    left.delete(worked.name);
    if (worked.channels.length) put(worked);
    else console.warn(`The sound "${worked.name}" cannot be made from its numbers in config/voices.ts`);
  };
  try {
    await byWorker(names, done);
  } catch {
    // a browser or a page that allows no workers: then they are made here, and the picture goes on between them
    for (const name of left) {
      await new Promise((next) => { setTimeout(next, 0); });
      done(work(name));
    }
  }
}

function byWorker(names: readonly string[], done: (worked: Worked) => void): Promise<void> {
  if (!names.length) return Promise.resolve();
  let worker: Worker | null = null;
  return new Promise<void>((resolve, reject) => {
    let count = 0;
    worker = new Worker(new URL('./workshop.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<Worked>) => {
      done(data);
      if (++count === names.length) resolve();
    };
    worker.onerror = (e) => reject(new Error(e.message || 'The worker for the sounds failed'));
    worker.postMessage(names);
  }).finally(() => worker?.terminate());
}
