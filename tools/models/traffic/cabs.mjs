// What one sees through the windows of a truck: seats, dashboard, the lining, and somebody at the wheel. Made whole, like inside.mjs for cars. The walls look
// inwards.
import { box } from '../lib.mjs';
import { seat, steering, wheelAt } from './inside.mjs';
import { face } from './boxes.mjs';
import { COLOR, inColor } from './finish.mjs';
import { onWheel, person, WEARS } from './people.mjs';

/**
 * `x` half the width inside, `z` [back, front], `y` [floor, foot of the windows, roof]; `seats` [[x, y, z], ...] with the driver's first; `dash` { deep, high }: how
 * far the dashboard reaches back from
 * the front, and the height of its upper side. `window` leaves the back open from that height upwards. `far` makes it plainer.
 */
export function cabInside({ x, z: [back, front], y: [floor, belt, roof], seats, dash: { deep, high }, far = false }) {
  const walls = [
    face('ahead', back, [-x, x], [floor, roof]), face('up', floor, [-x, x], [back, front]), face('down', roof, [-x, x], [back, front - (roof - belt) * 0.45]),
    ...[1, -1].map((s) => face('side', 0, [back, front], [floor, belt]).rotateY(s > 0 ? Math.PI : 0).translate(s * x, 0, s > 0 ? back + front : 0)),
  ];
  return [
    inColor(COLOR.lining, ...walls),
    inColor(COLOR.dash, box(2 * x, high - floor - 0.1, deep, 0, (high + floor + 0.1) / 2, front - deep / 2), ...(far ? [] : [wheelAt(steering(seats[0], 0.21))])),
    ...seats.map((at) => seat(at, { far, back: 0.68 })),
  ];
}

/** Who drives, sitting on the first of the seats. */
export const trucker = (at, far, wears = WEARS.worker) => person({ seat: at, reach: onWheel(...steering(at, 0.21)), lean: 0.14, far, ...wears });
