/** What the look for freezes on Windows counts as a failure (windows/standstills.mjs), and how it is told (windows/freezes.mjs). The drive itself, windows/freezes.cjs, only runs there. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

interface Report { seen?: { marks: [number, string][]; frames: [number, number][]; calls: [number, string, number][]; links: [number, string][] }; said?: string[]; never?: string[]; changes?: string[]; error?: string; late?: number }
interface Event { name: string; ms: number; at: number; thread: string }
const { judge } = (await import(new URL('../../windows/standstills.mjs', import.meta.url).href)) as { judge(report: Report, events?: Event[]): { steps: { name: string; frames: number[]; middle: number; longest: number; shaders: string[] }[]; bad: string[] } };

/** A drive in which each step has pictures that took so many milliseconds, and these shaders asked for at its first one. */
function drive(...steps: { name: string; pictures: number[]; shaders?: string[] }[]): Report {
  const seen: NonNullable<Report['seen']> = { marks: [], frames: [], calls: [], links: [] };
  let t = 0;
  for (const { name, pictures, shaders = [] } of steps) {
    if (name !== 'loading') seen.marks.push([t, name]);
    seen.links.push(...shaders.map((shader): [number, string] => [t + 1, shader]));
    for (const ms of pictures) seen.frames.push([(t += ms), ms]);
    t += 1;
  }
  return { seen, said: [], never: [], changes: ['loading', 'start', 'SUV'] };
}
/** As on High, where a picture takes two seconds, and as in both drives that have been seen there. */
const USUAL = [
  { name: 'loading', pictures: [14_500, 1100, 360, 170], shaders: ['ground', 'creek'] }, { name: 'start', pictures: [5000, 4000, 16, 16, 16], shaders: ['mirror_left'] }, { name: 'rain', pictures: [2900, 1700, 1700, 1600] },
  { name: 'SUV', pictures: [3900, 2100, 16, 16, 16], shaders: ['gauge', 'screen'] }, { name: 'night on a trail', pictures: [6400, 3200, 2900, 2200] }, { name: 'high beams', pictures: [2200, 2300, 2200] },
];
const changed = (name: string, by: { pictures?: number[]; shaders?: string[] }): Report => drive(...USUAL.map((step) => (step.name === name ? { ...step, ...by } : step)));

