/**
 * The game modes: how a delivery and a lesson are scored. Both begin with 100 points and lose some for whatever goes wrong. Where the deliveries go and where the lessons are held belongs to the map:
 * its course.json, which docs/MODES.md explains.
 */

/** From so many points on a drive has been passed, and so many earn two and three stars. */
export const STARS = { pass: 60, two: 75, three: 90 };

/** What costs points in every mode. */
export const COSTS = {
  /**
   * Faster than the limit by more than `over` mph for longer than `grace` seconds: so many points for every second, and more from `far` mph over it on. No more than `most` in all.
   */
  speeding: { over: 5, grace: 3, each: 0.35, far: 15, eachFar: 1, most: 40 },
  /**
   * Braking harder than this, m/s^2, for so many seconds. Fleets write their drivers down for 0.3 to 0.35 g in a loaded truck, and for about 0.45 g in a car. `each` time costs so many points. Whoever still has
   * the speed of a walk, m/s, is parking.
   */
  braking: { truck: 3, car: 4.4, seconds: 0.35, slowest: 3, each: 5, most: 30 },
  /** The hottest drum is so hot that the brakes hold less, as on the gauge: points for every second. */
  hotBrakes: { each: 0.5, most: 30 },
  /**
   * Damage in percent: joules that one percent takes, for a blow and for scraping along something, and what every sign costs that is knocked over. The ground gives a blow only when it is as hard as `ground`
   * joules: gravel is rough. Every percent is a point, and with 100 the drive is over.
   */
  damage: { joules: 4000, scraping: 0.35, ground: 12000, sign: 3 },
  /** Being put back on the road, and every cone that is knocked over. */
  putBack: 10,
  cone: 8,
  /** Lying on its side for so many seconds is the end. */
  upset: 2.5,
} as const;

export const DELIVERY = {
  /**
   * Time: what a good driver needs who keeps to the limits and slows down for bends, times `factor`, and so many seconds on top for setting off and parking. In rain, in fog and in dense traffic there is more.
   */
  time: { factor: 1.22, extra: 75, rain: 1.18, fog: 1.12, busy: 1.08, full: 1.12 },
  /** Being late costs a point for so many seconds, and no more than `most`. */
  late: { secondsEach: 6, most: 40 },
  /** The driver is told about the place so many metres before it, and that it is behind him from so many metres after it on. */
  tells: 700,
  passed: 25,
  /** Whoever has passed it and is put back on the road stands so many metres before it. */
  again: 220,
} as const;

/** Standing still in the right place for so long counts, seconds. Slower than that, m/s, is standing still. */
export const PARKED = { seconds: 1.5, speed: 0.15 };

export const SCHOOL = {
  /** Lessons are held at this hour, on a clear day and without traffic. */
  hour: 10.5,
  /** Over the lines: points for every second, after a moment for whoever only touches one. */
  lines: { each: 5, grace: 0.25, most: 60 },
  /** Outside the speeds that the lesson asks for: points for every second, after so many seconds. */
  pace: { each: 1, grace: 4, most: 40 },
  /**
   * Bends with a radius below this, metres, that turn by at least so many radians. `pulls` is how hard a car may be pushed aside there, m/s^2: that gives the speed on the yellow plate, which goes in steps of 5 mph.
   * Whoever is faster than that by more than `over` mph, or gets over a line, has not taken the bend well.
   */
  bends: { radius: 180, turns: 0.35, pulls: 2.9, over: 4, tells: 110 },
  /** Getting to the end takes no longer than this many times what those speeds give. Every second more costs a point for so many. */
  time: { factor: 1.5, secondsEach: 3, most: 30 },
  /** Going back and forth more often than the lesson allows, every time. */
  shunt: 5,
  /** Whoever has gone past a bay by more than `passed` metres is told so, and put back on the road he stands `again` metres before it. */
  bay: { passed: 30, again: 110 },
  /** Whoever leaves the course by more than this, metres, is told so. */
  astray: 60,
} as const;

export const TRAIL = {
  /** Being put back on the trail costs so many seconds. */
  putBack: 20,
  /** The clock starts for whoever passes the sign START no further from the middle of the trail than this, metres: all across the trailhead, which is up to 10 m wide on one side. */
  start: 15,
  /** A checkpoint counts for whoever passes it on the trail, or no further beside its edge than this, metres. */
  beside: 3,
  /** Further than this between two frames nobody has driven, metres: he has been put there. */
  jump: 20,
  /** Whoever is so many metres beyond a checkpoint or the start without having passed it is told so. */
  missed: 12,
  /** And whoever has been beside the trail for so many seconds. */
  astray: 4,
  /** In Free Drive the clock runs for whoever drives past the first sign. He has given up when he is so many metres beside the trail, or behind or beyond where he should be. */
  gone: 60,
} as const;
