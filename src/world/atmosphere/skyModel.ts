/**
 * The colours of sky, sun and haze, worked out from how air and sea spray scatter sunlight.
 *
 * Sunlight enters the air from space. Clean air scatters blue light far more than red, which makes the
 * sky blue and the low sun orange. Haze (salt and dust near the ground) scatters all colours alike, mostly
 * forwards, which whitens the horizon and puts a glow round the sun. Following a line of sight and adding
 * up the light scattered into it gives the colour of the sky in that direction.
 *
 * Plain numbers only, no three.js, so it can be tested on its own. Method after S. Hillaire,
 * "A Scalable and Production Ready Sky and Atmosphere Rendering Technique" (2020).
 */
export type Rgb = [number, number, number];

/** Metres. Light amounts are per metre at sea level, for red, green and blue. */
const EARTH_RADIUS = 6_360_000;
const TOP_OF_AIR = 60_000;
export const AIR_SCATTER: Rgb = [5.802e-6, 13.558e-6, 33.1e-6];
const AIR_HEIGHT = 8000; // the air is 2.7 times thinner every 8 km up
const OZONE_ABSORB: Rgb = [0.65e-6, 1.881e-6, 0.085e-6];
const OZONE_THICKNESS = 15_000;
const OZONE_ALTITUDE = 25_000;
/** Share of the light met by haze that is scattered on; the rest is absorbed. */
const HAZE_ALBEDO = 0.94;
/** Average colour of sea and hills, which light the air from below. */
const GROUND_ALBEDO = 0.12;
/** The sky is worked out for an eye this high; it hardly changes over the heights of this road. */
const EYE_HEIGHT = 100;

export const SKY_COLUMNS = 32; // direction round the compass, from towards the sun to away from it
export const SKY_ROWS = 48; // height above the horizon, finest close to it
const STEPS = 28; // samples along each line of sight

export interface HazeAmount {
  /** Light removed per metre at sea level. 5e-5 is a clear coastal day (about 60 km visibility), 0.01 is fog. */
  density: number;
  /** Height in metres over which it thins out 2.7 times. */
  height: number;
}

/** Colour of the haze towards a direction: base + side * (1 + c^2) + glow * hazePhase(c), c = cosine of the angle to the sun. */
export interface HazeLight { base: Rgb; side: Rgb; glow: Rgb }

/** Haze throws light mostly forwards: a broad glow plus a narrow, bright one close to the sun. */
export const HAZE_LOBES = { broad: 0.7, narrow: 0.95, narrowShare: 0.13 };
export const airPhase = (c: number): number => 0.0596831 * (1 + c * c);
const lobe = (c: number, g: number): number => (0.0795775 * (1 - g * g)) / Math.pow(1 + g * g - 2 * g * c, 1.5);
/** Share of light sent towards each direction; c is the cosine of the angle to the sun. */
export const hazePhase = (c: number): number => lobe(c, HAZE_LOBES.broad) * (1 - HAZE_LOBES.narrowShare) + lobe(c, HAZE_LOBES.narrow) * HAZE_LOBES.narrowShare;

/** Air between a point and space, as metres of sea-level air (Schueler's approximation of the Chapman function). */
function column(altitude: number, up: number, height: number): number {
  const unit = height * Math.LN2;
  const x = EARTH_RADIUS / unit;
  const h = altitude / unit;
  const c = Math.sqrt(x + h);
  if (up >= 0) return ((height * c) / (c * up + 1)) * Math.pow(2, -h);
  const x0 = Math.sqrt(Math.max(0, 1 - up * up)) * (x + h);
  return height * Math.max(0, 2 * Math.sqrt(x0) * Math.pow(2, Math.min(60, x - x0)) - (c / (1 - c * up)) * Math.pow(2, -h));
}

function ozoneColumn(altitude: number, up: number): number {
  const sine = ((EARTH_RADIUS + altitude) / (EARTH_RADIUS + OZONE_ALTITUDE)) * Math.sqrt(Math.max(0, 1 - up * up));
  const above = Math.min(1, Math.max(0, (40_000 - altitude) / 30_000));
  return (OZONE_THICKNESS * above) / Math.sqrt(Math.max(0.01, 1 - Math.min(1, sine) ** 2));
}

