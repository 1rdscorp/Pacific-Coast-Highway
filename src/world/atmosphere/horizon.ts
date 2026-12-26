/**
 * Colour of the haze all round the compass: that of the sky just above the horizon. So far hills fade into the sky behind them, at noon as well as at dusk and in the light of the moon.
 * This repeats for one low circle of the sky what the shaders of SkyMap do for all of it.
 */
import * as THREE from 'three';
import type { BodySky } from './BodySky';
import { HAZE_DIRECTIONS, setHaze } from './haze';
import type { SkyLights } from './SkyMap';
import { AIRGLOW, TOWNS } from './skyMap.glsl';
import { HORIZON_ROW, hazePhase, SKY_BLOCKS, SkyTable, type HazeAmount, type Rgb } from './skyModel';

const ELEVATION = SkyTable.elevation(HORIZON_ROW);
const [LOW, FLAT] = [Math.sin(ELEVATION), Math.cos(ELEVATION)];
/** The light of the night sky and over the towns is so many times brighter there than high up, as in the shader. */
const lowDown = ({ high, low, falls }: { high: number; low: number; falls: number }): number => high + low * Math.exp(-falls * LOW);
const [AIRGLOW_LOW, TOWNS_LOW] = [lowDown(AIRGLOW), lowDown(TOWNS)];

export function colourHaze(amount: Readonly<HazeAmount>, sun: BodySky, moon: BodySky, lights: SkyLights): void {
  const { sunAt, moonAt, sunPower, moonPower, byMoon, airglow, town, covered, mist, glow: most } = lights;
  const open = 1 - covered;
  const both = [{ sky: sun, at: sunAt, power: sunPower }, { sky: moon, at: moonAt, power: moonPower }];
  const main = both[Number(byMoon)]!;
  const bodies = sunAt.y > 0 ? [main] : both; // by day the moon gives a millionth of the light
  const phaseAt = (azimuth: number, at: THREE.Vector3) => hazePhase(LOW * at.y + FLAT * (Math.cos(azimuth) * at.x + Math.sin(azimuth) * at.z));
  const from = bodies.map(({ at }) => Math.atan2(at.z, at.x));
  /** The whole light in a direction, as it is before the eye has got used to the glow of dusk. */
  const all = (azimuth: number, out: Rgb): Rgb => {
    const aside = around(azimuth - town.w) / TOWNS.wide;
    const sum = into.setRGB(town.x, town.y, town.z).multiplyScalar(TOWNS_LOW * Math.exp(-aside * aside)).add(more.copy(airglow).multiplyScalar(AIRGLOW_LOW));
    bodies.forEach(({ sky, at, power }, b) => {
      const away = Math.abs(around(azimuth - from[b]!));
      sky.read(SKY_BLOCKS.haze, HORIZON_ROW, away, byHaze);
      more.setRGB(...byHaze).multiplyScalar(phaseAt(azimuth, at));
      sky.read(SKY_BLOCKS.air, HORIZON_ROW, away, byAir);
      sum.add(more.add(air.setRGB(...byAir)).multiply(power));
    });
    sum.multiplyScalar(open).add(more.copy(mist).multiplyScalar(1 - open));
    [out[0], out[1], out[2]] = [sum.r, sum.g, sum.b];
    return out;
  };
  const softened = (c: Rgb) => 1 / (1 + (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / most);

  // the glow around the light is taken out of the circle: it is too narrow for that, and shaders add it by themselves
  const towards = from[Number(byMoon)]!;
  const front = softened(all(towards, light)) * open;
  main.sky.read(SKY_BLOCKS.haze, HORIZON_ROW, 0, byHaze);
  const glow = into.setRGB(...byHaze).multiply(main.power).multiplyScalar(front).toArray() as Rgb;
  for (let i = 0; i < HAZE_DIRECTIONS; i++) {
    const azimuth = (i * 2 * Math.PI) / HAZE_DIRECTIONS;
    const much = softened(all(azimuth, light));
    const phase = phaseAt(azimuth, main.at);
    for (let k = 0; k < 3; k++) ring[i * 3 + k] = light[k]! * much - glow[k]! * phase;
  }
  setHaze(amount, main.at, ring, glow);
}

/** Between half a turn to the left and half a turn to the right. */
const around = (angle: number): number => THREE.MathUtils.euclideanModulo(angle + Math.PI, 2 * Math.PI) - Math.PI;

const ring = new Float32Array(HAZE_DIRECTIONS * 3);
const light: Rgb = [0, 0, 0];
const byAir: Rgb = [0, 0, 0];
const byHaze: Rgb = [0, 0, 0];
const into = new THREE.Color();
const more = new THREE.Color();
const air = new THREE.Color();
