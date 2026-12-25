/** What is on the screen in which view: the instruments and the mirrors, by themselves and with the keys for them. */
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CameraMode } from '../../src/cameras/CameraRig';
import { DisplaySwitch } from '../../src/game/DisplaySwitch';
import { MirrorSwitch } from '../../src/game/MirrorSwitch';
import type { Vehicle } from '../../src/vehicles/Vehicle';

const OUTSIDE: CameraMode[] = ['hood', 'chase', 'orbit', 'fly'];

describe('the instruments on the screen', () => {
  const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.035, 1000);
  /** A vehicle whose needle of the speedometer is so long, metres, 0.8 m ahead of the driver. With 0 it has no gauges. */
  const vehicle = (needle: number): Vehicle => ({
    object: { position: new THREE.Vector3(300, 20, -80), quaternion: new THREE.Quaternion() }, views: { driver: new THREE.Vector3(0.4, 1.2, 0) },
    cockpit: needle ? { pixels: (eyes: THREE.PerspectiveCamera, height: number) => (
      (needle / eyes.position.distanceTo(new THREE.Vector3(300.4, 21.2, -79.2))) * eyes.projectionMatrix.elements[5]! * 0.5 * height) } : null,
  }) as unknown as Vehicle;

  it('go away in the seat when the dashboard can be read, and are there in every other view', () => {
    const s = new DisplaySwitch();
    expect(s.update(vehicle(0.072), 'seat', camera, 720)).toBe(false);
    for (const view of OUTSIDE) expect(s.update(vehicle(0.072), view, camera, 720), view).toBe(true);
    expect(s.update(vehicle(0), 'seat', camera, 1440), 'a model without gauges').toBe(true);
    expect(s.update(vehicle(0.072), 'seat', camera, 420), 'a small window').toBe(true);
    expect(s.update(vehicle(0.072), 'seat', camera, 1080)).toBe(false);
  });

  it('do not come and go while the driver looks round, or with every pixel of the window', () => {
    const s = new DisplaySwitch();
    const elsewhere = camera.clone();
    elsewhere.position.set(301.6, 21, -90); // out of the window, looking back
    expect(s.update(vehicle(0.072), 'seat', elsewhere, 720)).toBe(false);
    let height = 720;
    while (!s.update(vehicle(0.072), 'seat', camera, height)) height--; // until they come back
    expect(height).toBeGreaterThan(450);
    expect(height).toBeLessThan(620);
    expect(s.update(vehicle(0.072), 'seat', camera, height + 15), 'and not at once again').toBe(true);
    expect(s.update(vehicle(0.072), 'seat', camera, height + 90)).toBe(false);
  });

  it('come and go with their key, which leaves them to the game again when it would do the same', () => {
    const s = new DisplaySwitch();
    const now = (view: CameraMode) => s.update(vehicle(0.072), view, camera, 720);
    now('seat');
    expect(s.press(), 'on in the seat').toBe(true);
    expect([now('seat'), now('chase')]).toEqual([true, true]);
    now('seat');
    expect(s.press(), 'off again').toBe(false);
    expect([now('seat'), now('chase')], 'as if nothing had been pressed').toEqual([false, true]);
    expect(s.press(), 'off behind the vehicle').toBe(false);
    expect([now('chase'), now('hood'), now('seat')]).toEqual([false, false, false]);
    now('chase');
    expect(s.press()).toBe(true);
    expect([now('chase'), now('seat')]).toEqual([true, false]);
  });
});

describe("the truck's mirrors on the screen", () => {
  const truck = (selector: string) => ({ views: { mirrors: {}, panels: true }, dash: { selector, truck: { trailer: 'on' } }, bodies: [] }) as unknown as Vehicle;

  it('come by themselves in the seat while backing up, as behind the truck, but never while the driver leans out of the window', () => {
    const s = new MirrorSwitch();
    for (const view of ['seat', 'orbit'] as const) {
      expect(s.update(20, truck('D'), view), view).toBe(false);
      expect(s.update(1 / 60, truck('R'), view), view).toBe(true);
      expect(s.update(1 / 60, truck('R'), view, true), 'leaning out').toBe(false);
      expect(s.update(1 / 60, truck('R'), view)).toBe(true);
    }
    s.update(20, truck('D'), 'seat');
    expect(s.press()).toBe(true);
    expect(s.update(1 / 60, truck('D'), 'seat')).toBe(true);
    expect(s.update(1 / 60, truck('D'), 'seat', true)).toBe(false);
  });
});

describe('the dial for the movement of the head', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

  it('starts at 0 where the system asks for less motion, until the player turns it', async () => {
    const asks = { matches: true };
    vi.stubGlobal('matchMedia', (query: string) => (/reduced-motion: reduce/.test(query) ? asks : { matches: false }));
    vi.resetModules();
    const { Controls } = await import('../../src/input/Controls');
    let kept: string | null = null;
    const place = { getItem: () => kept, setItem: (_: string, v: string) => { kept = v; }, removeItem: () => { kept = null; } };
    const c = new Controls(place);
    expect(c.dial('headMovement')).toBe(0);
    expect(c.dial('seatView')).toBe(55);
    c.turn('headMovement', 0.5); // what everybody else starts with
    expect(c.dial('headMovement')).toBe(0.5);
    expect(new Controls(place).dial('headMovement')).toBe(0.5);
    c.resetDials(['headMovement']);
    expect(c.dial('headMovement')).toBe(0);
    asks.matches = false;
    expect(c.dial('headMovement')).toBe(0.5);
  });
});
