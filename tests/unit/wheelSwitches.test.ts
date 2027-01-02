/** Somebody with a steering wheel takes a 4x4, whose switches are only on the keyboard at first: he is told once where to put them on the wheel. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Action } from '../../src/config/controls';
import { WheelSwitches } from '../../src/ui/WheelSwitches';
import { FakeWheel } from './pretendedPads';
import { Page } from './pretendedPage';

const FOUR = { steeringLock: 9, dash: { offroad: {} } };
const CAR = { steeringLock: 9, dash: {} };
const MOZA = { id: 'MOZA R5 Base (Vendor: 346e Product: 0004)', gas: [2, -1, 1], brake: [5, -1, 1], axes: 7, buttons: 32 } as const;
const G29 = { id: 'G29 (Vendor: 046d Product: c24f)', hat: [9, 1.2857142686843872] } as const;
const BOARD = '346e-0004';

let kept: Map<string, string>;
beforeEach(() => {
  kept = new Map();
  vi.stubGlobal('localStorage', { setItem: (name: string, value: string) => kept.set(name, value), getItem: (name: string) => kept.get(name) ?? null, removeItem: (name: string) => kept.delete(name) });
});
afterEach(() => vi.unstubAllGlobals());

/** Sits down at a wheel in this vehicle. `drive` turns it now and then, for so many seconds, and tells what was said. */
function sit(habits: object, vehicle: object = FOUR, give: Partial<Record<Action, string>> = {}) {
  const wheel = new FakeWheel(habits);
  const page = new Page([wheel]);
  for (const [action, part] of Object.entries(give)) page.controls.bind(BOARD, action as Action, 0, part);
  page.input.fit(vehicle as typeof FOUR);
  const said: string[] = [];
  const switches = new WheelSwitches(page.input, (text) => said.push(text));
  const drive = (seconds: number, quiet = true, turns = true) => {
    for (let t = 0; t < seconds; t += 0.1) {
      if (turns) wheel.angle = 60 * Math.sin(3 * t);
      page.frame(0.1);
      switches.update(0.1, quiet);
    }
    return said.splice(0);
  };
  return { page, drive };
}

describe('the switches of a 4x4 and a steering wheel', () => {
  it('are spoken of once, when a wheel drives that has none of them, and never again', () => {
    const { drive } = sit(MOZA);
    expect(drive(3)).toEqual([]);
    const told = drive(3);
    expect(told).toHaveLength(1);
    expect(told[0]).toContain('press {pause} and choose Change controls, Wheel and pedals');
    expect(drive(60)).toEqual([]);
    expect(sit(MOZA).drive(60), 'not at the next visit either').toEqual([]);
  });

  it('wait until the player has read what is on the screen', () => {
    const { drive } = sit(MOZA);
    expect(drive(10, false)).toEqual([]);
    expect(drive(6)).toHaveLength(1);
  });

  it('are no matter in a car, with the keys in hand, or when one of them has a button already, alone or together with another', () => {
    expect(sit(MOZA, CAR).drive(20)).toEqual([]);
    expect(sit(MOZA).drive(20, true, false)).toEqual([]);
    expect(sit(MOZA, FOUR, { lockers: 'b20' }).drive(20)).toEqual([]);
    expect(sit(MOZA, FOUR, { winch: 'b20&b21' }).drive(20)).toEqual([]);
    expect(sit(G29).drive(20), 'this one has them from the beginning').toEqual([]);
    expect(kept.has('pch.switches')).toBe(false);
  });
});
