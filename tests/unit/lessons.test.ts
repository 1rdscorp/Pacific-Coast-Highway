/** Every lesson of the driving school can be done, with the real vehicles on the real ground: a driver who does what it asks gets most of the points, and one who does not loses them. */
import { beforeAll, describe, expect, it } from 'vitest';
import { STARS } from '../../src/config/modes';
import { Bay } from '../../src/modes/Bay';
import { BIG_SUR } from '../../src/modes/courses/bigSur';
import { Lesson } from '../../src/modes/Lesson';
import { bendsBetween } from '../../src/modes/roadTime';
import type { RoadPath } from '../../src/map/RoadPath';
import type { BaySpec, StepSpec } from '../../src/modes/types';
import { Chauffeur, placeIn } from './chauffeur';
import { loadRoad } from './helpers';
import { LONG_MS, MPH, report } from './physicsRig';

let road: RoadPath;
beforeAll(async () => { road = await loadRoad(); });

const lesson = (id: string) => BIG_SUR.lessons.find((l) => l.id === id)!;
async function drive(id: string, how: (c: Chauffeur, steps: readonly StepSpec[]) => void) {
  const spec = lesson(id);
  const c = await Chauffeur.in(spec.vehicle, () => new Lesson(spec, road));
  how(c, spec.steps);
  const { over } = c.session!;
  report(`${id}: ${over ? `${over.headline || 'done'}, ${over.score} points in ${over.seconds.toFixed(0)} s: ${over.lines.map((l) => `${l.what} -${l.lost} (${l.says})`).join(', ')}` : `not over, ${JSON.stringify(c.session!.live)}`}; told: ${[...new Set(c.told)].join(' | ')}`);
  return { c, over };
}
const bayOf = (step: StepSpec): BaySpec => (step as Extract<StepSpec, { do: 'park' }>).bay;
const lost = (over: NonNullable<Lesson['over']>, what: string): number => over.lines.find((l) => l.what === what)!.lost;
const LANE = 1.8;

describe('lane control', () => {
  it('costs nothing for whoever keeps his lane and his speed', async () => {
    const { over } = await drive('lanes', (c) => c.along(() => LANE, () => 48 * MPH, () => false, 200));
    expect(over).toMatchObject({ passed: true });
    expect(over!.score).toBeGreaterThanOrEqual(98);
  }, LONG_MS);

  it('counts the seconds over the line', async () => {
    const { over } = await drive('lanes', (c) => c.along((s) => (s > 3600 && s < 3750 ? 0.4 : LANE), () => 48 * MPH, () => false, 200));
    expect(lost(over!, 'Lines')).toBeGreaterThan(20);
    expect(lost(over!, 'Speed')).toBe(0);
  }, LONG_MS);

  it('and whoever crawls loses points, too', async () => {
    const { over } = await drive('lanes', (c) => c.along(() => LANE, () => 25 * MPH, () => false, 300));
    expect(lost(over!, 'Speed')).toBe(40);
  }, LONG_MS);
});

describe('mountain curves', () => {
  /** The speed of the next bend, in time to brake for it. */
  const careful = (more: number) => (c: Chauffeur, [step]: readonly StepSpec[]) => {
    const to = (step as { to: number }).to;
    const bends = bendsBetween(road, lesson('curves').start.s, to);
    c.along(() => LANE, (s) => Math.min(42 * MPH, ...bends.filter((b) => s < b.to + 5).map((b) => Math.sqrt(((b.mph + more) * MPH) ** 2 + 2 * 2 * Math.max(0, b.from - 12 - s)))), () => false, 400);
  };

  it('has at least six bends between 20 and 45 mph', () => {
    const bends = bendsBetween(road, 15880, 17960);
    report(bends.map((b) => `${b.from}-${b.to} ${b.side} ${b.mph}`).join(', '));
    expect(bends.length).toBeGreaterThanOrEqual(6);
    for (const { mph } of bends) expect(mph).toBeGreaterThanOrEqual(20);
    for (const { mph } of bends) expect(mph).toBeLessThanOrEqual(45);
  });

  it('gives most points to whoever drives by the plates', async () => {
    const { over } = await drive('curves', careful(0));
    expect(over!.score).toBeGreaterThanOrEqual(STARS.three);
  }, LONG_MS);

  it('and none for the bends that he takes too fast', async () => {
    const { over } = await drive('curves', careful(9));
    expect(over!.score).toBeLessThan(STARS.pass);
  }, LONG_MS);
});

describe('downhill braking', () => {
  const down = (retarder: number, speed: number) => (c: Chauffeur, steps: readonly StepSpec[]) => {
    for (let k = 0; k < retarder; k++) c.rig.car.command('engineBrake');
    const bay = bayOf(steps[1]!);
    c.along(() => 2.1, (s) => Math.min(speed * MPH, Math.sqrt(2 * 0.7 * Math.max(0, bay.s + 8 - s)) + 0.3), (s) => s > bay.s + 7, 700);
    c.stop();
  };

  it('works with the engine brake, and the drums stay cool', async () => {
    const { c, over } = await drive('downhill', down(3, 25));
    expect(over!.score).toBeGreaterThanOrEqual(STARS.three);
    expect(lost(over!, 'Hot brakes')).toBe(0);
    expect(c.rig.car.upset).toBe(false);
  }, LONG_MS);
});

describe('backing a trailer', () => {
  it('goes into the bay', async () => {
    const { over } = await drive('backing', (c, [step]) => {
      c.backInto(bayOf(step!));
      c.stop();
    });
    expect(over!.score).toBeGreaterThanOrEqual(STARS.three);
  }, LONG_MS);

  it('cones that are hit cost points, and it is not over beside the bay', async () => {
    const { c, over } = await drive('backing', (d, [step]) => {
      d.backInto({ ...bayOf(step!), d: bayOf(step!).d - 2 });
      d.stop();
    });
    expect(over).toBe(null);
    expect(c.session!.live.score).toBeLessThan(90);
    expect(c.session!.live.hint).toMatch(/Too far|further|Back up|little/);
  }, LONG_MS);
});

describe('parking', () => {
  it('nose first, then backward along the road', async () => {
    const { over } = await drive('parking', (c, steps) => {
      const [one, two] = [new Bay(bayOf(steps[0]!), road), new Bay(bayOf(steps[1]!), road)];
      const at = (s: number, d: number) => road.offset(s, d);
      c.through([at(19375, -6.4), at(19364, -6.6)], 2.2);
      c.through([placeIn(one, 7.7, -3.7), placeIn(one, 6.3, -1.76), placeIn(one, 4, -0.45), placeIn(one, 2, 0), placeIn(one, -0.6, 0)], 1.2, 0.8);
      c.stop();
      c.backThrough([placeIn(one, 6.5, 0), placeIn(one, 8.6, -1.5), placeIn(one, 9.6, -4.5)]);
      c.through([at(19350, -4.6), at(19340, -3.4), at(19330, -3.1), at(19315.2, -3.1)], 2, 0.5);
      c.stop(0.3);
      c.backThrough([placeIn(two, -2, 2.4), placeIn(two, 0, 1.0), placeIn(two, 1.7, 0.25), placeIn(two, 2.5, 0)], -1.2, 0.3);
      c.stop(0.3);
      c.through([placeIn(two, -0.9, 0.1)], 0.7, 0.2);
      c.stop();
    });
    expect(over!.score).toBeGreaterThanOrEqual(STARS.two);
  }, LONG_MS);
});
