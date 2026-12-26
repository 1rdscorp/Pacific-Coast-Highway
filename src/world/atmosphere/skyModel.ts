/**
 * The colours of sky, sun and haze, worked out from how air and sea spray scatter sunlight.
 *
 * Sunlight enters the air from space. Clean air scatters blue light far more than red, which makes the
 * sky blue and the low sun orange. Haze (salt and dust near the ground) scatters all colours alike, mostly
 * forwards, which whitens the horizon and puts a glow round the sun. Following a line of sight and adding
 * up the light scattered into it gives the colour of the sky in that direction. After sunset the air high up is
 * still in the sun, above the shadow of the earth, which climbs in the east: that is all there is to dusk.
 *
 * Plain numbers only, no three.js, so it can be tested on its own. Method after S. Hillaire,
 * "A Scalable and Production Ready Sky and Atmosphere Rendering Technique" (2020). Good down to a sun 12 degrees below the
 * horizon, by comparison with a slow calculation that follows single rays of light and with measurements (US Naval Research
 * Laboratory, 1952).
 */
export type Rgb = [number, number, number];

/** Metres. Light amounts are per metre at sea level, for red, green and blue: the red of a screen is an orange of 610 nanometres. */
const EARTH_RADIUS = 6_360_000;
const TOP_OF_AIR = 100_000;
export const AIR_SCATTER: Rgb = [7.0e-6, 13.558e-6, 33.1e-6];
const AIR_HEIGHT = 8000; // the air is 2.7 times thinner every 8 km up
/** Ozone, high up, takes away yellow and orange. While the sun is low its light has a long way through it, and that is what makes dusk blue. */
const OZONE_ABSORB: Rgb = [2.8e-6, 1.881e-6, 0.085e-6];
const OZONE_THICKNESS = 15_000;
const OZONE_ALTITUDE = 25_000;
/** Share of the light met by haze that is scattered on; the rest is absorbed. */
const HAZE_ALBEDO = 0.94;
/** Average colour of sea and hills, which light the air from below. */
const GROUND_ALBEDO = 0.12;
/** The sky is worked out for an eye this high; it hardly changes over the heights of this road. */
const EYE_HEIGHT = 100;
/** The edge of the earth's shadow is soft over the width of the sun, as a sine. */
const HALF_SHADE = 0.0047;

export const SKY_COLUMNS = 32; // direction round the compass, from towards the sun to away from it
export const SKY_ROWS = 48; // height above the horizon, finest close to it
const STEPS = 32; // samples along each line of sight
/** The row that far hills fade into, just above the horizon. */
export const HORIZON_ROW = 3;
/** What a table holds, one block of rows after the other: light scattered by the air, by haze (see SkyTable), and sunlight on clouds seen in that direction, high and low ones. */
export const SKY_BLOCKS = { air: 0, haze: 1, highClouds: 2, lowClouds: 3 };
export const SKY_BLOCK_COUNT = 4;
/** Heights of these clouds, metres. */
export const CLOUD_HEIGHTS = { high: 8500, low: 1500 };

export interface HazeAmount {
  /** Light removed per metre at sea level. 5e-5 is a clear coastal day (about 60 km visibility), 0.01 is fog. */
  density: number;
  /** Height in metres over which it thins out 2.7 times. */
  height: number;
}

/** Haze throws light mostly forwards: a broad glow plus a narrow, bright one close to the sun. */
export const HAZE_LOBES = { broad: 0.7, narrow: 0.95, narrowShare: 0.13 };
export const airPhase = (c: number): number => 0.0596831 * (1 + c * c);
const lobe = (c: number, g: number): number => (0.0795775 * (1 - g * g)) / Math.pow(1 + g * g - 2 * g * c, 1.5);
/** Share of light sent towards each direction; c is the cosine of the angle to the sun. */
export const hazePhase = (c: number): number => lobe(c, HAZE_LOBES.broad) * (1 - HAZE_LOBES.narrowShare) + lobe(c, HAZE_LOBES.narrow) * HAZE_LOBES.narrowShare;

