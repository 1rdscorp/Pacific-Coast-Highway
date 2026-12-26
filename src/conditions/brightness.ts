/** How bright it is outside, in lux on level ground, and how far one sees. Lamps, the eye that gets used to the dark, and auto-drive go by it. */
import { clamp, lerp, smoothstep } from '../core/math';
import type { Weather } from '../config/conditions';

type Curve = readonly (readonly [x: number, y: number])[];
/** Under a clear sky, by the height of the sun: degrees, lux (US Naval Observatory, Circular 171). In between the logarithm runs straight. */
const CLEAR: Curve = [
  [-18, 7e-6], [-15, 1.7e-4], [-12, 4.4e-3], [-10, 0.039], [-9, 0.12], [-8, 0.35], [-7, 1], [-6, 3], [-5, 8.7], [-4, 24], [-3, 66], [-2, 169], [-0.83, 662], [0, 984], [2, 1950], [5, 4250],
  [10, 11_200], [20, 31_000], [38, 67_000], [60, 103_000], [76, 119_000], [90, 124_000],
];
/** A full moon 60 degrees high, and stars alone. */
const MOON = 0.32;
export const STARS = 8e-4;
/** No screen can show how dark a night is. So the picture has this many times more moonlight than there is, and more light of the stars, of the night sky itself and of the Milky Way. */
export const SHOWN = { moon: 3, stars: 10, milkyWay: 18 };
/**
 * How far eyes get used to the dark. By this many doublings a scene looks darker than it would to a camera that makes every scene equally bright: none at the light of a
 * clear afternoon, 1.75 at sunset, or it would not look like evening, and 3.5 at night, or that would look like day.
 */
const DARKER: Curve = [[0.2, 3.5], [3, 3.15], [66, 2.6], [984, 1.75], [1950, 1.4], [4250, 0.95], [11_000, 0.42], [30_000, 0.12], [67_000, 0]];
/**
 * The same where clouds or fog hide the glow: a dull evening is not as dark as the land before a bright sunset, and in a night without moonlight eyes make the most of what is left.
 * There it can go down by one doubling for every doubling of the light and no faster, or what is darker would look brighter.
 */
const DULL: Curve = [[0.1, 1.8], [0.2, 2.8], [3, 2.8], [66, 2.2], [984, 1.4], [4250, 0.75], [11_000, 0.35], [30_000, 0.1], [67_000, 0]];
/** Light of a clear afternoon, with the sun 38 degrees high, lux. Eyes that are used to it are the measure for all others. */
const AFTERNOON = 67_000;
/** The driver's own headlights are light that eyes are used to at night, lux. It always counts, so that nothing jumps when they are switched on. */
const OWN_LAMPS = 0.1;
/** Contrast falls to a twentieth over so many times the distance in which light falls to 37%: that is how far one sees, by the definition of the weather services. */
const SEEN = 3;
/** Light that rain takes away, per meter, for so many mm per hour (Atlas 1953). */
export const rainLoss = (rain: number): number => 2.5e-4 * rain ** 0.63;

/** Reads a curve that runs straight between its points. */
function read(curve: Curve, x: number): number {
  const k = curve.findIndex(([at]) => at >= x);
  if (k <= 0) return curve[k < 0 ? curve.length - 1 : 0]![1];
  const [[x0, y0], [x1, y1]] = [curve[k - 1]!, curve[k]!];
  return lerp(y0, y1, (x - x0) / (x1 - x0));
}
const LOG_CLEAR: Curve = CLEAR.map(([h, lux]) => [h, Math.log(lux)]);
const [LOG_DARKER, LOG_DULL] = [DARKER, DULL].map((curve): Curve => curve.map(([lux, stops]) => [Math.log(lux), stops])) as [Curve, Curve];

/**
 * Share of the light of a clear sky that arrives under a layer of cloud or fog of this depth, and `up` is the sine of the height of sun or moon. Droplets throw the light
 * forwards and swallow nearly nothing, so most of it gets through a thin layer. The formula was fitted to following single rays of light through such layers.
 */
export function under(depth: number, up: number): number {
  const u = Math.max(up, 0.05);
  return (2 + 3 * u + (2 - 3 * u) * Math.exp(-depth / u)) / (4 + 0.45 * depth);
}

/** Light from all over the sky goes through such a layer like that of a sun at this height, as a sine. */
const ALL_OVER = 0.67;

/** Single clouds take no light away from the land as a whole. From a third of the sky on they begin to close, and then they are a deck without gaps: how much of one, 0 to 1. */
export const deck = (clouds: number): number => smoothstep(0.35, 0.85, clouds);

/** Light on level ground, in the units of what goes in. */
export interface UnderLayers { /** Under the deck of clouds */ deckLight: number; /** above the fog */ aboveFog: number; /** and down here. */ all: number }

/**
 * What a deck of clouds and a bank of fog leave of the light of a clear sky: of what comes `straight` from a sun or a moon at this height (`up` is its sine), and from all over the
 * `sky`. Under a deck all light comes from all over the sky.
 */
export function throughLayers(straight: number, sky: number, up: number, { clouds, cloudDepth }: Weather, fogDepth: number): UnderLayers {
  const covered = deck(clouds);
  const deckLight = covered * (straight * under(cloudDepth, up) + sky * under(cloudDepth, ALL_OVER));
  const beam = straight * (1 - covered);
  const around = sky * (1 - covered) + deckLight;
  return { deckLight, aboveFog: beam + around, all: beam * under(fogDepth, up) + around * under(fogDepth, ALL_OVER) };
}

/** Share of the light on level ground that comes straight from the sun or the moon, under a clear sky: 83% at a height of 38 degrees, 56% at 10, hardly any at 2. */
export const beamShare = (up: number): number => (up > 0 ? 0.88 / (1 + (0.124 / up) ** 1.72) : 0);

/** From the sun and the sky it lights, under a clear sky. Heights are radians. */
export const daylight = (sunHeight: number): number => Math.exp(read(LOG_CLEAR, (sunHeight * 180) / Math.PI));

/** From moon and stars under a clear sky. `strength` is that of the moon compared with a full one: see moonStrength in sunPath.ts. */
export const moonlight = (moonHeight: number, strength: number): number => STARS + MOON * strength * clamp(Math.sin(moonHeight) / 0.866, 0, 1.15) ** 1.25;

/**
 * How many times more sensitive eyes are than in the light of a clear afternoon, once they have got used to so many lux. `hidden` is the share of the sky that they do not see, and
 * `thrownBack` the light of one's own headlights that comes back from fog, lux.
 */
export function sensitivity(lux: number, hidden = 0, thrownBack = 0): number {
  const light = lux + OWN_LAMPS + thrownBack;
  const at = Math.log(light);
  return (AFTERNOON / light) * 2 ** -lerp(read(LOG_DARKER, at), read(LOG_DULL, at), hidden);
}

/** Light that haze and rain take away at this height above the sea, per meter. */
export const airLoss = ({ haze, hazeHeight, rain }: Weather, height: number): number => haze * Math.exp(-height / hazeHeight) + rainLoss(rain);

/** Meters, in air that takes away so much light per meter. */
export const visibility = (loss: number): number => SEEN / Math.max(loss, 1e-6);
