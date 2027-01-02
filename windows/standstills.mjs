// Tells from what freezes.cjs has written down whether the picture has stood still, at which step, and what for. That machine has no graphics card: a picture takes half a second there on Medium and two seconds
// on High, and how long exactly differs from one day to the next. So nothing here is a failure that is only slow.

/** Milliseconds that no wait may take, not even the one for all shaders at the start. */
const ANYWHERE = 40_000;
/**
 * In the middle of a drive, where nothing new has to be made, one picture may take so many times as long as the middle one of that step, and so many milliseconds besides. Six tenths of that is the most that has been
 * seen, at the step that changes weather, time and view at once.
 */
const AT_ONCE = { times: 2, more: 5000 };
/** Milliseconds that Direct3D may work on shaders in such a step. A tenth of a second is usual: some are translated once more for another thing that wears them. One large shader takes 4,000 to 12,000. */
const TRANSLATING = 3000;

/** `events` come from the trace, in the clock of the page: [{ name, ms, at, thread }]. Hands back each step with its numbers, and sentences about what is wrong. */
export function judge({ seen, said = [], never = [], changes = [], error, late }, events = []) {
  const bad = [
    error && `the drive has broken off: ${String(error).split('\n')[0]}`, late && `the drive has not come to its end in ${late} minutes`, ...never,
    said.some((m) => /gone:|CONTEXT_LOST|stopped drawing/.test(m)) && 'the graphics process has stopped', said.some((m) => /error X\d+/.test(m)) && 'Direct3D cannot make one of the shaders',
  ].filter(Boolean);
  if (!seen) return { steps: [], bad: [...bad, 'the page has told nothing'] };
  const { marks, frames, calls, links } = seen;
  const names = ['loading', ...marks.map(([, name]) => name)];
  const during = (t) => marks.findLast(([at]) => at <= t)?.[1] ?? 'loading';
  const steps = names.map((name) => ({ name, frames: [], calls: [], shaders: [], events: [], middle: 0, longest: 0 }));
  const step = new Map(steps.map((s) => [s.name, s]));
  for (const [t, ms] of frames) step.get(during(t)).frames.push(ms);
  for (const [t, name, ms] of calls) step.get(during(t)).calls.push([name, ms]);
  for (const [t, name] of links) step.get(during(t)).shaders.push(name);
  for (const e of events) step.get(during(e.at)).events.push(e);
  const seconds = (ms) => (ms / 1000).toFixed(1);
  for (const s of steps) {
    s.frames.sort((a, b) => b - a);
    s.longest = s.frames[0] ?? 0;
    s.middle = s.frames[s.frames.length >> 1] ?? 0;
    const { name, longest, middle, shaders } = s;
    if (longest > ANYWHERE) bad.push(`at "${name}" the picture stood still for ${seconds(longest)} s`);
    if (changes.includes(name)) continue;
    if (longest > AT_ONCE.times * middle + AT_ONCE.more && longest <= ANYWHERE) bad.push(`at "${name}" the picture stood still for ${seconds(longest)} s, where one usually takes ${seconds(middle)} s`);
    if (shaders.length) bad.push(`at "${name}" the game asked for shaders in the middle of the drive: ${shaders.join(', ')}`);
    const translating = s.events.filter((e) => e.name === 'D3DCompile').reduce((sum, { ms }) => sum + ms, 0);
    if (translating > TRANSLATING) bad.push(`at "${name}" Direct3D worked on shaders for ${seconds(translating)} s`);
  }
  return { steps, bad };
}
