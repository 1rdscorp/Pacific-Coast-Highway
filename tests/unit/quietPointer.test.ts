import { expect, it } from 'vitest';
import { QuietPointer } from '../../src/ui/QuietPointer';

it('the mouse pointer goes away while one drives without the mouse, and is back when it moves and in every menu', () => {
  const names = new Set<string>();
  const root = { classList: { toggle: (name: string, on: boolean) => { if (on) names.add(name); else names.delete(name); } } } as unknown as HTMLElement;
  const from = new EventTarget();
  const moved = (movementX: number) => from.dispatchEvent(Object.assign(new Event('pointermove'), { movementX, movementY: 0 }));
  const pointer = new QuietPointer(root, from);
  const wait = (seconds: number, driving = true) => { for (let t = 0; t < seconds; t += 1 / 60) pointer.update(1 / 60, driving); };
  const gone = () => names.has('no-pointer');
  wait(1.5);
  expect(gone()).toBe(false);
  wait(1);
  expect(gone()).toBe(true);
  moved(0); // only the picture has moved under it
  expect(gone()).toBe(true);
  moved(3);
  expect(gone()).toBe(false);
  wait(2.5);
  expect(gone()).toBe(true);
  wait(0.02, false);
  expect(gone()).toBe(false);
  wait(10, false);
  expect(gone()).toBe(false);
  wait(2.5);
  from.dispatchEvent(new Event('pointerdown'));
  expect(gone()).toBe(false);
});
