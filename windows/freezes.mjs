// Reads what freezes.cjs has found:  node windows/freezes.mjs <report.json>
import { existsSync, readFileSync } from 'node:fs';

const file = process.argv[2];
const report = JSON.parse(readFileSync(file, 'utf8'));
const { seen, said, card, error, steps, stats, late, state } = report;
console.log(JSON.stringify({ card, error, late, state, steps, stats, said: [...new Set(said)].slice(0, 12) }, null, 1));
if (!seen) process.exit(1);
const { marks, frames, calls, links } = seen;
const during = (t) => marks.findLast(([at]) => at <= t)?.[1] ?? 'loading';
const names = ['loading', ...marks.map(([, n]) => n)];
const trace = file.replace(/\.json$/, '-trace.json');
if (!existsSync(trace)) {
  console.log(JSON.stringify({ marks, calls: calls.slice(-30), longest: frames.toSorted((a, b) => b[1] - a[1]).slice(0, 10), links: links.length }));
  process.exit(1);
}
const { traceEvents } = JSON.parse(readFileSync(trace, 'utf8'));
// the clock of the trace and that of the page
const anchor = traceEvents.find((e) => e.name === `pch:${marks[0][1]}`);
const offset = anchor.ts / 1000 - marks[0][0];
const threads = new Map(traceEvents.filter((e) => e.name === 'thread_name').map((e) => [`${e.pid}/${e.tid}`, e.args.name]));
const long = traceEvents.filter((e) => e.ph === 'X' && e.dur > 15_000).map((e) => ({ name: e.name, ms: e.dur / 1000, at: e.ts / 1000 - offset, thread: threads.get(`${e.pid}/${e.tid}`) ?? '?' }));
for (const name of names) {
  const f = frames.filter(([t]) => during(t) === name).map(([, ms]) => ms).sort((a, b) => a - b);
  console.log(`\n== ${name}: ${f.length} frames, middle ${f[f.length >> 1]} ms, longest ${f.slice(-4).reverse().join(' ')}; ${links.filter((t) => during(t) === name).length} shaders asked for`);
  const own = calls.filter(([t]) => during(t) === name);
  const byName = Object.groupBy(own, ([, n]) => n);
  for (const [n, list] of Object.entries(byName)) console.log(`   page waits in ${n}: ${list.length} times, longest ${Math.max(...list.map(([, , ms]) => ms))} ms`);
  const groups = Object.groupBy(long.filter((e) => during(e.at) === name), (e) => `${e.name} on ${e.thread}`);
  for (const [n, list] of Object.entries(groups).map(([n, l]) => [n, l, l.reduce((s, e) => s + e.ms, 0)]).sort((a, b) => b[2] - a[2]).slice(0, 9)) {
    console.log(`   ${n}: ${list.length} times, ${Math.round(list.reduce((s, e) => s + e.ms, 0))} ms, longest ${Math.round(Math.max(...list.map((e) => e.ms)))}`);
  }
}
const all = Object.groupBy(traceEvents.filter((e) => /D3D|HLSL|compile|link/i.test(e.name)), (e) => e.name);
console.log('\nnames about shaders:', Object.entries(all).map(([n, l]) => `${n} ${l.length}`).join(', '));