describe('the look for freezes on Windows', () => {
  it('has nothing to say about a slow computer, nor about a long wait for another vehicle', () => {
    const { steps, bad } = judge(drive(...USUAL));
    expect(bad).toEqual([]);
    expect(steps.map(({ name, frames }) => [name, frames.length])).toEqual(USUAL.map(({ name, pictures }) => [name, pictures.length]));
    expect(steps[4]).toMatchObject({ middle: 2900, longest: 6400 });
    expect(judge(drive(...USUAL.map((step) => ({ ...step, pictures: step.pictures.map((ms) => ms * 2) })))).bad, 'twice as slow').toEqual([]);
  });

  it('finds a picture that stands still in the middle of a drive, also when it is one of only two', () => {
    expect(judge(changed('high beams', { pictures: [2200, 11_500, 2200] })).bad).toEqual(['at "high beams" the picture stood still for 11.5 s, where one usually takes 2.2 s']);
    expect(judge(changed('high beams', { pictures: [2200, 11_500] })).bad).toHaveLength(1);
    expect(judge(changed('rain', { pictures: [600, 600, 6800, 600] })).bad, 'on Medium').toHaveLength(1);
    expect(judge(changed('SUV', { pictures: [11_500, 16, 16] })).bad, 'while another vehicle comes').toEqual([]);
    expect(judge(changed('SUV', { pictures: [41_000, 16, 16] })).bad).toEqual(['at "SUV" the picture stood still for 41.0 s']);
  });

  it('wants all shaders to be asked for at the start, or with another vehicle', () => {
    expect(judge(changed('night on a trail', { shaders: ['creek'] })).bad).toEqual(['at "night on a trail" the game asked for shaders in the middle of the drive: creek']);
  });

  it('finds Direct3D at work on a large shader in the middle of a drive, whoever has asked for it', () => {
    const report = drive(...USUAL);
    const at = (name: string) => report.seen!.marks.find(([, n]) => n === name)![0] + 5;
    const work = (name: string, ms: number): Event => ({ name: 'D3DCompile', ms, at: at(name), thread: 'CrGpuMain' });
    expect(judge(report, [work('rain', 40), work('rain', 36), work('SUV', 6000), { ...work('rain', 9000), name: 'CompileEvent::wait' }]).bad).toEqual([]);
    expect(judge(report, [work('rain', 2000), work('rain', 1500)]).bad).toEqual(['at "rain" Direct3D worked on shaders for 3.5 s']);
  });

  it('tells what never came, and why a drive has not come to its end', () => {
    expect(judge({ ...drive(...USUAL), never: ['nobody has been in the river'] }).bad).toEqual(['nobody has been in the river']);
    expect(judge({ late: 25 }).bad).toEqual(['the drive has not come to its end in 25 minutes', 'the page has told nothing']);
    expect(judge({ ...drive(...USUAL), error: 'Error: no\n at x', said: ['gone: {"type":"GPU"}', "ERROR: error X3500: array"] }).bad)
      .toEqual(['the drive has broken off: Error: no', 'the graphics process has stopped', 'Direct3D cannot make one of the shaders']);
  });

  it('prints every step with what the trace knows of it, and ends with 1 if something is wrong', () => {
    const folder = mkdtempSync(join(tmpdir(), 'freezes-'));
    const tell = (report: Report, trace?: Buffer) => {
      writeFileSync(join(folder, 'high.json'), JSON.stringify(report));
      if (trace) writeFileSync(join(folder, 'high-trace.json'), trace);
      const { status, stdout, stderr } = spawnSync(process.execPath, [resolve(__dirname, '../../windows/freezes.mjs'), join(folder, 'high.json')], { encoding: 'utf8' });
      return { status, text: stdout + stderr };
    };
    try {
      const report = drive(...USUAL);
      const well = tell({ ...report, said: [...Array.from({ length: 20 }, (_, k) => `(${k},1): warning X4000: f_bankAt`), 'Uncaught TypeError: stones'] });
      expect(well.text).toMatch(/== SUV: 5 frames, middle 16 ms, longest 3900 2100 16 16; 2 shaders asked for: gauge, screen\n[^]*All is well\. The longest wait was 14\.5 s/);
      expect(well.text, 'an error among many warnings').toContain('Uncaught TypeError: stones');
      expect(well.status).toBe(0);
      const [start, rain, last] = ['start', 'rain', 'high beams'].map((name) => report.seen!.marks.find(([, n]) => n === name)![0]) as [number, number, number];
      const late = tell(report, traceOf(7_000_000, [start, 'pch:start', 0], [rain + 100, 'D3DCompile', 8000], [last, 'pch:high beams', 0]));
      expect(late.text).toMatch(/== rain[^\n]*\n +D3DCompile on CrGpuMain: 1 times, 8000 ms, longest 8000\n[^]*FAIL at "rain" Direct3D worked on shaders for 8\.0 s\n$/);
      expect(late.status).toBe(1);
      expect(tell(report, traceOf(7_000_000, [start, 'pch:start', 0])).text, 'the trace has ended too soon').toMatch(/\nFAIL the trace does not reach[^;]*\n$/);
    } finally { rmSync(folder, { recursive: true }); }
  });
});

/** Such a trace as Electron writes it (windows/trace.mjs): things on one thread that began at so many milliseconds and took so long, by a clock that is ahead of the page. */
function traceOf(ahead: number, ...events: [at: number, name: string, ms: number][]): Buffer {
  const number = (v: number): number[] => (v < 128 ? [v] : [(v % 128) + 128, ...number(Math.floor(v / 128))]);
  const field = (k: number, v: number | string | number[]): number[] => (typeof v === 'number' ? [...number(k * 8), ...number(v)] : [...number(k * 8 + 2), ...number(v.length), ...(typeof v === 'string' ? Buffer.from(v) : v)]);
  const packet = (...fields: number[][]) => field(1, [...field(10, 1), ...fields.flat()]);
  const [BEGINS, ENDS, MOMENT] = [1, 2, 3];
  const event = (at: number, kind: number, name: string) => packet(field(8, (at + ahead) * 1e6), field(11, [...field(9, kind), ...field(11, 5), ...field(23, name)]));
  const thread = packet(field(60, [...field(1, 5), ...field(4, field(5, 'CrGpuMain'))]));
  return Buffer.from([thread, ...events.flatMap(([at, name, ms]) => (ms ? [event(at, BEGINS, name), event(at + ms, ENDS, name)] : [event(at, MOMENT, name)]))].flat());
}
