/** A trail against the clock: when it starts and stops, checkpoints, what being put back costs, and the best times beside the scores. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TRAIL } from '../../src/config/modes';
import type { Byway } from '../../src/map/Byway';
import { Times } from '../../src/modes/Times';
import { TrailRun } from '../../src/modes/TrailRun';
import type { Moment, TrailSpec } from '../../src/modes/types';

const SPEC: TrailSpec = { id: 'ridge', blurb: '', advice: '', stop: { s: 20, d: -5 }, from: 30, checkpoints: [{ s: 100, name: 'Ford' }, { s: 200, name: 'Ledge' }], to: 300 };
const ROAD = { id: 'ridge', name: 'Ridge Trail', trail: 'medium', edge: () => 2 } as unknown as Byway;
const DT = 0.1;
const at = (s: number, more: Partial<Moment> = {}): Moment => ({
  dt: DT, s, d: 0, direction: 1, speed: 4, limitMph: 10, outlines: [], facing: { x: 0, z: 1 }, crashes: null, cones: 0, signs: 0, vehicle: { upset: false, dash: {} } as never, ...more,
});
/** Drives from one place to the other at 4 m/s, beside the trail if `d` says so. */
const drive = (run: TrailRun, from: number, to: number, d = 0): void => { for (let s = from; s <= to; s += 4 * DT) run.update(at(s, { d })); };

describe('the clock', () => {
  it('starts at the first sign and stops at the last one', () => {
    const run = new TrailRun(SPEC, ROAD, 'suv', 90);
    drive(run, 0, 29);
    expect([run.live.trail.seconds, run.live.hint]).toEqual([0, 'The clock starts at the sign.']);
    drive(run, 29.1, 305);
    expect(run.over).toMatchObject({ passed: true, headline: 'Finished' });
    expect(run.over!.seconds).toBeGreaterThan(67);
    expect(run.over!.seconds).toBeLessThan(68.5);
    expect(run.news.map((text) => text.replace(/:.*/, ''))).toEqual(['Go!', 'Ford', 'Ledge']);
  });

  it('a checkpoint that was left out has to be fetched', () => {
    const run = new TrailRun(SPEC, ROAD, 'suv', null);
    drive(run, 0, 90);
    drive(run, 90, 130, 9);
    expect([run.live.trail.at, run.live.hint]).toEqual([0, 'You have left the trail. Press {reset} to get back on it.']);
    drive(run, 130, 310);
    expect(run.live.hint).toMatch(/^You have missed the checkpoint\. It is \d+ ft behind you\.$/);
    expect(run.over).toBeNull();
    run.update(at(90));
    drive(run, 90, 305);
    expect(run.over).not.toBeNull();
  });

  it('being put back costs time, and being put down somewhere passes nothing', () => {
    const run = new TrailRun(SPEC, ROAD, 'suv', null);
    expect(run.putBack(), 'before the clock runs').toEqual({ s: 20, d: -5, direction: 1, byway: 'ridge' });
    drive(run, 0, 60);
    const before = run.live.trail.seconds;
    expect(run.putBack()).toBeNull();
    run.update(at(190));
    expect(run.live.trail.seconds - before).toBeCloseTo(TRAIL.putBack + DT, 5);
    expect(run.live.trail.at).toBe(0);
  });
});

describe('the best times', () => {
  const shelf = new Map<string, string>();
  beforeEach(() => {
    shelf.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => shelf.get(k) ?? null, setItem: (k: string, v: string) => { shelf.set(k, v); } });
  });

  it('lie beside the scores, and each leaves the other alone', () => {
    shelf.set('pch.records', '{"big-sur/school/lanes":92}');
    const times = new Times();
    expect([times.add('big-sur/offroad/ridge/suv', 412.34), times.add('big-sur/offroad/ridge/suv', 430), times.add('big-sur/offroad/ridge/suv', 399)]).toEqual([true, false, true]);
    expect(new Times().of('big-sur/offroad/ridge/suv')).toBe(399);
    expect(new Times().of('big-sur/offroad/ridge/open4x4')).toBeNull();
    expect(shelf.get('pch.records')).toBe('{"big-sur/school/lanes":92}');
  });

  it.each(['nonsense', '[]', '7', '{"a":-3,"b":"x","c":1e9}'])('whatever stands there does no harm: %s', (text) => {
    shelf.set('pch.trails', text);
    const times = new Times();
    expect(['a', 'b', 'c'].map((what) => times.of(what))).toEqual([null, null, null]);
  });
});