/** Share of sunlight that gets through the air to `altitude`; `up` is the height of the sun as a sine. */
export function sunThroughAir(altitude: number, up: number, haze: HazeAmount, out: Rgb = [0, 0, 0]): Rgb {
  const air = column(altitude, up, AIR_HEIGHT);
  const dust = column(altitude, up, haze.height) * haze.density;
  const ozone = ozoneColumn(altitude, up);
  for (let k = 0; k < 3; k++) out[k] = Math.exp(-(AIR_SCATTER[k]! * air + dust + OZONE_ABSORB[k]! * ozone));
  return out;
}

/** Light that has bounced more than once inside the air. It has no direction left, only a height and a sun angle. */
class ScatteredLight {
  private static readonly HEIGHTS = 7;
  private static readonly SUNS = 12;
  private readonly table = new Float32Array(ScatteredLight.HEIGHTS * ScatteredLight.SUNS * 3);

  constructor(haze: HazeAmount) {
    const { HEIGHTS, SUNS } = ScatteredLight;
    const directions = 32;
    const steps = 14;
    const sun: Rgb = [0, 0, 0];
    for (let j = 0; j < HEIGHTS; j++) {
      const altitude = 32_000 * (j / (HEIGHTS - 1)) ** 2 + 10;
      const r0 = EARTH_RADIUS + altitude;
      for (let i = 0; i < SUNS; i++) {
        const sunUp = -0.25 + (1.25 * i) / (SUNS - 1);
        const light: Rgb = [0, 0, 0];
        const passed: Rgb = [0, 0, 0];
        for (let d = 0; d < directions; d++) {
          // evenly spread directions (Fibonacci sphere)
          const up = 1 - (2 * d + 1) / directions;
          const flat = Math.sqrt(1 - up * up);
          const toSun = up * sunUp + flat * Math.cos(d * 2.39996) * Math.sqrt(1 - sunUp * sunUp);
          const down = r0 * r0 * up * up - (r0 * r0 - EARTH_RADIUS ** 2);
          const hitsGround = up < 0 && down > 0;
          const reach = hitsGround ? -r0 * up - Math.sqrt(down) : -r0 * up + Math.sqrt(r0 * r0 * up * up + (EARTH_RADIUS + TOP_OF_AIR) ** 2 - r0 * r0);
          const seen: Rgb = [1, 1, 1];
          for (let s = 0; s < steps; s++) {
            const u = (s + 0.5) / steps;
            const t = reach * u * u;
            const dt = (reach * 2 * u) / steps;
            const r = Math.sqrt(r0 * r0 + t * t + 2 * r0 * t * up);
            const h = Math.max(0, r - EARTH_RADIUS);
            sunThroughAir(h, (r0 * sunUp + t * toSun) / r, haze, sun);
            const air = Math.exp(-h / AIR_HEIGHT);
            const dust = haze.density * Math.exp(-h / haze.height);
            for (let k = 0; k < 3; k++) {
              const scatter = AIR_SCATTER[k]! * air + dust * HAZE_ALBEDO;
              const loss = AIR_SCATTER[k]! * air + dust;
              const through = Math.exp(-loss * dt);
              const share = loss > 1e-12 ? (seen[k]! * scatter * (1 - through)) / loss : 0;
              light[k]! += share * sun[k]! * 0.0795775;
              passed[k]! += share;
              seen[k]! *= through;
            }
          }
          if (hitsGround && sunUp > 0) {
            sunThroughAir(0, sunUp, haze, sun);
            for (let k = 0; k < 3; k++) light[k]! += (seen[k]! * sun[k]! * sunUp * GROUND_ALBEDO) / Math.PI;
          }
        }
        // each further bounce passes on the same share again: 1 + f + f^2 + ... = 1 / (1 - f)
        for (let k = 0; k < 3; k++) this.table[(j * SUNS + i) * 3 + k] = light[k]! / directions / (1 - Math.min(0.95, passed[k]! / directions));
      }
    }
  }

