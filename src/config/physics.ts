/**
 * Every physics number that you may want to tune is in this file. Change a value and save: with `npm run dev` the page
 * reloads with the new number. Units are meters, kilograms, seconds, newtons and radians unless a comment says otherwise.
 * (1 g = 9.81 m/s^2, 10 m/s = 22 mph, 0.1 rad = 6 degrees.)
 */
import type { TrafficModelId } from './trafficModels';

/** What keys do with the throttle in the low range: see Feet.ts. */
type Crawl = { way: [number, number][]; release: number };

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
   * far small bumps rise and dip, meters. `wet` is what is left of `grip` and of `slide` when the ground is as wet as it gets.
   */
  surfaces: {
    asphalt: { grip: 1.0, slide: 0.74, stiffness: 1.0, rolling: 0.0095, bumps: 0.0012, wet: { grip: 0.87, slide: 0.86 } },
    concrete: { grip: 0.97, slide: 0.74, stiffness: 1.0, rolling: 0.0095, bumps: 0.001, wet: { grip: 0.83, slide: 0.76 } },
    /** A dirt road, graded and driven hard. */
    packed: { grip: 0.8, slide: 0.9, stiffness: 0.75, rolling: 0.018, bumps: 0.0032, wet: { grip: 0.75, slide: 0.9 } },
    gravel: { grip: 0.6, slide: 1.0, stiffness: 0.42, rolling: 0.05, bumps: 0.008, wet: { grip: 0.92, slide: 1.0 } },
    dirt: { grip: 0.68, slide: 0.95, stiffness: 0.55, rolling: 0.045, bumps: 0.012, wet: { grip: 0.72, slide: 0.9 } },
    grass: { grip: 0.45, slide: 0.85, stiffness: 0.45, rolling: 0.07, bumps: 0.014, wet: { grip: 0.65, slide: 0.95 } },
    sand: { grip: 0.5, slide: 1.0, stiffness: 0.3, rolling: 0.2, bumps: 0.01, wet: { grip: 1.15, slide: 1.0 } }, // damp sand is firmer
    rock: { grip: 0.75, slide: 0.85, stiffness: 0.9, rolling: 0.04, bumps: 0.02, wet: { grip: 0.7, slide: 0.9 } },
    water: { grip: 0.1, slide: 1.0, stiffness: 0.2, rolling: 0.6, bumps: 0, wet: { grip: 1.0, slide: 1.0 } }, // the sea
  },

  /**
   * What rain does to the road and to tires. How hard it rains, how soon the road gets wet and when it is dry again stands in conditions.ts. After changing
   * something, `npm run measure` compares the car on wet roads with real ones, and `npm run measure -- truck` the truck.
   */
  water: {
    /** The first tenth of a millimeter makes a road slippery: it has lost all that `wet` above takes away when it is this wet, 0 to 1. */
    soon: 0.5,
    /** Wet asphalt and concrete hold less the faster you drive: this share of the dry grip is gone for every m/s. */
    perSpeed: 0.0035,
    /** How directly a tire answers on wet ground, compared with dry. */
    stiffness: 0.95,
    /** A cold wet tire rolls this much harder. */
    rolling: 1.07,
    /**
     * Puddles: the deepest there are on the asphalt, millimeters, and how much water gathers. 1 is the road as delivered, 0 one without puddles. On the gravel
     * beside the road they are `onGravel` times as deep. Bridges have drains, so nothing but a film of `onBridge` millimeters stands there. Where puddles are
     * goes by the shape of the road: src/map/puddles.ts works it out.
     */
    puddles: { deepest: 6, many: 1, onGravel: 4, onBridge: 0.3 },
    /** Height of the stones in the asphalt, millimeters. Together with the tread they give the water under a tire a way out. */
    texture: 0.8,
    /**
     * Hydroplaning: water that stands lifts a part of the tire off the road. At any speed that is up to the share `film`, half of it where the water is
     * `from` mm deep. The rest grows with the square of the speed, until all of the tire floats. That speed is `floats` of the tire. It is higher with a
     * heavier load (to the power of `load`), and with tread and stones that are deep compared with the water (to the power of `tread`).
     */
    film: 0.12,
    from: 0.3,
    load: 0.2,
    tread: 1 / 3,
    /** Whatever the water does, a tire keeps this share of its grip. */
    least: 0.05,
    /**
     * Pushing the water aside holds a wheel back: this share of what it would take to bring that water to the speed of the car. The wheels behind run in
     * the track of the front ones and meet the share `behind` of it. A wet road without puddles counts like a layer of `layer` millimeters, for the spray too.
     */
    drag: 0.35,
    behind: 0.3,
    layer: 0.25,
  },

  /** The winch in the front bumper of both 4x4s: electric, for 10,000 lb, with 90 ft of synthetic rope. Pulls, speeds and layers are those of a real one's data sheet. */
  winch: {
    rope: 27.4, // meters on the drum
    /** What the cable pulls with while it lies on the first layer of the drum, newtons, and how fast it comes in then, m/s. At the last one the motor can do no more. */
    speed: [[0, 0.138], [8900, 0.071], [17800, 0.05], [26700, 0.042], [35600, 0.033], [44500, 0.026]] as [number, number][],
    /** More cable on the drum makes it thicker: with at least so many meters out it pulls with this share of that, and the cable runs faster in the same measure. */
    layers: [[21.9, 1], [14.9, 0.8], [6.7, 0.67], [0, 0.57]] as [number, number][],
    /** The brake of the drum holds this many times the pull of the motor. Beyond that it slips. */
    brake: 1.3,
    /** Newtons that stretch the rope to twice its length, if it did not tear before; newtons for each meter by which strap, hook and bumper give; and the share of critical damping. */
    stretches: 2.7e6,
    gives: 1e6,
    damping: 0.15,
    /** It hooks on to what is between these distances from the bumper, meters, and no further to either side of straight ahead, radians. */
    reach: [2.5, 27] as [number, number],
    aside: 0.9,
    /** The strap around a tree, a rock or a post has legs of this length, meters, before the hook; and closer than this the bumper cannot come to the hook. */
    strap: 0.45,
    nearest: 0.6,
    /** Hooking on takes somebody who walks there: no faster than this, m/s. And where somebody tears at it until the drum slips, and goes faster than this, it comes off. */
    hooksBelow: 0.7,
    comesOff: 6,
    /**
     * It also pulls a vehicle that lies on its side or roof back onto its wheels. The cable is led over an edge of the frame for that, which has the share `edge` of the width of the vehicle. Tires,
     * mirrors and the edges of the roof dig into the ground where it turns over: they hold with the share `digsIn` of its weight more than smooth bodywork does, as soon as they slide as fast as
     * `slides`, m/s.
     */
    turnsOver: { edge: 0.8, digsIn: 0.3, slides: 0.05 },
  },

  /**
   * A 4x4 that drives through a creek. How deep it may go stands under `offroad.wades` of each. What its tires push aside is reckoned like a puddle (`water.drag`); this is for the body and what hangs
   * under it.
   */
  wading: {
    /**
     * Share of the weight of an axle that the water carries, by how deep the bodywork stands in it, meters above the ground. From the tail of a closed 4x4 of 2.5 tonnes in a test tank, which rises on its
     * springs meanwhile: in 0.50 m of water it stands as in 0.45. The nose, with the engine in it, floats less.
     */
    lifts: [[0.27, 0], [0.38, 0.1], [0.45, 0.25], [0.54, 0.37], [0.58, 0.45], [0.63, 0.53], [0.71, 0.65], [0.77, 0.77], [0.84, 1]] as [number, number][],
    nose: 0.7,
    /** What holds it back, as a share of half the weight of the water times the square of its speed: for the face that it pushes ahead of it, and for its side. */
    drag: { ahead: 1.1, aside: 1.5 },
    /** Brakes with water on them have this share of their strength, as soon as a hub has been under water for so many seconds. After so many seconds of driving they are dry. */
    brakes: 0.6,
    soaks: 0.8,
    dries: 10,
    /** Water this deep makes the ground under a tire as slippery as rain does, millimeters, and it takes so many meters until a tire that comes out of it has lost its water. */
    wets: 30,
    drips: 20,
    /** How fast a creek runs, m/s, and so how hard it pushes from the side: on level ground, how much faster for each meter that it falls per meter, and at most. It is drawn and heard as fast as that, too. */
    runs: { level: 0.35, steep: 9, most: 2.4 },
  },

  /** Things you can hit. */
  scenery: {
    groundFriction: 0.8,
    guardrailFriction: 0.3,
    treeFriction: 0.7,
    guardrailHeight: 0.81,
    /** Loose rocks smaller than this are pushed aside or driven over without a word: half their width, meters. */
    smallestRock: 0.24,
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
      cone: { post: 6.4, plate: 0, snap: 0, hold: 20 }, // a traffic cone of 10 lb: it stands on the ground, and nothing holds it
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
        cone: { swings: 6, damping: 0.5 },
        marker: { swings: 3.2, damping: 0.2 },
      },
    },
  },

  /**
   * The mid-size sedan. After changing something, `npm run measure` puts the car through the usual tests (0 to 60, braking,
   * skidpad...) and compares it with real cars. docs/CAR.md says which number to turn for which effect.
   */
  /**
   * What a steering wheel that can push back lets the hands feel (src/vehicles/parts/SteeringFeel.ts). How strong it is for each vehicle stands under `rim` of that vehicle; the player's own
   * slider is on the page Wheel of the controls.
   */
  rim: {
    /** So many N m at the rim are all that a motor gives with the slider at 100%, whatever it can really do: 5.5 makes them real on a small base. Beyond `soft` of that it comes nearer and nearer, but never cuts off. */
    full: 5.5,
    soft: 0.7,
    /** Speeds between which the forces of a rolling tire fade in, and those up to which it turns as it does standing still, m/s. */
    rolls: [0.3, 2.5] as [number, number],
    parked: [0.2, 3] as [number, number],
    /** N m more for each turn per second while the vehicle stands: it turns as in oil then, and nothing is felt of it as long as nobody turns it. */
    oil: 1.8,
    /**
     * What brings the wheel back after a slow bend, as `returns` of each vehicle, N m: in full from so many degrees of the steering wheel on, fading in between these speeds, m/s, and down to this
     * share between the other two, where the tires do it by themselves. Without it a wheel in a small motor would stay where it is up to 15 mph.
     */
    home: { from: 45, rolls: [0.4, 2.5] as [number, number], share: 0.08, fast: [9, 20] as [number, number] },
    /**
     * The 4x4s crawl over rocks in 4L at 1 to 4 mph, and there, too, the wheel has to come back by itself. So for them both begin earlier, m/s: at 1 mph
     * most of what brings it back is there, and it turns nearly as easily as it does rolling faster.
     */
    crawls: { home: [0.05, 0.6] as [number, number], parked: [0.05, 0.8] as [number, number] },
    /** Between these speeds the damping of each vehicle goes from its first number to its second, m/s: the faster it goes, the more a wheel that nobody holds would swing to and fro.
     * Beyond them it goes on growing, faster than the speed does. */
    calms: [3, 25] as [number, number],
    /**
     * Where the vehicle's own steering wheel is at its end, the motor stops the real one: from no force to all of it within this share of half its way. `ends`: a wheel that turns less than that of
     * the vehicle reaches that end at this share of its own way, a little before its own stop, or one would only feel that.
     */
    stop: { gives: 0.015, ends: 0.98 },
    /** What shakes it (RoadFeel.ts), N m and m/s. Smooth asphalt is hardly felt and an idling engine not at all, so that whatever is felt means something. How much of the road gets through stands under `rim` of each vehicle. The player has a slider for all of it. */
    shakes: {
      /** The road: how long its waves are, meters, and how much of each there is. Waves that come more often than `most` times a second are left out. */
      bumps: { lengths: [[0.45, 0.45], [1.3, 0.4], [3.7, 0.25]] as [number, number][], most: 48, between: [0.8, 14] as [number, number] },
      /** Cracks and patches: in this share of stretches of so many meters there is one, so much harder than the rest, as long as this, meters, but never felt shorter than so many seconds. */
      cracks: { every: 17, share: 0.45, hard: 2.2, length: 0.3, seconds: 0.03 },
      /** Loose ground: to and fro at the most, for ground with bumps between these heights, meters, and at speeds between these. */
      loose: { most: 5.5, bumps: [0.002, 0.012] as [number, number], between: [0.5, 6] as [number, number] },
      /** Front tires that slide: from this slip up to that one (1 is where they hold best), so many times a second. */
      slides: { most: 2.4, from: [0.95, 1.8] as [number, number], between: [2, 7] as [number, number], times: 22 },
      /** Anti-lock brakes at work: so hard, so many times a second. */
      abs: { hard: 1.1, times: 14 },
      /**
       * The double yellow line has dents ground into it, and a front tire on it makes the wheel rumble: so hard, one dent every so many meters, but never more than so many a second, which a motor could not
       * follow. `aside`: the outer edge of the paint, from the middle of the road. From the first speed on, in full at the second.
       */
      line: { most: 2.6, every: 0.305, times: 26, aside: 0.19, between: [0.5, 4] as [number, number] },
      /** A reflector on the center line under a front tire. */
      marker: 2.6,
    },
    /**
     * Rocks, ledges and ruts push at the wheels of a 4x4: what reaches the rim of that is never more than `most` N m, and smoothed a little, half-life in seconds, because no motor follows a single
     * blow. It fades in between the speeds `rolls`, m/s, so that nothing is felt standing still.
     */
    rocks: { most: 5, smooth: 0.014, rolls: [0.05, 0.5] as [number, number] },
    /** A hit: N m for each m/s by which it throws the front aside, the most, and how long one feels it, seconds. */
    hit: { each: 1.2, most: 5, seconds: 0.14 },
  },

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
    /** Newtons with which the air presses it onto the road at 1 m/s, over each axle. That grows with the square of the speed as well. More behind than in front keeps it calm when it is fast. */
    downforce: { front: 0, rear: 0 },
    /** How quickly auto-drive gets going with it on the flat, m/s^2: it has to know that to judge a gap. */
    pulls: 2.4,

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
      /** The driver's eyes. The steering wheel belongs straight ahead of them. */
      driver: [0.37, 1.18, -0.02],
      /**
       * Looking back over the shoulder, the driver leans over: where the eyes are then, how far the view turns (radians, to the left; to
       * the right is negative) and how far down it looks. Between the seats, so that no headrest is in the way.
       */
      back: { at: [0.07, 1.2, 0.04], turn: -3.1, down: 0.07 },
      /** What the camera behind the car looks at, and how far behind and above that it hangs. */
      chase: { aim: [0, 1.15, 0.13], behind: 6.8, above: 1.6 },
      /**
       * What the three mirrors show to the driver, whose eyes are at `driver`. `out` is how far a mirror looks away from the car, `down` how far
       * down to the road, and `across` how much it shows from one side to the other, all in radians. `shape` is the width of its picture compared
       * with the height, and `at` the middle of the glass if the model has none.
       *
       * `curve` is the radius of the glass in meters, Infinity if it is flat. In the USA the mirror on the driver's door has to be flat. The other
       * one is curved, 0.9 to 1.65 m: it shows more, and things in it are closer than they appear. `detail` 2 makes a picture twice as wide in
       * pixels as that of a door mirror; how wide that is stands in graphics.ts.
       */
      mirrors: {
        inside: { at: [0, 1.26, 0.37], shape: 3.5, out: 0, down: 0.025, across: 0.43, curve: Infinity, detail: 2 },
        left: { at: [0.94, 1.04, 0.37], shape: 1.3, out: 0.09, down: 0.03, across: 0.235, curve: Infinity },
        right: { at: [-0.93, 1.04, 0.33], shape: 1.2, out: 0.13, down: 0.05, across: 0.34, curve: 1.4 },
      },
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
      /** Depth of the tread, millimeters: 8 when it is new, 1.6 (2/32 inch) when it is worn out. A worn tire floats sooner. */
      tread: 6.5,
      /**
       * Speed at which a tire that carries `nominalLoad` floats in water as deep as its tread, m/s: 26 is 58 mph. It grows with the square root of the
       * pressure (33 psi).
       */
      floats: 26,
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

    /** What the driver feels in the steering wheel: see SteeringFeel.ts. `hands` is what the power steering leaves over: less makes it lighter. */
    rim: { caster: 0.016, scrub: 0.012, lifts: 0.008, hands: 0.3, friction: 0.25, parking: 0.3, damper: [0.6, 5], returns: 1.9, road: 0.13 },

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
      /** The same with the stick of a gamepad. The thumb turns the wheel as far as it wants, so the hands need not take their time. */
      stick: { turnTime: { slow: 0.5, fast: 0.4 }, returnTime: { slow: 0.35, fast: 0.25 } },
      /** Players can ask for quicker hands on the controls screen, up to twice as quick. The hands go along with this share of that, 0 to 1. */
      hurries: 1,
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
      /**
       * Anti-lock control lets go when a wheel turns this much slower than it rolls (0.16 = 16%), and presses again below `apply`: so much of the pressure a second goes and comes. Slower than `offBelow`,
       * m/s, the wheels may lock.
       */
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
     * does so after `reverseKey` seconds, so that a touch does not send you backwards. In the low range of a 4x4, where a foot on the
     * brake often only holds the vehicle, the pedal takes as long as the key.
     */
    reversePedal: 0.3,
    reverseKey: 0.33,
    /** Electronic limits, m/s: 58 is 130 mph, 9 is 20 mph. */
    topSpeed: 58,
    reverseTopSpeed: 9,

    /** What the gauges for fuel, water and miles show. None of it changes how the car drives. Temperatures in degrees Fahrenheit. */
    vitals: {
      /** Gallons in a full tank, and how full it is when you get the car, 0 to 1. */
      tank: 15.8,
      fuel: 0.8,
      /** There is no gas station on this road. So the tank never gets emptier than this, and the engine never stops. */
      reserve: 0.05,
      /** Joules in a gallon of its fuel (gasoline with 10% ethanol), and the share that the pistons turn into work, friction included. */
      heat: 118e6,
      efficiency: 0.34,
      /** Watts for the alternator, pumps and air conditioning, all the time. */
      accessories: 1300,
      /** Miles on the odometer when you get the car. */
      odometer: 11204,
      cooling: {
        start: 192,
        air: 64,
        /** Share of the fuel's heat that goes into the water, and the joules that make engine and water one degree hotter. */
        share: 0.27,
        mass: 60000,
        /** The thermostat begins to open at the first of these and is wide open at the second. */
        thermostat: [188, 212] as [number, number],
        /** Watts that the radiator then gives off for every degree hotter than the air: standing, for every m/s, and with the fan running. */
        radiator: { still: 14, moving: 25, fan: 100 },
        /** The fan starts and stops at these temperatures. The water never gets hotter than `most`: engines do not break down in this game. */
        fan: { on: 208, off: 198 },
        most: 230,
      },
    },
  },

  /**
   * The supercar, as they were in the 1990s, on the tires and with the downforce of today: light, twelve cylinders behind the seats, and the driver in the middle. `npm run measure -- supercar` puts it through its tests and
   * compares it with real ones. What has no comment here means the same as under `sedan`.
   */
  supercar: {
    mass: 1280, // 2,820 lb with driver and fuel
    weightOnFront: 0.42,
    centerOfMassHeight: 0.43,
    drive: 'rear' as 'front' | 'rear' | 'all',
    inertia: { pitch: 1450, yaw: 1600, roll: 360 },
    airDrag: 0.355,
    downforce: { front: 0.4, rear: 0.75 }, // at 100 mph 230 kg more on the tires, that weigh nothing in a bend
    pulls: 3.2,

    // these have to fit the model in public/models/vehicles/supercar.glb
    size: { width: 1.84, height: 1.14, length: 4.32 },
    wheelbase: 2.72,
    track: { front: 1.54, rear: 1.5 },
    bodyAhead: 0.05,
    groundClearance: 0.12,
    views: {
      hood: [0, 0.98, 1.0],
      /** The driver sits in the middle, and further ahead than in other cars. */
      driver: [0, 0.94, 0.3],
      /** There is no seat beside him: he looks past his headrest. */
      back: { at: [0.17, 0.95, 0.36], turn: -3.1, down: 0.05 },
      chase: { aim: [0, 0.92, 0.1], behind: 6.2, above: 1.4 },
      mirrors: {
        inside: { at: [-0.215, 0.958, 0.535], shape: 3.7, out: 0, down: 0.012, across: 0.40, curve: Infinity, detail: 2 },
        left: { at: [0.95, 0.87, 0.83], shape: 1.8, out: 0.08, down: 0.03, across: 0.25, curve: Infinity },
        right: { at: [-0.95, 0.87, 0.83], shape: 1.8, out: 0.08, down: 0.03, across: 0.3, curve: 1.4 },
      },
    },
    bodyFriction: 0.6,

    wheels: {
      radius: 0.322, // 235/45 R17
      width: 0.235,
      mass: { front: 36, rear: 46 },
      inertia: 1.0,
      spring: 240000,
      damping: 110,
      /** Those behind are larger and wider: 315/45 R17. */
      rear: { radius: 0.357, width: 0.315, inertia: 1.75, spring: 290000, damping: 130 },
    },

    tires: {
      grip: { across: 1.27, along: 1.25 },
      nominalLoad: 3400,
      loadSensitivity: { across: 0.15, along: 0.07 },
      stiffness: { across: 22.5, along: 25 },
      stiffnessLimit: 1.7,
      peakAngle: 0.115,
      carcass: { along: 460000, across: 160000 },
      trail: 0.026,
      tread: 6,
      floats: 26,
      /** A wider tire holds as well with more on it, but swims up sooner. */
      rear: { nominalLoad: 4700, stiffness: { across: 27, along: 27 }, carcass: { along: 600000, across: 260000 }, floats: 24.5 },
    },

    suspension: {
      front: { rideFrequency: 1.75, bump: 0.36, rebound: 0.68, antiRollBar: 27000, rollCenter: 0.035, antiDive: 0.14, rollSteer: 0.03, up: 0.05, down: 0.06 },
      rear: { rideFrequency: 2.05, bump: 0.36, rebound: 0.68, antiRollBar: 6000, rollCenter: 0.075, antiDive: 0.14, rollSteer: 0.03, up: 0.055, down: 0.07 },
      knee: 0.2,
      aboveKnee: 0.6,
      stop: 160000,
      rubber: 0.03,
      metal: 9,
    },

    /** No power steering, as in the real ones of that time: heavy. */
    rim: { caster: 0.018, scrub: 0.016, lifts: 0.010, hands: 0.55, friction: 0.25, parking: 0.5, damper: [0.8, 9], returns: 2.1, road: 0.18 },

    steering: {
      maxAngle: 0.56,
      ratio: 15,
      ackermann: 0.6,
      compliance: 5.0e-6,
      wheelRate: 1.9,
      corneringLimit: 0.8,
      reversingLimit: 0.3,
      slipLimit: 1,
      slipLimitBetween: [3, 8] as [number, number],
      turnTime: { slow: 0.5, fast: 0.95 },
      returnTime: { slow: 0.35, fast: 0.45 },
      stick: { turnTime: { slow: 0.5, fast: 0.45 }, returnTime: { slow: 0.35, fast: 0.25 } },
      hurries: 1,
    },

    brakes: {
      strength: 1.75,
      front: 0.6,
      lag: 0.09,
      parking: 1900,
      hold: 0.45,
      abs: { release: 0.15, apply: 0.09, releaseRate: 15, applyRate: 6, offBelow: 1.8 },
    },

    /** 6.1 liters, twelve cylinders in a V, about 590 hp. */
    engine: {
      torque: [
        [600, 250], [1000, 365], [1500, 430], [2000, 480], [3000, 530], [4000, 580], [5000, 605], [5600, 612], [6500, 602], [7000, 588], [7400, 566], [7800, 520],
      ] as [number, number][],
      drag: [[600, 36], [1000, 40], [2000, 47], [3000, 56], [4000, 68], [5000, 84], [6500, 108], [7800, 132]] as [number, number][],
      inertia: 0.17, // hardly any flywheel: it revs like a racing engine
      idleRpm: 850,
      redline: 7500,
      limitRpm: 7700,
      limiterBand: 150,
      response: 0.045,
      /** A cable to twelve throttles. The pedal gives what the foot asks for, and little at first, or nobody could drive it slowly. */
      pedal: [[0, 0], [0.05, 0.03], [0.1, 0.06], [0.2, 0.13], [0.3, 0.21], [0.4, 0.31], [0.5, 0.43], [0.6, 0.57], [0.75, 0.78], [1, 1]] as [number, number][],
    },

    /** Six gears and a dry clutch. The game works the clutch, and shifts too unless T is on manual. */
    gearbox: {
      ratios: [3.2, 2.18, 1.7, 1.39, 1.15, 0.93],
      reverse: 3.0,
      finalDrive: 2.76,
      efficiency: 0.785,
      inertia: 0.02,
      /** A clutch that slips while the car gets going: unlike a torque converter it never gives more torque than goes in. */
      converter: {
        capacity: 0.0031,
        grip: [[0, 1], [0.8, 1], [0.9, 0.85], [0.96, 0.5], [1, 0]] as [number, number][],
        gain: [[0, 1], [1, 1]] as [number, number][],
      },
      lockUp: { fromGear: 1, aboveRpm: 1500, torque: 900, perRadian: 30, seconds: 0.25 },
      shiftUp: [[0.12, 2100], [0.25, 2500], [0.4, 3200], [0.55, 4300], [0.7, 5700], [0.85, 7000], [1, 7400]] as [number, number][],
      skips: 3,
      shiftDown: 0.62,
      shiftTime: { gentle: 0.4, quick: 0.34 },
      takesUp: 1100,
      memory: { hold: [[2500, 2.2], [4000, 1.5], [6000, 0.8]] as [number, number][], fade: 0.6 },
      descent: 0.35,
      keep: { beforeDown: 0.25, pressing: 0.35, afterDown: 3, afterUp: 0.6, further: 0.15, higher: 1.3 },
      bend: 3,
      spare: 0.7,
      lowestRpm: 1050,
      handBack: 8,
    },

    /** Real ones of that time had none of it. Here it is on at first; X switches it off. */
    stability: {
      tolerance: 0.07,
      tolerancePull: 1.5,
      toleranceShare: 0.05,
      drift: 0.085,
      tail: { gain: 9500, most: 3200 },
      nose: { gain: 3400, most: 1500 },
      letGo: { gain: 5, least: 0.15 },
      above: 5,
      possible: 0.93,
      answer: 0.07,
      traction: { slip: 0.09, speed: 0.4, brake: 700, cut: 5, most: 5, giveBack: 3 },
    },

    pedals: {
      pullAway: [[0, 0], [0.25, 0.3], [0.8, 0.6], [1.6, 1]] as [number, number][],
      cruise: [[0, 0], [0.3, 0.35], [1, 0.5], [2.4, 0.65], [3.2, 1]] as [number, number][],
      cruising: 13,
      reverse: 0.45,
      brake: [[0, 0], [0.15, 0.15], [0.45, 0.3], [0.8, 1]] as [number, number][],
      release: { throttle: 0.1, brake: 0.22 },
    },
    reversePedal: 0.3,
    reverseKey: 0.33,
    topSpeed: 103, // 230 mph
    reverseTopSpeed: 9,

    vitals: {
      tank: 23.5,
      fuel: 0.7,
      reserve: 0.05,
      heat: 118e6,
      efficiency: 0.3,
      accessories: 1400,
      odometer: 3172,
      cooling: {
        start: 190, air: 64, share: 0.27, mass: 85000, thermostat: [186, 208] as [number, number],
        radiator: { still: 24, moving: 60, fan: 170 }, fan: { on: 206, off: 197 }, most: 230,
      },
      /** Twelve cylinders with a dry sump. Estimate from sports cars of that time: 20 psi and more at idle, the valve opens below 90. */
      oil: { pressure: [[700, 21], [1500, 38], [2500, 54], [4000, 68], [7500, 76]] as [number, number][], at: 200, thicker: 0.005, most: 88 },
    },
  },

  /** What both 4x4s have beyond a car (src/vehicles/offroad). What differs between them stands under `offroad` of each. */
  offroad: {
    /**
     * The transfer case. Slower than `stands`, m/s (3 mph), the low range can go in and out. That takes so many seconds, in which the brakes hold the vehicle as if the pedal were so far down. The
     * lamp blinks for `shows` seconds at least, or nobody would see it.
     */
    transfer: { stands: 1.34, seconds: 1, brake: 0.2, shows: 0.5 },
    /** 4H goes in while driving, too: the teeth find each other when the rear axle turns no more than this share faster or slower than the front one (0.06 = 6%), besides the `transfer.meshes` of each vehicle. */
    synchro: 0.06,
    /**
     * What the computer does with the engine at a crawl. While hill descent control keeps a pace, the engine turns with the share `follows` of that, so that it neither holds the vehicle back much
     * nor pushes it. And on a hill the brakes are off altogether only when the engine pulls `spare` times as hard as the hill does.
     */
    crawl: { follows: 0.88, spare: 1.08 },
    /**
     * The rim of a wheel that comes down on rock through its tire. It can carry so many times what the wheel carries at rest. It does not spring back: for every m/s that it still moves into the
     * rock it pushes harder by the share `gives`, and on the way out softer, but never less or more than `least` and `most` times as hard as it would at rest. How stiff it is stands under `rocks`
     * of each vehicle.
     */
    rim: { carries: 25, gives: 1.5, least: 0.2, most: 1.6 },
    /** The motor of a locker takes so many seconds. */
    lockers: { seconds: 0.6 },
    /**
     * Hill descent control keeps a speed between these, m/s (1 and 8 mph). `gain` is how far it has the brake pedal down for each m/s that it is too fast, and `builds` how much further in every
     * second of that, up to `most`. Where the gears alone would be slower than that, the engine turns as fast as the pace asks for, if holding the vehicle on that hill takes more than `helps` of the
     * brake pedal (a slope of 6%). It slows down to the speed that it keeps by `slows` m/s^2. Where the wheels turn slower than the vehicle moves by the share `slides`, it lets go by so much a
     * second. It counts as working from `holds` on.
     */
    descent: { slowest: 0.45, fastest: 3.58, gain: 0.4, builds: 0.5, most: 0.7, helps: 0.04, slows: 1.2, slides: { above: 0.3, share: 0.25 }, eases: 1.5, holds: 0.02 },
    /** The pressure of the tires can be changed below this speed, m/s (5 mph). Air goes out and comes in again with so many psi a second: much quicker than in life, where it takes some minutes. */
    pressure: { below: 2.24, out: 1.5, pumps: 1 },
    /** The sway bar opens below the first speed and closes above the second, m/s (14 and 18 mph), if both wheels are as level as this, meters. Either takes so many seconds. */
    swayBar: { opens: 6.3, closes: 8, level: 0.03, seconds: 0.5 },
    /**
     * The steel underneath, SkidPlates.ts: how stiff it is, N/m, twice that where it is `hardens` meters deep; how much harder it pushes for each m/s at which it still goes in, and softer on the way
     * out, so that it does not bounce; and how friction holds it on rock, N/m and N s/m. In dirt it slides more easily, and digs in: then it is only this share as stiff.
     */
    steel: { spring: 2.5e6, hardens: 0.06, dead: 1.2, holds: 1.2e6, calms: 15000, dirt: { friction: 0.3, stiff: 0.06 } },
    /**
     * Brakes a wheel that spins in 4H and 4L, CrawlTraction.ts: one that turns so much faster than the ground passes under it, m/s, and by this share of that. The brake comes on and goes off with so
     * many N m per second, up to what `offroad.againstSpin` of the vehicle says. While no axle is locked it also takes the engine back, as the traction control of the road does: the share `cut` of its
     * torque a second for every m/s that the fastest wheel is beyond that, down to `least`, and gives back so much a second once none spins. So nobody roars up through deep holes without lockers. All of
     * it works only below the last speed, m/s.
     */
    traction: { speed: 0.25, share: 0.1, rises: 6000, falls: 4000, cut: 2, least: 0.1, givesBack: 0.5, below: 8 },
  },

  /** The SUV, a 4x4 on a frame. What has no comment here means the same, and has the same units, as under `sedan`. */
  suv: {
    mass: 2235, // 4,927 lb with a full tank and a driver
    weightOnFront: 0.52,
    centerOfMassHeight: 0.72, // it tips over at the slope at which real ones do: see docs/OFFROAD.md
    drive: 'all' as 'front' | 'rear' | 'all', // the transfer case decides which axles pull
    /** Low range of the transfer case, and how closely two sides have to turn alike before teeth find each other, rad/s. */
    transfer: { low: 2.566, meshes: 1.5 },
    /**
     * The rear axle is a beam: its springs and its bump stops sit at these shares of the track, closer together than the wheels. So one wheel can go further up, and the other further down, than both
     * together.
     */
    beams: { rear: { springs: 0.68, stops: 0.85 } },
    /** Tires that feel the ground all round: rays in each of three fans, radius of the rim, meters, and the springs of the rim and of the side wall, N/m. */
    rocks: { spokes: 11, rim: 0.235, rimSpring: 1.5e6, sideSpring: 180000 },
    offroad: {
      shape: 'suv' as 'suv' | 'open',
      modes: { highBelow: 22.4 }, // 4H goes in below 50 mph, m/s
      lockers: { axles: 1 as 1 | 2, below: 2.24, letGo: 6.7, antiLock: false }, // the rear axle has one: in below 5 mph, out above 15 mph. While it is in, the anti-lock brakes rest
      descent: { pauses: 6.7 }, // 15 mph
      pressure: { psi: { road: 32, trail: 22, sand: 15 }, softens: 6590 }, // N/m for each psi: 241,000 at 32 psi, 129,000 at 15: half as stiff with half the air
      /**
       * So hard the brakes hold a wheel that spins at a crawl, N m. The wheel on the other side can push with no more than that: enough to get over a hole on the level, but no locker. Real ones of its kind
       * do several times as much. Here it is so little that the locker is worth its name.
       */
      againstSpin: 700,
      swayBar: false, // the one in front can be let go
      pedal: [[0, 0], [0.25, 0.3], [0.5, 1.3], [0.75, 4], [1, 11.5]] as [number, number][], // in 4L the throttle asks for a pace: [how far it is down, m/s beyond creeping]
      skidPlates: 0.4, // friction of steel on rock
      fairlead: { up: 0.672, ahead: 2.33 }, // where the cable leaves the bumper: above the ground, and ahead of the middle between the axles, meters
      wades: 0.7, // meters of water (27.5 in, the sister model's manual)
      floats: 1, // share of `wading.lifts` that it feels: closed doors
      /** Radians at which the display turns yellow and red: 25 and 35 degrees of pitch, 25 and 32 of roll. */
      marks: { pitch: [0.44, 0.61] as [number, number], roll: [0.44, 0.56] as [number, number] },
    },
    inertia: { pitch: 4050, yaw: 4200, roll: 920 }, // measured on two others of its kind, and scaled
    airDrag: 0.7, // N at 1 m/s
    downforce: { front: 0, rear: 0 },
    pulls: 2.4, // m/s^2
    size: { width: 1.93, height: 1.858, length: 4.93 }, // of the model: over the flares, the rack on the roof, and from tow loop to trailer hitch
    wheelbase: 2.789, // 109.8 in
    track: { front: 1.605, rear: 1.605 }, // 63.2 in
    bodyAhead: -0.09,
    groundClearance: 0.285, // the belly half way between the axles, for 24 degrees of breakover. The axle hangs lower: 0.244 (9.6 in)
    views: {
      hood: [0, 1.42, 1.25],
      driver: [0.38, 1.49, 0],
      back: { at: [0.08, 1.52, 0.06], turn: -3.1, down: 0.07 },
      chase: { aim: [0, 1.35, 0.1], behind: 7.2, above: 1.9 },
      mirrors: {
        inside: { at: [0, 1.58, 0.42], shape: 3.6, out: 0, down: 0.03, across: 0.43, curve: Infinity, detail: 2 },
        left: { at: [1.03, 1.3, 0.52], shape: 1.2, out: 0.09, down: 0.05, across: 0.25, curve: Infinity },
        right: { at: [-1.03, 1.3, 0.52], shape: 1.2, out: 0.13, down: 0.06, across: 0.34, curve: 1.4 },
      },
    },
    bodyFriction: 0.5, // paint and plastic. The steel underneath has its own: `offroad.skidPlates`
    wheels: {
      radius: 0.401, // P265/70R17, 31.6 in
      width: 0.265, // 10.4 in
      mass: { front: 62, rear: 90 }, // tire and rim 31, brake 14, the rest are links, or half of the beam
      inertia: 3.0, // kg m^2, tire, rim and disc together
      spring: 241000, // at 32 psi
      damping: 140, // N s/m
    },
    tires: {
      grip: { across: 1.0, along: 1.0 }, // all-terrain. Tuned to 0.71 to 0.76 g and 127 to 134 ft from 60
      nominalLoad: 5500, // N: what each carries at rest
      loadSensitivity: { across: 0.16, along: 0.08 },
      stiffness: { across: 13.5, along: 15 }, // high side walls and soft blocks of tread: three quarters of the sedan's
      stiffnessLimit: 1.7,
      peakAngle: 0.155, // 9 degrees
      carcass: { along: 380000, across: 120000 }, // N/m
      trail: 0.036, // meters
      tread: 10, // millimeters. 12 to 13/32 in when new
      floats: 27, // m/s, with 32 psi
      /** How much better or worse they hold than a car's tires, by the kind of ground. What is not named is 1. */
      suits: { gravel: 1.1, dirt: 1.18, grass: 1.1, sand: 0.86, rock: 1.2 },
      /**
       * What the air in them changes. On firm ground they roll `harder` than a car's, by a share of the load. With only a share of the air for the road left, the footprint is longer, that share to the
       * power of -`longer`, and the answer to the steering softer, to the power of `stiffness`. They `grip` better by these shares of what has been let out. Ground that gives way holds them back with a
       * share of the load: [psi, share].
       */
      air: {
        harder: 0.003, longer: 0.4, stiffness: 0.45,
        grip: { asphalt: -0.05, concrete: -0.05, packed: 0.1, gravel: 0.06, dirt: 0.06, grass: 0.06, rock: 0.16 },
        sinks: { sand: [[12, 0.125], [15, 0.155], [18, 0.2], [20, 0.24], [25, 0.27], [32, 0.3]] as [number, number][] },
      },
    },
    suspension: {
      front: {
        rideFrequency: 1.14, // 170 lb/in at the wheel
        bump: 0.26, rebound: 0.5, // shares of critical damping
        antiRollBar: 21000, // N/m. It leans 7 degrees per g: these lean a lot
        rollCenter: 0.11, antiDive: 0.14, rollSteer: 0.07, // meters above the road; shares
        up: 0.09, down: 0.11, // meters: 7.9 in together
      },
      rear: {
        rideFrequency: 1.12, // 150 lb/in
        bump: 0.28, rebound: 0.55,
        antiRollBar: 2650, // a thin one
        rollCenter: 0.42, // the height of the side rod
        antiDive: 0.25, rollSteer: 0.04,
        up: 0.1, down: 0.14, // 9.4 in together
      },
      knee: 0.25, aboveKnee: 0.55, // m/s; share
      stop: 110000, rubber: 0.045, metal: 9, // N/m; meters; times stiffer
    },
    rim: { caster: 0.019, scrub: 0.012, lifts: 0.01, hands: 0.235, friction: 0.3, parking: 0.35, damper: [0.7, 5], returns: 1.9, road: 0.15, loose: 0.45 }, // gives about as many N m as the sedan. Of the shaking of loose ground `loose` comes through, 0 to 1
    steering: {
      maxAngle: 0.63, // turning circle 37.5 ft
      ratio: 17.5,
      ackermann: 0.6, compliance: 3e-6, wheelRate: 1.5, // share; radians per newton; rad/s
      corneringLimit: 0.8, reversingLimit: 0.3, slipLimit: 1.05, slipLimitBetween: [3, 8] as [number, number],
      turnTime: { slow: 0.6, fast: 0.95 }, returnTime: { slow: 0.4, fast: 0.5 },
      stick: { turnTime: { slow: 0.5, fast: 0.4 }, returnTime: { slow: 0.35, fast: 0.25 } },
      hurries: 1,
    },
    brakes: {
      strength: 1.45, front: 0.7, lag: 0.14, // discs of 13.3 and 12.3 in; a long soft pedal
      parking: 2600, hold: 0.45, // N m on each rear wheel; how far down
      abs: { release: 0.18, apply: 0.1, releaseRate: 14, applyRate: 5, offBelow: 1.8, loose: 1.7 }, // on loose ground a wheel may turn `loose` times as much slower: the heap in front of it helps to stop
    },
    /** 4.0 liters, six cylinders in a V, 270 hp at 5,600 rpm, 377 N m at 4,400. */
    engine: {
      torque: [ // the two published points are exact, the rest is the usual shape of such an engine
        [600, 190], [1000, 262], [1500, 300], [2000, 322], [2500, 338], [3000, 350], [3500, 362], [4000, 373], [4400, 377], [5000, 365], [5600, 343], [6000, 315], [6400, 270],
      ] as [number, number][],
      drag: [[600, 30], [1000, 34], [2000, 40], [3000, 47], [4000, 57], [5000, 70], [6200, 88]] as [number, number][], // the sedan's, by displacement
      inertia: 0.28, idleRpm: 680, redline: 5900, limitRpm: 6100, limiterBand: 150, response: 0.1,
      pedal: [[0, 0], [0.04, 0.05], [0.1, 0.1], [0.15, 0.16], [0.2, 0.25], [0.3, 0.38], [0.4, 0.6], [0.5, 0.82], [0.6, 0.92], [1, 1]] as [number, number][],
    },
    gearbox: {
      ratios: [3.52, 2.042, 1.4, 1.0, 0.716], reverse: 3.224, finalDrive: 3.727,
      efficiency: 0.88, inertia: 0.07,
      converter: {
        capacity: 0.0058, // the engine turns at 2,250 rpm at most while the wheels stand
        grip: [[0, 1], [0.5, 0.91], [0.6, 0.87], [0.7, 0.81], [0.8, 0.71], [0.87, 0.57], [0.92, 0.4], [0.94, 0.31], [0.96, 0.17], [0.97, 0.06], [1, 0]] as [number, number][],
        gain: [[0, 1.86], [0.5, 1.38], [0.6, 1.28], [0.7, 1.19], [0.8, 1.11], [0.87, 1.05], [0.93, 1], [1, 1]] as [number, number][],
      },
      lockUp: { fromGear: 3, aboveRpm: 1150, torque: 480, perRadian: 32, seconds: 0.5 },
      shiftUp: [[0.12, 1500], [0.25, 1750], [0.35, 2100], [0.45, 2700], [0.55, 3400], [0.65, 4100], [1, 5600]] as [number, number][],
      skips: 3, shiftDown: 0.74,
      shiftTime: { gentle: 0.55, quick: 0.42 }, takesUp: 700, // an unhurried one
      memory: { hold: [[2000, 2.2], [3000, 1.2], [4500, 0.4]] as [number, number][], fade: 0.4 },
      descent: 0.35,
      keep: { beforeDown: 0.3, pressing: 0.4, afterDown: 3, afterUp: 0.5, further: 0.15, higher: 1.3 },
      bend: 2.2, spare: 0.72, lowestRpm: 950, handBack: 8,
    },
    stability: {
      tolerance: 0.08, tolerancePull: 1.6, toleranceShare: 0.06, drift: 0.09,
      tail: { gain: 14000, most: 4200 }, nose: { gain: 5200, most: 2000 }, letGo: { gain: 5, least: 0.15 },
      above: 5, possible: 0.9, answer: 0.13,
      traction: { slip: 0.08, speed: 0.4, brake: 1400, cut: 3, most: 4, giveBack: 2 },
    },
    pedals: {
      pullAway: [[0, 0], [0.25, 0.35], [1, 1]] as [number, number][],
      cruise: [[0, 0], [0.3, 0.4], [0.8, 0.5], [3, 0.55], [3.8, 1]] as [number, number][],
      cruising: 13, reverse: 0.3,
      crawl: { way: [[0, 0], [0.25, 0.25], [0.8, 0.42], [4, 0.55], [7, 1]], release: 0.4 } as Crawl, // in 4L, where it asks for a pace: [seconds, how far down], and seconds back up
      brake: [[0, 0], [0.15, 0.15], [0.45, 0.3], [0.8, 1]] as [number, number][],
      release: { throttle: 0.12, brake: 0.25 },
    },
    reversePedal: 0.3, reverseKey: 0.33,
    topSpeed: 51, // 114 mph: no more is allowed
    reverseTopSpeed: 9, // 20 mph
    vitals: {
      tank: 23, // gallons
      fuel: 0.8, reserve: 0.05, heat: 118e6, efficiency: 0.3, accessories: 1500, odometer: 11204,
      cooling: {
        start: 192, air: 64, share: 0.27, mass: 85000, thermostat: [188, 212] as [number, number],
        radiator: { still: 20, moving: 38, fan: 150 }, fan: { on: 208, off: 198 }, most: 230,
      },
    },
  },

  /** The open 4x4: short, two beam axles. What has no comment here means the same, and has the same units, as under `suv` and `sedan`. */
  open4x4: {
    mass: 1965, // 4,332 lb with a full tank and a driver
    weightOnFront: 0.51,
    centerOfMassHeight: 0.745,
    drive: 'all' as 'front' | 'rear' | 'all', // the transfer case decides which axles pull
    /** Low range of the transfer case, and how closely two sides have to turn alike before teeth find each other, rad/s. */
    transfer: { low: 4.0, meshes: 1.5 },
    /** Both axles are beams, with springs and bump stops at these shares of the track: one wheel can go further up, and the other further down, than both together. */
    beams: { front: { springs: 0.62, stops: 0.8 }, rear: { springs: 0.68, stops: 0.84 } },
    /** Tires that feel the ground all round: rays in each of three fans, radius of the rim, meters, and the springs of the rim and of the side wall, N/m. */
    rocks: { spokes: 11, rim: 0.235, rimSpring: 1.5e6, sideSpring: 180000 },
    offroad: {
      shape: 'open' as 'suv' | 'open',
      modes: { highBelow: 20.1 }, // m/s: 45 mph
      lockers: { axles: 2 as 1 | 2, below: 4.47, letGo: 13.4, antiLock: true }, // both axles have one: in below 10 mph, out above 30 mph
      descent: { pauses: 8.9 }, // m/s: 20 mph
      pressure: { psi: { road: 37, trail: 22, sand: 15 }, softens: 7000 }, // 288,000 N/m at 37 psi, 134,000 at 15
      againstSpin: 300, // N m: its kind relies on lockers
      swayBar: true,
      pedal: [[0, 0], [0.25, 0.3], [0.5, 1.1], [0.75, 3.6], [1, 11.5]] as [number, number][],
      skidPlates: 0.4, // friction
      fairlead: { up: 0.638, ahead: 1.975 }, // meters
      wades: 0.76, // meters: 30 in
      floats: 0.5, // estimate: the water gets in
      marks: { pitch: [0.44, 0.61] as [number, number], roll: [0.44, 0.56] as [number, number] },
    },
    inertia: { pitch: 2950, yaw: 3150, roll: 820 }, // measured on four others of its kind, and scaled
    airDrag: 0.86, // N at 1 m/s. High, without a top, and on large tires
    downforce: { front: 0, rear: 0 },
    pulls: 2.5, // m/s^2
    size: { width: 1.88, height: 1.868, length: 4.27 }, // the model with its spare wheel and the winch in front. Real ones: 73.8, 73.6, 166.8 in
    wheelbase: 2.46, // 96.8 in
    track: { front: 1.598, rear: 1.598 }, // 62.9 in
    bodyAhead: -0.126, // overhang 0.78 m in front, 1.03 behind, spare wheel included
    groundClearance: 0.29, // the belly, for 27.8 degrees of breakover. The axles hang lower: 0.274 (10.8 in)
    views: {
      hood: [0, 1.42, 0.84],
      driver: [0.36, 1.53, -0.11], // higher than in a car: one sits upright on a seat 30 cm above a floor that is half a meter above the road
      back: { at: [0.08, 1.56, -0.08], turn: -3.1, down: 0.08 }, // between the headrests, over the spare wheel
      chase: { aim: [0, 1.35, -0.05], behind: 6.4, above: 1.9 },
      mirrors: {
        inside: { at: [0, 1.648, 0.345], shape: 3.5, out: 0, down: 0.03, across: 0.43, curve: Infinity, detail: 2 },
        left: { at: [0.985, 1.285, 0.60], shape: 1.2, out: 0.09, down: 0.05, across: 0.24, curve: Infinity },
        right: { at: [-1.0, 1.285, 0.455], shape: 1.2, out: 0.13, down: 0.06, across: 0.34, curve: 1.4 },
      },
    },
    bodyFriction: 0.5,
    wheels: {
      radius: 0.416, // LT285/70R17, 32.8 in
      width: 0.285, // 11.2 in
      mass: { front: 125, rear: 112 }, // tire 23, rim 11, brake 17, the rest is half of a beam
      inertia: 3.9, // kg m^2
      spring: 288000, // at 37 psi
      damping: 160, // N s/m
    },
    tires: {
      grip: { across: 0.89, along: 0.88 }, // tuned to 0.68 g and 203 to 212 ft from 70: these tires are poor on asphalt
      nominalLoad: 5000, // N
      loadSensitivity: { across: 0.15, along: 0.08 },
      stiffness: { across: 11.5, along: 13 },
      stiffnessLimit: 1.8,
      peakAngle: 0.175, // 10 degrees
      carcass: { along: 360000, across: 110000 }, // N/m
      trail: 0.04, // meters
      tread: 12, // millimeters: 15/32 in
      floats: 28, // m/s, with 37 psi
      suits: { packed: 1.1, gravel: 1.2, dirt: 1.2, grass: 1.25, sand: 0.98, rock: 1.35 },
      air: {
        harder: 0.004, longer: 0.4, stiffness: 0.45,
        grip: { asphalt: -0.05, concrete: -0.05, packed: 0.1, gravel: 0.06, dirt: 0.06, grass: 0.06, rock: 0.16 },
        sinks: { sand: [[12, 0.1], [15, 0.13], [18, 0.17], [20, 0.2], [25, 0.22], [37, 0.25]] as [number, number][] },
      },
    },
    suspension: {
      front: {
        rideFrequency: 1.05, // 123 to 125 lb/in
        bump: 0.3, rebound: 0.55, // shares of critical damping
        antiRollBar: 15700, // N/m. It leans 5 degrees per g with it. Let go on a trail it is nothing
        rollCenter: 0.45, // meters above the road: the height of the track bar
        antiDive: 0.16, rollSteer: 0.03,
        up: 0.12, down: 0.16, // meters. Tuned to a ramp travel index of about 900 with the bar let go
      },
      rear: {
        rideFrequency: 1.24, // 172 to 174 lb/in
        bump: 0.3, rebound: 0.58, antiRollBar: 1350, rollCenter: 0.5, antiDive: 0.25, rollSteer: 0.03, up: 0.12, down: 0.16,
      },
      knee: 0.25, aboveKnee: 0.55, // m/s; share
      stop: 110000, rubber: 0.05, metal: 9, // N/m; meters; times stiffer
    },
    rim: { caster: 0.022, scrub: 0.016, lifts: 0.01, hands: 0.225, friction: 0.35, parking: 0.35, damper: [0.9, 6], returns: 2.0, road: 0.17, loose: 0.45 },
    steering: {
      maxAngle: 0.62, // turning circle 34.4 ft
      ratio: 17.4, // 3.5 turns from lock to lock
      ackermann: 0.6, compliance: 4e-6, wheelRate: 1.5, // share; radians per newton; rad/s
      corneringLimit: 0.78, reversingLimit: 0.3, slipLimit: 1.05, slipLimitBetween: [3, 8] as [number, number],
      turnTime: { slow: 0.6, fast: 0.95 }, returnTime: { slow: 0.4, fast: 0.5 },
      stick: { turnTime: { slow: 0.5, fast: 0.4 }, returnTime: { slow: 0.35, fast: 0.25 } },
      hurries: 1,
    },
    brakes: {
      strength: 1.3, front: 0.68, lag: 0.14, // discs of 330 x 28 and 342 x 14 mm
      parking: 2400, hold: 0.45, // N m on each rear wheel; how far down
      abs: { release: 0.18, apply: 0.1, releaseRate: 14, applyRate: 5, offBelow: 1.8, loose: 1.7 },
    },
    /** 3.6 liters, six cylinders in a V, 285 hp at 6,400 rpm, 353 N m at 4,800; 90% of that from 1,800 to 6,400. */
    engine: {
      torque: [
        [700, 200], [1000, 262], [1500, 302], [1800, 318], [2500, 327], [3000, 333], [3500, 340], [4000, 347], [4400, 352], [4800, 353], [5200, 350], [5800, 337], [6400, 317], [6700, 300],
      ] as [number, number][],
      drag: [[700, 25], [1000, 28], [2000, 34], [3000, 41], [4000, 50], [5000, 62], [6700, 86]] as [number, number][],
      inertia: 0.24, idleRpm: 700, redline: 6500, limitRpm: 6600, limiterBand: 150, response: 0.09,
      pedal: [[0, 0], [0.04, 0.05], [0.1, 0.1], [0.15, 0.17], [0.2, 0.27], [0.3, 0.42], [0.4, 0.66], [0.5, 0.86], [0.6, 0.94], [1, 1]] as [number, number][],
    },
    gearbox: {
      ratios: [4.71, 3.13, 2.1, 1.67, 1.28, 1.0, 0.84, 0.67], reverse: 3.3, finalDrive: 4.1,
      efficiency: 0.82, inertia: 0.05,
      converter: {
        capacity: 0.0049, // the engine turns at 2,450 rpm at most while the wheels stand
        grip: [[0, 1], [0.5, 0.91], [0.6, 0.87], [0.7, 0.81], [0.8, 0.71], [0.87, 0.57], [0.92, 0.4], [0.94, 0.31], [0.96, 0.17], [0.97, 0.06], [1, 0]] as [number, number][],
        gain: [[0, 1.86], [0.5, 1.38], [0.6, 1.28], [0.7, 1.19], [0.8, 1.11], [0.87, 1.05], [0.93, 1], [1, 1]] as [number, number][],
      },
      lockUp: { fromGear: 2, aboveRpm: 1100, torque: 450, perRadian: 32, seconds: 0.35 },
      shiftUp: [[0.12, 1450], [0.25, 1650], [0.35, 2000], [0.45, 2600], [0.55, 3400], [0.65, 4200], [1, 6350]] as [number, number][],
      skips: 4, shiftDown: 0.75, shiftTime: { gentle: 0.35, quick: 0.25 }, takesUp: 800,
      memory: { hold: [[2000, 2.2], [3000, 1.2], [4500, 0.4]] as [number, number][], fade: 0.4 },
      descent: 0.35,
      keep: { beforeDown: 0.3, pressing: 0.4, afterDown: 3, afterUp: 0.5, further: 0.15, higher: 1.3 },
      bend: 2.2, spare: 0.72, lowestRpm: 950, handBack: 8,
    },
    stability: {
      tolerance: 0.08, tolerancePull: 1.6, toleranceShare: 0.06, drift: 0.09,
      tail: { gain: 11000, most: 3600 }, nose: { gain: 4200, most: 1800 }, letGo: { gain: 5, least: 0.15 },
      above: 5, possible: 0.9, answer: 0.13,
      traction: { slip: 0.08, speed: 0.4, brake: 1400, cut: 3, most: 4, giveBack: 2 },
    },
    pedals: {
      pullAway: [[0, 0], [0.25, 0.35], [1, 1]] as [number, number][],
      cruise: [[0, 0], [0.3, 0.4], [0.8, 0.5], [3, 0.55], [3.8, 1]] as [number, number][],
      cruising: 13, reverse: 0.3,
      crawl: { way: [[0, 0], [0.25, 0.2], [1.5, 0.35], [4, 0.55], [7, 1]], release: 0.4 } as Crawl,
      brake: [[0, 0], [0.15, 0.15], [0.45, 0.3], [0.8, 1]] as [number, number][],
      release: { throttle: 0.12, brake: 0.25 },
    },
    reversePedal: 0.3, reverseKey: 0.33,
    topSpeed: 44.5, // 99 mph: no more is allowed, for the sake of its tires
    reverseTopSpeed: 9, // 20 mph
    vitals: {
      tank: 18.5, // gallons
      fuel: 0.8, reserve: 0.05, heat: 118e6, efficiency: 0.3, accessories: 1500, odometer: 11204,
      cooling: {
        start: 192, air: 64, share: 0.27, mass: 85000, thermostat: [188, 212] as [number, number],
        radiator: { still: 20, moving: 38, fan: 150 }, fan: { on: 208, off: 198 }, most: 230,
      },
    },
  },

  /**
   * The semi truck: a tractor with a sleeper and three axles. After changing something, `npm run measure -- truck` puts it through
   * its tests and compares it with real trucks. docs/TRUCK.md says which number to turn for which effect. What has no comment here
   * means the same as under `sedan`.
   */
  truck: {
    /** Without a trailer, with driver and fuel. 9,300 kg is 20,500 lb. */
    mass: 9300,
    /** Share of that on the front axle. */
    weightOnFront: 0.54,
    centerOfMassHeight: 0.87,
    inertia: { pitch: 49800, yaw: 50600, roll: 9100 },
    /** Newtons of air drag at 1 m/s, without a trailer. The trailer has its own. */
    airDrag: 2.7,

    // these have to fit the model in public/models/vehicles/tractor.glb
    size: { width: 2.44, height: 3.98, length: 8.65 },
    /** From the front axle to the middle between the two rear axles, and from one of those to the other. */
    wheelbase: 5.89,
    tandem: 1.32,
    /** Between the middles of the front tires, and between the middles of the pairs of rear tires. */
    track: { front: 2.04, rear: 1.86 },
    /** The plate that carries the trailer: ahead of the middle between the rear axles, and its height. */
    fifthWheel: { ahead: 0.28, height: 1.19 },
    /**
     * Front of the bumper ahead of the front axle; behind that axle the windshield, the back of the sleeper and the end of the frame.
     * The panels under the doors stand out a little: how wide the truck is there, and how high they reach.
     */
    bodywork: { nose: 1.28, windshield: 0.35, cabBack: 3.55, end: 7.37, hood: 1.9, frameTop: 1.02, clearance: 0.3, panels: { width: 2.58, top: 0.6 } },
    bodyFriction: 0.5,
    /**
     * Whatever stands fast, like a wall, a tree or the end of a guardrail, throws tractor and trailer back at no more than this share of the speed at which they hit it, and never faster than
     * `most`, m/s (2 mph). The tractor may get to twice that while the two fold up. Metal that crumples gives hardly anything back.
     */
    thrownBack: { share: 0.08, most: 1 },
    /** Where the cameras are: meters to the left, up from the road, and ahead of the kingpin. */
    views: {
      /** Low over the hood, just ahead of the windshield, and how far it looks down from there, radians. */
      hood: [0, 2.28, 5.36],
      hoodDown: 0.095,
      driver: [0.6, 2.45, 4.35],
      /** There is no rear window, so the driver looks back out of the side window, along the trailer. */
      back: { at: [1.55, 2.38, 4.42], turn: 3.02, down: 0.12 },
      /** On the start screen: where the camera stands, and what it looks at. */
      portrait: { from: [4.4, 1.7, 15], aim: [-0.75, 2, 4] },
      /** The camera behind the tractor alone, as for the car. */
      chase: { aim: [0, 3, 2.5], behind: 12.3, above: 2.8 },
      /**
       * With the trailer on, that camera hangs this far behind the end of the trailer and above the road there, and looks down this
       * steeply (radians). Backing up, `backing` is added to all three, with a trailer or without, so that you see where the tail goes.
       */
      chaseTrailer: { behind: 11, above: 9.2, down: 0.3, backing: { behind: 3.5, above: 3, down: 0.2 } },
      /**
       * What the mirrors on the doors show, on their glass and on the screen: a tall flat one, and a wide-angle one below it. This is the
       * left side; the right one is the same the other way round. `out` is how far they look away from the trailer, `down` how far down to
       * the road, and `across` how much they show from one side to the other, all in radians. `shape` is the width of the picture compared
       * with its height. It is taken from the middle of the glass in the model, or from `at` if the model has no such glass.
       *
       * On purpose the flat ones show two to four times as much as real glass of that size would, because nobody can lean over here to see more.
       */
      mirrors: {
        flat: { at: [1.42, 2.23, 5.05], shape: 0.45, out: 0.09, down: 0.115, across: 0.31 },
        wide: { at: [1.42, 1.99, 5.05], shape: 1, out: 0.42, down: 0.3, across: 1.05 },
      },
    },

    wheels: {
      radius: 0.508, // tire size 295/75 R22.5
      width: 0.28,
      /** Distance between the middles of the two tires of a pair. */
      dual: 0.34,
      /** What bounces at one end of an axle, kg, and how hard it is to spin up, kg m^2. */
      mass: { front: 270, rear: 520 },
      inertia: { front: 14.6, rear: 28.4 },
      /** One tire as a spring, N/m, and N s/m. */
      spring: { front: 928000, rear: 788000 },
      damping: 800,
    },

    tires: {
      grip: { across: 0.82, along: 0.83 },
      nominalLoad: 25000,
      loadSensitivity: { across: 0.22, along: 0.08 },
      stiffness: { across: 7.2, along: 9 },
      stiffnessLimit: 2.58,
      peakAngle: 0.22,
      /** A truck tire that locks keeps less of its grip than a car's: this share of what `slide` says for the ground. */
      sliding: 0.9,
      /** The lugs of the drive tires cost some grip and some stiffness. */
      drive: { grip: 0.91, stiffness: 0.93 },
      carcass: { along: 800000, across: 200000 },
      trail: 0.045,
      /** Truck tires roll more easily than car tires: this is taken off `rolling` of the ground. */
      easier: 0.0025,
      tread: 10,
      /** 40 m/s is 90 mph. The rear tires of an empty truck carry a quarter of `nominalLoad`, and float at 69. */
      floats: 40,
    },

    suspension: {
      front: {
        /** One spring, N/m, and how hard it is to lean the whole axle's springs over, N m per radian. */
        spring: 240000,
        rollStiffness: 52000,
        /** N m s/rad for the axle: what links and frame swallow when the body rocks from side to side. */
        rollDamping: 3000,
        /** N s/m, pushed up and dropping back. */
        bump: 7000,
        rebound: 14000,
        rollCenter: 0.49,
        antiDive: 0.02,
        rollSteer: 0.04,
        up: 0.09,
        down: 0.13,
      },
      rear: { spring: 300000, rollStiffness: 800000, rollDamping: 40000, bump: 8000, rebound: 16000, rollCenter: 0.76, antiDive: 0.03, rollSteer: -0.05, up: 0.085, down: 0.1 },
      /**
       * Air springs behind and on the trailer: seconds until the height is right again after the weight has changed (`level`), and until
       * both axles push alike (`share`). `spring` holds for a wheel that carries `usual` newtons. With less on it the spring is softer,
       * but not in proportion, because the air outside counts like `outside` newtons.
       */
      air: { level: 6, share: 0.6, outside: 12000, usual: 37800 },
      knee: 0.2,
      aboveKnee: 0.6,
      stop: 1500000,
      rubber: 0.04,
      metal: 6,
    },

    /** Everything happens more slowly than in the car: a big wheel, 19 turns of it for one of the front wheels. */
    /** What the driver feels in the steering wheel: see SteeringFeel.ts. A large wheel with much power steering: slow, heavy with friction, and little of the road. */
    rim: { caster: 0.035, scrub: 0.02, lifts: 0.012, hands: 0.055, friction: 0.5, parking: 0.4, damper: [1, 4], returns: 2.4, road: 0.12 },

    steering: {
      maxAngle: 0.76,
      ratio: 19.3,
      ackermann: 0.8,
      compliance: 8e-7,
      wheelRate: 0.55,
      corneringLimit: 0.48,
      /**
       * A key that stays down turns the wheel further: once it is `from` of the way over, up to the share `limit` within so many seconds,
       * for the empty truck and the full one. That can tip the full truck over, so it only fades in between 27 and 38 mph (m/s here). With
       * 0.95 the empty one would tip over too. A stick has to be held almost at its end for that, `fromStick`: a thumb that rests at 80% does
       * not ask for more.
       */
      insists: { from: 0.6, fromStick: 0.9, limit: { empty: 0.8, full: 0.95 }, seconds: 0.6, between: [12, 17] as [number, number] },
      reversingLimit: 0.3,
      slipLimit: 1.05,
      slipLimitBetween: [3, 8] as [number, number],
      turnTime: { slow: 1.1, fast: 1.5 },
      returnTime: { slow: 0.7, fast: 0.7 },
      stick: { turnTime: { slow: 1.1, fast: 0.8 }, returnTime: { slow: 0.7, fast: 0.45 } },
      /** Quicker than one and a half times makes the truck hard to keep in its lane. */
      hurries: 0.5,
    },

    /** 15 liters, six cylinders in line, rated at 450 hp; its best is 470 hp at 1,600 rpm. */
    engine: {
      /** Torque with the pedal on the floor and the turbocharger at work: [rpm, N m]. */
      torque: [
        [600, 1408], [700, 1450], [800, 1588], [900, 1637], [966, 1736], [1050, 2009], [1100, 2119], [1200, 2130], [1400, 2164], [1500, 2150],
        [1600, 2090], [1700, 1965], [1800, 1845], [1900, 1679], [2000, 1430], [2100, 1257], [2300, 1000],
      ] as [number, number][],
      /** Torque it takes to turn it without fuel. */
      drag: [[600, 149], [800, 181], [1000, 187], [1200, 204], [1400, 248], [1600, 307], [1800, 365], [2000, 404], [2300, 450]] as [number, number][],
      /** What the engine brake adds to that on its highest step, and what the lower steps are of it. */
      brake: [[1000, 560], [1100, 777], [1300, 1467], [1500, 1731], [1700, 1734], [1900, 1674], [2100, 1584], [2300, 1482]] as [number, number][],
      steps: [0.33, 0.67, 1],
      /** Seconds until it holds back in full, and the engine speed below which it lets go. */
      brakeLag: 0.35,
      brakeFrom: 1000,
      /** On loose ground it lets go while a driven wheel turns slower than it rolls by this share, and for so many seconds after that. */
      brakeSlides: { share: 0.1, seconds: 0.5 },
      /** Flywheel effect, kg m^2. */
      inertia: 4.17,
      idleRpm: 650,
      /** Here the red zone starts and the governor takes the fuel away; at `limitRpm` there is none left. */
      redline: 2100,
      limitRpm: 2170,
      /** Half-life of its answer to the pedal, seconds. */
      response: 0.08,
      /**
       * Turbo lag: without the turbocharger it gives this share of its torque. The rest builds up by so much per second,
       * depending on the engine speed: [rpm, 1/s], and is lost again as fast as `falls` when the foot comes off.
       */
      boost: { atOnce: 0.38, builds: [[900, 0.1], [1000, 0.14], [1200, 0.25], [1400, 0.37], [1600, 0.55], [1800, 0.7]] as [number, number][], falls: 0.5 },
    },

    /** Ten forward gears without a torque converter. */
    gearbox: {
      /** Turns of the engine for one turn of the wheels, before the final drive. */
      ratios: [12.69, 9.29, 6.75, 4.9, 3.62, 2.59, 1.9, 1.38, 1, 0.74],
      reverse: 13.75,
      finalDrive: 3.55,
      /** Share of the engine's torque that reaches the wheels. */
      efficiency: 0.945,
      inertia: 1,
      /**
       * The clutch holds `most` N m. Pulling away it slips so that the engine stays at `bites` rpm, with the foot off and with the pedal
       * down. With the foot off it pulls gently, with `creep` N m. Below `opens` rpm it opens, so that the engine does not stall.
       */
      clutch: { most: 2700, perRadian: 600, bites: [600, 1000] as [number, number], creep: 700, opens: 560 },
      /** Seconds for taking the pull off, at least without a gear, and for bringing the pull back. */
      change: { off: 0.3, out: 0.4, on: 0.4 },
      /**
       * It pulls away in the highest gear, up to `highest`, that does not heat the clutch by more than `heat` joules and in which
       * `share` of the torque still speeds the truck up by `gain` m/s^2. Full on a hill that is 1st, empty 3rd.
       */
      start: { highest: 4, heat: 55000, share: 0.5, gain: 0.3 },
      /**
       * The automatic changes up above the engine speed in `up` and down below the one in `down`: [pedal, rpm]. Going down it takes the
       * lowest gear in which the engine stays below the speed in `downTo`.
       */
      up: [[0, 1300], [0.3, 1400], [0.6, 1500], [1, 1700]] as [number, number][],
      /** While a hill pushes the truck it holds on to its gear up to this speed, rpm, because it will have to hold the truck back next. */
      upDownhill: 2050,
      down: [[0, 950], [0.5, 1050], [1, 1200]] as [number, number][],
      downTo: [[0, 1350], [0.5, 1500], [1, 1700]] as [number, number][],
      /**
       * With the engine brake at work, and if the driver brakes as well, it goes down a gear below `brakingFrom` rpm, to the lowest one
       * that stays below `brakingTo`. Without a foot on the pedals it keeps about the speed at which the driver let go of them: it takes
       * the highest gear in which the engine brake holds the truck on the hill at no more than `brakingOver` times that speed.
       */
      brakingTo: 2000,
      brakingFrom: 1450,
      brakingOver: 1.1,
      /**
       * It only goes up if the engine then turns at least this fast, rpm, and can hold the speed with `spare` of its torque. With the engine
       * at its highest speed `leastAtTop` is enough: on a steep hill the truck loses so much speed while the gear is changed that it would
       * howl on in 1st gear otherwise.
       */
      least: 1150,
      leastAtTop: 800,
      spare: 0.92,
      /** It keeps a gear for so many seconds, and in a bend with more sideways pull than this, m/s^2. */
      keep: 1.2,
      bend: 2.2,
      /** By hand: below and above these engine speeds it changes down or up by itself, so that the engine neither stalls nor breaks. */
      lowestRpm: 750,
      highestRpm: 2300,
    },

    /** Pressures in psi, as on the gauges. */
    brakes: {
      /** What the pedal asks for: [how far it is down, 0 to 1, psi]. Most of its way is for gentle braking, and the last bit is everything. */
      pedal: [[0, 0], [0.03, 4], [0.47, 17], [0.77, 29], [0.89, 35], [0.96, 48], [1, 125]] as [number, number][],
      /** Half-lives with which the valve under the pedal opens and closes, seconds. */
      valve: { opens: 0.076, closes: 0.042 },
      /** How hard the shoes press: [psi in the chamber, psi that count]. The first few only bring them to the drum. */
      press: [[6.5, 0], [12, 9.6], [130, 127.6]] as [number, number][],
      /** At 60 mph a drum brake holds less than at walking pace, by this share. */
      speedLoss: 0.33,
      /**
       * The brakes of the front axle, of the drive axles and of the trailer. `torque`: N m that one brake holds for every psi. `wait`:
       * seconds until the air arrives at all; `fill` and `empty`: half-lives with which the chamber fills and empties. `heat`: joules that
       * warm a drum by one degree Celsius; `cooling`: watts it gives off for every degree, standing, and more for every m/s. `shares`: no
       * two brakes pull alike. `springs`: which of them have parking springs.
       */
      lines: {
        front: { torque: 182, wait: 0.02, fill: 0.104, empty: 0.118, heat: 24000, cooling: { still: 9, moving: 0.55 }, shares: [1, 1], springs: [false, false] },
        drive: { torque: 245, wait: 0.06, fill: 0.139, empty: 0.139, heat: 42000, cooling: { still: 13, moving: 0.7 }, shares: [0.96, 0.92, 1.05, 1], springs: [true, true, false, false] },
        trailer: { torque: 211, wait: 0.2, fill: 0.139, empty: 0.194, heat: 42000, cooling: { still: 15.5, moving: 0.65 }, shares: [0.95, 0.9, 1.25, 1.1], springs: [true, true, true, true] },
      },
      /**
       * Liters: the tanks, and what one brake chamber and one parking spring take. `trailerFills`: the trailer's tank fills up from the
       * tractor's with this half-life, seconds.
       */
      tanks: { front: 38, drive: 58, trailer: 47, chamber: 0.9, spring: 1.67, trailerFills: 2.5 },
      /** Liters of air for each turn of the engine. It pumps from `on` psi up to `off`. */
      compressor: { liters: 0.27, on: 100, off: 125 },
      /** The warning lamp comes on below this, psi. */
      warning: 60,
      /**
       * The parking springs press like `press` psi of the pedal, and are off from `off` psi on. When the tanks fall below `pops` they come
       * on by themselves. They stay on until there is `ready` psi again and a pedal is pressed anew. Letting them go takes some of that air, so
       * this has to be a little above the warning.
       */
      parking: { press: 47.6, off: 64, empty: 0.12, fill: 0.3, pops: 35, ready: 65 },
      /** How far down the pedal is held when the truck stands, 0 to 1. */
      hold: 0.5,
      /**
       * Anti-lock control lets pressure go when a wheel turns this much slower than it rolls, and builds it up again below the other: quickly
       * to this share of what it was, then slowly. In psi per second. Below `offBelow` m/s the wheels may lock.
       */
      abs: { release: 0.18, apply: 0.1, letGo: 700, quick: 500, upTo: 0.85, slow: 40, offBelow: 2, empty: 0.04 },
      heat: {
        /** Air temperature, degrees Celsius: 18 is 64 Fahrenheit. */
        air: 18,
        /** The brakes at the start of a drive. The US method for rating long grades begins with 66, 150 Fahrenheit: the truck has been on the road. */
        start: 66,
        /** Fade, first way: friction of the lining, [degrees Celsius, share of what it is when warm]. */
        friction: [[20, 0.94], [38, 0.95], [93, 1], [149, 1.03], [204, 1.02], [260, 0.96], [316, 0.87], [371, 0.72], [427, 0.54], [482, 0.38], [538, 0.27], [600, 0.2]] as [number, number][],
        /** Second way: most pressure that still reaches the shoes, psi, with a cold drum, and less for every degree Celsius, because it grows. */
        travel: { cold: 111, perDegree: 0.21 },
      },
    },

    /** Traction control: from this slip or this many m/s on it brakes a spinning wheel, with so much per m/s and at most, and cuts the engine. */
    traction: { slip: 0.08, speed: 0.4, brake: 9000, hardest: 9000, cut: 3, most: 4, giveBack: 1.2 },

    pedals: {
      pullAway: [[0, 0], [0.3, 0.3], [1.2, 1]] as [number, number][],
      /** The rest half way down keeps the speed without a change of gear. */
      cruise: [[0, 0], [0.4, 0.5], [2.5, 0.55], [3.3, 1]] as [number, number][],
      cruising: 13,
      reverse: 0.35,
      /**
       * Air needs time, so the pedal rests at 29 psi before it goes to the floor, and comes up slowly. Then short presses add up. When W is
       * pressed it comes up within `change` seconds.
       */
      brake: [[0, 0.2], [0.15, 0.45], [0.5, 0.77], [1.2, 0.77], [1.7, 1]] as [number, number][],
      release: { throttle: 0.15, brake: 0.8, change: 0.15 },
    },
    reversePedal: 0.3,
    reverseKey: 0.33,
    /**
     * Electronic limits, m/s: 31.3 is 70 mph; backwards 1.6 is 3.6 mph, because the trailer folds before a key can catch it if it goes any
     * faster. Without a trailer it may go backwards at 2.4, 5.4 mph, which is all that reverse gear gives, but not when the kingpin is as
     * `near` as this, meters.
     */
    topSpeed: 31.3,
    reverseTopSpeed: { slow: 1.6, alone: 2.4, near: 12 },

    /** What the gauges show besides speed and air, as under `sedan`. */
    vitals: {
      /** Two tanks of 120 gallons. Diesel has more heat in it, and this engine makes more of that. */
      tank: 240,
      fuel: 0.7,
      reserve: 0.05,
      heat: 135.5e6,
      efficiency: 0.5,
      accessories: 5000,
      odometer: 184310,
      cooling: {
        start: 188,
        air: 64,
        share: 0.22,
        mass: 500000,
        thermostat: [180, 200] as [number, number],
        radiator: { still: 110, moving: 50, fan: 900 },
        fan: { on: 210, off: 199 },
        most: 218,
      },
      oil: {
        /** Pressure of the oil by engine speed, [rpm, psi], in an engine that is as hot as `at`. */
        pressure: [[600, 17], [1000, 32], [1400, 42], [1800, 48], [2200, 51]] as [number, number][],
        at: 190,
        /** Colder oil is thicker: this share more for every degree less. A valve keeps the pressure from going over `most`, psi. */
        thicker: 0.006,
        most: 75,
      },
      /** What the turbocharger gives with the pedal down, once it has caught up: [rpm, psi]. */
      boost: [[600, 2], [900, 11], [1100, 25], [1300, 31], [1600, 33], [1900, 31], [2200, 26]] as [number, number][],
    },

    /** Auto-drive takes it easier with the truck than with the car. What is not here is as under `autopilot`. */
    autopilot: {
      cornering: 1.15, withBank: 1.7, braking: 0.6, coasting: 1, brake: 0.12, retarder: 0.8, lookAhead: 1.5, steerResponse: 1, steerAhead: 0.35, returnAngle: 0.15, returnSpeed: 6,
      pedal: { steady: 0.25, uphill: 9, catchUp: 0.25, most: 1 },
      /**
       * California's handbook for truck drivers wants a third less on a wet road, 35 mph instead of 55. This is a little more, because the bends here slow it
       * down anyway.
       */
      wet: { slow: 0.9, fast: 0.72, notices: 12 },
      sight: { reacts: 2, brakes: { dry: 2.8, wet: 2.4 }, low: 76, high: 130, murky: 0.8 },
      /** Air brakes need a firmer foot. */
      alone: 0.6,
      /** Its brakes need half a second to bite, and it is long: the handbook for truck drivers wants a second for every 10 feet of its length above 40 mph. It keeps a little less, or everybody would cut in. */
      follows: { seconds: 3.4, stands: 5.5, brakes: 1.1, hardest: 3.9, rain: 1.5 },
      joins: { angles: [0.3, 0.5], response: 1.6, sideways: 1.5 },
      /** It keeps to the outside of a bend by no more than this, meters. */
      widest: 0.75,
    },
  },

  /** The 53 ft van trailer. */
  trailer: {
    size: { width: 2.6, height: 4.11, length: 16.15 },
    /** From the kingpin to the middle between its axles, between those, and between the middles of the tire pairs. */
    wheelbase: 11.57,
    tandem: 1.245,
    track: 1.96,
    /** The kingpin is this far behind the front wall. */
    kingpin: 0.914,
    /** Height of the underside, and of the bars and wheels below it. */
    floor: 1.19,
    clearance: 0.33,
    /**
     * The legs on which it stands without a tractor: behind the kingpin, and to either side; how far they reach below the floor when
     * they are up, and at most; and the seconds they take to go all the way down or up.
     */
    legs: { behind: 2.6, aside: 1.0, raised: 0.8, longest: 1.6, seconds: 3 },
    airDrag: 0.9,
    bodyFriction: 0.4,
    // the tires are the tractor's
    wheels: { mass: 350, inertia: 28.4 },
    suspension: {
      spring: 350000, rollStiffness: 1150000, rollDamping: 60000, bump: 10000, rebound: 20000, rollCenter: 0.48, antiDive: 0.02, rollSteer: -0.06, up: 0.066, down: 0.102,
      /** The arms that carry the axle twist it when the trailer leans. Beyond this lean, in radians, that takes much more torque. */
      stiffens: { beyond: 0.0175, rollStiffness: 2460000 },
    },
    /**
     * Empty, and loaded until the whole rig weighs 80,000 lb. `onKingpin` is the share of the weight that the tractor carries, and `pulls` how quickly auto-drive gets going with it on the flat, m/s^2: it has to
     * know that to judge a gap.
     */
    loads: {
      empty: { mass: 6577, pulls: 1, onKingpin: 0.328, centerOfMassHeight: 1.41, inertia: { pitch: 178000, yaw: 186000, roll: 11400 } },
      full: { mass: 26989, pulls: 0.65, onKingpin: 0.429, centerOfMassHeight: 2.04, inertia: { pitch: 604000, yaw: 612000, roll: 28000 } },
    },
    hitch: {
      /** The plate and the frames twist by a radian for this torque, N m, until one edge of the trailer lifts off it: then there is this much play. */
      twist: 2900000, damping: 80000, halfPlate: 0.45, play: 0.038,
      /** Grease between the plates: turning takes this many newton meters for every newton that rests on them. */
      friction: 0.03,
      /** How far the trailer can tip forwards and backwards on the plate, and turn to either side until it hits the cab, radians. */
      pitch: 0.24,
      jackknife: 2.0,
      /**
       * The jaws lock when the kingpin is this near its place, meters: ahead of it at most, and to either side; and when the tractor backs
       * up no faster than `speed`, m/s. It has to have been out by `clear` meters first, unless the tractor backs up again at once. The
       * mouth of a real plate catches a kingpin that is up to 0.19 m off to the side; this forgives more, because nobody can get out and
       * look.
       */
      jaws: { ahead: 0.05, aside: 0.3, speed: 1.6, clear: 0.5 },
    },
  },

  /** The smaller roads that leave the highway. */
  byways: {
    /** What auto-drive does differently there: it keeps to the middle, takes its time in the bends, and stops this far before the end, which is where the space to turn around begins. */
    autopilot: { laneCenter: 0, cornering: 2.2, withBank: 2.6, stopBeforeEnd: 19, returnSpeed: 5 },
    /** And through a creek on a trail it goes at this pace, m/s, from so many meters before the water to so many behind it. */
    ford: { speed: 2.2, around: 8 },
  },

  /** How auto-drive behaves. */
  autopilot: {
    /** Meters from the centerline to the middle of the lane. */
    laneCenter: 1.8,
    /** Sideways pull it accepts in bends, m/s^2 (2.9 = 0.3 g). It slows down to stay below this. */
    cornering: 2.9,
    /** The same together with what the slope of the lane adds where it falls to the outside of the bend, m/s^2. */
    withBank: 4,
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
    /** Share of the engine brake that it uses for every m/s too fast. Only the truck has one. */
    retarder: 0,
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
    /**
     * On a wet road: the share of its dry speed that it drives, where that is 20 mph and where it is 50 mph. It `notices` that a road has become wet, or dry
     * again, in so many seconds.
     */
    wet: { slow: 0.92, fast: 0.88, notices: 12 },
    /**
     * It never drives faster than it can see and stop. It takes so many seconds to react and then brakes this hard, m/s^2. `low` and `high` is how far the
     * headlights reach, meters: 250 and 430 ft, as in California's handbook for drivers. On a wet road and in fog this share of that is left: `murky`.
     */
    sight: { reacts: 1.5, brakes: { dry: 3.4, wet: 3 }, low: 76, high: 130, murky: 0.8 },
    /** Its middle stops about this far before the end of the map. The barrier begins 16 m before it, and the nose of the truck is 4 m ahead of its middle. */
    stopBeforeEnd: 22,
    /** While the player flies the camera around it steers the vehicle until that stands, with the brake pedal this far down, 0 to 1. */
    alone: 0.25,
    /**
     * Behind somebody: the time gap that it keeps, and the gap in meters when both stand; how hard it likes to brake for that, and what the pedal would give on the floor if the tires held, m/s^2. On a wet road the time gap
     * is so many times as long: `rain`.
     */
    follows: { seconds: 1.8, stands: 3, brakes: 1.8, hardest: 15, rain: 1.4 },
    /**
     * Into its lane from a pullout, from the shoulder or from the wrong side of the road, when there is traffic. `angles` to the road at which it swings out, radians: across the other lane, and when somebody stands
     * close ahead. When it only has to get into its own lane, `returnAngle` comes first. `response` is `steerResponse` for that, and `sideways` the most pull to the side, m/s^2.
     */
    joins: { angles: [0.5, 1], response: 1.7, sideways: 3 },
  },

  /** Traffic as solid things. */
  traffic: {
    /** Bodies exist this far around the player's vehicle, and are let go of beyond the second number. */
    solid: { from: 80, until: 100 },
    /**
     * A blow that changes the speed of a vehicle by more than this within one tick throws it off its path; anything less its tires hold. 0.057 m/s
     * in 1/120 s is 0.7 g, which is what tires can hold.
     */
    holds: 0.057,
    /**
     * How much two vehicles bounce apart, 0 to 1: at walking pace, at speed, and how fast the one turns into the other, m/s. The physics engine adds 0.02 to 0.05
     * by itself. Real cars: 0.44 at 3 mph, 0.26 at 10, about 0.1 to 0.15 from 30 on.
     */
    bounce: { slow: 0.6, fast: 0.06, fades: 3.5 },
    /** Friction of the bodywork against other vehicles, and against the ground when it lies on its side or roof. Against rails it is guardrailFriction. */
    friction: 0.5,
    /** Its springs when it is off its path: swings per second, and share of critical damping. */
    springs: { swings: 1.5, damping: 0.35, travel: 0.14, stop: 12 },
    /** The same while it drives, for how its body leans in bends and nods when it brakes: swings per second of a car, and of whatever is heavier than `from`, kg. */
    leaning: { light: 1.3, heavy: 0.8, from: 4000, damping: 0.45 },
    /** Friction of its tires compared with those of the player's car, when they slide. */
    grip: 0.75,
    /**
     * Rolling drag as a share of the weight, on top of what the ground takes (`rolling` under `surfaces`): of those who drive, and of one that has come off its path, whose engine is only pushed along.
     */
    rolling: { driving: 0.0015, loose: 0.01 },
    /** So much of `power` under `vehicles` drivers get out of the engine on average, going up through the gears: nobody holds it at its best speed all the time. */
    pulls: 0.85,
    /**
     * After a blow it rolls on for so many seconds. Then the driver brakes, with this share of what the tires can hold. Somebody who stands has the foot
     * on the brake already, and keeps it there unless the blow changes the speed by more than `slips`, m/s.
     */
    driver: { stunned: 0.7, brakes: 0.8, slips: 3 },
    /**
     * As long as it stands on its wheels the driver steers along the lane meanwhile: toward the point of it that he reaches in so many `seconds`, and at least so many meters ahead, with the front wheels
     * turned no further than `lock`, degrees.
     */
    steers: { seconds: 0.9, atLeast: 9, lock: 25 },
    /** A wheel bent by a hard blow drags: this share of its grip for every m/s that the blow has changed its speed by, up to `most`. */
    damaged: { from: 4, perSpeed: 0.03, most: 0.35 },
    /**
     * A motorcycle that is hit falls over with this turning speed, radians per second, and loses the share `settles` of its turning in every second or so: it stays lying on its tires and its grips,
     * instead of rolling on over its bags. Its center of mass under `vehicles` is that of the machine: whoever rode it is not in the saddle any more.
     */
    topples: 2.5,
    settles: 3,
    /**
     * No crash throws it upward faster than `rise` (and a little more at speed, for hills), m/s, nor higher than `high` over the ground, meters, or makes it tumble faster than `spins`, radians per second.
     */
    flies: { rise: 2, high: 1.2, spins: 7 },
    /** Off its path and slower than this for so many seconds, it is held where it stands. */
    rests: { speed: 0.12, turning: 0.06, seconds: 0.6 },
    /**
     * As long as all blows together have changed its speed by no more than `damage`, m/s (3.6 is 8 mph), its driver goes on: `rolling` seconds after a blow on the way, `standing` seconds after one while
     * standing. It is back on its path within `back` seconds. After more than `shrugs` he wants to see what has happened, and stops at the next pullout (`bumped` in traffic.ts). After more than `damage`
     * it stays where it is, as a wreck with its hazard lights on. A heavy vehicle feels less of the same crash: from `heavy` kg on both numbers fall with the square root of the weight.
     */
    goesOn: { shrugs: 1, damage: 3.6, heavy: 2500, rolling: 0.25, standing: 3, back: 2 },
    /** The ball on which a travel trailer hangs. As `hitch` of the trailer of the player's truck: a trailer on a ball leans freely, but not further than `play`. */
    ball: { twist: 3000, damping: 600, halfPlate: 0.05, play: 0.5, friction: 0.03, pitch: 0.35, jackknife: 1.3 },
    /**
     * Every kind of vehicle in it. `mass` in kg, with people and load; `center`: height of the center of mass, meters; `front`: share of the weight on the first axle, or for a trailer on what it hangs on;
     * `power` at the wheels, kW; `drag`: force of the air at 1 m/s, N; `most`: hardest braking on a dry road, m/s^2. `accel` and what else depends on the driver stands in traffic.ts.
     */
    vehicles: {
      hatch: { mass: 1500, center: 0.54, front: 0.6, power: 100, drag: 0.4, most: 8.8 },
      sedan2: { mass: 1580, center: 0.53, front: 0.57, power: 120, drag: 0.38, most: 8.9 },
      convertible: { mass: 1930, center: 0.5, front: 0.53, power: 230, drag: 0.45, most: 9 },
      suv: { mass: 1800, center: 0.66, front: 0.57, power: 125, drag: 0.52, most: 8.6 },
      'suv-large': { mass: 2800, center: 0.76, front: 0.52, power: 230, drag: 0.72, most: 8.2 },
      pickup: { mass: 2500, center: 0.74, front: 0.57, power: 210, drag: 0.72, most: 8.2 },
      van: { mass: 2300, center: 0.69, front: 0.56, power: 160, drag: 0.6, most: 8.3 },
      camper: { mass: 3600, center: 1, front: 0.46, power: 115, drag: 1.05, most: 7.5 },
      'rv-c': { mass: 5700, center: 1.25, front: 0.35, power: 190, drag: 2.2, most: 6.5 },
      'rv-a': { mass: 9200, center: 1.35, front: 0.37, power: 200, drag: 3.2, most: 6 },
      motorcycle: { mass: 450, center: 0.45, front: 0.47, power: 60, drag: 0.38, most: 8 },
      'box-truck': { mass: 6000, center: 1.35, front: 0.38, power: 145, drag: 2.4, most: 6.5 },
      'dump-truck': { mass: 23000, center: 1.55, front: 0.29, power: 270, drag: 2.9, most: 5.5 },
      bus: { mass: 17500, center: 1.35, front: 0.33, power: 270, drag: 3.1, most: 6.5 },
      semi: { mass: 9300, center: 1.05, front: 0.54, power: 340, drag: 3.4, most: 5.5 },
      'trailer-travel': { mass: 2700, center: 1.05, front: 0.12, power: 0, drag: 1.2, most: 5 },
      'trailer-semi': { mass: 20000, center: 1.9, front: 0.38, power: 0, drag: 1, most: 5 },
    } satisfies Record<TrafficModelId, { mass: number; center: number; front: number; power: number; drag: number; most: number }>,
  },
};
