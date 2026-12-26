/** What the browser keeps for the next visit, and what happens where it may not keep anything. */
import { afterEach, expect, it, vi } from 'vitest';
import { recall, remember } from '../../src/core/remember';

afterEach(() => vi.unstubAllGlobals());

it('gives back what was chosen, each choice in a place of its own', () => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { setItem: (name: string, value: string) => kept.set(name, value), getItem: (name: string) => kept.get(name) ?? null });
  expect(recall('weather')).toBeNull();
  remember('weather', 'fog');
  remember('time', '22.750');
  expect([recall('weather'), recall('time'), recall('pace')]).toEqual(['fog', '22.750', null]);
  expect([...kept.keys()], 'index.html reads the time from this place as well').toEqual(['pch.weather', 'pch.time']);
});

it('does without where the browser keeps nothing: in a private window or a sandboxed frame', () => {
  const refuse = () => { throw new DOMException('The operation is insecure', 'SecurityError'); };
  vi.stubGlobal('localStorage', { setItem: refuse, getItem: refuse });
  expect(() => remember('time', '5')).not.toThrow();
  expect(recall('time')).toBeNull();
});
