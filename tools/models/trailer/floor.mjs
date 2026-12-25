// The underside of the van: the steel plate with the kingpin in front, then a wooden floor on cross members that hang between the
// lower rails. One sees it from low cameras, and when the truck lies on its side.
import { rounded } from '../shared/curves.mjs';
import { bar, beam, gather, lean, pipe, plate, round } from './kit.mjs';
import { METAL } from './frame.mjs';
import { FLOOR, HALF, hem, HEM, NOSE, REAR } from './plan.mjs';

export const BLACK = 0x292b2d;
/** The floor is painted black too, but so little light gets there that it has to be lighter for one to see anything. */
const UNDER = 0x424446;
const WOOD = 0x5a4d3d;
const WIDE = HALF - 0.096;
/** The plate ends here; the cross members are a foot apart from there on. */
const PLATE_END = -1.32;
const APART = 0.3048;
/** Upper side of the cross members: the floor lies on them. */
const BOARDS = 1.262;

/** A flange, a neck between two flanges for the jaws, and a head: the SAE kingpin for a 2 inch jaw. */
const kingpin = () => round(METAL.edge, [
  [0.056, 0.002], [0.056, -0.006], [0.0365, -0.008], [0.0365, -0.036], [0.0254, -0.041], [0.0254, -0.066], [0.0365, -0.071], [0.0365, -0.084], [0.033, -0.088], [0, -0.088],
], 16, 'y', [0, FLOOR, 0], { crease: 0.5 });

/** Bright where it slides on the tractor's greasy plate, dark where nothing touches it. */
function coupler() {
  const worn = Array.from({ length: 24 }, (_, k) => [0.47 * Math.cos((k / 24) * 2 * Math.PI), 0.42 * Math.sin((k / 24) * 2 * Math.PI) - 0.05]);
  const lip = rounded([[NOSE - 0.032, 1.23], [NOSE - 0.02, 1.212, 0.02], [NOSE - 0.1, FLOOR], [PLATE_END, FLOOR], [PLATE_END, 1.262], [NOSE - 0.032, 1.262]], { step: 0.5 });
  const spot = beam(0x5f5e5a, worn, 'y', FLOOR - 0.0012, FLOOR + 0.001, { caps: true });
  return [...beam(0x3f4245, lip, 'x', -WIDE, WIDE), ...spot, ...kingpin()];
}

function crossMembers() {
  const out = [];
  for (let z = PLATE_END - 0.16; z > REAR + 0.12; z -= APART) {
    const low = hem(z) + 0.012;
    out.push(
      ...bar(UNDER, [-WIDE, WIDE], [low, low + 0.007], [z - 0.032, z + 0.032], '-y', '+z', '-z', '+y'),
      ...bar(UNDER, [-WIDE, WIDE], [low + 0.007, BOARDS], [z - 0.004, z + 0.004], '+z', '-z'),
    );
  }
  return out;
}

/** The inside of the lower rail, seen from the side: it closes the gap between the floor and the lip of the rail. */
const web = () => {
  const [near, far] = [0, 1].map((k) => HEM.step[k]);
  return [[REAR + 0.1, HEM.rear - 0.0005], [far, HEM.rear - 0.0005], [near, HEM.front - 0.0005], [PLATE_END, HEM.front - 0.0005], [PLATE_END, BOARDS], [REAR + 0.1, BOARDS]];
};

/**
 * On Low there are no shadows, and the sun would shine through the load onto everything under the floor. So what hangs there looks
 * more to the road than it does.
 */
export const SHADED = [0, -1.3, 0];

export const floor = () => ({
  both: { dark: lean(plate(UNDER, web(), 0.01, 'zy', WIDE + 0.004), SHADED) },
  one: gather(
    { metal: coupler() },
    {
      dark: [
        ...bar(WOOD, [-WIDE, WIDE], [BOARDS, BOARDS + 0.01], [REAR + 0.1, PLATE_END], '-y'),
        ...lean(crossMembers(), SHADED),
        // air pipe and cable to the axles, in clips along the middle
        ...pipe(0x101112, [[0.6, 1.24, NOSE - 0.04], [0.35, 1.235, PLATE_END - 0.05], [0.09, 1.148, PLATE_END - 0.75], [0.07, 1.148, -9.9]], 0.014, 5),
        ...pipe(0x101112, [[0.63, 1.24, NOSE - 0.04], [0.4, 1.235, PLATE_END - 0.05], [0.13, 1.148, PLATE_END - 0.75], [0.115, 1.148, -14.9]], 0.011, 5),
      ],
    },
  ),
});
