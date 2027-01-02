// Reads what freezes.cjs has found, step by step, and ends with what is wrong:  node windows/freezes.mjs <report.json>
import { existsSync, readFileSync } from 'node:fs';
import { judge } from './standstills.mjs';
import { readTrace } from './trace.mjs';

const file = process.argv[2];
const report = JSON.parse(readFileSync(file, 'utf8'));
const { seen, said, card, error, late, state } = report;
const warning = (message) => /warning X\d+/.test(message); // Direct3D has one for every large shader, and they would hide an error in the page
console.log(JSON.stringify({ card, error, late, state, said: [...new Set(said)].sort((a, b) => warning(a) - warning(b)).slice(0, 12) }, null, 1));

/** What took longer than a moment, in the clock of the page. Without a trace, when the drive had to be stopped for example, nothing is known about that. */
function traced() {
  const trace = file.replace(/\.json$/, '-trace.json');
  if (!seen || !existsSync(trace)) return [];
  const events = readTrace(readFileSync(trace));
  if (!events.length) return [];
  const [first, last] = [seen.marks[0], seen.marks.at(-1)].map(([, name]) => events.find((e) => e.name === `pch:${name}`));
  if (!first || !last) (report.never ??= []).push('the trace does not reach from the first step to the last, so nobody knows what Direct3D has done'); // its buffer is full, or Electron writes it in another way
  if (!first) return [];
  const all = Object.groupBy(events.filter((e) => /D3D|HLSL|compile|link/i.test(e.name)), (e) => e.name);
  console.log('\nnames about shaders:', Object.entries(all).map(([n, l]) => `${n} ${l.length}`).join(', '));
  const offset = first.at - seen.marks[0][0];
  return events.filter((e) => e.ms > 15).map((e) => ({ ...e, at: e.at - offset }));
}

const { steps, bad } = judge(report, traced());
for (const { name, frames, middle, calls, shaders, events } of steps) {
  console.log(`\n== ${name}: ${frames.length} frames, middle ${middle} ms, longest ${frames.slice(0, 4).join(' ')}; ${shaders.length} shaders asked for${shaders.length ? `: ${shaders.join(', ')}` : ''}`);
  for (const [n, list] of Object.entries(Object.groupBy(calls, ([n]) => n))) console.log(`   page waits in ${n}: ${list.length} times, longest ${Math.max(...list.map(([, ms]) => ms))} ms`);
  const groups = Object.entries(Object.groupBy(events, (e) => `${e.name} on ${e.thread}`)).map(([n, l]) => [n, l, l.reduce((s, e) => s + e.ms, 0)]);
  for (const [n, list, ms] of groups.sort((a, b) => b[2] - a[2]).slice(0, 9)) console.log(`   ${n}: ${list.length} times, ${Math.round(ms)} ms, longest ${Math.round(Math.max(...list.map((e) => e.ms)))}`);
}
console.log(bad.length ? `\nFAIL ${bad.join('; ')}` : `\nAll is well. The longest wait was ${(Math.max(...steps.map((s) => s.longest)) / 1000).toFixed(1)} s`);
process.exit(bad.length ? 1 : 0);
