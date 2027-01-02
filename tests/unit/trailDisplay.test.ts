/** The driver's display of a 4x4: whether it says what the two plates on the screen say, where one can read it, and how often it has to be drawn for that. */
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GAUGES } from '../../src/config/gauges';
import { PHYSICS } from '../../src/config/physics';
import { Cockpit } from '../../src/vehicles/Cockpit';
import { INK } from '../../src/vehicles/cockpit/pen';
import { TrailDisplay } from '../../src/vehicles/cockpit/TrailDisplay';
import { allDark, type Dash, type Lamp, type OffroadDash, type VehicleKind } from '../../src/vehicles/Vehicle';
import { drawing, drawings, type Drawing } from './pretendedPen';

const RADIANS = Math.PI / 180;
const FOUR: OffroadDash = {
  shape: 'open', drive: '2H', shifting: false, rearLocked: false, frontLocked: false, locking: false, descent: { on: false, holds: false, mph: 0 }, tires: { set: 'road', psi: 37, changing: false },
  swayBar: true, winch: { hooked: false, feet: 0, turns: null, load: 0 }, pitch: 0, roll: 0, marks: PHYSICS.open4x4.offroad.marks,
};
const dash = (offroad: Partial<OffroadDash> = {}, more: Partial<Dash> = {}): Dash => ({
  selector: 'D', gear: 1, rpm: 1500, redline: 6500, maxRpm: 7000, lamps: allDark(), fuel: 0.8, coolant: 192, odometer: 11204.02, offroad: { ...FOUR, ...offroad }, ...more,
});
const lit = (...names: Lamp[]): Dash['lamps'] => ({ ...allDark(), ...Object.fromEntries(names.map((name) => [name, true])) });

/** What is on it after a second. */
function shown(now: Dash, mph = 3): Drawing & { says(text: string): string | undefined } {
  const display = new TrailDisplay();
  for (let k = 0; k < 60; k++) display.update(1 / 60, mph, now);
  display.arrows.update(now);
  const picture = drawing(display, 100);
  return { ...picture, says: (text) => picture.words.find((word) => word.text === text)?.colour };
}
/** The colour of the field that a word stands in. */
const behind = ({ words, fields }: Drawing, text: string): string | undefined => {
  const { x, y } = words.find((word) => word.text === text)!;
  return fields.find((f) => f.x < x && x < f.x + f.width && f.y < y && y < f.y + f.height)?.colour;
};
afterEach(() => vi.unstubAllGlobals());

