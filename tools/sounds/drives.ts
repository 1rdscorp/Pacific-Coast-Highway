/** Drives to listen to. Auto-drive holds the wheel in all of them; the pedals, the views and the keys follow a plan. */
import type { CameraMode } from '../../src/cameras/CameraRig';
import type { Action } from '../../src/config/controls';

/** What changes `at` so many seconds after the start, and stays like that until something else is said. */
export interface Step {
  at: number;
  /** The pedals, 0 to 1. Or a speed to hold; or 'auto' for how auto-drive would do it. */
  throttle?: number;
  brake?: number;
  mph?: number | 'auto';
  view?: CameraMode;
  /** A key that is pressed once. */
  press?: Action;
  /** The winch of a 4x4 pulls in, 1, or lets out, -1. */
  cable?: number;
  horn?: boolean;
  /** The free camera stands still at this place beside the road: metres ahead of the vehicle and to its right. */
  watch?: readonly [ahead: number, right: number];
}
export interface Drive { about: string; seconds: number; /** The smaller road or trail that it is on, by its id. The highway without it. */ on?: string; /** Name of a landmark, or metres along the road. */ from: string | number; /** Speed when the recording begins, mph. It starts from a stop some way before that. */ rolls?: number; steps: readonly Step[] }

export const DRIVES: Record<string, Drive> = {
  launch: {
    about: 'Stands, pulls away with the pedal on the floor, rolls, and brakes to a stop', seconds: 36, from: 4600,
    steps: [{ at: 0, throttle: 0, brake: 0.4 }, { at: 4, throttle: 1, brake: 0 }, { at: 20, throttle: 0 }, { at: 25, brake: 0.35 }],
  },
  cruise: { about: 'Half a minute at 45 mph', seconds: 30, from: 4600, steps: [{ at: 0, mph: 45 }] },
  views: {
    about: 'At 40 mph through all views, and a look at it from beside the road', seconds: 40, from: 4600,
    steps: [{ at: 0, mph: 40 }, { at: 10, view: 'hood' }, { at: 15, view: 'chase' }, { at: 22, view: 'orbit' }, { at: 28, watch: [120, 6] }],
  },
  downhill: {
    about: 'Down a hill of 6 percent, first with the brakes and then with the engine brake in steps 1 to 3', seconds: 32, from: 16300, rolls: 35,
    steps: [{ at: 0, mph: 35 }, { at: 8, throttle: 0, press: 'engineBrake' }, { at: 14, press: 'engineBrake' }, { at: 20, press: 'engineBrake' }, { at: 26, view: 'chase' }],
  },
  climb: { about: 'Up a hill of 6 percent with the pedal on the floor, from inside and from behind', seconds: 30, from: 13000, rolls: 30, steps: [{ at: 0, throttle: 1 }, { at: 18, view: 'chase' }] },
  standing: { about: 'Stands with the engine idling, in the lane, from inside and from outside', seconds: 24, from: 4600, steps: [{ at: 0, throttle: 0, brake: 0.4 }, { at: 12, view: 'chase' }] },
  beside: { about: 'From beside the road, where the traffic goes by', seconds: 40, from: 4600, steps: [{ at: 0, throttle: 0, brake: 0.4, watch: [10, 6] }] },
  mix: {
    about: 'A bit of everything: idling, the turn signal, pulling away, 55 mph, the horn, all of that from behind, and braking to a stop', seconds: 48, from: 4600,
    steps: [
      { at: 0, throttle: 0, brake: 0.4 }, { at: 3, press: 'signalLeft' }, { at: 6, throttle: 0.9, brake: 0 }, { at: 9, press: 'signalLeft' }, { at: 18, mph: 55 }, { at: 23, horn: true }, { at: 24.2, horn: false },
      { at: 28, view: 'chase' }, { at: 38, view: 'seat' }, { at: 41, throttle: 0, brake: 0.4 },
    ],
  },
  around: {
    about: 'Everything around the driver: the sea while standing, inside and outside, the turn signal, a switch, the horn, and over a bridge at 45 mph', seconds: 42, from: 13010,
    steps: [
      { at: 0, throttle: 0, brake: 0.4 }, { at: 2, press: 'signalLeft' }, { at: 7, view: 'chase' }, { at: 11, press: 'signalLeft', view: 'seat' }, { at: 12.4, press: 'headlights' }, { at: 14, horn: true }, { at: 15, horn: false },
      { at: 16, mph: 45, brake: 0 },
    ],
  },
  air: {
    about: 'For the truck: the parking brake, gears, the foot brake let go on the move and standing, and that from behind', seconds: 40, from: 4600,
    steps: [{ at: 0, throttle: 0, brake: 0 }, { at: 3, throttle: 0.8 }, { at: 22, throttle: 0, brake: 0.6 }, { at: 26, brake: 0 }, { at: 28, brake: 0.9 }, { at: 34, view: 'chase' }, { at: 36, brake: 0 }],
  },
  trail: {
    about: 'For a 4x4: along the easy trail at 8 mph in 4H, which auto-drive chooses there by itself, through a shallow creek, from inside and from behind', seconds: 40, on: 'fog-meadow', from: 440,
    steps: [{ at: 0, throttle: 0, brake: 0.4 }, { at: 4, mph: 8 }, { at: 26, view: 'chase' }],
  },
  ford: {
    about: 'For a 4x4: the deep ford of the trail of medium difficulty, in the low range', seconds: 40, on: 'steelhead-crossing', from: 445,
    steps: [{ at: 0, throttle: 0, brake: 0.4, press: 'driveMode' }, { at: 2, press: 'driveMode' }, { at: 6, mph: 4, brake: 0 }, { at: 32, view: 'chase' }],
  },
  rocks: {
    about: 'For a 4x4: up the rocks of the difficult trail at walking pace, in the low range with the rear axle locked', seconds: 45, on: 'condor-ladder', from: 500,
    steps: [{ at: 0, throttle: 0, brake: 0.4, press: 'driveMode' }, { at: 2, press: 'driveMode' }, { at: 5, press: 'lockers' }, { at: 9, mph: 3, brake: 0 }, { at: 36, view: 'chase' }],
  },
  switches: {
    about: 'For a 4x4 that stands: four-wheel drive, the low range, a locker, air out of the tires and back into them, and the winch', seconds: 60, on: 'condor-ladder', from: 296,
    steps: [
      { at: 0, throttle: 0, brake: 0.4 }, { at: 2, press: 'driveMode' }, { at: 5, press: 'driveMode' }, { at: 9, press: 'lockers' }, { at: 14, press: 'tirePressure' }, { at: 24, press: 'tirePressure' }, { at: 30, press: 'tirePressure' },
      { at: 44, press: 'winch' }, { at: 46, cable: 1 }, { at: 54, cable: 0 }, { at: 56, press: 'winch' },
    ],
  },
};