const ozoneAt = (altitude: number): number => Math.max(0, 1 - Math.abs(altitude - OZONE_ALTITUDE) / OZONE_THICKNESS);
/** Sine of the height at which the horizon lies for somebody so high up. */
const dipOf = (altitude: number): number => -Math.sqrt(Math.max(0, 1 - (EARTH_RADIUS / (EARTH_RADIUS + altitude)) ** 2));
/** Metres from a height to the end of the air, in a direction whose sine is `up`. */
const wayOut = (r0: number, up: number): number => -r0 * up + Math.sqrt(Math.max(0, r0 * r0 * up * up + (EARTH_RADIUS + TOP_OF_AIR) ** 2 - r0 * r0));
/** Share of the sun that stands above the edge of the earth, for somebody so high up. */
const risen = (altitude: number, up: number): number => Math.min(1, (up - dipOf(altitude)) / HALF_SHADE + 0.5);

/** What a sunbeam has come through on its way to a height: metres of air and of haze, both as thick as they are at sea level, and of ozone. */
interface Beam { air: number; ozone: number; haze: number }
/** It is followed in so many steps. */
const BEAM_STEPS = 60;
/** `up` is the height of the sun as a sine. Air and ozone are the same in every weather: whoever knows them already asks for the haze alone. */
function followBeam(beam: Beam, altitude: number, up: number, hazeHeight: number, hazeOnly = false): void {
  const r0 = EARTH_RADIUS + altitude;
  const step = wayOut(r0, up) / BEAM_STEPS;
  let [air, ozone, haze] = [0, 0, 0];
  for (let s = 0; s < BEAM_STEPS; s++) {
    const t = (s + 0.5) * step;
    const h = Math.max(0, Math.sqrt(r0 * r0 + t * t + 2 * r0 * t * up) - EARTH_RADIUS);
    haze += Math.exp(-h / hazeHeight);
    if (hazeOnly) continue;
    air += Math.exp(-h / AIR_HEIGHT);
    ozone += ozoneAt(h);
  }
  beam.haze = haze * step;
  if (!hazeOnly) [beam.air, beam.ozone] = [air * step, ozone * step];
}
/** Share of one of its colours, 0 to 2, that is left then. */
const leftOf = ({ air, ozone, haze }: Beam, density: number, k: number): number => Math.exp(-(AIR_SCATTER[k]! * air + OZONE_ABSORB[k]! * ozone + density * haze));

/** The table of sunlight that is left: heights above the sea, and heights of the sun from the edge of the earth to overhead, finest at the edge. */
const LEFT = { heights: 40, suns: 96 };
/**
 * The table of light that has bounced more than once. It holds the fourth roots: at dusk this light falls to a seventh from one entry to the next, and halfway between two roots
 * is nearly right, where halfway between the numbers themselves would be far too bright.
 */
const BOUNCED = { heights: 12, suns: 40, directions: 48, steps: 20, top: 60_000 };
/** Sines of the heights of the sun in that table: close together where day turns into night. */
const bouncedSun = (i: number): number => {
  const x = (i / (BOUNCED.suns - 1)) * 2 - 0.7;
  return x < 0 ? -0.35 * (x / 0.7) ** 2 : (x / 1.3) ** 2;
};
const bouncedPlace = (up: number): number => {
  const x = up < 0 ? -0.7 * Math.sqrt(Math.min(1, -up / 0.35)) : 1.3 * Math.sqrt(up);
  return Math.min(BOUNCED.suns - 1.001, Math.max(0, ((x + 0.7) / 2) * (BOUNCED.suns - 1)));
};

/** Metres of sea-level air and of ozone in the way of the sun, for every entry of the first table. They are the same in every weather. */
let clean: { air: Float32Array; ozone: Float32Array } | null = null;

/**
 * What the air does to sunlight when there is so much haze in it. Working that out takes a tenth of a second. It is done once for each amount of haze, all at
 * once or in small steps while the game goes on.
 */
export class Air {
  private readonly left = new Float32Array(LEFT.heights * LEFT.suns * 3);
  private readonly bounced = new Float32Array(BOUNCED.heights * BOUNCED.suns * 3);

  constructor(readonly haze: Readonly<HazeAmount>) {}

  /** Everything, in one go. */
  finish(): this {
    for (const _ of this.work());
    return this;
  }

  /** The same in more than 500 steps, none of which takes longer than a fraction of a millisecond. */
  *work(): Generator<void> {
    yield* this.fillLeft();
    for (let j = 0; j < BOUNCED.heights; j++) {
      for (let i = 0; i < BOUNCED.suns; i++) {
        this.fillBounced(j, i);
        yield;
      }
    }
  }