describe("the driver's display of a 4x4", () => {
  it('is on the dashboard of a 4x4, and not on that of a car', () => {
    const shows = (kind: VehicleKind) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.066).rotateY(Math.PI), new THREE.MeshStandardMaterial({ name: 'display' }));
      const cockpit = Cockpit.find(new THREE.Group().add(mesh), GAUGES.suv, kind) as unknown as { display: { picture: unknown }; says: string[] };
      return [cockpit.display.picture instanceof TrailDisplay, cockpit.says];
    };
    expect(shows('4x4')).toEqual([true, ['display']]);
    expect(shows('car')).toEqual([false, ['display']]);
  });

  it('says what turns and what is locked, and that the gears are still on their way', () => {
    const now = shown(dash({ drive: '4L', rearLocked: true }));
    expect(['2H', '4H', '4L', 'REAR', 'FRONT'].map((word) => behind(now, word))).toEqual([INK.block, INK.block, INK.text, INK.text, INK.block]);
    const soon = shown(dash({ drive: '4H', shifting: true, rearLocked: true, frontLocked: true, locking: true }));
    expect(['2H', '4H', '4L', 'REAR', 'FRONT'].map((word) => behind(soon, word))).toEqual([INK.block, INK.yellow, INK.block, INK.yellow, INK.yellow]);
  });

  it('has no front locker where there is none', () => {
    const { words } = shown(dash({ shape: 'suv', frontLocked: null }));
    expect(words.map(({ text }) => text)).toContain('REAR');
    expect(words.map(({ text }) => text)).not.toContain('FRONT');
  });

  it('shows how it stands in degrees, turned as the vehicle is, and warns at its marks', () => {
    const { pitch: [close, tips], roll } = FOUR.marks;
    const now = shown(dash({ pitch: 20 * RADIANS, roll: -12 * RADIANS }));
    expect([now.says('20°'), now.says('12°')]).toEqual([INK.text, INK.text]);
    expect(now.turns[0], 'the nose on the right goes up').toBeCloseTo(-20 * RADIANS, 6);
    expect(now.turns[1], 'seen from behind it leans to the left').toBeCloseTo(-12 * RADIANS, 6);
    const colours = ([p, r]: [number, number]) => shown(dash({ pitch: p, roll: r })).words.filter(({ text }) => text.endsWith('°')).map(({ colour }) => colour);
    expect(colours([-close - 0.02, 0])).toEqual([INK.yellow, INK.text]);
    expect(colours([0, roll[1] + 0.02])).toEqual([INK.text, INK.red]);
    expect(colours([tips + 0.02, -roll[0] - 0.02])).toEqual([INK.red, INK.yellow]);
  });

  it('lies on its side and on its roof as the vehicle does, in red, and from there both pictures have their wheels up', () => {
    const turned = (degrees: number) => { const now = shown(dash({ roll: degrees * RADIANS })); return [now.says(`${Math.abs(degrees)}°`), Math.round(now.turns[1]! / RADIANS), now.flips]; };
    expect([90, -90, 120, -150, 180, -180].map(turned)).toEqual([[INK.red, 90, 0], [INK.red, -90, 0], [INK.red, 120, 1], [INK.red, -150, 1], [INK.red, 180, 1], [INK.red, 180, 1]]);
    expect(drawings(new TrailDisplay(), 10, (t) => [0, dash({ roll: (180 - 0.3 * Math.abs(Math.sin(5 * t))) * (Math.sin(5 * t) < 0 ? -1 : 1) * RADIANS })]), 'on its roof it does not flicker').toBe(1);
    expect(drawings(new TrailDisplay(), 10, (t) => [0, dash({ roll: (92 + 0.3 * Math.sin(5 * t)) * RADIANS })]), 'nor on its side').toBe(1);
  });

  it('shows the air in the tires, in yellow while it changes', () => {
    expect(shown(dash()).says('37')).toBe(INK.text);
    expect(shown(dash({ tires: { set: 'sand', psi: 21.6, changing: true } })).says('22')).toBe(INK.yellow);
  });

  it('shows the speed that hill descent control keeps, in green while it holds the vehicle', () => {
    const count = (now: Drawing) => now.symbols.length;
    const [off, on] = [shown(dash()), shown(dash({ descent: { on: true, holds: false, mph: 2.6 } }), 0)];
    expect(count(on)).toBe(count(off) + 1);
    const number = (now: Drawing) => now.words.find(({ text, x }) => text === '3' && x > 80)?.colour;
    expect([number(off), number(on), number(shown(dash({ descent: { on: true, holds: true, mph: 2.6 } }), 0))]).toEqual([undefined, INK.text, INK.green]);
  });

  it('gives the last row to the winch while its hook is on something', () => {
    const now = shown(dash({ winch: { hooked: true, feet: 61.8, turns: 'in', load: 0.4 }, descent: { on: true, holds: true, mph: 3 } }));
    expect([now.says('WINCH'), now.says('62 ft')]).toEqual([INK.yellow, INK.yellow]);
    expect(now.says('37')).toBeUndefined();
    expect(shown(dash({ winch: { hooked: true, feet: 20, turns: null, load: 0 } })).says('20 ft')).toBe(INK.text);
  });

  it('has gear, speed, lamps and warnings as the other displays', () => {
    const now = shown(dash({}, { selector: 'M', gear: 2, lamps: lit('abs') }), 17);
    expect(now.says('M2')).toBe(INK.ground);
    expect(now.words.filter(({ text, y }) => /^\d$/.test(text) && y < 18).map(({ text }) => text).reverse().join('')).toBe('17');
    expect(shown(dash({}, { lamps: lit('parkingBrake') }), 8).words.map(({ text }) => text)).toContain('PARKING BRAKE');
    const display = new TrailDisplay();
    for (const [fast, colour] of [[false, INK.text], [true, INK.yellow]] as const) {
      display.tooFast = fast;
      display.update(1 / 60, 52, dash());
      expect(drawing(display, 100).words.find(({ text, y }) => text === '5' && y < 18)?.colour).toBe(colour);
    }
  });

  it('keeps every word within its field and on the display, and no two words on top of each other, whatever is switched', () => {
    const cases: [Partial<OffroadDash>, Partial<Dash>, number][] = [
      [{ pitch: -44 * RADIANS, roll: 38 * RADIANS, tires: { set: 'road', psi: 37, changing: false }, descent: { on: true, holds: true, mph: 8 } }, { selector: 'M', gear: 8 }, 101],
      [{ shape: 'suv', frontLocked: null, drive: '4L', rearLocked: true, winch: { hooked: true, feet: 90, turns: 'out', load: 0 } }, { lamps: lit('leftArrow', 'rightArrow', 'lowBeams', 'abs', 'stability', 'stabilityOff') }, 0],
    ];
    for (const [offroad, more, mph] of cases) {
      const words = shown(dash(offroad, more), mph).words.filter(({ y }) => y < 50); // the lowest line is that of the other displays
      const boxes = words.map(({ text, x, y, long, most, align }) => {
        const wide = Math.min(long, most);
        const from = align === 'right' ? x - wide : align === 'center' ? x - wide / 2 : x;
        return { text, from, to: from + wide, y };
      });
      const arrow = 100 - 7.5 - 6; // the left edge of the right one, which is 12 mm wide
      expect(boxes.find(({ text }) => text === 'mph')!.to, 'room for the arrow beside the unit').toBeLessThan(arrow - 1);
      for (const { text, from, to } of boxes) {
        expect(from, text).toBeGreaterThanOrEqual(0);
        expect(to, text).toBeLessThanOrEqual(100);
      }
      for (const [k, a] of boxes.entries()) {
        for (const b of boxes.slice(k + 1)) {
          if (Math.abs(a.y - b.y) > 4) continue;
          expect(Math.min(a.to, b.to) - Math.max(a.from, b.from), `${a.text} and ${b.text}`).toBeLessThan(0.5);
        }
      }
    }
  });

  it('is drawn anew only when something in it changes, and no more than five times a second while the vehicle rocks', () => {
    expect(drawings(new TrailDisplay(), 10, () => [0, dash()])).toBe(1);
    expect(drawings(new TrailDisplay(), 10, (t) => [3.2, dash({ pitch: 0.2 * RADIANS * Math.sin(20 * t) })]), 'less than a degree').toBe(1 + 0);
    const switched = [{}, { drive: '4L' }, { shifting: true }, { rearLocked: true }, { frontLocked: true }, { locking: true }, { tires: { set: 'trail', psi: 22, changing: false } },
      { tires: { set: 'trail', psi: 37, changing: true } }, { descent: { on: true, holds: false, mph: 2 } }, { descent: { on: true, holds: true, mph: 2 } }, { winch: { hooked: true, feet: 9, turns: null, load: 0 } },
      { winch: { hooked: true, feet: 9, turns: 'in', load: 0 } }] as Partial<OffroadDash>[];
    const looks = switched.map((offroad) => {
      const display = new TrailDisplay();
      display.update(1, 0, dash(offroad));
      return display.looks();
    });
    expect(new Set(looks).size, 'each of them can be seen').toBe(switched.length);
    const rocks = drawings(new TrailDisplay(), 10, (t) => [3, dash({ pitch: 12 * RADIANS * Math.sin(5 * t), roll: 9 * RADIANS * Math.sin(7 * t) })]);
    expect(rocks).toBeGreaterThan(20);
    expect(rocks).toBeLessThanOrEqual(51);
  });
});
