/**
 * The numbers in the settings that fit the car which came with the game. Whoever brings a car of their own has to change them. Tests that are only right for a car
 * of that size take these instead of those in the settings, or they would fail without anything being broken:
 *
 *   vi.mock('../../src/config/physics', async (original) => (await import('./deliveredCar')).withDeliveredCar(original));
 */
import type { PHYSICS } from '../../src/config/physics';

export const DELIVERED = {
  size: { width: 1.85, height: 1.45, length: 4.9 }, wheelbase: 2.83, track: { front: 1.59, rear: 1.6 }, bodyAhead: -0.085, groundClearance: 0.2,
  wheels: { radius: 0.334 }, views: { driver: [0.37, 1.18, -0.02] },
};

export async function withDeliveredCar(original: () => Promise<unknown>): Promise<object> {
  const settings = await original() as { PHYSICS: typeof PHYSICS };
  const { sedan } = settings.PHYSICS;
  const { wheels, views, ...rest } = DELIVERED;
  Object.assign(sedan, rest, { wheels: { ...sedan.wheels, ...wheels }, views: { ...sedan.views, ...views } });
  return settings;
}
