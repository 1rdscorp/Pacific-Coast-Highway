/** The wheel of the mouse and the touchpad: from what browsers tell of them to the notches that the cameras count. */
import { describe, expect, it } from 'vitest';
import { Controls } from '../../src/input/Controls';
import { Devices } from '../../src/input/Devices';
import { Input } from '../../src/input/Input';

/** What the game does with a notch: it goes so many times as far away, or flies so many times as slowly. */
const [ZOOM, FLY] = [1.13, 1.25];
const PLAIN = { deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, shiftKey: false };

/** Sends events to the picture of the game, so many milliseconds apart, and counts the notches. */
function turn(events: Partial<typeof PLAIN>[], apart = 16): number {
  (globalThis as { window?: unknown }).window = Object.assign(new EventTarget(), { performance: globalThis.performance });
  const picture = new EventTarget();
  const controls = new Controls(null);
  const input = new Input(picture as unknown as HTMLElement, controls, new Devices(controls, () => []));
  events.forEach((e, k) => {
    const event = new Event('wheel', { cancelable: true });
    for (const given of [PLAIN, e, { timeStamp: 1000 + k * apart }]) {
      for (const [key, value] of Object.entries(Object.getOwnPropertyDescriptors(given))) Object.defineProperty(event, key, { ...value, configurable: true });
    }
    picture.dispatchEvent(event);
    expect(event.defaultPrevented, 'the page must not scroll or grow').toBe(true);
  });
  input.dispose();
  return input.look.wheel;
}
const times = <T>(n: number, make: () => T): T[] => Array.from({ length: n }, make);

/** Firefox tells of lines, but only to those who ask for the mode before they ask for the distance. Others get pixels. */
function firefox(lines: number): Partial<typeof PLAIN> {
  let asked: 'mode' | 'distance' | null = null;
  return {
    get deltaMode() { asked ??= 'mode'; return asked === 'mode' ? 1 : 0; },
    get deltaY() { asked ??= 'distance'; return asked === 'mode' ? lines : lines * 16; },
  };
}

describe('notches of the mouse wheel', () => {
  it('are the same in every browser, one by one or quickly after one another', () => {
    for (const apart of [400, 60]) {
      expect(turn(times(3, () => ({ deltaY: 100 })), apart), 'Chrome on Windows').toBe(3);
      expect(turn(times(3, () => ({ deltaY: -100 })), apart)).toBe(-3);
      expect(turn(times(3, () => ({ deltaY: 120 })), apart), 'Chrome on Linux').toBe(3);
      expect(turn(times(3, () => firefox(3)), apart), 'Firefox').toBe(3);
      expect(turn(times(3, () => ({ deltaY: 1, deltaMode: 2 })), apart), 'page by page').toBe(3);
      expect(turn(times(3, () => ({ deltaY: 100, ctrlKey: true })), apart), 'with Ctrl held').toBe(3);
    }
  });

  it('can be felt on a Mac as well, where a slow one is only 4 pixels and a quick one many', () => {
    const slow = turn(times(4, () => ({ deltaY: 4.000244140625 })), 300);
    expect(ZOOM ** slow).toBeGreaterThan(1.2);
    expect(ZOOM ** slow).toBeLessThan(1.7);
    const quick = turn([4, 12, 40, 120, 300, 480].map((deltaY) => ({ deltaY })), 45);
    expect(quick).toBeGreaterThan(3);
    expect(quick).toBeLessThan(6);
  });

  it('sideways are what a wheel does while Shift makes the free camera faster', () => {
    expect(turn([{ deltaX: 100, shiftKey: true }])).toBe(1);
    expect(turn([{ deltaX: 100 }]), 'but two fingers that swipe sideways mean nothing').toBe(0);
  });
});

describe('two fingers on a touchpad', () => {
  const slowly = (sign: 1 | -1, pixels: number) => turn([1, 2, 3, ...times(294 / pixels, () => pixels)].map((deltaY) => ({ deltaY: sign * deltaY })));

  it('count by how far they swipe, not by how often the browser tells', () => {
    const swipe = slowly(1, 6);
    expect(swipe).toBeCloseTo(3, 5); // 300 pixels
    expect(slowly(1, 14)).toBeCloseTo(3, 5);
    expect(slowly(-1, 6)).toBeCloseTo(-3, 5);
    expect(ZOOM ** swipe, 'somewhat further away').toBeLessThan(1.6);
    expect(FLY ** swipe, 'twice as slow').toBeLessThan(2.2);
    expect(turn(times(8, () => ({ deltaY: 1 }))), 'fingers that only rest there').toBeLessThan(0.1);
  });

  it('get far with a flick, but not from one end to the other', () => {
    const flick = turn([3, 17, 45, 78, 110, 126, 118, 108, 99, 91, 84, 77, 70, 64, 59, 54, 49, 45, 41, 37, 34, 31, 28, 25, 23, 21, 19, 17, 15, 13, 12, 10, 9, 8, 7, 6, 5,
      4, 4, 3, 3, 2, 2, 1, 1, 1].map((deltaY) => ({ deltaY }))); // it goes on for a while after the fingers have left
    expect(ZOOM ** flick).toBeGreaterThan(5);
    expect(ZOOM ** flick, 'at the furthest it is about 60 times as far away as at the nearest').toBeLessThan(15);
  });

  it('bring the vehicle twice as near when they pinch so that a page would grow to twice its size', () => {
    const steps = 40;
    const pinch = turn(times(steps, () => ({ deltaY: (-100 * Math.LN2) / steps, ctrlKey: true })));
    expect(ZOOM ** -pinch).toBeGreaterThan(1.7);
    expect(ZOOM ** -pinch).toBeLessThan(2.3);
  });
});
