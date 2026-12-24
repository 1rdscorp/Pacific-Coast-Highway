/**
 * Every physics number that you may want to tune is in this file. Change a value and save: with `npm run dev` the page
 * reloads with the new number. Units are meters, kilograms, seconds, newtons and radians unless a comment says otherwise.
 * (1 g = 9.81 m/s^2, 10 m/s = 22 mph, 0.1 rad = 6 degrees.)
 */
export const PHYSICS = {
  world: {
    gravity: 9.81,
    /** Physics ticks per second. 120 keeps stiff truck springs stable; lower is cheaper but bouncier. */
    ticksPerSecond: 120,
    /** Small steps per tick in which tires, springs and wheels are worked out. */
    substeps: 4,
    /** Longest frame that is simulated in full. Slower frames play in slow motion instead of exploding. */
    maxFrameSeconds: 0.1,
  },

  /**
   * What each kind of ground does to a tire, dry. `grip` compares it with clean dry asphalt (1.0). `slide` is what is left of
   * that when the wheel locks or spins: asphalt grips best just before, loose ground has no such peak. `stiffness` is how
   * directly the tire answers. `rolling` is the drag of a freely rolling wheel, as a share of the weight on it. `bumps` is how
   * far small bumps rise and dip, meters.
   */
  surfaces: {
    asphalt: { grip: 1.0, slide: 0.74, stiffness: 1.0, rolling: 0.0095, bumps: 0.0012 },
    concrete: { grip: 0.97, slide: 0.74, stiffness: 1.0, rolling: 0.0095, bumps: 0.001 },
    gravel: { grip: 0.6, slide: 1.0, stiffness: 0.42, rolling: 0.05, bumps: 0.008 },
    dirt: { grip: 0.68, slide: 0.95, stiffness: 0.55, rolling: 0.045, bumps: 0.012 },
    grass: { grip: 0.45, slide: 0.85, stiffness: 0.45, rolling: 0.07, bumps: 0.014 },
    sand: { grip: 0.5, slide: 1.0, stiffness: 0.3, rolling: 0.2, bumps: 0.01 },
    rock: { grip: 0.75, slide: 0.85, stiffness: 0.9, rolling: 0.04, bumps: 0.02 },
    water: { grip: 0.1, slide: 1.0, stiffness: 0.2, rolling: 0.6, bumps: 0 },
  },

  /** Things you can hit. */
  scenery: {
    groundFriction: 0.8,
    guardrailFriction: 0.3,
    treeFriction: 0.7,
    guardrailHeight: 0.81,
    /** The concrete barriers across each end of the road. */
    closure: { width: 12.2, height: 0.81, thickness: 0.6 },
    bridgeRailHeight: 1.05,
    /** From the edge of a bridge deck to where the railing stops the car. More would let a wheel drop off the deck. */
    bridgeRailGap: 0.05,
    /** Solid ground and rails exist this far around the car. */
    colliderRadius: 320,
    /** After a jump to a new place the car is held still until everything this close is solid. */
    settleRadius: 60,
    /** Road signs, postmile paddles and white marker posts give way when a vehicle hits them. */
    breakaway: {
      /**
       * `post` is the weight of a meter of post, `plate` that of a square meter of plate with its bolts, kg. Snapping one post off
       * takes `snap` joules. `hold` is the force with which it stands up to a vehicle that only leans on it, newtons.
       */
      sign: { post: 4.8, plate: 11, snap: 2000, hold: 4000 }, // timber posts 89 mm square, aluminum plates
      paddle: { post: 1.6, plate: 8, snap: 120, hold: 250 }, // a thin steel post
      /** Slower than this a vehicle pushes a sign over instead of knocking it off, m/s. */
      snapSpeed: 2,
      /** Pushed over further than this at the height of the bumper, it comes loose after all, meters. */
      give: 0.25,
      /** Friction of a sign that has come off, averaged with that of the ground it slides on. */
      friction: 0.6,
      /** Height of the stumps that stay, meters: at least, and up to so much more, because wood does not break evenly. */
      stump: { least: 0.06, more: 0.08 },
      /** Snapping posts never takes more than this share of the vehicle's speed. */
      mostWork: 0.5,
      /** A sign that is pushed over slowly starts to fall no faster than this, radians per second. */
      fall: 2.5,
      /**
       * On its way through the air: how much of a fall it bounces back, and how much faster than the vehicle the first blow throws it
       * (both 0 to 1); its friction against polished bodywork; how many newtons the air holds back a square meter of plate with at
       * 1 m/s; and how soon the air ends its tumbling.
       */
      loose: { bounce: 0.12, thrown: 0.2, slippery: 0.03, air: 0.45, spinDamping: 0.25 },
      /** Whatever was only pushed aside or run over swings back up: swings per second, and share of critical damping. */
      spring: {
        sign: { swings: 4.5, damping: 0.3 },
        paddle: { swings: 6, damping: 0.12 },
        marker: { swings: 3.2, damping: 0.2 },
      },
    },
  },

  /**
   * The mid-size sedan. After changing something, `npm run measure` puts the car through the usual tests (0 to 60, braking,
   * skidpad...) and compares it with real cars. docs/CAR.md says which number to turn for which effect.
   */
  sedan: {
    /** With driver and fuel. 1588 kg is 3,500 lb. */
    mass: 1588,
    /** Share of that on the front wheels. More makes the car run wide in bends, less makes the tail lively. */
    weightOnFront: 0.6,
    /** Above the road, standing still. Higher means more lean, more weight transfer and a car that tips more easily. */
    centerOfMassHeight: 0.545,
    /** The wheels that the engine turns: 'front', 'rear' or 'all'. */
    drive: 'front' as 'front' | 'rear' | 'all',
    /** How hard it is to turn the body nose up or down, left or right, and to roll it over, kg m^2. */
    inertia: { pitch: 2700, yaw: 2950, roll: 600 },
    /** Newtons of air drag at 1 m/s; it grows with the square of the speed. */
    airDrag: 0.372,

    // these have to fit the model in public/models/vehicles/sedan.glb
    size: { width: 1.85, height: 1.45, length: 4.9 },
    /** Between the axles, and between the middles of the left and right tires. */
    wheelbase: 2.83,
    track: { front: 1.59, rear: 1.6 },
    /** Middle of the bodywork, meters ahead of the point half way between the axles. */
    bodyAhead: -0.085,
    /** Space between the road and the solid part of the body. */
    groundClearance: 0.2,
    /** Where the cameras are: meters to the left, up from the road, and ahead of the point half way between the axles. */
    views: {
      /** Raise it if the hood of your own car hides the road. */
      hood: [0, 1.27, 1.13],
      /** The driver's eyes, for Stage 4. */
      driver: [0.37, 1.18, -0.02],
      /** What the camera behind the car looks at, and how far behind and above that it hangs. */
      chase: { aim: [0, 1.15, 0.13], behind: 6.8, above: 1.6 },
    },
    /** Friction of the bodywork against anything it touches. Against rails and walls the lower of this and guardrailFriction counts. */
    bodyFriction: 0.6,

    wheels: {
      radius: 0.334, // tire size 215/55 R17
      width: 0.215,
      /** What bounces with each wheel (rim, tire, brake, part of the links), kilograms. Lighter follows bumps better. */
      mass: { front: 46, rear: 39 },
      /** How hard one wheel is to spin up, kg m^2. */
      inertia: 1.15,
      /** The tire as a spring, N/m, and how quickly it stops bouncing, N s/m. */
      spring: 235000,
      damping: 100,
    },

    tires: {
      /** Friction coefficient on clean dry asphalt, in bends and for braking. Sports tires reach 1.1 to 1.3. */
      grip: { across: 1.04, along: 1.07 },
      /** That holds for this load on the tire, N. Each time the load grows by that much again, this share of the grip is lost. */
      nominalLoad: 4000,
      loadSensitivity: { across: 0.17, along: 0.08 },
      /** How directly the tire answers: force for each newton of load, per radian of slip angle and per unit of slip. */
      stiffness: { across: 17.9, along: 19 },
      /** It answers most directly with this many nominal loads on it. More weight than that makes it softer again. */
      stiffnessLimit: 1.7,
      /** Slip angle at which it holds best, radians. Steering further than that makes the car turn less, not more. */
      peakAngle: 0.125,
      /** How far the tread is dragged aside before it pulls, N/m. Softer answers later. */
      carcass: { along: 400000, across: 125000 },
      /** The side force acts this far behind the middle of the tire. It is what pulls the steering straight. */
      trail: 0.03,
    },

    suspension: {
      front: {
        /** Bounces per second. Softer (lower) is more comfortable and leans more. Family cars 1.1 to 1.5, sports cars 2 and up. */
        rideFrequency: 1.18,
        /** Share of critical damping when the wheel is pushed up and when it drops back. Less floats, more is harsh. */
        bump: 0.24,
        rebound: 0.48,
        /** Newtons per meter of height difference between left and right. Stiffer leans less; stiffer in front than behind runs wide. */
        antiRollBar: 17000,
        /** Height at which the links hold the body sideways, meters. Higher leans less but reacts more abruptly. */
        rollCenter: 0.07,
        /** Upward push of the links per newton of braking. It keeps the nose from diving. */
        antiDive: 0.08,
        /** The front wheels steer out of the bend and the rear ones into it by this share of the lean. Both make the car run wide. */
        rollSteer: 0.07,
        /** Travel up and down from rest before the stops, meters. */
        up: 0.06,
        down: 0.07,
      },
      rear: { rideFrequency: 1.36, bump: 0.26, rebound: 0.52, antiRollBar: 5000, rollCenter: 0.11, antiDive: 0.12, rollSteer: 0.05, up: 0.065, down: 0.1 },
      /** Dampers go soft above this speed of the wheel, m/s, to this share, so that sharp bumps do not kick. */
      knee: 0.2,
      aboveKnee: 0.6,
      /** Stiffness of the bump stops, N/m. At the top the rubber gives this far, meters; then metal meets metal, so many times stiffer. */
      stop: 145000,
      rubber: 0.035,
      metal: 9,
    },

    steering: {
      /** Largest angle of the front wheels, radians, and turns of the steering wheel for each turn of theirs. */
      maxAngle: 0.62,
      ratio: 13.7,
      /** How much more the inner wheel turns than the outer one: 1 is geometrically perfect, 0 not at all. */
      ackermann: 0.6,
      /** The front wheels give way a little under side force, radians per newton. More makes the car run wide. */
      compliance: 3.0e-6,
      /** Fastest the front wheels can be turned, rad/s. */
      wheelRate: 1.8,
      /** With keys: share of the grip of the tires (`tires.grip.across`) that holding a key down asks for. Near 0.85 they begin to slide. */
      corneringLimit: 0.83,
      /** The same backwards, where a car swings round easily. */
      reversingLimit: 0.3,
      /** With keys: the front tires never point further than this from where they are going, in multiples of `tires.peakAngle`. */
      slipLimit: 1.05,
      /** That fades in between these speeds, m/s. Slower than the first it plays no part. */
      slipLimitBetween: [3, 8] as [number, number],
      /** Seconds from straight ahead to full steering while a key is held, and back after letting go: parking, and at 30 m/s. */
      turnTime: { slow: 0.5, fast: 0.85 },
      returnTime: { slow: 0.35, fast: 0.45 },
    },

    brakes: {
      /** Braking force with the pedal on the floor if the tires could hold it, in multiples of the car's weight. */
      strength: 1.6,
      /** Share of it on the front wheels. Too little makes the tail come round under braking. */
      front: 0.74,
      /** Seconds until the pressure has followed the pedal. */
      lag: 0.12,
      /** Holding torque of the parking brake on each rear wheel, N m. 1,700 locks them. */
      parking: 1700,
      /** Once the car stands still, the brakes stay this far on by themselves until you touch the throttle, 0 to 1. */
      hold: 0.45,
      /** Anti-lock control lets go when a wheel turns this much slower than it rolls (0.16 = 16%), and presses again below `apply`. */
      abs: { release: 0.16, apply: 0.09, releaseRate: 14, applyRate: 5, offBelow: 1.8 },
    },

    /** 2.5 liters, four cylinders, about 200 hp. */
    engine: {
      /** Torque with the pedal on the floor, by engine speed: [rpm, N m]. 100 N m is 74 lb ft. */
      torque: [
        [600, 110], [1000, 165], [1500, 200], [2000, 225], [2500, 234], [3000, 229], [3500, 236], [4000, 243], [4500, 248], [5000, 249],
        [5500, 244], [6000, 233], [6600, 218], [7000, 195],
      ] as [number, number][],
      /** Torque it takes to turn it with the pedal released, likewise. This is what slows the car down when you lift off. */
      drag: [[600, 18], [1000, 22], [2000, 25], [3000, 29], [4000, 35], [5000, 44], [5750, 51], [6800, 60]] as [number, number][],
      /** Flywheel effect, kg m^2. Lighter revs more freely. */
      inertia: 0.3,
      idleRpm: 620,
      redline: 6600,
      /** Fuel is cut here, and comes back `limiterBand` rpm lower. */
      limitRpm: 6800,
      limiterBand: 150,
      /** Half-life of its answer to the pedal, seconds. */
      response: 0.09,
      /** What the pedal asks for: [how far it is down, share of the full torque], both 0 to 1. Like most cars it gives nearly all by half way. */
      pedal: [[0, 0], [0.04, 0.05], [0.1, 0.09], [0.15, 0.15], [0.2, 0.26], [0.3, 0.4], [0.4, 0.68], [0.5, 0.92], [0.6, 0.95], [1, 1]] as [number, number][],
    },

    gearbox: {
      /** Turns of the engine for one turn of the gearbox's output, 1st to 8th gear, then times `finalDrive` to the wheels. */
      ratios: [5.2, 3.02, 1.95, 1.46, 1.22, 1.0, 0.81, 0.67],
      reverse: 4.0,
      finalDrive: 2.8,
      /** Share of the engine's torque that reaches the wheels. */
      efficiency: 0.89,
      inertia: 0.05,
      /**
       * The torque converter: two fans in oil between engine and gears. `capacity` is how hard it grips (N m per (rad/s)^2 with
       * the car held still); less lets the engine rev higher when pulling away. By output speed over input speed, `grip` is the
       * share of that and `gain` how much torque comes out for what goes in.
       */
      converter: {
        capacity: 0.00266,
        grip: [[0, 1], [0.5, 0.91], [0.6, 0.87], [0.7, 0.81], [0.8, 0.71], [0.87, 0.57], [0.92, 0.4], [0.94, 0.31], [0.96, 0.17], [0.97, 0.06], [1, 0]] as [number, number][],
        gain: [[0, 1.86], [0.5, 1.38], [0.6, 1.28], [0.7, 1.19], [0.8, 1.11], [0.87, 1.05], [0.93, 1], [1, 1]] as [number, number][],
      },
      /** A clutch bridges the converter from this gear and engine speed on, closing in so many seconds. */
      lockUp: { fromGear: 2, aboveRpm: 950, torque: 330, perRadian: 25, seconds: 0.4 },
      /** Engine speed at which it shifts up: [how far the pedal is down (0 to 1), rpm]. */
      shiftUp: [[0.12, 1300], [0.25, 1450], [0.35, 1800], [0.45, 2350], [0.55, 3200], [0.65, 4000], [1, 6500]] as [number, number][],
      /** After you lift off it goes up by at most so many gears at once. */
      skips: 4,
      /** It shifts down once the lower gear would turn the engine slower than this share of the speed above. */
      shiftDown: 0.8,
      /** Seconds a gear change takes, unhurried and quick. */
      shiftTime: { gentle: 0.4, quick: 0.3 },
      /** After a change up the pull comes back by no more than this, N m at the engine per second. Higher is snappier, but shoves. */
      takesUp: 500,
      /**
       * It keeps a low gear for a while after you lift off, because you may want to speed up again: [engine speed, seconds]. Then it
       * forgets how hard you were driving with this half-life in seconds, and goes to the right gear.
       */
      memory: { hold: [[2000, 2.2], [3000, 1.2], [4500, 0.4]] as [number, number][], fade: 0.4 },
      /** After braking downhill it holds gears as if the pedal were this far down, so that the engine helps to slow the car. */
      descent: 0.35,
      /**
       * Against nervous shifting, in seconds. The pedal has to ask for a lower gear for `beforeDown`, so that a tap does not make the
       * engine howl, and for `pressing` longer while it is still on its way down. A gear is kept for `afterDown` after shifting down to
       * pull harder, and for `afterUp` after shifting up. In that time it only shifts down again if the pedal goes further down by
       * `further` (0 to 1), and only up at `higher` times the usual engine speed.
       */
      keep: { beforeDown: 0.3, pressing: 0.4, afterDown: 3, afterUp: 0.5, further: 0.15, higher: 1.3 },
      /** No gear up while the car pulls sideways this hard, m/s^2: after the bend the low gear is needed again. */
      bend: 2.2,
      /** It shifts up only if the engine could then hold the speed with this share of its torque. Higher shifts up sooner on hills. */
      spare: 0.7,
      /** Shifted by hand, it still goes down a gear by itself below this engine speed. */
      lowestRpm: 950,
      /**
       * After E or Q in Drive, the automatic takes over again once you have been on the throttle for so many seconds, and at once when
       * the engine reaches its limit or the car stands. T makes it stay manual.
       */
      handBack: 8,
    },

    /** Stability and traction control. The X key switches both off. */
    stability: {
      /** It steps in when the car turns this much more or less than the steering asks for, rad/s, or drifts by this angle, radians. */
      tolerance: 0.07,
      /** At low speed it also puts up with as much as makes this sideways pull, m/s^2. Turning into a driveway is no emergency. */
      tolerancePull: 1.5,
      /** Put up with this share of the turning speed asked for as well. */
      toleranceShare: 0.05,
      drift: 0.087,
      /** Brake torque on one wheel for each rad/s beyond that, and at most, N m: when the tail comes round, and when the nose runs wide. */
      tail: { gain: 9000, most: 2600 },
      nose: { gain: 3600, most: 1300 },
      /**
       * When the tail comes round while you brake, it lets go of the front brake that pulls that way: this share per rad/s, but it
       * leaves at least `least`.
       */
      letGo: { gain: 5, least: 0.15 },
      /** m/s: slower than this it stays out of it. */
      above: 5,
      /** It never expects more than this share of what the tires can do on the road at hand. */
      possible: 0.92,
      /** It expects the car to answer the steering with this half-life, seconds. */
      answer: 0.09,
      traction: {
        /** Driven wheels may turn this share faster than they roll, and by this many m/s in any case. */
        slip: 0.05,
        speed: 0.25,
        /** Brake torque for every m/s beyond that, N m; and share of the engine's torque taken away and given back per second. */
        brake: 900,
        cut: 3,
        most: 4,
        giveBack: 2.5,
      },
    },

    /** What a key does to a pedal while it is held: [seconds, how far down the pedal is, 0 to 1]. A tap is gentle. At the end of the list it stays. */
    pedals: {
      pullAway: [[0, 0], [0.25, 0.35], [1, 1]] as [number, number][],
      /**
       * The throttle from `cruising` m/s on (13 = 30 mph). It rests half way down for two seconds, because most presses only make up
       * for lost speed, and with more the gearbox would change down each time. Held on, it goes to the floor.
       */
      cruise: [[0, 0], [0.3, 0.4], [0.8, 0.5], [3, 0.55], [3.8, 1]] as [number, number][],
      cruising: 13,
      /** In reverse the throttle goes down no further than this. */
      reverse: 0.3,
      brake: [[0, 0], [0.15, 0.15], [0.45, 0.3], [0.8, 1]] as [number, number][],
      /** Seconds from the floor back up after letting go. Slower brakes make tapping the key smoother. */
      release: { throttle: 0.12, brake: 0.25 },
    },
    /**
     * Below this (0 to 1) the brake pedal only ever brakes; pressed further with the car standing still, it selects reverse. The key
     * does so after `reverseKey` seconds, so that a touch does not send you backwards.
     */
    reversePedal: 0.3,
    reverseKey: 0.33,
    /** Electronic limits, m/s: 58 is 130 mph, 9 is 20 mph. */
    topSpeed: 58,
    reverseTopSpeed: 9,
  },

  /** How auto-drive behaves. */
  autopilot: {
    /** Meters from the centerline to the middle of the lane. */
    laneCenter: 1.8,
    /** Sideways pull it accepts in bends, m/s^2 (2.9 = 0.3 g). It slows down to stay below this. */
    cornering: 2.9,
    /** Gentle braking it plans ahead with, m/s^2. */
    braking: 1.5,
    /**
     * How far it presses the throttle, 0 to 1: at a steady speed on the flat, more for a hill (per meter of climb per meter),
     * more for every m/s that it is too slow, and at most.
     */
    pedal: { steady: 0.1, uphill: 4, catchUp: 0.08, most: 0.5 },
    /** It lets the car roll while it is this much too fast, m/s, and beyond that brakes with this share of the pedal per m/s. */
    coasting: 0.3,
    brake: 0.35,
    /** It brakes for what the road does within so many seconds. */
    lookAhead: 0.6,
    /** How firmly it steers back to the middle of the lane. Higher is quicker but more nervous. */
    steerResponse: 1.7,
    /** Seconds it turns in before a bend, because a car takes a moment to answer. */
    steerAhead: 0.15,
    /** Sharpest angle to the road when it has to come back from the shoulder or the other lane. */
    returnAngle: 0.3,
    /** Speed while it is well outside its lane, m/s. */
    returnSpeed: 9,
    /** It stops this far before the end of the map. */
    stopBeforeEnd: 20,
  },
};
