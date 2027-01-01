// The outside shape of the open 4x4 up to the edge of its tub: a side that rises and falls like a wave, high over the front wheel, a trough at the door and up again over the
// rear wheel; a short nose as wide as the rest, and an upright tail. What the lines mean is said in ../traffic/shell.mjs, which makes a formula out of them.
import { shell } from '../traffic/shell.mjs';
import { AXLE } from './plan.mjs';

/** The openings for the wheels: they stand higher than the axles, because a wheel goes up by 17 centimeters, and by 21 if the other one of its axle hangs. */
const ARCHES = [{ y: 0.541, r: 0.513 }, { y: 0.530, r: 0.510 }];

const lines = {
  height: 1.20, axles: [AXLE.front, AXLE.rear], arches: ARCHES, flare: 0.030,
  barrel: 0.04, widest: 0.78, hollow: 0.016,
  deck: [
    [-2.2, 1.112], [-1.93, 1.122], [-1.6, 1.140], [-1.23, 1.150], [-0.85, 1.118], [-0.45, 1.042], [-0.05, 1.005], [0.20, 1.030], [0.45, 1.118], [0.62, 1.162], [0.90, 1.180], [1.2, 1.177],
      [1.5, 1.160],
    [1.70, 1.138], [1.9, 1.10],
  ],
  crest: [[-2.1, 1.050], [-1.6, 1.072], [-1.23, 1.082], [-0.85, 1.046], [-0.45, 0.964], [-0.05, 0.923], [0.20, 0.950], [0.45, 1.040], [0.62, 1.086], [0.90, 1.104], [1.2, 1.102], [1.5, 1.084],
    [1.75, 1.060]],
  belt: [[-2.0, 1.090], [-1.23, 1.120], [-0.45, 1.015], [-0.05, 0.980], [0.20, 1.005], [0.45, 1.092], [0.9, 1.155]],
  rocker: [[-1.4, 0.575], [0, 0.555], [1.4, 0.555]],
  hem: [[-2.1, 0.62], [-1.75, 0.575], [-1.0, 0.470], [1.0, 0.470], [1.45, 0.56], [1.8, 0.64]],
  nose: [[0.50, 1.66], [0.58, 1.765], [0.66, 1.805], [0.74, 1.818], [0.88, 1.812], [1.00, 1.800], [1.06, 1.784], [1.115, 1.735], [1.18, 1.60]],
  tail: [[0.48, 1.84], [0.56, 1.905], [0.66, 1.928], [0.84, 1.934], [1.02, 1.930], [1.08, 1.912], [1.135, 1.85]],
  hip: [[-2.0, 0.856], [-1.6, 0.882], [-1.23, 0.890], [-0.8, 0.866], [-0.3, 0.834], [0.1, 0.828], [0.5, 0.848], [0.9, 0.878], [1.23, 0.890], [1.55, 0.880], [1.85, 0.856]],
  lean: [[-2.1, 0.34], [-1.23, 0.36], [-0.4, 0.32], [0.5, 0.32], [1.23, 0.36], [1.8, 0.38]],
  crown: [[-2.1, 0.005], [-1.2, 0], [0.5, 0], [0.9, 0.008], [1.3, 0.014], [1.9, 0.018]],
  edge: [[-2.1, 0.028], [-1.23, 0.036], [-0.4, 0.032], [0.5, 0.034], [1.23, 0.042], [1.8, 0.038]],
  corner: { front: [0.680, 1.590, 0.155, 0.058, 0.030], rear: [0.69, -1.71, 0.15, 0.025, 0.026] },
  house: [-1.75, 0.55],
  creases: {
    side: [{
      at: [[-1.95, 0.945], [-1.6, 0.985], [-1.23, 1.000], [-0.8, 0.945], [-0.35, 0.835], [0.05, 0.788], [0.4, 0.835], [0.8, 0.950], [1.23, 1.014], [1.75, 0.990]],
      high: 0.016, up: 0.05, down: 0.14, soft: 0.006, ends: [-1.95, 1.65, 0.25],
    }],
    hood: [{ at: [[0.7, 0.42], [1.85, 0.42]], high: -0.018, up: 0.03, down: 0.60, soft: 0.006, ends: [0.80, 1.78, 0.12] }],
  },
};

/** The shape with its formula and the ways one can look at it. */
export const shape = shell(lines);
export const { outside } = shape;