  private *fillLeft(): Generator<void> {
    const { heights, suns } = LEFT;
    const { density, height } = this.haze;
    const known = clean ?? { air: new Float32Array(heights * suns), ozone: new Float32Array(heights * suns) };
    for (let j = 0; j < heights; j++) {
      const altitude = TOP_OF_AIR * (j / (heights - 1)) ** 2;
      const dip = dipOf(altitude);
      for (let i = 0; i < suns; i++) {
        const at = j * suns + i;
        if (clean) [beam.air, beam.ozone] = [known.air[at]!, known.ozone[at]!];
        followBeam(beam, altitude, dip + (1 - dip) * (i / (suns - 1)) ** 3, height, !!clean);
        if (!clean) [known.air[at], known.ozone[at]] = [beam.air, beam.ozone];
        for (let k = 0; k < 3; k++) this.left[at * 3 + k] = leftOf(beam, density, k);
      }
      yield;
    }
    clean = known;
  }

  /** Share of sunlight that gets through the air to `altitude`; `up` is the height of the sun as a sine. Nothing where the earth is in the way. */
  sun(altitude: number, up: number, out: Rgb = [0, 0, 0]): Rgb {
    const dip = dipOf(altitude);
    const soft = risen(altitude, up);
    if (soft <= 0) {
      out[0] = out[1] = out[2] = 0;
      return out;
    }
    const { heights, suns } = LEFT;
    const y = Math.min(heights - 1.001, Math.sqrt(Math.max(0, altitude) / TOP_OF_AIR) * (heights - 1));
    const x = Math.min(suns - 1.001, Math.cbrt(Math.max(0, (up - dip) / (1 - dip))) * (suns - 1));
    return this.read(this.left, suns, y, x, soft, out);
  }

  /** Light that has bounced more than once and comes from everywhere: it has no direction left, only a height and a height of the sun. */
  around(altitude: number, up: number, out: Rgb): Rgb {
    const y = Math.min(BOUNCED.heights - 1.001, Math.sqrt(Math.max(0, altitude) / BOUNCED.top) * (BOUNCED.heights - 1));
    this.read(this.bounced, BOUNCED.suns, y, bouncedPlace(up), 1, out);
    for (let k = 0; k < 3; k++) {
      const square = out[k]! * out[k]!;
      out[k] = square * square;
    }
    return out;
  }

  private read(table: Float32Array, width: number, y: number, x: number, scale: number, out: Rgb): Rgb {
    const j = Math.floor(y);
    const i = Math.floor(x);
    const [fy, fx] = [y - j, x - i];
    const a = (j * width + i) * 3;
    const b = a + width * 3;
    const [w0, w1, w2, w3] = [(1 - fx) * (1 - fy) * scale, fx * (1 - fy) * scale, (1 - fx) * fy * scale, fx * fy * scale];
    for (let k = 0; k < 3; k++) out[k] = table[a + k]! * w0 + table[a + 3 + k]! * w1 + table[b + k]! * w2 + table[b + 3 + k]! * w3;
    return out;
  }

