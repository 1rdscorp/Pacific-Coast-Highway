// Reads what freezes.cjs has found:  node windows/freezes.mjs <report.json>
import { existsSync, readFileSync } from 'node:fs';
import { readTrace } from './trace.mjs';

const file = process.argv[2];
const report = JSON.parse(readFileSync(file, 'utf8'));
const { seen, said, card, error, steps, stats, hooked, late, state } = report;
console.log(JSON.stringify({ card, error, late, state, steps, stats, hooked, said: [...new Set(said)].slice(0, 12) }, null, 1));
if (!seen) process.exit(1);
const { marks, frames, calls, links } = seen;
const during = (t) => marks.findLast(([at]) => at <= t)?.[1] ?? 'loading';
const names = ['loading', ...marks.map(([, n]) => n)];
const trace = file.replace(/\.json$/, '-trace.json');
if (!existsSync(trace)) {
  console.log(JSON.stringify({ marks, calls: calls.slice(-30), longest: frames.toSorted((a, b) => b[1] - a[1]).slice(0, 10), links: links.length }));
  process.exit(1);
}
const events = readTrace(readFileSync(trace));
// the clock of the trace and that of the page
const offset = events.find((e) => e.name === `pch:${marks[0][1]}`).at - marks[0][0];
const long = events.filter((e) => e.ms > 15).map((e) => ({ ...e, at: e.at - offset }));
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
const all = Object.groupBy(events.filter((e) => /D3D|HLSL|compile|link/i.test(e.name)), (e) => e.name);
console.log('\nnames about shaders:', Object.entries(all).map(([n, l]) => `${n} ${l.length}`).join(', '));

// what must not happen again. That machine has no graphics card: pictures take half a second there, and the longest waits are for shaders
const longest = Math.max(...frames.map(([, ms]) => ms));
const bad = [
  error && 'the drive did not end', said.some((m) => /gone:|CONTEXT_LOST|stopped drawing/.test(m)) && 'the graphics process has stopped', said.some((m) => /error X\d+/.test(m)) && 'Direct3D cannot make one of the shaders',
  longest > 40_000 && `the picture stood still for ${Math.round(longest / 1000)} s`, !(stats?.dust > 20) && 'there was no dust',
  !(stats?.water > 300) && 'nobody has been in the river', !hooked && 'the winch has not been hooked on',
].filter(Boolean);
console.log(bad.length ? `\nFAIL ${bad.join('; ')}` : `\nAll is well. The longest wait was ${(longest / 1000).toFixed(1)} s`);
process.exit(bad.length ? 1 : 0);