  at(altitude: number, sunUp: number, k: number): number {
    const { HEIGHTS, SUNS } = ScatteredLight;
    const y = Math.min(HEIGHTS - 1.001, Math.sqrt(Math.max(0, altitude) / 32_000) * (HEIGHTS - 1));
    const x = Math.min(SUNS - 1.001, Math.max(0, ((sunUp + 0.25) / 1.25) * (SUNS - 1)));
    const j = Math.floor(y);
    const i = Math.floor(x);
    const at = (a: number, b: number) => this.table[(a * SUNS + b) * 3 + k]!;
    const low = at(j, i) + (at(j, i + 1) - at(j, i)) * (x - i);
    const high = at(j + 1, i) + (at(j + 1, i + 1) - at(j + 1, i)) * (x - i);
    return low + (high - low) * (y - j);
  }
}

/**
 * The whole sky for one position of the sun, as a table. `strength` is the sunlight above the air.
 * Rows 0..SKY_ROWS-1 hold light scattered by the air. The next SKY_ROWS rows hold light scattered by haze,
 * still to be multiplied by hazePhase, so the glow round the sun stays sharp however small the table is.
 */
export class SkyTable {
  readonly data = new Float32Array(SKY_COLUMNS * SKY_ROWS * 2 * 4);
  /** Direct sunlight arriving at the road, on a surface facing the sun. */
  readonly sun: Rgb = [0, 0, 0];
  /** Light from the whole sky on flat ground. */
  readonly sky: Rgb = [0, 0, 0];
  readonly hazeLight: HazeLight = { base: [0, 0, 0], side: [0, 0, 0], glow: [0, 0, 0] };
  private bounced: ScatteredLight | null = null;
  private bouncedFor = '';

  /** `sunUp` is the sine of the sun's height. */
  build(sunUp: number, haze: HazeAmount, strength: Rgb): void {
    const key = `${haze.density} ${haze.height}`;
    if (key !== this.bouncedFor || !this.bounced) {
      this.bounced = new ScatteredLight(haze);
      this.bouncedFor = key;
    }
    sunThroughAir(EYE_HEIGHT, sunUp, haze, this.sun);
    for (let k = 0; k < 3; k++) {
      this.sun[k]! *= strength[k]!;
      this.sky[k] = 0;
    }
    for (let row = 0; row < SKY_ROWS; row++) {
      for (let col = 0; col < SKY_COLUMNS; col++) this.fill(row, col, sunUp, haze, strength, this.bounced);
    }
    this.fitHaze(sunUp);
  }

  /** Height above the horizon, in radians, at the middle of a row. */
  static elevation(row: number): number {
    return ((row / (SKY_ROWS - 1)) ** 2 * Math.PI) / 2;
  }

