/**
 * What clouds and fog make of the light. A layer of droplets swallows next to nothing: it throws light about, most of it forwards. So the share that gets through straight comes from
 * the sun, and the rest of what gets through arrives from all over the sky (`under` in conditions/brightness.ts tells how much that is).
 *
 * Plain numbers, without three.js. All light is that on level ground, or on a surface facing the sun where it says so.
 */
import { deck, throughLayers } from '../../conditions/brightness';
import type { Weather } from '../../config/conditions';
import { smoothstep } from '../../core/math';
import type { Rgb } from './skyModel';

/** Droplets mix the light of sun and sky, and what has come through them is a little cooler. */
const COOLER: Rgb = [0.95, 1, 1.08];
/**
 * Direct light on a surface that faces the sun counts as none while it is a smaller share of all light than this, and it fades in up to the second number. Without it there are no
 * shadows to paint. On level ground the last light of the sun is nothing, but cliffs that look at it glow red.
 */
const FAINT = [0.01, 0.06] as const;
/** From inside, fog is about half as bright straight ahead as on average, and brighter the higher one looks: this much, and this much more for the sine of the height. */
export const INSIDE = { ahead: 0.5, up: 0.75 };
/** Brightness of thin mist straight ahead against that of a white sheet of paper: by the light that comes from all over the sky, and by a sun that shines on it from anywhere. */
const WHITE = { mist: 0.46, sunny: 0.33 };

export const luminance = (c: Readonly<ArrayLike<number>>): number => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
const times = (c: Rgb, much: number): Rgb => [c[0] * much, c[1] * much, c[2] * much];

export interface BelowLayers {
  /** Straight from the sun or the moon, on a surface facing it, and from the whole sky. */
  sunlight: Rgb;
  skylight: Rgb;
  /** The same as they shine on the fog, or on whoever is above it. */
  above: { sunlight: Rgb; skylight: Rgb };
  /** Share of the sky with a closed deck of clouds, and the brightness of that straight overhead (light divided by pi, like all brightness here). */
  covered: number;
  deck: Rgb;
  /** How thick the fog above the eyes is, as an optical depth, and its brightness on average over the sky. */
  fogDepth: number;
  fog: Rgb;
  /** Brightness of the mist under a deck of clouds straight ahead: things far away fade into that. */
  mist: Rgb;
}

/**
 * `direct` is the light of the sun or the moon under a clear sky, on a surface facing it, `up` the sine of its height, and `sky` the light of the clear sky. `fogDepth` tells how
 * thick the fog above the eyes is, as an optical depth: see FogBank.ts.
 */
export function belowLayers(direct: Rgb, up: number, sky: Rgb, weather: Weather, fogDepth: number): BelowLayers {
  const covered = deck(weather.clouds);
  const [fromSun, fromSky] = [luminance(direct) * up, luminance(sky)];
  const { deckLight, aboveFog, all } = throughLayers(fromSun, fromSky, up, weather, fogDepth);
  const mixture = COOLER.map((cool, k) => cool * (direct[k]! * up + sky[k]!)) as Rgb;
  const mixed = (much: number) => times(mixture, much / Math.max(luminance(mixture), 1e-12));

  const slanting = fogDepth / Math.max(up, 0.02); // the way of the beam through the fog above the eyes
  const straight = (1 - covered) * Math.exp(-slanting);
  const skyLeft = Math.exp(-1.5 * fogDepth); // of the sky above, seen through the fog, on average
  const fogLight = Math.max(0, all - fromSun * straight - (fromSky * (1 - covered) + deckLight) * skyLeft);
  const inside = fogLight / Math.PI / Math.max(1e-6, 1 - skyLeft);
  const beam = luminance(direct) * (1 - covered);
  const scattered = mixed(deckLight * skyLeft + fogLight);
  /** So much of the direct light where all light together is that much. */
  const shining = (left: number, light: number) => times(direct, left * smoothstep(...FAINT, (luminance(direct) * left) / Math.max(light, 1e-12)));
  return {
    sunlight: shining(straight, all),
    above: { sunlight: shining(1 - covered, aboveFog), skylight: mixed(deckLight).map((v, k) => sky[k]! * (1 - covered) + v) as Rgb },
    skylight: scattered.map((v, k) => sky[k]! * (1 - covered) * skyLeft + v) as Rgb,
    covered,
    deck: mixed(((9 / 7) * deckLight) / Math.max(covered, 1e-6) / Math.PI), // the standard overcast sky (CIE)
    fogDepth,
    fog: mixed(inside),
    mist: mixed((WHITE.mist * (aboveFog - beam * up) + WHITE.sunny * beam) / Math.PI),
  };
}
