/** A trail against the clock: when it starts and stops, checkpoints, what being put back costs, and the best times beside the scores. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TRAIL } from '../../src/config/modes';
import type { Byway } from '../../src/map/Byway';
import { Modes, type Host } from '../../src/modes/Modes';
import { Times } from '../../src/modes/Times';
import { TrailRun } from '../../src/modes/TrailRun';
import type { Moment, Result, StartSpec, TrailSpec } from '../../src/modes/types';

const SPEC: TrailSpec = { id: 'ridge', blurb: '', advice: '', stop: { s: 20, d: -5 }, from: 30, checkpoints: [{ s: 100, name: 'Ford' }, { s: 200, name: 'Ledge' }], to: 300 };
const ROAD = { id: 'ridge', name: 'Ridge Trail', level: 'medium', edge: () => 2 } as unknown as Byway;
const START: StartSpec = { s: 20, d: -5, direction: 1, byway: 'ridge', toward: 30 };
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

  it.each([-TRAIL.start + 1, -6, 6, TRAIL.start - 1])('starts as well for whoever passes the sign %d m beside the middle, where there is still room at the trailhead', (d) => {
    const run = new TrailRun(SPEC, ROAD, 'suv', null);
    drive(run, 20, 31, d);
    expect([run.live.trail.runs, run.news]).toEqual([true, ['Go!']]);
  });

  it('never starts later than there: whoever has driven around the sign is told so, and the way back to it', () => {
    const run = new TrailRun(SPEC, ROAD, 'suv', null);
    drive(run, 20, 40, TRAIL.start + 1);
    expect(run.live.hint).toBe('The clock starts at the sign.');
    drive(run, 40, 130);
    expect(run.live).toMatchObject({ hint: 'You have driven past the start. Press {reset} to go back to it.', trail: { runs: false, at: 0, seconds: 0 } });
    expect(run.live.metres, 'how far that is').toBeCloseTo(100, 0);
    expect(run.goal).toBe(30);
    expect([run.putBack(), run.live.trail.seconds], 'that costs nothing').toEqual([START, 0]);
    drive(run, 20, 31);
    expect(run.live.trail.runs).toBe(true);
  });

  it('a checkpoint that was left out has to be fetched', () => {
    const run = new TrailRun(SPEC, ROAD, 'suv', null);
    drive(run, 0, 90);
    drive(run, 90, 130, 9);
    expect([run.live.trail.at, run.live.hint]).toEqual([0, 'You have left the trail. Press {reset} to get back on it.']);
    drive(run, 130, 160.5);
    expect(run.live.hint).toBe('You have missed the checkpoint. It is 200 ft behind you.');
    run.update(at(150, { direction: -1 }));
    expect(run.live.hint, 'also on the way back to it').toBe('You have missed the checkpoint. It is 150 ft behind you.');
    drive(run, 150, 310);
    expect(run.over).toBeNull();
    run.update(at(90));
    drive(run, 90, 305);
    expect(run.over).not.toBeNull();
  });

  it('whoever drives the wrong way is told so, and whoever only backs up a little is not', () => {
    const run = new TrailRun(SPEC, ROAD, 'suv', null);
    drive(run, 20, 150);
    run.update(at(150, { direction: -1 }));
    expect(run.live.hint).toBe('The other way: the checkpoint is behind you.');
    run.update(at(150, { direction: -1, speed: 0 }));
    expect(run.live.hint).toBeNull();
    run.update(at(149, { speed: -2 }));
    expect(run.live.hint).toBeNull();
  });

  it('being put back costs time, and being put down somewhere passes nothing', () => {
    const run = new TrailRun(SPEC, ROAD, 'suv', null);
    expect(run.putBack(), 'before the clock runs').toEqual(START);
    drive(run, 0, 60);
    const before = run.live.trail.seconds;
    expect(run.putBack()).toBeNull();
    run.update(at(190));
    expect(run.live.trail.seconds - before).toBeCloseTo(TRAIL.putBack + DT, 5);
    expect(run.live.trail.at).toBe(0);
    expect(run.news.at(-1)).toBe('Back on the trail: +20 seconds');
  });

  it('nobody drives 130 m in one frame: where a trail comes close to itself the nearest place may be on the other branch', () => {
    const run = new TrailRun(SPEC, ROAD, 'suv', null);
    drive(run, 0, 60);
    run.update(at(190));
    run.update(at(61));
    drive(run, 61, 99);
    expect(run.live.trail.at).toBe(0);
    drive(run, 99, 105);
    expect(run.live.trail.at).toBe(1);
  });

  it('the flag on the map goes from gate to gate', () => {
    const run = new TrailRun(SPEC, ROAD, 'suv', null);
    const goals = [run.goal];
    for (const [from, to] of [[0, 50], [50, 120], [120, 220], [220, 305]] as const) { drive(run, from, to); goals.push(run.goal); }
    expect(goals).toEqual([30, 100, 200, 300, 300]);
  });
});

describe('in Free Drive', () => {
  const shown: Result[] = [];
  const begun: StartSpec[] = [];
  const nothing = () => {};
  const host: Host = {
    outside: () => ({ clock: 12, weather: 'clear', pace: 1, traffic: 'normal' }), setOutside: nothing, begin: (start) => begun.push(start), showCones: nothing, keepFree: nothing, toast: nothing, result: (r) => shown.push(r),
  };
  const modes = (): Modes => {
    shown.length = begun.length = 0;
    const all = new Modes(host);
    all.open('big-sur', ROAD, { jobs: [], lessons: [], trails: [SPEC] }, [ROAD]);
    return all;
  };
  const goes = (all: Modes, from: number, to: number, more: Partial<Moment> = {}) => { for (let s = from; s <= to; s += 4 * DT) all.update(at(s, more)); };

  it('whoever turns into a trail has its clock, is not moved, and hears how it went', () => {
    const all = modes();
    all.turnsInto('somewhere else', 10, 'suv');
    expect(all.session, 'that is no trail').toBeNull();
    all.turnsInto('ridge', 60, 'suv');
    expect(all.session, 'he has come from the side').toBeNull();
    all.turnsInto('ridge', 10, 'suv');
    expect(begun).toEqual([]);
    goes(all, 10, 305);
    expect(shown).toEqual([expect.objectContaining({ mode: 'offroad', id: 'ridge', headline: 'Finished', joined: true, stars: null })]);
  });

  it('it never stands in his way: auto-drive and other places end it, and a run that he has chosen does not', () => {
    const all = modes();
    all.turnsInto('ridge', 10, 'suv');
    expect([all.givesWay(), all.session]).toEqual([true, null]);
    all.startTrail('ridge', 'suv');
    expect(begun).toEqual([START]);
    expect([all.givesWay(), all.session?.mode]).toEqual([false, 'offroad']);
  });

  it.each([
    ['drives off to the side', () => at(90, { d: -TRAIL.gone - 1 })],
    ['drives around the first sign', () => at(30 + TRAIL.missed + 1, { d: TRAIL.start + 1 }), 29],
    ['leaves out a checkpoint and drives on', () => at(300 + TRAIL.gone + 1, { d: 1 })],
    ['turns around before the first sign', () => at(20, { direction: -1 })],
    ['goes back a long way', () => at(200 - TRAIL.gone - 5, { direction: -1 })],
  ])('it ends without a word for whoever %s', (_, moment, until = 199) => {
    const all = modes();
    all.turnsInto('ridge', 10, 'suv');
    goes(all, 10, until);
    expect(all.session).not.toBeNull();
    all.update(moment());
    expect([all.session, shown]).toEqual([null, []]);
  });

  it('but not for whoever falls to a lower bend, or comes back for a checkpoint: he may go on', () => {
    const all = modes();
    all.turnsInto('ridge', 10, 'suv');
    goes(all, 10, 190);
    for (const direction of [1, -1] as const) all.update(at(110, { direction, speed: 0 }));
    expect(all.session).not.toBeNull();
    goes(all, 190, 250, { d: 9 });
    for (let s = 250; s > 180; s -= 0.4) all.update(at(s, { direction: -1 }));
    expect(all.session).not.toBeNull();
    goes(all, 180, 210);
    expect(all.session!.live.trail!.at).toBe(2);
  });

  it('nor does being put back end it, and before the clock runs he goes to the nearest good place', () => {
    const all = modes();
    all.turnsInto('ridge', 10, 'suv');
    expect(all.putBack()).toBeNull();
    goes(all, 10, 190);
    expect(all.putBack()).toBeNull();
    all.update(at(120));
    expect(all.session).not.toBeNull();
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
