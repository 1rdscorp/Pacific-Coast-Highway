/**
 * Time of day and weather: when the drive takes place, what each kind of weather is like, and how fast things change. The sky, the sea, the
 * road and the grip of the tires all go by what src/conditions/Conditions.ts makes of these numbers. How slippery a wet road is stands with
 * the other physics numbers in physics.ts.
 */

/**
 * On which day. The aerial photos of Big Sur were taken around June 4, 2024, so the hills have the right colors then. Where on earth the drive takes place is told by the
 * map: `place` in its section.json.
 */
export const DATE = {
  /** Day of the year: 156 is June 4 in a leap year. */
  day: 156,
  /** Hours that the clocks are behind Greenwich: daylight saving time in California. */
  clocks: -7,
  /** Age of the moon in days, of 29.5: 10.5 is four days before it is full. Then it stands high in the south at nightfall and goes down over the sea. */
  moon: 10.5,
};

export type WeatherName = 'clear' | 'fog' | 'rain';

export interface Weather {
  /** Salt and dust in the air: light lost per meter at sea level, and the height over which it thins out 2.7 times, meters. */
  haze: number;
  hazeHeight: number;
  /**
   * The bank of fog that lies on the sea and on the coast: light lost per meter inside it (3 / this is how far one sees), just under its top twice as much; height of its top in
   * front of mountains, in meters above the sea, and half of that far out; and how torn it is, 0 to 1.
   */
  fog: number;
  fogTop: number;
  fogPatches: number;
  /** Share of the sky that is covered by clouds, 0 to 1, and how thick these are: sunlight goes straight through a depth of 1 with 37% of its strength. A rain cloud has 30 to 60. */
  clouds: number;
  cloudDepth: number;
  /** Share of the sky that has thin clouds of ice, high up. They glow when the sun has set. */
  highClouds: number;
  /** Millimeters of rain per hour. */
  rain: number;
  /** Without rain the road is never drier than this, from 0 to 1, where 1 is a film of water: fog leaves it a little damp. */
  damp: number;
  /** The wind blows to the east and to the south with so many meters per second. */
  wind: readonly [east: number, south: number];
  /** Height of the waves, compared with an ordinary day. */
  sea: number;
}

export const WEATHERS: Record<WeatherName, Weather> = {
  clear: { haze: 5.5e-5, hazeHeight: 1200, fog: 0, fogTop: 135, fogPatches: 0.6, clouds: 0.2, cloudDepth: 6, highClouds: 0.6, rain: 0, damp: 0, wind: [3.5, 5], sea: 1 },
  // from 135 m on, on the way up to Hurricane Point, one drives out of it into the sun, with a white sea below
  fog: { haze: 8e-5, hazeHeight: 1000, fog: 0.015, fogTop: 135, fogPatches: 0.6, clouds: 0.1, cloudDepth: 2, highClouds: 0.4, rain: 0, damp: 0.15, wind: [1.5, 1.5], sea: 0.8 },
  rain: { haze: 2.5e-4, hazeHeight: 1500, fog: 0, fogTop: 135, fogPatches: 0.6, clouds: 1, cloudDepth: 40, highClouds: 0, rain: 6, damp: 0, wind: [1.5, -5], sea: 1.4 },
};

/** How fast the clock can run: hours that go by on it in a real hour. With 30 an hour takes two minutes. */
export const PACES = { stopped: 0, real: 1, fast: 30 } as const;
export type PaceName = keyof typeof PACES;

/** On the start screen, and wherever a drive begins, the weather is there at once. If the player chooses another one in the middle of a drive, it comes bit by bit. */
export const CHANGES = {
  /** The time at which the first drive begins, hours: the sun stands 38 degrees high over the sea. */
  clock: 17,
  /** Seconds in which one kind of weather turns into another. It goes twice as fast at first, so that one sees after three to five seconds that something happens. */
  weather: 25,
  /** Seconds in which rain of 5 mm per hour wets a dry road, and in which a wet road dries. Harder rain is quicker. */
  wetting: 40,
  drying: 240,
  /** And seconds in which fog makes a dry road as damp as it gets. */
  dampening: 30,
  /** Rain that fills every hollow of the road, mm per hour, and the seconds in which puddles grow and drain away. */
  puddles: { rain: 8, grow: 90, drain: 400 },
};
