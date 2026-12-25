import { describe, expect, it } from 'vitest';
import { around, cost, stretches, TOO_MUCH, within, type Box, type Taken } from '../../src/ui/room';

const box = (left: number, top: number, right: number, bottom: number): Box => ({ left, top, right, bottom });
const thing = (worth: number, ...sides: [number, number, number, number]): Taken => ({ ...box(...sides), worth });

describe('room for the signs on the picture', () => {
  it('costs nothing beside what is there already, and too much on top of anything that is needed', () => {
    const gauge = thing(1, 100, 100, 200, 200);
    expect(cost([box(0, 0, 100, 300), box(200, 0, 300, 300)], [gauge]), 'side by side').toBe(0);
    expect(cost([box(0, 0, 101, 300)], [gauge]), 'a hundredth of it').toBeGreaterThan(TOO_MUCH);
    const [half, whole] = [cost([box(0, 0, 150, 300)], [gauge]), cost([box(0, 0, 150, 300), box(150, 0, 300, 300)], [gauge])];
    expect(half).toBeLessThan(whole);
    expect(cost([box(0, 0, 101, 300)], [thing(4, 100, 100, 200, 200)]), 'rather all of one thing than the edge of another that is worth more').toBeGreaterThan(whole);
  });

  it('lets signs lie on a part of what only helps, the larger the less it is worth', () => {
    const sign = [box(0, 0, 130, 300)]; // on 30 percent of what begins at 100
    expect(cost(sign, [thing(0.3, 100, 100, 200, 200)])).toBeLessThan(TOO_MUCH);
    expect(cost(sign, [thing(0.3, 100, 100, 200, 200), thing(0.3, 100, 100, 200, 200)])).toBeGreaterThan(TOO_MUCH);
    expect(cost(sign, [thing(0.9, 100, 100, 200, 200)])).toBeGreaterThan(TOO_MUCH);
  });

  it('finds every stretch between the things that are needed, with a gap beside each', () => {
    const strip = box(0, 500, 1000, 600);
    const [dial, screen] = [thing(1, 300, 550, 400, 700), thing(1, 700, 400, 900, 520)];
    const ends = (taken: Taken[], gap = 10) => stretches(strip, taken, gap).map(({ left, right }) => [left, right]);
    expect(ends([screen, dial])).toEqual([[0, 290], [410, 690], [910, 1000]]);
    expect(ends([dial, thing(1, 350, 0, 720, 1000), screen]), 'one behind the other').toEqual([[0, 290], [910, 1000]]);
    expect(ends([thing(1, 300, 550, 700, 700), dial]), 'one in front of the other').toEqual([[0, 290], [710, 1000]]);
    expect(ends([thing(1, 0, 550, 300, 560), thing(1, 640, 550, 1000, 560)]), 'at both edges').toEqual([[310, 630]]);
    expect(ends([thing(1, 300, 0, 400, 495), thing(1, 300, 605, 400, 900)]), 'closer above and below than the gap').toEqual([[0, 290], [410, 1000]]);
    expect(ends([thing(1, 300, 0, 400, 490), thing(1, 300, 610, 400, 900), thing(0.9, 300, 550, 400, 560)]), 'nothing in the way').toEqual([[0, 1000]]);
    expect(ends([thing(1, -50, 0, 1050, 1000)]), 'no room at all').toEqual([]);
  });

  it('knows whether signs are on the page', () => {
    const page = box(20, 20, 1000, 700);
    expect(within([box(20, 20, 300, 60), box(900, 640, 1000.4, 700)], page)).toBe(true);
    for (const out of [box(10, 30, 60, 60), box(30, 10, 60, 60), box(950, 30, 1010, 60), box(30, 650, 60, 710)]) expect(within([box(30, 30, 60, 60), out], page)).toBe(false);
  });

  it('knows the box around several signs', () => {
    expect(around([box(10, 40, 20, 60), box(15, 30, 50, 50)])).toEqual(box(10, 30, 50, 60));
  });
});