  private fillBounced(j: number, i: number): void {
    const { heights, suns, directions, steps, top } = BOUNCED;
    const { density, height } = this.haze;
    const altitude = top * (j / (heights - 1)) ** 2 + 10;
    const r0 = EARTH_RADIUS + altitude;
    const sunUp = bouncedSun(i);
    const sunFlat = Math.sqrt(1 - sunUp * sunUp);
    const light: Rgb = [0, 0, 0];
    const passed: Rgb = [0, 0, 0];
    for (let d = 0; d < directions; d++) {
      // evenly spread directions (Fibonacci sphere)
      const up = 1 - (2 * d + 1) / directions;
      const toSun = up * sunUp + Math.sqrt(1 - up * up) * Math.cos(d * 2.39996) * sunFlat;
      const down = r0 * r0 * up * up - (r0 * r0 - EARTH_RADIUS ** 2);
      const hitsGround = up < 0 && down > 0;
      const reach = hitsGround ? -r0 * up - Math.sqrt(down) : wayOut(r0, up);
      const seen: Rgb = [1, 1, 1];
      for (let s = 0; s < steps; s++) {
        const u = (s + 0.5) / steps;
        const t = reach * u * u;
        const dt = (reach * 2 * u) / steps;
        const r = Math.sqrt(r0 * r0 + t * t + 2 * r0 * t * up);
        const h = Math.max(0, r - EARTH_RADIUS);
        this.sun(h, (r0 * sunUp + t * toSun) / r, sunHere);
        const air = Math.exp(-h / AIR_HEIGHT);
        const dust = density * Math.exp(-h / height);
        const ozone = ozoneAt(h);
        for (let k = 0; k < 3; k++) {
          const scatter = AIR_SCATTER[k]! * air + dust * HAZE_ALBEDO;
          const loss = AIR_SCATTER[k]! * air + dust + OZONE_ABSORB[k]! * ozone;
          const through = Math.exp(-loss * dt);
          const share = loss > 1e-12 ? (seen[k]! * scatter * (1 - through)) / loss : 0;
          light[k]! += share * sunHere[k]! * 0.0795775;
          passed[k]! += share;
          seen[k]! *= through;
        }
      }
      const upThere = hitsGround ? (r0 * sunUp + reach * toSun) / EARTH_RADIUS : 0; // height of the sun where this line meets the ground
      if (upThere > 0) {
        this.sun(0, upThere, sunHere);
        for (let k = 0; k < 3; k++) light[k]! += (seen[k]! * sunHere[k]! * upThere * GROUND_ALBEDO) / Math.PI;
      }
    }
    // each further bounce passes on the same share again: 1 + f + f^2 + ... = 1 / (1 - f)
    for (let k = 0; k < 3; k++) this.bounced[(j * suns + i) * 3 + k] = (light[k]! / directions / (1 - Math.min(0.95, passed[k]! / directions))) ** 0.25;
  }
}

/**
 * The whole sky for one height of the sun (or of the moon, whose light is the same but weaker), as a table. All light in it is compared with that above the air, which is 1.
 * The first block of rows holds light scattered by the air. The next one holds light scattered by haze, still to be multiplied by hazePhase, so the glow round
 * the sun stays sharp however small the table is. The last two hold the sunlight that arrives at clouds which one sees in that direction: far to the west the sun sets later.
 */
export class SkyTable {
  readonly data = new Float32Array(SKY_COLUMNS * SKY_ROWS * SKY_BLOCK_COUNT * 4);
  /** Light from the whole sky on flat ground. */
  readonly sky: Rgb = [0, 0, 0];
  /** What it was made for. */
  sunUp = -1;
  air: Air | null = null;
  private readonly sum: Rgb = [0, 0, 0];

  /** `sunUp` is the sine of the sun's height. */
  build(sunUp: number, air: Air): void {
    for (const _ of this.work(sunUp, air));
  }

  /** The same row by row: 48 steps of a fifth of a millisecond. Until the last one is done the table is not good for anything. */
  *work(sunUp: number, air: Air): Generator<void> {
    this.sum.fill(0);
    this.sunUp = sunUp;
    this.air = air;
    for (let row = 0; row < SKY_ROWS; row++) {
      for (let col = 0; col < SKY_COLUMNS; col++) this.fill(row, col, sunUp, air);
      yield;
    }
    for (let k = 0; k < 3; k++) this.sky[k] = this.sum[k]!;
  }

  /** Height above the horizon, in radians, at the middle of a row. */
  static elevation(row: number): number {
    return ((row / (SKY_ROWS - 1)) ** 2 * Math.PI) / 2;
  }