  private fill(row: number, col: number, sunUp: number, haze: HazeAmount, strength: Rgb, bounced: ScatteredLight): void {
    const elevation = SkyTable.elevation(row);
    const up = Math.sin(elevation);
    const azimuth = (col / (SKY_COLUMNS - 1)) * Math.PI;
    const toSun = up * sunUp + Math.cos(elevation) * Math.cos(azimuth) * Math.sqrt(Math.max(0, 1 - sunUp * sunUp));
    const r0 = EARTH_RADIUS + EYE_HEIGHT;
    const reach = -r0 * up + Math.sqrt(r0 * r0 * up * up + (EARTH_RADIUS + TOP_OF_AIR) ** 2 - r0 * r0);
    const phase = airPhase(toSun);
    const seen: Rgb = [1, 1, 1]; // share of light still getting through to the eye
    const byAir: Rgb = [0, 0, 0];
    const byHaze: Rgb = [0, 0, 0];
    for (let s = 0; s < STEPS; s++) {
      const u = (s + 0.5) / STEPS; // short steps close to the eye, long ones far away
      const t = reach * u * u;
      const dt = (reach * 2 * u) / STEPS;
      const r = Math.sqrt(r0 * r0 + t * t + 2 * r0 * t * up);
      const h = Math.max(0, r - EARTH_RADIUS);
      const localSun = (r0 * sunUp + t * toSun) / r;
      const sun = sunThroughAir(h, localSun, haze, scratch);
      const air = Math.exp(-h / AIR_HEIGHT);
      const dust = haze.density * Math.exp(-h / haze.height);
      const ozone = Math.max(0, 1 - Math.abs(h - OZONE_ALTITUDE) / OZONE_THICKNESS);
      for (let k = 0; k < 3; k++) {
        const airScatters = AIR_SCATTER[k]! * air;
        const hazeScatters = dust * HAZE_ALBEDO;
        const loss = airScatters + dust + OZONE_ABSORB[k]! * ozone;
        const through = Math.exp(-loss * dt);
        const share = seen[k]! * (loss > 1e-12 ? (1 - through) / loss : dt);
        byAir[k]! += share * (airScatters * sun[k]! * phase + (airScatters + hazeScatters) * bounced.at(h, localSun, k));
        byHaze[k]! += share * hazeScatters * sun[k]!;
        seen[k]! *= through;
      }
    }
    const o = (row * SKY_COLUMNS + col) * 4;
    const p = o + SKY_ROWS * SKY_COLUMNS * 4;
    const d = this.data;
    for (let k = 0; k < 3; k++) {
      d[o + k] = byAir[k]! * strength[k]!;
      d[p + k] = byHaze[k]! * strength[k]!;
    }
    d[o + 3] = d[p + 3] = 1;
    // add this patch of sky to the light on flat ground
    const step = Math.PI / (SKY_ROWS - 1);
    const area = Math.cos(elevation) * (row / (SKY_ROWS - 1)) * step * ((2 * Math.PI) / (SKY_COLUMNS - 1)) * (col === 0 || col === SKY_COLUMNS - 1 ? 0.5 : 1);
    for (let k = 0; k < 3; k++) this.sky[k]! += (d[o + k]! + d[p + k]! * hazePhase(toSun)) * up * area;
  }

  /** Finds the haze colours that match the sky just above the horizon, so far hills fade into the sky behind them. */
  private fitHaze(sunUp: number): void {
    const flat = Math.sqrt(Math.max(0, 1 - sunUp * sunUp));
    const row = 3;
    for (let k = 0; k < 3; k++) {
      const value = (col: number) => {
        const o = (row * SKY_COLUMNS + col) * 4 + k;
        return { air: this.data[o]!, haze: this.data[o + SKY_ROWS * SKY_COLUMNS * 4]!, c: flat * Math.cos((col / (SKY_COLUMNS - 1)) * Math.PI) };
      };
      const front = value(0);
      const middle = value(Math.round((SKY_COLUMNS - 1) / 2));
      const back = value(SKY_COLUMNS - 1);
      const ends = (front.air + back.air) / 2;
      const spread = front.c ** 2 - middle.c ** 2;
      const side = spread > 0.02 ? Math.max(0, (ends - middle.air) / spread) : 0;
      this.hazeLight.side[k] = side;
      this.hazeLight.base[k] = Math.max(0, ends - side * (1 + front.c ** 2));
      // the glow matters most where it is strongest, towards the sun
      const [a, b, c] = [hazePhase(front.c), hazePhase(middle.c), hazePhase(back.c)];
      this.hazeLight.glow[k] = (a * front.haze + b * middle.haze + c * back.haze) / (a + b + c);
    }
  }

  /** Colour of the sky in a direction, the sun's own disc left out. For tests and for setting lights. */
  radiance(elevation: number, azimuthFromSun: number, sunUp: number): Rgb {
    const row = Math.min(SKY_ROWS - 1, Math.round(Math.sqrt(Math.max(0, elevation) / (Math.PI / 2)) * (SKY_ROWS - 1)));
    const col = Math.round((Math.abs(azimuthFromSun) / Math.PI) * (SKY_COLUMNS - 1));
    const c = Math.sin(elevation) * sunUp + Math.cos(elevation) * Math.cos(azimuthFromSun) * Math.sqrt(1 - sunUp * sunUp);
    const o = (row * SKY_COLUMNS + col) * 4;
    const p = o + SKY_ROWS * SKY_COLUMNS * 4;
    return [0, 1, 2].map((k) => this.data[o + k]! + this.data[p + k]! * hazePhase(c)) as Rgb;
  }
}

const scratch: Rgb = [0, 0, 0];
