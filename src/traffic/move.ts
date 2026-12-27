/** Moves a vehicle by one tick: the foot on the pedals, the hands on the wheel, and how its body leans on the springs. */
import { PHYSICS } from '../config/physics';
import { TRAFFIC } from '../config/traffic';
import { clamp } from '../core/math';
import type { Driver } from './Driver';
import { MIDDLE } from './Lane';
import { rollBack } from './tasks/backUp';

const { jerk, sway } = TRAFFIC;
const { world: { gravity: G }, traffic: { leaning: SPRINGS } } = PHYSICS;
/** From here on somebody brakes in earnest, or in a fright, m/s^2. Whoever has braked harder than `LETS` is back on the throttle sooner, by so many m/s^3. */
const FIRM = -2;
const FRIGHT = -3.5;
const LETS = { from: -1, sooner: 3 };
/** Below this speed, m/s, the hand is calmer the slower one goes: nobody moves sideways while standing. */
const CALM = 6;
/** And no faster sideways than this share of the speed, or somebody who comes to a stop would slide the last bit. */
const SLANTS = 0.15;
/** The hand of somebody who gets out of the way of one who comes towards him in his lane, radians per second, instead of the calm one in the settings. */
const DODGES = 2.4;
/** Riders lean a little further than the formula says, because the tyres are wide and they sit still on top. So quickly they lean over: swings per second, critically damped. */
const LEANS = { more: 1.1, swings: 0.9 };
/** So a motorcycle leans on its kickstand while nobody is on it, radians: to the left. Its model is made for that (tools/models/traffic/kinds/motorcycle.mjs). */
export const PARKED = -0.17;
/** The wheels are turned so quickly: half-life in seconds. */
const TURNS = 0.06;
/** And no further than this, radians. */
const LOCK = 0.65;
const DEGREES = Math.PI / 180;

export function move(c: Driver, dt: number): void {
  if (c.task === 'back') {
    rollBack(c, dt);
    return;
  }
  const down = c.want < FRIGHT ? jerk.fright : c.want < FIRM ? jerk.firm : jerk.down;
  const up = jerk.up + (c.accel < LETS.from ? LETS.sooner : 0);
  c.accel += Math.max(-down * dt, Math.min(up * dt, c.want - c.accel));
  let speed = c.speed + c.accel * dt;
  if (speed <= 0) {
    speed = 0;
    if (c.accel < 0) c.accel = 0;
  }
  const metres = ((c.speed + speed) / 2) * dt;
  c.speed = speed;
  if (metres > 0) {
    c.x += c.track ? metres : metres / (1 - c.lane.bend(c.x) * c.y); // the lane on the inside of a bend is shorter than the centreline
    steer(c, metres, dt);
  } else c.drift = 0;
}

/** Sideways: along the way that is planned, or with a calm hand to where the driver likes to be. */
function steer(c: Driver, metres: number, dt: number): void {
  const { track } = c;
  c.curve = c.lane.bend(c.x);
  if (track) { // on the way into a side road, or out of one
    const axle = c.x - c.nose;
    c.lag = track.lag(axle);
    if (!track.has(axle)) c.strays = track.leaves ? c.y - track.side(axle) : 0;
    else {
      c.y = track.side(axle) + c.strays * track.rest(axle);
      c.curve = track.bend(axle);
      c.drift = 0;
      if (c.task !== 'comeOut' || c.claims !== MIDDLE) c.claims = c.y;
      c.tail += ((c.y - c.tail) / c.trails) * metres;
      return;
    }
  }
  if (c.shifting) {
    const u = Math.min(1, (c.x - c.shiftStart) / c.shiftLength);
    const y = c.shiftFrom + (c.shiftTo - c.shiftFrom) * u * u * u * (u * (6 * u - 15) + 10);
    c.drift = (y - c.y) / dt;
    c.y = y;
    if (u >= 1) c.shifting = false;
  } else if (c.task === 'drive' || (c.task === 'pullOver' && c.claims < c.standsBeside) || c.task === 'turnOff') {
    const quick = (c.meets ? DODGES : sway.hand) * Math.min(1, c.speed / CALM);
    const most = SLANTS * c.speed;
    c.drift = clamp(c.drift + (quick * quick * (c.place - c.y) - 2 * quick * c.drift) * dt, -most, most);
    c.y += c.drift * dt;
    c.claims = c.y;
  }
  c.tail += ((c.y - c.tail) / c.trails) * metres;
}

/** How the body stands on its springs, how the front wheels are turned, and how far all of them have rolled. Only for those who can be seen. */
export function lean(c: Driver, dt: number): void {
  const { rig, kind, speed, manner } = c;
  rig.roll();
  c.spin = (c.spin + (speed * dt) / c.radius) % WHOLE_TURNS;
  c.steer += (clamp(rig.steer, -LOCK, LOCK) - c.steer) * (1 - 0.5 ** (dt / TURNS));
  const sideways = speed * speed * c.curve + (dt > 0 ? (c.drift - c.drifted) / dt : 0);
  c.drifted = c.drift;
  const rides = kind.drives === 'motorcycle';
  const roll = rides ? (c.occupied ? Math.atan((LEANS.more * sideways) / G) : PARKED) : (-manner.leans * DEGREES * sideways) / G;
  const pitch = (-manner.dips * DEGREES * c.accel) / G;
  const pace = 2 * Math.PI * (rides ? LEANS.swings : c.mass > SPRINGS.from ? SPRINGS.heavy : SPRINGS.light);
  const damping = 2 * pace * (rides ? 1 : SPRINGS.damping);
  c.rolling += (pace * pace * (roll - c.roll) - damping * c.rolling) * dt;
  c.roll += c.rolling * dt;
  const nods = 2 * Math.PI * (c.mass > SPRINGS.from ? SPRINGS.heavy : SPRINGS.light);
  c.pitching += (nods * nods * (pitch - c.pitch) - 2 * SPRINGS.damping * nods * c.pitching) * dt;
  c.pitch += c.pitching * dt;
}

/** The angle of the wheels begins again after so many turns, or it would get too large for the graphics card to know it well. */
const WHOLE_TURNS = 2 * Math.PI * 1000;
