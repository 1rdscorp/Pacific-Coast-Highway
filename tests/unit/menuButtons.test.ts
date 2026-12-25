/** What the buttons of steering wheels and gamepads do in the menus. */
import { describe, expect, it } from 'vitest';
import { WHEELS } from '../../src/config/wheels';
import type { Device, Devices } from '../../src/input/Devices';
import { commandOf, partFor, wheel, type Command } from '../../src/ui/menuButtons';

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

  it('are the usual ones on gamepads, and on wheels that have the buttons of a gamepad', () => {
    const plugged = (mapping: string) => ({ partName: () => null, gamepad: () => ({ mapping }) }) as unknown as Devices;
    const device = (kind: Device['kind'], board: string) => ({ kind, board }) as Device;
    const [pad, odd] = [device('pad', 'pad'), device('wheel', 'like a gamepad')];
    expect(['b0', 'b1', 'b13', 'a1-', 'a3+', 'b9', 'h9r'].map((part) => commandOf(plugged('standard'), pad, part))).toEqual(['press', 'back', 'down', 'up', null, null, 'right']);
    expect([partFor(plugged('standard'), odd, 'back'), partFor(plugged('standard'), odd, 'up')]).toEqual(['b1', 'b12']);
    expect([partFor(plugged(''), device('wheel', 'unheard of'), 'press'), partFor(plugged(''), device('wheel', 'unheard of'), 'up')]).toEqual(['b0', null]);
  });
});
