/**
 * Wind comes in gusts, and so does the rain that it carries. Both go by the time alone, so that everything that asks finds the same gust: drops, spray,
 * whatever bends in the wind. A few slow waves that never meet twice in the same way look like chance.
 */

/** [seconds from one crest to the next, how strong, where it begins]. */
type Waves = readonly (readonly [seconds: number, strength: number, begins: number])[];
const GUSTS: Waves = [[23, 0.3, 0.2], [9.7, 0.24, 0.55], [4.3, 0.14, 0.9], [2.1, 0.08, 0.35]];
const SHOWERS: Waves = [[41, 0.2, 0.7], [17, 0.12, 0.1], [7.3, 0.06, 0.4]];

const sum = (waves: Waves, seconds: number): number =>
  waves.reduce((all, [long, strength, begins]) => all + strength * Math.sin(2 * Math.PI * (seconds / long + begins)), 0);

/** How strong the wind is at this moment compared with the average, 0.25 to 1.75. */
export const gust = (seconds: number): number => 1 + sum(GUSTS, seconds);
/** How hard it rains compared with the average, 0.6 to 1.4. */
export const shower = (seconds: number): number => 1 + sum(SHOWERS, seconds);
