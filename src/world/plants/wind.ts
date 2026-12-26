/**
 * Wind in the plants. Gusts are patches of strong wind that travel over the land with it, so one sees them run over the grass. Bushes shiver, and trees sway slowly.
 * The pattern of the gusts repeats every 1,024 m, like everything that has to survive a jump of the origin.
 */
import type { Conditions } from '../../conditions/Conditions';
import { clamp } from '../../core/math';
import { SHARED_GLSL, sharedNumbers } from '../../render/sharedNumbers';

/** Every movement repeats after this many seconds. */
const PERIOD = 20 * Math.PI;
const REPEAT = 1024;
/** Wind of so many metres per second bends plants as far as the number `sway` of their species says. */
const USUAL = 6;

/**
 * In the block that all shaders share (render/sharedNumbers.ts): which way the wind blows, times how strong it is, to the east and to the south; how far the gusts have travelled, metres; and seconds
 * for all that swings.
 */
const { windNow } = sharedNumbers;

/** Once per frame, with the seconds that have gone by since the last one. */
export function blow({ now, raining }: Conditions, dt: number): void {
  const [east, south] = now.wind;
  const speed = Math.hypot(east, south);
  const strength = (clamp((speed / USUAL) ** 1.3, 0.08, 2) * (1 + 0.6 * raining)) / Math.max(speed, 0.1);
  // a gust travels a little faster than the wind near the ground
  const along = (was: number, by: number) => (was + by * 1.4 * dt + REPEAT) % REPEAT;
  windNow.set([east * strength, south * strength, along(windNow[2]!, east), along(windNow[3]!, south), (windNow[4]! + dt) % PERIOD]);
}

const waves = (n: number, m: number): string => `vec2(${((2 * Math.PI * n) / REPEAT).toFixed(7)}, ${((2 * Math.PI * m) / REPEAT).toFixed(7)})`;

/**
 * `windAt`: how far a part of a plant is blown aside, compared with its height. `foot` is where it stands, `high` how far up the plant the part is (0 to 1), `own` a number
 * of the plant and `twig` one of the twig.
 */
export const WIND_GLSL = /* glsl */ `
${SHARED_GLSL}
vec3 windAt(vec2 foot, float high, float own, float twig) {
  vec4 wind = windNow[0];
  float time = windNow[1].x;
  vec2 p = foot - wind.zw;
  float gust = 0.5 + 0.28 * sin(dot(p, ${waves(9, 15)})) + 0.22 * sin(dot(p, ${waves(26, -14)}) + 1.4 * sin(dot(p, ${waves(6, 31)})));
  float swing = 0.3 * sin(time * 1.7 + own * 6.2831853) + 0.2 * sin(time * 2.9 + own * 25.0);
  vec2 push = wind.xy * (0.25 + 1.1 * gust * gust + 0.6 * swing * (0.4 + gust));
  vec3 blown = vec3(push.x, 0.0, push.y) * high * high;
  #if defined( PLANT_TWIGS ) && !defined( PLANT_SHADOW )
    // twigs shiver, each in its own time
    blown += (0.3 + gust) * length(wind.xy) * 0.22 * high * sin(time * vec3(7.1, 9.3, 8.3) + 6.2831853 * vec3(twig, twig * 3.0, own + twig * 2.0));
  #endif
  return blown;
}`;
