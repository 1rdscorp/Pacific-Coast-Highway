/** Whether something on the road can come or go without the player seeing it happen: the same rule for drivers, who come along and leave again, and for wrecks. */
import { TRAFFIC } from '../config/traffic';
import type { Ground, Place } from '../map/Ground';
import type { Surroundings } from './Surroundings';

const { reach } = TRAFFIC;
/** A hill hides it only if it would hide the highest vehicle that there is, metres above the road. */
export const TALL = 4.2;

/**
 * Nobody who looks from the camera sees what happens at this place on the road. In which direction the camera points does not count: mirrors show what is behind it, and it turns quickly. In the dark lamps are
 * seen from much further away than what carries them. Without the ground nothing is hidden.
 */
export function unseen({ x, y, z }: Place, { eye, dark }: Pick<Surroundings, 'eye' | 'dark'>, ground: Pick<Ground, 'sees'> | null): boolean {
  const away = Math.hypot(x - eye.x, y - eye.y, z - eye.z);
  if (away > (dark ? reach.atNight : reach.open)) return true;
  over.x = x;
  over.y = y + TALL;
  over.z = z;
  return away > reach.never && !!ground && !ground.sees(eye, over);
}

const over: Place = { x: 0, y: 0, z: 0 };