  private fill(row: number, col: number, sunUp: number, air: Air): void {
    const { density, height } = air.haze;
    const elevation = SkyTable.elevation(row);
    const up = Math.sin(elevation);
    const azimuth = (col / (SKY_COLUMNS - 1)) * Math.PI;
    const toSun = up * sunUp + Math.cos(elevation) * Math.cos(azimuth) * Math.sqrt(Math.max(0, 1 - sunUp * sunUp));
    const r0 = EARTH_RADIUS + EYE_HEIGHT;
    const reach = wayOut(r0, up);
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
      air.sun(h, localSun, sunHere);
      air.around(h, localSun, lightHere);
      const thin = Math.exp(-h / AIR_HEIGHT);
      const dust = density * Math.exp(-h / height);
      const ozone = ozoneAt(h);
      for (let k = 0; k < 3; k++) {
        const airScatters = AIR_SCATTER[k]! * thin;
        const hazeScatters = dust * HAZE_ALBEDO;
        const loss = airScatters + dust + OZONE_ABSORB[k]! * ozone;
        const through = Math.exp(-loss * dt);
        const share = seen[k]! * (loss > 1e-12 ? (1 - through) / loss : dt);
        byAir[k]! += share * (airScatters * sunHere[k]! * phase + (airScatters + hazeScatters) * lightHere[k]!);
        byHaze[k]! += share * hazeScatters * sunHere[k]!;
        seen[k]! *= through;
      }
    }
    this.put(SKY_BLOCKS.air, row, col, byAir);
    this.put(SKY_BLOCKS.haze, row, col, byHaze);
    for (const [block, altitude] of [[SKY_BLOCKS.highClouds, CLOUD_HEIGHTS.high], [SKY_BLOCKS.lowClouds, CLOUD_HEIGHTS.low]] as const) {
      const t = -r0 * up + Math.sqrt(r0 * r0 * up * up + (EARTH_RADIUS + altitude) ** 2 - r0 * r0); // to where this line reaches that height
      this.put(block, row, col, air.sun(altitude, (r0 * sunUp + t * toSun) / (EARTH_RADIUS + altitude), sunHere));
    }
    // add this patch of sky to the light on flat ground
    const step = Math.PI / (SKY_ROWS - 1);
    const area = Math.cos(elevation) * (row / (SKY_ROWS - 1)) * step * ((2 * Math.PI) / (SKY_COLUMNS - 1)) * (col === 0 || col === SKY_COLUMNS - 1 ? 0.5 : 1);
    const glow = hazePhase(toSun);
    for (let k = 0; k < 3; k++) this.sum[k]! += (byAir[k]! + byHaze[k]! * glow) * up * area;
  }

  private put(block: number, row: number, col: number, light: Rgb): void {
    const o = ((block * SKY_ROWS + row) * SKY_COLUMNS + col) * 4;
    for (let k = 0; k < 3; k++) this.data[o + k] = light[k]!;
    this.data[o + 3] = 1;
  }

  /** One of its blocks in a direction, between the columns: `azimuth` counts from the sun, radians. */
  read(block: number, row: number, azimuth: number, out: Rgb): Rgb {
    const x = Math.min(SKY_COLUMNS - 1.001, (Math.abs(azimuth) / Math.PI) * (SKY_COLUMNS - 1));
    const i = Math.floor(x);
    const o = ((block * SKY_ROWS + row) * SKY_COLUMNS + i) * 4;
    for (let k = 0; k < 3; k++) out[k] = this.data[o + k]! + (this.data[o + 4 + k]! - this.data[o + k]!) * (x - i);
    return out;
  }

  /** Colour of the sky in a direction, the sun's own disc left out. */
  radiance(elevation: number, azimuthFromSun: number): Rgb {
    const row = Math.min(SKY_ROWS - 1, Math.round(Math.sqrt(Math.max(0, elevation) / (Math.PI / 2)) * (SKY_ROWS - 1)));
    const c = Math.sin(elevation) * this.sunUp + Math.cos(elevation) * Math.cos(azimuthFromSun) * Math.sqrt(1 - this.sunUp * this.sunUp);
    const air = this.read(SKY_BLOCKS.air, row, azimuthFromSun, [0, 0, 0]);
    const haze = this.read(SKY_BLOCKS.haze, row, azimuthFromSun, [0, 0, 0]);
    return air.map((v, k) => v + haze[k]! * hazePhase(c)) as Rgb;
  }
}

/**
 * Direct sunlight that arrives at the road, on a surface facing the sun, as a share of that above the air. `up` is the height of the sun as a sine. This follows the beam itself and does not ask
 * an Air. That takes a few millionths of a second, and it is right for the haze of this very moment: while the weather changes, the newest tables are always some seconds old, and come in steps.
 */
export function sunOnRoad({ density, height }: Readonly<HazeAmount>, up: number, out: Rgb = [0, 0, 0]): Rgb {
  const share = risen(EYE_HEIGHT, up);
  if (share <= 0) return out.fill(0);
  followBeam(beam, EYE_HEIGHT, Math.max(up, dipOf(EYE_HEIGHT)), height);
  for (let k = 0; k < 3; k++) out[k] = share * leftOf(beam, density, k);
  return out;
}

const beam: Beam = { air: 0, ozone: 0, haze: 0 };
const sunHere: Rgb = [0, 0, 0];
const lightHere: Rgb = [0, 0, 0];
