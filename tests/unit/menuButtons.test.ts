/** What the buttons of steering wheels and gamepads do in the menus. */
import { describe, expect, it } from 'vitest';
import { WHEELS } from '../../src/config/wheels';
import { Controls } from '../../src/input/Controls';
import { Devices, type Device } from '../../src/input/Devices';
import { commandOf, isPrinted, partFor, wheel, type Command } from '../../src/ui/menuButtons';
import { CHROME, CHROME_LINUX, FakePad, FakeWheel, type Pretended } from './pretendedPads';

/** Names of a wheel with a direction pad that is two axes, as Linux has it. */
const PAD = { 'a5-': 'Pad up', 'a4+': 'Pad right', 'a5+': 'Pad down', 'a4-': 'Pad left' };
const commands = (names: Record<string, string>) => wheel((part) => names[part] ?? null);

describe('buttons in the menus', () => {
  it('follow what is printed on the wheel', () => {
    const g29 = commands({ ...WHEELS['046d-c24f']!.names, ...PAD });
    expect(g29).toEqual({ b0: 'press', b1: 'clear', b2: 'back', b4: 'next', b5: 'previous', 'a5-': 'up', 'a4+': 'right', 'a5+': 'down', 'a4-': 'left' });
  });

  it('are the paddles if nothing else is known, and the first two buttons if nothing is', () => {
    expect(commands({ b12: 'Left paddle', b13: 'Right paddle' })).toEqual({ b12: 'back', b13: 'press' });
    expect(commands({})).toEqual({ b0: 'press', b1: 'back' });
  });

  it('are enough on every wheel of the table: to press, to go back, and never two things at once', () => {
    for (const [id, { names = {}, steers }] of Object.entries(WHEELS)) {
      if (!steers) continue;
      const all = Object.entries(commands({ ...names }));
      const does = (command: Command) => all.filter(([, c]) => c === command).length;
      expect([does('press'), does('back')], id).toEqual([1, 1]);
      expect(new Set(all.map(([part]) => part)).size, id).toBe(all.length);
    }
  });

  /** Something is plugged in: what each part of it does in the menus, and which part does something there. */
  function plugged(thing: Pretended, { browser = CHROME, wheel = false } = {}) {
    const devices = new Devices(new Controls(null), () => [thing.pad], browser);
    devices.poll();
    if (wheel) devices.declare(devices.list[0]!, 'wheel');
    devices.poll();
    const [device] = devices.list as [Devices['list'][number]];
    return { does: (...parts: string[]) => parts.map((part) => commandOf(devices, device, part)), has: (...all: Command[]) => all.map((command) => partFor(devices, device, command)) };
  }

  it('are the usual ones on gamepads, with the left stick', () => {
    expect(plugged(new FakePad()).does('b0', 'b1', 'b2', 'b4', 'b13', 'a1-', 'a0+', 'a3+', 'b9', 'h9r')).toEqual(['press', 'back', 'clear', 'previous', 'down', 'up', 'right', null, null, 'right']);
  });

  it('are the same on a wheel that looks like a gamepad, but turning it does nothing: it would run away with every slider', () => {
    for (const { does, has } of [plugged(new FakePad(0, { id: 'Thing (STANDARD GAMEPAD)' }), { wheel: true }), plugged(new FakePad(0, { id: 'Xbox 360 Controller (XInput STANDARD WHEEL)' }))]) {
      expect(does('b0', 'b1', 'b2', 'b4', 'b5', 'b12', 'b15')).toEqual(['press', 'back', 'clear', 'previous', 'next', 'up', 'right']);
      expect(does('a0-', 'a0+', 'a1-', 'a1+', 'b6', 'b7')).toEqual(Array(6).fill(null));
      expect(has('press', 'back', 'up')).toEqual(['b0', 'b1', 'b12']);
    }
  });

  it('nor does turning any other wheel, or pressing its pedals, though its direction pad may be an axis as well', () => {
    const { does } = plugged(new FakeWheel({ id: 'Logitech G29 (Vendor: 046d Product: c24f)', axes: 6, brake: [3, 1, -1] }), { browser: CHROME_LINUX });
    expect(does('a0-', 'a0+', 'A2-', 'A3-', 'a5-', 'a4+')).toEqual([null, null, null, null, 'up', 'right']);
    expect(plugged(new FakeWheel({ id: 'Unheard Of (Vendor: 1111 Product: 2222)' }), { wheel: true }).does('b0', 'b1', 'a0-', 'h9u')).toEqual(['press', 'back', null, 'up']);
  });

  it('are plain to see, or only touched by whoever sets up a wheel', () => {
    const seen = (mapping: string, names: Record<string, string>, kind: Device['kind'], board: string, ...parts: string[]) => {
      const devices = { partName: (_: string, part: string) => names[part] ?? null, gamepad: () => ({ mapping }) } as unknown as Devices;
      return parts.filter((part) => isPrinted(devices, { kind, board } as Device, part));
    };
    expect(seen('', { ...WHEELS['046d-c24f']!.names, ...PAD }, 'wheel', 'G29', 'b0', 'b1', 'b2', 'b4', 'b5', 'b8', 'a5-', 'a0+')).toEqual(['b0', 'b1', 'b2', 'a5-']);
    expect(seen('', { b12: 'Left paddle', b13: 'Right paddle' }, 'wheel', 'with paddles', 'b0', 'b1', 'b12', 'b13', 'h9u')).toEqual(['h9u']);
    expect(seen('', {}, 'wheel', 'unknown', 'b0', 'b1', 'h9d')).toEqual(['h9d']);
    expect(seen('standard', { b0: 'A', b1: 'B', b4: 'LB', b5: 'RB', b12: 'Pad up' }, 'wheel', 'a gamepad to browsers', 'b0', 'b1', 'b4', 'b5', 'b12', 'a0-')).toEqual(['b0', 'b1', 'b12']);
  });
});
